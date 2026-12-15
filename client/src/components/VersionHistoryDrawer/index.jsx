import { useState, useEffect, useCallback } from "react";
import { API_URL } from "../../config";
import "./index.css";

function formatTimestamp(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function VersionHistoryDrawer({
  docId,
  isOpen,
  onClose,
  currentUser,
  onRestored,
}) {
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [label, setLabel] = useState("");
  const [previewSnap, setPreviewSnap] = useState(null);
  const [error, setError] = useState("");

  const fetchSnapshots = useCallback(async () => {
    if (!docId) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/documents/${encodeURIComponent(docId)}/snapshots`);
      if (!res.ok) throw new Error("Could not load version history");
      const data = await res.json();
      setSnapshots(data.snapshots || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [docId]);

  useEffect(() => {
    if (!isOpen || !docId) return;
    let active = true;

    (async () => {
      try {
        const res = await fetch(
          `${API_URL}/api/documents/${encodeURIComponent(docId)}/snapshots`
        );
        if (!res.ok) throw new Error("Could not load version history");
        const data = await res.json();
        if (active) {
          setSnapshots(data.snapshots || []);
          setError("");
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [isOpen, docId]);

  const handleCreateSnapshot = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(
        `${API_URL}/api/documents/${encodeURIComponent(docId)}/snapshots`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: label.trim() || undefined,
            author: currentUser?.name || "Anonymous",
          }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to save snapshot");
      }
      setLabel("");
      await fetchSnapshots();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async (snapshotId) => {
    if (previewSnap?.snapshotId === snapshotId) {
      setPreviewSnap(null);
      return;
    }
    try {
      const res = await fetch(
        `${API_URL}/api/documents/${encodeURIComponent(docId)}/snapshots/${encodeURIComponent(
          snapshotId
        )}`
      );
      if (!res.ok) throw new Error("Failed to load snapshot preview");
      const data = await res.json();
      setPreviewSnap({
        snapshotId,
        label: data.snapshot?.label,
        content: data.content || "",
      });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRestore = async (snapshotId) => {
    setRestoringId(snapshotId);
    setError("");
    try {
      const res = await fetch(
        `${API_URL}/api/documents/${encodeURIComponent(docId)}/snapshots/${encodeURIComponent(
          snapshotId
        )}/restore`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Failed to restore snapshot");
      const data = await res.json();
      setPreviewSnap(null);
      if (onRestored) onRestored(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setRestoringId(null);
    }
  };

  const handleDelete = async (snapshotId) => {
    try {
      const res = await fetch(
        `${API_URL}/api/documents/${encodeURIComponent(docId)}/snapshots/${encodeURIComponent(
          snapshotId
        )}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to delete snapshot");
      if (previewSnap?.snapshotId === snapshotId) setPreviewSnap(null);
      setSnapshots((prev) => prev.filter((s) => s.snapshotId !== snapshotId));
    } catch (err) {
      setError(err.message);
    }
  };

  if (!isOpen) return null;

  return (
    <aside className="history-drawer" aria-label="Document version history">
      <div className="history-header">
        <div>
          <h3>Version History</h3>
          <p className="history-subtitle">Save & restore CRDT checkpoints</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close history">
          ✕
        </button>
      </div>

      <form className="history-create" onSubmit={handleCreateSnapshot}>
        <input
          type="text"
          className="history-input"
          placeholder="Label (e.g. Before refactor)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={80}
        />
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
      </form>

      {error && <div className="history-error">{error}</div>}

      {previewSnap && (
        <div className="snapshot-preview-box">
          <div className="snapshot-preview-header">
            <strong>Preview: {previewSnap.label}</strong>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPreviewSnap(null)}
            >
              Close
            </button>
          </div>
          <pre className="snapshot-preview-code">
            {previewSnap.content || "(Empty document)"}
          </pre>
        </div>
      )}

      <div className="history-list">
        {loading ? (
          <div className="history-empty">Loading snapshots...</div>
        ) : snapshots.length === 0 ? (
          <div className="history-empty">
            No snapshots yet. Save a checkpoint to restore or compare later.
          </div>
        ) : (
          snapshots.map((snap) => (
            <div key={snap.snapshotId} className="snapshot-card">
              <div className="snapshot-top">
                <span className="snapshot-label">{snap.label}</span>
                <span className="snapshot-words">{snap.wordCount || 0} words</span>
              </div>
              <div className="snapshot-meta">
                <span>by {snap.author || "Anonymous"}</span>
                <span>•</span>
                <span>{formatTimestamp(snap.createdAt)}</span>
              </div>
              {snap.preview && <p className="snapshot-snippet">{snap.preview}</p>}
              <div className="snapshot-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => handlePreview(snap.snapshotId)}
                >
                  {previewSnap?.snapshotId === snap.snapshotId ? "Hide" : "Preview"}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={restoringId === snap.snapshotId}
                  onClick={() => handleRestore(snap.snapshotId)}
                >
                  {restoringId === snap.snapshotId ? "Restoring..." : "Restore"}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => handleDelete(snap.snapshotId)}
                  aria-label="Delete snapshot"
                >
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}

export default VersionHistoryDrawer;
