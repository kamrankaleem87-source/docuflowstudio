import { PDFDocument, PageSizes, StandardFonts, rgb } from "pdf-lib";
import JSZip from "jszip";
import mammoth from "mammoth";
import * as XLSX from "xlsx";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function getPdfPageCount(file: File): Promise<number> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}

function normalizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "*")
    .replace(/\t/g, "  ");
}

function hasNonWinAnsiChars(text: string): boolean {
  // Check characters outside printable ASCII + Latin-1 supplement (0x20-0xFF)
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13) continue;
    if (code < 32 || code > 255) {
      return true;
    }
  }
  return false;
}

async function renderUnicodeTextToPdf(title: string, text: string): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  const pageWidthPx = 1240;
  const pageHeightPx = 1754; // A4 @ 150dpi
  const marginX = 96;
  const marginY = 100;
  const maxWidth = pageWidthPx - marginX * 2;
  const lineHeight = 36;
  const fontSize = 24;

  const canvas = document.createElement("canvas");
  canvas.width = pageWidthPx;
  canvas.height = pageHeightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable for PDF rendering.");
  }

  ctx.font = `${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

  const rawLines = text.replace(/\r\n/g, "\n").split("\n");
  const wrappedLines: string[] = [];

  for (const raw of rawLines) {
    if (!raw.trim()) {
      wrappedLines.push("");
      continue;
    }
    const words = raw.split(" ");
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) wrappedLines.push(current);
        current = word;
      }
    }
    if (current) wrappedLines.push(current);
  }

  const linesPerPage = Math.floor((pageHeightPx - marginY * 2 - 60) / lineHeight);
  const totalPages = Math.max(1, Math.ceil(wrappedLines.length / linesPerPage));

  for (let p = 0; p < totalPages; p++) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageWidthPx, pageHeightPx);

    let y = marginY;
    if (p === 0 && title.trim()) {
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 34px "Outfit", system-ui, sans-serif`;
      ctx.fillText(title.slice(0, 70), marginX, y);
      y += 56;
    }

    ctx.fillStyle = "#1e293b";
    ctx.font = `${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

    const slice = wrappedLines.slice(p * linesPerPage, (p + 1) * linesPerPage);
    for (const line of slice) {
      if (line) {
        ctx.fillText(line, marginX, y);
      }
      y += lineHeight;
    }

    ctx.fillStyle = "#64748b";
    ctx.font = `18px "JetBrains Mono", monospace`;
    ctx.fillText(`Page ${p + 1} of ${totalPages}`, marginX, pageHeightPx - 52);

    const pngBlob: Blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))), "image/png");
    });
    const pngBytes = await pngBlob.arrayBuffer();
    const img = await pdfDoc.embedPng(pngBytes);
    const page = pdfDoc.addPage(PageSizes.A4);
    const { width, height } = page.getSize();
    page.drawImage(img, { x: 0, y: 0, width, height });
  }

  const pdfBytes = await pdfDoc.save();
  return new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" });
}

export async function convertTextToPdfBlob(title: string, rawText: string): Promise<Blob> {
  const normalized = normalizeWinAnsi(rawText);
  if (hasNonWinAnsiChars(normalized) || hasNonWinAnsiChars(normalizeWinAnsi(title))) {
    return renderUnicodeTextToPdf(title, rawText);
  }

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageSize = PageSizes.A4;
  const margin = 52;
  const fontSize = 11;
  const lineHeight = 16.5;
  const maxWidth = pageSize[0] - margin * 2;

  const wrapParagraph = (line: string, font: typeof fontRegular, size: number): string[] => {
    if (!line.trim()) return [""];
    const words = line.split(/\s+/);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Handle single ultra-long token
        if (font.widthOfTextAtSize(word, size) > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, size) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  interface StyledLine {
    text: string;
    bold: boolean;
    size: number;
  }

  const styledLines: StyledLine[] = [];
  const cleanTitle = normalizeWinAnsi(title.trim());
  if (cleanTitle) {
    for (const l of wrapParagraph(cleanTitle, fontBold, 17)) {
      styledLines.push({ text: l, bold: true, size: 17 });
    }
    styledLines.push({ text: "", bold: false, size: fontSize });
  }

  for (const rawLine of normalized.replace(/\r\n/g, "\n").split("\n")) {
    const trimmed = rawLine.trimEnd();
    if (trimmed.startsWith("# ") || trimmed.startsWith("## ") || trimmed.startsWith("### ")) {
      const headingText = trimmed.replace(/^#{1,3}\s+/, "");
      for (const l of wrapParagraph(headingText, fontBold, 13)) {
        styledLines.push({ text: l, bold: true, size: 13 });
      }
    } else {
      for (const l of wrapParagraph(trimmed, fontRegular, fontSize)) {
        styledLines.push({ text: l, bold: false, size: fontSize });
      }
    }
  }

  let page = pdfDoc.addPage(pageSize);
  let y = page.getHeight() - margin;
  const bottomLimit = margin + 24;

  for (const item of styledLines) {
    const step = item.size > 12 ? item.size * 1.45 : lineHeight;
    if (y - step < bottomLimit) {
      page = pdfDoc.addPage(pageSize);
      y = page.getHeight() - margin;
    }
    if (item.text) {
      page.drawText(item.text, {
        x: margin,
        y: y - item.size,
        size: item.size,
        font: item.bold ? fontBold : fontRegular,
        color: rgb(0.08, 0.11, 0.17),
      });
    }
    y -= step;
  }

  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    p.drawText(`Page ${idx + 1} of ${pages.length}`, {
      x: margin,
      y: 26,
      size: 9,
      font: fontRegular,
      color: rgb(0.45, 0.5, 0.58),
    });
  });

  const bytes = await pdfDoc.save();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

async function fileToImageDataUrl(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("Canvas unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0);
      const dataUrl = canvas.toDataURL("image/png");
      URL.revokeObjectURL(url);
      resolve({ dataUrl, width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image: ${file.name}`));
    };
    img.src = url;
  });
}

export async function convertImagesToPdf(
  files: File[],
  pageMode: "a4" | "letter" | "fit" = "a4",
  marginPt = 28
): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();

  for (const file of files) {
    const isJpeg = file.type === "image/jpeg" || /\.(jpe?g)$/i.test(file.name);
    const isPng = file.type === "image/png" || /\.png$/i.test(file.name);

    let embedded;
    if (isJpeg) {
      const buf = await file.arrayBuffer();
      embedded = await pdfDoc.embedJpg(buf);
    } else if (isPng) {
      const buf = await file.arrayBuffer();
      embedded = await pdfDoc.embedPng(buf);
    } else {
      const { dataUrl } = await fileToImageDataUrl(file);
      const res = await fetch(dataUrl);
      const buf = await res.arrayBuffer();
      embedded = await pdfDoc.embedPng(buf);
    }

    const imgW = embedded.width;
    const imgH = embedded.height;

    if (pageMode === "fit") {
      const page = pdfDoc.addPage([imgW + marginPt * 2, imgH + marginPt * 2]);
      page.drawImage(embedded, {
        x: marginPt,
        y: marginPt,
        width: imgW,
        height: imgH,
      });
    } else {
      const size = pageMode === "letter" ? PageSizes.Letter : PageSizes.A4;
      const page = pdfDoc.addPage(size);
      const availW = page.getWidth() - marginPt * 2;
      const availH = page.getHeight() - marginPt * 2;
      const scale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      page.drawImage(embedded, {
        x: (page.getWidth() - drawW) / 2,
        y: (page.getHeight() - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  const bytes = await pdfDoc.save();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

export async function mergePdfFiles(files: File[]): Promise<Blob> {
  const merged = await PDFDocument.create();
  for (const file of files) {
    const bytes = await file.arrayBuffer();
    let src: PDFDocument;
    try {
      src = await PDFDocument.load(bytes);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.toLowerCase().includes("encrypted")) {
        throw new Error(`"${file.name}" is password-protected. Please unlock it before merging.`);
      }
      throw err;
    }
    const copied = await merged.copyPages(src, src.getPageIndices());
    for (const page of copied) {
      merged.addPage(page);
    }
  }
  const output = await merged.save();
  return new Blob([new Uint8Array(output)], { type: "application/pdf" });
}

function parsePageRange(rangeExpr: string, totalPages: number): number[] {
  const indices = new Set<number>();
  const parts = rangeExpr
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes("-")) {
      const [startStr, endStr] = part.split("-").map((s) => s.trim());
      const start = Math.max(1, Number(startStr));
      const end = Math.min(totalPages, Number(endStr));
      if (Number.isInteger(start) && Number.isInteger(end) && start <= end) {
        for (let p = start; p <= end; p++) {
          indices.add(p - 1);
        }
      }
    } else {
      const single = Number(part);
      if (Number.isInteger(single) && single >= 1 && single <= totalPages) {
        indices.add(single - 1);
      }
    }
  }

  return Array.from(indices).sort((a, b) => a - b);
}

export async function splitPdfFile(
  file: File,
  mode: "split" | "range",
  rangeExpr: string
): Promise<{ blob: Blob; downloadName: string; pageSummary: string }> {
  const bytes = await file.arrayBuffer();
  let src: PDFDocument;
  try {
    src = await PDFDocument.load(bytes);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.toLowerCase().includes("encrypted")) {
      throw new Error(`"${file.name}" is password-protected. Please unlock it before splitting.`);
    }
    throw err;
  }
  const totalPages = src.getPageCount();
  const base = stripExtension(file.name);

  if (mode === "range") {
    const selected = parsePageRange(rangeExpr || `1-${totalPages}`, totalPages);
    if (selected.length === 0) {
      throw new Error(`No valid pages matched "${rangeExpr}". Document has ${totalPages} pages.`);
    }
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(src, selected);
    copied.forEach((p) => outDoc.addPage(p));
    const outBytes = await outDoc.save();
    return {
      blob: new Blob([new Uint8Array(outBytes)], { type: "application/pdf" }),
      downloadName: `${base}_pages.pdf`,
      pageSummary: `Extracted ${selected.length} of ${totalPages} pages`,
    };
  }

  const zip = new JSZip();
  for (let i = 0; i < totalPages; i++) {
    const singleDoc = await PDFDocument.create();
    const [copied] = await singleDoc.copyPages(src, [i]);
    singleDoc.addPage(copied);
    const outBytes = await singleDoc.save();
    zip.file(`${base}_page_${String(i + 1).padStart(3, "0")}.pdf`, outBytes);
  }
  const zipBlob = await zip.generateAsync({ type: "blob" });
  return {
    blob: zipBlob,
    downloadName: `${base}_split_pages.zip`,
    pageSummary: `Split into ${totalPages} separate PDFs`,
  };
}

export async function compressPdfFile(file: File): Promise<Blob> {
  const bytes = await file.arrayBuffer();
  let src: PDFDocument;
  try {
    src = await PDFDocument.load(bytes);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.toLowerCase().includes("encrypted")) {
      throw new Error(`"${file.name}" is password-protected. Please unlock it before optimizing.`);
    }
    throw err;
  }
  const cleanDoc = await PDFDocument.create();
  const pages = await cleanDoc.copyPages(src, src.getPageIndices());
  pages.forEach((p) => cleanDoc.addPage(p));
  const outBytes = await cleanDoc.save({ useObjectStreams: true });
  return new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
}

export async function convertDocxFile(
  file: File,
  target: "pdf" | "txt" | "html"
): Promise<{ blob: Blob; downloadName: string; previewText: string }> {
  const buffer = await file.arrayBuffer();
  const base = stripExtension(file.name);

  if (target === "html") {
    const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
    const safeTitle = base.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const fullHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${safeTitle}</title>
<style>body{font-family:system-ui,sans-serif;max-width:780px;margin:48px auto;padding:0 24px;line-height:1.65;color:#0f172a}</style>
</head>
<body>${result.value}</body>
</html>`;
    const raw = await mammoth.extractRawText({ arrayBuffer: buffer });
    return {
      blob: new Blob([fullHtml], { type: "text/html" }),
      downloadName: `${base}.html`,
      previewText: raw.value.trim(),
    };
  }

  const raw = await mammoth.extractRawText({ arrayBuffer: buffer });
  const text = raw.value.trim();
  if (!text) {
    throw new Error("No readable text found inside this .docx file.");
  }

  if (target === "txt") {
    return {
      blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
      downloadName: `${base}.txt`,
      previewText: text,
    };
  }

  const pdfBlob = await convertTextToPdfBlob(base.replace(/[_-]+/g, " "), text);
  return {
    blob: pdfBlob,
    downloadName: `${base}.pdf`,
    previewText: text,
  };
}

export async function convertSpreadsheetFile(
  file: File,
  target: "csv" | "xlsx" | "json" | "pdf"
): Promise<{ blob: Blob; downloadName: string; previewText?: string }> {
  const base = stripExtension(file.name);
  const ext = (file.name.split(".").pop() || "").toLowerCase();

  let workbook: XLSX.WorkBook;
  if (ext === "json") {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    const ws = XLSX.utils.json_to_sheet(rows);
    workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, ws, "Sheet1");
  } else {
    const buf = await file.arrayBuffer();
    workbook = XLSX.read(buf, { type: "array" });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("The uploaded spreadsheet has no sheets.");
  }
  const sheet = workbook.Sheets[firstSheetName];

  if (target === "csv") {
    const csv = XLSX.utils.sheet_to_csv(sheet);
    return {
      blob: new Blob([csv], { type: "text/csv;charset=utf-8" }),
      downloadName: `${base}.csv`,
      previewText: csv.slice(0, 2000),
    };
  }

  if (target === "json") {
    const jsonRows = XLSX.utils.sheet_to_json(sheet);
    const pretty = JSON.stringify(jsonRows, null, 2);
    return {
      blob: new Blob([pretty], { type: "application/json;charset=utf-8" }),
      downloadName: `${base}.json`,
      previewText: pretty.slice(0, 2000),
    };
  }

  if (target === "xlsx") {
    const outArray = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    return {
      blob: new Blob([outArray], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      downloadName: `${base}.xlsx`,
    };
  }

  // PDF tabular summary
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
  const textTable = rows
    .slice(0, 250)
    .map((row) => (Array.isArray(row) ? row.map((c) => String(c ?? "")).join("  |  ") : String(row)))
    .join("\n");
  const pdfBlob = await convertTextToPdfBlob(base, textTable || "Empty sheet");
  return {
    blob: pdfBlob,
    downloadName: `${base}.pdf`,
    previewText: textTable.slice(0, 1500),
  };
}

export async function convertImageFormats(
  files: File[],
  target: "png" | "jpg" | "webp" | "pdf",
  quality = 0.9
): Promise<{ blob: Blob; downloadName: string }> {
  if (target === "pdf") {
    const pdfBlob = await convertImagesToPdf(files, "a4");
    const name = files.length === 1 ? `${stripExtension(files[0].name)}.pdf` : "converted_images.pdf";
    return { blob: pdfBlob, downloadName: name };
  }

  const mimeMap = {
    png: "image/png",
    jpg: "image/jpeg",
    webp: "image/webp",
  } as const;

  const convertOne = (file: File): Promise<{ blob: Blob; name: string }> => {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error("Canvas context unavailable"));
          return;
        }
        if (target === "jpg") {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              reject(new Error(`Failed to encode ${file.name}`));
              return;
            }
            resolve({
              blob,
              name: `${stripExtension(file.name)}.${target}`,
            });
          },
          mimeMap[target],
          quality
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Could not load image ${file.name}`));
      };
      img.src = url;
    });
  };

  if (files.length === 1) {
    const result = await convertOne(files[0]);
    return { blob: result.blob, downloadName: result.name };
  }

  const zip = new JSZip();
  for (const f of files) {
    const res = await convertOne(f);
    zip.file(res.name, res.blob);
  }
  const zipBlob = await zip.generateAsync({ type: "blob" });
  return { blob: zipBlob, downloadName: `converted_images_${target}.zip` };
}

export async function extractPdfViaServer(
  file: File,
  targetFormat: string
): Promise<{ blob: Blob; downloadName: string; previewText: string }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("targetFormat", targetFormat);

  const response = await fetch("/api/convert/pdf-extract", {
    method: "POST",
    body: formData,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || "Server PDF extraction failed.");
  }

  const binaryString = atob(data.base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  return {
    blob: new Blob([bytes], { type: data.mimeType }),
    downloadName: data.filename,
    previewText: data.content,
  };
}

export async function exportDocxViaServer(title: string, content: string): Promise<Blob> {
  const response = await fetch("/api/convert/export-docx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, content }),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData?.error || "Word export failed.");
  }

  return await response.blob();
}
