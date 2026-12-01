import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  PROVIDER_PRESETS,
  type ExtractionMode,
  type OpenAiEngineConfig,
  type ProviderPresetId,
  type UserSettings,
} from '../shared/types.ts';

interface EngineSetupModalProps {
  open: boolean;
  settings: UserSettings;
  initialMode?: ExtractionMode | null;
  onClose: () => void;
  onSaveSettings: (next: UserSettings) => Promise<void>;
}

export function EngineSetupModal({
  open,
  settings,
  initialMode,
  onClose,
  onSaveSettings,
}: EngineSetupModalProps) {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [showApiKey, setShowApiKey] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const comboboxRef = useRef<HTMLDivElement | null>(null);

  const activeSlot: 'localConfig' | 'externalConfig' =
    draft.extractionMode === 'local_llm' ? 'localConfig' : 'externalConfig';
  const activeConfig: OpenAiEngineConfig = draft[activeSlot];

  useEffect(() => {
    if (open) {
      const nextMode = initialMode || settings.extractionMode;
      setDraft({
        ...settings,
        extractionMode: nextMode,
      });
      const slot = nextMode === 'local_llm' ? 'localConfig' : 'externalConfig';
      setAdvancedOpen(settings[slot].preset === 'custom' && nextMode !== 'manual_batch');
      setShowApiKey(false);
      setDropdownOpen(false);
      setFeedback(null);
    }
  }, [open, settings, initialMode]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [dropdownOpen]);

  const filteredModels = useMemo(() => {
    const q = activeConfig.modelId.trim().toLowerCase();
    const list = activeConfig.discoveredModels;
    if (!q) return list;
    const matches = list.filter((m) => m.toLowerCase().includes(q));
    return matches.length > 0 ? matches : list;
  }, [activeConfig.discoveredModels, activeConfig.modelId]);

  if (!open) return null;

  const updateActiveConfig = (patch: Partial<OpenAiEngineConfig>) => {
    setDraft((prev) => {
      const slot = prev.extractionMode === 'local_llm' ? 'localConfig' : 'externalConfig';
      return {
        ...prev,
        [slot]: {
          ...prev[slot],
          ...patch,
        },
      };
    });
  };

  const handleSelectPreset = (presetId: ProviderPresetId) => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.id === 'custom') {
      setAdvancedOpen(true);
    }
    setDraft((prev) => {
      const nextMode: ExtractionMode =
        preset.category === 'local'
          ? 'local_llm'
          : preset.category === 'external'
            ? 'external_api'
            : prev.extractionMode === 'manual_batch'
              ? 'external_api'
              : prev.extractionMode;
      const targetSlot = nextMode === 'local_llm' ? 'localConfig' : 'externalConfig';
      const currentSlot = prev[targetSlot];
      return {
        ...prev,
        extractionMode: nextMode,
        [targetSlot]: {
          ...currentSlot,
          preset: preset.id,
          baseUrl: preset.id === 'custom' ? currentSlot.baseUrl : preset.baseUrl,
        },
      };
    });
    setFeedback(null);
  };

  const handleFetchModels = async () => {
    if (!activeConfig.baseUrl.trim()) {
      setFeedback({ ok: false, message: 'Pick an AI Service or enter a Base URL in Technical Settings first.' });
      return;
    }
    setFetchingModels(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/ai/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: activeConfig.baseUrl.trim(),
          apiKey: activeConfig.apiKey.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          message:
            data.error ||
            'Could not load models automatically. You can still type a model name below.',
        });
        return;
      }
      const models = Array.isArray(data.models) ? (data.models as string[]) : [];
      updateActiveConfig({
        discoveredModels: models,
      });
      if (models.length > 0) {
        setDropdownOpen(true);
      }
      setFeedback({
        ok: true,
        message:
          models.length > 0
            ? `Loaded ${models.length} available model(s). Choose one from the list.`
            : 'Connected, but no models were listed. Type your model name below.',
      });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to load models',
      });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    if (!activeConfig.baseUrl.trim()) {
      setFeedback({ ok: false, message: 'Select an AI Service or enter a Base URL first.' });
      return;
    }
    if (!activeConfig.modelId.trim()) {
      setFeedback({ ok: false, message: 'Choose or type an AI Model before testing.' });
      return;
    }
    setTestingConnection(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: activeConfig.baseUrl.trim(),
          apiKey: activeConfig.apiKey.trim(),
          modelId: activeConfig.modelId.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          message: data.error || 'Connection test failed.',
        });
        return;
      }
      setFeedback({
        ok: true,
        message: `Connected! ${activeConfig.modelId.trim()} is ready (${data.latencyMs}ms).`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed',
      });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings({ ...draft, configured: true });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDismiss = async () => {
    if (!settings.configured) {
      await onSaveSettings({ ...settings, configured: true });
    }
    onClose();
  };

  const modeChoices: Array<{
    id: ExtractionMode;
    icon: typeof Sparkles;
    title: string;
    badge: string;
    badgeClasses: string;
    subtitle: string;
  }> = [
    {
      id: 'manual_batch',
      icon: Sparkles,
      title: 'Copy & Paste with ChatGPT / Claude',
      badge: 'Free · Easiest',
      badgeClasses: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      subtitle:
        'No accounts or API keys required. Copy a prompt into any AI chat you already use and paste the reply back.',
    },
    {
      id: 'external_api',
      icon: Globe,
      title: 'Connect an AI Account (Automatic)',
      badge: '1-Click Drafts',
      badgeClasses: 'border-indigo-200 bg-indigo-50 text-indigo-700',
      subtitle:
        'Generate drafts automatically inside CivicLead using OpenAI, Google Gemini, OpenRouter, or Groq.',
    },
    {
      id: 'local_llm',
      icon: Cpu,
      title: 'Local AI on This Computer',
      badge: 'Free · Private',
      badgeClasses: 'border-slate-200 bg-slate-100 text-slate-700',
      subtitle:
        'Use a local AI app running on your own computer like Ollama or LM Studio.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="engine-setup-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 id="engine-setup-title" className="text-lg font-semibold text-slate-900">
              AI Writing Settings
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose how you&apos;d like CivicLead to write your outreach emails.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close AI settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="space-y-3">
            {modeChoices.map((opt) => {
              const Icon = opt.icon;
              const active = draft.extractionMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDraft((prev) => ({ ...prev, extractionMode: opt.id }));
                    if (opt.id !== 'manual_batch') {
                      const slot = opt.id === 'local_llm' ? 'localConfig' : 'externalConfig';
                      setAdvancedOpen(draft[slot].preset === 'custom');
                    }
                    setFeedback(null);
                    setDropdownOpen(false);
                  }}
                  className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{opt.title}</span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${opt.badgeClasses}`}
                        >
                          {opt.badge}
                        </span>
                        {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />}
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{opt.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Connection Settings for Automatic / Local AI */}
          {draft.extractionMode !== 'manual_batch' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">AI Service</span>
                  <select
                    value={activeConfig.preset}
                    onChange={(e) => handleSelectPreset(e.target.value as ProviderPresetId)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                  >
                    {PROVIDER_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </label>

                {draft.extractionMode === 'external_api' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600">API Key</label>
                    <div className="mt-1.5 flex items-center rounded-xl border border-slate-200 bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={activeConfig.apiKey}
                        onChange={(e) => updateActiveConfig({ apiKey: e.target.value })}
                        autoComplete="off"
                        placeholder="Paste your API key"
                        className="w-full bg-transparent px-3.5 py-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                        className="px-3 py-2 text-slate-400 hover:text-slate-700"
                        aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                      >
                        {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* AI Model Selector */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-end gap-2">
                  <div ref={comboboxRef} className="relative min-w-[220px] flex-1">
                    <label className="block text-xs font-medium text-slate-600">AI Model</label>
                    <div className="mt-1.5 flex items-center rounded-xl border border-slate-200 bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15">
                      <input
                        type="text"
                        value={activeConfig.modelId}
                        onFocus={() => {
                          if (activeConfig.discoveredModels.length > 0) setDropdownOpen(true);
                        }}
                        onChange={(e) => {
                          updateActiveConfig({ modelId: e.target.value });
                          if (activeConfig.discoveredModels.length > 0) setDropdownOpen(true);
                        }}
                        placeholder="Type a model name or click Load Models"
                        className="w-full bg-transparent px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                      {activeConfig.discoveredModels.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDropdownOpen((v) => !v)}
                          aria-label="Toggle loaded models list"
                          className="border-l border-slate-200 px-3 py-2.5 text-slate-400 hover:text-slate-700"
                        >
                          <ChevronDown className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {dropdownOpen && activeConfig.discoveredModels.length > 0 && (
                      <div className="absolute z-20 mt-1.5 max-h-52 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                        <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                          <span>{filteredModels.length} model(s)</span>
                          <button
                            type="button"
                            onClick={() => setDropdownOpen(false)}
                            className="font-medium text-slate-600 hover:text-slate-900"
                          >
                            Close
                          </button>
                        </div>
                        {filteredModels.map((modelName) => {
                          const isSelected = activeConfig.modelId === modelName;
                          return (
                            <button
                              key={modelName}
                              type="button"
                              onClick={() => {
                                updateActiveConfig({ modelId: modelName });
                                setDropdownOpen(false);
                              }}
                              className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                                isSelected
                                  ? 'bg-indigo-50 font-medium text-indigo-700'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="truncate">{modelName}</span>
                              {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={fetchingModels || testingConnection}
                    onClick={handleFetchModels}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    {fetchingModels ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 text-indigo-600" />
                    )}
                    Load Models
                  </button>

                  <button
                    type="button"
                    disabled={testingConnection || fetchingModels}
                    onClick={handleTestConnection}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    {testingConnection ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5" />
                    )}
                    Test Connection
                  </button>
                </div>
              </div>

              {feedback && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    feedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  {feedback.message}
                </div>
              )}

              {/* Collapsible Technical / Advanced Settings */}
              <div className="border-t border-slate-200/80 pt-3">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {advancedOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  Technical / Advanced Settings
                </button>

                {advancedOpen && (
                  <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                    <label className="block">
                      <span className="text-xs font-medium text-slate-600">
                        Custom Base URL (OpenAI-compatible)
                      </span>
                      <input
                        type="text"
                        value={activeConfig.baseUrl}
                        onChange={(e) => updateActiveConfig({ baseUrl: e.target.value })}
                        placeholder="http://localhost:11434/v1"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                    </label>

                    {draft.extractionMode === 'local_llm' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Local API Key (optional)
                        </label>
                        <div className="mt-1 flex items-center rounded-xl border border-slate-200 bg-slate-50 focus-within:border-indigo-500 focus-within:bg-white">
                          <input
                            type={showApiKey ? 'text' : 'password'}
                            value={activeConfig.apiKey}
                            onChange={(e) => updateActiveConfig({ apiKey: e.target.value })}
                            autoComplete="off"
                            placeholder="Leave blank for Ollama / LM Studio"
                            className="w-full bg-transparent px-3 py-2 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiKey((v) => !v)}
                            className="px-3 py-2 text-slate-400 hover:text-slate-700"
                            aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                          >
                            {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1 font-mono text-xs text-slate-400">
                      <div>Endpoint: POST &#123;BaseURL&#125;/chat/completions</div>
                      <div>Local database path: {draft.dbPath}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={handleDismiss}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}
