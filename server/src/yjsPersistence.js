import { Y, setPersistence } from "./yjsModule.js";

/**
 * Extracts plain-text content, title, word count, char count, and preview from a Y.Doc.
 */
export function extractDocSummary(ydoc) {
  const text = ydoc.getText("shared-text").toString();
  const title = ydoc.getMap("meta").get("title");
  const trimmed = text.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = text.length;
  const preview = trimmed.replace(/\s+/g, " ").slice(0, 180);

  return {
    text,
    title: typeof title === "string" && title.trim() ? title.trim() : null,
    wordCount,
    charCount,
    preview,
  };
}

/**
 * Atomically replaces the shared text (and optional title) inside a Y.Doc transaction
 * so all connected collaborators converge to the restored content cleanly.
 */
export function replaceDocContent(ydoc, { content = "", title } = {}, origin = "restore") {
  ydoc.transact(() => {
    const ytext = ydoc.getText("shared-text");
    if (ytext.length > 0) {
      ytext.delete(0, ytext.length);
    }
    if (content) {
      ytext.insert(0, content);
    }
    if (typeof title === "string" && title.trim()) {
      ydoc.getMap("meta").set("title", title.trim());
    }
  }, origin);
}

/**
 * Decodes a persisted Yjs binary update into plain text and title using a temporary Y.Doc.
 */
export function decodeSnapshotContent(stateBytes) {
  const tempDoc = new Y.Doc();
  try {
    if (stateBytes && stateBytes.length > 0) {
      Y.applyUpdate(tempDoc, stateBytes);
    }
    return extractDocSummary(tempDoc);
  } finally {
    tempDoc.destroy();
  }
}

/**
 * Binds y-websocket persistence callbacks to the configured document store with
 * debounced saves on edits and guaranteed flush when the last client leaves.
 */
export function bindYjsPersistence(store, { debounceMs = 1000 } = {}) {
  const saveTimeouts = new Map();
  const loadedPromises = new Map();

  async function persistDoc(docName, ydoc) {
    const state = Y.encodeStateAsUpdate(ydoc);
    const summary = extractDocSummary(ydoc);
    const existing = await store.getDocumentMeta(docName);

    const fields = {
      state,
      preview: summary.preview,
      wordCount: summary.wordCount,
      charCount: summary.charCount,
      title: summary.title || existing?.title || "Untitled Document",
    };

    await store.upsertDocument(docName, fields);
  }

  setPersistence({
    bindState: async (docName, ydoc) => {
      const loadPromise = (async () => {
        const saved = await store.getDocument(docName);
        if (saved?.state && saved.state.length > 0) {
          Y.applyUpdate(ydoc, saved.state, "persistence");
        }
        if (saved?.title && !ydoc.getMap("meta").get("title")) {
          ydoc.transact(() => {
            ydoc.getMap("meta").set("title", saved.title);
          }, "persistence");
        }
      })();

      loadedPromises.set(docName, loadPromise);

      try {
        await loadPromise;
      } catch (err) {
        console.error(`Failed to load '${docName}':`, err);
      }

      ydoc.on("update", (_update, origin) => {
        if (origin === "persistence") return;
        const existingTimer = saveTimeouts.get(docName);
        if (existingTimer) clearTimeout(existingTimer);

        const timer = setTimeout(() => {
          saveTimeouts.delete(docName);
          persistDoc(docName, ydoc).catch((err) =>
            console.error(`Failed to save '${docName}':`, err)
          );
        }, debounceMs);
        saveTimeouts.set(docName, timer);
      });
    },

    writeState: async (docName, ydoc) => {
      const pendingLoad = loadedPromises.get(docName);
      if (pendingLoad) {
        await pendingLoad.catch(() => {});
        loadedPromises.delete(docName);
      }

      const existingTimer = saveTimeouts.get(docName);
      if (existingTimer) {
        clearTimeout(existingTimer);
        saveTimeouts.delete(docName);
      }

      await persistDoc(docName, ydoc).catch((err) =>
        console.error(`Failed to flush '${docName}':`, err)
      );
    },
  });

  return { persistDoc };
}
