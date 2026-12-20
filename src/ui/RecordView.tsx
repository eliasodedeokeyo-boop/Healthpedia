import React, { useEffect, useState } from 'react';
import { EVIDENCE_CLASSES, FieldDef, Lang, RecordBase, TYPE_DEFS, listItems, pickLang } from '../core/schema';
import { relationshipGroups } from '../core/search';
import { t } from '../core/i18n';
import { Title, go, useApp, useLang, useRepo } from './ctx';

/** Shows images / video stored as media records; pulls from Google Drive on demand when connected. */
function MediaStrip({ ids }: { ids: string[] }) {
  const { repo, sync } = useApp();
  const [items, setItems] = useState<{ id: string; url: string; kind: string; alt: string; caption: string }[]>([]);
  useEffect(() => {
    let dead = false;
    (async () => {
      const out: typeof items = [];
      for (const id of ids) {
        const m = repo.get(id); if (!m || m.type !== 'media') continue;
        let b = await repo.getBlob(id);
        if (!b && navigator.onLine) { try { b = await sync.fetchMedia(id); } catch { /* offline or not connected */ } }
        if (b) out.push({ id, url: URL.createObjectURL(new Blob([b.bytes as BlobPart], { type: b.mime })), kind: m.data.kind, alt: m.data.alt || '', caption: m.data.caption?.en || '' });
      }
      if (!dead) setItems(out);
    })();
    return () => { dead = true; };
  }, [ids.join(',')]);
  if (!items.length) return null;
  return <div className="row" style={{ margin: '12px 0' }}>{items.map(i => i.kind === 'video' ? <video key={i.id} src={i.url} controls style={{ maxWidth: 360, borderRadius: 10 }} /> : <figure key={i.id} style={{ margin: 0 }}><img src={i.url} alt={i.alt} style={{ maxWidth: 260, maxHeight: 220, borderRadius: 10 }} />{i.caption && <figcaption><small>{i.caption}</small></figcaption>}</figure>)}</div>;
}

export function EvidenceBadge({ cls }: { cls?: string }) {
  if (!cls || !EVIDENCE_CLASSES[cls]) return null;
  return <span className="ev" style={{ background: EVIDENCE_CLASSES[cls].color }} title={EVIDENCE_CLASSES[cls].label}>{EVIDENCE_CLASSES[cls].label}</span>;
}

function Paras({ text }: { text: string }) {
  return <>{text.split(/\n{2,}/).map((p, i) => <p key={i}>{p.split('\n').map((l, j) => <React.Fragment key={j}>{j > 0 && <br />}{l}</React.Fragment>)}</p>)}</>;
}

function FieldBlock({ f, r, lang }: { f: FieldDef; r: RecordBase; lang: Lang }) {
  const repo = useRepo();
  const v = r.data[f.key];
  if (f.kind.startsWith('bi-')) {
    const any = pickLang(v, 'en').text || pickLang(v, 'sw').text;
    if (!any) return null;
    const p = pickLang(v, lang);
    return (
      <div className={'blk' + (f.safety ? ' safety' : '')}>
        <h4>{f.label}</h4>
        {p.missing ? <div className="miss">{t('notAvailable', lang)}</div> : f.kind === 'bi-list' ? <ul>{listItems(p.text).map((x, i) => <li key={i}>{x}</li>)}</ul> : <Paras text={p.text} />}
      </div>
    );
  }
  if (f.kind === 'evidence') return v ? <div className="blk"><h4>{f.label}</h4><EvidenceBadge cls={v} /></div> : null;
  if (f.kind === 'bool') return v ? <div className="blk"><h4>{f.label}</h4>✓</div> : null;
  if (f.kind === 'refs') {
    const recs = (Array.isArray(v) ? v : []).map((id: string) => repo.get(id)).filter(Boolean) as RecordBase[];
    if (!recs.length || f.refTypes?.every(x => x === 'reference')) return null;
    return <div className="blk"><h4>{f.label}</h4><div className="row">{recs.map(x => <a key={x.id} className="pill" href={`#/r/${x.id}`}><Title r={x} lang={lang} /></a>)}</div></div>;
  }
  if (v === undefined || v === '' || v === null) return null;
  return <div className="blk"><h4>{f.label}</h4><p>{String(v)}</p></div>;
}

export function RecordView({ id, preview }: { id: string; preview?: boolean }) {
  const { repo, admin } = useApp();
  const lang = useLang();
  const r = useRepo().get(id);
  const [bm, setBm] = useState(false);
  useEffect(() => { repo.store.get('bookmarks', id).then(x => setBm(!!x)); }, [id]);
  useEffect(() => { if (r) repo.store.put('progress', 'last:' + r.id, { id: r.id, at: Date.now() }); }, [id]);
  if (!r || (!admin && !preview && r.status !== 'published')) return <div className="card">{t('noRecords', lang)}</div>;
  const def = TYPE_DEFS[r.type];
  const fields = repo.fields(r.type).filter(f => f.key !== def.titleKey);
  const sections: Record<string, FieldDef[]> = {};
  for (const f of fields) (sections[f.section ?? 'Details'] ??= []).push(f);
  const refs = repo.fields(r.type).filter(f => f.kind === 'refs' && f.refTypes?.includes('reference')).flatMap(f => r.data[f.key] ?? []).map((i: string) => repo.get(i)).filter(Boolean) as RecordBase[];
  const groups = relationshipGroups(repo, r, !admin);
  const toggleBm = async () => { if (bm) await repo.store.delete('bookmarks', id); else await repo.store.put('bookmarks', id, { id, at: Date.now() }); setBm(!bm); };
  const titleT = r.data[def.titleKey];
  const emerg = r.type === 'disease' && r.data.emergency;
  return (
    <article>
      <div className="row"><span className="kind">{def.label}</span>
        {r.status !== 'published' && <span className="pill draft">{t('draftNotice', lang)}</span>}
        {r.review !== 'reviewed' && <span className="pill">{t('unreviewedNotice', lang)}</span>}
        {r.review === 'outdated' && <span className="pill draft">{t('outdatedNotice', lang)}</span>}
        <span style={{ flex: 1 }} />
        <button className="btn ghost sm" onClick={toggleBm}>{bm ? '★ ' + t('bookmarked', lang) : '☆ ' + t('bookmark', lang)}</button>
        {admin && <a className="btn sm" href={`#/admin/edit/${r.id}`}>Edit</a>}
      </div>
      <h1 style={{ marginTop: 8 }}>{pickLang(titleT, lang).text || <Title r={r} lang={lang} />}</h1>
      {pickLang(titleT, lang).missing && <div className="notice">{t('notAvailable', lang)} {t('showingOther', lang)}</div>}
      {r.data.scientificName && <p style={{ color: 'var(--mute)', fontStyle: 'italic', marginTop: -8 }}>{r.data.scientificName}{r.data.botanicalName ? '' : ''}</p>}
      {r.data.botanicalName && <p style={{ color: 'var(--mute)', fontStyle: 'italic', marginTop: -8 }}>{r.data.botanicalName}</p>}
      {(() => { const ids = [...String(r.data.photos ?? '').split(','), String(r.data.animationUrl ?? '')].map(x => x.trim()).filter(x => x && !/^https?:/.test(x)); return ids.length ? <MediaStrip ids={ids} /> : null; })()}
      {emerg && <div className="notice danger"><b>⚠ {t('emergency', lang)}</b><br />{pickLang(r.data.emergencyWarning, lang).text || t('emergencyDefault', lang)}</div>}
      {Object.entries(sections).map(([name, fs]) => {
        const body = fs.map(f => <FieldBlock key={f.key} f={f} r={r} lang={lang} />);
        const hasAny = fs.some(f => { const v = r.data[f.key]; return f.kind.startsWith('bi-') ? (pickLang(v, 'en').text || pickLang(v, 'sw').text) : Array.isArray(v) ? v.length : v; });
        return hasAny ? <section className="sec" key={name}><h2>{name}</h2>{body}</section> : null;
      })}
      {groups.length > 0 && <section className="sec"><h2>{t('related', lang)}</h2>
        {groups.map(g => <div className="blk" key={g.type}><h4>{g.label}</h4><div className="row">{g.records.map(x => <a key={x.id} className="pill" href={`#/r/${x.id}`}><Title r={x} lang={lang} /></a>)}</div></div>)}</section>}
      {refs.length > 0 && <section className="sec"><h2>{t('referencesLabel', lang)}</h2><ol>{refs.map(x => <li key={x.id}>
        {x.data.title}{x.data.source ? ` — ${x.data.source}` : ''}{x.data.published ? ` (${x.data.published})` : ''} {x.data.url && <a href={x.data.url} target="_blank" rel="noreferrer">link</a>} <EvidenceBadge cls={x.data.evidence} />
        {!x.data.verified && <span className="pill draft" style={{ marginLeft: 6 }}>unverified</span>}{x.data.outdated && <span className="pill draft" style={{ marginLeft: 6 }}>outdated</span>}</li>)}</ol></section>}
      <p className="disc">{repo.settings.disclaimer[lang]}</p>
    </article>
  );
}

export function RecordCard({ r }: { r: RecordBase }) {
  const lang = useLang();
  const def = TYPE_DEFS[r.type];
  return (
    <a className="tile" href={`#/r/${r.id}`}>
      <span className="kind">{def.label}</span>
      <h3><Title r={r} lang={lang} /></h3>
      {(r.data.scientificName || r.data.botanicalName) && <small><i>{r.data.scientificName || r.data.botanicalName}</i></small>}
      {r.status !== 'published' && <div><span className="pill draft">{r.status}</span></div>}
    </a>
  );
}
