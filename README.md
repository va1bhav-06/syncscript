# SyncScript

**SyncScript** is a real-time, offline-capable collaborative Markdown workspace powered by **Yjs CRDTs**, **WebSockets**, **Socket.IO**, **React**, and **MongoDB**. Multiple users can edit the same document simultaneously with conflict-free merging, live colored cursor carets, instant IndexedDB offline persistence, named version snapshots, and multi-format export.

---

## Architecture

```mermaid
flowchart LR
    ClientA["React Client A (Yjs + IndexedDB + Socket.IO)"]
    ClientB["React Client B (Yjs + IndexedDB + Socket.IO)"]
    Server["Unified Node/Express Server (:5000)"]
    YjsWS["/yjs/:docId (y-websocket CRDT sync & awareness)"]
    SocketIO["/socket.io (Room presence & profile updates)"]
    REST["/api/documents (CRUD & Version Snapshots)"]
    Mongo["MongoDB (documents & snapshots collections)"]

    ClientA <-->|"Binary CRDT updates + Awareness"| YjsWS
    ClientB <-->|"Binary CRDT updates + Awareness"| YjsWS
    ClientA <-->|"Room users & state"| SocketIO
    ClientB <-->|"Room users & state"| SocketIO
    ClientA -->|"REST API"| REST
    Server --- YjsWS
    Server --- SocketIO
    Server --- REST
    Server <-->|"Debounced & flush persistence"| Mongo
```

---

## Key Features

- **Conflict-Free Real-Time Editing (CRDTs)**: Uses `Y.Doc`, `Y.Text`, `Y.Map`, and `Y.UndoManager` over `y-websocket` with prefix/suffix diff transactions so concurrent edits converge deterministically across clients.
- **Pixel-Accurate Live Remote Cursors**: Computes collaborator caret positions via a typography-matched DOM mirror (`caretCoords.js`) and renders floating colored carets with user name flags over the editor.
- **Offline-First Local Persistence**: Custom `IndexedDB` persistence adapter (`indexeddb.js`) caches binary Yjs state locally for instant startup and automatically merges offline edits upon reconnect.
- **Version History & Live Restore**: Capture named snapshots (`POST /api/documents/:id/snapshots`), preview past revisions, and restore any checkpoint directly into live `Y.Doc` rooms in real time.
- **Unified Presence & Status State Machine**: Combines WebSocket CRDT sync state and Socket.IO room presence into an explicit connection indicator (`Live Sync`, `Partial Sync`, `Connecting`, `Offline Cache`), plus customizable user display names and cursor colors.
- **Document Dashboard & Templates**: Create blank documents or starter templates (Meeting Notes, Technical Design Doc), join rooms by ID/URL, search, rename, and delete documents.
- **Live Markdown Preview & Export**: Split/Edit/Preview workspace with Markdown formatting toolbar and export to **styled PDF** (`jsPDF`), **Markdown** (`.md`), and **Plain Text** (`.txt`).
- **MongoDB + In-Memory Fallback**: Persists binary Yjs state and snapshot history to MongoDB Atlas/local, with automatic fallback to an in-memory store when `MONGODB_URI` is not configured.

---

## Project Structure

```text
syncscript/
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   ├── MarkdownPreview/
│   │   │   ├── Navbar/
│   │   │   └── VersionHistoryDrawer/
│   │   ├── pages/
│   │   │   ├── DocumentPage/
│   │   │   └── HomePage/
│   │   ├── utils/
│   │   │   ├── caretCoords.js
│   │   │   ├── exportDoc.js
│   │   │   ├── indexeddb.js
│   │   │   ├── markdown.js
│   │   │   └── user.js
│   │   ├── App.jsx
│   │   └── config.js
│   └── .env.example
└── server/
    ├── src/
    │   ├── routes/documents.js
    │   ├── app.js
    │   ├── socket.js
    │   ├── store.js
    │   ├── yjsModule.js
    │   └── yjsPersistence.js
    ├── tests/
    │   ├── api-and-realtime.test.js
    │   └── crdt-and-persistence.test.js
    ├── index.js
    ├── yjs-server.js
    └── .env.example
```

---

## Getting Started

### 1. Start the Backend Server

```bash
cd server
npm install
cp .env.example .env   # Optional: set MONGODB_URI for persistent MongoDB storage
npm run dev
```

The unified server runs on `http://localhost:5000` (REST API at `/api/*`, Socket.IO at `/socket.io`, and Yjs WebSockets at `/yjs/<docId>`).

### 2. Start the Frontend Client

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in two browser tabs to test multi-user real-time editing, remote cursors, and version snapshots.

### 3. Run Automated Tests & Linting

```bash
# Backend unit & integration tests (CRDT convergence, store, REST API, WS upgrade)
cd server && npm test

# Frontend lint & production build
cd client && npm run lint && npm run build
```

---

## Resume Highlights (Talking Points)

- Engineered a **real-time collaborative Markdown editor** using **Yjs CRDTs**, **WebSockets**, **Socket.IO**, **React**, and **MongoDB**, supporting deterministic conflict-free multi-user editing and live document metadata synchronization.
- Built an **offline-first binary sync pipeline** combining browser **IndexedDB** caching with debounced server-side **MongoDB** persistence and flush-on-disconnect guarantees.
- Implemented **pixel-accurate live collaborator cursors** using Yjs Awareness and a DOM text-measurement mirror, alongside room presence avatars and customizable user profiles.
- Designed a **CRDT version history & restore system** enabling users to capture, preview, and atomically restore named document snapshots across active WebSocket rooms.
