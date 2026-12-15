import { useMemo } from "react";
import { renderMarkdownToHtml } from "../../utils/markdown";
import "./index.css";

function MarkdownPreview({ content }) {
  const html = useMemo(() => renderMarkdownToHtml(content), [content]);

  if (!content.trim()) {
    return (
      <div className="markdown-preview markdown-empty">
        Start typing Markdown on the left to see a live formatted preview here.
      </div>
    );
  }

  return (
    <article
      className="markdown-preview"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export default MarkdownPreview;
