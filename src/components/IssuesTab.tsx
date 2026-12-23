import { useMemo, useState } from 'react';
import { Download, ListChecks, Loader2, Search, Sparkles, X } from 'lucide-react';
import type {
  AuditResult,
  ImplementationTask,
  IssueSeverity,
  PatchProposal,
  SeoIssue,
  TaskStatus,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { downloadFile } from '../lib/csv.ts';

const WORKFLOW_STATUSES: Array<{ value: TaskStatus; label: string }> = [
  { value: 'Proposed', label: 'Proposed' },
  { value: 'Requires Website Access', label: 'Requires Website Access' },
  { value: 'Requires Source Files', label: 'Requires Source Files' },
  { value: 'Requires Approval', label: 'Requires Approval' },
  { value: 'Approved', label: 'Approved' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Applied', label: 'Applied' },
  { value: 'Verified', label: 'Verified' },
  { value: 'Failed', label: 'Failed' },
  { value: 'Rolled Back', label: 'Rolled Back' },
  { value: 'Unsupported', label: 'Unsupported' },
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress (legacy)' },
  { value: 'done', label: 'Done' },
  { value: 'ignored', label: 'Ignored' },
];

function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

interface IssuesTabProps {
  audit: AuditResult;
  tasks: ImplementationTask[];
  onUpsertTask: (issue: SeoIssue, status: TaskStatus) => void;
}

export function IssuesTab({ audit, tasks, onUpsertTask }: IssuesTabProps) {
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'actionable' | 'all' | IssueSeverity>('actionable');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [patchLoading, setPatchLoading] = useState(false);
  const [patchError, setPatchError] = useState<string | null>(null);
  const [patchProposal, setPatchProposal] = useState<PatchProposal | null>(null);
  const [patchPlatform, setPatchPlatform] = useState<'html' | 'wordpress'>('html');
  const [patchTargetIssue, setPatchTargetIssue] = useState<SeoIssue | null>(null);

  const taskStatusMap = useMemo(() => {
    const map = new Map<string, TaskStatus>();
    for (const t of tasks) {
      if (t.auditId === audit.id) {
        map.set(`${t.issueCode}|${t.affectedUrl}`, t.status);
      }
    }
    return map;
  }, [tasks, audit.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return audit.issues.filter((i) => {
      if (severityFilter === 'actionable' && i.severity === 'notice') return false;
      if (severityFilter !== 'all' && severityFilter !== 'actionable' && i.severity !== severityFilter) {
        return false;
      }
      if (categoryFilter !== 'all' && i.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        i.title.toLowerCase().includes(q) ||
        i.affectedUrl.toLowerCase().includes(q) ||
        i.evidence.toLowerCase().includes(q)
      );
    });
  }, [audit.issues, query, severityFilter, categoryFilter]);

  async function requestPatch(issue: SeoIssue, platform: 'html' | 'wordpress') {
    setPatchTargetIssue(issue);
    setPatchPlatform(platform);
    setPatchProposal(null);
    setPatchError(null);
    setPatchLoading(true);
    try {
      const res = await api.patchProposal({
        audit,
        affectedUrl: issue.affectedUrl,
        issue: `${issue.title} (${issue.evidence})`,
        recommendedFix: issue.recommendation,
        platform,
      });
      setPatchProposal(res.proposal);
    } catch (err) {
      setPatchError(err instanceof Error ? err.message : 'Failed to generate patch proposal.');
    } finally {
      setPatchLoading(false);
    }
  }

  const actionableIssues = useMemo(
    () => audit.issues.filter((i) => i.severity !== 'notice'),
    [audit.issues]
  );

  const summaryCounts = useMemo(() => {
    const counts = {
      proposed: 0,
      needsAccess: 0,
      inProgress: 0,
      verifiedOrDone: 0,
      failedOrRollback: 0,
    };
    for (const issue of actionableIssues) {
      const s = taskStatusMap.get(`${issue.code}|${issue.affectedUrl}`) ?? 'Proposed';
      if (s === 'Proposed' || s === 'todo' || s === 'Requires Approval' || s === 'Approved') counts.proposed += 1;
      else if (s === 'Requires Website Access' || s === 'Requires Source Files' || s === 'Unsupported') counts.needsAccess += 1;
      else if (s === 'In Progress' || s === 'in-progress') counts.inProgress += 1;
      else if (s === 'Verified' || s === 'Applied' || s === 'done') counts.verifiedOrDone += 1;
      else if (s === 'Failed' || s === 'Rolled Back') counts.failedOrRollback += 1;
    }
    return counts;
  }, [actionableIssues, taskStatusMap]);

  function handleImportActionable() {
    for (const issue of actionableIssues) {
      const key = `${issue.code}|${issue.affectedUrl}`;
      if (!taskStatusMap.has(key)) {
        onUpsertTask(issue, 'Proposed');
      }
    }
  }

  function handleExportCsv() {
    const header = ['Severity', 'Category', 'Issue', 'Affected URL', 'Status', 'Evidence', 'Recommendation'].map(csvCell).join(',');
    const rows = filtered.map((i) => {
      const status = taskStatusMap.get(`${i.code}|${i.affectedUrl}`) ?? 'Proposed';
      return [i.severity, i.category, i.title, i.affectedUrl, status, i.evidence, i.recommendation].map(csvCell).join(',');
    });
    downloadFile(
      `implementation-tracker-${audit.domain}.csv`,
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
  }

  return (
    <div className="space-y-4">
      {/* Tracker Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500">Actionable</p>
          <p className="mt-1 font-mono text-2xl font-bold">{actionableIssues.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500">Proposed / Ready</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">{summaryCounts.proposed}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500">Needs Access/Files</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">{summaryCounts.needsAccess}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500">Applied / Verified</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">{summaryCounts.verifiedOrDone}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500">Failed / Rolled Back</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400">{summaryCounts.failedOrRollback}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search issues, URLs, or evidence…"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as typeof severityFilter)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="actionable">Actionable (no notices)</option>
          <option value="critical">Critical ({audit.summary.criticalCount})</option>
          <option value="warning">Warnings ({audit.summary.warningCount})</option>
          <option value="notice">Notices ({audit.summary.noticeCount})</option>
          <option value="all">All ({audit.issues.length})</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All categories</option>
          <option value="technical">Technical</option>
          <option value="indexability">Indexability</option>
          <option value="on-page">On-Page</option>
          <option value="content">Content</option>
          <option value="schema">Schema</option>
          <option value="links">Links</option>
          <option value="performance">Performance</option>
        </select>
        <button
          type="button"
          onClick={handleImportActionable}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ListChecks className="h-3.5 w-3.5" />
          Import Actionable
        </button>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      </div>

      <div className="space-y-3">
        {filtered.map((issue) => {
          const status = taskStatusMap.get(`${issue.code}|${issue.affectedUrl}`) ?? 'Proposed';
          return (
            <div
              key={issue.id}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        issue.severity === 'critical'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : issue.severity === 'warning'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {issue.severity}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {issue.category}
                    </span>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {issue.title}
                    </h4>
                  </div>
                  <p className="break-all font-mono text-xs text-indigo-600 dark:text-indigo-400">
                    {issue.affectedUrl}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{issue.recommendation}</p>
                  <p className="font-mono text-[11px] text-slate-500">Evidence: {issue.evidence}</p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <select
                    value={status}
                    onChange={(e) => onUpsertTask(issue, e.target.value as TaskStatus)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {WORKFLOW_STATUSES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => requestPatch(issue, 'html')}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Patch
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            No issues match the current filters.
          </div>
        )}
      </div>

      {/* Patch Proposal Modal */}
      {patchTargetIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Safe Patch Proposal (Read-Only)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{patchTargetIssue.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setPatchTargetIssue(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex gap-2">
              {(['html', 'wordpress'] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => requestPatch(patchTargetIssue, plat)}
                  disabled={patchLoading}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                    patchPlatform === plat
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {plat}
                </button>
              ))}
            </div>

            {patchLoading && (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                Drafting {patchPlatform.toUpperCase()} patch proposal…
              </div>
            )}

            {patchError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                {patchError}
              </div>
            )}

            {patchProposal && !patchLoading && (
              <div className="mt-4 space-y-4 text-xs">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  {patchProposal.readOnlyNotice} (Risk: {patchProposal.riskLevel.toUpperCase()})
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300">{patchProposal.summary}</p>
                <div>
                  <p className="mb-1 font-semibold uppercase text-slate-500">Before</p>
                  <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-slate-200">
                    <code>{patchProposal.beforeSnippet}</code>
                  </pre>
                </div>
                <div>
                  <p className="mb-1 font-semibold uppercase text-emerald-600 dark:text-emerald-400">After (Proposed)</p>
                  <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-emerald-300">
                    <code>{patchProposal.afterSnippet}</code>
                  </pre>
                </div>
                <div>
                  <p className="mb-1 font-semibold uppercase text-slate-500">Manual Steps</p>
                  <ol className="list-decimal space-y-1 pl-5 text-slate-700 dark:text-slate-300">
                    {patchProposal.instructions.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
