import { useState } from 'react';
import { Check, Copy, Loader2, X } from 'lucide-react';
import type { AuditResult, PatchProposal, SeoIssue } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface PatchModalProps {
  audit: AuditResult;
  issue: SeoIssue;
  defaultPlatform?: 'html' | 'wordpress';
  onClose: () => void;
}

export function PatchModal({
  audit,
  issue,
  defaultPlatform = 'html',
  onClose,
}: PatchModalProps) {
  const [platform, setPlatform] = useState<'html' | 'wordpress'>(defaultPlatform);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<PatchProposal | null>(null);
  const [copied, setCopied] = useState(false);

  async function generate(plat: 'html' | 'wordpress') {
    setPlatform(plat);
    setError(null);
    setProposal(null);
    setLoading(true);
    try {
      const res = await api.patchProposal({
        audit,
        affectedUrl: issue.affectedUrl,
        issue: `${issue.title} (${issue.evidence})`,
        recommendedFix: issue.recommendation,
        platform: plat,
      });
      setProposal(res.proposal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate patch proposal.');
    } finally {
      setLoading(false);
    }
  }

  async function copyAfter() {
    if (!proposal) return;
    await navigator.clipboard.writeText(proposal.afterSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Safe Patch Proposal (Read-Only)
            </h3>
            <p className="text-xs text-slate-500">{issue.title}</p>
            <p className="mt-0.5 break-all font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
              {issue.affectedUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(['html', 'wordpress'] as const).map((plat) => (
            <button
              key={plat}
              type="button"
              onClick={() => generate(plat)}
              disabled={loading}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                platform === plat
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Generate {plat} Proposal
            </button>
          ))}
        </div>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            Drafting {platform.toUpperCase()} patch proposal…
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}

        {!proposal && !loading && !error && (
          <p className="py-8 text-center text-xs text-slate-500">
            Click <strong>Generate HTML Proposal</strong> or <strong>Generate WordPress Proposal</strong> above.
          </p>
        )}

        {proposal && !loading && (
          <div className="mt-4 space-y-4 text-xs">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              {proposal.readOnlyNotice} (Risk: {proposal.riskLevel.toUpperCase()})
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300">{proposal.summary}</p>
            <div>
              <p className="mb-1 font-semibold uppercase text-slate-500">Before</p>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-slate-200">
                <code>{proposal.beforeSnippet}</code>
              </pre>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                  After (Proposed)
                </p>
                <button
                  type="button"
                  onClick={copyAfter}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] hover:bg-slate-50 dark:border-slate-700"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy snippet'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-emerald-300">
                <code>{proposal.afterSnippet}</code>
              </pre>
            </div>
            <div>
              <p className="mb-1 font-semibold uppercase text-slate-500">Manual Steps</p>
              <ol className="list-decimal space-y-1 pl-5 text-slate-700 dark:text-slate-300">
                {proposal.instructions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
