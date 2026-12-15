import express from "express";
import crypto from "crypto";
import { Y, docs as defaultYjsDocs } from "../yjsModule.js";
import {
  decodeSnapshotContent,
  extractDocSummary,
  replaceDocContent,
} from "../yjsPersistence.js";

function sanitizeDocId(raw) {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

/**
 * Creates REST API routes for document CRUD and Yjs version-history snapshots.
 */
export function createDocumentsRouter({ store, yjsDocs = defaultYjsDocs }) {
  const router = express.Router();

  router.get("/", async (req, res, next) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const documents = await store.listDocuments(q);
      res.json({ documents });
    } catch (err) {
      next(err);
    }
  });

  router.post("/", async (req, res, next) => {
    try {
      const requestedId = sanitizeDocId(req.body?.docName);
      const docName = requestedId || `doc-${crypto.randomUUID().slice(0, 8)}`;
      const title =
        typeof req.body?.title === "string" && req.body.title.trim()
          ? req.body.title.trim().slice(0, 120)
          : "Untitled Document";
      const initialContent =
        typeof req.body?.initialContent === "string" ? req.body.initialContent : "";

      const existing = await store.getDocumentMeta(docName);
      if (existing) {
        return res.status(200).json({ document: existing, existed: true });
      }

      const tempDoc = new Y.Doc();
      try {
        replaceDocContent(tempDoc, { content: initialContent, title }, "init");
        const state = Y.encodeStateAsUpdate(tempDoc);
        const summary = extractDocSummary(tempDoc);
        const document = await store.upsertDocument(docName, {
          title,
          state,
          preview: summary.preview,
          wordCount: summary.wordCount,
          charCount: summary.charCount,
        });
        res.status(201).json({ document, existed: false });
      } finally {
        tempDoc.destroy();
      }
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const docName = req.params.id;
      const document = await store.getDocumentMeta(docName);
      if (!document) {
        return res.status(404).json({ error: "Document not found" });
      }
      res.json({ document });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/:id", async (req, res, next) => {
    try {
      const docName = req.params.id;
      const title =
        typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 120) : "";

      if (!title) {
        return res.status(400).json({ error: "Title is required" });
      }

      const liveDoc = yjsDocs.get(docName);
      if (liveDoc) {
        liveDoc.transact(() => {
          liveDoc.getMap("meta").set("title", title);
        }, "api");
      }

      const updated = await store.upsertDocument(docName, { title });
      res.json({ document: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/:id", async (req, res, next) => {
    try {
      const docName = req.params.id;
      const deleted = await store.deleteDocument(docName);
      if (!deleted) {
        return res.status(404).json({ error: "Document not found" });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/snapshots", async (req, res, next) => {
    try {
      const snapshots = await store.listSnapshots(req.params.id);
      res.json({ snapshots });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/snapshots", async (req, res, next) => {
    try {
      const docName = req.params.id;
      const label =
        typeof req.body?.label === "string" && req.body.label.trim()
          ? req.body.label.trim().slice(0, 100)
          : `Snapshot ${new Date().toLocaleTimeString()}`;
      const author =
        typeof req.body?.author === "string" && req.body.author.trim()
          ? req.body.author.trim().slice(0, 60)
          : "Anonymous";

      let stateBytes = null;
      let summary = null;
      let metaTitle = null;

      const liveDoc = yjsDocs.get(docName);
      if (liveDoc) {
        stateBytes = Y.encodeStateAsUpdate(liveDoc);
        summary = extractDocSummary(liveDoc);
      } else {
        const saved = await store.getDocument(docName);
        if (!saved) {
          return res.status(404).json({ error: "Document not found" });
        }
        stateBytes = saved.state || new Uint8Array();
        summary = decodeSnapshotContent(stateBytes);
        metaTitle = saved.title;
      }

      const existingMeta = await store.getDocumentMeta(docName);
      const snapshot = await store.createSnapshot(docName, {
        snapshotId: crypto.randomUUID(),
        label,
        author,
        title: summary.title || metaTitle || existingMeta?.title || "Untitled Document",
        preview: summary.preview,
        wordCount: summary.wordCount,
        charCount: summary.charCount,
        state: stateBytes,
      });

      res.status(201).json({ snapshot });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/snapshots/:snapshotId", async (req, res, next) => {
    try {
      const snap = await store.getSnapshot(req.params.id, req.params.snapshotId);
      if (!snap) {
        return res.status(404).json({ error: "Snapshot not found" });
      }
      const decoded = decodeSnapshotContent(snap.state);
      const { state: _state, ...meta } = snap;
      res.json({
        snapshot: meta,
        content: decoded.text,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/snapshots/:snapshotId/restore", async (req, res, next) => {
    try {
      const { id: docName, snapshotId } = req.params;
      const snap = await store.getSnapshot(docName, snapshotId);
      if (!snap) {
        return res.status(404).json({ error: "Snapshot not found" });
      }

      const decoded = decodeSnapshotContent(snap.state);
      const restoredTitle = decoded.title || snap.title || "Untitled Document";
      const liveDoc = yjsDocs.get(docName);

      if (liveDoc) {
        replaceDocContent(
          liveDoc,
          { content: decoded.text, title: restoredTitle },
          "restore"
        );
        const updatedState = Y.encodeStateAsUpdate(liveDoc);
        const summary = extractDocSummary(liveDoc);
        await store.upsertDocument(docName, {
          state: updatedState,
          title: restoredTitle,
          preview: summary.preview,
          wordCount: summary.wordCount,
          charCount: summary.charCount,
        });
      } else {
        const tempDoc = new Y.Doc();
        try {
          const existing = await store.getDocument(docName);
          if (existing?.state && existing.state.length > 0) {
            Y.applyUpdate(tempDoc, existing.state);
          }
          replaceDocContent(
            tempDoc,
            { content: decoded.text, title: restoredTitle },
            "restore"
          );
          const updatedState = Y.encodeStateAsUpdate(tempDoc);
          const summary = extractDocSummary(tempDoc);
          await store.upsertDocument(docName, {
            state: updatedState,
            title: restoredTitle,
            preview: summary.preview,
            wordCount: summary.wordCount,
            charCount: summary.charCount,
          });
        } finally {
          tempDoc.destroy();
        }
      }

      res.json({
        ok: true,
        content: decoded.text,
        title: restoredTitle,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/:id/snapshots/:snapshotId", async (req, res, next) => {
    try {
      const deleted = await store.deleteSnapshot(req.params.id, req.params.snapshotId);
      if (!deleted) {
        return res.status(404).json({ error: "Snapshot not found" });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
