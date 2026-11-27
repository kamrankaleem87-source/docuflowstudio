import { Menu, X } from "lucide-react";
import { useState } from "react";
import type { WorkbenchMode } from "../types/converter";

interface HeaderProps {
  onSelectMode: (mode: WorkbenchMode) => void;
  onJumpToSection: (sectionId: string) => void;
}

export function Header({ onSelectMode, onJumpToSection }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavClick = (sectionId: string, mode?: WorkbenchMode) => {
    if (mode) {
      onSelectMode(mode);
    }
    onJumpToSection(sectionId);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-element Brand Wordmark */}
        <a
          href="#workbench"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick("workbench");
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 rounded"
        >
          DocuFlow Studio
        </a>

        {/* Zone 2: 4 single-line nav links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          <a
            href="#workbench"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick("workbench", "files");
            }}
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            File Converter
          </a>
          <a
            href="#workbench"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick("workbench", "audio");
            }}
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Audio to Text
          </a>
          <a
            href="#all-tools"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick("all-tools");
            }}
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            All Tools
          </a>
          <a
            href="#recent-jobs"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick("recent-jobs");
            }}
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Recent Jobs
          </a>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick("workbench")}
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 cursor-pointer"
          >
            Quick Convert
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex md:hidden items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-2 text-sm font-medium text-slate-700">
            <button
              type="button"
              onClick={() => handleNavClick("workbench", "files")}
              className="rounded-lg px-3 py-2 text-left hover:bg-slate-100 cursor-pointer"
            >
              File Converter
            </button>
            <button
              type="button"
              onClick={() => handleNavClick("workbench", "audio")}
              className="rounded-lg px-3 py-2 text-left hover:bg-slate-100 cursor-pointer"
            >
              Audio to Text
            </button>
            <button
              type="button"
              onClick={() => handleNavClick("all-tools")}
              className="rounded-lg px-3 py-2 text-left hover:bg-slate-100 cursor-pointer"
            >
              All Tools
            </button>
            <button
              type="button"
              onClick={() => handleNavClick("recent-jobs")}
              className="rounded-lg px-3 py-2 text-left hover:bg-slate-100 cursor-pointer"
            >
              Recent Jobs
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
