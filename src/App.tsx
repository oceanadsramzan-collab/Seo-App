import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Code2,
  Compass,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Gauge,
  Globe,
  KeyRound,
  LayoutDashboard,
  Layers,
  Link2,
  ListChecks,
  Loader2,
  Lock,
  MapPin,
  Menu,
  MessageSquareText,
  Moon,
  Network,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AuditResult,
  BacklinkRecord,
  BlogTopicBrief,
  ChatMessage,
  ExternalAnalyticsSnapshot,
  ImplementationTask,
  PageSpeedMetric,
  SeoIssue,
  SpecialistNote,
  SpecialistRole,
  TaskStatus,
} from '../shared/types.ts';
import { api } from './lib/api.ts';
import {
  clearAllWorkspaceData,
  loadAnalytics,
  loadBacklinks,
  loadBriefs,
  loadCompetitors,
  loadPsiMetrics,
  loadSavedAudits,
  loadSettings,
  loadTasks,
  loadTheme,
  saveAnalytics,
  saveAudits,
  saveBacklinks,
  saveBriefs,
  saveCompetitors,
  savePsiMetrics,
  saveSettings,
  saveTasks,
  saveTheme,
  type ManualCompetitor,
  type WorkspaceSettings,
} from './lib/storage.ts';
import { CrawlerPanel } from './components/CrawlerPanel.tsx';
import { IssuesTab } from './components/IssuesTab.tsx';
import { MarkdownView } from './components/MarkdownView.tsx';
import { OverviewModule } from './components/OverviewModule.tsx';
import { TechnicalSeoModule } from './components/TechnicalSeoModule.tsx';
import { OnPageSeoModule } from './components/OnPageSeoModule.tsx';
import {
  ContentStrategyModule,
  KeywordResearchModule,
  SemanticSeoModule,
  TopicClustersModule,
} from './components/StrategyModules.tsx';
import {
  BacklinkAnalysisModule,
  CompetitorAnalysisModule,
  InternalLinkingModule,
} from './components/AuthorityModules.tsx';
import {
  AeoGeoModule,
  EcommerceSeoModule,
  LocalSeoModule,
  SchemaSeoModule,
} from './components/SpecializedModules.tsx';
import { TechnicalTab } from './components/TechnicalTab.tsx';
import { Ga4AnalysisModule, SearchConsoleModule } from './components/AnalyticsModules.tsx';
import { QualityReviewModule, SettingsModule } from './components/OperationsModules.tsx';
import { ReportsTab } from './components/ReportsTab.tsx';
import {
  AiEmployeeModule,
  HtmlWebsiteEditorModule,
  WordPressAccessModule,
} from './components/ExecutionModules.tsx';

type NavTab =
  | 'overview'
  | 'website-crawler'
  | 'technical-seo'
  | 'on-page-seo'
  | 'keyword-research'
  | 'content-strategy'
  | 'semantic-seo'
  | 'topic-clusters'
  | 'internal-linking'
  | 'competitor-analysis'
  | 'backlink-analysis'
  | 'schema-seo'
  | 'core-web-vitals'
  | 'local-seo'
  | 'ecommerce-seo'
  | 'aeo-geo'
  | 'search-console'
  | 'ga4-analysis'
  | 'implementation-tracker'
  | 'quality-review'
  | 'reports'
  | 'settings'
  | 'ai-employee'
  | 'wordpress-access'
  | 'html-editor';

interface NavItem {
  id: NavTab;
  label: string;
  icon: typeof Globe;
  requiresAudit?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Website Analysis',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'website-crawler', label: 'Website Crawler', icon: Globe },
      { id: 'technical-seo', label: 'Technical SEO Audit', icon: Wrench, requiresAudit: true },
      { id: 'on-page-seo', label: 'On-Page SEO', icon: FileText, requiresAudit: true },
    ],
  },
  {
    label: 'Strategy & Content',
    items: [
      { id: 'keyword-research', label: 'Keyword Research', icon: KeyRound, requiresAudit: true },
      { id: 'content-strategy', label: 'Content Strategy', icon: Layers, requiresAudit: true },
      { id: 'semantic-seo', label: 'Semantic SEO', icon: Sparkles, requiresAudit: true },
      { id: 'topic-clusters', label: 'Topic Clusters', icon: Network, requiresAudit: true },
    ],
  },
  {
    label: 'Authority & Links',
    items: [
      { id: 'internal-linking', label: 'Internal Linking', icon: Link2, requiresAudit: true },
      { id: 'competitor-analysis', label: 'Competitor Analysis', icon: Users, requiresAudit: true },
      { id: 'backlink-analysis', label: 'Backlink Analysis', icon: ExternalLink, requiresAudit: true },
    ],
  },
  {
    label: 'Technical & Specialized',
    items: [
      { id: 'schema-seo', label: 'Schema SEO', icon: Code2, requiresAudit: true },
      { id: 'core-web-vitals', label: 'Core Web Vitals', icon: Gauge, requiresAudit: true },
      { id: 'local-seo', label: 'Local SEO', icon: MapPin, requiresAudit: true },
      { id: 'ecommerce-seo', label: 'E-commerce SEO', icon: ShoppingBag, requiresAudit: true },
      { id: 'aeo-geo', label: 'AEO and GEO', icon: Compass, requiresAudit: true },
    ],
  },
  {
    label: 'Analytics & Data',
    items: [
      { id: 'search-console', label: 'Search Console Analysis', icon: BarChart3 },
      { id: 'ga4-analysis', label: 'GA4 Analysis', icon: Activity },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'implementation-tracker', label: 'Implementation Tracker', icon: ListChecks, requiresAudit: true },
      { id: 'quality-review', label: 'Quality Review', icon: ShieldCheck, requiresAudit: true },
      { id: 'reports', label: 'Reports', icon: FileSpreadsheet, requiresAudit: true },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
  {
    label: 'New AI Execution Workspace',
    items: [
      { id: 'ai-employee', label: 'AI SEO Employee — Execute & Fix', icon: Bot },
      { id: 'wordpress-access', label: 'WordPress Access', icon: Lock },
      { id: 'html-editor', label: 'HTML Website Editor', icon: FileCode2 },
    ],
  },
];

const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

function isNavTab(value: string): value is NavTab {
  return ALL_NAV_ITEMS.some((item) => item.id === value);
}

function AuditRequiredCard({
  moduleLabel,
  onGoOverview,
  onGoCrawler,
}: {
  moduleLabel: string;
  onGoOverview: () => void;
  onGoCrawler: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
      <Globe className="mx-auto h-8 w-8 text-indigo-500" />
      <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
        {moduleLabel} Needs an Active Audit
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
        Run a live website crawl or upload offline HTML/ZIP snapshots first so this module displays real, evidence-backed site data.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onGoOverview}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
        >
          Go to Overview
        </button>
        <button
          type="button"
          onClick={onGoCrawler}
          className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Open Website Crawler
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [savedAudits, setSavedAudits] = useState<AuditResult[]>(() => loadSavedAudits());
  const [activeAuditId, setActiveAuditId] = useState<string | null>(() => loadSavedAudits()[0]?.id ?? null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [tasks, setTasks] = useState<ImplementationTask[]>(() => loadTasks());
  const [psiMetrics, setPsiMetrics] = useState<PageSpeedMetric[]>(() => loadPsiMetrics());
  const [settings, setSettings] = useState<WorkspaceSettings>(() => loadSettings());
  const [analytics, setAnalytics] = useState<ExternalAnalyticsSnapshot>(() => loadAnalytics());
  const [competitors, setCompetitors] = useState<ManualCompetitor[]>(() => loadCompetitors());
  const [backlinks, setBacklinks] = useState<BacklinkRecord[]>(() => loadBacklinks());
  const [briefs, setBriefs] = useState<BlogTopicBrief[]>(() => loadBriefs());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [reportLang, setReportLang] = useState<'hinglish' | 'english'>('hinglish');
  const [chatLang, setChatLang] = useState<'hinglish' | 'english' | 'hindi'>('hinglish');

  // Top-right AI Assistant drawer state
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const activeAudit = savedAudits.find((a) => a.id === activeAuditId) ?? null;
  const activeNavMeta = ALL_NAV_ITEMS.find((i) => i.id === activeTab);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveAudits(savedAudits);
  }, [savedAudits]);

  useEffect(() => {
    saveTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    savePsiMetrics(psiMetrics);
  }, [psiMetrics]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveAnalytics(analytics);
  }, [analytics]);

  useEffect(() => {
    saveCompetitors(competitors);
  }, [competitors]);

  useEffect(() => {
    saveBacklinks(backlinks);
  }, [backlinks]);

  useEffect(() => {
    saveBriefs(briefs);
  }, [briefs]);

  useEffect(() => {
    if (activeAudit) {
      void api.syncAudit(activeAudit).catch(() => {});
    }
  }, [activeAudit]);

  const handleNavigate = useCallback((tab: string) => {
    if (isNavTab(tab)) {
      setActiveTab(tab);
      setMobileMenuOpen(false);
    }
  }, []);

  const handleAuditLoaded = useCallback((audit: AuditResult) => {
    setSavedAudits((prev) => [audit, ...prev.filter((a) => a.id !== audit.id)]);
    setActiveAuditId(audit.id);
    setActiveTab('overview');
  }, []);

  const handleSelectAudit = useCallback((audit: AuditResult) => {
    setActiveAuditId(audit.id);
    setActiveTab('overview');
  }, []);

  const handleDeleteAudit = useCallback(
    (id: string) => {
      setSavedAudits((prev) => {
        const next = prev.filter((a) => a.id !== id);
        if (activeAuditId === id) {
          setActiveAuditId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeAuditId]
  );

  const handleUpsertTask = useCallback(
    (issue: SeoIssue, status: TaskStatus) => {
      if (!activeAudit) return;
      setTasks((prev) => {
        const idx = prev.findIndex(
          (t) =>
            t.auditId === activeAudit.id &&
            t.issueCode === issue.code &&
            t.affectedUrl === issue.affectedUrl
        );
        const now = new Date().toISOString();
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], status, updatedAt: now };
          return next;
        }
        return [
          {
            id: `${issue.code}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            auditId: activeAudit.id,
            issueCode: issue.code,
            title: issue.title,
            affectedUrl: issue.affectedUrl,
            severity: issue.severity,
            category: issue.category,
            recommendation: issue.recommendation,
            status,
            updatedAt: now,
          },
          ...prev,
        ];
      });
    },
    [activeAudit]
  );

  const handleSaveSpecialistNote = useCallback(
    (role: SpecialistRole, note: SpecialistNote) => {
      if (!activeAudit) return;
      setSavedAudits((prev) =>
        prev.map((a) =>
          a.id === activeAudit.id
            ? { ...a, specialistNotes: { ...(a.specialistNotes ?? {}), [role]: note } }
            : a
        )
      );
    },
    [activeAudit]
  );

  const handleAddPsiMetric = useCallback((metric: PageSpeedMetric) => {
    setPsiMetrics((prev) => [metric, ...prev].slice(0, 20));
  }, []);

  const handleClearAll = useCallback(() => {
    clearAllWorkspaceData();
    setSavedAudits([]);
    setActiveAuditId(null);
    setTasks([]);
    setPsiMetrics([]);
    setAnalytics({});
    setCompetitors([]);
    setBacklinks([]);
    setBriefs([]);
    setActiveTab('overview');
  }, []);

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const raw = chatInput.trim();
    if (!raw || chatLoading) return;

    const langHint =
      chatLang === 'hinglish'
        ? '[Respond in clear, simple Roman Hinglish] '
        : chatLang === 'hindi'
        ? '[Respond in clear Hindi (Devanagari)] '
        : '[Respond in clear English] ';

    const userMsg: ChatMessage = {
      role: 'user',
      content: raw,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...chatHistory, userMsg];
    setChatHistory(nextHistory);
    setChatInput('');
    setChatError(null);
    setChatLoading(true);

    try {
      const res = await api.chat({
        question: `${langHint}${raw}`,
        audit: activeAudit,
        history: chatHistory,
      });
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          model: res.model,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'AI Assistant request failed.');
    } finally {
      setChatLoading(false);
    }
  }

  function renderSidebarContent() {
    return (
      <>
        <div className="border-b border-slate-200 px-4 py-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Autonomous SEO Employee
              </h1>
              <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                Pro Workspace · 25 Modules
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const needsData = Boolean(item.requiresAudit && !activeAudit);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                        active
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate flex-1">{item.label}</span>
                      {needsData && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300 dark:bg-slate-700" title="Audit required" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {activeAudit && (
          <div className="border-t border-slate-200 p-3.5 text-xs dark:border-slate-800">
            <p className="text-[10px] font-semibold uppercase text-slate-400">Active Audit</p>
            <p className="mt-1 truncate font-medium text-slate-900 dark:text-slate-100">
              {activeAudit.domain}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              Score {activeAudit.summary.healthScore}/100 · {activeAudit.summary.totalPages} URLs
            </p>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col dark:border-slate-800 dark:bg-slate-900">
          {renderSidebarContent()}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-2xl dark:bg-slate-900">
              {renderSidebarContent()}
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
                title="Open modules menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeNavMeta?.label ?? 'Overview'}
              </span>
              {activeAudit && (
                <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600 sm:inline dark:bg-slate-800 dark:text-slate-300">
                  {activeAudit.domain} · {activeAudit.summary.healthScore}/100
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                title="Toggle light/dark mode"
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setAssistantOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white transition hover:bg-indigo-700"
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                <span>AI Assistant</span>
              </button>
            </div>
          </header>

          {/* Compact mobile quick-scroll strip */}
          <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden dark:border-slate-800 dark:bg-slate-900">
            {ALL_NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
            {/* 1. Overview */}
            {activeTab === 'overview' && (
              <OverviewModule
                audit={activeAudit}
                settings={settings}
                savedAudits={savedAudits}
                onAuditLoaded={handleAuditLoaded}
                onNavigate={handleNavigate}
              />
            )}

            {/* 2. Website Crawler */}
            {activeTab === 'website-crawler' && (
              <CrawlerPanel
                savedAudits={savedAudits}
                activeAuditId={activeAuditId}
                onAuditLoaded={handleAuditLoaded}
                onSelectAudit={handleSelectAudit}
                onDeleteAudit={handleDeleteAudit}
              />
            )}

            {/* Audit-dependent modules */}
            {activeNavMeta?.requiresAudit && !activeAudit && (
              <AuditRequiredCard
                moduleLabel={activeNavMeta.label}
                onGoOverview={() => setActiveTab('overview')}
                onGoCrawler={() => setActiveTab('website-crawler')}
              />
            )}

            {/* 3. Technical SEO Audit */}
            {activeTab === 'technical-seo' && activeAudit && (
              <TechnicalSeoModule audit={activeAudit} onSaveSpecialistNote={handleSaveSpecialistNote} />
            )}

            {/* 4. On-Page SEO */}
            {activeTab === 'on-page-seo' && activeAudit && (
              <OnPageSeoModule audit={activeAudit} onSaveSpecialistNote={handleSaveSpecialistNote} />
            )}

            {/* 5. Keyword Research */}
            {activeTab === 'keyword-research' && activeAudit && (
              <KeywordResearchModule audit={activeAudit} onSaveSpecialistNote={handleSaveSpecialistNote} />
            )}

            {/* 6. Content Strategy */}
            {activeTab === 'content-strategy' && activeAudit && (
              <ContentStrategyModule
                audit={activeAudit}
                briefs={briefs}
                onSaveBriefs={setBriefs}
                onSaveSpecialistNote={handleSaveSpecialistNote}
              />
            )}

            {/* 7. Semantic SEO */}
            {activeTab === 'semantic-seo' && activeAudit && <SemanticSeoModule audit={activeAudit} />}

            {/* 8. Topic Clusters */}
            {activeTab === 'topic-clusters' && activeAudit && <TopicClustersModule audit={activeAudit} />}

            {/* 9. Internal Linking */}
            {activeTab === 'internal-linking' && activeAudit && (
              <InternalLinkingModule audit={activeAudit} onSaveSpecialistNote={handleSaveSpecialistNote} />
            )}

            {/* 10. Competitor Analysis */}
            {activeTab === 'competitor-analysis' && activeAudit && (
              <CompetitorAnalysisModule
                audit={activeAudit}
                competitors={competitors}
                onSaveCompetitors={setCompetitors}
                onSaveSpecialistNote={handleSaveSpecialistNote}
              />
            )}

            {/* 11. Backlink Analysis */}
            {activeTab === 'backlink-analysis' && activeAudit && (
              <BacklinkAnalysisModule
                audit={activeAudit}
                backlinks={backlinks}
                onSaveBacklinks={setBacklinks}
              />
            )}

            {/* 12. Schema SEO */}
            {activeTab === 'schema-seo' && activeAudit && (
              <SchemaSeoModule audit={activeAudit} onSaveSpecialistNote={handleSaveSpecialistNote} />
            )}

            {/* 13. Core Web Vitals */}
            {activeTab === 'core-web-vitals' && activeAudit && (
              <TechnicalTab
                audit={activeAudit}
                psiMetrics={psiMetrics}
                onAddPsiMetric={handleAddPsiMetric}
              />
            )}

            {/* 14. Local SEO */}
            {activeTab === 'local-seo' && activeAudit && <LocalSeoModule audit={activeAudit} />}

            {/* 15. E-commerce SEO */}
            {activeTab === 'ecommerce-seo' && activeAudit && <EcommerceSeoModule audit={activeAudit} />}

            {/* 16. AEO and GEO */}
            {activeTab === 'aeo-geo' && activeAudit && <AeoGeoModule audit={activeAudit} />}

            {/* 17. Search Console Analysis */}
            {activeTab === 'search-console' && (
              <SearchConsoleModule analytics={analytics} onSaveAnalytics={setAnalytics} />
            )}

            {/* 18. GA4 Analysis */}
            {activeTab === 'ga4-analysis' && (
              <Ga4AnalysisModule analytics={analytics} onSaveAnalytics={setAnalytics} />
            )}

            {/* 19. Implementation Tracker */}
            {activeTab === 'implementation-tracker' && activeAudit && (
              <IssuesTab audit={activeAudit} tasks={tasks} onUpsertTask={handleUpsertTask} />
            )}

            {/* 20. Quality Review */}
            {activeTab === 'quality-review' && activeAudit && (
              <QualityReviewModule audit={activeAudit} onSaveSpecialistNote={handleSaveSpecialistNote} />
            )}

            {/* 21. Reports */}
            {activeTab === 'reports' && activeAudit && (
              <ReportsTab audit={activeAudit} tasks={tasks} defaultLanguage={reportLang} />
            )}

            {/* 22. Settings */}
            {activeTab === 'settings' && (
              <SettingsModule
                settings={settings}
                onSaveSettings={setSettings}
                theme={theme}
                onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                reportLang={reportLang}
                onChangeReportLang={setReportLang}
                chatLang={chatLang}
                onChangeChatLang={setChatLang}
                savedAuditCount={savedAudits.length}
                onClearAll={handleClearAll}
              />
            )}

            {/* 23. AI SEO Employee — Execute & Fix */}
            {activeTab === 'ai-employee' && (
              <AiEmployeeModule
                audit={activeAudit}
                onAuditLoaded={handleAuditLoaded}
                onNavigate={handleNavigate}
              />
            )}

            {/* 24. WordPress Access */}
            {activeTab === 'wordpress-access' && <WordPressAccessModule audit={activeAudit} />}

            {/* 25. HTML Website Editor */}
            {activeTab === 'html-editor' && <HtmlWebsiteEditorModule audit={activeAudit} />}
          </main>
        </div>
      </div>

      {/* Top-Right Multilingual AI Assistant Drawer */}
      {assistantOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
            onClick={() => setAssistantOpen(false)}
          />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  SEO AI Assistant
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {activeAudit ? `Grounded on ${activeAudit.domain}` : 'General SEO advisor (no audit active)'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={chatLang}
                  onChange={(e) => setChatLang(e.target.value as 'hinglish' | 'english' | 'hindi')}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="hinglish">Hinglish</option>
                  <option value="english">English</option>
                  <option value="hindi">Hindi</option>
                </select>
                <button
                  type="button"
                  onClick={() => setAssistantOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              {chatHistory.length === 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    Ask anything about your SEO audit.
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Examples: &ldquo;Top 5 critical issues kaunse hain?&rdquo;, &ldquo;Draft title &amp; meta for homepage&rdquo;, &ldquo;Explain our internal linking gaps.&rdquo;
                  </p>
                </div>
              )}

              {chatHistory.map((m, idx) => (
                <div
                  key={`${m.timestamp ?? 'msg'}-${idx}`}
                  className={`rounded-xl px-3.5 py-2.5 ${
                    m.role === 'user'
                      ? 'ml-8 bg-indigo-600 text-white'
                      : 'mr-4 border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                  }`}
                >
                  {m.role === 'assistant' ? (
                    <MarkdownView content={m.content} />
                  ) : (
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  )}
                </div>
              ))}

              {chatLoading && (
                <div className="flex items-center gap-2 text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                  Thinking…
                </div>
              )}

              {chatError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                  {chatError}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSendChat}
              className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={chatLoading}
                placeholder="Ask SEO Assistant…"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
