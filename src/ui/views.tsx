import React, { useEffect, useMemo, useState } from 'react';
import { CONTENT_TYPES, ContentType, Lang, RecordBase, TYPE_DEFS, listItems, pickLang, recordTitle } from '../core/schema';
import { search } from '../core/search';
import { t } from '../core/i18n';
import { installStarterPack, installStructure } from '../core/seed';
import { exportPackage, importPackage, inspectPackage } from '../core/package';
import { BodyDiagram, LAYERS, SHAPES } from '../anatomy/layers';
import { RecordCard, RecordView } from './RecordView';
import { Title, downloadBlob, fileBytes, hashPass, pickFile, useApp, useLang, useRepo } from './ctx';

const pub = (r: RecordBase, admin: boolean) => admin || r.status === 'published';

// ------------------------------------------------------------------ Home
export function Home() {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const [resume, setResume] = useState<RecordBase | undefined>();
  useEffect(() => { repo.store.get<any>('progress', 'reading').then(p => { if (p?.id) setResume(repo.get(p.id)); }); }, [repo.version]);
  const counts = repo.counts();
  const tiles = repo.nav.filter(n => n.enabled && !['home', 'search', 'bookmarks', 'settings'].includes(n.id)).sort((a, b) => a.order - b.order);
  const countFor = (id: string) => CONTENT_TYPES.filter(x => TYPE_DEFS[x].nav === id && x !== 'media').reduce((s, x) => s + repo.list(x).filter(r => pub(r, admin)).length, 0);
  const featured = repo.home.featuredIds.map(i => repo.get(i)).filter(Boolean) as RecordBase[];
  return (
    <div className="page">
      <div className="hero"><h1>{repo.home.heroTitle[lang] || repo.home.heroTitle.en}</h1><p>{repo.home.heroSubtitle[lang] || repo.home.heroSubtitle.en}</p>
        <div className="row"><a className="btn" style={{ background: '#fff', color: '#0f5c63', borderColor: '#fff' }} href="#/search">🔍 {t('search', lang)}</a>
          {resume && <a className="btn ghost" style={{ color: '#fff', borderColor: '#fff' }} href={`#/library/${resume.id}`}>{t('continueReading', lang)}: <Title r={resume} lang={lang} /></a>}</div></div>
      {featured.length > 0 && <div className="grid" style={{ marginBottom: 20 }}>{featured.filter(r => pub(r, admin)).map(r => <RecordCard key={r.id} r={r} />)}</div>}
      <div className="grid">{tiles.map(n => <a key={n.id} className="tile" href={'#' + n.route}><h3>{n.label[lang] || n.label.en}</h3><small>{countFor(n.id) ? `${countFor(n.id)} ${lang === 'sw' ? 'rekodi' : 'entries'}` : ''}</small></a>)}</div>
      {repo.home.showDisclaimer && <p className="disc">{repo.settings.disclaimer[lang]}</p>}
      {Object.values(counts).reduce((a, b) => a + b, 0) === 0 && <div className="notice info">{t('noRecords', lang)}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ Browse (diseases, foods, herbs, ...)
export function Browse({ type }: { type: ContentType }) {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const def = TYPE_DEFS[type];
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [grp, setGrp] = useState(''); const [sort, setSort] = useState('name');
  const cats = repo.list('category').sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0));
  const groupKey = type === 'food' ? 'foodCategory' : type === 'disease' ? 'diseaseCategory' : type === 'vitamin' ? 'classification' : type === 'herb' ? 'family' : '';
  let recs = repo.list(type).filter(r => pub(r, admin));
  const groups = groupKey ? [...new Set(recs.map(r => r.data[groupKey]).filter(Boolean))].sort() as string[] : [];
  if (cat) recs = recs.filter(r => r.categoryIds.includes(cat));
  if (grp) recs = recs.filter(r => r.data[groupKey] === grp);
  if (q) { const hits = new Map(search(repo, q, { types: [type], publishedOnly: !admin }).map(h => [h.record.id, h.score])); recs = recs.filter(r => hits.has(r.id)).sort((a, b) => hits.get(b.id)! - hits.get(a.id)!); }
  else recs.sort((a, b) => ['kcal', 'protein', 'carbs', 'fat', 'fiber'].includes(sort) ? (Number(b.data[sort]) || 0) - (Number(a.data[sort]) || 0) : (recordTitle(a, lang).text || recordTitle(a, lang).fallback).localeCompare(recordTitle(b, lang).text || recordTitle(b, lang).fallback));
  return (
    <div className="page">
      <div className="row"><h1 style={{ flex: 1 }}>{def.plural}</h1>{admin && <a className="btn" href={`#/admin/new/${type}`}>+ New</a>}</div>
      <div className="row" style={{ marginBottom: 16 }}>
        <input type="text" style={{ flex: 2, minWidth: 180 }} placeholder={t('searchPlaceholder', lang)} value={q} onChange={e => setQ(e.target.value)} />
        <select style={{ flex: 1, minWidth: 150 }} value={cat} onChange={e => setCat(e.target.value)}><option value="">{t('systems', lang)}: {t('all', lang)}</option>{cats.map(c => <option key={c.id} value={c.id}>{pickLang(c.data.name, lang).text || c.data.name.en}</option>)}</select>
        {groups.length > 0 && <select style={{ flex: 1, minWidth: 130 }} value={grp} onChange={e => setGrp(e.target.value)}><option value="">{t('all', lang)}</option>{groups.map(g => <option key={g}>{g}</option>)}</select>}
        {type === 'food' && <select style={{ flex: 1, minWidth: 130 }} value={sort} onChange={e => setSort(e.target.value)}><option value="name">A–Z</option>{['kcal', 'protein', 'carbs', 'fat', 'fiber'].map(k => <option key={k} value={k}>↓ {k}</option>)}</select>}
      </div>
      {recs.length === 0 ? <div className="notice info">{t('noRecords', lang)}</div> : <div className="grid">{recs.map(r => <RecordCard key={r.id} r={r} />)}</div>}
    </div>
  );
}

export function Detail({ id }: { id: string }) {
  const { admin } = useApp(); const repo = useRepo();
  const r = repo.get(id);
  return <div className="page">{r && r.type === 'chapter' ? <ChapterRedirect id={id} /> : <RecordView id={id} />}</div>;
}
function ChapterRedirect({ id }: { id: string }) { useEffect(() => { location.hash = `/library/${id}`; }, [id]); return null; }

// ------------------------------------------------------------------ Anatomy
export function Anatomy() {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const [vis, setVis] = useState(new Set(LAYERS.filter(l => l.default).map(l => l.id)));
  const [sel, setSel] = useState<string>(''); const [op, setOp] = useState(1); const [zoom, setZoom] = useState(1);
  const [disease, setDisease] = useState<string>('');
  const info = SHAPES.find(s => s.id === sel);
  const rec = sel ? repo.all().find(r => (r.type === 'organ' || r.type === 'anatomy') && r.data.diagramId === sel && pub(r, admin)) : undefined;
  const diseases = ((rec?.data.diseases ?? []) as string[]).map(i => repo.get(i)).filter(r => r && pub(r, admin)) as RecordBase[];
  const dz = disease ? repo.get(disease) : undefined;
  const affected = new Set(dz && sel ? [sel] : []);
  const toggle = (id: string) => { const n = new Set(vis); n.has(id) ? n.delete(id) : n.add(id); setVis(n); };
  useEffect(() => setDisease(''), [sel]);
  const L = (o: { en: string; sw: string }) => o[lang];
  return (
    <div className="page">
      <h1>{t('anatomy', lang)}</h1>
      <div className="row" style={{ marginBottom: 12 }}>
        {LAYERS.map(l => <label key={l.id} className="pill" style={{ cursor: 'pointer', padding: '5px 12px', background: vis.has(l.id) ? 'var(--pri)' : undefined, color: vis.has(l.id) ? 'var(--pri-ink)' : undefined }}><input type="checkbox" hidden checked={vis.has(l.id)} onChange={() => toggle(l.id)} />{L(l.label)}</label>)}
        <label className="row" style={{ marginLeft: 'auto' }}>{lang === 'sw' ? 'Uwazi' : 'Opacity'} <input type="range" min=".3" max="1" step=".05" value={op} onChange={e => setOp(+e.target.value)} /></label>
        <button className="btn ghost sm" onClick={() => setZoom(Math.max(1, zoom - .25))}>−</button><button className="btn ghost sm" onClick={() => setZoom(Math.min(2.5, zoom + .25))}>＋</button>
      </div>
      <div className="anat">
        <div style={{ overflow: 'auto', maxHeight: '80vh', borderRadius: 16 }}><div style={{ width: `${zoom * 100}%` }}><BodyDiagram visible={vis} selected={sel} affected={affected} onSelect={setSel} opacity={op} /></div></div>
        <div className="card">
          {!info ? <p>{lang === 'sw' ? 'Gusa kiungo au sehemu ya mwili kwenye mchoro ili kuona maelezo.' : 'Select an organ or structure on the diagram to read about it. Toggle layers to explore bones, muscles, vessels and nerves.'}</p> : <>
            <h2>{L(info.label)}</h2>
            {!rec ? <div className="notice info">{lang === 'sw' ? 'Hakuna maelezo yaliyochapishwa kwa sehemu hii bado.' : 'No information has been published for this structure yet.'}{admin && <> <a href={`#/admin/new/organ?diagram=${sel}`}>Create record</a></>}</div> : <>
              <p className="kind">{TYPE_DEFS[rec.type].label}</p>
              <h3><Title r={rec} lang={lang} /></h3>
              {rec.data.scientificName && <p><i>{rec.data.scientificName}</i></p>}
              {['description', 'location'].map(k => { const v = pickLang(rec.data[k], lang); const any = pickLang(rec.data[k], 'en').text || pickLang(rec.data[k], 'sw').text; return any ? <div className="blk" key={k}><h4>{repo.fields(rec.type).find(f => f.key === k)?.label}</h4>{v.missing ? <div className="miss">{t('notAvailable', lang)}</div> : <p>{v.text}</p>}</div> : null; })}
              {(() => { const v = pickLang(rec.data.functions, lang); const any = pickLang(rec.data.functions, 'en').text || pickLang(rec.data.functions, 'sw').text; return any ? <div className="blk"><h4>Functions</h4>{v.missing ? <div className="miss">{t('notAvailable', lang)}</div> : <ul>{listItems(v.text).map((x, i) => <li key={i}>{x}</li>)}</ul>}</div> : null; })()}
              {diseases.length > 0 && <div className="blk"><h4>{lang === 'sw' ? 'Linganisha: kawaida na ugonjwa' : 'Compare normal vs. disease'}</h4>
                <div className="row"><button className={'btn sm ' + (disease ? 'ghost' : '')} onClick={() => setDisease('')}>{lang === 'sw' ? 'Kawaida' : 'Normal'}</button>{diseases.map(d => <button key={d.id} className={'btn sm ' + (disease === d.id ? '' : 'ghost')} onClick={() => setDisease(d.id)}><Title r={d} lang={lang} /></button>)}</div>
                {dz && <div className="notice" style={{ background: 'var(--danger-bg)' }}>
                  <b><Title r={dz} lang={lang} /></b>
                  {[pickLang(rec.data.pathologyNote, lang), pickLang(dz.data.pathophysiology, lang)].map((p, i) => p.missing ? <div key={i} className="miss">{t('notAvailable', lang)}</div> : <p key={i}>{p.text}</p>)}
                  <small>{lang === 'sw' ? 'Rangi nyekundu ni kielelezo cha elimu, si picha ya kitabibu.' : 'Red tint is an educational marker, not a medical image.'}</small></div>}</div>}
              <a className="btn" href={`#/r/${rec.id}`}>{lang === 'sw' ? 'Ukurasa kamili' : 'Full page'} →</a>
            </>}
          </>}
          <p className="disc">{lang === 'sw' ? 'Mchoro huu ni wa 2D wenye tabaka. Injini ya 3D inaweza kuongezwa baadaye (angalia docs/ARCHITECTURE.md).' : 'This explorer is a layered 2D diagram. A 3D engine can be plugged in later (see docs/ARCHITECTURE.md).'}</p>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Body systems
export function Systems({ catId }: { catId?: string }) {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const cats = repo.list('category').sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0));
  if (!catId) return <div className="page"><h1>{t('systems', lang)}</h1><div className="grid">{cats.map(c => { const n = repo.all().filter(r => r.type !== 'category' && r.categoryIds.includes(c.id) && pub(r, admin)).length; return <a key={c.id} className="tile" href={`#/systems/${c.id}`}><div style={{ fontSize: 28 }}>{c.data.icon}</div><h3><Title r={c} lang={lang} /></h3><small>{n}</small></a>; })}</div></div>;
  const c = repo.get(catId);
  const recs = repo.all().filter(r => r.type !== 'category' && r.categoryIds.includes(catId) && pub(r, admin));
  const types = [...new Set(recs.map(r => r.type))];
  return <div className="page"><a href="#/systems">← {t('systems', lang)}</a><h1>{c ? <Title r={c} lang={lang} /> : ''}</h1>
    {types.length === 0 && <div className="notice info">{t('noRecords', lang)}</div>}
    {types.map(ty => <section key={ty} className="sec"><h2>{TYPE_DEFS[ty].plural}</h2><div className="grid">{recs.filter(r => r.type === ty).map(r => <RecordCard key={r.id} r={r} />)}</div></section>)}</div>;
}

export function NutritionHub() {
  const lang = useLang();
  return <div className="page"><h1>{t('nutrition', lang)}</h1><div className="grid">{(['food', 'vitamin', 'mineral', 'supplement', 'herb'] as ContentType[]).map(ty => <a key={ty} className="tile" href={`#/browse/${ty}`}><h3>{TYPE_DEFS[ty].plural}</h3></a>)}</div></div>;
}

// ------------------------------------------------------------------ Library (book reader)
export function Library({ id }: { id?: string }) {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const all = repo.list('chapter').filter(r => pub(r, admin)).sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0));
  const refs = repo.list('reference').filter(r => pub(r, admin));
  const cur = id ? repo.get(id) : undefined;
  const idx = cur ? all.findIndex(x => x.id === cur.id) : -1;
  const [bm, setBm] = useState(false);
  useEffect(() => { if (cur) { repo.store.put('progress', 'reading', { id: cur.id, at: Date.now() }); repo.store.get('bookmarks', cur.id).then(x => setBm(!!x)); } }, [id]);
  const toc = (
    <div className="card toc"><h3>{t('contents', lang)}</h3>{all.length === 0 && <small>{t('noRecords', lang)}</small>}
      {all.map(c => <a key={c.id} className={'lv-' + (c.data.level ?? 'chapter')} href={`#/library/${c.id}`} style={{ fontWeight: cur?.id === c.id ? 700 : undefined }}><Title r={c} lang={lang} /></a>)}
      {refs.length > 0 && <a href="#/browse/reference" style={{ marginTop: 10 }}>{t('referencesLabel', lang)} ({refs.length})</a>}</div>);
  const body = cur ? pickLang(cur.data.body, lang) : null;
  const gloss = cur ? listItems(pickLang(cur.data.glossary, lang).text) : [];
  return (
    <div className="page"><div className="split" style={{ gridTemplateColumns: 'minmax(220px,300px) 1fr', alignItems: 'start' }}>
      {toc}
      <div>{!cur ? <div className="card"><h1>{t('library', lang)}</h1><p>{lang === 'sw' ? 'Chagua sura kutoka yaliyomo kuanza kusoma.' : 'Choose a chapter from the contents to start reading.'}</p></div> : <article>
        <div className="row"><span className="kind">{cur.data.level}</span><span style={{ flex: 1 }} /><button className="btn ghost sm" onClick={async () => { if (bm) await repo.store.delete('bookmarks', cur.id); else await repo.store.put('bookmarks', cur.id, { id: cur.id, at: Date.now() }); setBm(!bm); }}>{bm ? '★' : '☆'} {t('bookmark', lang)}</button>{admin && <a className="btn sm" href={`#/admin/edit/${cur.id}`}>Edit</a>}</div>
        <h1><Title r={cur} lang={lang} /></h1>
        {body!.missing ? <div className="notice">{pickLang(cur.data.body, 'en').text || pickLang(cur.data.body, 'sw').text ? t('notAvailable', lang) : t('noRecords', lang)}</div> : body!.text.split(/\n{2,}/).map((p, i) => /^#{1,3} /.test(p) ? <h2 key={i}>{p.replace(/^#+ /, '')}</h2> : <p key={i} style={{ fontFamily: 'var(--serif)', fontSize: '1.06em', lineHeight: 1.75 }}>{p}</p>)}
        {gloss.length > 0 && <section className="sec"><h2>Glossary</h2><dl>{gloss.map((g, i) => { const [k, ...v] = g.split(':'); return <React.Fragment key={i}><dt style={{ fontWeight: 700 }}>{k}</dt><dd>{v.join(':')}</dd></React.Fragment>; })}</dl></section>}
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 24 }}>{idx > 0 ? <a className="btn ghost" href={`#/library/${all[idx - 1].id}`}>← <Title r={all[idx - 1]} lang={lang} /></a> : <span />}{idx >= 0 && idx < all.length - 1 && <a className="btn" href={`#/library/${all[idx + 1].id}`}><Title r={all[idx + 1]} lang={lang} /> →</a>}</div>
        <p className="disc">{repo.settings.disclaimer[lang]}</p></article>}</div></div></div>
  );
}

// ------------------------------------------------------------------ Learn
interface QProg { id: string; attempts: number; correct: number; last: boolean; at: number }
export function Learn() {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const [mode, setMode] = useState<'quiz' | 'cards'>('quiz'); const [diff, setDiff] = useState(''); const [topic, setTopic] = useState(''); const [kind, setKind] = useState(''); const [onlyMissed, setOnlyMissed] = useState(false);
  const [stats, setStats] = useState<Record<string, QProg>>({}); const [session, setSession] = useState<string[] | null>(null);
  const load = async () => { const m: Record<string, QProg> = {}; for (const p of await repo.store.getAll<any>('progress')) if (p.attempts !== undefined) m[p.id] = p; setStats(m); };
  useEffect(() => { load(); }, []);
  const all = repo.list('quiz').filter(q => pub(q, admin));
  const inLang = all.filter(q => !pickLang(q.data.question, lang).missing);
  const topics = [...new Set(all.map(q => q.data.topic).filter(Boolean))] as string[];
  const pool = inLang.filter(q => (!diff || q.data.difficulty === diff) && (!topic || q.data.topic === topic) && (!kind || q.data.kind === kind) && (!onlyMissed || (stats[q.id] && !stats[q.id].last)));
  const totalAns = Object.values(stats).reduce((s, x) => s + x.attempts, 0), totalOk = Object.values(stats).reduce((s, x) => s + x.correct, 0);
  if (session) return <QuizRunner ids={session} mode={mode} onDone={() => { setSession(null); load(); }} />;
  return (
    <div className="page"><h1>{t('quizzes', lang)}</h1>
      <div className="card"><div className="row">
        <select style={{ flex: 1 }} value={diff} onChange={e => setDiff(e.target.value)}><option value="">{t('all', lang)} levels</option>{['beginner', 'intermediate', 'advanced'].map(d => <option key={d}>{d}</option>)}</select>
        <select style={{ flex: 1 }} value={kind} onChange={e => setKind(e.target.value)}><option value="">{t('all', lang)} types</option>{['multiple-choice', 'true-false', 'flashcard', 'anatomy-id'].map(d => <option key={d}>{d}</option>)}</select>
        <select style={{ flex: 1 }} value={topic} onChange={e => setTopic(e.target.value)}><option value="">{t('all', lang)} topics</option>{topics.map(d => <option key={d}>{d}</option>)}</select>
        <label className="row"><input type="checkbox" checked={onlyMissed} onChange={e => setOnlyMissed(e.target.checked)} /> {lang === 'sw' ? 'Nilizokosea tu' : 'Missed only'}</label></div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn" disabled={!pool.length} onClick={() => { setMode('quiz'); setSession(shuffle(pool.filter(q => q.data.kind !== 'flashcard').map(q => q.id))); }}>▶ {t('start', lang)} quiz ({pool.filter(q => q.data.kind !== 'flashcard').length})</button>
          <button className="btn ghost" disabled={!pool.length} onClick={() => { setMode('cards'); setSession(shuffle(pool.map(q => q.id))); }}>🃏 Flashcards ({pool.length})</button></div>
        {all.length > inLang.length && <p className="miss" style={{ marginTop: 10 }}>{all.length - inLang.length} {lang === 'sw' ? 'maswali hayapatikani kwa Kiswahili.' : 'questions are not yet available in English.'}</p>}
        {all.length === 0 && <div className="notice info" style={{ marginTop: 10 }}>{t('noRecords', lang)}</div>}</div>
      <div className="card" style={{ marginTop: 16 }}><h3>{lang === 'sw' ? 'Maendeleo yako' : 'Your progress'} <small style={{ color: 'var(--mute)' }}>({lang === 'sw' ? 'imehifadhiwa kwenye kifaa hiki' : 'stored on this device'})</small></h3>
        <div className="bar"><i style={{ width: totalAns ? `${(100 * totalOk) / totalAns}%` : '0%' }} /></div><p>{totalOk}/{totalAns} {t('correct', lang).toLowerCase()} · {Object.keys(stats).length} {lang === 'sw' ? 'maswali yamejaribiwa' : 'questions attempted'}</p></div></div>
  );
}
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

function QuizRunner({ ids, mode, onDone }: { ids: string[]; mode: 'quiz' | 'cards'; onDone: () => void }) {
  const repo = useRepo(); const lang = useLang();
  const [i, setI] = useState(0); const [picked, setPicked] = useState<number | null>(null); const [flip, setFlip] = useState(false); const [score, setScore] = useState(0);
  const q = repo.get(ids[i]);
  if (!q) return <div className="page"><div className="card"><h2>{t('correct', lang)}: {score}/{ids.length}</h2><button className="btn" onClick={onDone}>OK</button></div></div>;
  const d = q.data; const qt = pickLang(d.question, lang).text;
  const opts = d.kind === 'true-false' ? [lang === 'sw' ? 'Kweli' : 'True', lang === 'sw' ? 'Si kweli' : 'False'] : listItems(pickLang(d.options, lang).text);
  const correctIdx = d.kind === 'true-false' ? (String(d.correct).toLowerCase() === 'true' ? 0 : 1) : (parseInt(d.correct) || 1) - 1;
  const record = async (ok: boolean) => { const old = await repo.store.get<QProg>('progress', 'q:' + q.id); await repo.store.put('progress', 'q:' + q.id, { id: q.id, attempts: (old?.attempts ?? 0) + 1, correct: (old?.correct ?? 0) + (ok ? 1 : 0), last: ok, at: Date.now() }); };
  const next = () => { setPicked(null); setFlip(false); setI(i + 1); };
  const expl = pickLang(d.explanation, lang);
  return (
    <div className="page"><div className="bar" style={{ marginBottom: 14 }}><i style={{ width: `${(100 * i) / ids.length}%` }} /></div>
      <div className="card"><span className="kind">{d.difficulty} · {i + 1}/{ids.length}</span><h2>{qt}</h2>
        {mode === 'cards' || d.kind === 'flashcard' ? <>
          <div className="card flash" onClick={() => setFlip(!flip)}>{flip ? (pickLang(d.answer, lang).text || (opts[correctIdx] ?? '—')) : qt}</div>
          {flip && <div className="row" style={{ marginTop: 12 }}><button className="btn danger" onClick={async () => { await record(false); next(); }}>✗ {lang === 'sw' ? 'Sikujua' : 'Missed'}</button><button className="btn" onClick={async () => { await record(true); setScore(score + 1); next(); }}>✓ {lang === 'sw' ? 'Nilijua' : 'Knew it'}</button></div>}
        </> : <>
          {opts.map((o, k) => <button key={k} className={'opt' + (picked !== null ? (k === correctIdx ? ' good' : k === picked ? ' bad' : '') : '')} disabled={picked !== null} onClick={async () => { setPicked(k); await record(k === correctIdx); if (k === correctIdx) setScore(score + 1); }}>{o}</button>)}
          {picked !== null && <div className={'notice ' + (picked === correctIdx ? 'info' : '')}><b>{picked === correctIdx ? t('correct', lang) : t('incorrect', lang)}.</b> {expl.missing ? (pickLang(d.explanation, 'en').text || pickLang(d.explanation, 'sw').text ? t('notAvailable', lang) : '') : expl.text}</div>}
          {picked !== null && <button className="btn" onClick={next}>{t('next', lang)}</button>}</>}
      </div></div>
  );
}

// ------------------------------------------------------------------ Search / Bookmarks
export function SearchView({ initial }: { initial?: string }) {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const [q, setQ] = useState(initial ?? ''); const [type, setType] = useState('');
  const hits = useMemo(() => search(repo, q, { publishedOnly: !admin, types: type ? [type as ContentType] : undefined }), [q, type, repo.version, admin]);
  return (
    <div className="page"><h1>{t('search', lang)}</h1>
      <div className="row"><input autoFocus type="text" style={{ flex: 1 }} placeholder={t('searchPlaceholder', lang)} value={q} onChange={e => setQ(e.target.value)} />
        <select value={type} onChange={e => setType(e.target.value)} style={{ width: 180 }}><option value="">{t('all', lang)}</option>{CONTENT_TYPES.filter(x => !['media', 'category'].includes(x)).map(x => <option key={x} value={x}>{TYPE_DEFS[x].plural}</option>)}</select></div>
      <p style={{ color: 'var(--mute)' }}>{q && `${hits.length} ${lang === 'sw' ? 'matokeo' : 'results'}`} <small>· English + Kiswahili</small></p>
      <div className="grid">{hits.slice(0, 120).map(h => <a key={h.record.id} className="tile" href={`#/r/${h.record.id}`}><span className="kind">{TYPE_DEFS[h.record.type].label}</span><h3><Title r={h.record} lang={lang} /></h3><small>{h.matched.slice(0, 3).join(' · ')}</small></a>)}</div></div>
  );
}

export function Bookmarks() {
  const { admin } = useApp(); const repo = useRepo(); const lang = useLang();
  const [ids, setIds] = useState<string[]>([]);
  const load = () => repo.store.getAll<any>('bookmarks').then(x => setIds(x.sort((a, b) => b.at - a.at).map(b => b.id)));
  useEffect(() => { load(); }, []);
  const recs = ids.map(i => repo.get(i)).filter(r => r && pub(r, admin)) as RecordBase[];
  return <div className="page"><h1>{t('bookmarks', lang)}</h1>{recs.length === 0 ? <div className="notice info">☆</div> : <div className="grid">{recs.map(r => <RecordCard key={r.id} r={r} />)}</div>}</div>;
}

// ------------------------------------------------------------------ Settings (user)
export function SettingsView() {
  const { repo, toast, sync, admin } = useApp(); useRepo(); const lang = useLang();
  const s = repo.settings;
  const [usage, setUsage] = useState('');
  useEffect(() => { navigator.storage?.estimate?.().then(e => setUsage(`${((e.usage ?? 0) / 1048576).toFixed(1)} MB / ${((e.quota ?? 0) / 1048576).toFixed(0)} MB`)); }, [repo.version]);
  const doExport = async () => { const { bytes } = await exportPackage(repo, { includeMedia: true }); downloadBlob(bytes, `healthpedia-backup-${new Date().toISOString().slice(0, 10)}.hpkg.zip`, 'application/zip'); };
  return (
    <div className="page"><h1>{t('settings', lang)}</h1>
      <div className="card"><div className="split">
        <div><label className="f">{t('language', lang)}</label><select value={s.language} onChange={e => repo.saveSettings({ language: e.target.value })}><option value="en">English</option><option value="sw">Kiswahili</option></select></div>
        <div><label className="f">{t('theme', lang)}</label><select value={s.theme} onChange={e => repo.saveSettings({ theme: e.target.value })}><option value="light">{t('light', lang)}</option><option value="dark">{t('dark', lang)}</option></select></div>
        <div><label className="f">{t('fontSize', lang)}: {s.fontSize}px</label><input type="range" min="13" max="24" value={s.fontSize} onChange={e => repo.saveSettings({ fontSize: +e.target.value })} /></div>
        <div><label className="f">Offline storage</label><p>{usage || '—'}</p></div></div></div>
      <div className="card" style={{ marginTop: 16 }}><h3>Database package</h3>
        <p>{lang === 'sw' ? 'Ingiza hifadhidata uliyopewa (.zip) au hifadhi nakala ya data yako. Hakuna akaunti ya Google inayohitajika.' : 'Import a database package someone gave you (.zip) or save a backup of your data. No Google account is required.'}</p>
        <div className="row"><button className="btn" onClick={doExport}>⬇ Backup</button><ImportButton /></div></div>
      <div className="card" style={{ marginTop: 16 }}><h3>{t('sync', lang)}</h3><SyncBadge /><p>{s.sync.url ? `Connected · last sync ${s.sync.lastSyncAt || 'never'}` : 'Not connected (offline / independent mode).'}</p>
        {s.sync.url && <button className="btn" onClick={async () => { const r = await sync.sync(); toast(r.error ? r.error : `Synced: ↓${r.pulled} ↑${r.pushed}`, !!r.error); }}>{t('sync', lang)}</button>}
        {!s.sync.url && <small>Administrator can connect a Google Sheet under Administrator ▸ Google connection.</small>}</div>
      <p className="disc">Healthpedia 0.1.0 · {repo.settings.disclaimer[lang]}</p></div>
  );
}

export function SyncBadge() {
  const { sync, repo } = useApp(); const [, force] = useState(0);
  useEffect(() => sync.subscribe(() => force(x => x + 1)), [sync]);
  if (!repo.settings.sync.url) return null;
  return <span title={sync.lastError || sync.state}><span className={'syncdot ' + sync.state} />{sync.state}</span>;
}

export function ImportButton({ label = '⬆ Import package' }: { label?: string }) {
  const { repo, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const f = await pickFile('.zip,.hpkg'); if (!f) return;
    setBusy(true);
    try {
      const bytes = await fileBytes(f); const insp = await inspectPackage(bytes, repo);
      if (!insp.ok) { toast('Package rejected: ' + insp.errors.join(' '), true); return; }
      const sum = Object.entries(insp.byType).map(([k, v]) => `${k}: ${v.total} (${v.new} new, ${v.differing} differ)`).join('\n');
      const replace = !confirm(`Package OK.\n${sum}\n${insp.warnings.join('\n')}\n\nOK = MERGE with existing data (recommended)\nCancel = more options`);
      if (replace) { if (!confirm('REPLACE existing database with this package?\nA backup of your current data will be downloaded first and nothing is permanently erased.')) return; }
      const rep = await importPackage(bytes, repo, { mode: replace ? 'replace' : 'merge', onConflict: 'keep-newer', includeConfig: replace });
      if (rep.backup) downloadBlob(rep.backup, 'healthpedia-pre-import-backup.zip', 'application/zip');
      toast(`Imported: ${rep.added} added, ${rep.updated} updated, ${rep.skipped} unchanged`);
    } catch (e: any) { toast(e.message, true); } finally { setBusy(false); }
  };
  return <button className="btn ghost" disabled={busy} onClick={run}>{busy ? '…' : label}</button>;
}

// ------------------------------------------------------------------ First-run wizard
export function Setup({ onDone }: { onDone: () => void }) {
  const { repo, toast } = useApp();
  const [step, setStep] = useState(0); const [lang, setLang] = useState<Lang>('en'); const [mode, setMode] = useState<'independent' | 'personal'>('independent');
  const [p1, setP1] = useState(''); const [p2, setP2] = useState(''); const [starter, setStarter] = useState(false);
  const L = (en: string, sw: string) => lang === 'sw' ? sw : en;
  const finish = async () => {
    try {
      if (p1) { if (p1.length < 6) return toast(L('Passcode must be at least 6 characters', 'Nenosiri liwe na angalau herufi 6'), true); if (p1 !== p2) return toast(L('Passcodes do not match', 'Manenosiri hayalingani'), true); }
      await installStructure(repo);
      if (starter) await installStarterPack(repo);
      const salt = crypto.randomUUID();
      await repo.saveSettings({ language: lang, mode, setupDone: true, ...(p1 ? { adminSalt: salt, adminHash: await hashPass(p1, salt) } : {}) } as any);
      onDone();
    } catch (e: any) { toast(e.message, true); }
  };
  return (
    <div style={{ maxWidth: 640, margin: '6vh auto', padding: 20 }}>
      <div className="hero" style={{ padding: 26 }}><h1>Healthpedia</h1><p>{L('Welcome. Let us set up your copy.', 'Karibu. Tuweke mipangilio ya nakala yako.')}</p></div>
      <div className="card">
        {step === 0 && <><h2>1 · {L('Language', 'Lugha')}</h2><div className="row"><button className={'btn ' + (lang === 'en' ? '' : 'ghost')} onClick={() => setLang('en')}>English</button><button className={'btn ' + (lang === 'sw' ? '' : 'ghost')} onClick={() => setLang('sw')}>Kiswahili</button></div></>}
        {step === 1 && <><h2>2 · {L('How will you use it?', 'Utaitumiaje?')}</h2>
          <label className="opt" style={{ background: mode === 'independent' ? 'var(--warn-bg)' : undefined }}><input type="radio" checked={mode === 'independent'} onChange={() => setMode('independent')} /> <b>{L('Independent / offline', 'Huru / bila mtandao')}</b><br /><small>{L('Works fully offline. Import a database package someone gave you, or start empty. No Google account needed.', 'Inafanya kazi bila mtandao. Ingiza kifurushi ulichopewa au anza tupu. Hakuna akaunti ya Google.')}</small></label>
          <label className="opt" style={{ background: mode === 'personal' ? 'var(--warn-bg)' : undefined }}><input type="radio" checked={mode === 'personal'} onChange={() => setMode('personal')} /> <b>{L('Personal administrator (Google Sheets + Drive)', 'Msimamizi binafsi (Google Sheets + Drive)')}</b><br /><small>{L('You will connect your own Sheet and Drive folder next (Administrator ▸ Google connection).', 'Utaunganisha Sheet na folda yako ya Drive baadaye.')}</small></label></>}
        {step === 2 && <><h2>3 · {L('Administrator passcode', 'Nenosiri la msimamizi')}</h2><p><small>{L('Protects the editing tools on this device. Leave blank to skip (anyone using this device could then open them).', 'Linalinda zana za kuhariri kwenye kifaa hiki. Acha wazi kuruka.')}</small></p>
          <input type="password" placeholder={L('Passcode (6+ characters)', 'Nenosiri (herufi 6+)')} value={p1} onChange={e => setP1(e.target.value)} /><label className="f">{L('Repeat', 'Rudia')}</label><input type="password" value={p2} onChange={e => setP2(e.target.value)} /></>}
        {step === 3 && <><h2>4 · {L('Starting content', 'Maudhui ya kuanzia')}</h2>
          <p>{L('The 21 body-system categories, navigation and the book outline are always created. You can also add a tiny starter pack (8 organs + magnesium) as unreviewed DRAFTS to see how records work.', 'Makundi 21 ya mifumo ya mwili, menyu na muhtasari wa kitabu huundwa kila mara. Unaweza kuongeza kifurushi kidogo cha kuanzia (viungo 8 + magnesiamu) kama RASIMU ambazo hazijakaguliwa.')}</p>
          <label className="row"><input type="checkbox" checked={starter} onChange={e => setStarter(e.target.checked)} /> {L('Add starter drafts', 'Ongeza rasimu za kuanzia')}</label>
          <p><small>{L('Have a database package? Finish setup, then use Settings ▸ Import package.', 'Una kifurushi cha hifadhidata? Maliza kisha tumia Mipangilio ▸ Ingiza kifurushi.')}</small></p></>}
        <div className="row" style={{ marginTop: 18, justifyContent: 'space-between' }}>{step > 0 ? <button className="btn ghost" onClick={() => setStep(step - 1)}>←</button> : <span />}{step < 3 ? <button className="btn" onClick={() => setStep(step + 1)}>{t('next', lang)} →</button> : <button className="btn" onClick={finish}>✓ {L('Finish', 'Maliza')}</button>}</div>
      </div></div>
  );
}
