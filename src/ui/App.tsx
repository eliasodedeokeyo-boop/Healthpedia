import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Repo } from '../core/repo';
import { AppsScriptTransport, SyncEngine, Transport } from '../core/sync';
import { ContentType, TYPE_DEFS } from '../core/schema';
import { t } from '../core/i18n';
import { Ctx, go, useApp, useLang, useRepo, useRoute } from './ctx';
import { Anatomy, Bookmarks, Browse, Detail, Home, Learn, Library, NutritionHub, SearchView, SettingsView, Setup, SyncBadge, Systems } from './views';
import { Admin, AdminGate, Editor } from './admin';

const offlineTransport: Transport = new Proxy({} as Transport, { get: () => async () => { throw Object.assign(new Error('Google connection is not configured (Administrator ▸ Google connection).'), { fatal: true }); } });

export function Root({ repo }: { repo: Repo }) {
  const [toastMsg, setToast] = useState<{ m: string; err: boolean } | null>(null);
  const [admin, setAdmin] = useState(() => sessionStorage.getItem('hp-admin') === '1');
  const engine = useMemo(() => new SyncEngine(repo, offlineTransport), [repo]);
  const toast = useCallback((m: string, err = false) => { setToast({ m, err }); setTimeout(() => setToast(null), err ? 6000 : 2600); }, []);
  const rebuildSync = useCallback(() => {
    const s = repo.settings.sync;
    engine.transport = s.url && s.token ? new AppsScriptTransport(s.url, s.token) : offlineTransport;
    engine.stop(); if (s.url && s.token && s.auto) engine.start(s.intervalMin || 5);
  }, [repo, engine]);
  useEffect(() => {
    rebuildSync();
    const on = () => { if (repo.settings.sync.url && repo.settings.sync.auto) engine.sync().catch(() => {}); };
    addEventListener('online', on);
    if (navigator.onLine) setTimeout(on, 3000);        // catch up on launch
    return () => removeEventListener('online', on);
  }, []);
  const value = useMemo(() => ({ repo, sync: engine, toast, admin, setAdmin, rebuildSync }), [repo, engine, toast, admin, rebuildSync]);
  return <Ctx.Provider value={value}><Shell />{toastMsg && <div className={'toast' + (toastMsg.err ? ' err' : '')} role="status">{toastMsg.m}</div>}</Ctx.Provider>;
}

function Shell() {
  const repo = useRepo(); const lang = useLang(); const { admin } = useApp();
  const [path] = useRoute(); const [open, setOpen] = useState(false);
  const [setupDone, setSetupDone] = useState(repo.settings.setupDone);
  useEffect(() => { document.documentElement.dataset.theme = repo.settings.theme; document.documentElement.style.setProperty('--fs', repo.settings.fontSize + 'px'); document.documentElement.lang = lang; document.documentElement.style.setProperty('--pri', repo.settings.theme === 'dark' ? '' : repo.settings.brand.primary); if (repo.settings.theme === 'dark') document.documentElement.style.removeProperty('--pri'); document.documentElement.style.setProperty('--acc', repo.settings.brand.accent); }, [repo.version]);
  useEffect(() => setOpen(false), [path]);
  if (!setupDone && !repo.settings.setupDone) return <Setup onDone={() => setSetupDone(true)} />;
  const [p, query] = path.split('?'); const seg = p.split('/').filter(Boolean);
  const nav = repo.nav.filter(n => n.enabled).sort((a, b) => a.order - b.order);
  const active = (r: string) => r === '/' ? p === '/' : p === r || p.startsWith(r + '/') || (r.startsWith('/browse/') && p === '/r/x');
  let view: React.ReactNode;
  switch (seg[0]) {
    case undefined: view = <Home />; break;
    case 'anatomy': view = <Anatomy />; break;
    case 'browse': view = TYPE_DEFS[seg[1] as ContentType] ? <Browse key={seg[1]} type={seg[1] as ContentType} /> : <Home />; break;
    case 'r': view = <Detail id={seg[1]} />; break;
    case 'systems': view = <Systems catId={seg[1]} />; break;
    case 'nutrition': view = <NutritionHub />; break;
    case 'library': view = <Library id={seg[1]} />; break;
    case 'learn': view = <Learn />; break;
    case 'search': view = <SearchView />; break;
    case 'bookmarks': view = <Bookmarks />; break;
    case 'settings': view = <SettingsView />; break;
    case 'admin': view = seg[1] === 'edit' ? <AdminGate><Editor key={seg[2]} id={seg[2]} /></AdminGate> : seg[1] === 'new' ? <AdminGate><Editor key={seg[2] + (query ?? '')} type={seg[2] as ContentType} query={query} /></AdminGate> : <Admin tab={seg[1] ?? 'content'} />; break;
    default: view = <Home />;
  }
  return (
    <div className="shell">
      <aside className={'side' + (open ? ' open' : '')}>
        <div className="brand"><svg viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#f7f4ee" /><path d="M64 98S28 76 28 50a18 18 0 0 1 36-6 18 18 0 0 1 36 6c0 26-36 48-36 48z" fill="#0f5c63" /></svg>{repo.settings.brand.name}</div>
        <nav className="nav">
          {nav.map(n => <a key={n.id} href={'#' + n.route} className={active(n.route) ? 'on' : ''}>{n.label[lang] || n.label.en}</a>)}
          <div className="sep" />
          <a href="#/admin/content" className={seg[0] === 'admin' ? 'on' : ''}>⚙ {t('admin', lang)}</a>
        </nav>
      </aside>
      <div className="main">
        <header className="top">
          <button className="btn ghost sm menu-btn" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
          <form className="grow" onSubmit={e => { e.preventDefault(); const q = (e.currentTarget.elements.namedItem('q') as HTMLInputElement).value; if (q) go('/search'); }}><input name="q" type="text" placeholder={t('searchPlaceholder', lang)} onFocus={() => seg[0] !== 'search' && go('/search')} style={{ maxWidth: 480 }} /></form>
          <SyncBadge />{!navigator.onLine && <span className="pill">{t('offline', lang)}</span>}
          <button className="btn ghost sm" onClick={() => repo.saveSettings({ language: lang === 'en' ? 'sw' : 'en' })}>{lang === 'en' ? 'Kiswahili' : 'English'}</button>
          {admin && <span className="pill pub">admin</span>}
        </header>
        <main>{view}</main>
      </div>
    </div>
  );
}
