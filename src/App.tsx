import { useEffect, useState } from 'react';
import { Building2, Download, Mail, Search, Send, SlidersHorizontal } from 'lucide-react';
import { DiscoveryView } from './components/DiscoveryView.tsx';
import { EngineSetupModal } from './components/EngineSetupModal.tsx';
import { ExportBatchModal } from './components/ExportBatchModal.tsx';
import { ManualBatchModal } from './components/ManualBatchModal.tsx';
import { ProductProfileView } from './components/ProductProfileView.tsx';
import { ReviewQueueView } from './components/ReviewQueueView.tsx';
import {
  DEFAULT_PRODUCT_PROFILE,
  DEFAULT_USER_SETTINGS,
  normalizeProductProfile,
  normalizeUserSettings,
  type ExtractionMode,
  type LeadRecord,
  type ProductProfile,
  type UserSettings,
} from './shared/types.ts';

type WorkspaceTab = 'discovery' | 'review' | 'settings';

const PROFILE_STORAGE_KEY = 'civiclead_profile_v1';
const SETTINGS_STORAGE_KEY = 'civiclead_user_settings_v1';
const LEADS_STORAGE_KEY = 'civiclead_leads_v1';

function sanitizeSettingsForBrowserStorage(s: UserSettings): UserSettings {
  return {
    ...s,
    localConfig: {
      ...s.localConfig,
      apiKey: s.localConfig.apiKey ? '••••••••' : '',
    },
    externalConfig: {
      ...s.externalConfig,
      apiKey: s.externalConfig.apiKey ? '••••••••' : '',
    },
    searchConfig: {
      ...s.searchConfig,
      apiKey: s.searchConfig.apiKey ? '••••••••' : '',
    },
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('discovery');
  const [profile, setProfile] = useState<ProductProfile>(() => {
    try {
      const cached = localStorage.getItem(PROFILE_STORAGE_KEY);
      return cached
        ? normalizeProductProfile(JSON.parse(cached) as Record<string, unknown>)
        : DEFAULT_PRODUCT_PROFILE;
    } catch {
      return DEFAULT_PRODUCT_PROFILE;
    }
  });
  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const cached = localStorage.getItem(SETTINGS_STORAGE_KEY);
      return cached
        ? normalizeUserSettings(JSON.parse(cached) as Record<string, unknown>)
        : DEFAULT_USER_SETTINGS;
    } catch {
      return DEFAULT_USER_SETTINGS;
    }
  });
  const [leads, setLeads] = useState<LeadRecord[]>(() => {
    try {
      const cached = localStorage.getItem(LEADS_STORAGE_KEY);
      return cached ? (JSON.parse(cached) as LeadRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [engineModalOpen, setEngineModalOpen] = useState(false);
  const [engineInitialMode, setEngineInitialMode] = useState<ExtractionMode | null>(null);
  const [manualBatchLeads, setManualBatchLeads] = useState<LeadRecord[] | null>(null);

  const openEngineSetup = (mode?: ExtractionMode) => {
    setEngineInitialMode(mode || null);
    setEngineModalOpen(true);
  };

  useEffect(() => {
    let cancelled = false;
    async function hydrateFromServer() {
      try {
        const [settingsRes, profileRes, leadsRes] = await Promise.all([
          fetch('/api/settings'),
          fetch('/api/profile'),
          fetch('/api/leads'),
        ]);
        if (cancelled) return;

        if (settingsRes.ok) {
          const sData = await settingsRes.json();
          if (sData.settings) {
            const normalized = normalizeUserSettings(sData.settings);
            setSettings(normalized);
            localStorage.setItem(
              SETTINGS_STORAGE_KEY,
              JSON.stringify(sanitizeSettingsForBrowserStorage(normalized))
            );
          }
        }
        if (profileRes.ok) {
          const pData = await profileRes.json();
          if (pData.profile) {
            setProfile(pData.profile);
            localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(pData.profile));
          }
        }
        if (leadsRes.ok) {
          const lData = await leadsRes.json();
          if (Array.isArray(lData.leads)) {
            setLeads(lData.leads);
            localStorage.setItem(LEADS_STORAGE_KEY, JSON.stringify(lData.leads));
          }
        }
      } catch {
        // Retain localStorage fallback seamlessly
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    }
    hydrateFromServer();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLeadsUpdated = (nextLeads: LeadRecord[]) => {
    setLeads(nextLeads);
    try {
      localStorage.setItem(LEADS_STORAGE_KEY, JSON.stringify(nextLeads));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleSaveProfile = async (next: ProductProfile) => {
    setProfile(next);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (res.ok) {
      const data = await res.json();
      setProfile(data.profile);
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(data.profile));
    }
  };

  const handleSaveSettings = async (next: UserSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(sanitizeSettingsForBrowserStorage(next))
      );
    } catch {
      // Ignore storage quota errors
    }
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      let errMsg = 'Failed to save settings';
      try {
        const errData = await res.json();
        if (errData?.error) errMsg = String(errData.error);
      } catch {
        // Ignore JSON parse errors on error response
      }
      throw new Error(errMsg);
    }
    const data = await res.json();
    const normalized = normalizeUserSettings(data.settings);
    setSettings(normalized);
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify(sanitizeSettingsForBrowserStorage(normalized))
    );
  };

  const handleUpdateSettingsPatch = async (patch: Partial<UserSettings>) => {
    await handleSaveSettings({ ...settings, ...patch });
  };

  const enrichedDraftCount = leads.filter(
    (l) => l.status === 'pending_review' || l.status === 'approved'
  ).length;

  const isAiReady =
    settings.extractionMode === 'manual_batch' ||
    (settings.extractionMode === 'local_llm'
      ? Boolean(settings.localConfig.baseUrl.trim() && settings.localConfig.modelId.trim())
      : Boolean(settings.externalConfig.baseUrl.trim() && settings.externalConfig.modelId.trim()));

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          {/* Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('discovery')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-xl py-0.5 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Send className="h-4 w-4" />
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900">CivicLead</span>
          </button>

          {/* Primary 3-Step Pill Navigation */}
          <nav
            className="flex items-center gap-1 rounded-full bg-slate-100/90 p-1"
            aria-label="Workspace navigation"
          >
            <button
              type="button"
              onClick={() => setActiveTab('discovery')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'discovery'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              Find Leads
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('review')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'review'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Email Drafts</span>
              {enrichedDraftCount > 0 && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 tabular-nums border border-indigo-200/80">
                  {enrichedDraftCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'settings'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              My Business
            </button>
          </nav>

          {/* Secondary Utility Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4 text-slate-500" />
              Export
            </button>

            <button
              type="button"
              onClick={() => openEngineSetup()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-4 w-4 text-slate-500" />
              <span>AI Settings</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  isAiReady ? 'bg-emerald-500' : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </header>

      <main>
        {loadingInitial ? (
          <div className="mx-auto max-w-6xl space-y-6 px-6 py-8">
            <div className="h-48 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
            <div className="h-72 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
          </div>
        ) : (
          <>
            {activeTab === 'discovery' && (
              <DiscoveryView
                leads={leads}
                profile={profile}
                settings={settings}
                onSaveProfile={handleSaveProfile}
                onUpdateSettings={handleUpdateSettingsPatch}
                onLeadsUpdated={handleLeadsUpdated}
                onOpenManualBatch={(selected) => setManualBatchLeads(selected)}
                onOpenEngineSetup={(mode) => openEngineSetup(mode)}
                onGoToReview={() => setActiveTab('review')}
                onGoToBusinessProfile={() => setActiveTab('settings')}
              />
            )}
            {activeTab === 'review' && (
              <ReviewQueueView
                leads={leads}
                profile={profile}
                settings={settings}
                onLeadsUpdated={handleLeadsUpdated}
                onOpenManualBatch={(selected) => setManualBatchLeads(selected)}
                onGoToDiscovery={() => setActiveTab('discovery')}
                onOpenExport={() => setExportOpen(true)}
              />
            )}
            {activeTab === 'settings' && (
              <ProductProfileView
                profile={profile}
                settings={settings}
                onSaveProfile={handleSaveProfile}
                onOpenEngineSetup={() => openEngineSetup()}
              />
            )}
          </>
        )}
      </main>

      <EngineSetupModal
        open={engineModalOpen}
        settings={settings}
        initialMode={engineInitialMode}
        onClose={() => {
          setEngineModalOpen(false);
          setEngineInitialMode(null);
        }}
        onSaveSettings={handleSaveSettings}
      />

      <ManualBatchModal
        open={manualBatchLeads !== null}
        onClose={() => setManualBatchLeads(null)}
        leads={manualBatchLeads || []}
        profile={profile}
        onImportSuccess={(updatedLeads) => {
          handleLeadsUpdated(updatedLeads);
          setActiveTab('review');
        }}
      />

      <ExportBatchModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
