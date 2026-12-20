// Local persistence layer. The app talks only to the `Store` interface:
//  - IdbStore    : IndexedDB (browser, Electron, Android WebView) – survives restarts, works offline
//  - MemoryStore : used by automated tests

export const COLLECTIONS = [
  'records', 'history', 'settings', 'syncmeta', 'conflicts', 'synclog', 'blobs', 'progress', 'bookmarks'
] as const;
export type Collection = typeof COLLECTIONS[number];

export interface Store {
  getAll<T = any>(c: Collection): Promise<T[]>;
  get<T = any>(c: Collection, key: string): Promise<T | undefined>;
  put(c: Collection, key: string, value: any): Promise<void>;
  putMany(c: Collection, items: [string, any][]): Promise<void>;
  delete(c: Collection, key: string): Promise<void>;
  clear(c: Collection): Promise<void>;
  keys(c: Collection): Promise<string[]>;
}

export class MemoryStore implements Store {
  private d = new Map<Collection, Map<string, any>>();
  private col(c: Collection) { if (!this.d.has(c)) this.d.set(c, new Map()); return this.d.get(c)!; }
  async getAll<T>(c: Collection) { return [...this.col(c).values()].map(v => structuredClone(v)) as T[]; }
  async get<T>(c: Collection, k: string) { const v = this.col(c).get(k); return v === undefined ? undefined : structuredClone(v) as T; }
  async put(c: Collection, k: string, v: any) { this.col(c).set(k, structuredClone(v)); }
  async putMany(c: Collection, items: [string, any][]) { for (const [k, v] of items) this.col(c).set(k, structuredClone(v)); }
  async delete(c: Collection, k: string) { this.col(c).delete(k); }
  async clear(c: Collection) { this.col(c).clear(); }
  async keys(c: Collection) { return [...this.col(c).keys()]; }
}

export class IdbStore implements Store {
  private dbp: Promise<IDBDatabase>;
  constructor(private name = 'healthpedia', factory: IDBFactory = indexedDB) {
    this.dbp = new Promise((resolve, reject) => {
      const req = factory.open(name, 1);
      req.onupgradeneeded = () => { for (const c of COLLECTIONS) if (!req.result.objectStoreNames.contains(c)) req.result.createObjectStore(c); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB could not be opened'));
      req.onblocked = () => reject(new Error('IndexedDB blocked by another tab'));
    });
  }
  private async tx<T>(c: Collection, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
    const db = await this.dbp;
    return new Promise<T>((resolve, reject) => {
      const t = db.transaction(c, mode);
      const r = fn(t.objectStore(c));
      t.oncomplete = () => resolve((r ? (r as IDBRequest).result : undefined) as T);
      t.onerror = () => reject(t.error ?? new Error('IndexedDB transaction failed'));
      t.onabort = () => reject(t.error ?? new Error('IndexedDB transaction aborted (storage full?)'));
    });
  }
  getAll<T>(c: Collection) { return this.tx<T[]>(c, 'readonly', s => s.getAll()); }
  get<T>(c: Collection, k: string) { return this.tx<T | undefined>(c, 'readonly', s => s.get(k)); }
  put(c: Collection, k: string, v: any) { return this.tx<void>(c, 'readwrite', s => { s.put(v, k); }); }
  putMany(c: Collection, items: [string, any][]) { return this.tx<void>(c, 'readwrite', s => { for (const [k, v] of items) s.put(v, k); }); }
  delete(c: Collection, k: string) { return this.tx<void>(c, 'readwrite', s => { s.delete(k); }); }
  clear(c: Collection) { return this.tx<void>(c, 'readwrite', s => { s.clear(); }); }
  async keys(c: Collection) { return (await this.tx<IDBValidKey[]>(c, 'readonly', s => s.getAllKeys())).map(String); }
}
