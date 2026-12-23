import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import type { AuditResult, SpecialistNote, SpecialistRole } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { MarkdownView } from './MarkdownView.tsx';

interface SpecialistInsightBoxProps {
  audit: AuditResult;
  role: SpecialistRole;
  label: string;
  onSaveNote: (role: SpecialistRole, note: SpecialistNote) => void;
}

export function SpecialistInsightBox({
  audit,
  role,
  label,
  onSaveNote,
}: SpecialistInsightBoxProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const existing = audit.specialistNotes?.[role];

  async function run() {
    setError(null);
    setLoading(true);
    try {
      const res = await api.runSpecialist({ role, audit });
      onSaveNote(role, {
        role: res.role,
        title: res.title,
        status: 'completed',
        content: res.content,
        evidenceUsedCount: res.evidenceUsedCount,
        model: res.model,
        generatedAt: res.generatedAt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run specialist.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            AI {label}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Grounded strictly in crawled evidence for {audit.domain}.
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {existing ? 'Re-run Specialist' : `Run ${label}`}
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {existing && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
          <p className="mb-2 text-[11px] text-slate-500">
            Evidence items: {existing.evidenceUsedCount} · Generated{' '}
            {new Date(existing.generatedAt).toLocaleString()}
          </p>
          <MarkdownView content={existing.content} />
        </div>
      )}
    </div>
  );
}
