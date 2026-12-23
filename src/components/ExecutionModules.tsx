import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  FileArchive,
  Globe,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  Upload,
  XCircle,
  Pause,
  Square,
  Sparkles,
} from 'lucide-react';
import type {
  AuditResult,
  AutonomousRunState,
  HtmlChangeProposal,
  HtmlZipSessionSummary,
  WordPressBatch,
  WordPressChangeProposal,
  WordPressContentItem,
  WordPressSessionInfo,
} from '../../shared/types.ts';
import { api, type AgentSessionStateView } from '../lib/api.ts';
import { MarkdownView } from './MarkdownView.tsx';

// 23. AI SEO Employee — Execute & Fix
export function AiEmployeeModule({
  audit,
  onAuditLoaded,
  onNavigate,
}: {
  audit: AuditResult | null;
  onAuditLoaded: (audit: AuditResult) => void;
  onNavigate: (tab: string) => void;
}) {
  const [urlInput, setUrlInput] = useState(audit?.seedUrl ?? '');
  const [maxPages, setMaxPages] = useState(20);
  const [run, setRun] = useState<AutonomousRunState | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live Gemini function-calling Agent Engine state
  const [agentInstruction, setAgentInstruction] = useState('Meri website ka complete SEO karo.');
  const [agentRun, setAgentRun] = useState<AgentSessionStateView | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [toolCount, setToolCount] = useState<number>(22);
  const [browserNote, setBrowserNote] = useState<string | null>(null);

  useEffect(() => {
    void api.agentTools().then((d) => {
      setToolCount(d.tools.length);
      if (!d.browserAutomation.available) {
        setBrowserNote(d.browserAutomation.reason);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!agentRun || (agentRun.status !== 'running' && agentRun.status !== 'paused')) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.agentStatus(agentRun.agentRunId);
        if (!active) return;
        setAgentRun(res.run);
        if (res.run.status === 'completed' && res.run.auditId) {
          const loaded = await api.getAudit(res.run.auditId).catch(() => null);
          if (active && loaded?.audit) onAuditLoaded(loaded.audit);
        }
      } catch {
        // ignore transient poll error
      }
    }, 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [agentRun, onAuditLoaded]);

  async function startToolAgent(e: React.FormEvent) {
    e.preventDefault();
    setAgentError(null);
    if (!agentInstruction.trim()) return;
    try {
      const res = await api.agentRun({
        instruction: agentInstruction.trim(),
        url: urlInput.trim() || undefined,
        audit,
        maxTurns: 7,
      });
      setAgentRun(res.run);
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Failed to start agent run.');
    }
  }

  useEffect(() => {
    if (!run || run.status !== 'running') return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.autonomousStatus(run.runId);
        if (!active) return;
        setRun(res.run);
        if (res.run.status === 'completed' && res.run.auditId) {
          const loaded = await api.getAudit(res.run.auditId);
          if (active) onAuditLoaded(loaded.audit);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Lost connection to AI Employee run.');
      }
    }, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [run, onAuditLoaded]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!urlInput.trim()) {
      setError('Enter a target website URL first.');
      return;
    }
    try {
      const res = await api.startAutonomous(urlInput.trim(), maxPages);
      setRun(res.run);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start autonomous run.');
    }
  }

  const detectedPlatform = audit?.businessProfile?.platform ?? 'Unknown';
  const showHinglishPrompt =
    run?.status === 'completed' && run.promptMessage
      ? run.promptMessage
      : audit && audit.summary.totalPages > 0
      ? 'Maine aapki website ka SEO analysis complete kar liya hai. Ye verified issues aur important improvements hain. Kya main inhe fix karna shuru karun?'
      : null;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-indigo-100 p-2.5 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              AI SEO Employee — Execute &amp; Fix
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Enter a website URL to execute platform detection, crawling, technical/on-page checks, keyword/competitor/backlink research, 30-day planning, and adversarial QA automatically.
            </p>
          </div>
        </div>

        <form onSubmit={start} className="mt-4 flex flex-wrap gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Globe className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com"
              disabled={run?.status === 'running'}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <input
            type="number"
            min={1}
            max={100}
            value={maxPages}
            onChange={(e) => setMaxPages(Math.max(1, Math.min(100, Number(e.target.value) || 20)))}
            disabled={run?.status === 'running'}
            className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            title="Max crawl pages"
          />
          <button
            type="submit"
            disabled={run?.status === 'running'}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {run?.status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Start Complete SEO Audit
          </button>
        </form>

        {error && (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </p>
        )}

        {/* Execution Steps */}
        {run && (
          <div className="mt-5 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            {run.steps.map((s) => (
              <div key={s.key} className="flex items-start gap-2.5 text-xs">
                {s.status === 'completed' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : s.status === 'warning' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                ) : s.status === 'failed' ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                ) : s.status === 'running' ? (
                  <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                ) : (
                  <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-slate-300 dark:bg-slate-700" />
                )}
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{s.label}</span>
                  <span className="ml-2 text-slate-500 dark:text-slate-400">{s.message}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Tool-Calling Agent Engine Activity */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Autonomous Tool-Calling Agent ({toolCount} registered tools)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Real Gemini function-calling loop: Understand → Plan → Execute Tool → Observe → Verify → Correct → Deliver.
            </p>
            {browserNote && (
              <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                Browser automation unavailable in this runtime ({browserNote}). Uses WordPress REST / Connector Plugin &amp; HTML ZIP Editor instead.
              </p>
            )}
          </div>
          {agentRun && (
            <div className="flex items-center gap-2">
              {agentRun.status === 'running' && (
                <button
                  type="button"
                  onClick={() => void api.agentPause(agentRun.agentRunId).then((r) => setAgentRun(r.run))}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:border-amber-800 dark:text-amber-300"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </button>
              )}
              {agentRun.status === 'paused' && (
                <button
                  type="button"
                  onClick={() => void api.agentResume(agentRun.agentRunId).then((r) => setAgentRun(r.run))}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white"
                >
                  <Play className="h-3.5 w-3.5" />
                  Resume
                </button>
              )}
              {(agentRun.status === 'running' || agentRun.status === 'paused') && (
                <button
                  type="button"
                  onClick={() => void api.agentCancel(agentRun.agentRunId).then((r) => setAgentRun(r.run))}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:border-rose-800 dark:text-rose-300"
                >
                  <Square className="h-3.5 w-3.5" />
                  Cancel
                </button>
              )}
            </div>
          )}
        </div>

        <form onSubmit={startToolAgent} className="mt-4 flex flex-wrap gap-3">
          <input
            type="text"
            value={agentInstruction}
            onChange={(e) => setAgentInstruction(e.target.value)}
            placeholder="e.g., Meri website ka complete SEO karo."
            disabled={agentRun?.status === 'running' || agentRun?.status === 'paused'}
            className="min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={agentRun?.status === 'running' || agentRun?.status === 'paused'}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {agentRun?.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Run Agent Engine
          </button>
        </form>

        {agentError && (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {agentError}
          </p>
        )}

        {agentRun && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Status: <strong className="uppercase text-slate-800 dark:text-slate-200">{agentRun.status}</strong> · Turns: {agentRun.turnCount}/{agentRun.maxTurns}
              </span>
              <span>Skills: {agentRun.selectedSkills.join(', ')}</span>
            </div>
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              {agentRun.events.map((ev) => (
                <div key={ev.id} className="flex items-start gap-2">
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                    ev.status === 'completed' ? 'bg-emerald-500'
                      : ev.status === 'running' ? 'bg-indigo-500 animate-pulse'
                      : ev.status === 'warning' ? 'bg-amber-500'
                      : 'bg-rose-500'
                  }`} />
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-[10px] uppercase text-slate-400">[{ev.phase}{ev.toolName ? `:${ev.toolName}` : ''}]</span>{' '}
                    <span className="text-slate-800 dark:text-slate-200">{ev.message}</span>
                  </div>
                </div>
              ))}
            </div>
            {agentRun.artifacts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {agentRun.artifacts.map((art, i) => (
                  <span key={i} className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                    {art.label} {art.detail ? `· ${art.detail}` : ''}
                  </span>
                ))}
              </div>
            )}
            {agentRun.finalSummary && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
                <MarkdownView content={agentRun.finalSummary} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Exact Hinglish Approval Prompt (only shown after actual audit results exist) */}
      {showHinglishPrompt && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-6 dark:border-indigo-900/60 dark:bg-indigo-950/30">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            &ldquo;{showHinglishPrompt}&rdquo;
          </p>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
            Detected platform: <strong>{detectedPlatform}</strong> · Critical issues:{' '}
            <strong>{audit?.summary.criticalCount ?? 0}</strong> · Warnings:{' '}
            <strong>{audit?.summary.warningCount ?? 0}</strong>. No live changes happen without explicit approval.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  detectedPlatform.toLowerCase().includes('wordpress')
                    ? 'wordpress-access'
                    : 'html-editor'
                )
              }
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              Yes — Open {detectedPlatform.toLowerCase().includes('wordpress') ? 'WordPress Access' : 'HTML Website Editor'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('wordpress-access')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Open WordPress Access
            </button>
            <button
              type="button"
              onClick={() => onNavigate('html-editor')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Open HTML Website Editor
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Download Hinglish Report First
            </button>
          </div>
        </div>
      )}

      {/* Personalized 30-Day SEO Plan */}
      {audit?.thirtyDayPlan && audit.thirtyDayPlan.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Personalized 30-Day SEO Execution Plan
            </h3>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2 font-semibold">Day</th>
                  <th className="px-3 py-2 font-semibold">Phase</th>
                  <th className="px-3 py-2 font-semibold">Task</th>
                  <th className="px-3 py-2 font-semibold">Objective</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {audit.thirtyDayPlan.map((d) => (
                  <tr key={d.day}>
                    <td className="px-4 py-2 font-mono font-semibold">Day {d.day}</td>
                    <td className="px-3 py-2 text-slate-500">{d.phase}</td>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{d.title}</td>
                    <td className="max-w-sm px-3 py-2 text-slate-600 dark:text-slate-400">{d.objective}</td>
                    <td className="px-3 py-2">{d.status}</td>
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

// 24. WordPress Access (completely separate; real REST API auth, never persisted in localStorage)
export function WordPressAccessModule({ audit }: { audit?: AuditResult | null }) {
  const [siteUrl, setSiteUrl] = useState(audit?.seedUrl ?? '');
  const [username, setUsername] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<WordPressSessionInfo | null>(null);
  const [items, setItems] = useState<WordPressContentItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<WordPressContentItem | null>(null);
  const [field, setField] = useState<WordPressChangeProposal['field']>('title');
  const [afterValue, setAfterValue] = useState('');
  const [batch, setBatch] = useState<WordPressBatch | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConnecting(true);
    try {
      const res = await api.wpConnect({ siteUrl: siteUrl.trim(), username: username.trim(), appPassword });
      setSession(res.session);
      setAppPassword(''); // Immediately clear password from React state
      const content = await api.wpContent(res.session.sessionToken);
      setItems(content.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'WordPress connection failed.');
    } finally {
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    if (session) {
      await api.wpDisconnect(session.sessionToken).catch(() => {});
    }
    setSession(null);
    setItems([]);
    setSelectedItem(null);
    setBatch(null);
  }

  async function createProposal() {
    if (!session || !selectedItem) return;
    setError(null);
    setBusy(true);
    try {
      const before =
        field === 'title'
          ? selectedItem.title
          : field === 'excerpt'
          ? selectedItem.excerpt
          : String(selectedItem.seoMeta[field] ?? '');
      const res = await api.wpPropose({
        sessionToken: session.sessionToken,
        itemId: selectedItem.id,
        itemType: selectedItem.type,
        targetUrl: selectedItem.link,
        field,
        beforeValue: before,
        afterValue,
        publishMode: 'draft',
        isElementor: selectedItem.isElementor,
      });
      setBatch(res.batch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build proposal.');
    } finally {
      setBusy(false);
    }
  }

  async function generateFromAudit() {
    if (!session || !audit) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.wpGenerateTasks({ sessionToken: session.sessionToken, audit });
      setBatch(res.tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to match audit findings to WordPress pages.');
    } finally {
      setBusy(false);
    }
  }

  async function applyApproved() {
    if (!session || !batch) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.wpApply({
        sessionToken: session.sessionToken,
        batchId: batch.id,
        approved: true,
      });
      setBatch(res.batch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Apply failed.');
    } finally {
      setBusy(false);
    }
  }

  async function rollback(proposalId: string) {
    if (!session || !batch) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.wpRollback({
        sessionToken: session.sessionToken,
        batchId: batch.id,
        proposalId,
      });
      setBatch(res.batch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <Lock className="mr-1.5 inline h-3.5 w-3.5" />
        Use a dedicated WordPress <strong>Application Password</strong> (never your main admin password). Credentials are held strictly in ephemeral server memory, never sent to Gemini, and never saved in localStorage, logs, or reports.
      </div>

      {!session ? (
        <form onSubmit={handleConnect} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Connect WordPress Site</h3>
          <p className="text-xs text-slate-500">
            Tests authentication via <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-slate-800">/wp-json/wp/v2/users/me?context=edit</code> and checks REST API plugin namespaces.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">WordPress Site URL</label>
              <input
                type="text"
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="https://your-wp-site.com"
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="off"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Application Password</label>
              <input
                type="password"
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                required
                autoComplete="new-password"
                placeholder="xxxx xxxx xxxx xxxx"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={connecting}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {connecting && <Loader2 className="h-4 w-4 animate-spin" />}
            Test Connection &amp; Authenticate
          </button>

          <div className="border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800">
            <p className="font-semibold text-slate-700 dark:text-slate-300">How to create an Application Password:</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              <li>Log into WordPress Admin → Users → Profile.</li>
              <li>Scroll to <strong>Application Passwords</strong>, enter &ldquo;SEO Employee&rdquo;, and click Add New.</li>
              <li>Paste the generated password above (requires HTTPS on most hosts).</li>
            </ol>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div className="text-xs">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
                Connected to {session.siteUrl}
              </p>
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                User: {session.displayName} ({session.roles.join(', ')}) · Pages: {session.accessibleCounts.pages} · Posts: {session.accessibleCounts.posts} · Media: {session.accessibleCounts.media}
              </p>
              <p className="mt-1 text-slate-500">
                Yoast: {session.plugins.yoastDetected ? 'Yes' : 'No'} · Rank Math: {session.plugins.rankMathDetected ? 'Yes' : 'No'} · Elementor: {session.plugins.elementorDetected ? 'Yes (layout-protected)' : 'No'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {audit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={generateFromAudit}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  Generate Tasks from Audit
                </button>
              )}
              <a
                href="/api/wp/connector-plugin"
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300"
              >
                <Download className="h-3.5 w-3.5" />
                Connector Plugin (.zip)
              </a>
              <button
                type="button"
                onClick={handleDisconnect}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
              >
                Disconnect &amp; Clear Session
              </button>
            </div>
          </div>

          {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="mb-3 text-sm font-semibold">Accessible Pages &amp; Posts ({items.length})</h4>
              <div className="max-h-72 divide-y divide-slate-200 overflow-auto text-xs dark:divide-slate-800">
                {items.map((item) => (
                  <button
                    key={`${item.type}-${item.id}`}
                    type="button"
                    onClick={() => {
                      setSelectedItem(item);
                      setAfterValue(item.title);
                    }}
                    className={`flex w-full items-center justify-between gap-2 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                      selectedItem?.id === item.id && selectedItem?.type === item.type
                        ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                        : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.title || '(no title)'}</p>
                      <p className="truncate font-mono text-[10px] text-slate-500">
                        {item.type} #{item.id} · {item.status} {item.isElementor ? '· Elementor' : ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="mb-3 text-sm font-semibold">Prepare Safe Change Proposal</h4>
              {selectedItem ? (
                <div className="space-y-3 text-xs">
                  <p className="font-mono text-[11px] text-indigo-600">{selectedItem.link}</p>
                  <select
                    value={field}
                    onChange={(e) => setField(e.target.value as WordPressChangeProposal['field'])}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="title">Title (REST writable)</option>
                    <option value="excerpt">Excerpt (REST writable)</option>
                    <option value="content">Content (REST writable, caution on Elementor)</option>
                    <option value="seo_title">SEO Title (requires plugin meta registration)</option>
                    <option value="meta_description">Meta Description (requires plugin meta registration)</option>
                  </select>
                  <textarea
                    rows={3}
                    value={afterValue}
                    onChange={(e) => setAfterValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={createProposal}
                    className="rounded-lg bg-indigo-600 px-3.5 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    Prepare Before / After Diff
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Select a page or post on the left to prepare a safe proposal.</p>
              )}
            </div>
          </div>

          {batch && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h4 className="mb-3 text-sm font-semibold">Proposal Batch &amp; Verification</h4>
              {batch.proposals.map((p) => (
                <div key={p.id} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{p.label}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] dark:bg-slate-800">{p.status}</span>
                  </div>
                  <p className="text-slate-500">Before: {p.beforeValue || '(empty)'}</p>
                  <p className="text-emerald-700 dark:text-emerald-400">After: {p.afterValue}</p>
                  {p.unsupportedReason && <p className="text-amber-600">{p.unsupportedReason}</p>}
                  {p.error && <p className="text-rose-600">{p.error}</p>}
                  {p.verificationEvidence && <p className="text-emerald-600">{p.verificationEvidence}</p>}
                  <div className="flex gap-2 pt-1">
                    {p.supported && p.status === 'Requires Approval' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={applyApproved}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
                      >
                        Approve &amp; Apply (with Backup)
                      </button>
                    )}
                    {p.backupId && (p.status === 'Applied' || p.status === 'Verified') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => rollback(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-1.5 font-medium text-amber-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Rollback
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// 25. HTML Website Editor (completely separate ZIP-based safe source editor)
export function HtmlWebsiteEditorModule({ audit }: { audit: AuditResult | null }) {
  const [domain, setDomain] = useState(audit?.domain ?? 'example.com');
  const [session, setSession] = useState<HtmlZipSessionSummary | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [changeType, setChangeType] = useState<HtmlChangeProposal['changeType']>('title');
  const [newValue, setNewValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleZipUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
      const zipBase64 = btoa(binary);
      const res = await api.htmlZipUpload({ filename: file.name, domain: domain.trim() || 'site.local', zipBase64 });
      setSession(res.session);
      const firstHtml = res.session.files.find((f) => f.isHtml);
      if (firstHtml) {
        setSelectedFile(firstHtml.path);
        setNewValue(firstHtml.title ?? '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZIP upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePropose(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !selectedFile) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.htmlZipPropose({
        sessionId: session.sessionId,
        filePath: selectedFile,
        changeType,
        newValue,
      });
      setSession(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to propose edit.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApply(proposalId: string) {
    if (!session) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.htmlZipApply({ sessionId: session.sessionId, proposalId, approved: true });
      setSession(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply edit.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <FileArchive className="h-5 w-5 text-indigo-600" />
              HTML Website Source ZIP Editor
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Completely separate from WordPress Access. Safely inspects archives with path-traversal and ZIP-bomb protection. No uploaded code is ever executed.
            </p>
          </div>
          {session && (
            <a
              href={`/api/html-zip/${encodeURIComponent(session.sessionId)}/download`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download Updated ZIP ({session.appliedCount} applied)
            </a>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="Domain name"
            className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700">
            <Upload className="h-3.5 w-3.5" />
            {busy ? 'Processing…' : 'Upload Website ZIP'}
            <input
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => handleZipUpload(e.target.files?.[0])}
            />
          </label>
        </div>

        {error && <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      </div>

      {session && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="mb-3 text-sm font-semibold">
              Archive Files ({session.htmlFileCount} HTML / {session.fileCount} total)
            </h4>
            <div className="max-h-80 divide-y divide-slate-200 overflow-auto text-xs dark:divide-slate-800">
              {session.files.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  disabled={!f.isHtml}
                  onClick={() => {
                    setSelectedFile(f.path);
                    setNewValue(f.title ?? '');
                  }}
                  className={`flex w-full items-center justify-between gap-2 py-2 text-left disabled:opacity-40 ${
                    selectedFile === f.path ? 'bg-indigo-50/70 dark:bg-indigo-950/30' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px]">{f.path}</p>
                    {f.isHtml && (
                      <p className="truncate text-[10px] text-slate-500">
                        Title: {f.title || 'missing'} · H1: {f.h1Count} · Alt miss: {f.imagesMissingAlt}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <form onSubmit={handlePropose} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-sm font-semibold">Propose Safe HTML Change</h4>
              <p className="font-mono text-indigo-600">{selectedFile || 'Select an HTML file'}</p>
              <select
                value={changeType}
                onChange={(e) => setChangeType(e.target.value as HtmlChangeProposal['changeType'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="title">Title Tag</option>
                <option value="meta_description">Meta Description</option>
                <option value="canonical">Canonical URL</option>
                <option value="h1">Primary H1 Heading</option>
              </select>
              <textarea
                rows={2}
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder="Enter exact proposed replacement value…"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={busy || !selectedFile}
                className="rounded-lg bg-indigo-600 px-3.5 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Add Before / After Proposal
              </button>
            </form>

            {session.proposals.length > 0 && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
                <h4 className="text-sm font-semibold">Proposed Changes ({session.proposals.length})</h4>
                {session.proposals.map((p) => (
                  <div key={p.id} className="space-y-1.5 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold">{p.filePath} ({p.changeType})</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-slate-800">{p.status}</span>
                    </div>
                    <p className="font-mono text-[11px] text-rose-600">- {p.beforeSnippet}</p>
                    <p className="font-mono text-[11px] text-emerald-600">+ {p.afterSnippet}</p>
                    {p.status === 'Requires Approval' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleApply(p.id)}
                        className="rounded bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-700"
                      >
                        Approve &amp; Apply to Working ZIP
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
