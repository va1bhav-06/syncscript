import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Y } from "../src/yjsModule.js";
import { createStore } from "../src/store.js";
import {
  extractDocSummary,
  replaceDocContent,
  decodeSnapshotContent,
} from "../src/yjsPersistence.js";

describe("Yjs CRDT convergence and persistence helpers", () => {
  it("converges concurrent offline edits deterministically without conflicts", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    docA.getText("shared-text").insert(0, "Hello World");
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Concurrent edits while disconnected
    docA.getText("shared-text").insert(5, " CRDT");
    docB.getText("shared-text").insert(11, "!");

    // Reconcile state vectors in both directions
    const updateA = Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB));
    const updateB = Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA));
    Y.applyUpdate(docB, updateA);
    Y.applyUpdate(docA, updateB);

    assert.equal(
      docA.getText("shared-text").toString(),
      docB.getText("shared-text").toString()
    );
    assert.equal(docA.getText("shared-text").toString(), "Hello CRDT World!");

    docA.destroy();
    docB.destroy();
  });

  it("extracts word count, char count, preview, and title accurately", () => {
    const doc = new Y.Doc();
    replaceDocContent(doc, {
      title: "Architecture RFC",
      content: "  First   paragraph\nwith four words.  ",
    });

    const summary = extractDocSummary(doc);
    assert.equal(summary.title, "Architecture RFC");
    assert.equal(summary.wordCount, 5);
    assert.equal(summary.charCount, 38);
    assert.equal(summary.preview, "First paragraph with four words.");
    doc.destroy();
  });

  it("decodes binary Yjs updates into plain text snapshots", () => {
    const doc = new Y.Doc();
    replaceDocContent(doc, { title: "v1", content: "Snapshot payload" });
    const bytes = Y.encodeStateAsUpdate(doc);
    doc.destroy();

    const decoded = decodeSnapshotContent(bytes);
    assert.equal(decoded.title, "v1");
    assert.equal(decoded.text, "Snapshot payload");
  });
});

describe("Document and snapshot store (in-memory mode)", () => {
  it("supports document CRUD, search, and cascading snapshot deletion", async () => {
    const store = createStore();
    await store.init();

    const doc = new Y.Doc();
    replaceDocContent(doc, { title: "Design Spec", content: "CRDT design notes" });
    const state = Y.encodeStateAsUpdate(doc);
    doc.destroy();

    await store.upsertDocument("spec-1", {
      title: "Design Spec",
      preview: "CRDT design notes",
      wordCount: 3,
      charCount: 17,
      state,
    });

    const matches = await store.listDocuments("design");
    assert.equal(matches.length, 1);
    assert.equal(matches[0].docName, "spec-1");
    assert.equal(matches[0].state, undefined);

    await store.createSnapshot("spec-1", {
      snapshotId: "snap-1",
      label: "Initial Draft",
      author: "Tester",
      title: "Design Spec",
      preview: "CRDT design notes",
      wordCount: 3,
      charCount: 17,
      state,
    });

    const snaps = await store.listSnapshots("spec-1");
    assert.equal(snaps.length, 1);
    assert.equal(snaps[0].label, "Initial Draft");

    const deleted = await store.deleteDocument("spec-1");
    assert.equal(deleted, true);
    assert.equal((await store.listSnapshots("spec-1")).length, 0);

    await store.close();
  });
});
