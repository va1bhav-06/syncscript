import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import { USER_COLORS } from "../../config";
import "./index.css";

const STATUS_META = {
  online: { label: "Live Sync", tone: "online" },
  connecting: { label: "Connecting", tone: "connecting" },
  partial: { label: "Partial Sync", tone: "partial" },
  offline: { label: "Offline Cache", tone: "offline" },
  error: { label: "Sync Error", tone: "offline" },
};

function Navbar({
  usersData = [],
  currentUser = null,
  onUpdateUser = null,
  docTitle = "",
  onTitleChange = null,
  presenceStatus = null,
  onShare = null,
  shareCopied = false,
  onToggleHistory = null,
  onExport = null,
  theme = "light",
  onToggleTheme = null,
  showEditorControls = false,
}) {
  const MAX_VISIBLE = 4;
  const visibleUsers = usersData.slice(0, MAX_VISIBLE);
  const overflowCount = Math.max(0, usersData.length - MAX_VISIBLE);

  const [profileOpen, setProfileOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [draftName, setDraftName] = useState(currentUser?.name || "");
  const [draftColor, setDraftColor] = useState(currentUser?.color || USER_COLORS[0]);

  const profileRef = useRef(null);
  const exportRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const openProfileMenu = () => {
    setDraftName(currentUser?.name || "");
    setDraftColor(currentUser?.color || USER_COLORS[0]);
    setProfileOpen((prev) => !prev);
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    if (onUpdateUser) {
      onUpdateUser({ name: draftName, color: draftColor });
    }
    setProfileOpen(false);
  };

  const statusInfo = presenceStatus ? STATUS_META[presenceStatus] || STATUS_META.offline : null;

  return (
    <header className="navbar">
      <div className="navbar-left">
        <Link to="/" className="navbar-brand" title="Back to SyncScript Dashboard">
          <span className="brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <path d="M8 13h8" />
              <path d="M8 17h5" />
            </svg>
          </span>
          <span className="brand-text">SyncScript</span>
        </Link>

        {showEditorControls && (
          <>
            <span className="navbar-divider" />
            <input
              type="text"
              className="doc-title-input"
              value={docTitle}
              onChange={(e) => onTitleChange && onTitleChange(e.target.value)}
              placeholder="Untitled Document"
              aria-label="Document title"
            />
            {statusInfo && (
              <span className={`status-pill status-${statusInfo.tone}`}>
                <span className="status-dot" />
                {statusInfo.label}
              </span>
            )}
          </>
        )}
      </div>

      <div className="navbar-right">
        {showEditorControls && (
          <>
            <div className="avatar-group" aria-label="Active collaborators">
              {overflowCount > 0 && (
                <div
                  className="avatar overflow-badge"
                  title={`${overflowCount} more collaborators online`}
                >
                  +{overflowCount}
                </div>
              )}

              {visibleUsers.map((user, index) => {
                const name = user?.name || user?.username || "Anonymous";
                const color = user?.color || "#6366f1";
                const initial = name.charAt(0).toUpperCase();

                return (
                  <div key={user?.socket_id || `${name}-${index}`} className="avatar-wrapper">
                    <div className="avatar" style={{ backgroundColor: color }}>
                      {user?.avtar_url ? (
                        <img src={user.avtar_url} alt={name} className="avatar-img" />
                      ) : (
                        <span>{initial}</span>
                      )}
                    </div>
                    <div className="tooltip">{name}</div>
                  </div>
                );
              })}
            </div>

            {currentUser && (
              <div className="popover-anchor" ref={profileRef}>
                <button
                  type="button"
                  className="btn profile-pill"
                  onClick={openProfileMenu}
                  title="Edit your collaborator profile"
                >
                  <span
                    className="profile-color-dot"
                    style={{ backgroundColor: currentUser.color }}
                  />
                  <span className="profile-name">{currentUser.name}</span>
                </button>

                {profileOpen && (
                  <form className="popover-card" onSubmit={handleSaveProfile}>
                    <div className="popover-title">Your Collaborator Profile</div>
                    <label className="popover-label">
                      Display Name
                      <input
                        type="text"
                        className="popover-input"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        maxLength={32}
                        required
                      />
                    </label>
                    <div className="popover-label">
                      Cursor Color
                      <div className="color-swatches">
                        {USER_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={`color-swatch ${draftColor === c ? "active" : ""}`}
                            style={{ backgroundColor: c }}
                            onClick={() => setDraftColor(c)}
                            aria-label={`Select color ${c}`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="popover-actions">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setProfileOpen(false)}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-primary">
                        Save
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {onToggleHistory && (
              <button
                type="button"
                className="btn"
                onClick={onToggleHistory}
                title="View and restore document snapshots"
              >
                History
              </button>
            )}

            {onExport && (
              <div className="popover-anchor" ref={exportRef}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setExportOpen((prev) => !prev)}
                >
                  Export ▾
                </button>
                {exportOpen && (
                  <div className="dropdown-menu">
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        onExport("pdf");
                        setExportOpen(false);
                      }}
                    >
                      Export as PDF (.pdf)
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        onExport("md");
                        setExportOpen(false);
                      }}
                    >
                      Export as Markdown (.md)
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        onExport("txt");
                        setExportOpen(false);
                      }}
                    >
                      Export as Plain Text (.txt)
                    </button>
                  </div>
                )}
              </div>
            )}

            {onShare && (
              <button type="button" className="btn btn-primary" onClick={onShare}>
                {shareCopied ? "Copied Link!" : "Share"}
              </button>
            )}
          </>
        )}

        {onToggleTheme && (
          <button
            type="button"
            className="btn btn-ghost theme-toggle"
            onClick={onToggleTheme}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-label="Toggle color theme"
          >
            {theme === "dark" ? "☀" : "☾"}
          </button>
        )}
      </div>
    </header>
  );
}

export default Navbar;
