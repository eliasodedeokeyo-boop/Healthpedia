import React from 'react';
import { createRoot } from 'react-dom/client';
import { IdbStore } from './core/store';
import { Repo } from './core/repo';
import { Root } from './ui/App';
import './ui/styles.css';

async function boot() {
  const el = document.getElementById('root')!;
  try {
    const repo = new Repo(new IdbStore());
    await repo.load();
    // Ask the browser to keep our offline data (prevents eviction under storage pressure).
    navigator.storage?.persist?.().catch(() => {});
    (window as any).__repo = repo;     // handy for debugging / automated checks
    createRoot(el).render(<Root repo={repo} />);
  } catch (e: any) {
    el.innerHTML = `<div style="max-width:560px;margin:10vh auto;font-family:system-ui;padding:20px"><h2>Local storage unavailable</h2><p>Healthpedia could not open its offline database: ${String(e?.message ?? e)}</p><p>Private/incognito windows and some locked-down browsers block it. Open the app in a normal window.</p></div>`;
  }
}
boot();
