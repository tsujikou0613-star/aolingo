// IndexedDB の薄いラッパー。使えない環境ではメモリ保存に切り替える（その場合は閉じると消える）。
const DB_NAME = 'aolingo';
const DB_VERSION = 1;

/** ストア定義。構造を変えるときは DB_VERSION を上げ、onupgradeneeded に移行処理を足す。 */
const STORES = {
  meta: { keyPath: 'key' },          // profile / settings / schemaVersion
  progress: { keyPath: 'qid' },      // 問題ごとの習熟度・正誤履歴
  daily: { keyPath: 'date' },        // 日ごとの学習量
  sessions: { keyPath: 'id', autoIncrement: true }, // レッスン履歴
};
export const STORE_NAMES = Object.keys(STORES);

const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
});

class IdbStore {
  constructor(db) { this.db = db; this.persistent = true; }
  get(store, key) { return wrap(this.db.transaction(store).objectStore(store).get(key)); }
  getAll(store) { return wrap(this.db.transaction(store).objectStore(store).getAll()); }
  async put(store, value) {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await done(tx);
  }
  /** 全ストアを1つのトランザクションで入れ替える（インポート・リセット用。途中失敗なら元のまま） */
  async replaceAll(data) {
    const tx = this.db.transaction(STORE_NAMES, 'readwrite');
    for (const name of STORE_NAMES) {
      const os = tx.objectStore(name);
      os.clear();
      for (const v of data[name] || []) os.put(v);
    }
    await done(tx);
  }
}

class MemoryStore {
  constructor() { this.persistent = false; this.data = Object.fromEntries(STORE_NAMES.map((n) => [n, new Map()])); this.seq = 0; }
  key(store, v) {
    const kp = STORES[store].keyPath;
    if (v[kp] == null) v[kp] = ++this.seq;
    return v[kp];
  }
  async get(store, key) { return this.data[store].get(key); }
  async getAll(store) { return [...this.data[store].values()]; }
  async put(store, value) { this.data[store].set(this.key(store, value), value); }
  async replaceAll(data) {
    for (const name of STORE_NAMES) {
      this.data[name] = new Map();
      for (const v of data[name] || []) this.data[name].set(this.key(name, v), v);
    }
  }
}

export async function openDb() {
  try {
    if (!('indexedDB' in globalThis)) throw new Error('IndexedDB unavailable');
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, opts] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, opts);
      }
    };
    const db = await wrap(req);
    db.onversionchange = () => db.close();
    return new IdbStore(db);
  } catch (err) {
    console.warn('IndexedDBが使えないため、一時保存モードで動作します', err);
    return new MemoryStore();
  }
}
