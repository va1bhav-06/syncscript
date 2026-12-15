import "dotenv/config";
import { WebSocketServer } from "ws";
import { createStore } from "./src/store.js";
import { setupWSConnection } from "./src/yjsModule.js";
import { bindYjsPersistence } from "./src/yjsPersistence.js";

// Standalone Yjs WebSocket server (optional: server/index.js already serves /yjs on port 5000).
const YJS_PORT = Number(process.env.YJS_PORT) || 1234;

const store = createStore({ mongoUri: process.env.MONGODB_URI });
const { mode } = await store.init();
console.log(`Standalone Yjs persistence initialized in '${mode}' mode`);

bindYjsPersistence(store);

const wss = new WebSocketServer({ port: YJS_PORT });
wss.on("connection", (ws, req) => {
  setupWSConnection(ws, req);
});

console.log(`Standalone Yjs WebSocket server running on ws://localhost:${YJS_PORT}`);
