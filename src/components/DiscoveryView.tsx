import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BLANK_SEARCH_CONFIG,
  SEARCH_PROVIDERS,
  type DiscoveredBusiness,
  type ExtractionMode,
  type LeadRecord,
  type ProductProfile,
  type SearchApiConfig,
  type SearchApiProvider,
  type UserSettings,
} from '../shared/types.ts';

const LAST_LOCATION_STORAGE_KEY = 'civiclead_last_location_v1';
const RECENT_LOCATIONS_STORAGE_KEY = 'civiclead_recent_locations_v1';

function suggestBroaderTrade(trade: string): string | undefined {
  const cleanTrade = (trade || '').trim().replace(/\s+/g, ' ');
  if (!cleanTrade) return undefined;
  const cleanedTradeForQuery = cleanTrade.replace(/[&/]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/[&/,]/.test(cleanTrade)) {
    const firstSeg =
      cleanTrade
        .split(/[&/,]/)[0]
        ?.replace(/\s+/g, ' ')
        .trim() || '';
    if (firstSeg && firstSeg.toLowerCase() !== cleanedTradeForQuery.toLowerCase()) {
      return firstSeg;
    }
  }
  const words = cleanedTradeForQuery.split(/\s+/).filter(Boolean);
  if (words.length >= 3) {
    return words.slice(0, 2).join(' ');
  }
  return undefined;
}

const FRIENDLY_SEARCH_LABELS: Record<SearchApiProvider, string> = {
  builtin_zero_key: 'Built-in Free Search (Default)',
  serper: 'Serper (Google Search API)',
  brave: 'Brave Search API',
  tavily: 'Tavily Search API',
  custom: 'Custom Search URL',
};

function getFriendlyStatusBadge(status: LeadRecord['status']): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'pending_review':
      return {
        label: 'Draft ready',
        classes: 'border-indigo-200 bg-indigo-50 text-indigo-700',
      };
    case 'approved':
      return {
        label: 'Saved draft',
        classes: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'sent':
      return {
        label: 'Sent',
        classes: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'rejected':
      return {
        label: 'Skipped',
        classes: 'border-slate-200 bg-slate-100 text-slate-600',
      };
    case 'crawled':
    default:
      return {
        label: 'Ready to write',
        classes: 'border-slate-200 bg-slate-100 text-slate-700',
      };
  }
}

interface DiscoveryViewProps {
  leads: LeadRecord[];
  profile: ProductProfile;
  settings: UserSettings;
  onSaveProfile: (profile: ProductProfile) => Promise<void>;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onLeadsUpdated: (leads: LeadRecord[]) => void;
  onOpenManualBatch: (selectedLeads: LeadRecord[]) => void;
  onOpenEngineSetup: (mode?: ExtractionMode) => void;
  onGoToReview: () => void;
  onGoToBusinessProfile?: () => void;
}

export function DiscoveryView({
  leads,
  profile,
  settings,
  onSaveProfile,
  onUpdateSettings,
  onLeadsUpdated,
  onOpenManualBatch,
  onOpenEngineSetup,
  onGoToReview,
  onGoToBusinessProfile,
}: DiscoveryViewProps) {
  // Search state
  const quickTrades = profile.targetTrades;
  const initialTradeAppliedRef = useRef(false);
  const [searchTrade, setSearchTrade] = useState(profile.targetTrades[0] || '');
  const [searchLocation, setSearchLocation] = useState(() => {
    try {
      return localStorage.getItem(LAST_LOCATION_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [recentLocations, setRecentLocations] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_LOCATIONS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((item) => String(item || '').trim())
        .filter(Boolean)
        .slice(0, 5);
    } catch {
      return [];
    }
  });
  const [discovering, setDiscovering] = useState(false);
  const [discoveredList, setDiscoveredList] = useState<DiscoveredBusiness[]>([]);
  const [selectedDiscoveredIds, setSelectedDiscoveredIds] = useState<string[]>([]);
  const [discoverNotice, setDiscoverNotice] = useState<{
    kind: 'rate_limited' | 'no_results' | 'api_error';
    message: string;
    broaderTrade?: string;
  } | null>(null);
  const [showSearchPromptFallback, setShowSearchPromptFallback] = useState(false);
  const [enhanceSearchOpen, setEnhanceSearchOpen] = useState(false);
  const [searchConfigDraft, setSearchConfigDraft] = useState<SearchApiConfig>(
    settings.searchConfig
  );
  const [showSearchApiKey, setShowSearchApiKey] = useState(false);
  const [savingSearchConfig, setSavingSearchConfig] = useState(false);
  const [copiedSearchPrompt, setCopiedSearchPrompt] = useState(false);
  const [copiedDomains, setCopiedDomains] = useState(false);
  const [resultsMoreOpen, setResultsMoreOpen] = useState(false);

  // Manual ingestion & leads state
  const isProfileIncomplete = !profile.businessName.trim() || !profile.senderName.trim();
  const [manualIngestionOpen, setManualIngestionOpen] = useState(false);
  const [bulkInput, setBulkInput] = useState('');
  const [singleUrl, setSingleUrl] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [crawling, setCrawling] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [justEnrichedCount, setJustEnrichedCount] = useState<number | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Quick-setup card state (shown only when profile is incomplete)
  const [draftProfile, setDraftProfile] = useState<ProductProfile>(profile);
  const [tradesInput, setTradesInput] = useState(profile.targetTrades.join(', '));
  const [quickSetupExtrasOpen, setQuickSetupExtrasOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileGuardError, setProfileGuardError] = useState<string | null>(null);
  const [missingFields, setMissingFields] = useState<{
    businessName: boolean;
    senderName: boolean;
    promoBenefit: boolean;
  }>({
    businessName: false,
    senderName: false,
    promoBenefit: false,
  });

  // Feedback & row expansion state
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [expandedLeadId, setExpandedLeadId] = useState<string | null>(null);
  const [techDetailsOpenByLeadId, setTechDetailsOpenByLeadId] = useState<Record<string, boolean>>({});
  const [editCompanyName, setEditCompanyName] = useState('');
  const [editContactName, setEditContactName] = useState('');
  const [editTradeSpecialty, setEditTradeSpecialty] = useState('');
  const [customEmailInput, setCustomEmailInput] = useState('');
  const [savingLeadId, setSavingLeadId] = useState<string | null>(null);
  const [recrawlingId, setRecrawlingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const directoryRef = useRef<HTMLElement | null>(null);
  const quickSetupRef = useRef<HTMLElement | null>(null);
  const businessNameInputRef = useRef<HTMLInputElement | null>(null);
  const senderNameInputRef = useRef<HTMLInputElement | null>(null);
  const promoBenefitInputRef = useRef<HTMLInputElement | null>(null);
  const resultsMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftProfile(profile);
    setTradesInput(profile.targetTrades.join(', '));
  }, [profile]);

  useEffect(() => {
    setSearchConfigDraft(settings.searchConfig);
  }, [settings.searchConfig]);

  useEffect(() => {
    if (!initialTradeAppliedRef.current) {
      if (searchTrade.trim()) {
        initialTradeAppliedRef.current = true;
      } else if (profile.targetTrades[0]) {
        setSearchTrade(profile.targetTrades[0]);
        initialTradeAppliedRef.current = true;
      }
    }
  }, [profile.targetTrades, searchTrade]);

  useEffect(() => {
    if (!resultsMoreOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (resultsMoreRef.current && !resultsMoreRef.current.contains(e.target as Node)) {
        setResultsMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [resultsMoreOpen]);

  const existingLeadDomains = useMemo(
    () => new Set(leads.map((l) => l.domain.toLowerCase())),
    [leads]
  );

  const newDiscoveredIds = useMemo(
    () =>
      discoveredList
        .filter((item) => !existingLeadDomains.has(item.domain.toLowerCase()))
        .map((item) => item.id),
    [discoveredList, existingLeadDomains]
  );
  const newDiscoveredCount = newDiscoveredIds.length;
  const alreadyInTargetsCount = discoveredList.length - newDiscoveredCount;

  const { duplicateAliasByLeadId, duplicateAliasIds } = useMemo(() => {
    const scoreLead = (l: LeadRecord): number => {
      let s = 0;
      if (l.status === 'sent') s += 200;
      else if (l.status === 'approved') s += 150;
      else if (l.status === 'pending_review') s += 100;
      if (l.crawlMode === 'live') s += 20;
      const email = (l.recommendedEmail || l.discoveredEmails[0]?.email || '').toLowerCase();
      const cand = l.discoveredEmails.find((e) => e.email.toLowerCase() === email);
      if (cand && !cand.isRoleFallback && cand.source !== 'mx_role_fallback') s += 10;
      return s;
    };

    const ownerByEmail = new Map<string, LeadRecord>();
    const sortedForOwnership = [...leads].sort((a, b) => scoreLead(b) - scoreLead(a));
    for (const lead of sortedForOwnership) {
      const email = (lead.recommendedEmail || lead.discoveredEmails[0]?.email || '')
        .trim()
        .toLowerCase();
      if (!email) continue;
      if (!ownerByEmail.has(email)) {
        ownerByEmail.set(email, lead);
      }
    }

    const dupMap = new Map<
      string,
      { primaryLeadId: string; primaryDomain: string; email: string }
    >();
    for (const lead of leads) {
      const email = (lead.recommendedEmail || lead.discoveredEmails[0]?.email || '')
        .trim()
        .toLowerCase();
      if (!email) continue;
      const owner = ownerByEmail.get(email);
      if (owner && owner.id !== lead.id) {
        dupMap.set(lead.id, {
          primaryLeadId: owner.id,
          primaryDomain: owner.domain,
          email,
        });
      }
    }

    return {
      duplicateAliasByLeadId: dupMap,
      duplicateAliasIds: Array.from(dupMap.keys()),
    };
  }, [leads]);

  const effectiveSelectedLeads = useMemo(() => {
    if (selectedIds.length > 0) {
      return leads.filter((l) => selectedIds.includes(l.id));
    }
    const nonDupes = leads.filter((l) => !duplicateAliasByLeadId.has(l.id));
    const unenriched = nonDupes.filter((l) => l.status === 'crawled');
    return unenriched.length > 0 ? unenriched : nonDupes;
  }, [leads, selectedIds, duplicateAliasByLeadId]);

  const searchFallbackPrompt = useMemo(() => {
    return [
      `Search the web for 20 real local "${searchTrade}" businesses operating in or near "${searchLocation}".`,
      `Exclude all directories and social sites (no yelp.com, yellowpages.com, facebook.com, bbb.org, angi.com, homeadvisor.com, linkedin.com, mapquest.com).`,
      `Return ONLY a plain list of their official company root website domains, one domain per line (for example: companyname.com).`,
    ].join('\n');
  }, [searchTrade, searchLocation]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === leads.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(leads.map((l) => l.id));
    }
  };

  const toggleDiscoveredSelect = (id: string) => {
    setSelectedDiscoveredIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllDiscovered = () => {
    if (selectedDiscoveredIds.length === discoveredList.length) {
      setSelectedDiscoveredIds([]);
    } else {
      setSelectedDiscoveredIds(discoveredList.map((d) => d.id));
    }
  };

  const isExternalSearchActive =
    settings.searchConfig.provider !== 'builtin_zero_key' &&
    ((settings.searchConfig.provider === 'custom' &&
      Boolean(settings.searchConfig.customEndpoint.trim())) ||
      (settings.searchConfig.provider !== 'custom' && Boolean(settings.searchConfig.apiKey.trim())));

  const hasUnsavedSearchDraft =
    searchConfigDraft.provider !== settings.searchConfig.provider ||
    searchConfigDraft.apiKey !== settings.searchConfig.apiKey ||
    searchConfigDraft.customEndpoint !== settings.searchConfig.customEndpoint;

  const closeSearchDrawer = () => {
    setEnhanceSearchOpen(false);
    setSearchConfigDraft(settings.searchConfig);
  };

  const rememberLocation = (loc: string) => {
    const trimmed = loc.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem(LAST_LOCATION_STORAGE_KEY, trimmed);
      setRecentLocations((prev) => {
        const next = [
          trimmed,
          ...prev.filter((item) => item.toLowerCase() !== trimmed.toLowerCase()),
        ].slice(0, 5);
        localStorage.setItem(RECENT_LOCATIONS_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    } catch {
      // Ignore browser storage quota errors
    }
  };

  const removeRecentLocation = (loc: string) => {
    setRecentLocations((prev) => {
      const next = prev.filter((item) => item.toLowerCase() !== loc.toLowerCase());
      try {
        localStorage.setItem(RECENT_LOCATIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore browser storage errors
      }
      return next;
    });
  };

  const handleSaveSearchConfig = async (nextConfig: SearchApiConfig) => {
    setSavingSearchConfig(true);
    setFeedback(null);
    try {
      await onUpdateSettings({ searchConfig: nextConfig });
      const label = FRIENDLY_SEARCH_LABELS[nextConfig.provider] || nextConfig.provider;
      setFeedback({
        type: 'info',
        text: `Search settings saved (${label}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save search settings',
      });
    } finally {
      setSavingSearchConfig(false);
    }
  };

  const handleDiscoverBusinesses = async (
    e?: React.FormEvent,
    options?: { tradeOverride?: string; forceBuiltin?: boolean }
  ) => {
    e?.preventDefault();
    const effectiveTrade = (options?.tradeOverride ?? searchTrade).trim();
    const effectiveLocation = searchLocation.trim();
    if (options?.tradeOverride !== undefined) {
      setSearchTrade(options.tradeOverride);
    }
    if (!effectiveTrade || !effectiveLocation) {
      setFeedback({
        type: 'error',
        text: 'Enter both a type of business and a city or area to search.',
      });
      return;
    }

    rememberLocation(effectiveLocation);
    setFeedback(null);
    setDiscoverNotice(null);
    setDiscovering(true);

    try {
      let configToUse: SearchApiConfig = enhanceSearchOpen
        ? searchConfigDraft
        : settings.searchConfig;

      if (options?.forceBuiltin) {
        configToUse = BLANK_SEARCH_CONFIG;
        setSearchConfigDraft(BLANK_SEARCH_CONFIG);
        await onUpdateSettings({ searchConfig: BLANK_SEARCH_CONFIG });
      } else if (enhanceSearchOpen) {
        const searchChanged =
          searchConfigDraft.provider !== settings.searchConfig.provider ||
          searchConfigDraft.apiKey !== settings.searchConfig.apiKey ||
          searchConfigDraft.customEndpoint !== settings.searchConfig.customEndpoint;
        if (searchChanged) {
          await onUpdateSettings({ searchConfig: searchConfigDraft });
        }
      }

      const res = await fetch('/api/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trade: effectiveTrade,
          location: effectiveLocation,
          searchConfig: configToUse,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed');

      const results = Array.isArray(data.results) ? (data.results as DiscoveredBusiness[]) : [];
      setDiscoveredList(results);
      const newIds = results
        .filter((r) => !existingLeadDomains.has(r.domain.toLowerCase()))
        .map((r) => r.id);
      setSelectedDiscoveredIds(newIds);

      if (results.length === 0) {
        const broaderTrade = suggestBroaderTrade(effectiveTrade);
        if (data.rateLimited) {
          setDiscoverNotice({
            kind: 'rate_limited',
            message:
              'Search is temporarily busy. Try again in a moment, broaden your search, or use an AI search prompt.',
            broaderTrade,
          });
        } else {
          setDiscoverNotice({
            kind: 'no_results',
            message: `No direct company websites matched "${effectiveTrade}" in "${effectiveLocation}". Try a slightly broader business type or use an AI search prompt.`,
            broaderTrade,
          });
        }
      } else {
        const alreadyCount = results.length - newIds.length;
        setFeedback({
          type: 'info',
          text:
            alreadyCount > 0
              ? `Found ${results.length} businesses for "${effectiveTrade}" in ${effectiveLocation} (${newIds.length} new, ${alreadyCount} already in your list).`
              : `Found ${results.length} businesses for "${effectiveTrade}" in ${effectiveLocation}. Click "Add Selected & Find Emails" to continue.`,
        });
      }
    } catch (err) {
      setDiscoverNotice({
        kind: 'api_error',
        message: err instanceof Error ? err.message : 'Search failed',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleSendDiscoveredToCrawler = async () => {
    const selected = discoveredList.filter((d) => selectedDiscoveredIds.includes(d.id));
    if (selected.length === 0) {
      setFeedback({ type: 'error', text: 'Select at least one business to add.' });
      return;
    }
    await runCrawlTargets(
      selected.map((s) => ({
        url: s.websiteUrl,
        companyName: s.companyName,
      }))
    );
    const sentIds = new Set(selected.map((s) => s.id));
    setSelectedDiscoveredIds((prev) => prev.filter((id) => !sentIds.has(id)));
  };

  const getDiscoveredExportScope = () => {
    const selected = discoveredList.filter((d) => selectedDiscoveredIds.includes(d.id));
    return selected.length > 0 ? selected : discoveredList;
  };

  const handleExportDiscoveredTxt = () => {
    const items = getDiscoveredExportScope();
    if (items.length === 0) return;
    const content = items
      .map((item) => `${item.companyName} | https://${item.domain} | ${item.locality}`)
      .join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'discovered-businesses.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
    setResultsMoreOpen(false);
  };

  const handleCopyDiscoveredDomains = async () => {
    const items = getDiscoveredExportScope();
    if (items.length === 0) return;
    await navigator.clipboard.writeText(items.map((i) => i.domain).join('\n'));
    setCopiedDomains(true);
    setTimeout(() => setCopiedDomains(false), 1800);
  };

  const handleRemoveDiscoveredRow = (id: string) => {
    setDiscoveredList((prev) => prev.filter((item) => item.id !== id));
    setSelectedDiscoveredIds((prev) => prev.filter((itemId) => itemId !== id));
  };

  const handleRemoveSelectedDiscovered = () => {
    if (selectedDiscoveredIds.length === 0) return;
    const toRemove = new Set(selectedDiscoveredIds);
    setDiscoveredList((prev) => prev.filter((item) => !toRemove.has(item.id)));
    setSelectedDiscoveredIds([]);
    setResultsMoreOpen(false);
  };

  const handleClearDiscovered = () => {
    setDiscoveredList([]);
    setSelectedDiscoveredIds([]);
    setResultsMoreOpen(false);
  };

  const runCrawlTargets = async (targets: Array<{ url: string; companyName?: string }>) => {
    if (targets.length === 0) return;
    setFeedback(null);
    setCrawling(true);
    try {
      const res = await fetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targets }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not check those websites');
      onLeadsUpdated(data.leads);
      const errCount = Array.isArray(data.errors) ? data.errors.length : 0;
      const crawledCount = Array.isArray(data.crawled) ? data.crawled.length : 0;
      setFeedback({
        type: errCount > 0 && crawledCount === 0 ? 'error' : 'info',
        text:
          errCount > 0
            ? `Added ${crawledCount} business(es). ${errCount} could not be reached (${data.errors[0]?.url}).`
            : `Added ${crawledCount} business(es) and checked for contact emails.`,
      });
      setBulkInput('');
      setSingleUrl('');
      if (crawledCount > 0) {
        setTimeout(() => {
          directoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not add websites',
      });
    } finally {
      setCrawling(false);
    }
  };

  const runCrawl = async (urls: string[]) => {
    await runCrawlTargets(urls.map((url) => ({ url })));
  };

  const handleCsvUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const tokens = text
      .split(/[\r\n,;]+/)
      .map((t) => t.trim().replace(/^["']|["']$/g, ''))
      .filter((t) => t.includes('.') && !t.toLowerCase().includes('domain'));
    if (tokens.length === 0) {
      setFeedback({ type: 'error', text: 'No valid website addresses were found in that file.' });
      return;
    }
    await runCrawl(tokens.slice(0, 25));
  };

  const ensureProfileConfiguredForOutreach = async (): Promise<boolean> => {
    const missingBusiness = !draftProfile.businessName.trim();
    const missingSender = !draftProfile.senderName.trim();
    const missingPromoBenefit =
      Boolean(draftProfile.promoCode.trim()) && !draftProfile.promoBenefit.trim();

    if (missingBusiness || missingSender || missingPromoBenefit) {
      setMissingFields({
        businessName: missingBusiness,
        senderName: missingSender,
        promoBenefit: missingPromoBenefit,
      });
      if (missingPromoBenefit) {
        setQuickSetupExtrasOpen(true);
      }
      const msg =
        missingBusiness || missingSender
          ? 'Please enter your Business Name and Your Name first so we can personalize your emails.'
          : 'Please explain what your Promo Code gives so emails describe it accurately.';
      setProfileGuardError(msg);
      setFeedback({ type: 'error', text: msg });
      setTimeout(() => {
        quickSetupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (missingBusiness) {
          businessNameInputRef.current?.focus();
        } else if (missingSender) {
          senderNameInputRef.current?.focus();
        } else {
          promoBenefitInputRef.current?.focus();
        }
      }, 60);
      return false;
    }

    setMissingFields({ businessName: false, senderName: false, promoBenefit: false });
    setProfileGuardError(null);

    const parsedTrades = tradesInput
      .split(/[\r\n,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const needsSync =
      !profile.businessName.trim() ||
      !profile.senderName.trim() ||
      draftProfile.businessName !== profile.businessName ||
      draftProfile.websiteUrl !== profile.websiteUrl ||
      draftProfile.senderName !== profile.senderName ||
      draftProfile.valueProp !== profile.valueProp ||
      draftProfile.promoCode !== profile.promoCode ||
      draftProfile.promoBenefit !== profile.promoBenefit ||
      parsedTrades.join(',') !== profile.targetTrades.join(',');

    if (needsSync) {
      const nextProfile: ProductProfile = {
        ...draftProfile,
        websiteUrl: draftProfile.websiteUrl.trim(),
        targetTrades: parsedTrades,
      };
      await onSaveProfile(nextProfile);
    }

    return true;
  };

  const handleOpenManualBatchClick = async () => {
    if (effectiveSelectedLeads.length === 0) {
      setFeedback({ type: 'error', text: 'Add or select at least one business first.' });
      return;
    }
    const ok = await ensureProfileConfiguredForOutreach();
    if (!ok) return;
    onOpenManualBatch(effectiveSelectedLeads);
  };

  const handleEnrich = async () => {
    if (effectiveSelectedLeads.length === 0) {
      setFeedback({ type: 'error', text: 'Add or select at least one business first.' });
      return;
    }
    const ok = await ensureProfileConfiguredForOutreach();
    if (!ok) return;
    if (settings.extractionMode === 'manual_batch') {
      onOpenManualBatch(effectiveSelectedLeads);
      return;
    }

    const activeConfig =
      settings.extractionMode === 'local_llm' ? settings.localConfig : settings.externalConfig;
    if (!activeConfig.baseUrl.trim() || !activeConfig.modelId.trim()) {
      setFeedback({
        type: 'error',
        text: 'Finish connecting your AI account in AI Settings first (or switch to free Copy & Paste).',
      });
      onOpenEngineSetup(settings.extractionMode);
      return;
    }

    setFeedback(null);
    setJustEnrichedCount(null);
    setEnriching(true);
    try {
      const res = await fetch('/api/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadIds: effectiveSelectedLeads.map((l) => l.id),
          overrideMode: settings.extractionMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate emails');
      onLeadsUpdated(data.leads);
      const count = data.enriched?.length || 0;
      setJustEnrichedCount(count);
      setFeedback({
        type: 'info',
        text: `${count} personalized email draft${count === 1 ? ' is' : 's are'} ready in Email Drafts.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not generate emails',
      });
    } finally {
      setEnriching(false);
    }
  };

  const handleDeleteLead = async (id: string) => {
    const res = await fetch(`/api/leads/${id}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      onLeadsUpdated(data.leads);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
      if (expandedLeadId === id) setExpandedLeadId(null);
    }
  };

  const toggleExpandLead = (lead: LeadRecord) => {
    if (expandedLeadId === lead.id) {
      setExpandedLeadId(null);
      return;
    }
    setExpandedLeadId(lead.id);
    setEditCompanyName(lead.companyName || '');
    setEditContactName(lead.primaryContactName || '');
    setEditTradeSpecialty(lead.tradeSpecialty || '');
    setCustomEmailInput('');
  };

  const handlePatchLead = async (
    leadId: string,
    patch: Partial<LeadRecord>,
    successMsg: string
  ) => {
    setSavingLeadId(leadId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update business');
      onLeadsUpdated(data.leads);
      setFeedback({ type: 'info', text: successMsg });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update business',
      });
    } finally {
      setSavingLeadId(null);
    }
  };

  const handleRecrawlLead = async (lead: LeadRecord) => {
    setRecrawlingId(lead.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls: [lead.domain],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not refresh website');
      onLeadsUpdated(data.leads);
      const updated = (data.leads as LeadRecord[]).find((l) => l.domain === lead.domain);
      if (updated && expandedLeadId === lead.id) {
        setEditCompanyName(updated.companyName || '');
        setEditContactName(updated.primaryContactName || '');
        setEditTradeSpecialty(updated.tradeSpecialty || '');
      }
      setFeedback({
        type: 'info',
        text: `Refreshed ${lead.domain}${updated?.discoveredEmails.length ? ` · ${updated.discoveredEmails.length} email(s) found` : ''}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not refresh website',
      });
    } finally {
      setRecrawlingId(null);
    }
  };

  const handleBatchDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/leads/batch', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not remove selected businesses');
      onLeadsUpdated(data.leads);
      if (expandedLeadId && selectedIds.includes(expandedLeadId)) {
        setExpandedLeadId(null);
      }
      setSelectedIds([]);
      setFeedback({
        type: 'info',
        text: `Removed ${data.deletedCount ?? selectedIds.length} business(es) from your list.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not remove selected businesses',
      });
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleBatchRecrawlSelected = async () => {
    const selectedLeads = leads.filter((l) => selectedIds.includes(l.id));
    if (selectedLeads.length === 0) return;
    setFeedback(null);
    setCrawling(true);
    try {
      const domains = selectedLeads.map((l) => l.domain);
      let latestLeads = leads;
      let totalCrawled = 0;
      for (let i = 0; i < domains.length; i += 25) {
        const chunk = domains.slice(i, i + 25);
        const res = await fetch('/api/crawl', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: chunk }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not refresh selected websites');
        latestLeads = data.leads;
        totalCrawled += Array.isArray(data.crawled) ? data.crawled.length : chunk.length;
      }
      onLeadsUpdated(latestLeads);
      setFeedback({
        type: 'info',
        text: `Refreshed website info for ${totalCrawled} business(es).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not refresh selected websites',
      });
    } finally {
      setCrawling(false);
    }
  };

  const handleClearEntireTable = async () => {
    setBulkDeleting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/leads/batch', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not clear list');
      onLeadsUpdated(data.leads);
      setSelectedIds([]);
      setExpandedLeadId(null);
      setConfirmClearAll(false);
      setFeedback({
        type: 'info',
        text: `Removed all ${data.deletedCount ?? 0} business(es). Your list is empty and ready.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not clear list',
      });
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeduplicateAliases = async () => {
    if (duplicateAliasIds.length === 0) return;
    setBulkDeleting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/leads/batch', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: duplicateAliasIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not remove duplicate emails');
      onLeadsUpdated(data.leads);
      if (expandedLeadId && duplicateAliasIds.includes(expandedLeadId)) {
        setExpandedLeadId(null);
      }
      setSelectedIds((prev) => prev.filter((id) => !duplicateAliasIds.includes(id)));
      setFeedback({
        type: 'info',
        text: `Removed ${data.deletedCount ?? duplicateAliasIds.length} duplicate entry so each email is contacted once.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not remove duplicate emails',
      });
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleSaveQuickSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const missingBusiness = !draftProfile.businessName.trim();
    const missingSender = !draftProfile.senderName.trim();
    const missingPromoBenefit =
      Boolean(draftProfile.promoCode.trim()) && !draftProfile.promoBenefit.trim();

    if (missingBusiness || missingSender || missingPromoBenefit) {
      setMissingFields({
        businessName: missingBusiness,
        senderName: missingSender,
        promoBenefit: missingPromoBenefit,
      });
      if (missingPromoBenefit) {
        setQuickSetupExtrasOpen(true);
      }
      setProfileGuardError(
        missingBusiness || missingSender
          ? 'Please enter both your Business Name and Your Name.'
          : 'Please describe what your Promo Code gives.'
      );
      if (missingBusiness) {
        businessNameInputRef.current?.focus();
      } else if (missingSender) {
        senderNameInputRef.current?.focus();
      } else {
        promoBenefitInputRef.current?.focus();
      }
      return;
    }

    setSavingProfile(true);
    setFeedback(null);
    setProfileGuardError(null);
    setMissingFields({ businessName: false, senderName: false, promoBenefit: false });
    try {
      const parsedTrades = tradesInput
        .split(/[\r\n,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const nextProfile: ProductProfile = {
        ...draftProfile,
        websiteUrl: draftProfile.websiteUrl.trim(),
        targetTrades: parsedTrades,
      };
      await onSaveProfile(nextProfile);
      if (parsedTrades.length > 0 && !searchTrade.trim()) {
        setSearchTrade(parsedTrades[0]);
      }
      setFeedback({
        type: 'info',
        text: `Saved! Your emails will be personalized for ${nextProfile.businessName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save your business details',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const enrichedDraftCount = leads.filter(
    (l) => l.status === 'pending_review' || l.status === 'approved'
  ).length;
  const targetCount = effectiveSelectedLeads.length;
  const isManualMode = settings.extractionMode === 'manual_batch';

  const activeModeLabel =
    settings.extractionMode === 'manual_batch'
      ? 'Copy & Paste (Free)'
      : settings.extractionMode === 'local_llm'
        ? settings.localConfig.modelId.trim() || 'Local AI'
        : settings.externalConfig.modelId.trim() || 'Connected AI';

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-6 py-8">
      {/* Global Feedback Banner */}
      {feedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-indigo-200 bg-indigo-50/80 text-indigo-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            ) : (
              <Check className="h-4 w-4 shrink-0 text-indigo-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <div className="flex items-center gap-3">
            {leads.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  directoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
              >
                Jump to your {leads.length} lead{leads.length === 1 ? '' : 's'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss message"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/60 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Gentle Quick-Setup Card (only when profile is incomplete) */}
      {isProfileIncomplete && (
        <section
          ref={quickSetupRef}
          className="rounded-2xl border border-indigo-200/80 bg-indigo-50/60 p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
        >
          <form onSubmit={handleSaveQuickSetup} className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Welcome! Tell us about your business
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  We use this to personalize your emails. You can edit more details anytime in{' '}
                  {onGoToBusinessProfile ? (
                    <button
                      type="button"
                      onClick={onGoToBusinessProfile}
                      className="font-medium text-indigo-600 hover:underline"
                    >
                      My Business
                    </button>
                  ) : (
                    'My Business'
                  )}
                  .
                </p>
              </div>
            </div>

            {profileGuardError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{profileGuardError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="quick-business-name"
                  className="block text-sm font-medium text-slate-700"
                >
                  Your Business Name <span className="text-indigo-600">*</span>
                </label>
                <input
                  id="quick-business-name"
                  ref={businessNameInputRef}
                  type="text"
                  value={draftProfile.businessName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftProfile({ ...draftProfile, businessName: val });
                    if (val.trim()) {
                      setMissingFields((prev) => ({ ...prev, businessName: false }));
                      if (draftProfile.senderName.trim()) setProfileGuardError(null);
                    }
                  }}
                  placeholder="e.g., Acme Supply Co."
                  className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                    missingFields.businessName
                      ? 'border-rose-400 ring-2 ring-rose-500/20'
                      : 'border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="quick-sender-name"
                  className="block text-sm font-medium text-slate-700"
                >
                  Your Name (for sign-off) <span className="text-indigo-600">*</span>
                </label>
                <input
                  id="quick-sender-name"
                  ref={senderNameInputRef}
                  type="text"
                  value={draftProfile.senderName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftProfile({ ...draftProfile, senderName: val });
                    if (val.trim()) {
                      setMissingFields((prev) => ({ ...prev, senderName: false }));
                      if (draftProfile.businessName.trim()) setProfileGuardError(null);
                    }
                  }}
                  placeholder="e.g., Jordan Taylor, Founder"
                  className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                    missingFields.senderName
                      ? 'border-rose-400 ring-2 ring-rose-500/20'
                      : 'border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15'
                  }`}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="quick-value-prop"
                className="block text-sm font-medium text-slate-700"
              >
                What do you offer? (1–2 sentences)
              </label>
              <textarea
                id="quick-value-prop"
                rows={2}
                value={draftProfile.valueProp}
                onChange={(e) => setDraftProfile({ ...draftProfile, valueProp: e.target.value })}
                placeholder="e.g., We help local contractors book more jobs without chasing leads manually."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            {quickSetupExtrasOpen && (
              <div className="space-y-4 rounded-xl border border-indigo-200/70 bg-white/80 p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      Website (optional)
                    </label>
                    <input
                      type="text"
                      value={draftProfile.websiteUrl}
                      onChange={(e) =>
                        setDraftProfile({ ...draftProfile, websiteUrl: e.target.value })
                      }
                      placeholder="https://yourbusiness.com"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      Customer types you target (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={tradesInput}
                      onChange={(e) => setTradesInput(e.target.value)}
                      placeholder="e.g., Plumbers, Roofers, HVAC"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      Promo code (optional)
                    </label>
                    <input
                      type="text"
                      value={draftProfile.promoCode}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftProfile({ ...draftProfile, promoCode: val });
                        if (!val.trim()) {
                          setMissingFields((prev) => ({ ...prev, promoBenefit: false }));
                        }
                      }}
                      placeholder="Optional"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600">
                      What does the promo code give?{' '}
                      {draftProfile.promoCode.trim() ? (
                        <span className="text-indigo-600">*</span>
                      ) : (
                        '(optional)'
                      )}
                    </label>
                    <input
                      ref={promoBenefitInputRef}
                      type="text"
                      value={draftProfile.promoBenefit}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftProfile({ ...draftProfile, promoBenefit: val });
                        if (val.trim()) {
                          setMissingFields((prev) => ({ ...prev, promoBenefit: false }));
                          if (draftProfile.businessName.trim() && draftProfile.senderName.trim()) {
                            setProfileGuardError(null);
                          }
                        }
                      }}
                      placeholder="e.g., 20% off your first order"
                      className={`mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                        missingFields.promoBenefit
                          ? 'border-rose-400 ring-2 ring-rose-500/20'
                          : 'border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15'
                      }`}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => setQuickSetupExtrasOpen((v) => !v)}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900 hover:underline"
              >
                {quickSetupExtrasOpen
                  ? 'Hide extra fields'
                  : 'Add website, target industries, or promo code'}
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {savingProfile ? 'Saving...' : 'Save & Continue'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Card 1: Find Local Businesses */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Find local businesses</h1>
            <p className="mt-1 text-sm text-slate-600">
              Enter a type of business and a location to find companies and their contact emails.
            </p>
          </div>
          {isExternalSearchActive && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
              {FRIENDLY_SEARCH_LABELS[settings.searchConfig.provider]}
            </span>
          )}
        </div>

        <form onSubmit={handleDiscoverBusinesses} className="mt-5 space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-5">
              <label htmlFor="search-trade" className="block text-xs font-medium text-slate-600">
                Type of business
              </label>
              <div className="relative mt-1.5">
                <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="search-trade"
                  type="text"
                  value={searchTrade}
                  onChange={(e) => setSearchTrade(e.target.value)}
                  placeholder="e.g., Plumbers, Roofers, Dentists"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </div>
            </div>

            <div className="md:col-span-4">
              <label htmlFor="search-location" className="block text-xs font-medium text-slate-600">
                City or area
              </label>
              <div className="relative mt-1.5">
                <MapPin className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="search-location"
                  type="text"
                  value={searchLocation}
                  onChange={(e) => setSearchLocation(e.target.value)}
                  placeholder="e.g., Austin, TX"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </div>
              {recentLocations.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {recentLocations.map((loc) => (
                    <span
                      key={loc}
                      className={`inline-flex items-center rounded-full border text-xs transition-colors ${
                        searchLocation.trim().toLowerCase() === loc.toLowerCase()
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSearchLocation(loc)}
                        className="py-1 pr-2 pl-3 font-medium hover:text-slate-900 whitespace-nowrap"
                      >
                        {loc}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRecentLocation(loc)}
                        aria-label={`Remove saved location ${loc}`}
                        className="rounded-r-full pr-2 py-1 text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-start md:col-span-3 md:pt-5.5">
              <button
                type="submit"
                disabled={discovering}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
              >
                {discovering ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                {discovering ? 'Searching...' : 'Search'}
              </button>
            </div>
          </div>

          {quickTrades.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {quickTrades.map((trade) => (
                <button
                  key={trade}
                  type="button"
                  onClick={() => setSearchTrade(trade)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    searchTrade === trade
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {trade}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Subtle Utility Row */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setManualIngestionOpen((v) => !v)}
            aria-expanded={manualIngestionOpen}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5 text-indigo-600" />
            {manualIngestionOpen ? 'Hide manual entry' : 'Add websites manually or upload CSV'}
          </button>

          <button
            type="button"
            onClick={() => (enhanceSearchOpen ? closeSearchDrawer() : setEnhanceSearchOpen(true))}
            aria-expanded={enhanceSearchOpen}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Advanced search options</span>
            {enhanceSearchOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Manual Website Entry Drawer */}
        {manualIngestionOpen && (
          <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50/80 p-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Add websites directly</h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Paste company website addresses or upload a spreadsheet (.csv) and we&apos;ll look up their contact emails.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (singleUrl.trim()) runCrawl([singleUrl.trim()]);
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={singleUrl}
                onChange={(e) => setSingleUrl(e.target.value)}
                placeholder="Add a single website (e.g. companyname.com)"
                className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
              <button
                type="submit"
                disabled={crawling || !singleUrl.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="h-4 w-4 text-indigo-600" />
                Check Website
              </button>
            </form>

            <div>
              <label htmlFor="bulk-urls" className="block text-xs font-medium text-slate-600">
                Or paste a list of websites (one per line, up to 25)
              </label>
              <textarea
                id="bulk-urls"
                rows={4}
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder={'exampleplumbing.com\nacmeheating.com'}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={(e) => {
                  handleCsvUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={crawling}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileUp className="h-4 w-4 text-slate-500" />
                Upload CSV
              </button>
              <button
                type="button"
                disabled={crawling || !bulkInput.trim()}
                onClick={() =>
                  runCrawl(
                    bulkInput
                      .split(/[\r\n,]+/)
                      .map((s) => s.trim())
                      .filter(Boolean)
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
              >
                {crawling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
                {crawling ? 'Checking Websites...' : 'Add Websites'}
              </button>
            </div>
          </div>
        )}

        {/* Advanced Search Options Drawer (Closed by Default) */}
        {enhanceSearchOpen && (
          <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50/80 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Technical Search Settings
                  </span>
                  {hasUnsavedSearchDraft && (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      Unsaved changes
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  Leave on Built-in Free Search, or optionally plug in a third-party search API key.
                </p>
              </div>
              <button
                type="button"
                onClick={closeSearchDrawer}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <label className="block md:col-span-5">
                <span className="text-xs font-medium text-slate-600">Search Provider</span>
                <select
                  value={searchConfigDraft.provider}
                  onChange={(e) => {
                    const nextProvider = e.target.value as SearchApiProvider;
                    setSearchConfigDraft((prev) => {
                      if (nextProvider === 'builtin_zero_key') {
                        return { provider: 'builtin_zero_key', apiKey: '', customEndpoint: '' };
                      }
                      const nextApiKey =
                        nextProvider === settings.searchConfig.provider
                          ? prev.apiKey || settings.searchConfig.apiKey
                          : prev.apiKey.startsWith('••••••••')
                            ? ''
                            : prev.apiKey;
                      return {
                        ...prev,
                        provider: nextProvider,
                        apiKey: nextApiKey,
                      };
                    });
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                >
                  {SEARCH_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {FRIENDLY_SEARCH_LABELS[p.id]}
                    </option>
                  ))}
                </select>
              </label>

              {searchConfigDraft.provider !== 'builtin_zero_key' && (
                <div className="md:col-span-7">
                  <label className="block text-xs font-medium text-slate-600">
                    Search API Key{' '}
                    {searchConfigDraft.provider === 'custom' ? '(optional)' : ''}
                  </label>
                  <div className="mt-1 flex items-center rounded-xl border border-slate-200 bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15">
                    <input
                      type={showSearchApiKey ? 'text' : 'password'}
                      value={searchConfigDraft.apiKey}
                      onChange={(e) =>
                        setSearchConfigDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                      }
                      autoComplete="off"
                      placeholder="Paste search API key"
                      className="w-full bg-transparent px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSearchApiKey((v) => !v)}
                      className="px-3 py-2 text-slate-400 hover:text-slate-700"
                      aria-label={showSearchApiKey ? 'Hide Search API key' : 'Show Search API key'}
                    >
                      {showSearchApiKey ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {searchConfigDraft.provider === 'custom' && (
              <label className="block">
                <span className="text-xs font-medium text-slate-600">
                  Custom Search Endpoint URL
                </span>
                <input
                  type="text"
                  value={searchConfigDraft.customEndpoint}
                  onChange={(e) =>
                    setSearchConfigDraft((prev) => ({ ...prev, customEndpoint: e.target.value }))
                  }
                  placeholder="https://search.example.com/api/search?q={query}"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowSearchPromptFallback((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {showSearchPromptFallback
                  ? 'Hide AI Search Prompt'
                  : 'Use an AI Search Prompt instead'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingSearchConfig}
                  onClick={() => {
                    setSearchConfigDraft(BLANK_SEARCH_CONFIG);
                    handleSaveSearchConfig(BLANK_SEARCH_CONFIG);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  Reset to Default
                </button>
                <button
                  type="button"
                  disabled={savingSearchConfig}
                  onClick={() => handleSaveSearchConfig(searchConfigDraft)}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingSearchConfig ? 'Saving...' : 'Save Search Settings'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* AI Search Prompt Fallback Drawer */}
        {showSearchPromptFallback && (
          <div className="mt-4 space-y-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Find businesses with ChatGPT, Claude, or Gemini
                </h3>
                <p className="text-xs text-slate-600">
                  Copy this prompt into any AI chat with web search, then paste the websites into &ldquo;Add websites manually&rdquo;.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(searchFallbackPrompt);
                    setCopiedSearchPrompt(true);
                    setTimeout(() => setCopiedSearchPrompt(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
                >
                  {copiedSearchPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedSearchPrompt ? 'Copied!' : 'Copy Prompt'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSearchPromptFallback(false)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Hide
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3.5 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
              {searchFallbackPrompt}
            </pre>
            <p className="text-xs text-slate-600">
              Got your list?{' '}
              <button
                type="button"
                onClick={() => setManualIngestionOpen(true)}
                className="font-semibold text-indigo-600 hover:underline"
              >
                Open manual website entry
              </button>{' '}
              to paste them in.
            </p>
          </div>
        )}

        {/* Contextual Empty / Retry Notice */}
        {discoverNotice && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              discoverNotice.kind === 'api_error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  discoverNotice.kind === 'api_error' ? 'text-rose-600' : 'text-amber-600'
                }`}
              />
              <span>{discoverNotice.message}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {discoverNotice.kind === 'api_error' && (
                <>
                  <button
                    type="button"
                    disabled={discovering}
                    onClick={() => handleDiscoverBusinesses(undefined, { forceBuiltin: true })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Switch to Free Search &amp; Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnhanceSearchOpen(true)}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Search Settings
                  </button>
                </>
              )}

              {discoverNotice.kind === 'no_results' && discoverNotice.broaderTrade && (
                <button
                  type="button"
                  disabled={discovering}
                  onClick={() =>
                    handleDiscoverBusinesses(undefined, {
                      tradeOverride: discoverNotice.broaderTrade,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <Search className="h-3.5 w-3.5" />
                  Try &ldquo;{discoverNotice.broaderTrade}&rdquo;
                </button>
              )}

              {discoverNotice.kind !== 'api_error' && (
                <>
                  <button
                    type="button"
                    disabled={discovering}
                    onClick={() => handleDiscoverBusinesses()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Try Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSearchPromptFallback(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Use AI Search Prompt
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Search Results Preview */}
        {discoveredList.length > 0 && (
          <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3.5">
              <div className="text-sm text-slate-700">
                <span className="font-semibold text-slate-900">
                  Found {discoveredList.length} business{discoveredList.length === 1 ? '' : 'es'}
                </span>
                {alreadyInTargetsCount > 0 && (
                  <span className="ml-2 text-xs text-slate-500">
                    ({newDiscoveredCount} new · {alreadyInTargetsCount} already in list)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {alreadyInTargetsCount > 0 && newDiscoveredCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedDiscoveredIds(newDiscoveredIds)}
                    className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                  >
                    Select new only ({newDiscoveredCount})
                  </button>
                )}

                <div ref={resultsMoreRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setResultsMoreOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <MoreHorizontal className="h-4 w-4 text-slate-500" />
                    More
                  </button>

                  {resultsMoreOpen && (
                    <div className="absolute right-0 z-20 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                      <button
                        type="button"
                        onClick={handleCopyDiscoveredDomains}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {copiedDomains ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        {copiedDomains ? 'Copied websites!' : 'Copy websites'}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportDiscoveredTxt}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5 text-slate-400" />
                        Download list (.txt)
                      </button>
                      {selectedDiscoveredIds.length > 0 && (
                        <button
                          type="button"
                          onClick={handleRemoveSelectedDiscovered}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove selected ({selectedDiscoveredIds.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleClearDiscovered}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <X className="h-3.5 w-3.5 text-slate-400" />
                        Clear results
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={crawling || selectedDiscoveredIds.length === 0}
                  onClick={handleSendDiscoveredToCrawler}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {crawling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  {crawling
                    ? 'Finding Emails...'
                    : `Add Selected & Find Emails (${selectedDiscoveredIds.length})`}
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={
                          selectedDiscoveredIds.length === discoveredList.length &&
                          discoveredList.length > 0
                        }
                        onChange={toggleSelectAllDiscovered}
                        aria-label="Select all discovered businesses"
                        className="h-4 w-4 rounded accent-indigo-600"
                      />
                    </th>
                    <th className="px-4 py-2.5 font-medium">Business</th>
                    <th className="px-4 py-2.5 font-medium">Website</th>
                    <th className="px-4 py-2.5 font-medium">Location</th>
                    <th className="w-12 px-4 py-2.5 text-right font-medium">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {discoveredList.map((item) => {
                    const alreadyInTargets = existingLeadDomains.has(item.domain.toLowerCase());
                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors hover:bg-slate-50/80 ${
                          alreadyInTargets ? 'opacity-70' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedDiscoveredIds.includes(item.id)}
                            onChange={() => toggleDiscoveredSelect(item.id)}
                            aria-label={`Select ${item.companyName}`}
                            className="h-4 w-4 rounded accent-indigo-600"
                          />
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{item.companyName}</td>
                        <td className="px-4 py-3 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={`https://${item.domain}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                            >
                              {item.domain}
                              <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
                            </a>
                            {alreadyInTargets && (
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                Already in list
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {item.locality}
                          {item.categories ? ` · ${item.categories}` : ''}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveDiscoveredRow(item.id)}
                            aria-label={`Remove ${item.domain}`}
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Card 2: Your Leads */}
      <section
        ref={directoryRef}
        id="target-directory"
        className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
      >
        {/* Header Bar with Primary Write Emails CTA */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-slate-900">Your Leads</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
                {leads.length} {leads.length === 1 ? 'business' : 'businesses'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>
                Writing with: <strong className="font-medium text-slate-700">{activeModeLabel}</strong>{' '}
                <button
                  type="button"
                  onClick={() => onOpenEngineSetup()}
                  className="font-medium text-indigo-600 hover:underline"
                >
                  Change
                </button>
              </span>
              {!isProfileIncomplete && onGoToBusinessProfile && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sending as <strong className="font-medium text-slate-700">{profile.businessName}</strong>{' '}
                    <button
                      type="button"
                      onClick={onGoToBusinessProfile}
                      className="font-medium text-indigo-600 hover:underline"
                    >
                      Edit business info
                    </button>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isManualMode ? (
              <button
                type="button"
                disabled={targetCount === 0}
                onClick={handleOpenManualBatchClick}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" />
                <span>Write Emails with ChatGPT / Claude ({targetCount})</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={enriching || targetCount === 0}
                onClick={handleEnrich}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                {enriching ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Writing emails... ({targetCount})</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Write Personalized Emails ({targetCount})</span>
                  </>
                )}
              </button>
            )}

            {enrichedDraftCount > 0 && (
              <button
                type="button"
                onClick={onGoToReview}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 whitespace-nowrap"
              >
                <Mail className="h-4 w-4" />
                <span>View Email Drafts ({enrichedDraftCount}) →</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Progress & Celebration Strips */}
        {enriching && (
          <div className="flex items-center justify-between gap-3 border-b border-indigo-100 bg-indigo-50/70 px-6 py-3 text-sm text-indigo-900">
            <div className="flex items-center gap-2.5">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>
                Writing personalized emails for {effectiveSelectedLeads.length} business
                {effectiveSelectedLeads.length === 1 ? '' : 'es'}...
              </span>
            </div>
          </div>
        )}

        {justEnrichedCount !== null && justEnrichedCount > 0 && !enriching && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200/80 bg-emerald-50 px-6 py-3.5 text-sm text-emerald-900">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                <strong>{justEnrichedCount}</strong> personalized email draft
                {justEnrichedCount === 1 ? ' is' : 's are'} ready!
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToReview}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
            >
              Review &amp; Send →
            </button>
          </div>
        )}

        {leads.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <Search className="h-5 w-5" />
            </div>
            <p className="mt-4 text-base font-semibold text-slate-900">No businesses added yet</p>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              Search for local businesses above or add websites manually to get started.
            </p>
          </div>
        ) : (
          <div>
            {/* Clean Table Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === leads.length && leads.length > 0}
                    onChange={toggleSelectAll}
                    aria-label="Select all targets"
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>
                    {selectedIds.length > 0
                      ? `${selectedIds.length} of ${leads.length} selected`
                      : `Select all (${leads.length})`}
                  </span>
                </label>

                {selectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-l border-slate-200 pl-3">
                    <button
                      type="button"
                      disabled={crawling || bulkDeleting}
                      onClick={handleBatchRecrawlSelected}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      {crawling ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3 text-indigo-600" />
                      )}
                      Refresh info ({selectedIds.length})
                    </button>

                    <button
                      type="button"
                      disabled={bulkDeleting || crawling}
                      onClick={handleBatchDeleteSelected}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      {bulkDeleting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      Remove ({selectedIds.length})
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {duplicateAliasIds.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkDeleting || crawling}
                    onClick={handleDeduplicateAliases}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    Remove duplicate emails ({duplicateAliasIds.length})
                  </button>
                )}

                {confirmClearAll ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-700">
                      Remove all {leads.length} businesses?
                    </span>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={handleClearEntireTable}
                      className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
                    >
                      Yes, clear all
                    </button>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() => setConfirmClearAll(false)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={bulkDeleting || crawling}
                    onClick={() => setConfirmClearAll(true)}
                    className="text-xs font-medium text-slate-500 transition-colors hover:text-rose-600 disabled:opacity-50 whitespace-nowrap"
                  >
                    Clear all
                  </button>
                )}
              </div>
            </div>

            {/* Simplified 4-Column Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/40 text-xs text-slate-500">
                    <th className="w-12 px-6 py-3" />
                    <th className="px-4 py-3 font-medium">Business</th>
                    <th className="px-4 py-3 font-medium">Contact Email</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="w-14 px-6 py-3 text-right font-medium">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.map((lead) => {
                    const activeEmail = lead.recommendedEmail || lead.discoveredEmails[0]?.email || '';
                    const activeCandidate =
                      lead.discoveredEmails.find(
                        (e) => e.email.toLowerCase() === activeEmail.toLowerCase()
                      ) || lead.discoveredEmails[0];
                    const isExpanded = expandedLeadId === lead.id;
                    const duplicateInfo = duplicateAliasByLeadId.get(lead.id);
                    const statusBadge = getFriendlyStatusBadge(lead.status);
                    const techOpen = Boolean(techDetailsOpenByLeadId[lead.id]);

                    return (
                      <Fragment key={lead.id}>
                        <tr
                          onClick={() => toggleExpandLead(lead)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded ? 'bg-indigo-50/40' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td
                            className="px-6 py-3.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(lead.id)}
                                onChange={() => toggleSelect(lead.id)}
                                aria-label={`Select ${lead.domain}`}
                                className="h-4 w-4 rounded accent-indigo-600"
                              />
                              <button
                                type="button"
                                onClick={() => toggleExpandLead(lead)}
                                aria-label={`Expand ${lead.companyName || lead.domain}`}
                                className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4 text-indigo-600" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-slate-900">
                              {lead.companyName || lead.domain}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                              <a
                                href={`https://${lead.domain}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                              >
                                {lead.domain}
                                <ExternalLink className="h-3 w-3 shrink-0 opacity-75" />
                              </a>
                              {lead.tradeSpecialty ? (
                                <span className="text-slate-500">· {lead.tradeSpecialty}</span>
                              ) : null}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            {activeEmail ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm text-slate-800">{activeEmail}</span>
                                  {activeCandidate?.mxValid && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                      Verified
                                    </span>
                                  )}
                                </div>
                                {duplicateInfo && (
                                  <div className="text-xs text-amber-700">
                                    Shared with {duplicateInfo.primaryDomain}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                No email found · Add
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadge.classes}`}
                            >
                              {statusBadge.label}
                            </span>
                          </td>

                          <td
                            className="px-6 py-3.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleDeleteLead(lead.id)}
                              aria-label={`Remove ${lead.domain}`}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={5} className="border-t border-slate-200/70 p-6">
                              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                                {/* Contact Emails */}
                                <div className="space-y-3 lg:col-span-7">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h4 className="text-sm font-semibold text-slate-900">
                                      Contact Emails
                                    </h4>
                                    {activeEmail && (
                                      <span className="text-xs text-slate-500">
                                        Sending to: <strong className="text-slate-800">{activeEmail}</strong>
                                      </span>
                                    )}
                                  </div>

                                  {lead.discoveredEmails.length > 0 ? (
                                    <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                                      {lead.discoveredEmails.map((cand, idx) => {
                                        const isSelectedPrimary =
                                          cand.email.toLowerCase() === activeEmail.toLowerCase();
                                        return (
                                          <div
                                            key={`${cand.email}-${idx}`}
                                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                                              isSelectedPrimary
                                                ? 'border-indigo-200 bg-indigo-50/60'
                                                : 'border-slate-200 bg-white'
                                            }`}
                                          >
                                            <div className="min-w-0 flex-1">
                                              <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-medium text-slate-900">
                                                  {cand.email}
                                                </span>
                                                {cand.mxValid && (
                                                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                                    Verified
                                                  </span>
                                                )}
                                                {cand.source === 'manual_custom' && (
                                                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                                                    Added by you
                                                  </span>
                                                )}
                                              </div>
                                            </div>

                                            <button
                                              type="button"
                                              disabled={savingLeadId === lead.id || isSelectedPrimary}
                                              onClick={() =>
                                                handlePatchLead(
                                                  lead.id,
                                                  { recommendedEmail: cand.email },
                                                  `Contact email updated to ${cand.email}.`
                                                )
                                              }
                                              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                                                isSelectedPrimary
                                                  ? 'bg-indigo-600 text-white'
                                                  : 'border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-700'
                                              }`}
                                            >
                                              {isSelectedPrimary ? 'Selected' : 'Use this'}
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-4 text-sm text-slate-600">
                                      No email addresses were found on their website. You can add one below.
                                    </div>
                                  )}

                                  {/* Add an Email Address */}
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      const cleaned = customEmailInput.trim().toLowerCase();
                                      if (!cleaned || !cleaned.includes('@')) return;
                                      handlePatchLead(
                                        lead.id,
                                        { recommendedEmail: cleaned },
                                        `Added ${cleaned} as the contact email.`
                                      );
                                      setCustomEmailInput('');
                                    }}
                                    className="flex flex-wrap gap-2 pt-1"
                                  >
                                    <input
                                      type="email"
                                      value={customEmailInput}
                                      onChange={(e) => setCustomEmailInput(e.target.value)}
                                      placeholder={`Add an email address (e.g. name@${lead.domain})`}
                                      className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                                    />
                                    <button
                                      type="submit"
                                      disabled={savingLeadId === lead.id || !customEmailInput.includes('@')}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      <Plus className="h-4 w-4 text-indigo-600" />
                                      Add
                                    </button>
                                  </form>
                                </div>

                                {/* Business & Contact Info */}
                                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                                    <h4 className="text-sm font-semibold text-slate-900">
                                      Business &amp; Contact Info
                                    </h4>
                                    <button
                                      type="button"
                                      disabled={recrawlingId === lead.id}
                                      onClick={() => handleRecrawlLead(lead)}
                                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      {recrawlingId === lead.id ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <RefreshCw className="h-3.5 w-3.5" />
                                      )}
                                      {recrawlingId === lead.id ? 'Refreshing...' : 'Refresh website'}
                                    </button>
                                  </div>

                                  <div className="space-y-3">
                                    <div>
                                      <label className="block text-xs font-medium text-slate-600">
                                        Business Name
                                      </label>
                                      <input
                                        type="text"
                                        value={editCompanyName}
                                        onChange={(e) => setEditCompanyName(e.target.value)}
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-xs font-medium text-slate-600">
                                        Contact Person
                                      </label>
                                      <input
                                        type="text"
                                        value={editContactName}
                                        onChange={(e) => setEditContactName(e.target.value)}
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                                      />
                                      {lead.leadershipNames.length > 0 && (
                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                          {lead.leadershipNames.map((person, idx) => (
                                            <button
                                              key={`${person}-${idx}`}
                                              type="button"
                                              onClick={() => setEditContactName(person)}
                                              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                                            >
                                              Use {person}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>

                                    <div>
                                      <label className="block text-xs font-medium text-slate-600">
                                        Industry / Type
                                      </label>
                                      <input
                                        type="text"
                                        value={editTradeSpecialty}
                                        onChange={(e) => setEditTradeSpecialty(e.target.value)}
                                        placeholder="e.g., Commercial Plumbers"
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                                      />
                                    </div>

                                    <button
                                      type="button"
                                      disabled={savingLeadId === lead.id}
                                      onClick={() =>
                                        handlePatchLead(
                                          lead.id,
                                          {
                                            companyName: editCompanyName.trim() || lead.domain,
                                            primaryContactName:
                                              editContactName.trim() || 'Primary Contact',
                                            tradeSpecialty: editTradeSpecialty.trim(),
                                          },
                                          `Saved details for ${lead.domain}.`
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      Save Changes
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {/* Collapsible Technical Details (Closed by Default) */}
                              <div className="mt-4 border-t border-slate-200/80 pt-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTechDetailsOpenByLeadId((prev) => ({
                                      ...prev,
                                      [lead.id]: !prev[lead.id],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
                                >
                                  {techOpen ? (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  )}
                                  Technical details
                                </button>

                                {techOpen && (
                                  <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs text-slate-600">
                                    {lead.crawlNote && (
                                      <div className="text-amber-700">Note: {lead.crawlNote}</div>
                                    )}
                                    <div>
                                      Phones:{' '}
                                      {lead.phones.length > 0 ? lead.phones.join(' · ') : 'None found'}
                                    </div>
                                    <div>
                                      Scan mode:{' '}
                                      {lead.crawlMode === 'live'
                                        ? 'Live HTTP'
                                        : 'HTTP Blocked (MX Checked)'}
                                    </div>
                                    {lead.discoveredEmails.length > 0 && (
                                      <div>
                                        Email sources &amp; MX:
                                        <ul className="mt-1 space-y-0.5 text-slate-500">
                                          {lead.discoveredEmails.map((cand, idx) => (
                                            <li key={`tech-${cand.email}-${idx}`}>
                                              {cand.email} — {cand.priority} · src: {cand.source} ·{' '}
                                              {cand.mxValid
                                                ? `MX OK (${cand.mxHost || 'DNS'})`
                                                : 'MX unverified'}
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                    <div>
                                      Pages scanned ({lead.pagesCrawled.length}):
                                      {lead.pagesCrawled.length > 0 ? (
                                        <ul className="mt-1 space-y-0.5 text-slate-500">
                                          {Array.from(new Set(lead.pagesCrawled)).map((u, idx) => (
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
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
