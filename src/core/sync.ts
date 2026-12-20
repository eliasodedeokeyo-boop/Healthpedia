import { Repo, SyncMeta, MediaBlob } from './repo';
import { RecordBase } from './schema';
import { chunk, nowIso, retry, sha256Hex, stableStringify, uuid } from './util';

// ------------------------------------------------------------------------------------------
// Sync design (Google Sheets is a *sync target*, never queried live by the UI):
//  * Every record has a stable UUID and a local `rev`. The cloud keeps a per-record `serverRev`.
//  * Local → cloud: a record is pushed with `expectedServerRev`. If the cloud copy changed since we
//    last saw it, the push is REJECTED (conflict) – newer data is never overwritten by older data.
//  * Cloud → local: records changed since our cursor are pulled. If the local copy is also dirty,
//    both versions are kept and the conflict is queued for the administrator.
//  * Deletions are tombstones, so they propagate and can be undone.
//  * Batches are small and retried with back-off to respect Sheets/Apps Script quotas.
// ------------------------------------------------------------------------------------------

export interface Wire { id: string; type: string; json: string; updatedAt: string; deleted: boolean; serverRev: number; seq?: number }
export interface PushItem { id: string; type: string; json: string; updatedAt: string; deleted: boolean; expectedServerRev: number }
export interface PushResult { accepted: { id: string; serverRev: number }[]; conflicts: Wire[] }

export interface Transport {
  ping(): Promise<{ ok: boolean; initialized: boolean; spreadsheetUrl?: string; driveFolderId?: string }>;
  init(): Promise<{ spreadsheetUrl: string; driveFolderId: string; tabs: string[] }>;
  pull(cursor: number, limit: number): Promise<{ records: Wire[]; cursor: number; more: boolean }>;
  push(items: PushItem[]): Promise<PushResult>;
  verify(): Promise<{ count: number; checksum: string }>;
  uploadMedia(id: string, name: string, mime: string, base64: string): Promise<{ driveFileId: string }>;
  downloadMedia(driveFileId: string): Promise<{ base64: string; mime: string }>;
}

export interface Conflict { id: string; local: RecordBase; remote: Wire; detectedAt: string }
export interface SyncLogEntry { id: string; at: string; level: 'info' | 'warn' | 'error'; message: string }
export interface SyncReport { pulled: number; pushed: number; conflicts: number; mediaUploaded: number; verified: boolean | null; error?: string }
export type SyncState = 'idle' | 'syncing' | 'error' | 'offline';

const PULL_PAGE = 200, PUSH_BATCH = 100;

export function toWire(r: RecordBase): Omit<PushItem, 'expectedServerRev'> {
  return { id: r.id, type: r.type, json: JSON.stringify(r), updatedAt: r.updatedAt, deleted: !!r.deleted };
}

export class SyncEngine {
  state: SyncState = 'idle';
  lastError = '';
  lastReport: SyncReport | null = null;
  private running = false;
  private listeners = new Set<() => void>();
  private timer: any = null;
  sleep?: (ms: number) => Promise<void>;     // injectable for tests

  constructor(private repo: Repo, public transport: Transport) {}

  subscribe(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private set(state: SyncState, err = '') { this.state = state; this.lastError = err; this.listeners.forEach(l => l()); }

  async log(level: SyncLogEntry['level'], message: string) {
    const e: SyncLogEntry = { id: `${Date.now()}-${uuid().slice(0, 6)}`, at: nowIso(), level, message };
    await this.repo.store.put('synclog', e.id, e);
  }
  async logs(limit = 200): Promise<SyncLogEntry[]> {
    return (await this.repo.store.getAll<SyncLogEntry>('synclog')).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }

  async pendingCount() { return (await this.repo.store.getAll<SyncMeta>('syncmeta')).filter(m => m.dirty).length; }
  async conflicts() { return this.repo.store.getAll<Conflict>('conflicts'); }

  /** First-time transfer: flags EVERY local record (not just new ones) for upload. */
  async markEverythingDirty() {
    for (const r of this.repo.all({ includeDeleted: true })) {
      const m = (await this.repo.store.get<SyncMeta>('syncmeta', r.id)) ?? { id: r.id, dirty: true, serverRev: 0 };
      await this.repo.store.put('syncmeta', r.id, { ...m, dirty: true });
    }
  }

  start(intervalMin: number) {
    this.stop();
    if (intervalMin > 0) this.timer = setInterval(() => { this.sync().catch(() => {}); }, intervalMin * 60_000);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  async sync(): Promise<SyncReport> {
    if (this.running) return this.lastReport ?? { pulled: 0, pushed: 0, conflicts: 0, mediaUploaded: 0, verified: null };
    this.running = true; this.set('syncing');
    const rep: SyncReport = { pulled: 0, pushed: 0, conflicts: 0, mediaUploaded: 0, verified: null };
    try {
      const retryOpts = { sleep: this.sleep, baseMs: this.sleep ? 0 : 800 };
      // 1. pull
      let cursor = this.repo.settings.sync.lastCursor ?? 0;
      for (;;) {
        const page = await retry(() => this.transport.pull(cursor, PULL_PAGE), retryOpts);
        for (const w of page.records) rep.pulled += (await this.applyRemote(w)) ? 1 : 0;
        cursor = page.cursor;
        await this.repo.saveSettings({ sync: { lastCursor: cursor } } as any);
        if (!page.more) break;
      }
      // 2. media files → Drive (before records, so driveFileId is part of the pushed record)
      rep.mediaUploaded = await this.uploadPendingMedia(retryOpts);
      // 3. push
      const conflictIds = new Set((await this.conflicts()).map(c => c.id));
      const metas = (await this.repo.store.getAll<SyncMeta>('syncmeta')).filter(m => m.dirty && !conflictIds.has(m.id));
      for (const batch of chunk(metas, PUSH_BATCH)) {
        const items: PushItem[] = [];
        for (const m of batch) { const r = this.repo.getRaw(m.id); if (r) items.push({ ...toWire(r), expectedServerRev: m.serverRev }); }
        const res = await retry(() => this.transport.push(items), retryOpts);
        for (const a of res.accepted) {
          const m = await this.repo.store.get<SyncMeta>('syncmeta', a.id);
          // If the record was edited while the request was in flight it stays dirty.
          const local = this.repo.getRaw(a.id);
          const sent = items.find(i => i.id === a.id);
          const unchanged = local && sent && JSON.stringify(local) === sent.json;
          await this.repo.store.put('syncmeta', a.id, { ...(m ?? { id: a.id }), id: a.id, serverRev: a.serverRev, dirty: !unchanged, syncedAt: nowIso() });
          rep.pushed++;
        }
        for (const c of res.conflicts) { await this.recordConflict(c); rep.conflicts++; }
      }
      // 4. integrity check
      rep.conflicts = (await this.conflicts()).length;
      rep.verified = await this.verify();
      await this.repo.saveSettings({ sync: { lastSyncAt: nowIso() } } as any);
      await this.log(rep.conflicts ? 'warn' : 'info', `Sync done: pulled ${rep.pulled}, pushed ${rep.pushed}, conflicts ${rep.conflicts}, verified=${rep.verified}`);
      this.lastReport = rep;
      this.set('idle');
      this.repo.notify();
    } catch (e: any) {
      const offline = e?.name === 'TypeError' || /network|fetch|offline/i.test(String(e?.message));
      rep.error = e?.message ?? String(e);
      await this.log('error', `Sync failed: ${rep.error}`);
      this.lastReport = rep;
      this.set(offline ? 'offline' : 'error', rep.error);   // local data is untouched; will retry on next run
    } finally { this.running = false; }
    return rep;
  }

  /** Compare local view of (id:serverRev) with the cloud's. Only meaningful when nothing is pending. */
  async verify(): Promise<boolean> {
    const metas = (await this.repo.store.getAll<SyncMeta>('syncmeta')).filter(m => m.serverRev > 0);
    const local = await checksum(metas.map(m => `${m.id}:${m.serverRev}`));
    const remote = await this.transport.verify();
    return remote.count === metas.length && remote.checksum === local;
  }

  private async applyRemote(w: Wire): Promise<boolean> {
    let remote: RecordBase;
    try { remote = JSON.parse(w.json); } catch { await this.log('error', `Skipped unreadable remote record ${w.id}`); return false; }
    const meta = await this.repo.store.get<SyncMeta>('syncmeta', w.id);
    const local = this.repo.getRaw(w.id);
    if (meta && w.serverRev <= meta.serverRev && local) return false;           // already have it
    if (!local || !meta?.dirty) { await this.repo.applyExternal(remote, { dirty: false, serverRev: w.serverRev }); return true; }
    const core = (x: RecordBase) => stableStringify({ d: x.data, s: x.status, c: x.categoryIds, x: !!x.deleted });
    if (core(local) === core(remote)) { await this.repo.applyExternal(local, { dirty: false, serverRev: w.serverRev }); return false; }
    await this.recordConflict(w);                                                // both changed: keep both
    return false;
  }

  private async recordConflict(w: Wire) {
    const local = this.repo.getRaw(w.id);
    if (!local) return;
    const c: Conflict = { id: w.id, local, remote: w, detectedAt: nowIso() };
    await this.repo.store.put('conflicts', w.id, c);
    await this.log('warn', `Conflict on ${w.id}: edited on two devices. Both versions kept for review.`);
  }

  /** Administrator decision. 'remote' adopts the cloud copy; 'local' re-pushes ours on top of the cloud revision. */
  async resolveConflict(id: string, keep: 'local' | 'remote') {
    const c = await this.repo.store.get<Conflict>('conflicts', id);
    if (!c) return;
    if (keep === 'remote') {
      await this.repo.applyExternal(JSON.parse(c.remote.json), { dirty: false, serverRev: c.remote.serverRev });
    } else {
      const cur = this.repo.getRaw(id)!;
      await this.repo.applyExternal({ ...cur, rev: Math.max(cur.rev, JSON.parse(c.remote.json).rev) + 1, updatedAt: nowIso() }, { dirty: true, serverRev: c.remote.serverRev });
    }
    await this.repo.store.delete('conflicts', id);
    this.repo.notify();
    this.listeners.forEach(l => l());
  }

  private async uploadPendingMedia(retryOpts: any): Promise<number> {
    let n = 0;
    for (const r of this.repo.list('media')) {
      if (r.data.driveFileId) continue;
      const blob = await this.repo.getBlob(r.id);
      if (!blob) continue;
      const { driveFileId } = await retry(() => this.transport.uploadMedia(r.id, blob.name, blob.mime, toBase64(blob.bytes)), retryOpts);
      await this.repo.update(r.id, { data: { driveFileId } }, 'drive upload');
      n++;
    }
    return n;
  }

  /** Download a media file from Drive on demand (images/videos are not stored in spreadsheet cells). */
  async fetchMedia(id: string): Promise<MediaBlob | undefined> {
    const have = await this.repo.getBlob(id);
    if (have) return have;
    const r = this.repo.get(id);
    if (!r?.data.driveFileId) return undefined;
    const { base64, mime } = await this.transport.downloadMedia(r.data.driveFileId);
    const blob: MediaBlob = { id, mime: mime || r.data.mime, name: r.data.title, bytes: fromBase64(base64) };
    await this.repo.store.put('blobs', id, blob);
    return blob;
  }

  /** The "setup wizard" transfer: upload the complete local database and prove the cloud copy matches. */
  async initialTransfer(): Promise<{ report: SyncReport; complete: boolean; localCount: number; cloudCount: number }> {
    await this.markEverythingDirty();
    const report = await this.sync();
    const localCount = this.repo.all({ includeDeleted: true }).length;
    const cloud = await this.transport.verify();
    const open = (await this.conflicts()).length;
    const complete = !report.error && report.verified === true && cloud.count >= localCount && open === 0;
    return { report, complete, localCount, cloudCount: cloud.count };
  }
}

export async function checksum(lines: string[]): Promise<string> { return sha256Hex([...lines].sort().join('\n')); }

export function toBase64(b: Uint8Array): string {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < b.length; i += CH) s += String.fromCharCode(...b.subarray(i, i + CH));
  return btoa(s);
}
export function fromBase64(s: string): Uint8Array {
  const bin = atob(s); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ------------------------- Google Apps Script transport -------------------------
export class AppsScriptTransport implements Transport {
  constructor(private url: string, private token: string, private fetchFn: typeof fetch = (...a) => fetch(...a)) {}
  private async call<T>(action: string, payload: any = {}): Promise<T> {
    // text/plain avoids a CORS pre-flight, which Apps Script web apps cannot answer.
    const res = await this.fetchFn(this.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token: this.token, ...payload }), redirect: 'follow' });
    if (!res.ok) throw new Error(`Cloud request failed (HTTP ${res.status}). Quota limits return 429/5xx; the app will retry.`);
    let j: any;
    try { j = await res.json(); } catch { throw Object.assign(new Error('The cloud endpoint did not return JSON. Check the Web App URL and that access is set to "Anyone".'), { fatal: true }); }
    if (!j.ok) throw Object.assign(new Error(j.error || 'Cloud error'), { fatal: j.code === 'AUTH' || j.code === 'BAD_REQUEST' });
    return j as T;
  }
  ping() { return this.call<any>('ping'); }
  init() { return this.call<any>('init'); }
  pull(cursor: number, limit: number) { return this.call<any>('pull', { cursor, limit }); }
  push(items: PushItem[]) { return this.call<PushResult>('push', { items }); }
  verify() { return this.call<any>('verify'); }
  uploadMedia(id: string, name: string, mime: string, base64: string) { return this.call<any>('uploadMedia', { id, name, mime, base64 }); }
  downloadMedia(driveFileId: string) { return this.call<any>('downloadMedia', { driveFileId }); }
}

// ------------------------- In-memory server with identical semantics (tests / dev) -------------------------
export class MemoryTransport implements Transport {
  rows = new Map<string, Wire>(); seq = 0; media = new Map<string, { base64: string; mime: string }>();
  online = true; failNext = 0; pushCalls = 0; initialized = false;
  private guard() { if (!this.online) throw new TypeError('network offline'); if (this.failNext > 0) { this.failNext--; throw new Error('HTTP 503 transient'); } }
  async ping() { this.guard(); return { ok: true, initialized: this.initialized }; }
  async init() { this.guard(); this.initialized = true; return { spreadsheetUrl: 'memory://sheet', driveFolderId: 'memory-folder', tabs: [] }; }
  async pull(cursor: number, limit: number) {
    this.guard();
    const all = [...this.rows.values()].filter(r => (r.seq ?? 0) > cursor).sort((a, b) => a.seq! - b.seq!);
    const page = all.slice(0, limit);
    return { records: structuredClone(page), cursor: page.length ? page[page.length - 1].seq! : cursor, more: all.length > limit };
  }
  async push(items: PushItem[]): Promise<PushResult> {
    this.guard(); this.pushCalls++;
    const res: PushResult = { accepted: [], conflicts: [] };
    for (const it of items) {
      const cur = this.rows.get(it.id);
      if (cur && cur.serverRev !== it.expectedServerRev) { res.conflicts.push(structuredClone(cur)); continue; }
      const serverRev = (cur?.serverRev ?? 0) + 1;
      this.rows.set(it.id, { id: it.id, type: it.type, json: it.json, updatedAt: it.updatedAt, deleted: it.deleted, serverRev, seq: ++this.seq });
      res.accepted.push({ id: it.id, serverRev });
    }
    return res;
  }
  async verify() { this.guard(); return { count: this.rows.size, checksum: await checksum([...this.rows.values()].map(r => `${r.id}:${r.serverRev}`)) }; }
  async uploadMedia(id: string, _n: string, mime: string, base64: string) { this.guard(); const f = `drive-${id}`; this.media.set(f, { base64, mime }); return { driveFileId: f }; }
  async downloadMedia(f: string) { this.guard(); const m = this.media.get(f); if (!m) throw new Error('file not found'); return m; }
}
