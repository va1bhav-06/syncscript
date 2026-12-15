import { jsPDF } from "jspdf";

function safeFilename(title, ext) {
  const slug = (title || "syncscript-document")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "syncscript-document"}.${ext}`;
}

export function exportAsPdf({ title = "Untitled Document", text = "" }) {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 16;
  const maxWidth = pageWidth - margin * 2;

  // Title header
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.setTextColor(17, 24, 39);
  const titleLines = pdf.splitTextToSize(title, maxWidth);
  pdf.text(titleLines, margin, 20);

  const afterTitleY = 20 + titleLines.length * 7;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(107, 114, 128);
  pdf.text(`Exported from SyncScript • ${new Date().toLocaleString()}`, margin, afterTitleY);

  pdf.setDrawColor(229, 231, 235);
  pdf.line(margin, afterTitleY + 3, pageWidth - margin, afterTitleY + 3);

  // Body text with automatic pagination
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.setTextColor(31, 41, 55);

  const bodyLines = pdf.splitTextToSize(text || "(Empty document)", maxWidth);
  let y = afterTitleY + 11;
  const lineHeight = 5.8;

  for (const line of bodyLines) {
    if (y > pageHeight - 18) {
      pdf.addPage();
      y = 20;
    }
    pdf.text(line, margin, y);
    y += lineHeight;
  }

  // Page numbers
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(8.5);
    pdf.setTextColor(156, 163, 175);
    pdf.text(`Page ${i} of ${totalPages}`, pageWidth - margin - 20, pageHeight - 10);
  }

  pdf.save(safeFilename(title, "pdf"));
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportAsMarkdown({ title = "Untitled Document", text = "" }) {
  downloadBlob(text, safeFilename(title, "md"), "text/markdown;charset=utf-8");
}

export function exportAsText({ title = "Untitled Document", text = "" }) {
  const header = `${title}\n${"=".repeat(Math.min(title.length, 60))}\n\n`;
  downloadBlob(`${header}${text}`, safeFilename(title, "txt"), "text/plain;charset=utf-8");
}
