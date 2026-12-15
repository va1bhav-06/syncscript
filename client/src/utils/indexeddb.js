import * as Y from "yjs";

const DB_NAME = "syncscript-offline-cache";
const STORE_NAME = "documents";
const DB_VERSION = 1;

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readRecord(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function writeRecord(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const req = tx.objectStore(STORE_NAME).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Persists a Y.Doc's binary CRDT state in browser IndexedDB for offline-first
 * instant startup and automatic conflict-free merging upon reconnect.
 */
export function bindIndexedDBPersistence(docName, ydoc, onLoaded) {
  let db = null;
  let saveTimer = null;
  let destroyed = false;

  const persistNow = () => {
    if (!db || destroyed) return;
    const state = Y.encodeStateAsUpdate(ydoc);
    writeRecord(db, docName, state).catch(() => {});
  };

  const handleUpdate = (_update, origin) => {
    if (origin === "indexeddb" || destroyed) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistNow, 400);
  };

  ydoc.on("update", handleUpdate);

  const ready = openDatabase()
    .then(async (database) => {
      if (destroyed) {
        database.close();
        return false;
      }
      db = database;
      const cached = await readRecord(db, docName);
      if (cached && !destroyed) {
        const bytes = cached instanceof Uint8Array ? cached : new Uint8Array(cached);
        if (bytes.length > 0) {
          Y.applyUpdate(ydoc, bytes, "indexeddb");
          if (onLoaded) onLoaded();
          return true;
        }
      }
      return false;
    })
    .catch(() => false);

  return {
    ready,
    destroy: () => {
      destroyed = true;
      clearTimeout(saveTimer);
      ydoc.off("update", handleUpdate);
      if (db) {
        persistNow();
        db.close();
        db = null;
      }
    },
  };
}
