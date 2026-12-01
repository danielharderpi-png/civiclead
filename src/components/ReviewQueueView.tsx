import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Mail,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  detectNonTargetIndustryWarning,
  evaluateDeliverability,
} from '../shared/guardrails.ts';
import type { LeadRecord, ProductProfile, UserSettings } from '../shared/types.ts';
import { DraftConfirmModal } from './DraftConfirmModal.tsx';

interface ReviewQueueViewProps {
  leads: LeadRecord[];
  profile: ProductProfile;
  settings: UserSettings;
  onLeadsUpdated: (leads: LeadRecord[]) => void;
  onOpenManualBatch: (selectedLeads: LeadRecord[]) => void;
  onGoToDiscovery: () => void;
  onOpenExport?: () => void;
}

type ReviewWindowTab = 'queue' | 'archive';

const WINDOW_TABS: Array<{ id: ReviewWindowTab; label: string }> = [
  { id: 'queue', label: 'To Send' },
  { id: 'archive', label: 'Sent & Skipped' },
];

function isQueueLead(lead: LeadRecord): boolean {
  return lead.status === 'pending_review' || lead.status === 'approved';
}

function isArchivedLead(lead: LeadRecord): boolean {
  return lead.status === 'sent' || lead.status === 'rejected';
}

export function ReviewQueueView({
  leads,
  profile,
  settings,
  onLeadsUpdated,
  onOpenManualBatch,
  onGoToDiscovery,
}: ReviewQueueViewProps) {
  const [activeWindow, setActiveWindow] = useState<ReviewWindowTab>(() => {
    const hasQueue = leads.some(isQueueLead);
    if (!hasQueue && leads.some(isArchivedLead)) {
      return 'archive';
    }
    return 'queue';
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [manageMode, setManageMode] = useState(false);
  const [selectedQueueIds, setSelectedQueueIds] = useState<string[]>([]);
  const [deletingQueue, setDeletingQueue] = useState(false);
  const [confirmClearQueue, setConfirmClearQueue] = useState(false);
  const [copiedFullDraft, setCopiedFullDraft] = useState(false);
  const [subjectDraft, setSubjectDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');
  const [manualEmailInput, setManualEmailInput] = useState('');
  const [showManualEmailForm, setShowManualEmailForm] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [techDetailsOpen, setTechDetailsOpen] = useState(false);
  const [checksOpen, setChecksOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [angleHint, setAngleHint] = useState('');
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [staging, setStaging] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showRfcPreview, setShowRfcPreview] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const filteredLeads = useMemo(() => {
    return activeWindow === 'queue'
      ? leads.filter(isQueueLead)
      : leads.filter(isArchivedLead);
  }, [leads, activeWindow]);

  useEffect(() => {
    const visibleIds = new Set(filteredLeads.map((l) => l.id));
    setSelectedQueueIds((prev) => prev.filter((id) => visibleIds.has(id)));
    setConfirmClearQueue(false);
  }, [activeWindow, filteredLeads.length]);

  const activeLead = useMemo(() => {
    if (filteredLeads.length === 0) return null;
    return filteredLeads.find((l) => l.id === activeId) || filteredLeads[0];
  }, [filteredLeads, activeId]);

  useEffect(() => {
    if (activeLead) {
      setSubjectDraft(activeLead.subjectLine || '');
      setBodyDraft(activeLead.plainTextBody || '');
      setManualEmailInput('');
      setShowManualEmailForm(false);
      setDetailsOpen(false);
      setTechDetailsOpen(false);
      setChecksOpen(false);
      setMoreMenuOpen(false);
      setFeedback(null);
      setShowRfcPreview(false);
    }
  }, [activeLead?.id]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [moreMenuOpen]);

  const activeRealEmails = useMemo(() => {
    if (!activeLead) return [];
    return activeLead.discoveredEmails.filter(
      (e) => !e.isRoleFallback && e.source !== 'mx_role_fallback'
    );
  }, [activeLead]);

  const activeFitWarning = useMemo(() => {
    if (!activeLead) return null;
    return detectNonTargetIndustryWarning(activeLead, profile);
  }, [activeLead, profile]);

  const activeEmailCandidate = useMemo(() => {
    if (!activeLead?.recommendedEmail) return null;
    return (
      activeRealEmails.find(
        (e) => e.email.toLowerCase() === activeLead.recommendedEmail.toLowerCase()
      ) || null
    );
  }, [activeLead, activeRealEmails]);

  const report = useMemo(() => {
    if (!activeLead) return null;
    return evaluateDeliverability(subjectDraft, bodyDraft, profile.maxLinks);
  }, [activeLead, subjectDraft, bodyDraft, profile.maxLinks]);

  const sharedEmailMap = useMemo(() => {
    const groups = new Map<string, LeadRecord[]>();
    for (const l of leads) {
      if (l.status === 'rejected') continue;
      const email = l.recommendedEmail?.trim().toLowerCase();
      if (!email) continue;
      const arr = groups.get(email) || [];
      arr.push(l);
      groups.set(email, arr);
    }
    return groups;
  }, [leads]);

  const activeSharedLeads = useMemo(() => {
    if (!activeLead?.recommendedEmail) return [];
    const key = activeLead.recommendedEmail.trim().toLowerCase();
    return (sharedEmailMap.get(key) || []).filter((l) => l.id !== activeLead.id);
  }, [activeLead, sharedEmailMap]);

  const patchLead = async (id: string, patch: Partial<LeadRecord>) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update draft');
      onLeadsUpdated(data.leads);
      return data.lead as LeadRecord;
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Update failed',
      });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSingleLead = async (id: string) => {
    setDeletingQueue(true);
    setFeedback(null);
    setMoreMenuOpen(false);
    try {
      const res = await fetch(`/api/leads/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete lead');
      onLeadsUpdated(data.leads);
      setSelectedQueueIds((prev) => prev.filter((item) => item !== id));
      if (activeId === id) {
        setActiveId(null);
      }
      setFeedback({ type: 'info', text: 'Removed lead.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete lead',
      });
    } finally {
      setDeletingQueue(false);
    }
  };

  const handleDeleteSelectedQueue = async () => {
    if (selectedQueueIds.length === 0) return;
    setDeletingQueue(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/leads/batch', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedQueueIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not remove selected drafts');
      onLeadsUpdated(data.leads);
      if (activeId && selectedQueueIds.includes(activeId)) {
        setActiveId(null);
      }
      setSelectedQueueIds([]);
      setFeedback({
        type: 'info',
        text: `Removed ${data.deletedCount ?? selectedQueueIds.length} draft(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not remove selected drafts',
      });
    } finally {
      setDeletingQueue(false);
    }
  };

  const handleClearVisibleQueue = async () => {
    const idsToClear = filteredLeads.map((l) => l.id);
    if (idsToClear.length === 0) return;
    setDeletingQueue(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/leads/batch', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: idsToClear }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Clear list failed');
      onLeadsUpdated(data.leads);
      setSelectedQueueIds([]);
      setActiveId(null);
      setConfirmClearQueue(false);
      setManageMode(false);
      setFeedback({
        type: 'info',
        text: `Cleared ${data.deletedCount ?? idsToClear.length} item(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Clear list failed',
      });
    } finally {
      setDeletingQueue(false);
    }
  };

  const toggleQueueSelect = (id: string) => {
    setSelectedQueueIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleQueueSelectAll = () => {
    if (selectedQueueIds.length === filteredLeads.length) {
      setSelectedQueueIds([]);
    } else {
      setSelectedQueueIds(filteredLeads.map((l) => l.id));
    }
  };

  const handleRegenerate = async () => {
    if (!activeLead) return;
    if (!profile.businessName.trim() || !profile.senderName.trim()) {
      setFeedback({
        type: 'error',
        text: 'Enter your Business Name and Your Name in My Business first.',
      });
      return;
    }
    if (profile.promoCode.trim() && !profile.promoBenefit.trim()) {
      setFeedback({
        type: 'error',
        text: 'Describe what your Promo Code gives in My Business first.',
      });
      return;
    }
    if (settings.extractionMode === 'manual_batch') {
      onOpenManualBatch([activeLead]);
      return;
    }
    setFeedback(null);
    setRegenerating(true);
    try {
      const res = await fetch('/api/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadIds: [activeLead.id],
          overrideMode: settings.extractionMode,
          angleHint: angleHint.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not rewrite draft');
      onLeadsUpdated(data.leads);
      const updated = (data.leads as LeadRecord[]).find((l) => l.id === activeLead.id);
      if (updated) {
        setSubjectDraft(updated.subjectLine);
        setBodyDraft(updated.plainTextBody);
      }
      setFeedback({ type: 'info', text: 'Draft rewritten.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not rewrite draft',
      });
    } finally {
      setRegenerating(false);
    }
  };

  const handleStageGmailDraft = async () => {
    if (!activeLead) return;
    setStaging(true);
    setFeedback(null);
    try {
      await patchLead(activeLead.id, {
        subjectLine: subjectDraft,
        plainTextBody: bodyDraft,
      });

      const res = await fetch('/api/gmail/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: activeLead.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save draft');
      onLeadsUpdated(data.leads);
      setConfirmOpen(false);
      setFeedback({
        type: 'info',
        text: 'Gmail draft saved locally.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save draft',
      });
    } finally {
      setStaging(false);
    }
  };

  const moveLeadAndAdvance = async (
    lead: LeadRecord,
    nextStatus: 'sent' | 'rejected' | 'pending_review',
    extraPatch?: Partial<LeadRecord>
  ) => {
    const currentIndex = filteredLeads.findIndex((l) => l.id === lead.id);
    const nextCandidate =
      filteredLeads[currentIndex + 1] || filteredLeads[currentIndex - 1] || null;
    const updated = await patchLead(lead.id, {
      ...extraPatch,
      status: nextStatus,
    });
    if (updated) {
      setActiveId(nextCandidate ? nextCandidate.id : null);
      if (nextStatus === 'sent') {
        setFeedback({
          type: 'info',
          text: `Marked ${lead.companyName || lead.domain} as Sent.`,
        });
      } else if (nextStatus === 'rejected') {
        setFeedback({
          type: 'info',
          text: `Skipped ${lead.companyName || lead.domain}.`,
        });
      } else {
        setFeedback({
          type: 'info',
          text: `Moved ${lead.companyName || lead.domain} back to To Send.`,
        });
      }
    }
  };

  const countsByWindow = useMemo(() => {
    let queue = 0;
    let archive = 0;
    for (const l of leads) {
      if (isQueueLead(l)) queue += 1;
      else if (isArchivedLead(l)) archive += 1;
    }
    return { queue, archive };
  }, [leads]);

  const failedChecksCount = report ? report.checks.filter((c) => !c.passed).length : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-6 py-8">
      {/* Top Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {WINDOW_TABS.map((tab) => {
            const active = activeWindow === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveWindow(tab.id)}
                className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}{' '}
                <span
                  className={`ml-1 text-xs tabular-nums ${
                    active ? 'text-indigo-100' : 'text-slate-400'
                  }`}
                >
                  {countsByWindow[tab.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredLeads.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <Mail className="h-5 w-5" />
          </div>
          <p className="mt-4 text-base font-semibold text-slate-900">
            {activeWindow === 'queue' ? 'No email drafts yet' : 'No sent or skipped emails yet'}
          </p>
          <p className="mt-1 max-w-md text-sm text-slate-600">
            {activeWindow === 'queue'
              ? 'Find businesses and click "Write Personalized Emails" to generate drafts to review here.'
              : 'Emails you mark as Sent or Skip will be saved here.'}
          </p>
          {activeWindow === 'queue' && (
            <button
              type="button"
              onClick={onGoToDiscovery}
              className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              Go to Find Leads
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left Pane: Drafts List */}
          <aside className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] lg:col-span-4">
            <div className="space-y-2.5 border-b border-slate-100 px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {filteredLeads.length} {filteredLeads.length === 1 ? 'draft' : 'drafts'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setManageMode((v) => !v);
                    setConfirmClearQueue(false);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    manageMode
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                  }`}
                >
                  {manageMode ? 'Done' : 'Manage'}
                </button>
              </div>

              {manageMode && (
                <div className="space-y-2 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                      <input
                        type="checkbox"
                        checked={
                          filteredLeads.length > 0 && selectedQueueIds.length === filteredLeads.length
                        }
                        onChange={toggleQueueSelectAll}
                        aria-label="Select all drafts"
                        className="h-4 w-4 rounded accent-indigo-600"
                      />
                      <span>Select all</span>
                    </label>

                    {confirmClearQueue ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingQueue}
                          onClick={handleClearVisibleQueue}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                        >
                          Clear all
                        </button>
                        <button
                          type="button"
                          disabled={deletingQueue}
                          onClick={() => setConfirmClearQueue(false)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={deletingQueue || filteredLeads.length === 0}
                        onClick={() => setConfirmClearQueue(true)}
                        className="text-xs font-medium text-rose-600 hover:underline disabled:opacity-50"
                      >
                        Clear list
                      </button>
                    )}
                  </div>

                  {selectedQueueIds.length > 0 && (
                    <button
                      type="button"
                      disabled={deletingQueue}
                      onClick={handleDeleteSelectedQueue}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove selected ({selectedQueueIds.length})
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="max-h-[700px] divide-y divide-slate-100 overflow-y-auto">
              {filteredLeads.map((lead) => {
                const selected = activeLead?.id === lead.id;
                const realEmails = lead.discoveredEmails.filter(
                  (e) => !e.isRoleFallback && e.source !== 'mx_role_fallback'
                );
                const hasRealEmail = Boolean(lead.recommendedEmail?.trim()) || realEmails.length > 0;
                const emailKey = lead.recommendedEmail?.trim().toLowerCase() || '';
                const isSharedInbox = emailKey ? (sharedEmailMap.get(emailKey)?.length || 0) > 1 : false;
                const rowFitWarning = detectNonTargetIndustryWarning(lead, profile);

                return (
                  <div
                    key={lead.id}
                    onClick={() => setActiveId(lead.id)}
                    className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                      selected
                        ? 'border-l-3 border-indigo-600 bg-indigo-50/70'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    {manageMode && (
                      <input
                        type="checkbox"
                        checked={selectedQueueIds.includes(lead.id)}
                        onChange={() => toggleQueueSelect(lead.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select ${lead.domain}`}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-indigo-600"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-sm font-semibold ${
                            selected ? 'text-indigo-950' : 'text-slate-900'
                          }`}
                        >
                          {lead.companyName || lead.domain}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {!hasRealEmail && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                              Needs email
                            </span>
                          )}
                          {activeWindow === 'queue' && lead.status === 'approved' && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                              Saved
                            </span>
                          )}
                          {activeWindow === 'archive' && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                                lead.status === 'sent'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-slate-200 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {lead.status === 'sent' ? 'Sent' : 'Skipped'}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">
                        {lead.recommendedEmail || lead.domain}
                      </div>
                      {(rowFitWarning || isSharedInbox) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {rowFitWarning && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                              Check fit
                            </span>
                          )}
                          {isSharedInbox && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                              Shared email
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right Pane: Focused Email Composer */}
          {activeLead && report && (
            <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] lg:col-span-8">
              {/* Compact Business Context Header */}
              <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-semibold text-slate-900">
                        {activeLead.companyName || activeLead.domain}
                      </h2>
                      <a
                        href={`https://${activeLead.domain.replace(/^https?:\/\//i, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                      >
                        {activeLead.domain}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                      {activeLead.primaryContactName &&
                        activeLead.primaryContactName !== 'Primary Contact' && (
                          <span className="text-xs text-slate-500">
                            · {activeLead.primaryContactName}
                          </span>
                        )}
                    </div>

                    {(activeLead.civicTrigger || activeLead.detectedWorkflow) && (
                      <p className="mt-1 line-clamp-1 text-xs text-slate-600">
                        {activeLead.civicTrigger || activeLead.detectedWorkflow}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDetailsOpen((v) => !v)}
                    aria-expanded={detailsOpen}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 shrink-0"
                  >
                    <Info className="h-3.5 w-3.5 text-indigo-600" />
                    <span>{detailsOpen ? 'Hide details' : 'Details'}</span>
                  </button>
                </div>

                {/* Collapsible Business Details */}
                {detailsOpen && (
                  <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
                    <div>
                      <div className="text-xs font-semibold text-slate-500">About them</div>
                      <p className="mt-0.5 text-sm leading-relaxed text-slate-700">
                        {activeLead.detectedWorkflow || 'No summary available yet.'}
                      </p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Why reach out</div>
                      <p className="mt-0.5 text-sm leading-relaxed text-slate-700">
                        {activeLead.civicTrigger || 'Pending relevance angle.'}
                      </p>
                    </div>

                    <div className="border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setTechDetailsOpen((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        {techDetailsOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        Technical details
                      </button>

                      {techDetailsOpen && (
                        <div className="mt-2.5 space-y-1.5 rounded-xl bg-slate-50 p-3 font-mono text-xs text-slate-600">
                          <div>
                            Email source: {activeEmailCandidate?.source || 'Manual / None'}
                          </div>
                          <div>
                            Pages scanned ({activeLead.pagesCrawled.length}):
                            {activeLead.pagesCrawled.length > 0 ? (
                              <ul className="mt-1 space-y-0.5 text-slate-500">
                                {Array.from(new Set(activeLead.pagesCrawled)).map((u, idx) => (
                                  <li key={`${u}-${idx}`} className="truncate">
                                    {u}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              ' None'
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Contextual Friendly Warnings */}
                {activeFitWarning && (
                  <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      <strong>Heads up:</strong> This business may not match your target industry —{' '}
                      {activeFitWarning}
                    </span>
                  </div>
                )}

                {activeSharedLeads.length > 0 && (
                  <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      <strong>Note:</strong> {activeLead.recommendedEmail} is also used by{' '}
                      {activeSharedLeads.map((l) => l.domain).join(', ')}. Consider skipping duplicates so you don&apos;t email the same inbox twice.
                    </span>
                  </div>
                )}

                {!activeLead.recommendedEmail && (
                  <div className="mt-3 space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-amber-900">
                        No email address found for this business
                      </span>
                      <a
                        href={`https://www.google.com/search?q=${encodeURIComponent(
                          `"@${activeLead.domain}" email`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100/60"
                      >
                        <Search className="h-3.5 w-3.5" />
                        Search Google for their email
                        <ExternalLink className="h-3 w-3 opacity-75" />
                      </a>
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const cleaned = manualEmailInput.trim().toLowerCase();
                        if (!cleaned || !cleaned.includes('@')) return;
                        await patchLead(activeLead.id, { recommendedEmail: cleaned });
                        setManualEmailInput('');
                      }}
                      className="flex flex-wrap gap-2"
                    >
                      <input
                        type="email"
                        value={manualEmailInput}
                        onChange={(e) => setManualEmailInput(e.target.value)}
                        placeholder={`Paste email address (e.g. name@${activeLead.domain})`}
                        className="min-w-[200px] flex-1 rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={saving || !manualEmailInput.includes('@')}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        Save Email
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Clean Email Composer Body */}
              <div className="space-y-4 p-6">
                {/* To: Row */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="text-xs font-semibold text-slate-500 shrink-0">To:</span>
                      {activeRealEmails.length > 1 ? (
                        <select
                          aria-label="Select recipient email"
                          value={activeLead.recommendedEmail || activeRealEmails[0].email}
                          onChange={(e) =>
                            patchLead(activeLead.id, { recommendedEmail: e.target.value })
                          }
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                        >
                          {activeRealEmails.map((cand) => (
                            <option key={cand.email} value={cand.email}>
                              {cand.email}
                            </option>
                          ))}
                        </select>
                      ) : activeLead.recommendedEmail ? (
                        <span className="truncate text-sm font-medium text-slate-900">
                          {activeLead.recommendedEmail}
                        </span>
                      ) : (
                        <span className="text-sm text-amber-700">Add an email address above</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowManualEmailForm((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {showManualEmailForm ? 'Cancel' : 'Edit / add email'}
                    </button>
                  </div>

                  {showManualEmailForm && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const cleaned = manualEmailInput.trim().toLowerCase();
                        if (!cleaned || !cleaned.includes('@')) return;
                        await patchLead(activeLead.id, { recommendedEmail: cleaned });
                        setManualEmailInput('');
                        setShowManualEmailForm(false);
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="email"
                        value={manualEmailInput}
                        onChange={(e) => setManualEmailInput(e.target.value)}
                        placeholder={`Enter email address (e.g. name@${activeLead.domain})`}
                        className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={saving || !manualEmailInput.includes('@')}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        Save Email
                      </button>
                    </form>
                  )}
                </div>

                {/* Subject */}
                <div>
                  <label htmlFor="subject-editor" className="block text-xs font-medium text-slate-600">
                    Subject
                  </label>
                  <input
                    id="subject-editor"
                    type="text"
                    value={subjectDraft}
                    onChange={(e) => setSubjectDraft(e.target.value)}
                    onBlur={() => {
                      if (subjectDraft !== activeLead.subjectLine) {
                        patchLead(activeLead.id, { subjectLine: subjectDraft });
                      }
                    }}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                  />
                </div>

                {/* Message */}
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="body-editor" className="block text-xs font-medium text-slate-600">
                      Message
                    </label>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {report.wordCount} words {saving ? '· Saving...' : ''}
                    </span>
                  </div>
                  <textarea
                    id="body-editor"
                    rows={10}
                    value={bodyDraft}
                    onChange={(e) => setBodyDraft(e.target.value)}
                    onBlur={() => {
                      if (bodyDraft !== activeLead.plainTextBody) {
                        patchLead(activeLead.id, { plainTextBody: bodyDraft });
                      }
                    }}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                  />
                </div>

                {/* Compact Quality Check Pill */}
                <div>
                  <button
                    type="button"
                    onClick={() => setChecksOpen((v) => !v)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      report.passed
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70'
                        : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100/70'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {report.passed
                      ? `Ready to send · ${report.wordCount} words`
                      : `${failedChecksCount} tip${failedChecksCount === 1 ? '' : 's'} before sending`}
                    {checksOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {(checksOpen || !report.passed) && (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {report.checks.map((chk) => (
                        <div
                          key={chk.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs"
                        >
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                            {chk.passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            )}
                            {chk.label}
                          </span>
                          <span className="text-slate-500">{chk.detail}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Rewrite Helper Row */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={angleHint}
                    onChange={(e) => setAngleHint(e.target.value)}
                    placeholder="Want a different angle? (optional note)"
                    className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={regenerating}
                    onClick={handleRegenerate}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    {regenerating ? (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                    ) : (
                      <RefreshCw className="h-4 w-4 text-slate-500" />
                    )}
                    Rewrite Draft
                  </button>
                </div>

                {/* Feedback Toast */}
                {feedback && (
                  <div
                    className={`rounded-xl border px-4 py-2.5 text-sm ${
                      feedback.type === 'error'
                        ? 'border-rose-200 bg-rose-50 text-rose-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                {/* Technical RFC Preview (only when toggled via More menu) */}
                {showRfcPreview && activeLead.rfc2822Preview && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center justify-between gap-2 pb-2">
                      <span className="font-mono text-xs text-slate-600">
                        Draft ID: {activeLead.gmailDraftId}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => navigator.clipboard.writeText(activeLead.rfc2822Preview || '')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy MIME
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRfcPreview(false)}
                          className="text-xs text-slate-500 hover:text-slate-800"
                        >
                          Hide
                        </button>
                      </div>
                    </div>
                    <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-700">
                      {activeLead.rfc2822Preview}
                    </pre>
                  </div>
                )}
              </div>

              {/* Clean Action Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  {activeLead.recommendedEmail ? (
                    <a
                      href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
                        activeLead.recommendedEmail
                      )}&su=${encodeURIComponent(subjectDraft)}&body=${encodeURIComponent(
                        bodyDraft
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (
                          subjectDraft !== activeLead.subjectLine ||
                          bodyDraft !== activeLead.plainTextBody
                        ) {
                          patchLead(activeLead.id, {
                            subjectLine: subjectDraft,
                            plainTextBody: bodyDraft,
                          });
                        }
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 whitespace-nowrap"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open in Gmail
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Add a recipient email first"
                      className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-indigo-600/40 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open in Gmail
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      const formatted = `To: ${activeLead.recommendedEmail}\nSubject: ${subjectDraft}\n\n${bodyDraft}`;
                      await navigator.clipboard.writeText(formatted);
                      setCopiedFullDraft(true);
                      setTimeout(() => setCopiedFullDraft(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {copiedFullDraft ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4 text-slate-500" />
                    )}
                    {copiedFullDraft ? 'Copied!' : 'Copy Email'}
                  </button>

                  {activeWindow === 'archive' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => moveLeadAndAdvance(activeLead, 'pending_review')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Move Back to To Send
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeWindow === 'queue' && (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          moveLeadAndAdvance(activeLead, 'rejected', {
                            subjectLine: subjectDraft,
                            plainTextBody: bodyDraft,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        <XCircle className="h-4 w-4" />
                        Skip
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          moveLeadAndAdvance(activeLead, 'sent', {
                            subjectLine: subjectDraft,
                            plainTextBody: bodyDraft,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Check className="h-4 w-4" />
                        Mark as Sent
                      </button>
                    </>
                  )}

                  {/* More Overflow Menu */}
                  <div ref={moreMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setMoreMenuOpen((v) => !v)}
                      aria-label="More options"
                      className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {moreMenuOpen && (
                      <div className="absolute right-0 bottom-12 z-20 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                        {activeLead.recommendedEmail && (
                          <a
                            href={`mailto:${encodeURIComponent(
                              activeLead.recommendedEmail
                            )}?subject=${encodeURIComponent(subjectDraft)}&body=${encodeURIComponent(
                              bodyDraft
                            )}`}
                            onClick={() => setMoreMenuOpen(false)}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Mail className="h-3.5 w-3.5 text-slate-400" />
                            Open in default Mail app
                          </a>
                        )}

                        <button
                          type="button"
                          disabled={
                            !activeLead.recommendedEmail || !subjectDraft.trim() || !bodyDraft.trim()
                          }
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setConfirmOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" />
                          Save Gmail Draft (RFC)
                        </button>

                        {activeLead.rfc2822Preview && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowRfcPreview((v) => !v);
                              setMoreMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Info className="h-3.5 w-3.5 text-slate-400" />
                            {showRfcPreview ? 'Hide technical preview' : 'View technical preview'}
                          </button>
                        )}

                        <div className="my-1 border-t border-slate-100" />

                        <button
                          type="button"
                          disabled={deletingQueue}
                          onClick={() => handleDeleteSingleLead(activeLead.id)}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete lead
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      <DraftConfirmModal
        open={confirmOpen}
        lead={
          activeLead
            ? { ...activeLead, subjectLine: subjectDraft, plainTextBody: bodyDraft }
            : null
        }
        profile={profile}
        report={report}
        submitting={staging}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleStageGmailDraft}
      />
    </div>
  );
}
