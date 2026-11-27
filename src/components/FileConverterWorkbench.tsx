import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Check,
  Download,
  FilePlus2,
  FileText,
  Loader2,
  Trash2,
  Upload,
  AlertCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CONVERTER_TOOLS, detectToolForFiles } from "../data/toolsCatalog";
import type { ConversionJob, ConverterToolDef, ToolId } from "../types/converter";
import {
  compressPdfFile,
  convertDocxFile,
  convertImageFormats,
  convertImagesToPdf,
  convertSpreadsheetFile,
  convertTextToPdfBlob,
  exportDocxViaServer,
  extractPdfViaServer,
  formatBytes,
  getPdfPageCount,
  mergePdfFiles,
  splitPdfFile,
  stripExtension,
  triggerBlobDownload,
} from "../utils/fileConverters";

interface QueuedFile {
  id: string;
  file: File;
  pageCount?: number;
}

interface FileConverterWorkbenchProps {
  selectedToolId: ToolId;
  onChangeToolId: (toolId: ToolId) => void;
  onJobCompleted: (job: ConversionJob) => void;
  onRouteAudioFile: (file: File) => void;
}

const FILE_TOOLS = CONVERTER_TOOLS.filter((t) => t.id !== "audio-to-text");

export function FileConverterWorkbench({
  selectedToolId,
  onChangeToolId,
  onJobCompleted,
  onRouteAudioFile,
}: FileConverterWorkbenchProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [targetFormat, setTargetFormat] = useState<string>("docx");
  const [pageMode, setPageMode] = useState<"a4" | "letter" | "fit">("a4");
  const [splitRange, setSplitRange] = useState<string>("1-3");
  const [imageQuality, setImageQuality] = useState<number>(90);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<ConversionJob | null>(null);
  const [copiedPreview, setCopiedPreview] = useState(false);

  const activeTool: ConverterToolDef =
    FILE_TOOLS.find((t) => t.id === selectedToolId) ?? FILE_TOOLS[0];

  useEffect(() => {
    setTargetFormat(activeTool.defaultTarget);
    setErrorMsg(null);
    setLatestResult(null);
    setQueuedFiles((prev) =>
      prev.filter((item) => {
        const itemExt = `.${(item.file.name.split(".").pop() || "").toLowerCase()}`;
        return activeTool.acceptExtensions.includes(itemExt);
      })
    );
  }, [activeTool.id, activeTool.defaultTarget, activeTool.acceptExtensions]);

  const handleFilesAdded = async (incomingList: FileList | File[]) => {
    const incoming = Array.from(incomingList);
    if (incoming.length === 0) return;
    setErrorMsg(null);
    setLatestResult(null);

    // Check if an audio file was dropped into the file workbench -> route smoothly to Audio to Text
    const first = incoming[0];
    const ext = `.${(first.name.split(".").pop() || "").toLowerCase()}`;
    if (
      first.type.startsWith("audio/") ||
      first.type === "video/webm" ||
      [".mp3", ".wav", ".m4a", ".webm", ".ogg", ".flac", ".aac"].includes(ext)
    ) {
      onRouteAudioFile(first);
      return;
    }

    // Auto-detect matching tool if current tool doesn't accept the file or multiple PDFs are dropped
    let resolvedTool = activeTool;
    const allPdfs = incoming.every((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (incoming.length > 1 && allPdfs && activeTool.id !== "merge-pdf") {
      const mergeTool = FILE_TOOLS.find((t) => t.id === "merge-pdf");
      if (mergeTool) {
        resolvedTool = mergeTool;
        onChangeToolId("merge-pdf");
      }
    } else if (!activeTool.acceptExtensions.includes(ext)) {
      const detected = detectToolForFiles(incoming);
      if (detected && detected.id !== "audio-to-text") {
        resolvedTool = detected;
        onChangeToolId(detected.id);
      } else {
        setErrorMsg(
          `The selected tool (${activeTool.title}) expects ${activeTool.acceptExtensions.join(", ")} files.`
        );
        return;
      }
    }

    const enriched: QueuedFile[] = await Promise.all(
      incoming.map(async (f) => {
        let pageCount: number | undefined;
        if (f.name.toLowerCase().endsWith(".pdf")) {
          try {
            pageCount = await getPdfPageCount(f);
          } catch {
            pageCount = undefined;
          }
        }
        return {
          id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 8)}`,
          file: f,
          pageCount,
        };
      })
    );

    if (resolvedTool.multiple) {
      setQueuedFiles((prev) => [...prev, ...enriched]);
    } else {
      setQueuedFiles([enriched[0]]);
    }
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    setQueuedFiles((prev) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
  };

  const removeFile = (id: string) => {
    setQueuedFiles((prev) => prev.filter((item) => item.id !== id));
    setLatestResult(null);
    setErrorMsg(null);
  };

  const handleConvert = async () => {
    if (queuedFiles.length === 0) {
      setErrorMsg("Please select or drop at least one file first.");
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);
    setLatestResult(null);
    const startTime = performance.now();

    try {
      const files = queuedFiles.map((q) => q.file);
      const primary = files[0];
      const totalSourceBytes = files.reduce((acc, f) => acc + f.size, 0);
      const sourceExt = (primary.name.split(".").pop() || "FILE").toUpperCase();

      let outputBlob: Blob;
      let downloadName: string;
      let previewText: string | undefined;
      let outFormatLabel = targetFormat.toUpperCase();

      switch (activeTool.id) {
        case "pdf-to-word":
        case "pdf-to-text": {
          if (primary.size > 15 * 1024 * 1024) {
            throw new Error("PDF exceeds the 15 MB limit for server text/Word extraction.");
          }
          const res = await extractPdfViaServer(primary, targetFormat);
          outputBlob = res.blob;
          downloadName = res.downloadName;
          previewText = res.previewText;
          break;
        }
        case "word-to-pdf": {
          const res = await convertDocxFile(primary, targetFormat as "pdf" | "txt" | "html");
          outputBlob = res.blob;
          downloadName = res.downloadName;
          previewText = res.previewText;
          break;
        }
        case "images-to-pdf": {
          outputBlob = await convertImagesToPdf(files, pageMode);
          downloadName =
            files.length === 1
              ? `${stripExtension(primary.name)}.pdf`
              : "combined_images.pdf";
          outFormatLabel = "PDF";
          break;
        }
        case "merge-pdf": {
          if (files.length < 2) {
            throw new Error("Please add at least 2 PDF files to merge.");
          }
          outputBlob = await mergePdfFiles(files);
          downloadName = "merged_document.pdf";
          outFormatLabel = "PDF";
          break;
        }
        case "split-pdf": {
          const mode = targetFormat === "range" ? "range" : "split";
          const res = await splitPdfFile(primary, mode, splitRange);
          outputBlob = res.blob;
          downloadName = res.downloadName;
          previewText = res.pageSummary;
          outFormatLabel = mode === "range" ? "PDF" : "ZIP";
          break;
        }
        case "compress-pdf": {
          outputBlob = await compressPdfFile(primary);
          downloadName = `${stripExtension(primary.name)}_optimized.pdf`;
          outFormatLabel = "PDF";
          break;
        }
        case "text-to-pdf": {
          const rawText = await primary.text();
          const base = stripExtension(primary.name);
          if (targetFormat === "docx") {
            outputBlob = await exportDocxViaServer(base, rawText);
            downloadName = `${base}.docx`;
          } else if (targetFormat === "html") {
            const escaped = rawText
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;");
            const safeTitle = base
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;");
            const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${safeTitle}</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:48px auto;padding:0 24px;line-height:1.65;white-space:pre-wrap;}</style></head><body>${escaped}</body></html>`;
            outputBlob = new Blob([html], { type: "text/html" });
            downloadName = `${base}.html`;
          } else {
            outputBlob = await convertTextToPdfBlob(base, rawText);
            downloadName = `${base}.pdf`;
          }
          previewText = rawText.slice(0, 2500);
          break;
        }
        case "spreadsheet": {
          const res = await convertSpreadsheetFile(
            primary,
            targetFormat as "csv" | "xlsx" | "json" | "pdf"
          );
          outputBlob = res.blob;
          downloadName = res.downloadName;
          previewText = res.previewText;
          break;
        }
        case "image-convert": {
          const res = await convertImageFormats(
            files,
            targetFormat as "png" | "jpg" | "webp" | "pdf",
            imageQuality / 100
          );
          outputBlob = res.blob;
          downloadName = res.downloadName;
          break;
        }
        default:
          throw new Error("Unsupported tool configuration.");
      }

      const durationMs = Math.max(1, Math.round(performance.now() - startTime));
      const job: ConversionJob = {
        id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: files.length > 1 ? `${primary.name} (+${files.length - 1})` : primary.name,
        sourceFormat: sourceExt,
        targetFormat: outFormatLabel,
        sourceSizeBytes: totalSourceBytes,
        outputSizeBytes: outputBlob.size,
        durationMs,
        createdAt: Date.now(),
        downloadName,
        blob: outputBlob,
        previewText,
      };

      setLatestResult(job);
      onJobCompleted(job);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Conversion failed. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyPreview = async () => {
    if (!latestResult?.previewText) return;
    await navigator.clipboard.writeText(latestResult.previewText);
    setCopiedPreview(true);
    setTimeout(() => setCopiedPreview(false), 2000);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 shadow-xs">
      {/* Tool Selector Bar */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <label
            htmlFor="active-tool-select"
            className="block text-xs font-medium text-slate-500"
          >
            Selected Converter
          </label>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <select
              id="active-tool-select"
              value={activeTool.id}
              onChange={(e) => {
                onChangeToolId(e.target.value as ToolId);
                setQueuedFiles([]);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-display text-base font-semibold text-slate-900 focus:border-rose-600 focus:outline-none cursor-pointer"
            >
              {FILE_TOOLS.map((tool) => (
                <option key={tool.id} value={tool.id}>
                  {tool.title}
                </option>
              ))}
            </select>
            <span className="text-sm text-slate-600">{activeTool.shortDesc}</span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div>
            <label
              htmlFor="target-format-select"
              className="block text-xs font-medium text-slate-500"
            >
              Output Format
            </label>
            <select
              id="target-format-select"
              value={targetFormat}
              onChange={(e) => setTargetFormat(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-rose-600 focus:outline-none cursor-pointer"
            >
              {activeTool.availableTargets.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleFilesAdded(e.dataTransfer.files);
          }
        }}
        className={`mt-6 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
          isDragging
            ? "border-rose-600 bg-rose-50/70"
            : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple={activeTool.multiple}
          accept={activeTool.acceptMime}
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFilesAdded(e.target.files);
            }
            e.target.value = "";
          }}
          className="sr-only"
          aria-label="Choose files to convert"
        />

        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white border border-slate-200 text-rose-600 shadow-2xs">
          <Upload className="h-5 w-5" />
        </div>

        <p className="mt-4 font-display text-lg font-semibold text-slate-900">
          Drop your {activeTool.acceptExtensions.map((x) => x.replace(".", "").toUpperCase()).join(", ")} file
          {activeTool.multiple ? "s" : ""} here
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Or drop any PDF, Word, Image, Spreadsheet, or Audio file to auto-detect the converter.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="h-4 w-4" />
            Choose File{activeTool.multiple ? "s" : ""}
          </button>
          {queuedFiles.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQueuedFiles([]);
                setLatestResult(null);
                setErrorMsg(null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Clear Queue
            </button>
          )}
        </div>
      </div>

      {/* Queued Files List */}
      {queuedFiles.length > 0 && (
        <div className="mt-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 pb-2 border-b border-slate-200">
            <span>
              Queued Input ({queuedFiles.length} {queuedFiles.length === 1 ? "file" : "files"})
            </span>
            <span className="font-mono tabular-nums">
              Total {formatBytes(queuedFiles.reduce((sum, q) => sum + q.file.size, 0))}
            </span>
          </div>

          <ul className="divide-y divide-slate-200 border-b border-slate-200">
            {queuedFiles.map((item, idx) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-4 py-3 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="h-4 w-4 text-rose-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{item.file.name}</p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums">
                      {(item.file.name.split(".").pop() || "FILE").toUpperCase()}
                      {" · "}
                      {formatBytes(item.file.size)}
                      {typeof item.pageCount === "number"
                        ? ` · ${item.pageCount} ${item.pageCount === 1 ? "page" : "pages"}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {activeTool.multiple && queuedFiles.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Move file up"
                        disabled={idx === 0}
                        onClick={() => moveFile(idx, -1)}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move file down"
                        disabled={idx === queuedFiles.length - 1}
                        onClick={() => moveFile(idx, 1)}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${item.file.name}`}
                    onClick={() => removeFile(item.id)}
                    className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Tool-specific Conversion Options */}
      {queuedFiles.length > 0 && (
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            {activeTool.id === "images-to-pdf" && (
              <div>
                <label htmlFor="page-size-select" className="block text-xs font-medium text-slate-600">
                  PDF Page Size
                </label>
                <select
                  id="page-size-select"
                  value={pageMode}
                  onChange={(e) => setPageMode(e.target.value as "a4" | "letter" | "fit")}
                  className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="a4">A4 Standard</option>
                  <option value="letter">US Letter</option>
                  <option value="fit">Fit to Image</option>
                </select>
              </div>
            )}

            {activeTool.id === "split-pdf" && targetFormat === "range" && (
              <div>
                <label htmlFor="split-range-input" className="block text-xs font-medium text-slate-600">
                  Pages to Extract (e.g. 1-3, 5)
                </label>
                <input
                  id="split-range-input"
                  type="text"
                  value={splitRange}
                  onChange={(e) => setSplitRange(e.target.value)}
                  placeholder="1-3, 5"
                  className="mt-1 w-48 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
            )}

            {activeTool.id === "image-convert" && targetFormat !== "pdf" && (
              <div>
                <label htmlFor="image-quality-range" className="block text-xs font-medium text-slate-600">
                  Output Quality: <span className="font-mono tabular-nums">{imageQuality}%</span>
                </label>
                <input
                  id="image-quality-range"
                  type="range"
                  min={40}
                  max={100}
                  value={imageQuality}
                  onChange={(e) => setImageQuality(Number(e.target.value))}
                  className="mt-2 w-44 accent-rose-600"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void handleConvert()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isProcessing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Converting...
              </>
            ) : (
              <>Convert to {targetFormat.toUpperCase()}</>
            )}
          </button>
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Result Ready Panel */}
      {latestResult && (
        <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 mt-0.5 shrink-0" />
              <div>
                <p className="font-display text-base font-semibold text-slate-900">
                  Ready: {latestResult.downloadName}
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                  {latestResult.sourceFormat} to {latestResult.targetFormat}
                  {" · "}
                  {formatBytes(latestResult.sourceSizeBytes)} → {formatBytes(latestResult.outputSizeBytes)}
                  {" · "}
                  {latestResult.durationMs} ms
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {latestResult.previewText && (
                <button
                  type="button"
                  onClick={() => void handleCopyPreview()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copiedPreview ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPreview ? "Copied" : "Copy Text"}
                </button>
              )}
              <button
                type="button"
                onClick={() => triggerBlobDownload(latestResult.blob, latestResult.downloadName)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Download File
              </button>
            </div>
          </div>

          {latestResult.previewText && (
            <div className="mt-4 border-t border-emerald-200/80 pt-3">
              <p className="text-xs font-medium text-slate-600 mb-1.5">Extracted Output Preview</p>
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 font-sans text-xs leading-relaxed text-slate-800">
                {latestResult.previewText}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
