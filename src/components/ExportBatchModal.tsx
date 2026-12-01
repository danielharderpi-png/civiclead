import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileJson, FileSpreadsheet, FileText, X } from 'lucide-react';

interface ExportBatchModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExportBatchModal({ open, onClose }: ExportBatchModalProps) {
  const [scope, setScope] = useState<'enriched' | 'approved' | 'all'>('enriched');
  const [activeTab, setActiveTab] = useState<'csv' | 'json' | 'txt'>('csv');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [payload, setPayload] = useState<{
    count: number;
    json: string;
    csv: string;
    plainText: string;
  }>({ count: 0, json: '[]', csv: '', plainText: '' });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/export/batch?status=${scope}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setPayload({
            count: data.count || 0,
            json: data.json || '[]',
            csv: data.csv || '',
            plainText: data.plainText || '',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, scope]);

  if (!open) return null;

  const currentContent =
    activeTab === 'csv' ? payload.csv : activeTab === 'json' ? payload.json : payload.plainText;

  const currentFilename =
    activeTab === 'csv'
      ? 'outreach_batch.csv'
      : activeTab === 'json'
        ? 'outreach_batch.json'
        : 'outreach_batch.txt';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(currentContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-batch-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 id="export-batch-title" className="text-lg font-semibold text-slate-900">
              Export Leads &amp; Drafts
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Download your contacts and email drafts to use in spreadsheets or other tools.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close export modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Format Tabs & Scope */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('csv')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                activeTab === 'csv'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Spreadsheet (.csv)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('txt')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                activeTab === 'txt'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Plain Text (.txt)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('json')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                activeTab === 'json'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON (Technical)
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span>Include:</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'enriched' | 'approved' | 'all')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="enriched">Leads with drafts</option>
              <option value="approved">Sent &amp; saved drafts only</option>
              <option value="all">All leads</option>
            </select>
          </label>
        </div>

        {/* Preview & Actions */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {currentFilename} · {payload.count} {payload.count === 1 ? 'record' : 'records'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-500" />
                )}
                {copied ? 'Copied!' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownload(
                    currentContent,
                    currentFilename,
                    activeTab === 'csv'
                      ? 'text/csv'
                      : activeTab === 'json'
                        ? 'application/json'
                        : 'text/plain'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download {currentFilename}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
          ) : (
            <pre className="max-h-[380px] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-700">
              {currentContent}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
