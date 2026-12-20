// Platform shim: browsers/Electron download via <a download>; the Android WebView (Capacitor) cannot,
// so files are written to the app's Documents folder and handed to the system share sheet.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isNative = () => Capacitor.isNativePlatform();

export async function saveNative(blob: Blob, name: string): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; const CH = 0x8000;
  for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH));
  const safe = name.replace(/[^\w.\- ]+/g, '_');
  const res = await Filesystem.writeFile({ path: `Healthpedia/${safe}`, data: btoa(bin), directory: Directory.Documents, recursive: true });
  try { await Share.share({ title: safe, url: res.uri, dialogTitle: 'Save or share' }); } catch { /* user dismissed the share sheet; file is already saved */ }
  return res.uri;
}
