import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { io } from "socket.io-client";
import Navbar from "../../components/Navbar";
import MarkdownPreview from "../../components/MarkdownPreview";
import VersionHistoryDrawer from "../../components/VersionHistoryDrawer";
import { API_URL, WS_URL, socketConfig } from "../../config";
import { getOrCreateLocalUser, saveLocalUser } from "../../utils/user";
import { bindIndexedDBPersistence } from "../../utils/indexeddb";
import { applyMarkdownFormat } from "../../utils/markdown";
import { exportAsMarkdown, exportAsPdf, exportAsText } from "../../utils/exportDoc";
import { getCaretCoordinates } from "../../utils/caretCoords";
import "./index.css";

function getResultantState(socketState, docState) {
  if (docState === "error" || socketState === "error") return "error";
  if (docState === "connected" && socketState === "connected") return "online";
  if (docState === "connecting" || socketState === "connecting") return "connecting";
  if (
    (docState === "connected" && socketState === "disconnected") ||
    (docState === "disconnected" && socketState === "connected")
  ) {
    return "partial";
  }
  return "offline";
}

function applyYTextDiff(ydoc, ytext, oldValue, newValue) {
  let commonPrefix = 0;
  while (
    commonPrefix < oldValue.length &&
    commonPrefix < newValue.length &&
    oldValue[commonPrefix] === newValue[commonPrefix]
  ) {
    commonPrefix++;
  }

  let commonSuffix = 0;
  while (
    commonSuffix < oldValue.length - commonPrefix &&
    commonSuffix < newValue.length - commonPrefix &&
    oldValue[oldValue.length - 1 - commonSuffix] ===
      newValue[newValue.length - 1 - commonSuffix]
  ) {
    commonSuffix++;
  }

  const deleteCount = oldValue.length - commonPrefix - commonSuffix;
  const insertText = newValue.slice(commonPrefix, newValue.length - commonSuffix);

  ydoc.transact(() => {
    if (deleteCount > 0) ytext.delete(commonPrefix, deleteCount);
    if (insertText.length > 0) ytext.insert(commonPrefix, insertText);
  }, "local-editor");
}

function DocumentPage({ theme, onToggleTheme }) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const roomId = id || searchParams.get("doc") || "default-room";

  const [currentUser, setCurrentUser] = useState(() => getOrCreateLocalUser());
  const [roomSize, setRoomSize] = useState(1);
  const [socketStatus, setSocketStatus] = useState("connecting");
  const [docStatus, setDocStatus] = useState("connecting");
  const [docText, setDocText] = useState("");
  const [docTitle, setDocTitle] = useState("Untitled Document");
  const [isReady, setIsReady] = useState(false);
  const [offlineCached, setOfflineCached] = useState(false);
  const [usersData, setUsersData] = useState([]);
  const [remoteCursors, setRemoteCursors] = useState({});
  const [cursorOverlays, setCursorOverlays] = useState([]);
  const [viewMode, setViewMode] = useState("split");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [toast, setToast] = useState("");

  const socketRef = useRef(null);
  const ydocRef = useRef(null);
  const ytextRef = useRef(null);
  const ymetaRef = useRef(null);
  const undoManagerRef = useRef(null);
  const providerRef = useRef(null);
  const textareaRef = useRef(null);
  const cursorPosRef = useRef(null);
  const isLocalChangeRef = useRef(false);
  const titlePatchTimerRef = useRef(null);
  const remoteCursorsRef = useRef({});

  const presenceStatus = getResultantState(socketStatus, docStatus);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? "" : curr));
    }, 2600);
  }, []);

  const recomputeCursorOverlays = useCallback(() => {
    const textarea = textareaRef.current;
    const cursors = remoteCursorsRef.current;
    if (!textarea) {
      setCursorOverlays([]);
      return;
    }

    const overlays = [];
    for (const [clientId, cursor] of Object.entries(cursors)) {
      const coords = getCaretCoordinates(textarea, cursor.position ?? 0);
      if (
        coords &&
        coords.top >= -coords.height &&
        coords.top <= textarea.clientHeight
      ) {
        overlays.push({
          clientId,
          name: cursor.name || "Collaborator",
          color: cursor.color || "#6366f1",
          position: cursor.position ?? 0,
          ...coords,
        });
      }
    }
    setCursorOverlays(overlays);
  }, []);

  useEffect(() => {
    let active = true;
    const initialUser = getOrCreateLocalUser();

    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;

    const ytext = ydoc.getText("shared-text");
    const ymeta = ydoc.getMap("meta");
    ytextRef.current = ytext;
    ymetaRef.current = ymeta;

    const undoManager = new Y.UndoManager(ytext, {
      trackedOrigins: new Set(["local-editor", null]),
    });
    undoManagerRef.current = undoManager;

    const syncUndoState = () => {
      if (!active) return;
      setCanUndo(undoManager.canUndo());
      setCanRedo(undoManager.canRedo());
    };
    undoManager.on("stack-item-added", syncUndoState);
    undoManager.on("stack-item-popped", syncUndoState);

    const idb = bindIndexedDBPersistence(roomId, ydoc, () => {
      if (!active) return;
      setOfflineCached(true);
      setDocText(ytext.toString());
      const cachedTitle = ymeta.get("title");
      if (typeof cachedTitle === "string" && cachedTitle.trim()) {
        setDocTitle(cachedTitle);
      }
      setIsReady(true);
    });

    idb.ready.then((hasCache) => {
      if (active && hasCache) setOfflineCached(true);
    });

    const provider = new WebsocketProvider(WS_URL, roomId, ydoc);
    providerRef.current = provider;
    const awareness = provider.awareness;

    awareness.setLocalStateField("user", {
      name: initialUser.name,
      username: initialUser.name,
      color: initialUser.color,
      avtar_url: initialUser.avtar_url,
    });

    provider.on("status", (event) => {
      if (!active) return;
      setDocStatus(event.status);
    });

    provider.on("sync", (synced) => {
      if (!active) return;
      if (synced) {
        setDocText(ytext.toString());
        const remoteTitle = ymeta.get("title");
        if (typeof remoteTitle === "string" && remoteTitle.trim()) {
          setDocTitle(remoteTitle);
        }
        setIsReady(true);
      }
    });

    // Ensure editor becomes usable quickly even if WebSocket server is offline
    const offlineFallbackTimer = setTimeout(() => {
      if (active) setIsReady(true);
    }, 900);

    const handleYtextChange = () => {
      if (!active) return;
      setDocText(ytext.toString());
    };

    const handleMetaChange = () => {
      if (!active) return;
      const nextTitle = ymeta.get("title");
      if (typeof nextTitle === "string" && nextTitle.trim()) {
        setDocTitle(nextTitle);
      }
    };

    ytext.observe(handleYtextChange);
    ymeta.observe(handleMetaChange);

    const handleAwarenessChange = () => {
      if (!active) return;
      const states = awareness.getStates();
      const cursors = {};
      states.forEach((state, clientId) => {
        if (clientId !== awareness.clientID && state?.cursor !== undefined) {
          cursors[clientId] = {
            position: state.cursor,
            name: state.user?.username || state.user?.name || "Collaborator",
            color: state.user?.color || "#6366f1",
          };
        }
      });
      remoteCursorsRef.current = cursors;
      setRemoteCursors(cursors);
      requestAnimationFrame(() => recomputeCursorOverlays());
    };

    awareness.on("change", handleAwarenessChange);

    // Socket.IO Presence channel
    const socket = io(API_URL, socketConfig);
    socketRef.current = socket;

    const onConnect = () => {
      if (!active) return;
      setSocketStatus("connected");
      const user = getOrCreateLocalUser();
      socket.emit("join-room", roomId, user);
    };

    const onDisconnect = () => {
      if (active) setSocketStatus("disconnected");
    };

    const onReconnectAttempt = (attempt) => {
      if (active && attempt >= socketConfig.reconnectionAttempts) {
        setSocketStatus("disconnected");
      }
    };

    const onUpdateAwareness = (userRecord) => {
      awareness.setLocalStateField("user", userRecord);
    };

    const onRoomUsers = (usersList) => {
      if (!active || !Array.isArray(usersList)) return;
      setUsersData(usersList.filter((u) => u.socket_id !== socket.id));
      setRoomSize(usersList.length || 1);
    };

    const onRoomState = (size) => {
      if (active) setRoomSize(size || 1);
    };

    const onUserLeft = (size) => {
      if (active) setRoomSize(size || 1);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.io.on("reconnect_attempt", onReconnectAttempt);
    socket.on("update-awareness", onUpdateAwareness);
    socket.on("room-users", onRoomUsers);
    socket.on("room-state", onRoomState);
    socket.on("user-left", onUserLeft);

    return () => {
      active = false;
      clearTimeout(offlineFallbackTimer);
      ytext.unobserve(handleYtextChange);
      ymeta.unobserve(handleMetaChange);
      awareness.off("change", handleAwarenessChange);
      undoManager.destroy();
      provider.destroy();
      idb.destroy();
      ydoc.destroy();
      socket.disconnect();
    };
  }, [roomId, recomputeCursorOverlays]);

  useEffect(() => {
    if (
      isLocalChangeRef.current &&
      textareaRef.current &&
      cursorPosRef.current !== null
    ) {
      textareaRef.current.selectionStart = cursorPosRef.current;
      textareaRef.current.selectionEnd = cursorPosRef.current;
    }
    isLocalChangeRef.current = false;
    requestAnimationFrame(() => recomputeCursorOverlays());
  }, [docText, viewMode, recomputeCursorOverlays]);

  useEffect(() => {
    const onResize = () => recomputeCursorOverlays();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [recomputeCursorOverlays]);

  const updateCursorAwareness = () => {
    if (providerRef.current && textareaRef.current) {
      const pos = textareaRef.current.selectionStart;
      providerRef.current.awareness.setLocalStateField("cursor", pos);
    }
  };

  const handleTextChange = (e) => {
    if (!ytextRef.current || !ydocRef.current) return;
    cursorPosRef.current = e.target.selectionStart;
    isLocalChangeRef.current = true;

    const newValue = e.target.value;
    const oldValue = ytextRef.current.toString();
    applyYTextDiff(ydocRef.current, ytextRef.current, oldValue, newValue);
    updateCursorAwareness();
  };

  const handleFormatAction = (action) => {
    if (!textareaRef.current || !ytextRef.current || !ydocRef.current) return;
    const el = textareaRef.current;
    const oldValue = ytextRef.current.toString();
    const { nextText, nextStart, nextEnd } = applyMarkdownFormat(
      oldValue,
      el.selectionStart,
      el.selectionEnd,
      action
    );

    isLocalChangeRef.current = true;
    cursorPosRef.current = nextEnd;
    applyYTextDiff(ydocRef.current, ytextRef.current, oldValue, nextText);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextStart, nextEnd);
        updateCursorAwareness();
      }
    });
  };

  const handleUndo = () => {
    if (undoManagerRef.current?.canUndo()) {
      undoManagerRef.current.undo();
    }
  };

  const handleRedo = () => {
    if (undoManagerRef.current?.canRedo()) {
      undoManagerRef.current.redo();
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      handleRedo();
    }
  };

  const handleTitleChange = (nextTitle) => {
    setDocTitle(nextTitle);
    if (ydocRef.current && ymetaRef.current) {
      ydocRef.current.transact(() => {
        ymetaRef.current.set("title", nextTitle);
      }, "local-editor");
    }

    clearTimeout(titlePatchTimerRef.current);
    titlePatchTimerRef.current = setTimeout(() => {
      const clean = nextTitle.trim();
      if (!clean) return;
      fetch(`${API_URL}/api/documents/${encodeURIComponent(roomId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: clean }),
      }).catch(() => {});
    }, 500);
  };

  const handleUpdateUser = ({ name, color }) => {
    const saved = saveLocalUser({ name, color });
    setCurrentUser(saved);
    if (providerRef.current) {
      providerRef.current.awareness.setLocalStateField("user", saved);
    }
    if (socketRef.current?.connected) {
      socketRef.current.emit("update-user", { roomId, user: saved });
    }
    showToast("Updated collaborator profile");
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/documents/${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      showToast("Share link copied to clipboard");
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      showToast(`Share URL: ${shareUrl}`);
    }
  };

  const handleExport = (format) => {
    if (format === "pdf") exportAsPdf({ title: docTitle, text: docText });
    if (format === "md") exportAsMarkdown({ title: docTitle, text: docText });
    if (format === "txt") exportAsText({ title: docTitle, text: docText });
    showToast(`Exported as .${format}`);
  };

  const trimmed = docText.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = docText.length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <div className="workspace-page">
      <Navbar
        usersData={usersData}
        currentUser={currentUser}
        onUpdateUser={handleUpdateUser}
        docTitle={docTitle}
        onTitleChange={handleTitleChange}
        presenceStatus={presenceStatus}
        onShare={handleShare}
        shareCopied={shareCopied}
        onToggleHistory={() => setHistoryOpen((prev) => !prev)}
        onExport={handleExport}
        theme={theme}
        onToggleTheme={onToggleTheme}
        showEditorControls
      />

      <div className="toolbar">
        <div className="toolbar-group">
          <button
            type="button"
            className="tool-btn"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
          >
            ↶ Undo
          </button>
          <button
            type="button"
            className="tool-btn"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
          >
            ↷ Redo
          </button>
        </div>

        <span className="toolbar-sep" />

        <div className="toolbar-group">
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("h1")}>
            H1
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("h2")}>
            H2
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("bold")}>
            <strong>B</strong>
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("italic")}>
            <em>I</em>
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("strike")}>
            <s>S</s>
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("code")}>
            {"</>"}
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("codeblock")}>
            Code Block
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("quote")}>
            Quote
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("ul")}>
            • List
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("ol")}>
            1. List
          </button>
          <button type="button" className="tool-btn" onClick={() => handleFormatAction("task")}>
            ☑ Task
          </button>
        </div>

        <div className="view-switcher" role="group" aria-label="Editor view mode">
          <button
            type="button"
            className={`view-btn ${viewMode === "edit" ? "active" : ""}`}
            onClick={() => setViewMode("edit")}
          >
            Edit
          </button>
          <button
            type="button"
            className={`view-btn ${viewMode === "split" ? "active" : ""}`}
            onClick={() => setViewMode("split")}
          >
            Split
          </button>
          <button
            type="button"
            className={`view-btn ${viewMode === "preview" ? "active" : ""}`}
            onClick={() => setViewMode("preview")}
          >
            Preview
          </button>
        </div>
      </div>

      <div className="workspace-body">
        <div className={`editor-split mode-${viewMode}`}>
          {!isReady ? (
            <div className="editor-loading">Syncing CRDT state with room {roomId}...</div>
          ) : (
            <>
              {viewMode !== "preview" && (
                <div className="editor-pane">
                  <div className="editor-surface">
                    <textarea
                      ref={textareaRef}
                      className="collab-textarea"
                      placeholder="Start writing Markdown... Concurrent edits merge conflict-free across all collaborators."
                      value={docText}
                      onChange={handleTextChange}
                      onClick={updateCursorAwareness}
                      onKeyUp={updateCursorAwareness}
                      onKeyDown={handleKeyDown}
                      onScroll={recomputeCursorOverlays}
                      spellCheck="false"
                    />

                    <div className="cursor-overlay-layer" aria-hidden="true">
                      {cursorOverlays.map((cursor) => (
                        <div
                          key={cursor.clientId}
                          className="remote-caret"
                          style={{
                            top: `${cursor.top}px`,
                            left: `${cursor.left}px`,
                            height: `${cursor.height}px`,
                            borderColor: cursor.color,
                          }}
                        >
                          <span
                            className="remote-caret-flag"
                            style={{ backgroundColor: cursor.color }}
                          >
                            {cursor.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {viewMode !== "edit" && (
                <div className="preview-pane">
                  <MarkdownPreview content={docText} />
                </div>
              )}
            </>
          )}
        </div>

        <VersionHistoryDrawer
          docId={roomId}
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
          currentUser={currentUser}
          onRestored={(data) => {
            if (data?.title) setDocTitle(data.title);
            showToast("Restored version snapshot across room");
          }}
        />
      </div>

      <footer className="workspace-footer">
        <div className="footer-left">
          <span className="footer-room-id">Room: {roomId}</span>
          <span>•</span>
          <span>{wordCount} words</span>
          <span>•</span>
          <span>{charCount} chars</span>
          <span>•</span>
          <span>~{readingMinutes} min read</span>
          <span>•</span>
          <span>{offlineCached ? "IndexedDB Cached" : "Local Sync Active"}</span>
        </div>

        <div className="footer-right">
          <span>{roomSize} active in room</span>
          {Object.entries(remoteCursors).map(([clientId, cursor]) => (
            <span
              key={clientId}
              className="cursor-chip"
              style={{ borderColor: cursor.color, color: cursor.color }}
            >
              {cursor.name}: ln/pos {cursor.position}
            </span>
          ))}
        </div>
      </footer>

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
}

export default DocumentPage;
