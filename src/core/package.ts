import JSZip from 'jszip';
import { Repo, MediaBlob } from './repo';
import { CONTENT_TYPES, ContentType, RecordBase } from './schema';
import { nowIso, sha256Hex, stableStringify } from './util';

export const PACKAGE_FORMAT = 'healthpedia-package';
export const PACKAGE_VERSION = 1;
export const APP_VERSION = '0.1.0';

export interface ExportOptions {
  types?: ContentType[];            // default: all
  categoryIds?: string[];           // only records in these categories (+ structural records)
  ids?: string[];                   // explicit selection (e.g. selected diseases)
  includeMedia?: boolean;
  includeConfig?: boolean;
  includeDrafts?: boolean;          // default true
  includeLinked?: boolean;          // pull in referenced references & categories (default true)
}

export interface Manifest {
  format: typeof PACKAGE_FORMAT; formatVersion: number; appVersion: string; createdAt: string;
  counts: Record<string, number>; files: Record<string, string>; media: string[]; hasConfig: boolean;
}

function selectRecords(repo: Repo, o: ExportOptions): RecordBase[] {
  const types = new Set(o.types ?? CONTENT_TYPES);
  let recs = repo.all().filter(r => types.has(r.type) && (o.includeDrafts !== false || r.status === 'published'));
  if (o.ids?.length) { const s = new Set(o.ids); recs = recs.filter(r => s.has(r.id)); }
  if (o.categoryIds?.length) { const s = new Set(o.categoryIds); recs = recs.filter(r => r.type === 'category' ? s.has(r.id) : r.categoryIds.some(c => s.has(c))); }
  if (o.includeLinked !== false && (o.ids?.length || o.categoryIds?.length)) {
    const have = new Set(recs.map(r => r.id));
    const add = (id?: string) => { if (id && !have.has(id)) { const x = repo.get(id); if (x) { recs.push(x); have.add(id); } } };
    for (const r of [...recs]) {
      r.categoryIds.forEach(add);
      for (const f of repo.fields(r.type)) if (f.kind === 'refs' && f.refTypes?.includes('reference')) (r.data[f.key] ?? []).forEach(add);
      if (r.type === 'chapter') add(r.data.parent);
    }
  }
  return recs;
}

export async function exportPackage(repo: Repo, o: ExportOptions = {}): Promise<{ bytes: Uint8Array; manifest: Manifest }> {
  const zip = new JSZip();
  const recs = selectRecords(repo, o);
  const files: Record<string, string> = {};
  const counts: Record<string, number> = {};
  const add = async (path: string, content: string | Uint8Array) => {
    zip.file(path, content);
    files[path] = await sha256Hex(content);
  };
  for (const type of CONTENT_TYPES) {
    const list = recs.filter(r => r.type === type);
    if (!list.length) continue;
    counts[type] = list.length;
    await add(`data/${type}.json`, JSON.stringify(list, null, 1));
  }
  const media: string[] = [];
  if (o.includeMedia) {
    for (const r of recs.filter(r => r.type === 'media')) {
      const b = await repo.getBlob(r.id);
      if (b) { await add(`media/${r.id}`, b.bytes); media.push(r.id); }
    }
  }
  let hasConfig = false;
  if (o.includeConfig !== false) {
    const { sync, adminHash, adminSalt, ...safeSettings } = repo.settings;   // never export credentials
    await add('config/config.json', JSON.stringify({ settings: safeSettings, nav: repo.nav, home: repo.home, customFields: repo.customFields }, null, 1));
    hasConfig = true;
  }
  const manifest: Manifest = { format: PACKAGE_FORMAT, formatVersion: PACKAGE_VERSION, appVersion: APP_VERSION, createdAt: nowIso(), counts, files, media, hasConfig };
  zip.file('manifest.json', JSON.stringify(manifest, null, 1));
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return { bytes, manifest };
}

export interface InspectReport {
  ok: boolean; errors: string[]; warnings: string[]; manifest?: Manifest;
  byType: Record<string, { total: number; new: number; same: number; differing: number }>;
  duplicateIds: string[]; missingMedia: string[]; corrupt: string[];
}

async function openPackage(bytes: Uint8Array) {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes); } catch { throw new Error('This file is not a valid package (not a readable ZIP archive).'); }
  const mf = zip.file('manifest.json');
  if (!mf) throw new Error('Not a Healthpedia package: manifest.json is missing.');
  let manifest: Manifest;
  try { manifest = JSON.parse(await mf.async('string')); } catch { throw new Error('manifest.json is corrupted.'); }
  if (manifest.format !== PACKAGE_FORMAT) throw new Error('Not a Healthpedia package (wrong format marker).');
  return { zip, manifest };
}

export async function inspectPackage(bytes: Uint8Array, repo: Repo): Promise<InspectReport & { records?: RecordBase[] }> {
  const rep: InspectReport & { records?: RecordBase[] } = { ok: false, errors: [], warnings: [], byType: {}, duplicateIds: [], missingMedia: [], corrupt: [] };
  let zip: JSZip, manifest: Manifest;
  try { ({ zip, manifest } = await openPackage(bytes)); } catch (e: any) { rep.errors.push(e.message); return rep; }
  rep.manifest = manifest;
  if (manifest.formatVersion > PACKAGE_VERSION) rep.errors.push(`Package format v${manifest.formatVersion} is newer than this app supports (v${PACKAGE_VERSION}). Update the application.`);
  // integrity
  for (const [path, sum] of Object.entries(manifest.files ?? {})) {
    const f = zip.file(path);
    if (!f) { rep.corrupt.push(path); continue; }
    const actual = await sha256Hex(await f.async('uint8array'));
    if (actual !== sum) rep.corrupt.push(path);
  }
  if (rep.corrupt.length) rep.errors.push(`Corrupted or missing files in package: ${rep.corrupt.slice(0, 5).join(', ')}${rep.corrupt.length > 5 ? '…' : ''}`);
  const records: RecordBase[] = [];
  const seen = new Set<string>();
  for (const type of CONTENT_TYPES) {
    const f = zip.file(`data/${type}.json`);
    if (!f) continue;
    let list: RecordBase[];
    try { list = JSON.parse(await f.async('string')); } catch { rep.errors.push(`data/${type}.json is not valid JSON.`); continue; }
    const row = rep.byType[type] = { total: 0, new: 0, same: 0, differing: 0 };
    for (const r of list) {
      if (!r?.id || r.type !== type || typeof r.data !== 'object') { rep.errors.push(`Malformed ${type} record${r?.id ? ' ' + r.id : ''}.`); continue; }
      if (seen.has(r.id)) { rep.duplicateIds.push(r.id); continue; }
      seen.add(r.id); records.push(r); row.total++;
      const cur = repo.getRaw(r.id);
      if (!cur || cur.deleted) row.new++;
      else if (stableStringify({ d: cur.data, s: cur.status, c: cur.categoryIds }) === stableStringify({ d: r.data, s: r.status, c: r.categoryIds })) row.same++;
      else row.differing++;
    }
  }
  if (rep.duplicateIds.length) rep.warnings.push(`${rep.duplicateIds.length} duplicate record id(s) inside the package; only the first copy of each is used.`);
  for (const id of manifest.media ?? []) if (!zip.file(`media/${id}`)) rep.missingMedia.push(id);
  for (const r of records.filter(r => r.type === 'media')) if (!manifest.media?.includes(r.id)) rep.missingMedia.push(r.id);
  if (rep.missingMedia.length) rep.warnings.push(`${rep.missingMedia.length} media record(s) have no file in this package (metadata only).`);
  rep.ok = rep.errors.length === 0;
  rep.records = records;
  return rep;
}

export interface ImportOptions {
  mode: 'merge' | 'replace';
  /** merge conflict policy for records that exist locally with different content */
  onConflict?: 'keep-newer' | 'keep-local' | 'overwrite';
  types?: ContentType[]; categoryIds?: string[]; ids?: string[];
  includeConfig?: boolean;
}
export interface ImportReport { added: number; updated: number; skipped: number; tombstoned: number; mediaWritten: number; backup?: Uint8Array; notes: string[] }

export async function importPackage(bytes: Uint8Array, repo: Repo, o: ImportOptions): Promise<ImportReport> {
  const insp = await inspectPackage(bytes, repo);
  if (!insp.ok) throw new Error('Package validation failed: ' + insp.errors.join(' '));
  const { zip, manifest } = await openPackage(bytes);
  const rep: ImportReport = { added: 0, updated: 0, skipped: 0, tombstoned: 0, mediaWritten: 0, notes: [] };
  let recs = insp.records!;
  if (o.types?.length) recs = recs.filter(r => o.types!.includes(r.type));
  if (o.ids?.length) recs = recs.filter(r => o.ids!.includes(r.id));
  if (o.categoryIds?.length) recs = recs.filter(r => r.type === 'category' || r.categoryIds.some(c => o.categoryIds!.includes(c)));

  if (o.mode === 'replace') {
    // Safety net: always snapshot the current database first and hand it back to the caller.
    rep.backup = (await exportPackage(repo, { includeMedia: true, includeConfig: true })).bytes;
    const incoming = new Set(recs.map(r => r.id));
    const scope = new Set(o.types ?? CONTENT_TYPES);
    for (const cur of repo.all()) if (scope.has(cur.type) && !incoming.has(cur.id)) { await repo.remove(cur.id); rep.tombstoned++; }
    rep.notes.push('Existing records not in the package were moved to the recoverable trash (soft-deleted), not erased.');
  }
  const policy = o.onConflict ?? 'keep-newer';
  for (const r of recs) {
    const cur = repo.getRaw(r.id);
    if (!cur || cur.deleted) { await repo.putImported({ ...r, deleted: false }, 'import'); rep.added++; continue; }
    const same = stableStringify({ d: cur.data, s: cur.status, c: cur.categoryIds }) === stableStringify({ d: r.data, s: r.status, c: r.categoryIds });
    if (same) { rep.skipped++; continue; }
    const take = o.mode === 'replace' || policy === 'overwrite' || (policy === 'keep-newer' && r.updatedAt > cur.updatedAt);
    if (take) { await repo.putImported(r, 'import (overwrite)'); rep.updated++; } else rep.skipped++;
  }
  for (const id of manifest.media ?? []) {
    if (o.ids?.length && !o.ids.includes(id)) continue;
    const f = zip.file(`media/${id}`);
    const meta = repo.getRaw(id);
    if (f && meta) { await repo.store.put('blobs', id, { id, mime: meta.data.mime, name: meta.data.title, bytes: await f.async('uint8array') } as MediaBlob); rep.mediaWritten++; }
  }
  if (o.includeConfig && manifest.hasConfig) {
    const cfg = JSON.parse(await zip.file('config/config.json')!.async('string'));
    if (cfg.nav?.length) await repo.saveNav(cfg.nav);
    if (cfg.home) await repo.saveHome(cfg.home);
    if (cfg.customFields) await repo.saveCustomFields(cfg.customFields);
    if (cfg.settings) { const { language, theme, fontSize, ...rest } = cfg.settings; await repo.saveSettings(rest); }
  }
  repo.notify();
  return rep;
}
