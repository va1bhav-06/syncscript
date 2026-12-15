import { createRequire } from "module";

const require = createRequire(import.meta.url);

// Load both yjs and y-websocket via CommonJS require so the server shares
// a single Yjs module instance across persistence and WebSocket handlers.
const Y = require("yjs");
const yWebsocketUtils = require("y-websocket/bin/utils.js");

const { setupWSConnection, setPersistence, docs, getYDoc } = yWebsocketUtils;

export { Y, setupWSConnection, setPersistence, docs, getYDoc };
