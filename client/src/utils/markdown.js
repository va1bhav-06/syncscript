/**
 * Applies a markdown toolbar transformation to the given text selection
 * and returns the updated text plus the new cursor selection bounds.
 */
export function applyMarkdownFormat(text, start, end, action) {
  const selected = text.slice(start, end);
  const before = text.slice(0, start);
  const after = text.slice(end);

  const wrap = (prefix, suffix, placeholder) => {
    const body = selected || placeholder;
    const nextText = `${before}${prefix}${body}${suffix}${after}`;
    const nextStart = start + prefix.length;
    const nextEnd = nextStart + body.length;
    return { nextText, nextStart, nextEnd };
  };

  const prefixLine = (prefix) => {
    const lineStart = before.lastIndexOf("\n") + 1;
    const lineText = text.slice(lineStart, end);
    const alreadyHas = lineText.startsWith(prefix);
    if (alreadyHas) {
      const stripped = lineText.slice(prefix.length);
      const nextText = `${text.slice(0, lineStart)}${stripped}${after}`;
      const shift = Math.max(lineStart, start - prefix.length);
      return { nextText, nextStart: shift, nextEnd: Math.max(shift, end - prefix.length) };
    }
    const nextText = `${text.slice(0, lineStart)}${prefix}${lineText}${after}`;
    return {
      nextText,
      nextStart: start + prefix.length,
      nextEnd: end + prefix.length,
    };
  };

  switch (action) {
    case "bold":
      return wrap("**", "**", "bold text");
    case "italic":
      return wrap("*", "*", "italic text");
    case "strike":
      return wrap("~~", "~~", "strikethrough");
    case "code":
      return wrap("`", "`", "code");
    case "codeblock": {
      const needsLeadingNewline = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
      const body = selected || "// code block";
      const prefix = `${needsLeadingNewline}\`\`\`\n`;
      const suffix = "\n```\n";
      const nextText = `${before}${prefix}${body}${suffix}${after}`;
      const nextStart = start + prefix.length;
      return { nextText, nextStart, nextEnd: nextStart + body.length };
    }
    case "h1":
      return prefixLine("# ");
    case "h2":
      return prefixLine("## ");
    case "h3":
      return prefixLine("### ");
    case "quote":
      return prefixLine("> ");
    case "ul":
      return prefixLine("- ");
    case "ol":
      return prefixLine("1. ");
    case "task":
      return prefixLine("- [ ] ");
    case "hr": {
      const sep = (before.length > 0 && !before.endsWith("\n") ? "\n" : "") + "---\n";
      const nextText = `${before}${sep}${after}`;
      const pos = start + sep.length;
      return { nextText, nextStart: pos, nextEnd: pos };
    }
    default:
      return { nextText: text, nextStart: start, nextEnd: end };
  }
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInline(raw) {
  let out = escapeHtml(raw);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  return out;
}

/**
 * Converts Markdown into sanitized HTML for the live side-by-side preview pane.
 */
export function renderMarkdownToHtml(markdown = "") {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let inCodeBlock = false;
  let codeLines = [];
  let listType = null;

  const closeList = () => {
    if (listType) {
      html.push(listType === "ol" ? "</ol>" : "</ul>");
      listType = null;
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      closeList();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        inCodeBlock = false;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    if (/^\s*---+\s*$/.test(line)) {
      closeList();
      html.push("<hr />");
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${formatInline(heading[2])}</h${level}>`);
      continue;
    }

    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      closeList();
      html.push(`<blockquote>${formatInline(quote[1])}</blockquote>`);
      continue;
    }

    const task = line.match(/^[-*]\s+\[( |x|X)\]\s+(.*)$/);
    if (task) {
      if (listType !== "ul") {
        closeList();
        listType = "ul";
        html.push('<ul class="task-list">');
      }
      const checked = task[1].toLowerCase() === "x";
      html.push(
        `<li class="task-item"><input type="checkbox" disabled ${
          checked ? "checked" : ""
        } /><span>${formatInline(task[2])}</span></li>`
      );
      continue;
    }

    const ul = line.match(/^[-*]\s+(.*)$/);
    if (ul) {
      if (listType !== "ul") {
        closeList();
        listType = "ul";
        html.push("<ul>");
      }
      html.push(`<li>${formatInline(ul[1])}</li>`);
      continue;
    }

    const ol = line.match(/^\d+\.\s+(.*)$/);
    if (ol) {
      if (listType !== "ol") {
        closeList();
        listType = "ol";
        html.push("<ol>");
      }
      html.push(`<li>${formatInline(ol[1])}</li>`);
      continue;
    }

    closeList();
    if (!line.trim()) {
      html.push('<div class="md-spacer"></div>');
    } else {
      html.push(`<p>${formatInline(line)}</p>`);
    }
  }

  if (inCodeBlock) {
    html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  closeList();

  return html.join("\n");
}
