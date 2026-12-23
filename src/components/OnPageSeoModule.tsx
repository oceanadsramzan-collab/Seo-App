import { useMemo, useState } from 'react';
import { ExternalLink, Search, Sparkles, X } from 'lucide-react';
import type {
  AuditResult,
  CrawledPage,
  SeoIssue,
  SpecialistNote,
  SpecialistRole,
} from '../../shared/types.ts';
import { PatchModal } from './PatchModal.tsx';
import { SpecialistInsightBox } from './SpecialistInsightBox.tsx';

interface OnPageSeoModuleProps {
  audit: AuditResult;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}

export function OnPageSeoModule({ audit, onSaveSpecialistNote }: OnPageSeoModuleProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CrawledPage | null>(null);
  const [patchIssue, setPatchIssue] = useState<SeoIssue | null>(null);

  const missingTitle = audit.pages.filter((p) => !p.title).length;
  const missingMeta = audit.pages.filter((p) => !p.metaDescription).length;
  const missingH1 = audit.pages.filter((p) => p.h1.length === 0).length;
  const totalMissingAlt = audit.pages.reduce((a, p) => a + p.imagesMissingAlt, 0);
  const onPageIssues = audit.issues.filter((i) => i.category === 'on-page');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return audit.pages;
    return audit.pages.filter(
      (p) =>
        p.finalUrl.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.metaDescription.toLowerCase().includes(q)
    );
  }, [audit.pages, query]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">On-Page Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-sky-600 dark:text-sky-400">
            {audit.summary.onPageScore}/100
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Missing Titles / Metas</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
            {missingTitle} <span className="text-base font-normal text-slate-400">/ {missingMeta}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Missing H1</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600">{missingH1}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Images Missing Alt</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-600">{totalMissingAlt}</p>
        </div>
      </div>

      {/* Page Metadata Audit Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Title, Meta Description, H1 &amp; Image Alt Audit ({filtered.length})
          </h3>
          <div className="relative w-72">
            <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter URL, title, meta…"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">URL</th>
                <th className="px-3 py-2.5 font-semibold">Title (len)</th>
                <th className="px-3 py-2.5 font-semibold">Meta Desc (len)</th>
                <th className="px-3 py-2.5 font-semibold">H1</th>
                <th className="px-3 py-2.5 font-semibold">Alt Miss</th>
                <th className="px-3 py-2.5 font-semibold">OG</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((p) => (
                <tr
                  key={p.finalUrl}
                  onClick={() => setSelected(p)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <td className="max-w-[200px] truncate px-4 py-2.5 font-mono text-indigo-600 dark:text-indigo-400">
                    {p.path || '/'}
                  </td>
                  <td className="max-w-[240px] truncate px-3 py-2.5">
                    {p.title ? (
                      <>
                        {p.title}{' '}
                        <span className={`font-mono text-[10px] ${p.titleLength > 65 || p.titleLength < 30 ? 'text-amber-600' : 'text-slate-400'}`}>
                          ({p.titleLength})
                        </span>
                      </>
                    ) : (
                      <span className="italic text-rose-500">Missing</span>
                    )}
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-2.5">
                    {p.metaDescription ? (
                      <span className="text-slate-600 dark:text-slate-300">
                        {p.metaDescription.slice(0, 60)}…{' '}
                        <span className="font-mono text-[10px] text-slate-400">({p.metaDescriptionLength})</span>
                      </span>
                    ) : (
                      <span className="italic text-amber-600">Missing</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono">{p.h1.length}</td>
                  <td className={`px-3 py-2.5 font-mono ${p.imagesMissingAlt > 0 ? 'text-amber-600 font-semibold' : 'text-slate-400'}`}>
                    {p.imagesMissingAlt}
                  </td>
                  <td className="px-3 py-2.5">
                    {p.openGraph.title && p.openGraph.description ? (
                      <span className="text-emerald-600">OK</span>
                    ) : (
                      <span className="text-slate-400">Partial</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* On-Page Issues */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            On-Page Recommendations ({onPageIssues.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {onPageIssues.slice(0, 40).map((issue) => (
            <div key={issue.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900 dark:text-slate-100">{issue.title}</p>
                <p className="truncate font-mono text-[11px] text-slate-500">{issue.affectedUrl}</p>
              </div>
              <button
                type="button"
                onClick={() => setPatchIssue(issue)}
                className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                <Sparkles className="h-3 w-3" />
                Propose Fix
              </button>
            </div>
          ))}
        </div>
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="onpage"
        label="On-Page SEO Specialist"
        onSaveNote={onSaveSpecialistNote}
      />

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
          <div className="h-full w-full max-w-lg overflow-y-auto border-l border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <a
                href={selected.finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 break-all font-mono text-xs text-indigo-600 hover:underline dark:text-indigo-400"
              >
                {selected.finalUrl}
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
              <button type="button" onClick={() => setSelected(null)} className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-xs">
              <div>
                <p className="font-semibold uppercase text-slate-500">Title ({selected.titleLength} chars)</p>
                <p className="mt-1 text-sm">{selected.title || '— Missing —'}</p>
              </div>
              <div>
                <p className="font-semibold uppercase text-slate-500">Meta Description ({selected.metaDescriptionLength} chars)</p>
                <p className="mt-1">{selected.metaDescription || '— Missing —'}</p>
              </div>
              <div>
                <p className="font-semibold uppercase text-slate-500">H1 ({selected.h1.length})</p>
                <ul className="mt-1 list-disc pl-5">{selected.h1.map((h, i) => <li key={i}>{h}</li>)}</ul>
              </div>
              <div>
                <p className="font-semibold uppercase text-slate-500">H2 ({selected.h2.length})</p>
                <ul className="mt-1 list-disc pl-5">{selected.h2.slice(0, 10).map((h, i) => <li key={i}>{h}</li>)}</ul>
              </div>
              <div>
                <p className="font-semibold uppercase text-slate-500">Open Graph</p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  title: {selected.openGraph.title || 'missing'} · description: {selected.openGraph.description ? 'present' : 'missing'} · image: {selected.openGraph.image ? 'present' : 'missing'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {patchIssue && (
        <PatchModal audit={audit} issue={patchIssue} onClose={() => setPatchIssue(null)} />
      )}
    </div>
  );
}
