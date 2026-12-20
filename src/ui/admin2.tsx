import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CONTENT_TYPES, ContentType, CustomField, FieldKind, Lang, RecordBase, TYPE_DEFS, pickLang } from '../core/schema';
import { search } from '../core/search';
import { DocOptions, ExportFormat, defaultDocOptions, exportAs } from '../core/exporters';
import { ExportOptions, ImportOptions, InspectReport, exportPackage, importPackage, inspectPackage } from '../core/package';
import { Conflict, SyncLogEntry } from '../core/sync';
import { FORMATS, Slide, TEMPLATES, blankDeck, exportSlides, makeSlides, renderSlide } from '../core/studio';
import { Title, downloadBlob, fileBytes, hashPass, pickFile, useApp, useRepo } from './ctx';

const TYPES = CONTENT_TYPES.filter(t => t !== 'media');

// ------------------------------------------------------------------ media
export function AdminMedia() {
  const { repo, sync, toast } = useApp(); useRepo();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const media = repo.list('media');
  useEffect(() => { let dead = false; (async () => { const m: Record<string, string> = {}; for (const r of media) { const b = await repo.getBlob(r.id); if (b) m[r.id] = URL.createObjectURL(new Blob([b.bytes as BlobPart], { type: b.mime })); } if (!dead) setUrls(m); })(); return () => { dead = true; }; }, [media.length, repo.version]);
  const upload = async () => {
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = 'image/*,video/*,application/pdf';
    i.onchange = async () => { for (const f of Array.from(i.files ?? [])) { if (f.size > 40 * 1048576) { toast(`${f.name} is larger than 40 MB`, true); continue; } await repo.putMedia({ name: f.name, mime: f.type || 'application/octet-stream', bytes: await fileBytes(f) }); } toast('Uploaded'); };
    i.click();
  };
  return (
    <div><div className="row" style={{ marginBottom: 12 }}><button className="btn" onClick={upload}>⬆ Upload images / videos / PDFs</button><small>Files are stored on this device and uploaded to Google Drive on sync (if connected). Use the file's media id in a record's "photos" or "animation" field.</small></div>
      <div className="grid">{media.map(m => <div key={m.id} className="card">
        {urls[m.id] ? (m.data.kind === 'image' ? <img src={urls[m.id]} alt={m.data.alt} style={{ width: '100%', borderRadius: 8, maxHeight: 160, objectFit: 'cover' }} /> : m.data.kind === 'video' ? <video src={urls[m.id]} controls style={{ width: '100%' }} /> : <a href={urls[m.id]} target="_blank" rel="noreferrer">Open file</a>) : <div className="notice">{m.data.driveFileId ? 'In Google Drive – ' : 'No file – '}{m.data.driveFileId && <a href="#" onClick={async e => { e.preventDefault(); try { await sync.fetchMedia(m.id); toast('Downloaded'); repo.notify(); } catch (x: any) { toast(x.message, true); } }}>download</a>}</div>}
        <b>{m.data.title}</b><div className="mono" style={{ wordBreak: 'break-all' }}>{m.id}</div><small>{m.data.mime} · {Math.round(Number(m.data.sizeBytes) / 1024)} KB</small>
        <div className="row" style={{ marginTop: 6 }}><a className="btn ghost sm" href={`#/admin/edit/${m.id}`}>Details</a><button className="btn danger sm" onClick={async () => { if (confirm('Delete this media record?')) { await repo.remove(m.id); await repo.store.delete('blobs', m.id); } }}>Delete</button></div></div>)}</div>
      {media.length === 0 && <div className="notice info">No media yet.</div>}</div>
  );
}

// ------------------------------------------------------------------ export center
export function AdminExport() {
  const { repo, toast } = useApp(); useRepo();
  const [types, setTypes] = useState<ContentType[]>(['disease']); const [cat, setCat] = useState(''); const [pick, setPick] = useState<Set<string>>(new Set()); const [q, setQ] = useState('');
  const [fmt, setFmt] = useState<ExportFormat>('pdf'); const [o, setO] = useState<DocOptions>(() => ({ ...defaultDocOptions(repo), title: 'Health Reference' })); const [busy, setBusy] = useState(''); const [onlyPub, setOnlyPub] = useState(false);
  const cats = repo.list('category');
  let pool = repo.all().filter(r => types.includes(r.type) && (!cat || r.categoryIds.includes(cat)) && (!onlyPub || r.status === 'published'));
  if (q) { const s = new Set(search(repo, q, { types }).map(h => h.record.id)); pool = pool.filter(r => s.has(r.id)); }
  pool.sort((a, b) => a.type.localeCompare(b.type) || (pickLang(a.data[TYPE_DEFS[a.type].titleKey], 'en').text).localeCompare(pickLang(b.data[TYPE_DEFS[b.type].titleKey], 'en').text));
  const ids = pick.size ? pool.filter(r => pick.has(r.id)).map(r => r.id) : pool.map(r => r.id);
  const set = <K extends keyof DocOptions>(k: K, v: DocOptions[K]) => setO(x => ({ ...x, [k]: v }));
  const run = async () => {
    if (!ids.length) return toast('Nothing selected', true);
    setBusy('Preparing…');
    try { const res = await exportAs(fmt, repo, ids, { ...o, includeDrafts: !onlyPub }, (d, t) => setBusy(`Rendering ${d}/${t}`)); downloadBlob(res.bytes as any, `${o.title.replace(/[^\w\- ]+/g, '').trim() || 'export'}.${res.ext}`, res.mime); toast(`Exported ${ids.length} record(s)`); }
    catch (e: any) { toast('Export failed: ' + e.message, true); } finally { setBusy(''); }
  };
  return (
    <div className="split" style={{ gridTemplateColumns: '1fr 360px', alignItems: 'start' }}>
      <div className="card"><h3>1 · What to export</h3>
        <div className="row">{TYPES.map(t => <label key={t} className="pill" style={{ cursor: 'pointer', background: types.includes(t) ? 'var(--pri)' : undefined, color: types.includes(t) ? 'var(--pri-ink)' : undefined }}><input hidden type="checkbox" checked={types.includes(t)} onChange={e => { setTypes(e.target.checked ? [...types, t] : types.filter(x => x !== t)); setPick(new Set()); }} />{TYPE_DEFS[t].plural}</label>)}</div>
        <div className="row" style={{ margin: '12px 0' }}><select value={cat} onChange={e => setCat(e.target.value)} style={{ width: 240 }}><option value="">Any body system</option>{cats.map(c => <option key={c.id} value={c.id}>{pickLang(c.data.name, 'en').text}</option>)}</select><input type="text" placeholder="Filter…" value={q} onChange={e => setQ(e.target.value)} style={{ width: 200 }} /><label className="row"><input type="checkbox" checked={onlyPub} onChange={e => setOnlyPub(e.target.checked)} />Published only</label></div>
        <div style={{ maxHeight: 320, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 10, padding: 8 }}>
          <div className="row"><button className="btn ghost sm" onClick={() => setPick(new Set(pool.map(r => r.id)))}>Select all</button><button className="btn ghost sm" onClick={() => setPick(new Set())}>Clear (= export everything listed)</button></div>
          {pool.map(r => <label key={r.id} className="row" style={{ padding: '2px 0' }}><input type="checkbox" checked={pick.has(r.id)} onChange={e => { const n = new Set(pick); e.target.checked ? n.add(r.id) : n.delete(r.id); setPick(n); }} /><span className="kind">{TYPE_DEFS[r.type].label}</span> <Title r={r} lang="en" /></label>)}</div>
        <p><b>{ids.length}</b> record(s) will be exported.</p></div>
      <div className="card"><h3>2 · Format & layout</h3>
        <select value={fmt} onChange={e => setFmt(e.target.value as ExportFormat)}>{['pdf', 'docx', 'html', 'csv', 'json'].map(f => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select>
        {['pdf', 'docx', 'html'].includes(fmt) && <>
          <label className="f">Document title</label><input type="text" value={o.title} onChange={e => set('title', e.target.value)} />
          <label className="f">Language</label><select value={o.lang} onChange={e => set('lang', e.target.value as any)}><option value="en">English</option><option value="sw">Kiswahili</option><option value="both">Both</option></select>
          <label className="f">Detail</label><select value={o.detail} onChange={e => set('detail', e.target.value as any)}><option value="detailed">Detailed</option><option value="summary">Summary (safety text always kept)</option></select>
          <div className="row" style={{ margin: '10px 0' }}>{(['cover', 'toc', 'references', 'pageNumbers'] as const).map(k => <label key={k} className="row"><input type="checkbox" checked={o[k]} onChange={e => set(k, e.target.checked)} />{k}</label>)}</div>
          {fmt === 'pdf' && <div className="split"><div><label className="f">Page</label><select value={o.pageSize} onChange={e => set('pageSize', e.target.value as any)}><option value="a4">A4</option><option value="letter">Letter</option><option value="a5">A5</option></select></div><div><label className="f">Orientation</label><select value={o.orientation} onChange={e => set('orientation', e.target.value as any)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div></div>}
          <label className="f">Font size: {o.fontSize}</label><input type="range" min="8" max="16" value={o.fontSize} onChange={e => set('fontSize', +e.target.value)} />
          <label className="f">Header</label><input type="text" value={o.header} onChange={e => set('header', e.target.value)} /><label className="f">Footer</label><input type="text" value={o.footer} onChange={e => set('footer', e.target.value)} placeholder={o.brand} /></>}
        <div style={{ marginTop: 14 }}><button className="btn" disabled={!!busy} onClick={run}>{busy || `⬇ Export ${fmt.toUpperCase()}`}</button></div></div>
    </div>
  );
}

// ------------------------------------------------------------------ studio
export function AdminStudio() {
  const { repo, toast } = useApp(); useRepo();
  const [tpl, setTpl] = useState('mineral'); const [lang, setLang] = useState<Lang>('en'); const [fmtId, setFmtId] = useState('ig-carousel'); const [rid, setRid] = useState(''); const [q, setQ] = useState('');
  const [slides, setSlides] = useState<Slide[]>([]); const [cur, setCur] = useState(0); const [maxS, setMaxS] = useState(8); const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<CanvasImageSource | null>(null); const [bg, setBg] = useState('#f7f4ee'); const [ink, setInk] = useState('#1d2a2c');
  const canvas = useRef<HTMLCanvasElement>(null);
  const t = TEMPLATES.find(x => x.id === tpl)!; const fmt = FORMATS.find(f => f.id === fmtId)!; const b = repo.settings.brand;
  const brand = { name: b.name, primary: b.primary, accent: b.accent, bg, ink, font: b.font, logo };
  const cands = t.free ? [] : (q ? search(repo, q, { types: t.types }).map(h => h.record) : repo.all().filter(r => t.types.includes(r.type))).slice(0, 30);
  useEffect(() => { (async () => { if (!b.logoMediaId) return setLogo(null); const blob = await repo.getBlob(b.logoMediaId); if (!blob) return; const img = new Image(); img.onload = () => setLogo(img); img.src = URL.createObjectURL(new Blob([blob.bytes as BlobPart], { type: blob.mime })); })(); }, [b.logoMediaId]);
  const generate = () => { if (t.free) { setSlides(blankDeck(tpl, lang)); setCur(0); return; } if (!rid) return toast('Pick a record first', true); const s = makeSlides(repo, rid, tpl, lang, { maxSlides: maxS }); if (s.length <= 1) toast('This record has no text in the selected language for this template — nothing is invented. Fill the fields first.', true); setSlides(s); setCur(0); };
  useEffect(() => { if (canvas.current && slides[cur]) renderSlide(canvas.current, slides[cur], brand, fmt, cur, slides.length, repo.settings.disclaimer[lang], t.accent); }, [slides, cur, fmtId, bg, ink, logo, b.primary, b.accent, b.font, b.name, lang, tpl]);
  const upd = (patch: Partial<Slide>) => setSlides(s => s.map((x, i) => i === cur ? { ...x, ...patch } : x));
  const doExport = async (kind: 'png' | 'jpg' | 'pdf' | 'zip') => { setBusy(true); try { const { blob, ext } = await exportSlides(slides, brand, fmt, repo.settings.disclaimer[lang], kind, t.accent); downloadBlob(blob, `${(slides[0]?.title || 'post').replace(/[^\w\- ]+/g, '')}-${fmt.id}.${ext}`, blob.type); } catch (e: any) { toast(e.message, true); } finally { setBusy(false); } };
  const s = slides[cur];
  return (
    <div className="split" style={{ gridTemplateColumns: '340px 1fr', alignItems: 'start' }}>
      <div className="col">
        <div className="card"><h3>Template</h3><select value={tpl} onChange={e => { setTpl(e.target.value); setSlides([]); setRid(''); }}>{TEMPLATES.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
          {!t.free && <><label className="f">Source record</label><input type="text" placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} /><select size={5} value={rid} onChange={e => setRid(e.target.value)} style={{ marginTop: 6 }}>{cands.map(r => <option key={r.id} value={r.id}>{TYPE_DEFS[r.type].label}: {pickLang(r.data[TYPE_DEFS[r.type].titleKey], 'en').text || pickLang(r.data[TYPE_DEFS[r.type].titleKey], 'sw').text}</option>)}</select></>}
          <div className="split"><div><label className="f">Language</label><select value={lang} onChange={e => setLang(e.target.value as Lang)}><option value="en">English</option><option value="sw">Kiswahili</option></select></div><div><label className="f">Max slides</label><input type="number" min="2" max="15" value={maxS} onChange={e => setMaxS(+e.target.value)} /></div></div>
          <label className="f">Format</label><select value={fmtId} onChange={e => setFmtId(e.target.value)}>{FORMATS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
          <div className="split"><div><label className="f">Background</label><input type="color" value={bg} onChange={e => setBg(e.target.value)} /></div><div><label className="f">Text</label><input type="color" value={ink} onChange={e => setInk(e.target.value)} /></div></div>
          <p><small>Brand name, logo, colours and font: Branding & PDF tab.</small></p>
          <button className="btn" onClick={generate}>Generate slides</button></div>
        {slides.length > 0 && <div className="card"><h3>Export</h3><div className="row"><button className="btn sm" disabled={busy} onClick={() => doExport('png')}>PNG</button><button className="btn sm" disabled={busy} onClick={() => doExport('jpg')}>JPG</button><button className="btn sm" disabled={busy} onClick={() => doExport('pdf')}>PDF</button><button className="btn sm ghost" disabled={busy} onClick={() => doExport('zip')}>ZIP of PNGs</button></div></div>}
      </div>
      <div>{slides.length === 0 ? <div className="notice info">Choose a template and record, then “Generate slides”. Slides are built only from text already in your database; empty fields produce no slide.</div> : <>
        <div className="row" style={{ marginBottom: 8 }}>{slides.map((x, i) => <button key={i} className={'btn sm ' + (i === cur ? '' : 'ghost')} onClick={() => setCur(i)}>{i + 1}</button>)}<button className="btn sm ghost" onClick={() => { setSlides([...slides.slice(0, -1), { kicker: '', title: 'New slide', body: '', items: [], kind: 'content' }, slides[slides.length - 1]]); }}>＋</button></div>
        <div className="split" style={{ gridTemplateColumns: '1.3fr 1fr', alignItems: 'start' }}>
          <canvas ref={canvas} className="preview" style={{ maxHeight: '70vh', objectFit: 'contain' }} />
          {s && <div className="card"><label className="f">Kicker</label><input type="text" value={s.kicker} onChange={e => upd({ kicker: e.target.value })} /><label className="f">Title</label><input type="text" value={s.title} onChange={e => upd({ title: e.target.value })} /><label className="f">Text</label><textarea value={s.body} onChange={e => upd({ body: e.target.value })} /><label className="f">Bullets (one per line)</label><textarea value={s.items.join('\n')} onChange={e => upd({ items: e.target.value.split('\n').filter(Boolean) })} />
            <label className="f">Style</label><select value={s.kind} onChange={e => upd({ kind: e.target.value as any })}><option value="cover">Cover</option><option value="content">Content</option><option value="safety">Safety / warning</option><option value="refs">References</option></select>
            <div className="row" style={{ marginTop: 8 }}><button className="btn ghost sm" disabled={cur === 0} onClick={() => { const a = [...slides]; [a[cur - 1], a[cur]] = [a[cur], a[cur - 1]]; setSlides(a); setCur(cur - 1); }}>↑</button><button className="btn ghost sm" disabled={cur === slides.length - 1} onClick={() => { const a = [...slides]; [a[cur + 1], a[cur]] = [a[cur], a[cur + 1]]; setSlides(a); setCur(cur + 1); }}>↓</button><button className="btn danger sm" onClick={() => { setSlides(slides.filter((_, i) => i !== cur)); setCur(Math.max(0, cur - 1)); }}>Remove</button></div></div>}
        </div></>}</div>
    </div>
  );
}

// ------------------------------------------------------------------ packages
export function AdminPackages() {
  const { repo, toast } = useApp(); useRepo();
  const [types, setTypes] = useState<ContentType[]>([]); const [cats, setCats] = useState<string[]>([]); const [media, setMedia] = useState(true); const [cfg, setCfg] = useState(true);
  const [file, setFile] = useState<Uint8Array | null>(null); const [fname, setFname] = useState(''); const [rep, setRep] = useState<InspectReport | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge'); const [conf, setConf] = useState<'keep-newer' | 'keep-local' | 'overwrite'>('keep-newer'); const [selTypes, setSelTypes] = useState<ContentType[]>([]); const [impCfg, setImpCfg] = useState(false);
  const categories = repo.list('category');
  const doExport = async () => { try { const o: ExportOptions = { types: types.length ? types : undefined, categoryIds: cats.length ? cats : undefined, includeMedia: media, includeConfig: cfg }; const { bytes, manifest } = await exportPackage(repo, o); downloadBlob(bytes, `healthpedia-${types.length || cats.length ? 'selection' : 'full'}-${new Date().toISOString().slice(0, 10)}.hpkg.zip`, 'application/zip'); toast(`Package created: ${Object.values(manifest.counts).reduce((a, b) => a + b, 0)} records`); } catch (e: any) { toast(e.message, true); } };
  const pickPkg = async () => { const f = await pickFile('.zip,.hpkg'); if (!f) return; const b = await fileBytes(f); setFile(b); setFname(f.name); setRep(await inspectPackage(b, repo)); setSelTypes([]); };
  const doImport = async () => {
    if (!file) return;
    if (mode === 'replace' && !confirm('Replace: current records that are not in the package will be moved to the trash (recoverable) and a backup file will be downloaded first. Continue?')) return;
    try { const o: ImportOptions = { mode, onConflict: conf, types: selTypes.length ? selTypes : undefined, includeConfig: impCfg }; const r = await importPackage(file, repo, o); if (r.backup) downloadBlob(r.backup, `healthpedia-before-import-${Date.now()}.hpkg.zip`, 'application/zip'); toast(`Imported: +${r.added} new, ${r.updated} updated, ${r.skipped} unchanged${r.tombstoned ? `, ${r.tombstoned} moved to trash` : ''}`); setRep(await inspectPackage(file, repo)); } catch (e: any) { toast(e.message, true); }
  };
  return (
    <div className="split" style={{ alignItems: 'start' }}>
      <div className="card"><h3>Create database package</h3><p><small>A ZIP of JSON data + media + configuration (without your Google credentials). Give it to anyone — they import it and need no access to your Sheet.</small></p>
        <label className="f">Limit to content types (none selected = everything)</label><div className="row">{TYPES.map(t => <label key={t} className="pill" style={{ cursor: 'pointer', background: types.includes(t) ? 'var(--pri)' : undefined, color: types.includes(t) ? 'var(--pri-ink)' : undefined }}><input hidden type="checkbox" checked={types.includes(t)} onChange={e => setTypes(e.target.checked ? [...types, t] : types.filter(x => x !== t))} />{TYPE_DEFS[t].plural}</label>)}</div>
        <label className="f">Limit to body systems</label><div className="row" style={{ maxHeight: 130, overflow: 'auto' }}>{categories.map(c => <label key={c.id} className="pill" style={{ cursor: 'pointer', background: cats.includes(c.id) ? 'var(--pri)' : undefined, color: cats.includes(c.id) ? 'var(--pri-ink)' : undefined }}><input hidden type="checkbox" checked={cats.includes(c.id)} onChange={e => setCats(e.target.checked ? [...cats, c.id] : cats.filter(x => x !== c.id))} />{pickLang(c.data.name, 'en').text}</label>)}</div>
        <div className="row" style={{ margin: '12px 0' }}><label className="row"><input type="checkbox" checked={media} onChange={e => setMedia(e.target.checked)} />Include media files</label><label className="row"><input type="checkbox" checked={cfg} onChange={e => setCfg(e.target.checked)} />Include navigation, branding, custom fields</label></div>
        <button className="btn" onClick={doExport}>⬇ Create package</button></div>
      <div className="card"><h3>Import / restore</h3><button className="btn ghost" onClick={pickPkg}>Choose package…</button> {fname && <span className="mono">{fname}</span>}
        {rep && <div style={{ marginTop: 12 }}>
          {rep.errors.map(e => <div key={e} className="notice danger">{e}</div>)}{rep.warnings.map(e => <div key={e} className="notice">{e}</div>)}
          {rep.manifest && <p><small>Format v{rep.manifest.formatVersion} · app {rep.manifest.appVersion} · created {rep.manifest.createdAt.slice(0, 10)}</small></p>}
          {Object.keys(rep.byType).length > 0 && <table><thead><tr><th>Type</th><th>In package</th><th>New</th><th>Same</th><th>Differ</th><th /></tr></thead><tbody>{Object.entries(rep.byType).map(([k, v]) => <tr key={k}><td>{TYPE_DEFS[k as ContentType].plural}</td><td>{v.total}</td><td>{v.new}</td><td>{v.same}</td><td>{v.differing}</td><td><input type="checkbox" title="import only selected" checked={selTypes.includes(k as ContentType)} onChange={e => setSelTypes(e.target.checked ? [...selTypes, k as ContentType] : selTypes.filter(x => x !== k))} /></td></tr>)}</tbody></table>}
          {rep.ok && <>
            <label className="f">Mode</label><select value={mode} onChange={e => setMode(e.target.value as any)}><option value="merge">Merge with existing database (recommended)</option><option value="replace">Replace existing database (backup + recoverable trash)</option></select>
            {mode === 'merge' && <><label className="f">When a record exists with different content</label><select value={conf} onChange={e => setConf(e.target.value as any)}><option value="keep-newer">Keep the newer edit</option><option value="keep-local">Keep my version</option><option value="overwrite">Use the package version</option></select></>}
            <label className="row" style={{ margin: '10px 0' }}><input type="checkbox" checked={impCfg} onChange={e => setImpCfg(e.target.checked)} />Also import navigation, branding, custom fields</label>
            <button className="btn" onClick={doImport}>Import{selTypes.length ? ' selected types' : ''}</button></>}</div>}</div>
    </div>
  );
}

// ------------------------------------------------------------------ google
export function AdminGoogle() {
  const { repo, sync, toast, rebuildSync } = useApp(); useRepo();
  const s = repo.settings.sync;
  const [url, setUrl] = useState(s.url); const [token, setToken] = useState(s.token); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [conf, setConf] = useState<Conflict[]>([]); const [logs, setLogs] = useState<SyncLogEntry[]>([]); const [pending, setPending] = useState(0); const [, tick] = useState(0);
  const refresh = async () => { setConf(await sync.conflicts()); setLogs(await sync.logs(40)); setPending(await sync.pendingCount()); };
  useEffect(() => { refresh(); return sync.subscribe(() => { tick(x => x + 1); refresh(); }); }, [sync]);
  const run = async (label: string, fn: () => Promise<string>) => { setBusy(true); setMsg(label + '…'); try { setMsg(await fn()); } catch (e: any) { setMsg('✗ ' + e.message); } finally { setBusy(false); refresh(); } };
  const save = async () => { await repo.saveSettings({ sync: { url: url.trim(), token: token.trim() } } as any); rebuildSync(); toast('Saved'); };
  const sheetUrl = s.sheetUrl;
  return (
    <div className="split" style={{ alignItems: 'start' }}>
      <div className="col">
        <div className="card"><h3>1 · Connect your own Sheet</h3>
          <ol style={{ paddingLeft: '1.2em' }}><li>Create a Google Sheet → Extensions ▸ Apps Script → paste <span className="mono">gas/Code.gs</span>.</li><li>Run <span className="mono">setup()</span>, approve, copy the token from the log.</li><li>Deploy ▸ Web app ▸ Execute as <b>Me</b>, access <b>Anyone</b> → copy the URL.</li></ol>
          <label className="f">Web app URL</label><input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
          <label className="f">Secret token</label><input type="password" value={token} onChange={e => setToken(e.target.value)} />
          <p><small>The token is stored only on this device and is never included in exported packages.</small></p>
          <div className="row"><button className="btn" onClick={save}>Save</button>
            <button className="btn ghost" disabled={busy || !s.url} onClick={() => run('Testing', async () => { const r = await sync.transport.ping(); return r.initialized ? '✓ Connected. Sheet is initialized.' : '✓ Connected. Next: initialize.'; })}>Test</button></div></div>
        <div className="card"><h3>2 · Initialize & transfer</h3>
          <p><small>Creates all tabs and the Drive media folder, then uploads the <b>complete</b> local database and verifies the cloud copy matches. Local data is never deleted.</small></p>
          <div className="row"><button className="btn ghost" disabled={busy || !s.url} onClick={() => run('Initializing', async () => { const r = await sync.transport.init(); await repo.saveSettings({ sync: { sheetUrl: r.spreadsheetUrl, driveFolderId: r.driveFolderId } } as any); return `✓ ${r.tabs.length} tabs ready. Drive folder created.`; })}>Initialize Sheet & Drive</button>
            <button className="btn" disabled={busy || !s.url} onClick={() => run('Transferring everything', async () => { const r = await sync.initialTransfer(); if (r.report.error) throw new Error(r.report.error); return r.complete ? `✓ Verified: ${r.localCount} local = ${r.cloudCount} in cloud (checksum matches).` : `⚠ Transfer finished but verification is not clean (local ${r.localCount}, cloud ${r.cloudCount}, conflicts ${conf.length}). Review conflicts below and sync again.`; })}>Transfer everything & verify</button></div>
          {sheetUrl && <p><a href={sheetUrl} target="_blank" rel="noreferrer">Open your Google Sheet ↗</a></p>}
          {msg && <div className="notice info">{msg}</div>}</div>
        <div className="card"><h3>3 · Synchronization</h3>
          <p><span className={'syncdot ' + sync.state} />{sync.state}{sync.lastError && <> — <span style={{ color: 'var(--danger)' }}>{sync.lastError}</span></>}<br /><small>{pending} change(s) waiting · last sync {s.lastSyncAt || 'never'}</small></p>
          <div className="row"><button className="btn" disabled={busy || !s.url} onClick={() => run('Syncing', async () => { const r = await sync.sync(); if (r.error) throw new Error(r.error); return `✓ ↓${r.pulled} ↑${r.pushed}${r.conflicts ? ` · ${r.conflicts} conflict(s)` : ''}${r.verified === false ? ' · integrity check differs' : ' · integrity OK'}`; })}>Sync now</button>
            <label className="row"><input type="checkbox" checked={s.auto} onChange={e => { repo.saveSettings({ sync: { auto: e.target.checked } } as any); rebuildSync(); }} />Automatic every</label><input type="number" min="1" max="120" style={{ width: 70 }} value={s.intervalMin} onChange={e => { repo.saveSettings({ sync: { intervalMin: +e.target.value || 5 } } as any); rebuildSync(); }} /> min</div></div>
      </div>
      <div className="col">
        <div className="card"><h3>Conflicts ({conf.length})</h3>{conf.length === 0 && <small>None. Newer cloud data is never overwritten; if two devices edit the same record, both versions appear here.</small>}
          {conf.map(c => { const rem: RecordBase = JSON.parse(c.remote.json); return <div key={c.id} className="notice"><b><Title r={c.local} lang="en" /></b> <span className="kind">{TYPE_DEFS[c.local.type].label}</span><br /><small>This device: {c.local.updatedAt.slice(0, 16)} by {c.local.updatedBy} · Cloud: {rem.updatedAt.slice(0, 16)} by {rem.updatedBy}</small><br />Changed fields: {Object.keys({ ...c.local.data, ...rem.data }).filter(k => JSON.stringify(c.local.data[k]) !== JSON.stringify(rem.data[k])).join(', ') || 'status/categories'}
            <div className="row" style={{ marginTop: 6 }}><button className="btn sm" onClick={async () => { await sync.resolveConflict(c.id, 'local'); refresh(); }}>Keep this device’s version</button><button className="btn ghost sm" onClick={async () => { await sync.resolveConflict(c.id, 'remote'); refresh(); }}>Use cloud version</button></div></div>; })}</div>
        <div className="card"><h3>Sync log</h3><div style={{ maxHeight: 300, overflow: 'auto' }}><table><tbody>{logs.map(l => <tr key={l.id}><td style={{ whiteSpace: 'nowrap' }}>{l.at.slice(5, 19).replace('T', ' ')}</td><td style={{ color: l.level === 'error' ? 'var(--danger)' : undefined }}>{l.message}</td></tr>)}</tbody></table></div></div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ navigation & home
export function AdminNav() {
  const { repo, toast } = useApp(); useRepo();
  const nav = [...repo.nav].sort((a, b) => a.order - b.order);
  const save = (n: typeof nav) => repo.saveNav(n.map((x, i) => ({ ...x, order: i })));
  const move = (i: number, d: number) => { const a = [...nav]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; save(a); };
  const [h, setH] = useState(repo.home);
  return (
    <div className="split" style={{ alignItems: 'start' }}>
      <div className="card"><h3>Menu sections</h3>
        {nav.map((n, i) => <div key={n.id} className="row" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
          <input type="checkbox" checked={n.enabled} title="Visible" onChange={e => save(nav.map(x => x.id === n.id ? { ...x, enabled: e.target.checked } : x))} />
          <input type="text" style={{ flex: 1, minWidth: 100 }} value={n.label.en} onChange={e => save(nav.map(x => x.id === n.id ? { ...x, label: { ...x.label, en: e.target.value } } : x))} />
          <input type="text" style={{ flex: 1, minWidth: 100 }} value={n.label.sw} onChange={e => save(nav.map(x => x.id === n.id ? { ...x, label: { ...x.label, sw: e.target.value } } : x))} />
          <button className="btn ghost sm" onClick={() => move(i, -1)}>↑</button><button className="btn ghost sm" onClick={() => move(i, 1)}>↓</button>
          {!['home', 'settings', 'search', 'bookmarks'].includes(n.id) && !n.id.startsWith('custom-') ? null : n.id.startsWith('custom-') && <button className="btn danger sm" onClick={() => save(nav.filter(x => x.id !== n.id))}>✕</button>}</div>)}
        <h4 style={{ marginTop: 16 }}>Add a new section</h4><p><small>Link it to a chapter (route <span className="mono">/library/&lt;chapter id&gt;</span>), a body system (<span className="mono">/systems/cat-…</span>) or any page.</small></p>
        <NewSection onAdd={(en, sw, route) => { save([...nav, { id: 'custom-' + Date.now(), label: { en, sw }, route, enabled: true, order: nav.length }]); toast('Section added'); }} /></div>
      <div className="card"><h3>Homepage</h3>
        <label className="f">Title (EN / SW)</label><div className="split"><input type="text" value={h.heroTitle.en} onChange={e => setH({ ...h, heroTitle: { ...h.heroTitle, en: e.target.value } })} /><input type="text" value={h.heroTitle.sw} onChange={e => setH({ ...h, heroTitle: { ...h.heroTitle, sw: e.target.value } })} /></div>
        <label className="f">Subtitle (EN / SW)</label><div className="split"><textarea value={h.heroSubtitle.en} onChange={e => setH({ ...h, heroSubtitle: { ...h.heroSubtitle, en: e.target.value } })} /><textarea value={h.heroSubtitle.sw} onChange={e => setH({ ...h, heroSubtitle: { ...h.heroSubtitle, sw: e.target.value } })} /></div>
        <label className="f">Featured records</label><FeaturedPicker ids={h.featuredIds} onChange={ids => setH({ ...h, featuredIds: ids })} />
        <label className="row" style={{ margin: '12px 0' }}><input type="checkbox" checked={h.showDisclaimer} onChange={e => setH({ ...h, showDisclaimer: e.target.checked })} />Show medical disclaimer on home</label>
        <button className="btn" onClick={async () => { await repo.saveHome(h); toast('Homepage saved'); }}>Save homepage</button></div>
    </div>
  );
}
function NewSection({ onAdd }: { onAdd: (en: string, sw: string, route: string) => void }) {
  const [en, setEn] = useState(''); const [sw, setSw] = useState(''); const [route, setRoute] = useState('/library');
  return <div className="row"><input type="text" placeholder="English" value={en} onChange={e => setEn(e.target.value)} style={{ flex: 1 }} /><input type="text" placeholder="Kiswahili" value={sw} onChange={e => setSw(e.target.value)} style={{ flex: 1 }} /><input type="text" value={route} onChange={e => setRoute(e.target.value)} style={{ flex: 1 }} /><button className="btn sm" disabled={!en} onClick={() => { onAdd(en, sw || en, route); setEn(''); setSw(''); }}>Add</button></div>;
}
function FeaturedPicker({ ids, onChange }: { ids: string[]; onChange: (v: string[]) => void }) {
  const repo = useRepo(); const [q, setQ] = useState('');
  const hits = q ? search(repo, q).map(h => h.record).filter(r => !ids.includes(r.id)).slice(0, 6) : [];
  return <div><div className="row">{ids.map(i => { const r = repo.get(i); return r ? <span key={i} className="pill">{pickLang(r.data[TYPE_DEFS[r.type].titleKey], 'en').text} <a href="#" onClick={e => { e.preventDefault(); onChange(ids.filter(x => x !== i)); }}>✕</a></span> : null; })}</div><input type="text" placeholder="Search to feature…" value={q} onChange={e => setQ(e.target.value)} />{hits.map(r => <div key={r.id}><button className="btn ghost sm" onClick={() => { onChange([...ids, r.id]); setQ(''); }}>+ {pickLang(r.data[TYPE_DEFS[r.type].titleKey], 'en').text}</button></div>)}</div>;
}

// ------------------------------------------------------------------ custom fields
export function AdminFields() {
  const { repo, toast } = useApp(); useRepo();
  const [type, setType] = useState<ContentType>('disease'); const [label, setLabel] = useState(''); const [kind, setKind] = useState<FieldKind>('bi-long'); const [section, setSection] = useState('Custom'); const [opts, setOpts] = useState('');
  const mine = repo.customFields.filter(f => f.type === type);
  const add = async () => {
    const key = 'x_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!label || key === 'x_') return toast('Give the field a label', true);
    if (repo.fields(type).some(f => f.key === key)) return toast('A field with that name already exists', true);
    const f: CustomField = { type, key, label, kind, section, ...(kind === 'select' ? { options: opts.split(',').map(x => x.trim()).filter(Boolean) } : {}) };
    await repo.saveCustomFields([...repo.customFields, f]); setLabel(''); toast('Field added — it now appears in the editor, exports and search');
  };
  return (
    <div className="split" style={{ alignItems: 'start' }}><div className="card"><h3>Add a custom field</h3><select value={type} onChange={e => setType(e.target.value as ContentType)}>{TYPES.map(t => <option key={t} value={t}>{TYPE_DEFS[t].plural}</option>)}</select>
      <label className="f">Label</label><input type="text" value={label} onChange={e => setLabel(e.target.value)} />
      <label className="f">Kind</label><select value={kind} onChange={e => setKind(e.target.value as FieldKind)}><option value="bi-text">Short text (EN + SW)</option><option value="bi-long">Long text (EN + SW)</option><option value="bi-list">List (EN + SW)</option><option value="text">Plain text</option><option value="number">Number</option><option value="select">Choice</option><option value="bool">Yes/No</option></select>
      {kind === 'select' && <><label className="f">Options (comma separated)</label><input type="text" value={opts} onChange={e => setOpts(e.target.value)} /></>}
      <label className="f">Section heading</label><input type="text" value={section} onChange={e => setSection(e.target.value)} /><div style={{ marginTop: 12 }}><button className="btn" onClick={add}>Add field</button></div></div>
      <div className="card"><h3>Custom fields on {TYPE_DEFS[type].plural}</h3>{mine.length === 0 && <small>None.</small>}{mine.map(f => <div key={f.key} className="row" style={{ justifyContent: 'space-between' }}><span>{f.label} <span className="pill">{f.kind}</span></span><button className="btn danger sm" onClick={async () => { if (confirm('Remove this field from the editor? Saved data stays in the records.')) await repo.saveCustomFields(repo.customFields.filter(x => !(x.type === f.type && x.key === f.key))); }}>Remove</button></div>)}</div></div>
  );
}

// ------------------------------------------------------------------ branding / pdf
export function AdminSettings() {
  const { repo, toast } = useApp(); useRepo();
  const s = repo.settings; const [d, setD] = useState(s.disclaimer);
  const logo = async () => { const f = await pickFile('image/*'); if (!f) return; const m = await repo.putMedia({ name: f.name, mime: f.type, bytes: await fileBytes(f) }, { title: 'Brand logo' }); await repo.saveSettings({ brand: { logoMediaId: m.id } } as any); toast('Logo set'); };
  return (
    <div className="split" style={{ alignItems: 'start' }}>
      <div className="card"><h3>Branding</h3>
        <label className="f">Brand name</label><input type="text" value={s.brand.name} onChange={e => repo.saveSettings({ brand: { name: e.target.value } } as any)} />
        <div className="split"><div><label className="f">Primary colour</label><input type="color" value={s.brand.primary} onChange={e => repo.saveSettings({ brand: { primary: e.target.value } } as any)} /></div><div><label className="f">Accent colour</label><input type="color" value={s.brand.accent} onChange={e => repo.saveSettings({ brand: { accent: e.target.value } } as any)} /></div></div>
        <label className="f">Font (used in graphics)</label><select value={s.brand.font} onChange={e => repo.saveSettings({ brand: { font: e.target.value } } as any)}>{['Georgia, serif', 'system-ui, sans-serif', 'Arial, sans-serif', '"Times New Roman", serif', '"Trebuchet MS", sans-serif', 'Verdana, sans-serif'].map(f => <option key={f}>{f}</option>)}</select>
        <div className="row" style={{ marginTop: 12 }}><button className="btn ghost" onClick={logo}>Upload logo</button>{s.brand.logoMediaId && <button className="btn ghost sm" onClick={() => repo.saveSettings({ brand: { logoMediaId: '' } } as any)}>Remove</button>}</div>
        <label className="f">Default language</label><select value={s.language} onChange={e => repo.saveSettings({ language: e.target.value })}><option value="en">English</option><option value="sw">Kiswahili</option></select>
        <label className="row" style={{ marginTop: 12 }}><input type="checkbox" checked={s.requireReferencesToPublish} onChange={e => repo.saveSettings({ requireReferencesToPublish: e.target.checked })} />Block publishing disease / herb / vitamin / mineral / supplement / medicine / food records that have no references</label></div>
      <div className="col"><div className="card"><h3>Medical disclaimer</h3><label className="f">English</label><textarea value={d.en} onChange={e => setD({ ...d, en: e.target.value })} /><label className="f">Kiswahili</label><textarea value={d.sw} onChange={e => setD({ ...d, sw: e.target.value })} /><div style={{ marginTop: 10 }}><button className="btn" onClick={async () => { await repo.saveSettings({ disclaimer: d } as any); toast('Saved'); }}>Save</button></div></div>
        <div className="card"><h3>PDF defaults</h3><div className="split"><div><label className="f">Page size</label><select value={s.pdf.pageSize} onChange={e => repo.saveSettings({ pdf: { pageSize: e.target.value } } as any)}><option value="a4">A4</option><option value="letter">Letter</option><option value="a5">A5</option></select></div><div><label className="f">Orientation</label><select value={s.pdf.orientation} onChange={e => repo.saveSettings({ pdf: { orientation: e.target.value } } as any)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div></div>
          <label className="f">Font size {s.pdf.fontSize}</label><input type="range" min="8" max="16" value={s.pdf.fontSize} onChange={e => repo.saveSettings({ pdf: { fontSize: +e.target.value } } as any)} />
          <label className="f">Header</label><input type="text" value={s.pdf.header} onChange={e => repo.saveSettings({ pdf: { header: e.target.value } } as any)} /><label className="f">Footer</label><input type="text" value={s.pdf.footer} onChange={e => repo.saveSettings({ pdf: { footer: e.target.value } } as any)} /></div></div>
    </div>
  );
}

// ------------------------------------------------------------------ security
export function AdminSecurity() {
  const { repo, toast, setAdmin } = useApp(); useRepo();
  const [cur, setCur] = useState(''); const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const has = !!repo.settings.adminHash;
  const save = async () => {
    if (has && (await hashPass(cur, repo.settings.adminSalt)) !== repo.settings.adminHash) return toast('Current passcode is wrong', true);
    if (p1.length < 6) return toast('At least 6 characters', true); if (p1 !== p2) return toast('Passcodes do not match', true);
    const salt = crypto.randomUUID(); await repo.saveSettings({ adminSalt: salt, adminHash: await hashPass(p1, salt) } as any); toast('Passcode saved'); setCur(''); setP1(''); setP2('');
  };
  return <div className="card" style={{ maxWidth: 460 }}><h3>Administrator passcode</h3><p>{has ? 'A passcode is set.' : 'No passcode set — anyone using this device can open the editing tools.'}</p>
    {has && <><label className="f">Current passcode</label><input type="password" value={cur} onChange={e => setCur(e.target.value)} /></>}<label className="f">New passcode</label><input type="password" value={p1} onChange={e => setP1(e.target.value)} /><label className="f">Repeat</label><input type="password" value={p2} onChange={e => setP2(e.target.value)} />
    <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={save}>Save</button>{has && <button className="btn ghost" onClick={() => { sessionStorage.removeItem('hp-admin'); setAdmin(false); }}>Lock now</button>}</div>
    <p className="disc">The passcode is salted and hashed (PBKDF2) on this device. It stops casual access; it cannot protect data from someone with full control of the device. Google credentials are never stored in the app package.</p></div>;
}
