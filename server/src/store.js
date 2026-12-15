import { MongoClient } from "mongodb";

function toUint8Array(state) {
  if (!state) return null;
  if (state instanceof Uint8Array) return state;
  if (Buffer.isBuffer(state)) return new Uint8Array(state);
  if (state.buffer) return new Uint8Array(state.buffer);
  return null;
}

function stripState(doc) {
  if (!doc) return null;
  const { state: _state, _id, ...meta } = doc;
  return meta;
}

function matchesQuery(doc, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    (doc.title && doc.title.toLowerCase().includes(q)) ||
    (doc.docName && doc.docName.toLowerCase().includes(q)) ||
    (doc.preview && doc.preview.toLowerCase().includes(q))
  );
}

/**
 * Creates a document + snapshot persistence store backed by MongoDB when
 * mongoUri is provided, or an in-memory fallback for local dev/testing.
 */
export function createStore({ mongoUri = "", dbName = "syncscript" } = {}) {
  let client = null;
  let docsCol = null;
  let snapsCol = null;
  let mode = "memory";

  const memDocs = new Map();
  const memSnaps = new Map();

  return {
    async init() {
      if (!mongoUri) {
        mode = "memory";
        return { mode };
      }

      try {
        client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });
        await client.connect();
        const db = client.db(dbName);
        docsCol = db.collection("documents");
        snapsCol = db.collection("snapshots");

        await docsCol.createIndex({ docName: 1 }, { unique: true });
        await docsCol.createIndex({ updatedAt: -1 });
        await snapsCol.createIndex({ docName: 1, createdAt: -1 });
        await snapsCol.createIndex({ snapshotId: 1 }, { unique: true });

        mode = "mongodb";
        return { mode };
      } catch (err) {
        console.warn(
          `MongoDB connection failed (${err.message}); falling back to in-memory store.`
        );
        if (client) {
          await client.close().catch(() => {});
          client = null;
        }
        docsCol = null;
        snapsCol = null;
        mode = "memory";
        return { mode, fallbackReason: err.message };
      }
    },

    async close() {
      if (client) {
        await client.close();
        client = null;
      }
    },

    getHealth() {
      return { ok: true, persistence: mode };
    },

    async listDocuments(query = "") {
      if (mode === "mongodb") {
        const filter = query
          ? {
              $or: [
                { title: { $regex: query, $options: "i" } },
                { docName: { $regex: query, $options: "i" } },
                { preview: { $regex: query, $options: "i" } },
              ],
            }
          : {};
        const rows = await docsCol
          .find(filter, { projection: { state: 0, _id: 0 } })
          .sort({ updatedAt: -1 })
          .limit(100)
          .toArray();
        return rows;
      }

      return Array.from(memDocs.values())
        .filter((d) => matchesQuery(d, query))
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
        .map(stripState);
    },

    async getDocument(docName) {
      if (mode === "mongodb") {
        const doc = await docsCol.findOne({ docName });
        if (!doc) return null;
        return {
          ...stripState(doc),
          state: toUint8Array(doc.state),
        };
      }

      const doc = memDocs.get(docName);
      if (!doc) return null;
      return { ...doc, state: toUint8Array(doc.state) };
    },

    async getDocumentMeta(docName) {
      if (mode === "mongodb") {
        const doc = await docsCol.findOne(
          { docName },
          { projection: { state: 0, _id: 0 } }
        );
        return doc || null;
      }

      return stripState(memDocs.get(docName) || null);
    },

    async upsertDocument(docName, fields) {
      const now = new Date().toISOString();
      if (mode === "mongodb") {
        const update = {
          $set: {
            docName,
            ...fields,
            updatedAt: fields.updatedAt || now,
          },
          $setOnInsert: {
            createdAt: now,
          },
        };
        if (fields.state) {
          update.$set.state = Buffer.from(fields.state);
        }
        await docsCol.updateOne({ docName }, update, { upsert: true });
        return this.getDocumentMeta(docName);
      }

      const existing = memDocs.get(docName);
      const next = {
        docName,
        title: existing?.title || "Untitled Document",
        preview: existing?.preview || "",
        wordCount: existing?.wordCount || 0,
        charCount: existing?.charCount || 0,
        createdAt: existing?.createdAt || now,
        ...fields,
        updatedAt: fields.updatedAt || now,
      };
      if (fields.state) {
        next.state = Buffer.from(fields.state);
      } else if (existing?.state) {
        next.state = existing.state;
      }
      memDocs.set(docName, next);
      return stripState(next);
    },

    async deleteDocument(docName) {
      if (mode === "mongodb") {
        const result = await docsCol.deleteOne({ docName });
        await snapsCol.deleteMany({ docName });
        return result.deletedCount > 0;
      }

      const existed = memDocs.delete(docName);
      for (const [id, snap] of memSnaps.entries()) {
        if (snap.docName === docName) memSnaps.delete(id);
      }
      return existed;
    },

    async createSnapshot(docName, snapshot) {
      const record = {
        docName,
        snapshotId: snapshot.snapshotId,
        label: snapshot.label,
        author: snapshot.author || "Anonymous",
        title: snapshot.title || "Untitled Document",
        preview: snapshot.preview || "",
        wordCount: snapshot.wordCount || 0,
        charCount: snapshot.charCount || 0,
        createdAt: snapshot.createdAt || new Date().toISOString(),
        state: Buffer.from(snapshot.state),
      };

      if (mode === "mongodb") {
        await snapsCol.insertOne(record);
        return stripState(record);
      }

      memSnaps.set(record.snapshotId, record);
      return stripState(record);
    },

    async listSnapshots(docName) {
      if (mode === "mongodb") {
        return snapsCol
          .find({ docName }, { projection: { state: 0, _id: 0 } })
          .sort({ createdAt: -1 })
          .limit(50)
          .toArray();
      }

      return Array.from(memSnaps.values())
        .filter((s) => s.docName === docName)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(stripState);
    },

    async getSnapshot(docName, snapshotId) {
      if (mode === "mongodb") {
        const snap = await snapsCol.findOne({ docName, snapshotId });
        if (!snap) return null;
        return { ...stripState(snap), state: toUint8Array(snap.state) };
      }

      const snap = memSnaps.get(snapshotId);
      if (!snap || snap.docName !== docName) return null;
      return { ...snap, state: toUint8Array(snap.state) };
    },

    async deleteSnapshot(docName, snapshotId) {
      if (mode === "mongodb") {
        const res = await snapsCol.deleteOne({ docName, snapshotId });
        return res.deletedCount > 0;
      }

      const snap = memSnaps.get(snapshotId);
      if (!snap || snap.docName !== docName) return false;
      return memSnaps.delete(snapshotId);
    },
  };
}
