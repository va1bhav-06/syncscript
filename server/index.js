import "dotenv/config";
import { createServer } from "http";
import { Server } from "socket.io";
import { WebSocketServer } from "ws";
import { createStore } from "./src/store.js";
import { createApp } from "./src/app.js";
import { docs, setupWSConnection } from "./src/yjsModule.js";
import { bindYjsPersistence } from "./src/yjsPersistence.js";
import { registerSocketHandlers } from "./src/socket.js";

const PORT = Number(process.env.PORT) || 5000;

const store = createStore({ mongoUri: process.env.MONGODB_URI });
const { mode } = await store.init();
console.log(`Persistence initialized in '${mode}' mode`);

bindYjsPersistence(store);

let presenceController = null;
const app = createApp({
  store,
  yjsDocs: docs,
  getPresenceStats: () => ({
    activeRooms: presenceController ? presenceController.getRoomCount() : 0,
  }),
});

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: { origin: "*" },
  destroyUpgrade: false,
});

presenceController = registerSocketHandlers(io);

const yjsWss = new WebSocketServer({ noServer: true });

httpServer.on("upgrade", (req, socket, head) => {
  const url = req.url || "";
  if (url.startsWith("/socket.io/")) {
    return;
  }

  if (url.startsWith("/yjs/")) {
    const rawDocName = url.slice("/yjs/".length).split("?")[0];
    const docName = decodeURIComponent(rawDocName || "default-room");
    yjsWss.handleUpgrade(req, socket, head, (ws) => {
      setupWSConnection(ws, req, { docName });
    });
    return;
  }

  socket.destroy();
});

httpServer.listen(PORT, () => {
  console.log(`SyncScript server running on http://localhost:${PORT}`);
  console.log(`  - REST API:       http://localhost:${PORT}/api/health`);
  console.log(`  - Socket.IO:      http://localhost:${PORT}/socket.io`);
  console.log(`  - Yjs WebSocket:  ws://localhost:${PORT}/yjs/<docId>`);
});

async function shutdown() {
  console.log("Shutting down SyncScript server...");
  await store.close();
  httpServer.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
