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
} from 'lucide-react';
import type { AuditResult } from '../../shared/types.ts';

interface OverviewTabProps {
  audit: AuditResult;
  onJumpToIssues: () => void;
}

function scoreColor(score: number): string {
  if (score >= 85) return 'text-emerald-600 dark:text-emerald-400';
  if (score >= 65) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

export function OverviewTab({ audit, onJumpToIssues }: OverviewTabProps) {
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

  const topIssues = audit.issues.filter((i) => i.severity !== 'notice').slice(0, 6);

  return (
    <div className="space-y-6">
      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Health</p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className={`font-mono text-3xl font-bold ${scoreColor(summary.healthScore)}`}>
              {summary.healthScore}
            </span>
            <span className="text-xs text-slate-400">/ 100</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {summary.indexablePages} of {summary.totalPages} URLs indexable
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Critical Issues</p>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100">
            {summary.criticalCount}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {summary.brokenPages} broken · {summary.warningCount} warnings
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Content & Schema</p>
            <FileWarning className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100">
            {summary.avgWordCount}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            avg words · {summary.pagesWithSchema}/{summary.totalPages} with schema
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Links & Speed</p>
            <Link2 className="h-4 w-4 text-teal-500" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100">
            {summary.avgResponseTimeMs}
            <span className="ml-1 text-sm font-normal text-slate-400">ms</span>
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {summary.totalInternalLinks} internal · {summary.orphanPages} orphans
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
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
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                  }}
                />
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
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                  }}
                />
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

      {/* Crawl Readiness Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <Globe className={`h-5 w-5 ${summary.robotsFound ? 'text-emerald-600' : 'text-amber-500'}`} />
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">robots.txt</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary.robotsFound ? 'Detected and respected' : 'Not found in crawl'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <CheckCircle2 className={`h-5 w-5 ${summary.sitemapFound ? 'text-emerald-600' : 'text-amber-500'}`} />
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">XML Sitemap</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary.sitemapFound ? `${summary.sitemapUrlCount} URLs discovered` : 'Not detected'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <FileWarning className="h-5 w-5 text-slate-500" />
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Duplicate Groups</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {audit.duplicates.length} detected across titles/meta/body
            </p>
          </div>
        </div>
      </div>

      {/* Regression Diff */}
      {audit.regression && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 dark:border-indigo-900/50 dark:bg-indigo-950/20">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Regression Comparison vs Baseline ({new Date(audit.regression.baselineCreatedAt).toLocaleDateString()})
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">Health Delta</p>
              <p className={`mt-1 inline-flex items-center gap-1 font-mono text-lg font-bold ${audit.regression.healthScoreDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {audit.regression.healthScoreDelta >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                {audit.regression.healthScoreDelta > 0 ? '+' : ''}
                {audit.regression.healthScoreDelta}
              </p>
            </div>
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">Resolved Issues</p>
              <p className="mt-1 font-mono text-lg font-bold text-emerald-600">{audit.regression.resolvedIssues.length}</p>
            </div>
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">New Issues</p>
              <p className="mt-1 font-mono text-lg font-bold text-rose-600">{audit.regression.newIssues.length}</p>
            </div>
            <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">Status Changes</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-slate-100">{audit.regression.statusChanges.length}</p>
            </div>
          </div>
        </div>
      )}

      {/* Top Actionable Issues */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Top Priority Action Items
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Notices excluded from this summary. Total informational notices: {summary.noticeCount}.
            </p>
          </div>
          <button
            type="button"
            onClick={onJumpToIssues}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            View all issues
          </button>
        </div>
        {topIssues.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            No critical issues or warnings detected in this crawl.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {topIssues.map((issue) => (
              <div key={issue.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        issue.severity === 'critical'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {issue.severity}
                    </span>
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {issue.title}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                    {issue.affectedUrl}
                  </p>
                </div>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {issue.category}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
