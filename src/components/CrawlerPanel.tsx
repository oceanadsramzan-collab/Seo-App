import { useEffect, useRef, useState } from 'react';
import { unzipSync } from 'fflate';
import {
  FileCode2,
  Globe,
  History,
  Loader2,
  Play,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AuditResult, CrawlProgress } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface CrawlerPanelProps {
  savedAudits: AuditResult[];
  activeAuditId: string | null;
  onAuditLoaded: (audit: AuditResult) => void;
  onSelectAudit: (audit: AuditResult) => void;
  onDeleteAudit: (id: string) => void;
}

export function CrawlerPanel({
  savedAudits,
  activeAuditId,
  onAuditLoaded,
  onSelectAudit,
  onDeleteAudit,
}: CrawlerPanelProps) {
  const [mode, setMode] = useState<'live' | 'offline'>('live');
  const [seedUrl, setSeedUrl] = useState('');
  const [maxPages, setMaxPages] = useState(30);
  const [rateLimitMs, setRateLimitMs] = useState(1000);
  const [respectRobots, setRespectRobots] = useState(true);
  const [checkExternalLinks, setCheckExternalLinks] = useState(false);
  const [baselineAuditId, setBaselineAuditId] = useState('');

  const [jobId, setJobId] = useState<string | null>(null);
  const [progress, setProgress] = useState<CrawlProgress | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [offlineDomain, setOfflineDomain] = useState('example.com');
  const [offlineHtml, setOfflineHtml] = useState('');
  const [offlinePath, setOfflinePath] = useState('/');
  const [offlineDocs, setOfflineDocs] = useState<Array<{ url: string; html: string }>>([]);
  const [isImporting, setIsImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!jobId || !isRunning) return;
    let active = true;

    const timer = window.setInterval(async () => {
      try {
        const res = await api.crawlStatus(jobId);
        if (!active) return;
        setProgress(res.progress);

        if (res.progress.status === 'completed' || res.progress.status === 'cancelled') {
          setIsRunning(false);
          if (res.auditId) {
            const loaded = await api.getAudit(res.auditId);
            if (active) onAuditLoaded(loaded.audit);
          }
        } else if (res.progress.status === 'failed') {
          setIsRunning(false);
          setError(res.error || res.progress.message || 'Crawl failed.');
        }
      } catch (err) {
        if (!active) return;
        setIsRunning(false);
        setError(err instanceof Error ? err.message : 'Lost connection to crawl job.');
      }
    }, 1000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [jobId, isRunning, onAuditLoaded]);

  async function handleStartCrawl(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!seedUrl.trim()) {
      setError('Enter a valid website URL (for example, https://example.com).');
      return;
    }
    try {
      const res = await api.startCrawl({
        seedUrl: seedUrl.trim(),
        maxPages,
        rateLimitMs,
        respectRobots,
        checkExternalLinks,
        baselineAuditId: baselineAuditId || undefined,
      });
      setJobId(res.jobId);
      setProgress(res.progress);
      setIsRunning(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start crawl.');
    }
  }

  async function handleCancel() {
    if (!jobId) return;
    try {
      await api.cancelCrawl(jobId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel crawl.');
    }
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    const nextDocs: Array<{ url: string; html: string }> = [];

    try {
      for (const file of Array.from(files)) {
        if (file.name.toLowerCase().endsWith('.zip')) {
          const buf = new Uint8Array(await file.arrayBuffer());
          const unzipped = unzipSync(buf);
          const decoder = new TextDecoder('utf-8');
          for (const [entryPath, bytes] of Object.entries(unzipped)) {
            if (/\.(html?|xhtml)$/i.test(entryPath) && !entryPath.startsWith('__MACOSX')) {
              nextDocs.push({
                url: `/${entryPath.replace(/^\/+/, '')}`,
                html: decoder.decode(bytes),
              });
            }
          }
        } else if (/\.(html?|xhtml)$/i.test(file.name)) {
          const html = await file.text();
          nextDocs.push({ url: `/${file.name}`, html });
        }
      }

      if (nextDocs.length === 0) {
        setError('No HTML files found in the selected upload.');
        return;
      }
      setOfflineDocs((prev) => [...prev, ...nextDocs].slice(0, 50));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read uploaded files.');
    }
  }

  async function handleRunOfflineAudit() {
    setError(null);
    const docs = [...offlineDocs];
    if (offlineHtml.trim()) {
      docs.push({ url: offlinePath.trim() || '/', html: offlineHtml });
    }
    if (docs.length === 0) {
      setError('Upload HTML/ZIP files or paste HTML markup to analyze.');
      return;
    }
    setIsImporting(true);
    try {
      const res = await api.offlineHtmlAudit({
        domain: offlineDomain.trim() || 'imported-site.local',
        documents: docs.slice(0, 50),
      });
      onAuditLoaded(res.audit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offline HTML audit failed.');
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              New SEO Audit
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Run a polite read-only crawl or import saved HTML/ZIP pages offline.
            </p>
          </div>
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === 'live'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Live Crawl
            </button>
            <button
              type="button"
              onClick={() => setMode('offline')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === 'offline'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Offline HTML / ZIP
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}

        {mode === 'live' ? (
          <form onSubmit={handleStartCrawl} className="mt-5 space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Website URL
                </label>
                <input
                  type="text"
                  value={seedUrl}
                  onChange={(e) => setSeedUrl(e.target.value)}
                  placeholder="https://example.com"
                  disabled={isRunning}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="flex items-end">
                {isRunning ? (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-rose-700"
                  >
                    <Square className="h-4 w-4" />
                    Stop Crawl
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700"
                  >
                    <Play className="h-4 w-4" />
                    Start Audit
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Max Pages (1–200)
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={maxPages}
                  onChange={(e) => setMaxPages(Math.max(1, Math.min(200, Number(e.target.value) || 30)))}
                  disabled={isRunning}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Crawl Delay (ms, min 1000)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={5000}
                  step={100}
                  value={rateLimitMs}
                  onChange={(e) => setRateLimitMs(Math.max(1000, Math.min(5000, Number(e.target.value) || 1000)))}
                  disabled={isRunning}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Compare Against Baseline Audit (optional)
                </label>
                <select
                  value={baselineAuditId}
                  onChange={(e) => setBaselineAuditId(e.target.value)}
                  disabled={isRunning}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">None</option>
                  {savedAudits.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.domain} — {new Date(a.createdAt).toLocaleDateString()} (Score {a.summary.healthScore})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-1 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={respectRobots}
                  onChange={(e) => setRespectRobots(e.target.checked)}
                  disabled={isRunning}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Respect robots.txt rules
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={checkExternalLinks}
                  onChange={(e) => setCheckExternalLinks(e.target.checked)}
                  disabled={isRunning}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Check sample external links (HEAD, max 25)
              </label>
            </div>

            {progress && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <span className="inline-flex items-center gap-2">
                    {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />}
                    {progress.message}
                  </span>
                  <span className="font-mono">
                    {progress.crawledCount}/{progress.maxPages}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((progress.crawledCount / Math.max(progress.maxPages, 1)) * 100))}%`,
                    }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Phase: {progress.phase}</span>
                  <span>Discovered: {progress.discoveredCount}</span>
                  <span>Errors: {progress.errorCount}</span>
                  {progress.currentUrl && <span className="truncate font-mono">{progress.currentUrl}</span>}
                </div>
              </div>
            )}
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Domain Name (used for relative URLs)
                </label>
                <input
                  type="text"
                  value={offlineDomain}
                  onChange={(e) => setOfflineDomain(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Upload HTML files or ZIP archive (max 50 pages)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".html,.htm,.xhtml,.zip"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Upload className="h-4 w-4" />
                  Select HTML / ZIP Files
                </button>
              </div>
            </div>

            {offlineDocs.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <span>Queued HTML documents ({offlineDocs.length})</span>
                  <button
                    type="button"
                    onClick={() => setOfflineDocs([])}
                    className="text-rose-600 hover:underline dark:text-rose-400"
                  >
                    Clear all
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {offlineDocs.map((d, idx) => (
                    <span
                      key={idx}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      {d.url}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Or paste a single HTML document directly
                </label>
                <input
                  type="text"
                  value={offlinePath}
                  onChange={(e) => setOfflinePath(e.target.value)}
                  placeholder="/"
                  className="w-40 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <textarea
                rows={5}
                value={offlineHtml}
                onChange={(e) => setOfflineHtml(e.target.value)}
                placeholder="<!doctype html><html><head><title>Page Title</title></head><body><h1>Hello</h1></body></html>"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={handleRunOfflineAudit}
              disabled={isImporting}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCode2 className="h-4 w-4" />}
              Analyze Offline HTML
            </button>
          </div>
        )}
      </div>

      {/* Saved Audit History */}
      {savedAudits.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved Audits ({savedAudits.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {savedAudits.map((a) => {
              const active = a.id === activeAuditId;
              return (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {a.domain}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {a.mode}
                      </span>
                      {active && (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {new Date(a.createdAt).toLocaleString()} · {a.summary.totalPages} pages · Health{' '}
                      <span className="font-mono font-semibold">{a.summary.healthScore}</span>/100
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectAudit(a)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {active ? 'Open Overview' : 'Load Audit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAudit(a.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      title="Delete saved audit"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
