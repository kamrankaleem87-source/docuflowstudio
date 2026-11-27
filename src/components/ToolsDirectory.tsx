import {
  AudioLines,
  FileArchive,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Layers,
  Scissors,
  ArrowRight,
} from "lucide-react";
import { useState } from "react";
import { CONVERTER_TOOLS } from "../data/toolsCatalog";
import type { ConverterToolDef, ToolCategory, ToolId } from "../types/converter";

interface ToolsDirectoryProps {
  activeToolId: ToolId;
  onSelectTool: (tool: ConverterToolDef) => void;
}

const CATEGORY_TABS: Array<{ id: ToolCategory; label: string }> = [
  { id: "all", label: "All Tools" },
  { id: "pdf", label: "PDF Tools" },
  { id: "document", label: "Docs & Data" },
  { id: "image", label: "Images" },
  { id: "audio", label: "Audio & Voice" },
];

function getToolIcon(id: ToolId) {
  switch (id) {
    case "pdf-to-word":
    case "word-to-pdf":
    case "pdf-to-text":
      return <FileText className="h-5 w-5" />;
    case "images-to-pdf":
    case "image-convert":
      return <FileImage className="h-5 w-5" />;
    case "merge-pdf":
      return <Layers className="h-5 w-5" />;
    case "split-pdf":
      return <Scissors className="h-5 w-5" />;
    case "compress-pdf":
      return <FileArchive className="h-5 w-5" />;
    case "text-to-pdf":
      return <FileCode className="h-5 w-5" />;
    case "spreadsheet":
      return <FileSpreadsheet className="h-5 w-5" />;
    case "audio-to-text":
      return <AudioLines className="h-5 w-5" />;
    default:
      return <FileText className="h-5 w-5" />;
  }
}

export function ToolsDirectory({ activeToolId, onSelectTool }: ToolsDirectoryProps) {
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory>("all");

  const filteredTools =
    selectedCategory === "all"
      ? CONVERTER_TOOLS
      : CONVERTER_TOOLS.filter((tool) => tool.category === selectedCategory);

  return (
    <section id="all-tools" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Complete Conversion Toolkit
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 max-w-xl">
            Choose any tool below to configure the workbench automatically. Convert PDFs, office documents, images, spreadsheets, or transcribe audio into text.
          </p>
        </div>

        {/* Interactive category filter buttons */}
        <div
          role="tablist"
          aria-label="Filter conversion tools"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 self-start sm:self-auto"
        >
          {CATEGORY_TABS.map((tab) => {
            const isActive = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedCategory(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredTools.map((tool) => {
          const isSelected = activeToolId === tool.id;
          const isAudio = tool.category === "audio";
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool)}
              className={`group flex flex-col justify-between rounded-xl border p-5 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 ${
                isSelected
                  ? "border-rose-600 bg-rose-50/40"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                      isAudio
                        ? "bg-slate-900 text-white"
                        : isSelected
                          ? "bg-rose-600 text-white"
                          : "bg-rose-50 text-rose-600"
                    }`}
                  >
                    {getToolIcon(tool.id)}
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-700" />
                </div>

                <h3 className="mt-4 font-display text-base font-semibold text-slate-900">
                  {tool.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {tool.shortDesc}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2 text-xs font-mono text-slate-500 truncate">
                <span>
                  {tool.acceptExtensions
                    .slice(0, 4)
                    .map((ext) => ext.replace(".", "").toUpperCase())
                    .join(" · ")}
                </span>
                <span aria-hidden="true">/</span>
                <span>
                  {tool.availableTargets.map((t) => t.value.toUpperCase()).join(" · ")}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
