import { useMemo, useState } from 'react';
import { ExternalLink, Search, X } from 'lucide-react';
import type { AuditResult, CrawledPage } from '../../shared/types.ts';

export function PagesTab({ audit }: { audit: AuditResult }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'indexable' | 'non-indexable' | 'errors' | 'redirects' | 'orphans'>('all');
  const [selected, setSelected] = useState<CrawledPage | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return audit.pages.filter((p) => {
      if (filter === 'indexable' && !p.indexable) return false;
      if (filter === 'non-indexable' && p.indexable) return false;
      if (filter === 'errors' && p.status < 400 && p.status !== 0) return false;
      if (filter === 'redirects' && !(p.status >= 300 && p.status < 400) && p.redirectChain.length === 0) return false;
      if (filter === 'orphans' && !(p.depth > 0 && p.inboundLinksCount === 0 && p.indexable)) return false;
      if (!q) return true;
      return (
        p.finalUrl.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.metaDescription.toLowerCase().includes(q)
      );
    });
  }, [audit.pages, query, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by URL, title, or meta description…"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All pages ({audit.pages.length})</option>
          <option value="indexable">Indexable ({audit.summary.indexablePages})</option>
          <option value="non-indexable">Non-indexable ({audit.summary.nonIndexablePages})</option>
          <option value="errors">Errors 4xx/5xx ({audit.summary.brokenPages})</option>
          <option value="redirects">Redirects ({audit.summary.redirectPages})</option>
          <option value="orphans">Orphans ({audit.summary.orphanPages})</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">URL / Title</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Index</th>
                <th className="px-3 py-3 font-semibold">Words</th>
                <th className="px-3 py-3 font-semibold">In Links</th>
                <th className="px-3 py-3 font-semibold">TTFB</th>
                <th className="px-3 py-3 font-semibold">Issues</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((p) => {
                const actionable = p.issues.filter((i) => i.severity !== 'notice').length;
                return (
                  <tr
                    key={p.finalUrl}
                    onClick={() => setSelected(p)}
                    className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <td className="max-w-md px-4 py-3">
                      <p className="truncate font-mono text-xs text-indigo-600 dark:text-indigo-400">
                        {p.path || '/'}
                      </p>
                      <p className="mt-0.5 truncate text-slate-700 dark:text-slate-300">
                        {p.title || <span className="italic text-rose-500">Missing title</span>}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-mono font-semibold">
                      <span
                        className={
                          p.status >= 200 && p.status < 300
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : p.status >= 300 && p.status < 400
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {p.status || 'ERR'}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {p.indexable ? (
                        <span className="text-emerald-600 dark:text-emerald-400">Yes</span>
                      ) : (
                        <span className="text-slate-400">No</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono">{p.wordCount}</td>
                    <td className="px-3 py-3 font-mono">{p.inboundLinksCount}</td>
                    <td className="px-3 py-3 font-mono">{p.responseTimeMs}ms</td>
                    <td className="px-3 py-3 font-mono">
                      {actionable > 0 ? (
                        <span className="font-semibold text-amber-600 dark:text-amber-400">{actionable}</span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">0</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No crawled URLs match your filter.
          </div>
        )}
      </div>

      {/* Page Detail Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
          <div className="h-full w-full max-w-xl overflow-y-auto border-l border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase text-slate-500">Page Inspector</p>
                <a
                  href={selected.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 break-all font-mono text-xs text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {selected.finalUrl}
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-sm">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
                  <p className="text-[11px] text-slate-500">Status</p>
                  <p className="font-mono font-bold">{selected.status || 'ERR'}</p>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
                  <p className="text-[11px] text-slate-500">Words</p>
                  <p className="font-mono font-bold">{selected.wordCount}</p>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
                  <p className="text-[11px] text-slate-500">Inbound</p>
                  <p className="font-mono font-bold">{selected.inboundLinksCount}</p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-500">Title ({selected.titleLength} chars)</h4>
                <p className="mt-1 text-slate-900 dark:text-slate-100">{selected.title || '— Missing —'}</p>
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-500">
                  Meta Description ({selected.metaDescriptionLength} chars)
                </h4>
                <p className="mt-1 text-slate-700 dark:text-slate-300">
                  {selected.metaDescription || '— Missing —'}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-500">
                  Canonical ({selected.canonicalStatus})
                </h4>
                <p className="mt-1 break-all font-mono text-xs text-slate-700 dark:text-slate-300">
                  {selected.canonical || '— Missing —'}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-500">H1 Headings ({selected.h1.length})</h4>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                  {selected.h1.length ? selected.h1.map((h, i) => <li key={i}>{h}</li>) : <li>None</li>}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-500">Structured Data ({selected.schemas.length})</h4>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {selected.schemas.length ? (
                    selected.schemas.map((s, i) => (
                      <span
                        key={i}
                        className={`rounded px-2 py-0.5 text-xs font-medium ${
                          s.valid
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {s.type}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-500">No JSON-LD found</span>
                  )}
                </div>
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-500">Detected Issues ({selected.issues.length})</h4>
                <div className="mt-2 space-y-2">
                  {selected.issues.map((i) => (
                    <div key={i.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold uppercase text-slate-500">[{i.severity}]</span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">{i.title}</span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-400">{i.recommendation}</p>
                    </div>
                  ))}
                  {selected.issues.length === 0 && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">Clean — no issues flagged on this page.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
