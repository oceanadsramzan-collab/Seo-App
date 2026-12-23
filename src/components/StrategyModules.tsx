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
import { Download, ExternalLink, Loader2, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type {
  AuditResult,
  BlogTopicBrief,
  ResearchResult,
  SpecialistNote,
  SpecialistRole,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { downloadFile } from '../lib/csv.ts';
import { analyzeSemanticSeo } from '../lib/seoChecks.ts';
import { MarkdownView } from './MarkdownView.tsx';
import { SpecialistInsightBox } from './SpecialistInsightBox.tsx';

// 5. Keyword Research
export function KeywordResearchModule({
  audit,
  onSaveSpecialistNote,
}: {
  audit: AuditResult;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}) {
  const [intentFilter, setIntentFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [researchTarget, setResearchTarget] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [grounded, setGrounded] = useState<ResearchResult | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return audit.keywords.filter((k) => {
      if (intentFilter !== 'all' && k.intent !== intentFilter) return false;
      if (q && !k.phrase.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [audit.keywords, intentFilter, query]);

  async function runGrounded(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.syncAudit(audit);
      const res = await api.research(audit.id, 'keywords', researchTarget.trim() || audit.domain);
      setGrounded(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Grounded keyword research failed.');
    } finally {
      setLoading(false);
    }
  }

  function exportCsv() {
    const header = 'Phrase,Intent,Frequency,Pages,AvgDensity%,SampleURL,VerifiedVolume\n';
    const rows = filtered
      .map((k) => `"${k.phrase}",${k.intent},${k.frequency},${k.pagesCount},${k.avgDensity},"${k.sampleUrls[0] ?? ''}",Not verified`)
      .join('\n');
    downloadFile(`${audit.domain}-keywords.csv`, header + rows, 'text/csv;charset=utf-8');
  }

  const chartData = ['informational', 'commercial', 'transactional', 'navigational'].map((intent) => ({
    intent,
    count: audit.keywords.filter((k) => k.intent === intent).length,
  }));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Extracted Phrases</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {audit.keywords.length}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Derived from crawled content; volume/CPC/KD are not fabricated when external APIs are disconnected.
          </p>
        </div>
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold uppercase text-slate-500">Search Intent Distribution</h3>
          <div className="mt-2 h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="intent" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Keyword-to-URL Mapping */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Page Keyword Mapping (Primary = Focus Keyword)
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter phrase…"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={intentFilter}
              onChange={(e) => setIntentFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">All intents</option>
              <option value="informational">Informational</option>
              <option value="commercial">Commercial</option>
              <option value="transactional">Transactional</option>
              <option value="navigational">Navigational</option>
            </select>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Phrase</th>
                <th className="px-3 py-2.5 font-semibold">Intent</th>
                <th className="px-3 py-2.5 font-semibold">Freq</th>
                <th className="px-3 py-2.5 font-semibold">Pages</th>
                <th className="px-3 py-2.5 font-semibold">Density</th>
                <th className="px-3 py-2.5 font-semibold">Source</th>
                <th className="px-3 py-2.5 font-semibold">Volume / CPC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((kw) => (
                <tr key={kw.phrase}>
                  <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">{kw.phrase}</td>
                  <td className="px-3 py-2 uppercase text-[10px] font-semibold text-slate-500">{kw.intent}</td>
                  <td className="px-3 py-2 font-mono">{kw.frequency}</td>
                  <td className="px-3 py-2 font-mono">{kw.pagesCount}</td>
                  <td className="px-3 py-2 font-mono">{kw.avgDensity}%</td>
                  <td className="px-3 py-2 text-slate-500">crawled-content</td>
                  <td className="px-3 py-2 text-slate-400 italic">Not verified</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Google Search Grounded Keyword Research */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          Live Google Search Grounded Keyword Research
        </h3>
        <form onSubmit={runGrounded} className="mt-3 flex flex-wrap gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={researchTarget}
              onChange={(e) => setResearchTarget(e.target.value)}
              placeholder="Topic, service, or target market (e.g., dental clinic Austin)…"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Research Keywords
          </button>
        </form>
        {error && (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </p>
        )}
        {grounded && (
          <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-amber-700 dark:text-amber-300">{grounded.caveat}</p>
            <MarkdownView content={grounded.content} />
            {grounded.sources.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                {grounded.sources.map((s) => (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400"
                  >
                    <span className="max-w-[180px] truncate">{s.title || s.url}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="keywords"
        label="Keyword Strategy Specialist"
        onSaveNote={onSaveSpecialistNote}
      />
    </div>
  );
}

// 6. Content Strategy
export function ContentStrategyModule({
  audit,
  briefs,
  onSaveBriefs,
  onSaveSpecialistNote,
}: {
  audit: AuditResult;
  briefs: BlogTopicBrief[];
  onSaveBriefs: (list: BlogTopicBrief[]) => void;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}) {
  const [title, setTitle] = useState('');
  const [primaryKw, setPrimaryKw] = useState('');
  const [slug, setSlug] = useState('');

  const thinPages = audit.pages.filter((p) => p.indexable && p.wordCount < 300);
  const dupContent = audit.duplicates.filter((d) => d.type === 'content');
  const wordBuckets = [
    { range: '<150', count: audit.pages.filter((p) => p.wordCount < 150).length },
    { range: '150–499', count: audit.pages.filter((p) => p.wordCount >= 150 && p.wordCount < 500).length },
    { range: '500–999', count: audit.pages.filter((p) => p.wordCount >= 500 && p.wordCount < 1000).length },
    { range: '1000+', count: audit.pages.filter((p) => p.wordCount >= 1000).length },
  ];

  function addBrief(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !primaryKw.trim()) return;
    const item: BlogTopicBrief = {
      id: `brief-${Date.now()}`,
      title: title.trim(),
      primaryKeyword: primaryKw.trim(),
      supportingKeywords: audit.keywords.slice(0, 3).map((k) => k.phrase),
      targetUrlSlug: slug.trim() || `/blog/${primaryKw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      searchIntent: 'informational',
      outline: ['Introduction', 'Core Strategy / Guide', 'Common Mistakes', 'FAQ'],
      internalLinkTargets: audit.pages.slice(0, 2).map((p) => p.finalUrl),
      wordCountTarget: 1200,
      priority: 'medium',
      briefSummary: `Target "${primaryKw.trim()}" and link internally to key service/pillar pages.`,
    };
    onSaveBriefs([item, ...briefs]);
    setTitle('');
    setPrimaryKw('');
    setSlug('');
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Content Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-teal-600 dark:text-teal-400">
            {audit.summary.contentScore}/100
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Avg {audit.summary.avgWordCount} words · {thinPages.length} thin · {dupContent.length} duplicate groups
          </p>
        </div>
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold uppercase text-slate-500">Page Word Count Distribution</h3>
          <div className="mt-2 h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={wordBuckets} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="range" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Blog Topic Briefs & Calendar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Content Briefs &amp; Blog Topics ({briefs.length + (audit.blogTopics?.length ?? 0)})
        </h3>
        <form onSubmit={addBrief} className="mt-3 grid gap-2 md:grid-cols-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Proposed blog title…"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={primaryKw}
            onChange={(e) => setPrimaryKw(e.target.value)}
            placeholder="Primary keyword…"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Brief
          </button>
        </form>

        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {[...briefs, ...(audit.blogTopics ?? [])].map((b) => (
            <div key={b.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-xs">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{b.title}</p>
                <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                  {b.targetUrlSlug} · Primary: {b.primaryKeyword} · Target: {b.wordCountTarget} words
                </p>
                <p className="mt-1 text-slate-500">{b.briefSummary}</p>
              </div>
              {briefs.some((x) => x.id === b.id) && (
                <button
                  type="button"
                  onClick={() => onSaveBriefs(briefs.filter((x) => x.id !== b.id))}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          {briefs.length === 0 && (audit.blogTopics?.length ?? 0) === 0 && (
            <p className="py-4 text-xs text-slate-500">
              Add a custom brief above or run the Autonomous AI SEO Employee to auto-generate topic briefs.
            </p>
          )}
        </div>
      </div>

      {/* Thin Content Pages */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Thin Content Candidates (&lt;300 words: {thinPages.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2 font-semibold">URL</th>
                <th className="px-3 py-2 font-semibold">Title</th>
                <th className="px-3 py-2 font-semibold">Word Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {thinPages.map((p) => (
                <tr key={p.finalUrl}>
                  <td className="max-w-xs truncate px-4 py-2 font-mono text-indigo-600 dark:text-indigo-400">{p.path || '/'}</td>
                  <td className="max-w-sm truncate px-3 py-2">{p.title || '—'}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-amber-600">{p.wordCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {thinPages.length === 0 && <p className="p-5 text-center text-xs text-emerald-600">No thin indexable pages detected.</p>}
        </div>
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="content"
        label="Content Strategy Specialist"
        onSaveNote={onSaveSpecialistNote}
      />
    </div>
  );
}

// 7. Semantic SEO
export function SemanticSeoModule({ audit }: { audit: AuditResult }) {
  const semantic = useMemo(() => analyzeSemanticSeo(audit), [audit]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Total Headings Analyzed</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
            {semantic.totalHeadings}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Recurring Concept Terms</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {semantic.headingTerms.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Pages w/ Entity Schema</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-600">
            {audit.summary.pagesWithSchema}/{audit.summary.totalPages}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Semantic Phrase Coverage Matrix (Title vs H1 vs H2 vs Body)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Phrase / Entity</th>
                <th className="px-3 py-2.5 font-semibold">In Title</th>
                <th className="px-3 py-2.5 font-semibold">In H1</th>
                <th className="px-3 py-2.5 font-semibold">In H2</th>
                <th className="px-3 py-2.5 font-semibold">Body Pages</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {semantic.coverageMatrix.map((row) => (
                <tr key={row.phrase}>
                  <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">{row.phrase}</td>
                  <td className="px-3 py-2 font-mono">{row.inTitle}</td>
                  <td className="px-3 py-2 font-mono">{row.inH1}</td>
                  <td className="px-3 py-2 font-mono">{row.inH2}</td>
                  <td className="px-3 py-2 font-mono">{row.inBodyPages}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {semantic.coverageMatrix.length === 0 && (
            <p className="p-6 text-center text-xs text-slate-500">Crawl more pages to build a semantic coverage matrix.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Dominant Heading Concepts (Stop-words Excluded)
        </h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {semantic.headingTerms.map((t) => (
            <span
              key={t.term}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              {t.term} <span className="font-mono text-indigo-600 dark:text-indigo-400">({t.count})</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// 8. Topic Clusters
export function TopicClustersModule({ audit }: { audit: AuditResult }) {
  const chartData = audit.clusters.map((c) => ({
    name: c.label.slice(0, 14),
    pages: c.pages.length,
    coverage: c.internalLinkCoverage,
  }));

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Cluster Size vs Internal Link Coverage
        </h3>
        <p className="text-xs text-slate-500">
          About/Contact/Legal utility pages are excluded from pillar selection. Single-page clusters report 0% pair coverage rather than misleading 100%.
        </p>
        <div className="mt-4 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Bar dataKey="pages" name="Pages" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              <Bar dataKey="coverage" name="Link Coverage %" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {audit.clusters.map((c) => (
          <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{c.label}</h4>
              <span className="font-mono text-xs text-slate-500">
                {c.pages.length} page(s) · {c.internalLinkCoverage}% linked
              </span>
            </div>
            <p className="mt-1 truncate font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
              Pillar: {c.pillarUrl}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full bg-emerald-500" style={{ width: `${c.internalLinkCoverage}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-500">Avg words: {c.avgWordCount}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {c.keywords.map((kw) => (
                <span key={kw} className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                  {kw}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
