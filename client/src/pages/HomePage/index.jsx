import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../../components/Navbar";
import { API_URL, DOCUMENT_TEMPLATES } from "../../config";
import "./index.css";

function formatRelativeTime(iso) {
  if (!iso) return "Just now";
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString();
}

function extractDocId(input) {
  const trimmed = input.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      const idx = parts.indexOf("documents");
      if (idx !== -1 && parts[idx + 1]) return parts[idx + 1];
      return url.searchParams.get("doc") || parts[parts.length - 1] || "";
    }
  } catch {
    // Not a full URL; treat as room ID slug
  }
  return trimmed
    .replace(/^\/?documents\//, "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function HomePage({ theme, onToggleTheme }) {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [joinInput, setJoinInput] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState(DOCUMENT_TEMPLATES[0].id);
  const [newTitle, setNewTitle] = useState("");
  const [serverInfo, setServerInfo] = useState(null);
  const [error, setError] = useState("");
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState("");

  const fetchDocuments = useCallback(async (query = "") => {
    setLoading(true);
    setError("");
    try {
      const url = query
        ? `${API_URL}/api/documents?q=${encodeURIComponent(query)}`
        : `${API_URL}/api/documents`;
      const [docsRes, healthRes] = await Promise.all([
        fetch(url),
        fetch(`${API_URL}/api/health`).catch(() => null),
      ]);
      if (!docsRes.ok) throw new Error("Could not fetch documents from server");
      const data = await docsRes.json();
      setDocuments(data.documents || []);
      if (healthRes && healthRes.ok) {
        const health = await healthRes.json();
        setServerInfo(health);
      }
    } catch {
      setError("Server unreachable — you can still open or create a local room by ID.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDocuments(searchQuery);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, fetchDocuments]);

  const handleCreateDocument = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError("");
    const template =
      DOCUMENT_TEMPLATES.find((t) => t.id === selectedTemplate) || DOCUMENT_TEMPLATES[0];
    const title = newTitle.trim() || template.title;

    try {
      const res = await fetch(`${API_URL}/api/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          initialContent: template.content,
        }),
      });
      if (!res.ok) throw new Error("Failed to create document");
      const data = await res.json();
      navigate(`/documents/${encodeURIComponent(data.document.docName)}`);
    } catch {
      // Offline fallback: navigate directly to a client-generated room ID
      const fallbackId = `doc-${crypto.randomUUID().slice(0, 8)}`;
      navigate(`/documents/${fallbackId}`);
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = (e) => {
    e.preventDefault();
    const docId = extractDocId(joinInput);
    if (!docId) return;
    navigate(`/documents/${encodeURIComponent(docId)}`);
  };

  const handleDelete = async (docName) => {
    try {
      const res = await fetch(`${API_URL}/api/documents/${encodeURIComponent(docName)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDocuments((prev) => prev.filter((d) => d.docName !== docName));
      }
    } catch {
      setError("Failed to delete document");
    }
  };

  const handleRenameSubmit = async (e, docName) => {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/api/documents/${encodeURIComponent(docName)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      if (res.ok) {
        const { document } = await res.json();
        setDocuments((prev) =>
          prev.map((d) => (d.docName === docName ? { ...d, title: document.title } : d))
        );
      }
    } finally {
      setRenamingId(null);
    }
  };

  return (
    <div className="home-page">
      <Navbar theme={theme} onToggleTheme={onToggleTheme} />

      <main className="home-main">
        <section className="hero-section">
          <div className="hero-copy">
            <span className="hero-badge">CRDT Real-Time Collaboration • Yjs + MongoDB</span>
            <h1>Write together, conflict-free — even offline.</h1>
            <p>
              SyncScript merges concurrent edits sub-second with Yjs CRDTs, renders live
              collaborator cursors, caches locally in IndexedDB, and persists version
              snapshots to MongoDB.
            </p>
          </div>

          <div className="hero-panels">
            <form className="action-card" onSubmit={handleCreateDocument}>
              <h2>Create a New Document</h2>
              <input
                type="text"
                className="field-input"
                placeholder="Document title (optional)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                maxLength={120}
              />
              <div className="template-grid">
                {DOCUMENT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`template-chip ${
                      selectedTemplate === tpl.id ? "active" : ""
                    }`}
                    onClick={() => setSelectedTemplate(tpl.id)}
                  >
                    <strong>{tpl.label}</strong>
                    <span>{tpl.description}</span>
                  </button>
                ))}
              </div>
              <button type="submit" className="btn btn-primary btn-lg" disabled={creating}>
                {creating ? "Creating..." : "+ Create & Open Workspace"}
              </button>
            </form>

            <form className="action-card" onSubmit={handleJoinRoom}>
              <h2>Join an Existing Room</h2>
              <p className="card-hint">
                Paste a shared SyncScript URL or enter a document ID to collaborate live.
              </p>
              <div className="join-row">
                <input
                  type="text"
                  className="field-input"
                  placeholder="e.g. doc-a1b2c3d4 or full URL"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!joinInput.trim()}
                >
                  Join Room
                </button>
              </div>
              <div className="architecture-pills">
                <span>Yjs CRDT Sync</span>
                <span>Live Awareness Cursors</span>
                <span>Version Snapshots</span>
                <span>PDF & MD Export</span>
              </div>
            </form>
          </div>
        </section>

        <section className="docs-section">
          <div className="docs-header">
            <div className="docs-title-row">
              <h2>Recent Documents</h2>
              {serverInfo && (
                <span className="persistence-badge">
                  Store: {serverInfo.persistence === "mongodb" ? "MongoDB" : "In-Memory"}
                </span>
              )}
            </div>

            <div className="docs-controls">
              <input
                type="search"
                className="search-input"
                placeholder="Search title, ID, or content..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={() => fetchDocuments(searchQuery)}
              >
                Refresh
              </button>
            </div>
          </div>

          {error && <div className="home-banner-warn">{error}</div>}

          {loading ? (
            <div className="docs-empty">Loading your collaborative documents...</div>
          ) : documents.length === 0 ? (
            <div className="docs-empty">
              {searchQuery
                ? `No documents matched "${searchQuery}".`
                : "No saved documents yet. Create one above to get started!"}
            </div>
          ) : (
            <div className="docs-grid">
              {documents.map((doc) => (
                <article key={doc.docName} className="doc-card">
                  <div className="doc-card-top">
                    {renamingId === doc.docName ? (
                      <form
                        className="rename-form"
                        onSubmit={(e) => handleRenameSubmit(e, doc.docName)}
                      >
                        <input
                          type="text"
                          className="field-input"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          autoFocus
                        />
                        <button type="submit" className="btn btn-primary">
                          Save
                        </button>
                      </form>
                    ) : (
                      <h3
                        className="doc-card-title"
                        onClick={() =>
                          navigate(`/documents/${encodeURIComponent(doc.docName)}`)
                        }
                      >
                        {doc.title || "Untitled Document"}
                      </h3>
                    )}
                    <span className="doc-id-tag">{doc.docName}</span>
                  </div>

                  <p className="doc-card-preview">
                    {doc.preview || "Empty document — click Open to start writing."}
                  </p>

                  <div className="doc-card-footer">
                    <div className="doc-meta">
                      <span>{doc.wordCount || 0} words</span>
                      <span>•</span>
                      <span>{formatRelativeTime(doc.updatedAt)}</span>
                    </div>
                    <div className="doc-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          navigate(`/documents/${encodeURIComponent(doc.docName)}`)
                        }
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setRenamingId(doc.docName);
                          setRenameDraft(doc.title || "Untitled Document");
                        }}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => handleDelete(doc.docName)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default HomePage;
