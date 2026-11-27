import {
  AlertCircle,
  AudioLines,
  Check,
  Copy,
  Download,
  FileAudio,
  FileText,
  Loader2,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ConversionJob, TranscriptionMode, TranscriptionResult } from "../types/converter";
import {
  convertTextToPdfBlob,
  exportDocxViaServer,
  formatBytes,
  stripExtension,
  triggerBlobDownload,
} from "../utils/fileConverters";

interface AudioToTextStudioProps {
  incomingAudioFile: File | null;
  onConsumeIncomingAudio: () => void;
  onJobCompleted: (job: ConversionJob) => void;
}

const LANGUAGES = [
  "auto",
  "English",
  "Urdu",
  "Hindi",
  "Arabic",
  "Spanish",
  "French",
  "German",
  "Chinese",
];

const MODES: Array<{ value: TranscriptionMode; label: string }> = [
  { value: "clean", label: "Clean Punctuated" },
  { value: "verbatim", label: "Verbatim Word-for-Word" },
  { value: "timestamps", label: "Timestamps & Speakers" },
  { value: "summary", label: "Transcript + Summary" },
];

export function AudioToTextStudio({
  incomingAudioFile,
  onConsumeIncomingAudio,
  onJobCompleted,
}: AudioToTextStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const [inputTab, setInputTab] = useState<"upload" | "record">("upload");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Recording states
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  // Transcription options & state
  const [language, setLanguage] = useState("auto");
  const [mode, setMode] = useState<TranscriptionMode>("clean");
  const [translateTo, setTranslateTo] = useState("original");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<TranscriptionResult | null>(null);
  const [editableText, setEditableText] = useState("");
  const [copied, setCopied] = useState(false);

  const loadAudioFile = (file: File) => {
    const ext = `.${(file.name.split(".").pop() || "").toLowerCase()}`;
    const validExts = [".mp3", ".wav", ".m4a", ".webm", ".ogg", ".aac", ".flac", ".opus"];
    const isAudioMime = file.type.startsWith("audio/") || file.type === "video/webm";
    if (!isAudioMime && !validExts.includes(ext)) {
      setErrorMsg("Unsupported file type. Please upload MP3, WAV, M4A, WebM, OGG, AAC, or FLAC audio.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("Audio file exceeds the 15 MB upload limit.");
      return;
    }

    setErrorMsg(null);
    setResult(null);
    setEditableText("");
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    const url = URL.createObjectURL(file);
    setAudioFile(file);
    setAudioUrl(url);
    setAudioDurationSec(null);
  };

  useEffect(() => {
    if (incomingAudioFile) {
      setInputTab("upload");
      loadAudioFile(incomingAudioFile);
      onConsumeIncomingAudio();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingAudioFile]);

  const stopVisualizationAndStream = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopVisualizationAndStream();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawWaveform = (analyser: AnalyserNode) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const renderFrame = () => {
      analyser.getByteFrequencyData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barCount = 40;
      const step = Math.max(1, Math.floor(bufferLength / barCount));
      const barWidth = (canvas.width - (barCount - 1) * 4) / barCount;

      for (let i = 0; i < barCount; i++) {
        const val = dataArray[i * step] || 0;
        const barHeight = Math.max(4, (val / 255) * (canvas.height - 8));
        const x = i * (barWidth + 4);
        const y = (canvas.height - barHeight) / 2;
        ctx.fillStyle = val > 140 ? "#e11d48" : "#334155";
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }
      rafRef.current = requestAnimationFrame(renderFrame);
    };
    renderFrame();
  };

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blobType = recorder.mimeType || "audio/webm";
        const recordedBlob = new Blob(audioChunksRef.current, { type: blobType });
        stopVisualizationAndStream();
        setIsRecording(false);
        setIsPaused(false);
        if (recordedBlob.size === 0) {
          setErrorMsg("No audio was captured. Please check your microphone and try again.");
          return;
        }
        const ext = blobType.includes("mp4") ? "m4a" : "webm";
        const recordedFile = new File(
          [recordedBlob],
          `voice_recording_${new Date().toISOString().slice(11, 19).replace(/:/g, "-")}.${ext}`,
          { type: blobType }
        );
        loadAudioFile(recordedFile);
      };

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setIsPaused(false);
      setRecordSeconds(0);

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);

      requestAnimationFrame(() => drawWaveform(analyser));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : "Could not access microphone. Please allow microphone permission."
      );
      stopVisualizationAndStream();
    }
  };

  const togglePauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      setIsPaused(true);
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else if (rec.state === "paused") {
      rec.resume();
      setIsPaused(false);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleTranscribe = async () => {
    if (!audioFile) {
      setErrorMsg("Please upload an audio file or record from your microphone first.");
      return;
    }

    setIsTranscribing(true);
    setErrorMsg(null);
    const startTime = performance.now();

    try {
      const formData = new FormData();
      formData.append("audio", audioFile);
      formData.append("mode", mode);
      formData.append("language", language);
      formData.append("translateTo", translateTo);

      const response = await fetch("/api/audio/transcribe", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Audio transcription failed.");
      }

      const typed = data as TranscriptionResult;
      setResult(typed);
      const primaryText = typed.translatedText || typed.transcript;
      setEditableText(primaryText);

      const durationMs = Math.max(1, Math.round(performance.now() - startTime));
      const txtBlob = new Blob([primaryText], { type: "text/plain;charset=utf-8" });
      onJobCompleted({
        id: `audio-${Date.now()}`,
        fileName: audioFile.name,
        sourceFormat: (audioFile.name.split(".").pop() || "AUDIO").toUpperCase(),
        targetFormat: "TXT",
        sourceSizeBytes: audioFile.size,
        outputSizeBytes: txtBlob.size,
        durationMs,
        createdAt: Date.now(),
        downloadName: `${stripExtension(audioFile.name)}_transcript.txt`,
        blob: txtBlob,
        previewText: primaryText,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to transcribe audio.");
    } finally {
      setIsTranscribing(false);
    }
  };

  const baseName = audioFile ? stripExtension(audioFile.name) : "audio_transcript";

  const handleCopy = async () => {
    if (!editableText.trim()) return;
    await navigator.clipboard.writeText(editableText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadText = (ext: "txt" | "md" | "srt") => {
    if (!editableText.trim()) return;
    let content = editableText;
    let mime = "text/plain;charset=utf-8";

    if (ext === "md") {
      content = `# Transcript: ${baseName}\n\n${editableText}${
        result?.summary ? `\n\n## Summary & Key Points\n\n${result.summary}` : ""
      }`;
      mime = "text/markdown;charset=utf-8";
    } else if (ext === "srt") {
      content = result?.srt || editableText;
    }

    const blob = new Blob([content], { type: mime });
    triggerBlobDownload(blob, `${baseName}.${ext}`);
  };

  const handleExportDocx = async () => {
    if (!editableText.trim()) return;
    setIsExportingDocx(true);
    setErrorMsg(null);
    try {
      const fullContent = result?.summary
        ? `${editableText}\n\n# Summary & Key Points\n${result.summary}`
        : editableText;
      const blob = await exportDocxViaServer(baseName.replace(/[_-]+/g, " "), fullContent);
      triggerBlobDownload(blob, `${baseName}_transcript.docx`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Word export failed.");
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleExportPdf = async () => {
    if (!editableText.trim()) return;
    setIsExportingPdf(true);
    setErrorMsg(null);
    try {
      const fullContent = result?.summary
        ? `${editableText}\n\n# Summary & Key Points\n${result.summary}`
        : editableText;
      const blob = await convertTextToPdfBlob(baseName.replace(/[_-]+/g, " "), fullContent);
      triggerBlobDownload(blob, `${baseName}_transcript.pdf`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "PDF export failed.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const wordCount = editableText.trim() ? editableText.trim().split(/\s+/).length : 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 shadow-xs">
      {/* Input Source Switcher */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Audio to Text Converter
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Upload audio files or record live speech, then export as TXT, SRT subtitles, Word, or PDF.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              if (isRecording) stopRecording();
              setInputTab("upload");
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              inputTab === "upload"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Audio
          </button>
          <button
            type="button"
            onClick={() => setInputTab("record")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              inputTab === "record"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            Record Mic
          </button>
        </div>
      </div>

      {/* Upload or Record Area */}
      {inputTab === "upload" ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) loadAudioFile(dropped);
          }}
          className={`mt-6 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
            isDragging
              ? "border-rose-600 bg-rose-50/70"
              : "border-slate-300 bg-slate-50/70 hover:border-slate-400"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg,.aac,.flac"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadAudioFile(f);
              e.target.value = "";
            }}
            className="sr-only"
            aria-label="Upload audio file"
          />

          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
            <AudioLines className="h-5 w-5" />
          </div>
          <p className="mt-4 font-display text-lg font-semibold text-slate-900">
            Drop an audio file to transcribe
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Supports MP3, WAV, M4A, WebM, OGG, AAC, and FLAC up to 15 MB.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <FileAudio className="h-4 w-4" />
            Select Audio File
          </button>
        </div>
      ) : (
        <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/80 px-6 py-8 text-center">
          <canvas
            ref={canvasRef}
            width={420}
            height={68}
            className="h-16 w-full max-w-md rounded-lg bg-white border border-slate-200"
          />
          <p className="mt-3 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatDuration(recordSeconds)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isRecording
              ? isPaused
                ? "Recording paused"
                : "Listening through microphone"
              : "Click Start Recording to capture voice directly"}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={() => void startRecording()}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 transition-colors cursor-pointer"
              >
                <Mic className="h-4 w-4" />
                Start Recording
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={togglePauseRecording}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  {isPaused ? "Resume" : "Pause"}
                </button>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop & Load Audio
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Loaded Audio Bar */}
      {audioFile && audioUrl && (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{audioFile.name}</p>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {(audioFile.name.split(".").pop() || "AUDIO").toUpperCase()}
                {" · "}
                {formatBytes(audioFile.size)}
                {audioDurationSec !== null ? ` · ${formatDuration(audioDurationSec)}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (audioUrl) URL.revokeObjectURL(audioUrl);
                setAudioFile(null);
                setAudioUrl(null);
                setResult(null);
                setEditableText("");
              }}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
          <audio
            controls
            src={audioUrl}
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur)) setAudioDurationSec(dur);
            }}
            className="mt-3 w-full h-10"
          />
        </div>
      )}

      {/* Transcription Controls */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4 items-end border-t border-slate-200 pt-5">
        <div>
          <label htmlFor="audio-lang-select" className="block text-xs font-medium text-slate-600">
            Spoken Language
          </label>
          <select
            id="audio-lang-select"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang === "auto" ? "Auto-Detect Language" : lang}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="audio-mode-select" className="block text-xs font-medium text-slate-600">
            Transcript Style
          </label>
          <select
            id="audio-mode-select"
            value={mode}
            onChange={(e) => setMode(e.target.value as TranscriptionMode)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="audio-translate-select" className="block text-xs font-medium text-slate-600">
            Translate Output
          </label>
          <select
            id="audio-translate-select"
            value={translateTo}
            onChange={(e) => setTranslateTo(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="original">Keep Original Language</option>
            <option value="English">Translate to English</option>
            <option value="Urdu">Translate to Urdu</option>
            <option value="Hindi">Translate to Hindi</option>
            <option value="Arabic">Translate to Arabic</option>
            <option value="Spanish">Translate to Spanish</option>
            <option value="French">Translate to French</option>
          </select>
        </div>

        <button
          type="button"
          disabled={!audioFile || isTranscribing}
          onClick={() => void handleTranscribe()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isTranscribing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Transcribing...
            </>
          ) : (
            <>Convert Audio to Text</>
          )}
        </button>
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Editable Transcript & Export Panel */}
      {(result || editableText) && (
        <div className="mt-6 border-t border-slate-200 pt-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Transcript Editor
              </h3>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {wordCount} words · {editableText.length} characters
                {result?.translatedText ? ` · Translated to ${translateTo}` : ""}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied Transcript" : "Copy Text"}
            </button>
          </div>

          <textarea
            value={editableText}
            onChange={(e) => setEditableText(e.target.value)}
            rows={8}
            aria-label="Editable audio transcript"
            className="mt-3 w-full rounded-xl border border-slate-300 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-900 focus:border-rose-600 focus:bg-white focus:outline-none"
          />

          {result?.summary && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="font-display text-sm font-semibold text-slate-900">
                Summary & Key Takeaways
              </p>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
                {result.summary}
              </pre>
            </div>
          )}

          {/* Export Format Buttons */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-slate-500 mr-1">Export Transcript:</span>
            <button
              type="button"
              onClick={() => handleDownloadText("txt")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              TXT
            </button>
            <button
              type="button"
              onClick={() => handleDownloadText("srt")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              SRT Subtitles
            </button>
            <button
              type="button"
              onClick={() => handleDownloadText("md")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Markdown
            </button>
            <button
              type="button"
              disabled={isExportingDocx}
              onClick={() => void handleExportDocx()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {isExportingDocx ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              Word (.docx)
            </button>
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              PDF (.pdf)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
