import type { ConverterToolDef } from "../types/converter";

export const CONVERTER_TOOLS: ConverterToolDef[] = [
  {
    id: "pdf-to-word",
    title: "PDF to Word",
    shortDesc: "Extract text, headings, and structure from PDFs into an editable Word document.",
    category: "pdf",
    acceptExtensions: [".pdf"],
    acceptMime: "application/pdf,.pdf",
    multiple: false,
    defaultTarget: "docx",
    availableTargets: [
      { value: "docx", label: "Word (.docx)" },
      { value: "md", label: "Markdown (.md)" },
      { value: "txt", label: "Plain Text (.txt)" },
      { value: "html", label: "HTML (.html)" },
      { value: "json", label: "Structured JSON (.json)" },
    ],
  },
  {
    id: "word-to-pdf",
    title: "Word to PDF",
    shortDesc: "Convert .docx documents into clean, paginated PDF files or plain text.",
    category: "pdf",
    acceptExtensions: [".docx"],
    acceptMime: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    multiple: false,
    defaultTarget: "pdf",
    availableTargets: [
      { value: "pdf", label: "PDF Document (.pdf)" },
      { value: "txt", label: "Plain Text (.txt)" },
      { value: "html", label: "HTML Page (.html)" },
    ],
  },
  {
    id: "images-to-pdf",
    title: "Images to PDF",
    shortDesc: "Combine JPG, PNG, and WebP images into a single ordered PDF file.",
    category: "pdf",
    acceptExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    acceptMime: "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
    multiple: true,
    defaultTarget: "pdf",
    availableTargets: [{ value: "pdf", label: "Combined PDF (.pdf)" }],
  },
  {
    id: "merge-pdf",
    title: "Merge PDF",
    shortDesc: "Join multiple PDF documents together in your chosen page order.",
    category: "pdf",
    acceptExtensions: [".pdf"],
    acceptMime: "application/pdf,.pdf",
    multiple: true,
    defaultTarget: "pdf",
    availableTargets: [{ value: "pdf", label: "Merged PDF (.pdf)" }],
  },
  {
    id: "split-pdf",
    title: "Split PDF",
    shortDesc: "Extract specific page ranges or split every page into separate files.",
    category: "pdf",
    acceptExtensions: [".pdf"],
    acceptMime: "application/pdf,.pdf",
    multiple: false,
    defaultTarget: "split",
    availableTargets: [
      { value: "split", label: "All Pages (.zip)" },
      { value: "range", label: "Page Range (.pdf)" },
    ],
  },
  {
    id: "compress-pdf",
    title: "Optimize PDF",
    shortDesc: "Rebuild object streams and strip redundant metadata for smaller PDFs.",
    category: "pdf",
    acceptExtensions: [".pdf"],
    acceptMime: "application/pdf,.pdf",
    multiple: false,
    defaultTarget: "pdf",
    availableTargets: [{ value: "pdf", label: "Optimized PDF (.pdf)" }],
  },
  {
    id: "pdf-to-text",
    title: "PDF Text & OCR",
    shortDesc: "Read scanned or native PDFs into clean Markdown, Text, or JSON.",
    category: "document",
    acceptExtensions: [".pdf"],
    acceptMime: "application/pdf,.pdf",
    multiple: false,
    defaultTarget: "txt",
    availableTargets: [
      { value: "txt", label: "Plain Text (.txt)" },
      { value: "md", label: "Markdown (.md)" },
      { value: "json", label: "JSON (.json)" },
    ],
  },
  {
    id: "text-to-pdf",
    title: "Text & MD to PDF",
    shortDesc: "Turn TXT, Markdown, or JSON notes into formatted PDF or Word files.",
    category: "document",
    acceptExtensions: [".txt", ".md", ".markdown", ".json"],
    acceptMime: ".txt,.md,.markdown,.json,text/plain,text/markdown,application/json",
    multiple: false,
    defaultTarget: "pdf",
    availableTargets: [
      { value: "pdf", label: "PDF Document (.pdf)" },
      { value: "docx", label: "Word (.docx)" },
      { value: "html", label: "HTML (.html)" },
    ],
  },
  {
    id: "spreadsheet",
    title: "Excel & CSV",
    shortDesc: "Convert between XLSX spreadsheets, CSV tables, JSON arrays, and PDF.",
    category: "document",
    acceptExtensions: [".xlsx", ".xls", ".csv", ".json"],
    acceptMime:
      ".xlsx,.xls,.csv,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    multiple: false,
    defaultTarget: "csv",
    availableTargets: [
      { value: "csv", label: "CSV (.csv)" },
      { value: "xlsx", label: "Excel (.xlsx)" },
      { value: "json", label: "JSON (.json)" },
      { value: "pdf", label: "Table PDF (.pdf)" },
    ],
  },
  {
    id: "image-convert",
    title: "Image Converter",
    shortDesc: "Batch convert PNG, JPG, and WebP images with custom quality control.",
    category: "image",
    acceptExtensions: [".png", ".jpg", ".jpeg", ".webp"],
    acceptMime: "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp",
    multiple: true,
    defaultTarget: "webp",
    availableTargets: [
      { value: "webp", label: "WebP (.webp)" },
      { value: "png", label: "PNG (.png)" },
      { value: "jpg", label: "JPEG (.jpg)" },
      { value: "pdf", label: "PDF (.pdf)" },
    ],
  },
  {
    id: "audio-to-text",
    title: "Audio to Text",
    shortDesc: "Transcribe MP3, WAV, M4A, or live mic recordings to Text, SRT, Word, or PDF.",
    category: "audio",
    acceptExtensions: [".mp3", ".wav", ".m4a", ".webm", ".ogg", ".aac", ".flac"],
    acceptMime: "audio/*,.mp3,.wav,.m4a,.webm,.ogg,.aac,.flac",
    multiple: false,
    defaultTarget: "txt",
    availableTargets: [
      { value: "txt", label: "Transcript (.txt)" },
      { value: "srt", label: "Subtitles (.srt)" },
      { value: "docx", label: "Word (.docx)" },
      { value: "pdf", label: "PDF (.pdf)" },
    ],
  },
];

export function detectToolForFiles(files: File[]): ConverterToolDef | null {
  if (files.length === 0) return null;
  const firstExt = `.${(files[0].name.split(".").pop() || "").toLowerCase()}`;

  if ([".mp3", ".wav", ".m4a", ".webm", ".ogg", ".aac", ".flac"].includes(firstExt) || files[0].type.startsWith("audio/")) {
    return CONVERTER_TOOLS.find((t) => t.id === "audio-to-text") ?? null;
  }
  if (firstExt === ".pdf") {
    if (files.length > 1) return CONVERTER_TOOLS.find((t) => t.id === "merge-pdf") ?? null;
    return CONVERTER_TOOLS.find((t) => t.id === "pdf-to-word") ?? null;
  }
  if (firstExt === ".docx") {
    return CONVERTER_TOOLS.find((t) => t.id === "word-to-pdf") ?? null;
  }
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(firstExt)) {
    return CONVERTER_TOOLS.find((t) => t.id === "images-to-pdf") ?? null;
  }
  if ([".xlsx", ".xls", ".csv"].includes(firstExt)) {
    return CONVERTER_TOOLS.find((t) => t.id === "spreadsheet") ?? null;
  }
  if ([".txt", ".md", ".markdown", ".json"].includes(firstExt)) {
    return CONVERTER_TOOLS.find((t) => t.id === "text-to-pdf") ?? null;
  }
  return null;
}
