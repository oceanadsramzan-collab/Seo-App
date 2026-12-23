import { useRef, useState } from 'react';
import { Gauge, Loader2, Upload } from 'lucide-react';
import type { AuditResult, PageSpeedMetric } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface TechnicalTabProps {
  audit: AuditResult;
  psiMetrics: PageSpeedMetric[];
  onAddPsiMetric: (metric: PageSpeedMetric) => void;
}

export function TechnicalTab({ audit, psiMetrics, onAddPsiMetric }: TechnicalTabProps) {
  const [psiUrl, setPsiUrl] = useState(audit.seedUrl);
  const [strategy, setStrategy] = useState<'mobile' | 'desktop'>('mobile');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function runPsi(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.analyzePageSpeed(psiUrl.trim() || audit.seedUrl, strategy);
      onAddPsiMetric(res.metrics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PageSpeed Insights request failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleJsonUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const payload = JSON.parse(await file.text()) as Record<string, unknown>;
      const res = await api.parsePageSpeedJson(payload, strategy);
      onAddPsiMetric(res.metrics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Lighthouse/PageSpeed JSON file.');
    }
  }

  const domainMetrics = psiMetrics.filter((m) => !audit.domain || m.url.includes(audit.domain) || psiMetrics.length <= 5);

  return (
    <div className="space-y-6">
      {/* PageSpeed / CWV Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Gauge className="h-4 w-4 text-indigo-600" />
              Core Web Vitals & PageSpeed Insights
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Query the live PageSpeed Insights API or import an exported Lighthouse JSON report.
            </p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => handleJsonUpload(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Lighthouse JSON
          </button>
        </div>

        <form onSubmit={runPsi} className="mt-4 flex flex-wrap gap-3">
          <input
            type="text"
            value={psiUrl}
            onChange={(e) => setPsiUrl(e.target.value)}
            placeholder="https://example.com"
            className="min-w-[240px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as 'mobile' | 'desktop')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="mobile">Mobile</option>
            <option value="desktop">Desktop</option>
          </select>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Run PageSpeed
          </button>
        </form>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}

        {domainMetrics.length > 0 && (
          <div className="mt-5 space-y-4">
            {domainMetrics.slice(0, 3).map((m) => (
              <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="truncate font-mono font-medium text-slate-800 dark:text-slate-200">{m.url}</span>
                  <span className="uppercase text-slate-500">
                    {m.strategy} · {m.source}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                  {[
                    ['Perf', m.performanceScore ?? '—'],
                    ['SEO', m.seoScore ?? '—'],
                    ['A11y', m.accessibilityScore ?? '—'],
                    ['LCP', m.lcpMs !== null ? `${(m.lcpMs / 1000).toFixed(2)}s` : '—'],
                    ['CLS', m.cls ?? '—'],
                    ['INP', m.inpMs !== null ? `${m.inpMs}ms` : '—'],
                    ['TTFB', m.ttfbMs !== null ? `${m.ttfbMs}ms` : '—'],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="rounded border border-slate-200 bg-white p-2 text-center dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-[10px] uppercase text-slate-500">{label}</p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">{val}</p>
                    </div>
                  ))}
                </div>
                {m.opportunities.length > 0 && (
                  <div className="mt-3">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Top Opportunities</p>
                    <ul className="mt-1 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                      {m.opportunities.slice(0, 5).map((op) => (
                        <li key={op.id} className="flex justify-between gap-2">
                          <span>{op.title}</span>
                          {op.savingsMs ? <span className="font-mono text-amber-600">-{Math.round(op.savingsMs)}ms</span> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Robots & Sitemap */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            robots.txt ({audit.summary.robotsFound ? 'Found' : 'Not found'})
          </h3>
          <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
            {audit.robotsTxt || 'No robots.txt retrieved for this audit.'}
          </pre>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            XML Sitemap URLs ({audit.sitemapUrls.length})
          </h3>
          <div className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
            {audit.sitemapUrls.length > 0 ? (
              <ul className="space-y-1">
                {audit.sitemapUrls.slice(0, 100).map((u, i) => (
                  <li key={i} className="truncate">{u}</li>
                ))}
              </ul>
            ) : (
              'No XML sitemap URLs discovered.'
            )}
          </div>
        </div>
      </div>

      {/* External links checked */}
      {audit.externalLinksChecked && audit.externalLinksChecked.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Checked External Links ({audit.externalLinksChecked.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Target URL</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 pl-3 font-semibold">Source Pages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {audit.externalLinksChecked.map((el) => (
                  <tr key={el.url}>
                    <td className="max-w-sm truncate py-2 pr-3 font-mono">{el.url}</td>
                    <td className={`py-2 px-3 font-mono font-semibold ${el.status >= 200 && el.status < 400 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {el.status || 'ERR'}
                    </td>
                    <td className="py-2 pl-3 text-slate-500">{el.sourcePages.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
