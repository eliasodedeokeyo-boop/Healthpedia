import { CustomField, ContentType, RecordBase, ReviewStatus, Status, TYPE_DEFS, fieldsFor, recordTitle, CONTENT_TYPES } from './schema';
import { Store } from './store';
import { nowIso, uuid } from './util';

export interface HistoryEntry { id: string; recordId: string; rev: number; at: string; by: string; action: string; snapshot: RecordBase }
export interface SyncMeta { id: string; dirty: boolean; serverRev: number; syncedAt?: string }
export interface MediaBlob { id: string; mime: string; bytes: Uint8Array; name: string }

export interface NavItem { id: string; label: { en: string; sw: string }; enabled: boolean; order: number; route: string }
export interface HomeConfig { heroTitle: { en: string; sw: string }; heroSubtitle: { en: string; sw: string }; featuredIds: string[]; showDisclaimer: boolean }

export const DEFAULT_SETTINGS = {
  language: 'en', theme: 'light', fontSize: 16, mode: 'independent' as 'independent' | 'personal',
  brand: { name: 'Healthpedia', logoMediaId: '', primary: '#0f5c63', accent: '#c46a2d', font: 'Georgia, serif' },
  requireReferencesToPublish: true,
  disclaimer: {
    en: 'Educational reference only. This application does not diagnose, prescribe or replace care from a qualified health professional. Never stop prescribed medicine or delay seeking care because of anything you read here.',
    sw: 'Rejea ya kielimu pekee. Programu hii haitambui magonjwa, haiandiki dawa wala kuchukua nafasi ya huduma ya mtaalamu wa afya. Usiache dawa ulizoandikiwa wala kuchelewa kutafuta matibabu kwa sababu ya kitu ulichosoma hapa.'
  },
  pdf: { pageSize: 'a4', orientation: 'portrait', fontSize: 11, cover: true, toc: true, pageNumbers: true, header: '', footer: '' },
  sync: { url: '', token: '', auto: true, intervalMin: 5, lastCursor: 0, lastSyncAt: '', driveFolderId: '', sheetUrl: '' },
  adminHash: '', adminSalt: '', setupDone: false
};
export type Settings = typeof DEFAULT_SETTINGS;

export type Listener = () => void;

/** The single gateway through which the UI mutates content. Keeps history, tombstones and sync flags consistent. */
export class Repo {
  private records = new Map<string, RecordBase>();
  private listeners = new Set<Listener>();
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  customFields: CustomField[] = [];
  nav: NavItem[] = [];
  home: HomeConfig = { heroTitle: { en: 'Understand the human body', sw: 'Elewa mwili wa binadamu' }, heroSubtitle: { en: 'Anatomy, physiology, nutrition and evidence-based natural health.', sw: 'Anatomia, fiziolojia, lishe na afya asilia inayotegemea ushahidi.' }, featuredIds: [], showDisclaimer: true };
  author = 'local';

  constructor(public store: Store) {}

  async load() {
    const [recs, saved] = await Promise.all([this.store.getAll<RecordBase>('records'), this.store.getAll<any>('settings')]);
    this.records.clear();
    for (const r of recs) this.records.set(r.id, r);
    const byKey = new Map<string, any>((await this.store.keys('settings')).map((k, i) => [k, saved[i]]));
    // IndexedDB getAll/keys are in the same key order, so zip is safe.
    this.settings = deepMerge(structuredClone(DEFAULT_SETTINGS), byKey.get('app') ?? {});
    this.customFields = byKey.get('customFields') ?? [];
    this.nav = byKey.get('nav') ?? [];
    this.home = byKey.get('home') ?? this.home;
    this.emit();
  }

  subscribe(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.version++; for (const l of this.listeners) l(); }
  version = 0;

  // ---------- reading ----------
  get(id: string) { const r = this.records.get(id); return r && !r.deleted ? r : undefined; }
  /** Including tombstones – used by sync. */
  getRaw(id: string) { return this.records.get(id); }
  all(opts: { includeDeleted?: boolean } = {}) { return [...this.records.values()].filter(r => opts.includeDeleted || !r.deleted); }
  list(type: ContentType, opts: { status?: Status | 'any'; categoryId?: string } = {}) {
    return this.all().filter(r => r.type === type
      && (opts.status === undefined || opts.status === 'any' || r.status === opts.status)
      && (!opts.categoryId || r.categoryIds.includes(opts.categoryId)));
  }
  counts() { const c: Record<string, number> = {}; for (const t of CONTENT_TYPES) c[t] = 0; for (const r of this.all()) c[r.type]++; return c; }
  fields(type: ContentType) { return fieldsFor(type, this.customFields); }
  /** Records that link *to* this id (relationships are administrator-managed, never inferred). */
  backlinks(id: string): RecordBase[] {
    const out: RecordBase[] = [];
    for (const r of this.all()) {
      if (r.id === id) continue;
      for (const f of this.fields(r.type)) {
        if (f.kind === 'refs' && Array.isArray(r.data[f.key]) && r.data[f.key].includes(id)) { out.push(r); break; }
      }
      if (r.type === 'quiz' && r.data.about?.includes?.(id) && !out.includes(r)) out.push(r);
    }
    return out;
  }
  forwardLinks(r: RecordBase): RecordBase[] {
    const ids = new Set<string>();
    for (const f of this.fields(r.type)) if (f.kind === 'refs' && Array.isArray(r.data[f.key])) r.data[f.key].forEach((i: string) => ids.add(i));
    return [...ids].map(i => this.get(i)).filter(Boolean) as RecordBase[];
  }

  // ---------- writing ----------
  private async persist(r: RecordBase, action: string, markDirty = true) {
    this.records.set(r.id, r);
    const hist: HistoryEntry = { id: uuid(), recordId: r.id, rev: r.rev, at: r.updatedAt, by: r.updatedBy, action, snapshot: structuredClone(r) };
    await this.store.put('records', r.id, r);
    await this.store.put('history', hist.id, hist);
    if (markDirty) {
      const m = (await this.store.get<SyncMeta>('syncmeta', r.id)) ?? { id: r.id, dirty: true, serverRev: 0 };
      await this.store.put('syncmeta', r.id, { ...m, dirty: true });
    }
  }

  async create(type: ContentType, data: Record<string, any> = {}, opts: Partial<Pick<RecordBase, 'status' | 'categoryIds' | 'id' | 'review'>> = {}): Promise<RecordBase> {
    const ts = nowIso();
    const r: RecordBase = { id: opts.id ?? uuid(), type, status: opts.status ?? 'draft', review: opts.review ?? 'unreviewed', categoryIds: opts.categoryIds ?? [], data, rev: 1, createdAt: ts, updatedAt: ts, updatedBy: this.author };
    await this.persist(r, 'create');
    this.emit();
    return r;
  }

  async update(id: string, patch: { data?: Record<string, any>; categoryIds?: string[]; review?: ReviewStatus }, action = 'edit'): Promise<RecordBase> {
    const cur = this.get(id);
    if (!cur) throw new Error(`Record ${id} not found`);
    const next: RecordBase = { ...cur, data: patch.data ? { ...cur.data, ...patch.data } : cur.data, categoryIds: patch.categoryIds ?? cur.categoryIds, review: patch.review ?? cur.review, rev: cur.rev + 1, updatedAt: nowIso(), updatedBy: this.author };
    await this.persist(next, action);
    this.emit();
    return next;
  }

  /** Returns blocking errors and non-blocking warnings for publishing. */
  publishChecks(r: RecordBase): { errors: string[]; warnings: string[] } {
    const errors: string[] = [], warnings: string[] = [];
    const title = recordTitle(r, 'en');
    const titleSw = recordTitle(r, 'sw');
    if (title.missing && titleSw.missing) errors.push('A title is required in at least one language.');
    if (title.missing !== titleSw.missing) warnings.push(`Title is missing in ${title.missing ? 'English' : 'Kiswahili'}; users of that language will see a "not available" notice.`);
    const medical: ContentType[] = ['disease', 'herb', 'vitamin', 'mineral', 'supplement', 'medicine', 'food'];
    if (medical.includes(r.type)) {
      const refs = r.data.references;
      if (!Array.isArray(refs) || refs.length === 0) (this.settings.requireReferencesToPublish ? errors : warnings).push('No references attached. Every important medical claim needs a source.');
      if (['disease', 'herb', 'supplement'].includes(r.type) && !r.data.evidence) warnings.push('No evidence classification (A–E) chosen.');
      if (r.type === 'herb' && !(r.data.contraindications?.en || r.data.contraindications?.sw) && !(r.data.safety?.en || r.data.safety?.sw)) warnings.push('Herb has no safety or contraindication information.');
    }
    if (r.review !== 'reviewed') warnings.push('Content has not been marked as reviewed.');
    return { errors, warnings };
  }

  async setStatus(id: string, status: Status, opts: { force?: boolean } = {}) {
    const cur = this.get(id);
    if (!cur) throw new Error('Record not found');
    if (status === 'published' && !opts.force) {
      const { errors } = this.publishChecks(cur);
      if (errors.length) throw new Error('Cannot publish: ' + errors.join(' '));
    }
    const next: RecordBase = { ...cur, status, rev: cur.rev + 1, updatedAt: nowIso(), updatedBy: this.author };
    await this.persist(next, status === 'published' ? 'publish' : status === 'archived' ? 'archive' : 'unpublish');
    this.emit();
    return next;
  }

  async duplicate(id: string): Promise<RecordBase> {
    const cur = this.get(id);
    if (!cur) throw new Error('Record not found');
    const data = structuredClone(cur.data);
    const key = TYPE_DEFS[cur.type].titleKey;
    const tv = data[key];
    if (typeof tv === 'string') data[key] = tv + ' (copy)';
    else if (tv && typeof tv === 'object') { for (const k of Object.keys(tv)) { if (tv[k]) tv[k] = `${tv[k]} (copy)`; } }
    return this.create(cur.type, data, { categoryIds: [...cur.categoryIds] });
  }

  /** Soft delete: keeps a tombstone so the deletion syncs and can be restored from history. */
  async remove(id: string) {
    const cur = this.get(id);
    if (!cur) return;
    const next: RecordBase = { ...cur, deleted: true, status: 'archived', rev: cur.rev + 1, updatedAt: nowIso(), updatedBy: this.author };
    await this.persist(next, 'delete');
    this.emit();
  }

  async restore(id: string) {
    const cur = this.records.get(id);
    if (!cur) return;
    const next: RecordBase = { ...cur, deleted: false, rev: cur.rev + 1, updatedAt: nowIso(), updatedBy: this.author };
    await this.persist(next, 'restore');
    this.emit();
  }

  async history(id: string): Promise<HistoryEntry[]> {
    return (await this.store.getAll<HistoryEntry>('history')).filter(h => h.recordId === id).sort((a, b) => b.rev - a.rev);
  }

  async revertTo(id: string, historyId: string) {
    const h = await this.store.get<HistoryEntry>('history', historyId);
    if (!h || h.recordId !== id) throw new Error('History entry not found');
    const cur = this.records.get(id)!;
    const next: RecordBase = { ...h.snapshot, deleted: false, rev: cur.rev + 1, updatedAt: nowIso(), updatedBy: this.author };
    await this.persist(next, `revert to rev ${h.rev}`);
    this.emit();
    return next;
  }

  /** Used by import: store a record with history + dirty flag so it will sync. */
  async putImported(r: RecordBase, action: string) {
    const prev = this.records.get(r.id);
    const next: RecordBase = { ...r, rev: Math.max(prev?.rev ?? 0, r.rev) + 1 };
    await this.persist(next, action);
    return next;
  }

  /** Used by sync: write a record exactly as given (no rev bump). */
  async applyExternal(r: RecordBase, opts: { dirty: boolean; serverRev?: number } = { dirty: false }) {
    this.records.set(r.id, r);
    await this.store.put('records', r.id, r);
    const m = (await this.store.get<SyncMeta>('syncmeta', r.id)) ?? { id: r.id, dirty: false, serverRev: 0 };
    await this.store.put('syncmeta', r.id, { ...m, dirty: opts.dirty, serverRev: opts.serverRev ?? m.serverRev, syncedAt: opts.dirty ? m.syncedAt : nowIso() });
  }
  notify() { this.emit(); }

  // ---------- settings ----------
  async saveSettings(patch: Partial<Settings>) {
    this.settings = deepMerge(this.settings, patch as any);
    await this.store.put('settings', 'app', this.settings);
    this.emit();
  }
  async saveNav(nav: NavItem[]) { this.nav = nav; await this.store.put('settings', 'nav', nav); this.emit(); }
  async saveHome(h: HomeConfig) { this.home = h; await this.store.put('settings', 'home', h); this.emit(); }
  async saveCustomFields(f: CustomField[]) { this.customFields = f; await this.store.put('settings', 'customFields', f); this.emit(); }

  // ---------- media ----------
  async putMedia(file: { name: string; mime: string; bytes: Uint8Array }, meta: { title?: string; kind?: string; license?: string; caption?: string } = {}) {
    const { sha256Hex } = await import('./util');
    const sha = await sha256Hex(file.bytes);
    const rec = await this.create('media', {
      title: meta.title ?? file.name, kind: meta.kind ?? guessKind(file.mime), mime: file.mime, sizeBytes: String(file.bytes.length), sha256: sha,
      license: meta.license ?? '', caption: { en: meta.caption ?? '' }, alt: ''
    }, { status: 'published' });
    await this.store.put('blobs', rec.id, { id: rec.id, mime: file.mime, bytes: file.bytes, name: file.name } as MediaBlob);
    return rec;
  }
  getBlob(id: string) { return this.store.get<MediaBlob>('blobs', id); }
}

function guessKind(mime: string) { return mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'document'; }

export function deepMerge<T extends Record<string, any>>(base: T, patch: Record<string, any>): T {
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) (base as any)[k] = deepMerge(base[k], v);
    else (base as any)[k] = v;
  }
  return base;
}
