import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus2,
  Save,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import {
  BLANK_PRODUCT_PROFILE,
  normalizeProductProfile,
  type ProductProfile,
  type UserSettings,
} from '../shared/types.ts';

interface ProductProfileViewProps {
  profile: ProductProfile;
  settings: UserSettings;
  onSaveProfile: (next: ProductProfile) => Promise<void>;
  onOpenEngineSetup: () => void;
}

export function ProductProfileView({
  profile,
  settings,
  onSaveProfile,
  onOpenEngineSetup,
}: ProductProfileViewProps) {
  const [form, setForm] = useState<ProductProfile>(profile);
  const [tradesInput, setTradesInput] = useState(profile.targetTrades.join(', '));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const importRef = useRef<HTMLInputElement | null>(null);
  const promoBenefitRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(profile);
    setTradesInput(profile.targetTrades.join(', '));
  }, [profile]);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2400);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (form.promoCode.trim() && !form.promoBenefit.trim()) {
      setFormError(
        'Please describe what your Promo Code gives so emails explain it accurately.'
      );
      promoBenefitRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const parsedTrades = tradesInput
        .split(/[\r\n,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      await onSaveProfile({ ...form, targetTrades: parsedTrades });
      showTempNotice('Saved!');
    } finally {
      setSaving(false);
    }
  };

  const handleResetBlank = async () => {
    setFormError(null);
    setForm(BLANK_PRODUCT_PROFILE);
    setTradesInput('');
    await onSaveProfile(BLANK_PRODUCT_PROFILE);
    showTempNotice('Cleared!');
  };

  const handleExportProfileJson = () => {
    const slug =
      form.businessName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'business';
    const blob = new Blob([JSON.stringify(form, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-profile.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportProfileJson = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const merged = normalizeProductProfile(parsed);
      setForm(merged);
      setTradesInput(merged.targetTrades.join(', '));
      await onSaveProfile(merged);
      showTempNotice('Imported!');
    } catch {
      setFormError('That file does not look like a valid profile backup.');
    }
  };

  const activeAiSummary =
    settings.extractionMode === 'manual_batch'
      ? 'Copy & Paste with ChatGPT / Claude (Free)'
      : settings.extractionMode === 'local_llm'
        ? `Local AI (${settings.localConfig.modelId.trim() || 'Not configured yet'})`
        : `Connected AI (${settings.externalConfig.modelId.trim() || 'Not configured yet'})`;

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-3xl space-y-6 px-6 py-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">My Business</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tell CivicLead who you are and what you offer so every email sounds like it came from you.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap ${
            notice
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-indigo-600 hover:bg-indigo-700'
          }`}
        >
          {notice ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {notice || (saving ? 'Saving...' : 'Save Changes')}
        </button>
      </div>

      {(!form.businessName.trim() || !form.senderName.trim()) && (
        <div className="flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-900">
          <AlertCircle className="h-4 w-4 shrink-0 text-indigo-600" />
          <span>Enter your business name and your name below so we can personalize your emails.</span>
        </div>
      )}

      {formError && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{formError}</span>
        </div>
      )}

      {/* Card 1: Essential Details */}
      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Essential Details</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">
              Business or Product Name <span className="text-indigo-600">*</span>
            </span>
            <input
              type="text"
              value={form.businessName}
              placeholder="e.g., Acme Supply Co."
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">Website</span>
            <input
              type="text"
              value={form.websiteUrl}
              placeholder="e.g., https://acmesupply.com"
              onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">
              Your Name &amp; Title <span className="text-indigo-600">*</span>
            </span>
            <input
              type="text"
              value={form.senderName}
              placeholder="e.g., Jordan Taylor, Founder"
              onChange={(e) => setForm({ ...form, senderName: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">
              Short Credibility Line <span className="font-normal text-slate-400">(optional)</span>
            </span>
            <input
              type="text"
              value={form.senderContext}
              placeholder="e.g., Local family-owned supplier"
              onChange={(e) => setForm({ ...form, senderContext: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700">What do you offer?</span>
          <textarea
            rows={3}
            value={form.valueProp}
            placeholder="Describe what your product or service does and who it helps in 1-2 plain sentences..."
            onChange={(e) => setForm({ ...form, valueProp: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-slate-700">Ideal Customer Types</span>
          <input
            type="text"
            value={tradesInput}
            placeholder="e.g., Commercial Plumbers, HVAC Contractors, Roofers"
            onChange={(e) => setTradesInput(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
          />
          <span className="mt-1.5 block text-xs text-slate-500">
            Separate with commas. These appear as one-click search suggestions on Find Leads.
          </span>
        </label>
      </section>

      {/* Card 2: Offer & Closing Line (Optional) */}
      <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">
            Offer &amp; Closing Line <span className="text-sm font-normal text-slate-400">(optional)</span>
          </h2>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700">Primary Offer or Free Trial</span>
          <input
            type="text"
            value={form.standardOffer}
            placeholder="e.g., 14-day free trial, Free on-site quote, or Sample kit"
            onChange={(e) => setForm({ ...form, standardOffer: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
          />
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Promo Code</span>
            <input
              type="text"
              value={form.promoCode}
              placeholder="Leave blank if none"
              onChange={(e) => {
                setForm({ ...form, promoCode: e.target.value });
                if (!e.target.value.trim()) setFormError(null);
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="text-sm font-medium text-slate-700">
              What the Promo Code Gives{' '}
              {form.promoCode.trim() ? <span className="text-indigo-600">*</span> : null}
            </span>
            <input
              ref={promoBenefitRef}
              type="text"
              value={form.promoBenefit}
              placeholder="e.g., 50% off the first month after the trial"
              onChange={(e) => {
                setForm({ ...form, promoBenefit: e.target.value });
                if (e.target.value.trim()) setFormError(null);
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700">Helpful Proof Point or Note</span>
          <input
            type="text"
            value={form.valueSnippet}
            placeholder="e.g., Saves local teams an average of 6 hours a week"
            onChange={(e) => setForm({ ...form, valueSnippet: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-slate-700">Closing Question</span>
          <input
            type="text"
            value={form.callToAction}
            placeholder="e.g., Open to taking a look if I send over a sample?"
            onChange={(e) => setForm({ ...form, callToAction: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
          />
        </label>
      </section>

      {/* Card 3: Collapsible Technical & Advanced Settings (Closed by Default) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          aria-expanded={advancedOpen}
          className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-slate-50/80"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Technical &amp; Advanced Settings
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Email headers, link limits, AI connection, and profile backup
            </p>
          </div>
          {advancedOpen ? (
            <ChevronDown className="h-5 w-5 shrink-0 text-slate-400" />
          ) : (
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
          )}
        </button>

        {advancedOpen && (
          <div className="space-y-6 border-t border-slate-100 bg-slate-50/60 p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-600">
                  Sender Email Address (optional, used in exports)
                </span>
                <input
                  type="email"
                  value={form.senderEmail}
                  placeholder="e.g., jordan@acmesupply.com"
                  onChange={(e) => setForm({ ...form, senderEmail: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Max Links per Email</span>
                <input
                  type="number"
                  min={0}
                  max={3}
                  value={form.maxLinks}
                  onChange={(e) => setForm({ ...form, maxLinks: Number(e.target.value) || 0 })}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <div className="text-xs font-medium text-slate-500">AI Writing Connection</div>
                <div className="mt-0.5 text-sm font-semibold text-slate-900">{activeAiSummary}</div>
              </div>
              <button
                type="button"
                onClick={onOpenEngineSetup}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
                Open AI Settings
              </button>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-medium text-slate-600">Backup &amp; Reset</div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={importRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    handleImportProfileJson(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 text-slate-500" />
                  Import Profile (.json)
                </button>
                <button
                  type="button"
                  onClick={handleExportProfileJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" />
                  Export Profile (.json)
                </button>
                <button
                  type="button"
                  onClick={handleResetBlank}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 whitespace-nowrap"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Clear All Fields
                </button>
              </div>
            </div>

            <div className="font-mono text-xs text-slate-400">
              Local storage: {settings.dbPath}
            </div>
          </div>
        )}
      </section>
    </form>
  );
}
