import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type {
  AuditResult,
  SeoIssue,
  SpecialistNote,
  SpecialistRole,
} from '../../shared/types.ts';
import { PatchModal } from './PatchModal.tsx';
import { SpecialistInsightBox } from './SpecialistInsightBox.tsx';

interface TechnicalSeoModuleProps {
  audit: AuditResult;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}

export function TechnicalSeoModule({ audit, onSaveSpecialistNote }: TechnicalSeoModuleProps) {
  const [patchIssue, setPatchIssue] = useState<SeoIssue | null>(null);

  const techIssues = audit.issues.filter((i) =>
    ['technical', 'indexability', 'performance'].includes(i.category)
  );
  const brokenPages = audit.pages.filter((p) => p.status >= 400 || p.status === 0);
  const redirectPages = audit.pages.filter(
    (p) => (p.status >= 300 && p.status < 400) || p.redirectChain.length > 0
  );
  const canonicalIssues = audit.pages.filter((p) => p.canonicalStatus !== 'self');

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Technical Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {audit.summary.technicalScore}/100
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Broken URLs (4xx/5xx)</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-600">{brokenPages.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Redirects / Chains</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600">{redirectPages.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Canonical Attention</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
            {canonicalIssues.length}
          </p>
        </div>
      </div>

      {/* Technical Issues Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technical, Indexability &amp; Crawl Findings ({techIssues.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Severity</th>
                <th className="px-3 py-2.5 font-semibold">Issue</th>
                <th className="px-3 py-2.5 font-semibold">URL</th>
                <th className="px-3 py-2.5 font-semibold">Evidence</th>
                <th className="px-3 py-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {techIssues.slice(0, 60).map((issue) => (
                <tr key={issue.id}>
                  <td className="px-4 py-2.5">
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
                  </td>
                  <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">{issue.title}</td>
                  <td className="max-w-xs truncate px-3 py-2.5 font-mono text-indigo-600 dark:text-indigo-400">
                    {issue.affectedUrl}
                  </td>
                  <td className="max-w-xs truncate px-3 py-2.5 font-mono text-slate-500">{issue.evidence}</td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => setPatchIssue(issue)}
                      className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300"
                    >
                      <Sparkles className="h-3 w-3" />
                      Patch
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {techIssues.length === 0 && (
            <p className="p-6 text-center text-sm text-emerald-600">No technical issues detected.</p>
          )}
        </div>
      </div>

      {/* Robots & Sitemap */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            robots.txt ({audit.summary.robotsFound ? 'Found' : 'Missing'})
          </h3>
          <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
            {audit.robotsTxt || 'No robots.txt retrieved.'}
          </pre>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            XML Sitemap URLs ({audit.sitemapUrls.length})
          </h3>
          <div className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
            {audit.sitemapUrls.length > 0 ? (
              <ul className="space-y-1">
                {audit.sitemapUrls.slice(0, 120).map((u, i) => (
                  <li key={i} className="truncate">{u}</li>
                ))}
              </ul>
            ) : (
              'No XML sitemap URLs discovered.'
            )}
          </div>
        </div>
      </div>

      {/* Canonical Audit Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Canonical Status Audit ({audit.pages.length} URLs)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Page URL</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">Canonical State</th>
                <th className="px-3 py-2.5 font-semibold">Canonical Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {audit.pages.slice(0, 50).map((p) => (
                <tr key={p.finalUrl}>
                  <td className="max-w-xs truncate px-4 py-2 font-mono">{p.path || '/'}</td>
                  <td className="px-3 py-2 font-mono">{p.status || 'ERR'}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        p.canonicalStatus === 'self'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {p.canonicalStatus}
                    </span>
                  </td>
                  <td className="max-w-sm truncate px-3 py-2 font-mono text-slate-500">
                    {p.canonical || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="technical"
        label="Technical SEO Specialist"
        onSaveNote={onSaveSpecialistNote}
      />

      {patchIssue && (
        <PatchModal audit={audit} issue={patchIssue} onClose={() => setPatchIssue(null)} />
      )}
    </div>
  );
}
