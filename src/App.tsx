import { AudioLines, FileStack } from "lucide-react";
import { useState } from "react";
import { AudioToTextStudio } from "./components/AudioToTextStudio";
import { FileConverterWorkbench } from "./components/FileConverterWorkbench";
import { Header } from "./components/Header";
import { RecentJobsList } from "./components/RecentJobsList";
import { ToolsDirectory } from "./components/ToolsDirectory";
import type { ConversionJob, ConverterToolDef, ToolId, WorkbenchMode } from "./types/converter";

export default function App() {
  const [workbenchMode, setWorkbenchMode] = useState<WorkbenchMode>("files");
  const [selectedToolId, setSelectedToolId] = useState<ToolId>("pdf-to-word");
  const [incomingAudioFile, setIncomingAudioFile] = useState<File | null>(null);
  const [jobs, setJobs] = useState<ConversionJob[]>([]);

  const jumpToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleSelectToolFromDirectory = (tool: ConverterToolDef) => {
    if (tool.id === "audio-to-text") {
      setWorkbenchMode("audio");
      setSelectedToolId("audio-to-text");
    } else {
      setWorkbenchMode("files");
      setSelectedToolId(tool.id);
    }
    jumpToSection("workbench");
  };

  const handleRouteAudioFile = (file: File) => {
    setIncomingAudioFile(file);
    setSelectedToolId("audio-to-text");
    setWorkbenchMode("audio");
  };

  const handleJobCompleted = (job: ConversionJob) => {
    setJobs((prev) => [job, ...prev].slice(0, 25));
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        onSelectMode={(mode) => setWorkbenchMode(mode)}
        onJumpToSection={jumpToSection}
      />

      <main className="flex-1">
        {/* Hero & Active Workbench */}
        <section
          id="workbench"
          className="border-b border-slate-200 bg-white pt-10 pb-14 sm:pt-14 sm:pb-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-3xl text-center">
              <h1
                className="font-display font-bold tracking-tight text-slate-900 text-balance"
                style={{ fontSize: "clamp(2rem, 3.8vw, 3.15rem)", lineHeight: 1.12 }}
              >
                Convert PDFs, Documents, and Audio to Text in One Place
              </h1>
              <p className="mt-3.5 text-base text-slate-600 sm:text-lg leading-relaxed">
                Transform PDF, Word, Excel, and image files effortlessly, or transcribe MP3, WAV, and voice recordings into editable text, subtitles, Word, and PDF.
              </p>

              {/* Segmented Workspace Switcher */}
              <div
                role="tablist"
                aria-label="Workspace mode"
                className="mt-7 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={workbenchMode === "files"}
                  onClick={() => setWorkbenchMode("files")}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    workbenchMode === "files"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <FileStack className="h-4 w-4 text-rose-600" />
                  File & PDF Converter
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workbenchMode === "audio"}
                  onClick={() => setWorkbenchMode("audio")}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    workbenchMode === "audio"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <AudioLines className="h-4 w-4 text-rose-600" />
                  Audio to Text
                </button>
              </div>
            </div>

            <div className="mt-8">
              <div className={workbenchMode === "files" ? "block" : "hidden"}>
                <FileConverterWorkbench
                  selectedToolId={selectedToolId}
                  onChangeToolId={setSelectedToolId}
                  onJobCompleted={handleJobCompleted}
                  onRouteAudioFile={handleRouteAudioFile}
                />
              </div>
              <div className={workbenchMode === "audio" ? "block" : "hidden"}>
                <AudioToTextStudio
                  incomingAudioFile={incomingAudioFile}
                  onConsumeIncomingAudio={() => setIncomingAudioFile(null)}
                  onJobCompleted={handleJobCompleted}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Full Tools Directory */}
        <ToolsDirectory
          activeToolId={workbenchMode === "audio" ? "audio-to-text" : selectedToolId}
          onSelectTool={handleSelectToolFromDirectory}
        />

        {/* Recent Session Jobs */}
        <RecentJobsList
          jobs={jobs}
          onRemoveJob={(id) => setJobs((prev) => prev.filter((j) => j.id !== id))}
          onClearAll={() => setJobs([])}
          onFocusWorkbench={() => jumpToSection("workbench")}
        />

        {/* Workflow Summary */}
        <section className="border-t border-slate-200 bg-white py-12">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
              How DocuFlow Studio Works
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-3">
              <div className="border-t border-slate-200 pt-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  01. Drop Files or Record Audio
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Upload PDFs, Word docs, spreadsheets, images, or audio files directly—or capture voice straight from your microphone.
                </p>
              </div>
              <div className="border-t border-slate-200 pt-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  02. Choose Your Target Format
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Pick DOCX, PDF, CSV, XLSX, WebP, PNG, SRT subtitles, or clean multilingual transcripts with optional translation.
                </p>
              </div>
              <div className="border-t border-slate-200 pt-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  03. Download or Edit Immediately
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Client-side conversions finish locally in milliseconds, while OCR and speech transcription return editable exports in seconds.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-slate-50 py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span className="font-display text-sm font-bold text-slate-900">
            DocuFlow Studio
          </span>
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => {
                setWorkbenchMode("files");
                jumpToSection("workbench");
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              File Converter
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkbenchMode("audio");
                jumpToSection("workbench");
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              Audio to Text
            </button>
            <button
              type="button"
              onClick={() => jumpToSection("all-tools")}
              className="hover:text-slate-900 cursor-pointer"
            >
              All Tools
            </button>
            <span>© {new Date().getFullYear()} DocuFlow Studio</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
