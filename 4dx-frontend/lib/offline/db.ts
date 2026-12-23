/** A small key-value store in IndexedDB. Everything here may fail (private windows, full disks), and the app must carry on. */
const NAME = "4dx";
type Store = "kv" | "outbox";

let opening: Promise<IDBDatabase> | null = null;
function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("kv");
      req.result.createObjectStore("outbox", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("blocked"));
  });
  opening.catch(() => (opening = null));
  return opening;
}

async function run<T>(store: Store, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const kv = {
  get: <T,>(key: string) => run<T | undefined>("kv", "readonly", (s) => s.get(key)).catch(() => undefined),
  set: (key: string, value: unknown) => run("kv", "readwrite", (s) => s.put(value, key)).then(() => true, () => false),
  del: (key: string) => run("kv", "readwrite", (s) => s.delete(key)).catch(() => undefined),
};

export const outbox = {
  all: <T,>() => run<T[]>("outbox", "readonly", (s) => s.getAll()).catch(() => [] as T[]),
  /** Unlike the rest, this has to be known to have worked: it's somebody's work. */
  put: (value: unknown) => run("outbox", "readwrite", (s) => s.put(value)),
  del: (id: string) => run("outbox", "readwrite", (s) => s.delete(id)).catch(() => undefined),
};
