import { Download, Trash2, ArrowRight } from "lucide-react";
import type { ConversionJob } from "../types/converter";
import { formatBytes, triggerBlobDownload } from "../utils/fileConverters";

interface RecentJobsListProps {
  jobs: ConversionJob[];
  onRemoveJob: (id: string) => void;
  onClearAll: () => void;
  onFocusWorkbench: () => void;
}

export function RecentJobsList({
  jobs,
  onRemoveJob,
  onClearAll,
  onFocusWorkbench,
}: RecentJobsListProps) {
  return (
    <section id="recent-jobs" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Recent Conversions
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Session outputs remain ready for instant re-download until you close or clear this session.
          </p>
        </div>

        {jobs.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="self-start sm:self-auto rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Clear History
          </button>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <p className="font-display text-base font-semibold text-slate-900">
            No completed jobs yet
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Convert a PDF, document, image, spreadsheet, or audio recording above and it will appear here.
          </p>
          <button
            type="button"
            onClick={onFocusWorkbench}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Start a Conversion
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">File Name</th>
                <th className="px-4 py-3">Conversion</th>
                <th className="px-4 py-3 text-right">Input Size</th>
                <th className="px-4 py-3 text-right">Output Size</th>
                <th className="px-4 py-3 text-right">Time</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-900 max-w-xs truncate">
                    {job.downloadName}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {job.sourceFormat} → {job.targetFormat}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatBytes(job.sourceSizeBytes)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                    {formatBytes(job.outputSizeBytes)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {job.durationMs >= 1000
                      ? `${(job.durationMs / 1000).toFixed(1)} s`
                      : `${job.durationMs} ms`}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => triggerBlobDownload(job.blob, job.downloadName)}
                        className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${job.downloadName}`}
                        onClick={() => onRemoveJob(job.id)}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
