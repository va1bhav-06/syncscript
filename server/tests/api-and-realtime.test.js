import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "events";
import { Duplex } from "stream";
import { IncomingMessage, ServerResponse } from "http";
import { createStore } from "../src/store.js";
import { createApp } from "../src/app.js";
import { Y, docs } from "../src/yjsModule.js";
import { bindYjsPersistence } from "../src/yjsPersistence.js";
import { registerSocketHandlers } from "../src/socket.js";

/**
 * Invokes an Express app in-process using Node's IncomingMessage & ServerResponse
 * without opening TCP sockets so tests work reliably in restricted environments.
 */
function invokeApp(app, { method = "GET", url = "/", body = null } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : "";
    const socket = new Duplex({
      read() {},
      write(_chunk, _enc, cb) {
        cb();
      },
    });
    socket.remoteAddress = "127.0.0.1";

    const req = new IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = payload
      ? {
          "content-type": "application/json",
          "content-length": String(Buffer.byteLength(payload)),
        }
      : {};

    const res = new ServerResponse(req);
    const chunks = [];
    res.write = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const raw = Buffer.concat(chunks).toString("utf8");
      let json = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {
        json = null;
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        text: raw,
        json,
      });
      return res;
    };

    app(req, res, (err) => {
      if (err) reject(err);
    });

    process.nextTick(() => {
      if (payload) req.push(payload);
      req.push(null);
    });
  });
}

describe("REST API, Version History Restore, and Socket Presence", () => {
  let store;
  let app;

  before(async () => {
    store = createStore();
    await store.init();
    bindYjsPersistence(store, { debounceMs: 50 });
    app = createApp({
      store,
      yjsDocs: docs,
      getPresenceStats: () => ({ activeRooms: 1 }),
    });
  });

  after(async () => {
    await store.close();
  });

  it("serves health, document CRUD, snapshot capture, and snapshot restore", async () => {
    const healthRes = await invokeApp(app, { url: "/api/health" });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json.ok, true);
    assert.equal(healthRes.json.persistence, "memory");

    // Create document
    const createRes = await invokeApp(app, {
      method: "POST",
      url: "/api/documents",
      body: {
        docName: "room-alpha",
        title: "Alpha Spec",
        initialContent: "Version 1 content",
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.document.docName, "room-alpha");
    assert.equal(createRes.json.document.wordCount, 3);

    // Save v1 snapshot
    const snapRes = await invokeApp(app, {
      method: "POST",
      url: "/api/documents/room-alpha/snapshots",
      body: { label: "v1 checkpoint", author: "Alice" },
    });
    assert.equal(snapRes.status, 201);
    const { snapshot } = snapRes.json;

    // Mutate stored document to simulate later edits
    const editedDoc = new Y.Doc();
    editedDoc.getText("shared-text").insert(0, "Version 2 overwritten text");
    await store.upsertDocument("room-alpha", {
      title: "Alpha v2",
      state: Y.encodeStateAsUpdate(editedDoc),
      wordCount: 4,
    });
    editedDoc.destroy();

    // Preview snapshot
    const previewRes = await invokeApp(app, {
      url: `/api/documents/room-alpha/snapshots/${snapshot.snapshotId}`,
    });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.json.content, "Version 1 content");

    // Restore v1 snapshot
    const restoreRes = await invokeApp(app, {
      method: "POST",
      url: `/api/documents/room-alpha/snapshots/${snapshot.snapshotId}/restore`,
    });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.json.ok, true);
    assert.equal(restoreRes.json.content, "Version 1 content");
    assert.equal(restoreRes.json.title, "Alpha Spec");

    // Rename & Delete
    const patchRes = await invokeApp(app, {
      method: "PATCH",
      url: "/api/documents/room-alpha",
      body: { title: "Alpha Final" },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.document.title, "Alpha Final");

    const delRes = await invokeApp(app, {
      method: "DELETE",
      url: "/api/documents/room-alpha",
    });
    assert.equal(delRes.status, 200);
  });

  it("tracks room presence, live profile updates, and disconnects via Socket.IO handlers", () => {
    const roomEvents = [];
    const fakeIo = new EventEmitter();
    fakeIo.to = (roomId) => ({
      emit: (event, payload) => roomEvents.push({ roomId, event, payload }),
    });

    const controller = registerSocketHandlers(fakeIo);

    const socket1 = new EventEmitter();
    socket1.id = "sock-1";
    socket1.data = {};
    socket1.join = () => {};
    socket1.leave = () => {};

    const selfEvents = [];
    const origEmit1 = socket1.emit.bind(socket1);
    socket1.emit = (event, payload) => {
      if (event === "update-awareness") selfEvents.push(payload);
      return origEmit1(event, payload);
    };

    fakeIo.emit("connection", socket1);
    origEmit1("join-room", "demo-room", { name: "Alice", color: "#6366f1" });

    assert.equal(controller.getRoomCount(), 1);
    assert.equal(controller.getRoomUsers("demo-room").length, 1);
    assert.equal(selfEvents[0].name, "Alice");

    origEmit1("update-user", {
      roomId: "demo-room",
      user: { name: "Alice Dev", color: "#10b981" },
    });
    assert.equal(controller.getRoomUsers("demo-room")[0].name, "Alice Dev");

    origEmit1("disconnect");
    assert.equal(controller.getRoomCount(), 0);
  });
});
