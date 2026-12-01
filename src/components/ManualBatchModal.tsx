import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Upload, X } from 'lucide-react';
import { buildBatchPrompt } from '../shared/guardrails.ts';
import type { LeadRecord, ProductProfile } from '../shared/types.ts';

interface ManualBatchModalProps {
  open: boolean;
  onClose: () => void;
  leads: LeadRecord[];
  profile: ProductProfile;
  onImportSuccess: (leads: LeadRecord[], count: number) => void;
}

export function ManualBatchModal({
  open,
  onClose,
  leads,
  profile,
  onImportSuccess,
}: ManualBatchModalProps) {
  const [activePane, setActivePane] = useState<'prompt' | 'import'>('prompt');
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [rawJson, setRawJson] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const promptText = useMemo(() => buildBatchPrompt(leads, profile), [leads, profile]);

  if (!open) return null;

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(promptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleImport = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/enrich/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawJson }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not read that AI reply');
      }
      onImportSuccess(data.leads, data.importedCount);
      setRawJson('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read that reply. Make sure you copied the full response from your AI chat.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-batch-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 id="manual-batch-title" className="text-lg font-semibold text-slate-900">
              Write Emails with ChatGPT or Claude
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Free and easy — no API keys needed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pill Stepper */}
        <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-3">
          <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActivePane('prompt')}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                activePane === 'prompt'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1. Copy Instructions
            </button>
            <button
              type="button"
              onClick={() => setActivePane('import')}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                activePane === 'import'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              2. Paste AI Reply
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activePane === 'prompt' ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-5">
                <div className="text-sm font-semibold text-slate-900">
                  How it works ({leads.length} {leads.length === 1 ? 'business' : 'businesses'} ready)
                </div>
                <ol className="mt-3 space-y-2.5 text-sm text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                      1
                    </span>
                    <span>Click <strong>Copy Instructions</strong> below.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                      2
                    </span>
                    <span>Paste into ChatGPT, Claude, or Gemini and hit send.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                      3
                    </span>
                    <span>Copy the reply it gives you and click <strong>Next: Paste AI Reply</strong>.</span>
                  </li>
                </ol>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 whitespace-nowrap"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied Instructions!' : 'Copy Instructions'}
                </button>
                <button
                  type="button"
                  onClick={() => setActivePane('import')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
                >
                  Next: Paste AI Reply →
                </button>
              </div>

              {/* Collapsible Prompt Preview */}
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setPreviewOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {previewOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  Preview prompt text
                </button>
                {previewOpen && (
                  <textarea
                    readOnly
                    value={promptText}
                    rows={12}
                    className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-700 focus:outline-none"
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Paste the full response from your AI chat here — we&apos;ll clean it up automatically.
              </p>

              <textarea
                value={rawJson}
                onChange={(e) => setRawJson(e.target.value)}
                rows={12}
                placeholder="Paste the AI chat reply here..."
                className="w-full rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800 placeholder:font-sans placeholder:text-sm placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setActivePane('prompt')}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={submitting || !rawJson.trim()}
                  onClick={handleImport}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <Upload className="h-4 w-4" />
                  {submitting ? 'Creating Drafts...' : 'Create Email Drafts'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
