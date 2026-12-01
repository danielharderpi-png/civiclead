import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Mail,
  X,
} from 'lucide-react';
import type { DeliverabilityReport } from '../shared/guardrails.ts';
import type { LeadRecord, ProductProfile } from '../shared/types.ts';

interface DraftConfirmModalProps {
  open: boolean;
  lead: LeadRecord | null;
  profile: ProductProfile;
  report: DeliverabilityReport | null;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DraftConfirmModal({
  open,
  lead,
  profile,
  report,
  submitting,
  onCancel,
  onConfirm,
}: DraftConfirmModalProps) {
  const [techOpen, setTechOpen] = useState(false);

  if (!open || !lead || !report) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-draft-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Mail className="h-4 w-4" />
            </span>
            <h2 id="confirm-draft-title" className="text-base font-semibold text-slate-900">
              Save Gmail Draft
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cancel saving draft"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-6 text-sm">
          <div className="grid grid-cols-[80px_1fr] gap-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-sm">
            <span className="text-xs font-medium text-slate-500">From:</span>
            <span className="text-slate-800">
              {profile.senderName}
              {profile.senderEmail ? ` <${profile.senderEmail}>` : ''}
            </span>
            <span className="text-xs font-medium text-slate-500">To:</span>
            <span className="font-medium text-indigo-700">{lead.recommendedEmail}</span>
            <span className="text-xs font-medium text-slate-500">Subject:</span>
            <span className="font-medium text-slate-900">{lead.subjectLine}</span>
          </div>

          {report.passed ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Email looks great and is ready to save ({report.wordCount} words).
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                There are a few writing tips to review in the editor before saving this draft.
              </span>
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={() => setTechOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              {techOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Technical details (RFC 2822)
            </button>
            {techOpen && (
              <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-600">
                <div>MIME: text/plain; charset=&quot;UTF-8&quot; (0 HTML)</div>
                <div className="mt-1">
                  Saves a base64url RFC 2822 draft record locally and marks this lead as Saved.
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || !report.passed}
            onClick={onConfirm}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save Draft'}
          </button>
        </div>
      </div>
    </div>
  );
}
