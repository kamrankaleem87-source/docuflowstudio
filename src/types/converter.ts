export type ToolCategory = "all" | "pdf" | "document" | "image" | "audio";

export type WorkbenchMode = "files" | "audio";

export type ToolId =
  | "auto"
  | "pdf-to-word"
  | "word-to-pdf"
  | "images-to-pdf"
  | "merge-pdf"
  | "split-pdf"
  | "compress-pdf"
  | "pdf-to-text"
  | "text-to-pdf"
  | "spreadsheet"
  | "image-convert"
  | "audio-to-text";

export interface ConverterToolDef {
  id: ToolId;
  title: string;
  shortDesc: string;
  category: Exclude<ToolCategory, "all">;
  acceptExtensions: string[];
  acceptMime: string;
  multiple: boolean;
  defaultTarget: string;
  availableTargets: Array<{ value: string; label: string }>;
  badgeText?: string;
}

export interface ConversionJob {
  id: string;
  fileName: string;
  sourceFormat: string;
  targetFormat: string;
  sourceSizeBytes: number;
  outputSizeBytes: number;
  durationMs: number;
  createdAt: number;
  downloadName: string;
  blob: Blob;
  previewText?: string;
}

export type TranscriptionMode = "clean" | "verbatim" | "timestamps" | "summary";

export interface TranscriptionResult {
  transcript: string;
  summary: string | null;
  translatedText: string | null;
  srt: string;
  detectedMimeType: string;
}
