import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, CheckCircle2, Copy, XCircle } from 'lucide-react';
import type { AuditResult, SpecialistNote, SpecialistRole } from '../../shared/types.ts';
import { analyzeAeoGeo, analyzeEcommerceSeo, analyzeLocalSeo } from '../lib/seoChecks.ts';
import { SpecialistInsightBox } from './SpecialistInsightBox.tsx';

// 12. Schema SEO
export function SchemaSeoModule({
  audit,
  onSaveSpecialistNote,
}: {
  audit: AuditResult;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const typeCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of audit.pages) {
      for (const s of p.schemas) {
        map.set(s.type, (map.get(s.type) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => ({ type, count }));
  }, [audit.pages]);

  const templates: Record<string, string> = {
    Organization: JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: audit.domain,
        url: audit.seedUrl,
      },
      null,
      2
    ),
    BreadcrumbList: JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: audit.seedUrl },
        ],
      },
      null,
      2
    ),
    FAQPage: JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Replace with real visible FAQ question?',
            acceptedAnswer: { '@type': 'Answer', text: 'Replace with concise verified answer.' },
          },
        ],
      },
      null,
      2
    ),
  };

  async function copy(key: string, val: string) {
    await navigator.clipboard.writeText(`<script type="application/ld+json">\n${val}\n</script>`);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Schema Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-violet-600 dark:text-violet-400">
            {audit.summary.schemaScore}/100
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Pages with JSON-LD</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
            {audit.summary.pagesWithSchema}/{audit.summary.totalPages}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Distinct Schema Types</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
            {typeCounts.length}
          </p>
        </div>
      </div>

      {typeCounts.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Detected Schema Types</h3>
          <div className="mt-3 h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={typeCounts} margin={{ top: 4, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="type" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Per-page schema inventory */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Per-Page Structured Data Inventory
          </h3>
          <p className="text-xs text-slate-500">
            Organization schema is validated distinctly from LocalBusiness (no false-positive address errors).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2 font-semibold">Page</th>
                <th className="px-3 py-2 font-semibold">Types</th>
                <th className="px-3 py-2 font-semibold">Validation Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {audit.pages.map((p) => {
                const issues = p.schemas.flatMap((s) => s.issues);
                return (
                  <tr key={p.finalUrl}>
                    <td className="max-w-xs truncate px-4 py-2 font-mono text-indigo-600 dark:text-indigo-400">{p.path || '/'}</td>
                    <td className="px-3 py-2">{p.schemas.map((s) => s.type).join(', ') || <span className="text-slate-400">None</span>}</td>
                    <td className="px-3 py-2">
                      {p.schemas.length === 0 ? (
                        <span className="text-slate-400">Missing</span>
                      ) : issues.length === 0 ? (
                        <span className="text-emerald-600 font-medium">Syntax Valid</span>
                      ) : (
                        <span className="text-amber-600">{issues.join(' | ')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Starter Snippets */}
      <div className="grid gap-4 md:grid-cols-3">
        {Object.entries(templates).map(([key, json]) => (
          <div key={key} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold">{key} Starter</span>
              <button
                type="button"
                onClick={() => copy(key, json)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] hover:bg-slate-50 dark:border-slate-700"
              >
                {copiedKey === key ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copiedKey === key ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="max-h-40 overflow-auto rounded bg-slate-900 p-2.5 text-[10px] text-slate-200">
              <code>{json}</code>
            </pre>
          </div>
        ))}
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="schema"
        label="Structured Data Specialist"
        onSaveNote={onSaveSpecialistNote}
      />
    </div>
  );
}

// 14. Local SEO
export function LocalSeoModule({ audit }: { audit: AuditResult }) {
  const local = useMemo(() => analyzeLocalSeo(audit), [audit]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Local Readiness Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {local.score}/100
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Business Type Signal</p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {local.isLocalLikely ? 'Local Business Likely' : 'Online / Non-Local Likely'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Contact / Location Pages</p>
          <p className="mt-1 font-mono text-2xl font-bold">{local.contactPages.length}</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Local SEO Signal Checklist
        </h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {local.checks.map((c) => (
            <div key={c.label} className="flex items-start gap-3 py-3 text-xs">
              {c.passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              )}
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{c.label}</p>
                <p className="text-slate-500 dark:text-slate-400">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {local.locationTerms.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-sm font-semibold">Detected Location-Hint Phrases</h3>
          <div className="flex flex-wrap gap-2">
            {local.locationTerms.map((t) => (
              <span key={t} className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                {t}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// 15. E-commerce SEO
export function EcommerceSeoModule({ audit }: { audit: AuditResult }) {
  const ecom = useMemo(() => analyzeEcommerceSeo(audit), [audit]);

  return (
    <div className="space-y-6">
      {!ecom.isEcommerceLikely && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
          This site does not show strong e-commerce signals (no Product JSON-LD or /product/ / /shop/ URLs detected). E-commerce findings below are informational only and should not be flagged as defects on service or content websites.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">E-com Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">{ecom.score}/100</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Product URLs</p>
          <p className="mt-1 font-mono text-2xl font-bold">{ecom.productPages.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Category URLs</p>
          <p className="mt-1 font-mono text-2xl font-bold">{ecom.categoryPages.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Facet / Param URLs</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600">{ecom.parameterPages.length}</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          E-commerce SEO Checklist
        </h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {ecom.checks.map((c) => (
            <div key={c.label} className="flex items-start gap-3 py-3 text-xs">
              {c.passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              )}
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{c.label}</p>
                <p className="text-slate-500 dark:text-slate-400">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// 16. AEO and GEO
export function AeoGeoModule({ audit }: { audit: AuditResult }) {
  const res = useMemo(() => analyzeAeoGeo(audit), [audit]);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        AEO/GEO checks evaluate structural readiness for answer engines and generative search. No tool can guarantee AI citations or direct-answer placement.
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">AEO Readiness Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">{res.aeoScore}/100</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">GEO Readiness Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-teal-600 dark:text-teal-400">{res.geoScore}/100</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Question Headings Found</p>
          <p className="mt-1 font-mono text-2xl font-bold">{res.questionHeadings.length}</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-semibold">AEO &amp; GEO Readiness Checklist</h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {res.checks.map((c) => (
            <div key={c.label} className="flex items-start gap-3 py-3 text-xs">
              {c.passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              )}
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{c.label}</p>
                <p className="text-slate-500 dark:text-slate-400">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold">AI Crawler Directives in robots.txt</h3>
          <pre className="mt-3 max-h-48 overflow-auto rounded bg-slate-50 p-3 font-mono text-[11px] dark:bg-slate-950">
            {res.aiCrawlerDirectives.length > 0
              ? res.aiCrawlerDirectives.join('\n')
              : 'No explicit GPTBot / ClaudeBot / PerplexityBot / Google-Extended rules detected.'}
          </pre>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold">Detected Question-Style Headings</h3>
          <ul className="mt-3 max-h-48 space-y-1.5 overflow-auto text-xs text-slate-700 dark:text-slate-300">
            {res.questionHeadings.length > 0 ? (
              res.questionHeadings.slice(0, 20).map((q, i) => (
                <li key={i} className="truncate">
                  <span className="font-medium">{q.heading}</span>{' '}
                  <span className="font-mono text-[10px] text-slate-400">{q.url}</span>
                </li>
              ))
            ) : (
              <li className="text-slate-500">Add question-led H2/H3 headings paired with direct concise answers.</li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
