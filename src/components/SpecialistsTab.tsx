import { useState } from 'react';
import { Bot, Loader2, Send, Sparkles } from 'lucide-react';
import type { AuditResult, ChatMessage, SpecialistNote, SpecialistRole } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { MarkdownView } from './MarkdownView.tsx';

const ROLES: Array<{ role: SpecialistRole; label: string; desc: string }> = [
  { role: 'technical', label: 'Technical SEO', desc: 'Crawlability, status, canonicals & speed' },
  { role: 'keywords', label: 'Keywords', desc: 'Search intent & topic opportunities' },
  { role: 'onpage', label: 'On-Page SEO', desc: 'Titles, metas, H1s & image alt text' },
  { role: 'content', label: 'Content Strategy', desc: 'Clusters, depth & duplicate cleanup' },
  { role: 'competitors', label: 'Competitors', desc: 'Positioning & content gaps' },
  { role: 'schema', label: 'Structured Data', desc: 'JSON-LD validation & rich results' },
  { role: 'internal-links', label: 'Internal Links', desc: 'Orphans, hubs & anchor text' },
  { role: 'quality-reviewer', label: 'QA Reviewer', desc: 'Cross-team executive prioritization' },
];

interface SpecialistsTabProps {
  audit: AuditResult;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}

export function SpecialistsTab({ audit, onSaveSpecialistNote }: SpecialistsTabProps) {
  const [selectedRole, setSelectedRole] = useState<SpecialistRole>('technical');
  const [extraContext, setExtraContext] = useState('');
  const [loadingRole, setLoadingRole] = useState<SpecialistRole | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const activeNote = audit.specialistNotes?.[selectedRole];

  async function runRole(role: SpecialistRole) {
    setRoleError(null);
    setLoadingRole(role);
    try {
      const res = await api.runSpecialist({
        role,
        audit,
        externalContextSummary: extraContext.trim() || undefined,
      });
      onSaveSpecialistNote(role, {
        role: res.role,
        title: res.title,
        status: 'completed',
        content: res.content,
        evidenceUsedCount: res.evidenceUsedCount,
        model: res.model,
        generatedAt: res.generatedAt,
      });
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Specialist analysis failed.');
    } finally {
      setLoadingRole(null);
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || chatLoading) return;
    setChatError(null);
    const nextHistory: ChatMessage[] = [...messages, { role: 'user', content: q, timestamp: new Date().toISOString() }];
    setMessages(nextHistory);
    setQuestion('');
    setChatLoading(true);
    try {
      const res = await api.chat({
        question: q,
        audit,
        history: messages,
      });
      setMessages([
        ...nextHistory,
        { role: 'assistant', content: res.answer, model: res.model, timestamp: new Date().toISOString() },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Chat request failed.');
    } finally {
      setChatLoading(false);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Multi-Specialist Workspace */}
      <div className="space-y-4 xl:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            AI Specialist Team (8 Roles)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Each specialist analyzes strictly grounded evidence from {audit.domain}.
          </p>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {ROLES.map((r) => {
              const completed = Boolean(audit.specialistNotes?.[r.role]?.content);
              const active = selectedRole === r.role;
              return (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => setSelectedRole(r.role)}
                  className={`rounded-lg border p-3 text-left transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/30'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{r.label}</span>
                    {completed && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        Done
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{r.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-3">
            <input
              type="text"
              value={extraContext}
              onChange={(e) => setExtraContext(e.target.value)}
              placeholder="Optional business goals, target country, or GSC context…"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => runRole(selectedRole)}
              disabled={loadingRole !== null}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {loadingRole === selectedRole && <Loader2 className="h-4 w-4 animate-spin" />}
              Run {ROLES.find((r) => r.role === selectedRole)?.label} Specialist
            </button>
          </div>

          {roleError && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {roleError}
            </div>
          )}

          {activeNote && (
            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-[11px] text-slate-500 dark:border-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-200">{activeNote.title}</span>
                <span>
                  Evidence records: {activeNote.evidenceUsedCount} · {new Date(activeNote.generatedAt).toLocaleTimeString()}
                </span>
              </div>
              <MarkdownView content={activeNote.content} />
            </div>
          )}
        </div>
      </div>

      {/* SEO Assistant Chat */}
      <div className="flex h-[680px] flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:col-span-5">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <Bot className="h-4 w-4 text-indigo-600" />
            Audit Q&amp;A Assistant
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ask specific questions about pages, issues, or next steps for {audit.domain}.
          </p>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 && (
            <div className="space-y-2 rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800">
              <p className="font-medium text-slate-700 dark:text-slate-300">Try asking:</p>
              <button
                type="button"
                onClick={() => setQuestion('What are the top 3 highest-impact fixes we should ship this week?')}
                className="block text-left text-indigo-600 hover:underline dark:text-indigo-400"
              >
                • What are the top 3 highest-impact fixes we should ship this week?
              </button>
              <button
                type="button"
                onClick={() => setQuestion('Which pages are thin or missing internal links?')}
                className="block text-left text-indigo-600 hover:underline dark:text-indigo-400"
              >
                • Which pages are thin or missing internal links?
              </button>
            </div>
          )}

          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-lg p-3 text-xs ${
                m.role === 'user'
                  ? 'ml-8 bg-indigo-600 text-white'
                  : 'mr-4 border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
              }`}
            >
              {m.role === 'assistant' ? (
                <MarkdownView content={m.content} />
              ) : (
                <p className="whitespace-pre-wrap">{m.content}</p>
              )}
            </div>
          ))}

          {chatLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
              Analyzing audit evidence…
            </div>
          )}

          {chatError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {chatError}
            </div>
          )}
        </div>

        <form onSubmit={sendChat} className="flex gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about this audit…"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={chatLoading || !question.trim()}
            className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-3.5 py-2 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
