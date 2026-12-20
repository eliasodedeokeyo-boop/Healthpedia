import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import JSZip from 'jszip';
import { IDBFactory } from 'fake-indexeddb';
import { MemoryStore, IdbStore } from '../src/core/store';
import { Repo } from '../src/core/repo';
import { search, relationshipGroups } from '../src/core/search';
import { exportPackage, inspectPackage, importPackage } from '../src/core/package';
import { SyncEngine, MemoryTransport, AppsScriptTransport } from '../src/core/sync';
import { exportAs, defaultDocOptions, buildEntries } from '../src/core/exporters';
import { makeSlides, splitText } from '../src/core/studio';
import { installStructure, installStarterPack } from '../src/core/seed';
import { translationStatus, pickLang } from '../src/core/schema';
import { sha256Hex } from '../src/core/util';

const mk = async () => { const r = new Repo(new MemoryStore()); await r.load(); return r; };
const noSleep = async () => {};

async function sampleContent(repo: Repo) {
  const ref = await repo.create('reference', { title: 'NIH ODS Magnesium', url: 'https://ods.od.nih.gov/', evidence: 'A', verified: true, source: 'NIH' }, { status: 'published' });
  const mg = await repo.create('mineral', { name: { en: 'Magnesium', sw: 'Magnesiamu' }, functions: { en: 'Muscle and nerve function.' }, foodSources: { en: 'Spinach\nAlmonds' }, references: [ref.id] }, { status: 'published' });
  const heart = await repo.create('organ', { name: { en: 'Heart', sw: 'Moyo' }, functions: { en: 'Pumps blood.' }, diseases: [], references: [] }, { status: 'published' });
  const dz = await repo.create('disease', { name: { en: 'Hypertension', sw: 'Shinikizo la damu' }, symptoms: { en: 'Often none' }, causes: { en: 'Many' }, references: [ref.id], anatomyRefs: [heart.id], vitamins: [], minerals: [mg.id], emergency: false }, { status: 'published' });
  return { ref, mg, heart, dz };
}

describe('repository', () => {
  it('creates, edits, versions, duplicates, soft-deletes and restores', async () => {
    const repo = await mk();
    const r = await repo.create('food', { name: { en: 'Spinach', sw: 'Mchicha' } });
    expect(r.status).toBe('draft');
    await repo.update(r.id, { data: { kcal: 23 } });
    await repo.update(r.id, { data: { kcal: 25 } });
    const h = await repo.history(r.id);
    expect(h.length).toBe(3);
    const dup = await repo.duplicate(r.id);
    expect(dup.data.name.en).toBe('Spinach (copy)');
    await repo.revertTo(r.id, h[2].id);
    expect(repo.get(r.id)!.data.kcal).toBeUndefined();
    await repo.remove(r.id);
    expect(repo.get(r.id)).toBeUndefined();
    expect(repo.getRaw(r.id)!.deleted).toBe(true);
    await repo.restore(r.id);
    expect(repo.get(r.id)).toBeDefined();
  });

  it('blocks publishing medical content without references, allows with force', async () => {
    const repo = await mk();
    const d = await repo.create('disease', { name: { en: 'Malaria', sw: 'Malaria' } });
    await expect(repo.setStatus(d.id, 'published')).rejects.toThrow(/references/i);
    const ref = await repo.create('reference', { title: 'WHO' });
    await repo.update(d.id, { data: { references: [ref.id] } });
    const p = await repo.setStatus(d.id, 'published');
    expect(p.status).toBe('published');
  });

  it('persists across restart (IndexedDB)', async () => {
    const factory = new IDBFactory();
    const a = new Repo(new IdbStore('t', factory)); await a.load();
    const r = await a.create('vitamin', { name: { en: 'Vitamin C', sw: 'Vitamini C' } }, { status: 'published' });
    await a.saveSettings({ language: 'sw' });
    await a.saveNav([{ id: 'x', label: { en: 'X', sw: 'X' }, enabled: true, order: 0, route: '/' }]);
    const b = new Repo(new IdbStore('t', factory)); await b.load();
    expect(b.get(r.id)!.data.name.sw).toBe('Vitamini C');
    expect(b.settings.language).toBe('sw');
    expect(b.nav[0].id).toBe('x');
  });

  it('structure install is idempotent and uses stable ids', async () => {
    const repo = await mk();
    const n1 = await installStructure(repo); const n2 = await installStructure(repo);
    expect(n1).toBeGreaterThan(40); expect(n2).toBe(0);
    expect(repo.list('category').length).toBe(21);
    expect(repo.get('cat-blood')!.data.name.sw).toBe('Damu');
    expect(repo.nav.length).toBe(18);
  });
});

describe('bilingual content and search', () => {
  it('searches both languages regardless of UI language, ranks title hits first', async () => {
    const repo = await mk(); await sampleContent(repo);
    expect(search(repo, 'moyo')[0].record.data.name.en).toBe('Heart');
    expect(search(repo, 'heart')[0].record.data.name.sw).toBe('Moyo');
    expect(search(repo, 'shinikizo')[0].record.data.name.en).toBe('Hypertension');
    expect(search(repo, 'spinach')[0].record.type).toBe('mineral');      // matched via food sources
    expect(search(repo, 'zzzz')).toHaveLength(0);
  });
  it('flags missing translations instead of auto-translating', async () => {
    const repo = await mk(); const { dz } = await sampleContent(repo);
    expect(pickLang(dz.data.symptoms, 'sw').missing).toBe(true);
    expect(translationStatus(dz).complete).toBe(false);
  });
  it('relationships are those the admin set, plus backlinks', async () => {
    const repo = await mk(); const { dz, mg, heart } = await sampleContent(repo);
    const g = relationshipGroups(repo, mg);
    expect(g.find(x => x.type === 'disease')!.records[0].id).toBe(dz.id);   // backlink
    const g2 = relationshipGroups(repo, dz).map(x => x.type);
    expect(g2).toContain('mineral'); expect(g2).toContain('organ');
    expect(relationshipGroups(repo, heart).some(x => x.type === 'disease')).toBe(true);
  });
});

describe('portable packages', () => {
  it('round-trips data, media and config into a fresh independent install', async () => {
    const a = await mk(); await installStructure(a); const c = await sampleContent(a);
    await a.putMedia({ name: 'heart.png', mime: 'image/png', bytes: new Uint8Array([1, 2, 3, 4]) });
    await a.saveSettings({ sync: { url: 'https://secret', token: 'SECRET' } } as any);
    const { bytes, manifest } = await exportPackage(a, { includeMedia: true });
    expect(manifest.counts.disease).toBe(1);
    const zip = await JSZip.loadAsync(bytes);
    expect(await zip.file('config/config.json')!.async('string')).not.toContain('SECRET');   // credentials never exported
    const b = await mk();
    const insp = await inspectPackage(bytes, b);
    expect(insp.ok).toBe(true); expect(insp.byType.disease.new).toBe(1);
    const rep = await importPackage(bytes, b, { mode: 'merge', includeConfig: true });
    expect(rep.added).toBeGreaterThan(20); expect(rep.mediaWritten).toBe(1);
    expect(b.get(c.dz.id)!.data.name.sw).toBe('Shinikizo la damu');
    expect(b.nav.length).toBe(18);
    expect((await b.getBlob(b.list('media')[0].id))!.bytes.length).toBe(4);
    // importing again changes nothing
    const again = await importPackage(bytes, b, { mode: 'merge' });
    expect(again.added).toBe(0); expect(again.updated).toBe(0);
  });

  it('detects corruption, bad format, duplicates, newer versions and missing media', async () => {
    const a = await mk(); await sampleContent(a);
    const { bytes } = await exportPackage(a, { includeMedia: true });
    expect((await inspectPackage(new Uint8Array([1, 2, 3]), a)).ok).toBe(false);
    const z = await JSZip.loadAsync(bytes);
    z.file('data/disease.json', '[]');                                    // tamper → checksum mismatch
    const tampered = await z.generateAsync({ type: 'uint8array' });
    const r1 = await inspectPackage(tampered, a);
    expect(r1.ok).toBe(false); expect(r1.corrupt).toContain('data/disease.json');
    const z2 = await JSZip.loadAsync(bytes);
    const mf = JSON.parse(await z2.file('manifest.json')!.async('string')); mf.formatVersion = 99; z2.file('manifest.json', JSON.stringify(mf));
    expect((await inspectPackage(await z2.generateAsync({ type: 'uint8array' }), a)).errors.join()).toMatch(/newer/);
    const z3 = await JSZip.loadAsync(bytes);
    const arr = JSON.parse(await z3.file('data/mineral.json')!.async('string')); z3.file('data/mineral.json', JSON.stringify([arr[0], arr[0]]));
    const m3 = JSON.parse(await z3.file('manifest.json')!.async('string')); m3.files['data/mineral.json'] = await sha256Hex(JSON.stringify([arr[0], arr[0]])); z3.file('manifest.json', JSON.stringify(m3));
    expect((await inspectPackage(await z3.generateAsync({ type: 'uint8array' }), a)).duplicateIds.length).toBe(1);
    await expect(importPackage(tampered, a, { mode: 'merge' })).rejects.toThrow(/validation failed/);
  });

  it('merge keeps newer local edits; replace backs up first and soft-deletes (never destroys)', async () => {
    const a = await mk(); const c = await sampleContent(a);
    const { bytes } = await exportPackage(a);
    await a.update(c.mg.id, { data: { functions: { en: 'LOCAL NEWER EDIT' } } });
    const rep = await importPackage(bytes, a, { mode: 'merge', onConflict: 'keep-newer' });
    expect(rep.updated).toBe(0);
    expect(a.get(c.mg.id)!.data.functions.en).toBe('LOCAL NEWER EDIT');
    const extra = await a.create('food', { name: { en: 'Extra', sw: '' } });
    const rr = await importPackage(bytes, a, { mode: 'replace' });
    expect(rr.backup!.length).toBeGreaterThan(100);
    expect(rr.tombstoned).toBe(1);
    expect(a.get(extra.id)).toBeUndefined();
    expect(a.getRaw(extra.id)!.deleted).toBe(true);          // recoverable
    expect(a.get(c.mg.id)!.data.functions.en).toBe('Muscle and nerve function.');
  });

  it('selective export pulls in linked references and categories', async () => {
    const a = await mk(); await installStructure(a); const c = await sampleContent(a);
    await a.update(c.dz.id, { categoryIds: ['cat-heart-cardiovascular'] });
    const { manifest } = await exportPackage(a, { ids: [c.dz.id] });
    expect(manifest.counts.disease).toBe(1); expect(manifest.counts.reference).toBe(1); expect(manifest.counts.category).toBe(1);
    expect(manifest.counts.mineral).toBeUndefined();
  });
});

describe('google sync engine', () => {
  const pair = async () => {
    const server = new MemoryTransport();
    const mkDev = async () => { const repo = await mk(); const eng = new SyncEngine(repo, server); eng.sleep = noSleep; return { repo, eng }; };
    return { server, A: await mkDev(), B: await mkDev() };
  };

  it('initial transfer uploads EVERYTHING and verifies checksum; second device receives it', async () => {
    const { server, A, B } = await pair();
    await installStructure(A.repo); await sampleContent(A.repo);
    const total = A.repo.all().length;
    const res = await A.eng.initialTransfer();
    expect(res.complete).toBe(true); expect(server.rows.size).toBe(total);
    const rb = await B.eng.sync();
    expect(rb.pulled).toBe(total); expect(rb.verified).toBe(true);
    expect(B.repo.all().length).toBe(total);
  });

  it('offline edits queue up and sync later; transient failures are retried', async () => {
    const { server, A } = await pair();
    const r = await A.repo.create('food', { name: { en: 'Rice', sw: 'Mchele' } });
    server.online = false;
    const off = await A.eng.sync();
    expect(off.error).toBeDefined(); expect(A.eng.state).toBe('offline');
    expect(A.repo.get(r.id)).toBeDefined(); expect(await A.eng.pendingCount()).toBe(1);   // nothing lost
    server.online = true; server.failNext = 2;                                               // two 503s then success
    const ok = await A.eng.sync();
    expect(ok.error).toBeUndefined(); expect(ok.pushed).toBe(1); expect(await A.eng.pendingCount()).toBe(0);
  });

  it('never overwrites newer cloud data: concurrent edits become a conflict, resolvable either way', async () => {
    const { server, A, B } = await pair();
    const r = await A.repo.create('mineral', { name: { en: 'Zinc', sw: '' }, functions: { en: 'v1' } });
    await A.eng.sync(); await B.eng.sync();
    await A.repo.update(r.id, { data: { functions: { en: 'from A' } } });
    await B.repo.update(r.id, { data: { functions: { en: 'from B' } } });
    await A.eng.sync();                                       // A wins the race
    const rep = await B.eng.sync();
    expect(rep.conflicts).toBe(1);
    expect(B.repo.get(r.id)!.data.functions.en).toBe('from B');                     // local edit not lost
    expect(JSON.parse(server.rows.get(r.id)!.json).data.functions.en).toBe('from A'); // cloud not clobbered
    const [c] = await B.eng.conflicts();
    expect(JSON.parse(c.remote.json).data.functions.en).toBe('from A');
    await B.eng.resolveConflict(r.id, 'local');
    const rep2 = await B.eng.sync();
    expect(rep2.conflicts).toBe(0);
    expect(JSON.parse(server.rows.get(r.id)!.json).data.functions.en).toBe('from B');
    await A.eng.sync(); expect(A.repo.get(r.id)!.data.functions.en).toBe('from B');
  });

  it('propagates deletions and uploads media to Drive', async () => {
    const { server, A, B } = await pair();
    const f = await A.repo.create('food', { name: { en: 'Gone', sw: '' } });
    const m = await A.repo.putMedia({ name: 'x.png', mime: 'image/png', bytes: new Uint8Array([9, 8, 7]) });
    const r1 = await A.eng.sync(); expect(r1.mediaUploaded).toBe(1);
    expect(A.repo.get(m.id)!.data.driveFileId).toMatch(/^drive-/);
    await B.eng.sync();
    expect(B.repo.get(f.id)).toBeDefined();
    const blob = await B.eng.fetchMedia(m.id);
    expect([...blob!.bytes]).toEqual([9, 8, 7]);                      // downloaded from Drive on demand
    await A.repo.remove(f.id); await A.eng.sync(); await B.eng.sync();
    expect(B.repo.get(f.id)).toBeUndefined();
    expect(server.rows.get(f.id)!.deleted).toBe(true);
  });

  it('pages large pulls and batches pushes (quota friendly)', async () => {
    const { server, A, B } = await pair();
    for (let i = 0; i < 250; i++) await A.repo.create('food', { name: { en: 'F' + i, sw: '' } });
    await A.eng.sync(); expect(server.pushCalls).toBe(3);               // 100 per batch
    const rep = await B.eng.sync(); expect(rep.pulled).toBe(250); expect(rep.verified).toBe(true);
  });

  it('Apps Script transport maps HTTP and auth errors', async () => {
    const t = new AppsScriptTransport('https://x', 'tok', (async () => new Response(JSON.stringify({ ok: false, code: 'AUTH', error: 'Invalid token' }))) as any);
    await expect(t.ping()).rejects.toMatchObject({ fatal: true });
    const t2 = new AppsScriptTransport('https://x', 'tok', (async () => new Response('<html>', { status: 200 })) as any);
    await expect(t2.ping()).rejects.toThrow(/did not return JSON/);
  });
});

describe('exports', () => {
  it('produces valid PDF, DOCX, HTML, CSV, JSON in English, Kiswahili and both', async () => {
    const repo = await mk(); const c = await sampleContent(repo);
    const ids = [c.dz.id, c.mg.id, c.heart.id];
    const o = defaultDocOptions(repo); o.title = 'Test book';
    for (const lang of ['en', 'sw', 'both'] as const) {
      const pdf = await exportAs('pdf', repo, ids, { ...o, lang }) as any;
      expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe('%PDF-');
    }
    const docx = await exportAs('docx', repo, ids, o) as any;
    expect(docx.bytes[0]).toBe(0x50); expect(docx.bytes[1]).toBe(0x4b);
    const z = await JSZip.loadAsync(docx.bytes);
    expect(await z.file('word/document.xml')!.async('string')).toContain('Hypertension');
    const html = (await exportAs('html', repo, ids, { ...o, lang: 'sw' }) as any).bytes as string;
    expect(html).toContain('Shinikizo la damu'); expect(html).toContain('Not available in Kiswahili');   // missing translation flagged
    const csv = (await exportAs('csv', repo, ids, o) as any).bytes as string;
    expect(csv).toContain('name_sw'); expect(csv).toContain('Magnesiamu');
    expect(JSON.parse((await exportAs('json', repo, ids, o) as any).bytes)).toHaveLength(3);
  });
  it('exports 400 records into one PDF without losing any', async () => {
    const repo = await mk(); const ids: string[] = [];
    for (let i = 0; i < 400; i++) ids.push((await repo.create('food', { name: { en: 'Food ' + i, sw: 'Chakula ' + i }, description: { en: 'Text '.repeat(60) } })).id);
    const o = defaultDocOptions(repo);
    expect(buildEntries(repo, ids, o).length).toBe(400);
    const pdf = await exportAs('pdf', repo, ids, o) as any;
    expect(pdf.bytes.length).toBeGreaterThan(50_000);
  });
  it('summary mode keeps safety fields', async () => {
    const repo = await mk();
    const d = await repo.create('herb', { name: { en: 'Aloe', sw: '' }, description: { en: 'A plant' }, traditionalUses: { en: 'long text' }, toxicity: { en: 'DO NOT' } });
    const o = { ...defaultDocOptions(repo), lang: 'en' as const, detail: 'summary' as const };
    const labels = buildEntries(repo, [d.id], o)[0].blocks.map(b => b.label);
    expect(labels).toContain('Plant description'); expect(labels).toContain('Toxicity information'); expect(labels).not.toContain('Traditional medicinal applications');
  });
});

describe('social studio', () => {
  it('builds slides only from filled fields and never invents content', async () => {
    const repo = await mk(); const c = await sampleContent(repo);
    const slides = makeSlides(repo, c.mg.id, 'mineral', 'en');
    const titles = slides.map(s => s.title);
    expect(titles[0]).toBe('Magnesium');
    expect(titles).toContain('Functions'); expect(titles).toContain('Food sources');
    expect(titles).not.toContain('Deficiency');                 // empty in DB → skipped
    expect(slides[slides.length - 1].kind).toBe('refs');
    expect(slides[slides.length - 1].items[0]).toContain('NIH');
    expect(makeSlides(repo, c.mg.id, 'mineral', 'sw').some(s => s.title === 'Functions')).toBe(false);   // no Swahili text → no slide
  });
  it('splits long text on sentence boundaries', () => {
    const parts = splitText('One sentence here. '.repeat(40), 200);
    expect(parts.length).toBeGreaterThan(2); expect(parts.every(p => p.length <= 220)).toBe(true);
  });
});

describe('starter pack', () => {
  it('installs as unreviewed drafts with references', async () => {
    const repo = await mk(); await installStarterPack(repo);
    expect(repo.list('organ').every(o => o.status === 'draft' && o.review === 'unreviewed')).toBe(true);
    expect(repo.get('mineral-magnesium')!.data.references).toEqual(['ref-nih-ods-magnesium']);
  });
});
