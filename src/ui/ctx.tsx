import React, { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { Repo } from '../core/repo';
import { SyncEngine } from '../core/sync';
import { Lang, RecordBase, recordTitle } from '../core/schema';
import { t as tr } from '../core/i18n';
import { isNative, saveNative } from './platform';

export interface AppCtx { repo: Repo; sync: SyncEngine; toast: (m: string, err?: boolean) => void; admin: boolean; setAdmin: (v: boolean) => void; rebuildSync: () => void }
export const Ctx = createContext<AppCtx>(null as any);
export const useApp = () => useContext(Ctx);

export function useRepoVersion(repo: Repo) { return useSyncExternalStore(f => repo.subscribe(f), () => repo.version); }
export function useRepo() { const a = useApp(); useRepoVersion(a.repo); return a.repo; }
export function useLang(): Lang { const r = useRepo(); return (r.settings.language === 'sw' ? 'sw' : 'en'); }
export function useT() { const l = useLang(); return (k: string) => tr(k, l); }

export function useRoute(): [string, (p: string) => void] {
  const [p, setP] = useState(() => location.hash.slice(1) || '/');
  useEffect(() => { const f = () => setP(location.hash.slice(1) || '/'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return [p, useCallback((x: string) => { location.hash = x; }, [])];
}
export const go = (p: string) => { location.hash = p; };

/** Title in the chosen language, with a clear marker (never silently swapping languages). */
export function Title({ r, lang }: { r: RecordBase; lang: Lang }) {
  const t = recordTitle(r, lang);
  if (!t.missing) return <>{t.text}</>;
  return <span title={tr('notAvailable', lang)}>{t.fallback || tr('untitled', lang)} <span className="pill">{lang === 'sw' ? 'EN' : 'SW'}</span></span>;
}

export function downloadBlob(data: Uint8Array | string | Blob, name: string, mime: string) {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mime });
  if (isNative()) { saveNative(blob, name).then(uri => alert('Saved: ' + uri)).catch(e => alert('Could not save file: ' + e.message)); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

export async function pickFile(accept: string): Promise<File | null> {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
    i.onchange = () => res(i.files?.[0] ?? null); i.oncancel = () => res(null); i.click();
  });
}
export async function fileBytes(f: File) { return new Uint8Array(await f.arrayBuffer()); }

export async function hashPass(pass: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 150_000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
