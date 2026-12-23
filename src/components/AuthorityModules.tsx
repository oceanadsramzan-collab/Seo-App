import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink, Link2, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import type {
  AuditResult,
  BacklinkRecord,
  ResearchResult,
  SpecialistNote,
  SpecialistRole,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { findColumn, parseCsvText } from '../lib/csv.ts';
import type { ManualCompetitor } from '../lib/storage.ts';
import { MarkdownView } from './MarkdownView.tsx';
import { SpecialistInsightBox } from './SpecialistInsightBox.tsx';

// 9. Internal Linking
export function InternalLinkingModule({
  audit,
  onSaveSpecialistNote,
}: {
  audit: AuditResult;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}) {
  const orphans = audit.pages.filter((p) => p.depth > 0 && p.inboundLinksCount === 0 && p.indexable && !p.isNonEditorial);
  const topByPr = [...audit.pages]
    .sort((a, b) => (b.internalPageRank ?? 0) - (a.internalPageRank ?? 0))
    .slice(0, 12);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Internal Links Discovered</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {audit.summary.totalInternalLinks}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">External Links</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
            {audit.summary.totalExternalLinks}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Editorial Orphan Pages</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600">{orphans.length}</p>
        </div>
      </div>

      {/* Normalized Internal PageRank */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Normalized Internal PageRank Distribution (Top Pages)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2 font-semibold">URL</th>
                <th className="px-3 py-2 font-semibold">Depth</th>
                <th className="px-3 py-2 font-semibold">Inbound</th>
                <th className="px-3 py-2 font-semibold">Outbound Int</th>
                <th className="px-3 py-2 font-semibold">Internal PR (0–100)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {topByPr.map((p) => (
                <tr key={p.finalUrl}>
                  <td className="max-w-xs truncate px-4 py-2 font-mono text-indigo-600 dark:text-indigo-400">{p.path || '/'}</td>
                  <td className="px-3 py-2 font-mono">{p.depth}</td>
                  <td className="px-3 py-2 font-mono">{p.inboundLinksCount}</td>
                  <td className="px-3 py-2 font-mono">{p.internalLinksCount}</td>
                  <td className="px-3 py-2 font-mono font-semibold">{p.internalPageRank ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Link Suggestions */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
          <Link2 className="h-4 w-4 text-indigo-600" />
          Internal Link Opportunities ({audit.linkSuggestions.length})
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {audit.linkSuggestions.map((s) => (
            <div key={s.id} className="space-y-1 p-4 text-xs">
              <div className="flex items-center gap-2">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${s.priority === 'high' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>
                  {s.priority}
                </span>
                <span className="font-semibold">Suggested Anchor: &ldquo;{s.suggestedAnchor}&rdquo;</span>
              </div>
              <p className="font-mono text-[11px] text-slate-500">
                {s.fromUrl} → <span className="text-indigo-600 dark:text-indigo-400">{s.toUrl}</span>
              </p>
              <p className="text-slate-500">{s.reason}</p>
            </div>
          ))}
          {audit.linkSuggestions.length === 0 && (
            <p className="p-6 text-center text-xs text-slate-500">No missing intra-cluster link opportunities flagged.</p>
          )}
        </div>
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="internal-links"
        label="Internal Linking Architect"
        onSaveNote={onSaveSpecialistNote}
      />
    </div>
  );
}

// 10. Competitor Analysis
export function CompetitorAnalysisModule({
  audit,
  competitors,
  onSaveCompetitors,
  onSaveSpecialistNote,
}: {
  audit: AuditResult;
  competitors: ManualCompetitor[];
  onSaveCompetitors: (list: ManualCompetitor[]) => void;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}) {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [keyword, setKeyword] = useState('');
  const [target, setTarget] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResearchResult | null>(null);

  function addCompetitor(e: React.FormEvent) {
    e.preventDefault();
    if (!domain.trim()) return;
    onSaveCompetitors([
      {
        id: `comp-${Date.now()}`,
        name: name.trim() || domain.trim(),
        domain: domain.trim(),
        targetKeyword: keyword.trim() || audit.keywords[0]?.phrase || '',
        notes: 'Manually added — verify live SERP position separately',
        addedAt: new Date().toISOString(),
      },
      ...competitors,
    ]);
    setName('');
    setDomain('');
    setKeyword('');
  }

  async function runDiscovery(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.syncAudit(audit);
      const res = await api.research(audit.id, 'competitors', target.trim() || audit.domain);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Competitor discovery failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Search-Discovered Competitors (Google Search Grounding)
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Search-grounding citations are labeled as Search-Discovered Competitors, never fabricated SERP rank positions.
        </p>
        <form onSubmit={runDiscovery} className="mt-3 flex flex-wrap gap-3">
          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Target keyword or niche…"
            className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Discover Competitors
          </button>
        </form>
        {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
        {result && (
          <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-amber-700 dark:text-amber-300">{result.caveat}</p>
            <MarkdownView content={result.content} />
            {result.sources.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                {result.sources.map((s) => (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-indigo-600 dark:border-slate-700 dark:bg-slate-900"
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

      {/* Manual Competitor Tracker */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Tracked Competitors ({competitors.length})
        </h3>
        <form onSubmit={addCompetitor} className="mt-3 grid gap-2 md:grid-cols-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Competitor name"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="https://competitor.com"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Target keyword"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white dark:bg-indigo-600"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Competitor
          </button>
        </form>
        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {competitors.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <div>
                <p className="font-semibold">{c.name}</p>
                <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                  {c.domain} {c.targetKeyword ? `· kw: ${c.targetKeyword}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSaveCompetitors(competitors.filter((x) => x.id !== c.id))}
                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="competitors"
        label="Competitive Positioning Specialist"
        onSaveNote={onSaveSpecialistNote}
      />
    </div>
  );
}

// 11. Backlink Analysis (Two Separate Tabs: Existing Backlink Analysis + New Backlink Opportunities)
export function BacklinkAnalysisModule({
  audit,
  backlinks,
  onSaveBacklinks,
}: {
  audit: AuditResult;
  backlinks: BacklinkRecord[];
  onSaveBacklinks: (list: BacklinkRecord[]) => void;
}) {
  const [subTab, setSubTab] = useState<'existing' | 'opportunities'>('existing');
  const [target, setTarget] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oppsResult, setOppsResult] = useState<ResearchResult | null>(null);

  async function handleCsvUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const parsed = parseCsvText(await file.text());
      const srcCol = findColumn(parsed.headers, [/source.*url/, /referring.*url/, /^url$/, /from/]);
      const tgtCol = findColumn(parsed.headers, [/target.*url/, /destination/, /to/]);
      const anchorCol = findColumn(parsed.headers, [/anchor/]);
      const relCol = findColumn(parsed.headers, [/rel/, /type/, /follow/]);
      if (!srcCol) {
        setError('Could not detect a source URL column in the uploaded CSV.');
        return;
      }
      const imported: BacklinkRecord[] = parsed.rows.slice(0, 500).map((r, idx) => {
        const srcUrl = r[srcCol] ?? '';
        let sourceDomain = srcUrl;
        try {
          sourceDomain = new URL(srcUrl).hostname;
        } catch {
          // keep raw
        }
        const rawRel = (relCol ? r[relCol] : '').toLowerCase();
        const rel: BacklinkRecord['rel'] = rawRel.includes('nofollow')
          ? 'nofollow'
          : rawRel.includes('sponsored')
          ? 'sponsored'
          : rawRel.includes('ugc')
          ? 'ugc'
          : rawRel.includes('dofollow') || rawRel.includes('follow')
          ? 'dofollow'
          : 'unknown';
        return {
          id: `bl-${Date.now()}-${idx}`,
          sourceUrl: srcUrl,
          sourceDomain,
          targetUrl: tgtCol ? r[tgtCol] : audit.seedUrl,
          anchorText: anchorCol ? r[anchorCol] : '',
          rel,
          status: 'active',
          importedFrom: 'manual-csv',
          verifiedAt: new Date().toISOString(),
        };
      });
      onSaveBacklinks(imported);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse backlink CSV.');
    }
  }

  async function runOpps(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.syncAudit(audit);
      const res = await api.research(audit.id, 'backlinks', target.trim() || audit.domain);
      setOppsResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opportunity research failed.');
    } finally {
      setLoading(false);
    }
  }

  const relChart = ['dofollow', 'nofollow', 'ugc', 'sponsored', 'unknown'].map((rel) => ({
    rel,
    count: backlinks.filter((b) => b.rel === rel).length,
  }));

  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setSubTab('existing')}
          className={`rounded-lg px-4 py-2 text-xs font-medium transition ${
            subTab === 'existing'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          A. Existing Backlink Analysis ({backlinks.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('opportunities')}
          className={`rounded-lg px-4 py-2 text-xs font-medium transition ${
            subTab === 'opportunities'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          B. New Backlink Opportunities
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </p>
      )}

      {subTab === 'existing' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Verified Backlink CSV Import
              </h3>
              <p className="text-xs text-slate-500">
                Import exported backlink CSV files from Search Console or third-party tools. No fabricated DA/DR/toxicity scores are ever displayed.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700">
              <Upload className="h-3.5 w-3.5" />
              Upload Backlinks CSV
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleCsvUpload(e.target.files?.[0])} />
            </label>
          </div>

          {backlinks.length > 0 && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h4 className="text-xs font-semibold uppercase text-slate-500">Link Rel Breakdown</h4>
                <div className="mt-2 h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={relChart} margin={{ top: 4, right: 12, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="rel" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Source Domain</th>
                        <th className="px-3 py-2 font-semibold">Source URL</th>
                        <th className="px-3 py-2 font-semibold">Anchor</th>
                        <th className="px-3 py-2 font-semibold">Rel</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {backlinks.slice(0, 100).map((b) => (
                        <tr key={b.id}>
                          <td className="px-4 py-2 font-medium">{b.sourceDomain}</td>
                          <td className="max-w-xs truncate px-3 py-2 font-mono text-indigo-600 dark:text-indigo-400">{b.sourceUrl}</td>
                          <td className="max-w-xs truncate px-3 py-2">{b.anchorText || '—'}</td>
                          <td className="px-3 py-2 uppercase text-[10px] font-semibold">{b.rel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            New Legitimate Backlink &amp; Citation Opportunities
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Researches directories, industry publications, resource pages, and PR angles using Google Search grounding. Always verify submission URLs before outreach.
          </p>
          <form onSubmit={runOpps} className="mt-3 flex flex-wrap gap-3">
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="Industry, city, or topic for link opportunities…"
              className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Find Opportunities
            </button>
          </form>
          {oppsResult && (
            <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-[11px] text-amber-700 dark:text-amber-300">{oppsResult.caveat}</p>
              <MarkdownView content={oppsResult.content} />
              {oppsResult.sources.length > 0 && (
                <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                  {oppsResult.sources.map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-indigo-600 dark:border-slate-700 dark:bg-slate-900"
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
      )}
    </div>
  );
}
