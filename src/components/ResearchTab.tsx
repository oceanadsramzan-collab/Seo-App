import { useState } from 'react';
import { ExternalLink, Link2, Loader2, Search, Sparkles } from 'lucide-react';
import type { AuditResult, ResearchResult } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { MarkdownView } from './MarkdownView.tsx';

type SubTab = 'keywords' | 'clusters' | 'links' | 'grounded';

export function ResearchTab({ audit }: { audit: AuditResult }) {
  const [subTab, setSubTab] = useState<SubTab>('keywords');
  const [researchKind, setResearchKind] = useState<'keywords' | 'competitors' | 'backlinks' | 'plan'>('keywords');
  const [target, setTarget] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Partial<Record<typeof researchKind, ResearchResult>>>({});

  async function runResearch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      // Ensure audit is synced to server memory before calling /api/seo/research
      await api.syncAudit(audit);
      const res = await api.research(audit.id, researchKind, target.trim());
      setResults((prev) => ({ ...prev, [researchKind]: res }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Grounded research request failed.');
    } finally {
      setLoading(false);
    }
  }

  const activeResult = results[researchKind];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['keywords', `Keywords (${audit.keywords.length})`],
            ['clusters', `Topic Clusters (${audit.clusters.length})`],
            ['links', `Internal Links (${audit.linkSuggestions.length})`],
            ['grounded', 'Grounded Web Research'],
          ] as Array<[SubTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              subTab === id
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'keywords' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Extracted directly from crawled body text. No third-party search volume estimates are fabricated.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Phrase</th>
                  <th className="px-3 py-2.5 font-semibold">Intent</th>
                  <th className="px-3 py-2.5 font-semibold">Freq</th>
                  <th className="px-3 py-2.5 font-semibold">Pages</th>
                  <th className="px-3 py-2.5 font-semibold">Avg Density</th>
                  <th className="px-3 py-2.5 font-semibold">Sample URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {audit.keywords.map((kw) => (
                  <tr key={kw.phrase}>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{kw.phrase}</td>
                    <td className="px-3 py-2.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {kw.intent}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono">{kw.frequency}</td>
                    <td className="px-3 py-2.5 font-mono">{kw.pagesCount}</td>
                    <td className="px-3 py-2.5 font-mono">{kw.avgDensity}%</td>
                    <td className="max-w-xs truncate px-3 py-2.5 font-mono text-slate-500">
                      {kw.sampleUrls[0] ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {audit.keywords.length === 0 && (
            <p className="p-6 text-center text-sm text-slate-500">No repeated keyword phrases extracted.</p>
          )}
        </div>
      )}

      {subTab === 'clusters' && (
        <div className="grid gap-4 md:grid-cols-2">
          {audit.clusters.map((cluster) => (
            <div
              key={cluster.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {cluster.label}
                </h3>
                <span className="font-mono text-xs text-slate-500">
                  {cluster.pages.length} pages · {cluster.internalLinkCoverage}% linked
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                Pillar: {cluster.pillarUrl}
              </p>
              <p className="mt-2 text-xs text-slate-500">Avg words: {cluster.avgWordCount}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {cluster.keywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {audit.clusters.length === 0 && (
            <div className="col-span-full rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              No topic clusters formed from this crawl.
            </div>
          )}
        </div>
      )}

      {subTab === 'links' && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <Link2 className="h-4 w-4 text-indigo-600" />
            Internal link recommendations connecting supporting pages with cluster pillars.
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {audit.linkSuggestions.map((s) => (
              <div key={s.id} className="space-y-1 p-4 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      s.priority === 'high'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        : s.priority === 'medium'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {s.priority}
                  </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    Anchor: &ldquo;{s.suggestedAnchor}&rdquo;
                  </span>
                </div>
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  {s.fromUrl} → <span className="text-indigo-600 dark:text-indigo-400">{s.toUrl}</span>
                </p>
                <p className="text-slate-500">{s.reason}</p>
              </div>
            ))}
            {audit.linkSuggestions.length === 0 && (
              <p className="p-6 text-center text-sm text-slate-500">
                No missing intra-cluster link opportunities identified.
              </p>
            )}
          </div>
        </div>
      )}

      {subTab === 'grounded' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                Google Search Grounded Research
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uses Gemini with Google Search grounding. Does not claim exact SERP ranks or private backlink index counts.
              </p>
            </div>
          </div>

          <form onSubmit={runResearch} className="mt-4 flex flex-wrap gap-3">
            <select
              value={researchKind}
              onChange={(e) => setResearchKind(e.target.value as typeof researchKind)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="keywords">Keyword Research</option>
              <option value="competitors">Competitor Landscape</option>
              <option value="backlinks">Backlink / PR Opportunities</option>
              <option value="plan">90-Day SEO Plan</option>
            </select>
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="Optional focus topic, market, or competitor…"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Run Research
            </button>
          </form>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </div>
          )}

          {activeResult && (
            <div className="mt-5 space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950">
              <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                {activeResult.caveat}
              </div>
              <MarkdownView content={activeResult.content} />
              {activeResult.sources.length > 0 && (
                <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                  <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Grounded Web Sources ({activeResult.sources.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {activeResult.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400"
                      >
                        <span className="max-w-[220px] truncate">{src.title || src.url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
