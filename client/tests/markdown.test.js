import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyMarkdownFormat, renderMarkdownToHtml } from "../src/utils/markdown.js";

describe("Client Markdown formatting and XSS-safe HTML rendering", () => {
  it("wraps selected text cleanly with bold, italic, and inline code", () => {
    const bolded = applyMarkdownFormat("hello world", 6, 11, "bold");
    assert.equal(bolded.nextText, "hello **world**");
    assert.equal(bolded.nextStart, 8);
    assert.equal(bolded.nextEnd, 13);

    const coded = applyMarkdownFormat("use yjs here", 4, 7, "code");
    assert.equal(coded.nextText, "use `yjs` here");
  });

  it("toggles heading and task list prefixes on the current line", () => {
    const h1 = applyMarkdownFormat("Title", 0, 5, "h1");
    assert.equal(h1.nextText, "# Title");

    const toggled = applyMarkdownFormat("# Title", 2, 7, "h1");
    assert.equal(toggled.nextText, "Title");

    const task = applyMarkdownFormat("Ship tests", 0, 10, "task");
    assert.equal(task.nextText, "- [ ] Ship tests");
  });

  it("renders markdown headings, lists, and escapes raw HTML tags", () => {
    const html = renderMarkdownToHtml(
      "# Heading\n\n<script>alert(1)</script>\n\n- [x] Done\n- [ ] Pending"
    );
    assert.ok(html.includes("<h1>Heading</h1>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes('type="checkbox" disabled checked'));
  });
});
