import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  FileWarning,
  Globe,
  Link2,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react';
import type { AuditResult } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import type { WorkspaceSettings } from '../lib/storage.ts';

interface OverviewModuleProps {
  audit: AuditResult | null;
  settings: WorkspaceSettings;
  savedAudits: AuditResult[];
  onAuditLoaded: (audit: AuditResult) => void;
  onNavigate: (tab: string) => void;
}

function scoreColor(score: number): string {
  if (score >= 85) return 'text-emerald-600 dark:text-emerald-400';
  if (score >= 65) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

export function OverviewModule({
  audit,
  settings,
  savedAudits,
  onAuditLoaded,
  onNavigate,
}: OverviewModuleProps) {
  const [urlInput, setUrlInput] = useState(audit?.seedUrl ?? '');
  const [launching, setLaunching] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleQuickAudit(e: React.FormEvent) {
    e.preventDefault();
    const target = urlInput.trim();
    if (!target) {
      setError('Enter a website URL to audit.');
      return;
    }
    setError(null);
    setLaunching(true);
    setStatusMsg('Starting crawl job…');
    try {
      const started = await api.startCrawl({
        seedUrl: target,
        maxPages: settings.maxPages,
        rateLimitMs: settings.rateLimitMs,
        respectRobots: settings.respectRobots,
        checkExternalLinks: settings.checkExternalLinks,
        stripTrackingParams: settings.stripTrackingParams,
      });

      const poll = async () => {
        const res = await api.crawlStatus(started.jobId);
        setStatusMsg(`${res.progress.message} (${res.progress.crawledCount}/${res.progress.maxPages})`);
        if (res.progress.status === 'completed' || res.progress.status === 'cancelled') {
          if (res.auditId) {
            const loaded = await api.getAudit(res.auditId);
            onAuditLoaded(loaded.audit);
          }
          setLaunching(false);
          setStatusMsg(null);
          return;
        }
        if (res.progress.status === 'failed') {
          setError(res.error || res.progress.message || 'Crawl failed.');
          setLaunching(false);
          setStatusMsg(null);
          return;
        }
        window.setTimeout(poll, 1000);
      };
      window.setTimeout(poll, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start audit.');
      setLaunching(false);
      setStatusMsg(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Website URL Quick Audit Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Audit a Website URL
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Run a read-only crawl ({settings.maxPages} pages max) or switch to Website Crawler for full controls &amp; offline HTML/ZIP import.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('website-crawler')}
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Advanced Crawler / ZIP Import →
          </button>
        </div>

        <form onSubmit={handleQuickAudit} className="mt-4 flex flex-wrap gap-3">
          <div className="relative min-w-[260px] flex-1">
            <Globe className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              disabled={launching}
              placeholder="https://example.com"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-10 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            disabled={launching}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {launching ? 'Auditing…' : 'Start Complete SEO Audit'}
          </button>
        </form>

        {statusMsg && (
          <p className="mt-2.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">{statusMsg}</p>
        )}
        {error && (
          <p className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </p>
        )}
      </div>

      {!audit ? (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Globe className="h-5 w-5 text-indigo-600" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Crawl or Import HTML
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Enter a live URL above or upload HTML/ZIP snapshots inside Website Crawler.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Sparkles className="h-5 w-5 text-emerald-600" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Review Every SEO Module
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Technical, On-Page, Keywords, Semantic, Clusters, Links, Schema, Local, E-commerce, AEO/GEO, GSC &amp; GA4.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <CheckCircle2 className="h-5 w-5 text-amber-600" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              3. Execute &amp; Export
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Use AI SEO Employee — Execute &amp; Fix, the local HTML Website Editor, and downloadable reports.
            </p>
          </div>
          {savedAudits.length > 0 && (
            <div className="md:col-span-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Saved Audits</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {savedAudits.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onAuditLoaded(a)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <span className="font-medium">{a.domain}</span> · Health{' '}
                    <span className="font-mono font-semibold">{a.summary.healthScore}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <AuditOverviewBody audit={audit} onNavigate={onNavigate} />
      )}
    </div>
  );
}

function AuditOverviewBody({
  audit,
  onNavigate,
}: {
  audit: AuditResult;
  onNavigate: (tab: string) => void;
}) {
  const { summary } = audit;

  const categoryScores = [
    { name: 'Technical', score: summary.technicalScore, color: '#4f46e5' },
    { name: 'On-Page', score: summary.onPageScore, color: '#0284c7' },
    { name: 'Content', score: summary.contentScore, color: '#0d9488' },
    { name: 'Schema', score: summary.schemaScore, color: '#7c3aed' },
  ];

  const statusBuckets = [
    {
      name: '2xx OK',
      count: audit.pages.filter((p) => p.status >= 200 && p.status < 300).length,
      color: '#10b981',
    },
    {
      name: '3xx Redirect',
      count: audit.pages.filter((p) => p.status >= 300 && p.status < 400).length,
      color: '#f59e0b',
    },
    {
      name: '4xx/5xx',
      count: audit.pages.filter((p) => p.status >= 400 || p.status === 0).length,
      color: '#ef4444',
    },
  ];

  const categoryFindingMap = new Map<string, { critical: number; warning: number; notice: number }>();
  for (const issue of audit.issues) {
    const key = issue.category;
    const entry = categoryFindingMap.get(key) ?? { critical: 0, warning: 0, notice: 0 };
    if (issue.severity === 'critical') entry.critical += 1;
    else if (issue.severity === 'warning') entry.warning += 1;
    else entry.notice += 1;
    categoryFindingMap.set(key, entry);
  }
  const findingsByCategory = Array.from(categoryFindingMap.entries()).map(([cat, counts]) => ({
    name: cat.charAt(0).toUpperCase() + cat.slice(1),
    Critical: counts.critical,
    Warning: counts.warning,
    Notice: counts.notice,
  }));

  const depthMap = new Map<number, number>();
  for (const p of audit.pages) {
    const d = Math.max(0, Math.min(5, p.depth));
    depthMap.set(d, (depthMap.get(d) ?? 0) + 1);
  }
  const crawlDepthData = Array.from(depthMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([d, count]) => ({
      depth: d === 5 ? '5+' : `Depth ${d}`,
      pages: count,
    }));

  const topIssues = audit.issues.filter((i) => i.severity !== 'notice').slice(0, 10);

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('quality-review')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Health</p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className={`font-mono text-3xl font-bold ${scoreColor(summary.healthScore)}`}>
              {summary.healthScore}
            </span>
            <span className="text-xs text-slate-400">/ 100</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {summary.indexablePages} of {summary.totalPages} URLs indexable
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('technical-seo')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Critical / Warnings</p>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100">
            {summary.criticalCount}
            <span className="ml-2 text-lg font-medium text-amber-600">/{summary.warningCount}</span>
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {summary.brokenPages} broken · {summary.redirectPages} redirects
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('content-strategy')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Content &amp; Schema</p>
            <FileWarning className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100">
            {summary.avgWordCount}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            avg words · {summary.pagesWithSchema}/{summary.totalPages} schema
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('internal-linking')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-teal-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Speed &amp; Links</p>
            <Link2 className="h-4 w-4 text-teal-500" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100">
            {summary.avgResponseTimeMs}
            <span className="ml-1 text-sm font-normal text-slate-400">ms</span>
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {summary.totalInternalLinks} internal · {summary.orphanPages} orphans
          </p>
        </button>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Findings by Category
          </h3>
          <div className="mt-4 h-56">
            {findingsByCategory.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={findingsByCategory} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }} />
                  <Bar dataKey="Critical" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="Warning" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="Notice" stackId="a" fill="#94a3b8" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="flex h-full items-center justify-center text-xs text-slate-500">
                No findings recorded yet.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Crawl Depth Distribution
          </h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={crawlDepthData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="depth" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }} />
                <Bar dataKey="pages" fill="#4f46e5" radius={[6, 6, 0, 0]} maxBarSize={52} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Health Score by Pillar
          </h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryScores} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }} />
                <Bar dataKey="score" radius={[6, 6, 0, 0]} maxBarSize={52}>
                  {categoryScores.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            HTTP Status Distribution
          </h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusBuckets} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={58}>
                  {statusBuckets.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Regression */}
      {audit.regression && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 dark:border-indigo-900/50 dark:bg-indigo-950/20">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Regression vs Baseline ({new Date(audit.regression.baselineCreatedAt).toLocaleDateString()})
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">Health Delta</p>
              <p
                className={`mt-1 inline-flex items-center gap-1 font-mono text-lg font-bold ${
                  audit.regression.healthScoreDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {audit.regression.healthScoreDelta >= 0 ? (
                  <ArrowUpRight className="h-4 w-4" />
                ) : (
                  <ArrowDownRight className="h-4 w-4" />
                )}
                {audit.regression.healthScoreDelta > 0 ? '+' : ''}
                {audit.regression.healthScoreDelta}
              </p>
            </div>
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">Resolved</p>
              <p className="mt-1 font-mono text-lg font-bold text-emerald-600">
                {audit.regression.resolvedIssues.length}
              </p>
            </div>
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">New Issues</p>
              <p className="mt-1 font-mono text-lg font-bold text-rose-600">
                {audit.regression.newIssues.length}
              </p>
            </div>
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">Status Changes</p>
              <p className="mt-1 font-mono text-lg font-bold">{audit.regression.statusChanges.length}</p>
            </div>
          </div>
        </div>
      )}

      {/* Priority Recommendations Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Priority Recommendations Table
            </h3>
            <p className="text-xs text-slate-500">
              Showing top {topIssues.length} critical/warning findings (notices excluded: {summary.noticeCount}).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('implementation-tracker')}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Open Implementation Tracker
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Severity</th>
                <th className="px-3 py-2.5 font-semibold">Category</th>
                <th className="px-3 py-2.5 font-semibold">Issue</th>
                <th className="px-3 py-2.5 font-semibold">Affected URL</th>
                <th className="px-3 py-2.5 font-semibold">Recommended Fix</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {topIssues.map((issue) => (
                <tr key={issue.id}>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        issue.severity === 'critical'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {issue.severity}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 capitalize text-slate-600 dark:text-slate-300">{issue.category}</td>
                  <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">{issue.title}</td>
                  <td className="max-w-xs truncate px-3 py-2.5 font-mono text-indigo-600 dark:text-indigo-400">
                    {issue.affectedUrl}
                  </td>
                  <td className="max-w-sm px-3 py-2.5 text-slate-600 dark:text-slate-400">
                    {issue.recommendation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {topIssues.length === 0 && (
            <p className="p-6 text-center text-sm text-slate-500">
              No critical issues or warnings found in this audit.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
