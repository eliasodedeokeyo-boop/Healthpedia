import React, { useEffect, useMemo, useState } from 'react';
import { CONTENT_TYPES, ContentType, EVIDENCE_CLASSES, FieldDef, RecordBase, ReviewStatus, TYPE_DEFS, pickLang, recordTitle, translationStatus } from '../core/schema';
import { search } from '../core/search';
import { HistoryEntry } from '../core/repo';
import { RecordView } from './RecordView';
import { Title, go, hashPass, useApp, useRepo } from './ctx';
import { AdminExport, AdminFields, AdminGoogle, AdminMedia, AdminNav, AdminPackages, AdminSecurity, AdminSettings, AdminStudio } from './admin2';

const EDIT_TYPES = CONTENT_TYPES.filter(t => t !== 'media');

export function AdminGate({ children }: { children: React.ReactNode }) {
  const { repo, admin, setAdmin, toast } = useApp(); useRepo();
  const [pass, setPass] = useState('');
  if (admin || !repo.settings.adminHash) return <>{children}</>;
  const tryUnlock = async () => {
    if ((await hashPass(pass, repo.settings.adminSalt)) === repo.settings.adminHash) { setAdmin(true); sessionStorage.setItem('hp-admin', '1'); }
    else toast('Wrong passcode', true);
  };
  return <div className="page" style={{ maxWidth: 420 }}><div className="card"><h2>🔒 Administrator</h2><input type="password" autoFocus placeholder="Passcode" value={pass} onChange={e => setPass(e.target.value)} onKeyDown={e => e.key === 'Enter' && tryUnlock()} /><div style={{ marginTop: 12 }}><button className="btn" onClick={tryUnlock}>Unlock</button></div>
    <p className="disc">This passcode protects the editing tools on this device. It is a convenience lock, not a substitute for protecting the device itself.</p></div></div>;
}

const TABS: [string, string][] = [['content', 'Content'], ['media', 'Media'], ['export', 'Export center'], ['studio', 'Social studio'], ['packages', 'Backup & packages'], ['google', 'Google connection'], ['nav', 'Navigation & home'], ['fields', 'Custom fields'], ['settings', 'Branding & PDF'], ['security', 'Security']];

export function Admin({ tab }: { tab: string }) {
  const { admin } = useApp(); useRepo();
  return (
    <AdminGate>
      <div className="page" style={{ maxWidth: 1280 }}>
        <h1>Administrator</h1>
        <div className="tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => go('/admin/' + k)}>{l}</button>)}</div>
        {tab === 'content' && <ContentManager />}
        {tab === 'media' && <AdminMedia />}
        {tab === 'export' && <AdminExport />}
        {tab === 'studio' && <AdminStudio />}
        {tab === 'packages' && <AdminPackages />}
        {tab === 'google' && <AdminGoogle />}
        {tab === 'nav' && <AdminNav />}
        {tab === 'fields' && <AdminFields />}
        {tab === 'settings' && <AdminSettings />}
        {tab === 'security' && <AdminSecurity />}
      </div>
    </AdminGate>
  );
}

// ------------------------------------------------------------------ content list
function ContentManager() {
  const { repo, toast } = useApp(); useRepo();
  const [type, setType] = useState<ContentType>('disease'); const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [review, setReview] = useState(''); const [showTrash, setShowTrash] = useState(false);
  const def = TYPE_DEFS[type];
  let recs = showTrash ? repo.all({ includeDeleted: true }).filter(r => r.type === type && r.deleted) : repo.list(type);
  if (q) { const ids = new Set(search(repo, q, { types: [type] }).map(h => h.record.id)); recs = recs.filter(r => ids.has(r.id)); }
  if (status) recs = recs.filter(r => r.status === status);
  if (review) recs = recs.filter(r => r.review === review);
  recs = [...recs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const act = async (fn: () => Promise<any>, ok?: string) => { try { await fn(); if (ok) toast(ok); } catch (e: any) { toast(e.message, true); } };
  return (
    <div>
      <div className="row" style={{ marginBottom: 14 }}>
        <select value={type} onChange={e => setType(e.target.value as ContentType)} style={{ width: 230 }}>{EDIT_TYPES.map(t => <option key={t} value={t}>{TYPE_DEFS[t].plural} ({repo.list(t).length})</option>)}</select>
        <input type="text" placeholder="Search…" style={{ width: 220 }} value={q} onChange={e => setQ(e.target.value)} />
        <select value={status} onChange={e => setStatus(e.target.value)} style={{ width: 130 }}><option value="">Any status</option><option>draft</option><option>published</option><option>archived</option></select>
        <select value={review} onChange={e => setReview(e.target.value)} style={{ width: 140 }}><option value="">Any review</option><option>unreviewed</option><option>in-review</option><option>reviewed</option><option>outdated</option></select>
        <label className="row"><input type="checkbox" checked={showTrash} onChange={e => setShowTrash(e.target.checked)} /> Trash</label>
        <span style={{ flex: 1 }} /><a className="btn" href={`#/admin/new/${type}`}>+ New {def.label.toLowerCase()}</a>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table><thead><tr><th>Title</th><th>Status</th><th>Review</th><th>EN / SW</th><th>Modified</th><th>By</th><th></th></tr></thead><tbody>
          {recs.map(r => { const ts = translationStatus(r, repo.customFields); return (
            <tr key={r.id}><td><a href={showTrash ? undefined : `#/admin/edit/${r.id}`}><b><Title r={r} lang="en" /></b></a><div style={{ color: 'var(--mute)', fontSize: '.85em' }}>{recordTitle(r, 'sw').text}</div></td>
              <td><span className={'pill ' + (r.status === 'published' ? 'pub' : r.status === 'draft' ? 'draft' : 'arch')}>{r.status}</span></td><td>{r.review}</td>
              <td>{ts.en}/{ts.sw} {ts.complete ? '✓' : ts.en ? '⚠' : ''}</td><td>{r.updatedAt.slice(0, 10)}</td><td>{r.updatedBy}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{showTrash ? <button className="btn sm" onClick={() => act(() => repo.restore(r.id), 'Restored')}>Restore</button> : <>
                <a className="btn ghost sm" href={`#/r/${r.id}`}>View</a>{' '}
                {r.status === 'published' ? <button className="btn ghost sm" onClick={() => act(() => repo.setStatus(r.id, 'draft'), 'Unpublished')}>Unpublish</button> : <button className="btn sm" onClick={() => act(() => repo.setStatus(r.id, 'published'), 'Published')}>Publish</button>}{' '}
                <button className="btn ghost sm" onClick={() => act(() => repo.duplicate(r.id), 'Duplicated')}>Duplicate</button>{' '}
                {r.status !== 'archived' && <button className="btn ghost sm" onClick={() => act(() => repo.setStatus(r.id, 'archived'), 'Archived')}>Archive</button>}{' '}
                <button className="btn danger sm" onClick={() => confirm('Move to trash? You can restore it later.') && act(() => repo.remove(r.id), 'Moved to trash')}>Delete</button></>}</td></tr>); })}
          {recs.length === 0 && <tr><td colSpan={7} style={{ color: 'var(--mute)' }}>No records.</td></tr>}
        </tbody></table></div>
    </div>
  );
}

// ------------------------------------------------------------------ editor
function RefPicker({ value, types, onChange }: { value: string[]; types: ContentType[]; onChange: (v: string[]) => void }) {
  const { repo, toast } = useApp(); useRepo();
  const [q, setQ] = useState('');
  const cands = q ? search(repo, q, { types }).map(h => h.record).filter(r => !value.includes(r.id)).slice(0, 8) : [];
  const quickRef = async () => {
    const title = prompt('Reference title'); if (!title) return; const url = prompt('URL (optional)') ?? '';
    const r = await repo.create('reference', { title, url, evidence: '', verified: false, outdated: false }); onChange([...value, r.id]); toast('Reference created (unverified)');
  };
  return (
    <div>
      <div className="row">{value.map(id => { const r = repo.get(id); return <span key={id} className="pill" style={{ padding: '4px 10px' }}>{r ? <Title r={r} lang="en" /> : <i>missing record</i>} <a href="#" onClick={e => { e.preventDefault(); onChange(value.filter(x => x !== id)); }}>✕</a></span>; })}</div>
      <input type="text" placeholder={`Link ${types.map(t => TYPE_DEFS[t].label.toLowerCase()).slice(0, 3).join(' / ')}…`} value={q} onChange={e => setQ(e.target.value)} style={{ marginTop: 6 }} />
      {cands.map(r => <div key={r.id}><button className="btn ghost sm" style={{ margin: '3px 0' }} onClick={() => { onChange([...value, r.id]); setQ(''); }}>+ {TYPE_DEFS[r.type].label}: <Title r={r} lang="en" /></button></div>)}
      {types.includes('reference') && <button className="btn ghost sm" onClick={quickRef}>+ New reference</button>}
    </div>
  );
}

function FieldInput({ f, v, onChange }: { f: FieldDef; v: any; onChange: (x: any) => void }) {
  if (f.kind === 'bi-text') return <div className="split"><div><small>English</small><input type="text" value={v?.en ?? ''} onChange={e => onChange({ ...v, en: e.target.value })} /></div><div><small>Kiswahili</small><input type="text" value={v?.sw ?? ''} onChange={e => onChange({ ...v, sw: e.target.value })} /></div></div>;
  if (f.kind === 'bi-long' || f.kind === 'bi-list') return <div className="split"><div><small>English {f.kind === 'bi-list' && '(one per line)'}</small><textarea value={v?.en ?? ''} onChange={e => onChange({ ...v, en: e.target.value })} /></div><div><small>Kiswahili {f.kind === 'bi-list' && '(moja kwa mstari)'}</small><textarea value={v?.sw ?? ''} onChange={e => onChange({ ...v, sw: e.target.value })} /></div></div>;
  if (f.kind === 'number') return <input type="number" value={v ?? ''} onChange={e => onChange(e.target.value === '' ? undefined : +e.target.value)} />;
  if (f.kind === 'select') return <select value={v ?? ''} onChange={e => onChange(e.target.value)}><option value="">—</option>{f.options!.map(o => <option key={o}>{o}</option>)}</select>;
  if (f.kind === 'bool') return <label className="row"><input type="checkbox" checked={!!v} onChange={e => onChange(e.target.checked)} /> Yes</label>;
  if (f.kind === 'evidence') return <select value={v ?? ''} onChange={e => onChange(e.target.value)}><option value="">— not classified —</option>{Object.entries(EVIDENCE_CLASSES).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select>;
  if (f.kind === 'refs') return <RefPicker value={Array.isArray(v) ? v : []} types={f.refTypes ?? CONTENT_TYPES} onChange={onChange} />;
  return <input type="text" value={v ?? ''} onChange={e => onChange(e.target.value)} />;
}

export function Editor({ id, type: newType, query }: { id?: string; type?: ContentType; query?: string }) {
  const { repo, toast } = useApp(); useRepo();
  const existing = id ? repo.get(id) : undefined;
  const type = (existing?.type ?? newType)!;
  const def = TYPE_DEFS[type];
  const diagram = new URLSearchParams(query ?? '').get('diagram') ?? '';
  const [data, setData] = useState<Record<string, any>>(() => existing ? structuredClone(existing.data) : diagram ? { diagramId: diagram } : {});
  const [cats, setCats] = useState<string[]>(existing?.categoryIds ?? []);
  const [review, setReview] = useState<ReviewStatus>(existing?.review ?? 'unreviewed');
  const [dirty, setDirty] = useState(false); const [hist, setHist] = useState<HistoryEntry[]>([]); const [preview, setPreview] = useState(false);
  const [curId, setCurId] = useState(id);
  useEffect(() => { if (curId) repo.history(curId).then(setHist); }, [curId, repo.version]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  if (id && !existing) return <div className="page"><div className="card">Record not found. <a href="#/admin/content">Back</a></div></div>;
  const fields = repo.fields(type);
  const sections: Record<string, FieldDef[]> = {}; for (const f of fields) (sections[f.section ?? 'Details'] ??= []).push(f);
  const cats21 = repo.list('category').sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0));
  const draftRec: RecordBase = existing ? { ...existing, data, categoryIds: cats, review } : { id: 'new', type, status: 'draft', review, categoryIds: cats, data, rev: 0, createdAt: '', updatedAt: '', updatedBy: '' };
  const checks = repo.publishChecks(draftRec); const ts = translationStatus(draftRec, repo.customFields);
  const save = async (): Promise<RecordBase | undefined> => {
    try {
      let r: RecordBase;
      if (curId) r = await repo.update(curId, { data, categoryIds: cats, review }); else { r = await repo.create(type, data, { categoryIds: cats, review }); setCurId(r.id); history.replaceState(null, '', `#/admin/edit/${r.id}`); }
      setDirty(false); toast('Saved'); return r;
    } catch (e: any) { toast(e.message, true); }
  };
  const publish = async () => {
    const r = await save(); if (!r) return;
    const c = repo.publishChecks(r);
    if (c.errors.length) return toast('Cannot publish: ' + c.errors.join(' '), true);
    if (c.warnings.length && !confirm('Publish with warnings?\n\n• ' + c.warnings.join('\n• '))) return;
    try { await repo.setStatus(r.id, 'published'); toast('Published'); } catch (e: any) { toast(e.message, true); }
  };
  const status = existing?.status ?? 'draft';
  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <a href="#/admin/content">← Content</a>
      <div className="row" style={{ margin: '8px 0 16px' }}><h1 style={{ margin: 0, flex: 1 }}>{existing ? 'Edit' : 'New'} {def.label.toLowerCase()} {dirty && <span className="pill draft">unsaved</span>}</h1>
        <span className={'pill ' + (status === 'published' ? 'pub' : 'draft')}>{status}</span>
        <button className="btn ghost" onClick={() => setPreview(!preview)}>{preview ? 'Edit' : 'Preview'}</button>
        <button className="btn" onClick={save}>Save</button>
        {status === 'published' ? <button className="btn ghost" disabled={!curId} onClick={async () => { await repo.setStatus(curId!, 'draft'); toast('Unpublished'); }}>Unpublish</button> : <button className="btn" onClick={publish}>Save & publish</button>}
      </div>
      {!preview && <div className="split" style={{ gridTemplateColumns: '1fr 300px', alignItems: 'start' }}>
        <div>
          {Object.entries(sections).map(([name, fs], i) => <details key={name} open={i < 2} className="card" style={{ marginBottom: 12 }}><summary style={{ cursor: 'pointer', fontWeight: 700 }}>{name}</summary>
            {fs.map(f => <div key={f.key}><label className="f" style={f.safety ? { color: 'var(--danger)' } : undefined}>{f.label}{f.safety && ' ⚠'}</label><FieldInput f={f} v={data[f.key]} onChange={x => { setData(d => ({ ...d, [f.key]: x })); setDirty(true); }} /></div>)}</details>)}
        </div>
        <div className="col" style={{ position: 'sticky', top: 70 }}>
          <div className="card"><h3>Status</h3><label className="f">Review</label><select value={review} onChange={e => { setReview(e.target.value as ReviewStatus); setDirty(true); }}>{['unreviewed', 'in-review', 'reviewed', 'outdated'].map(x => <option key={x}>{x}</option>)}</select>
            <label className="f">Translation</label><div>EN fields {ts.en} · SW fields {ts.sw} {ts.complete ? <span className="pill pub">complete</span> : ts.en ? <span className="pill draft">Kiswahili incomplete</span> : null}</div>
            {existing && <p style={{ fontSize: '.8em', color: 'var(--mute)' }}>rev {existing.rev} · {existing.updatedAt.slice(0, 16).replace('T', ' ')} · {existing.updatedBy}</p>}</div>
          {(checks.errors.length > 0 || checks.warnings.length > 0) && <div className="card"><h3>Before publishing</h3>{checks.errors.map(e => <div key={e} className="notice danger">{e}</div>)}{checks.warnings.map(e => <div key={e} className="notice">{e}</div>)}</div>}
          {type !== 'category' && type !== 'quiz' && type !== 'reference' && <div className="card"><h3>Body systems</h3><div style={{ maxHeight: 220, overflow: 'auto' }}>{cats21.map(c => <label key={c.id} className="row" style={{ fontSize: '.88em' }}><input type="checkbox" checked={cats.includes(c.id)} onChange={e => { setCats(e.target.checked ? [...cats, c.id] : cats.filter(x => x !== c.id)); setDirty(true); }} />{c.data.icon} {pickLang(c.data.name, 'en').text}</label>)}</div></div>}
          {existing && <div className="card"><h3>Version history</h3><div style={{ maxHeight: 240, overflow: 'auto', fontSize: '.85em' }}>{hist.map(h => <div key={h.id} className="row" style={{ justifyContent: 'space-between', padding: '3px 0' }}><span>r{h.rev} · {h.action}<br /><small style={{ color: 'var(--mute)' }}>{h.at.slice(0, 16).replace('T', ' ')} · {h.by}</small></span>{h.rev !== existing.rev && <button className="btn ghost sm" onClick={async () => { if (confirm(`Revert to revision ${h.rev}?`)) { await repo.revertTo(existing.id, h.id); const n = repo.get(existing.id)!; setData(structuredClone(n.data)); setCats(n.categoryIds); toast('Reverted'); } }}>Revert</button>}</div>)}</div></div>}
        </div>
      </div>}
      {preview && existing && <div className="card"><RecordView id={existing.id} preview /><p className="notice">Preview shows the last saved version.</p></div>}
      {preview && !existing && <div className="notice">Save once to preview.</div>}
    </div>
  );
}
