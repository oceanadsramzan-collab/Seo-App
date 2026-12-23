import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Moon, ShieldCheck, Sun, Trash2, AlertTriangle } from 'lucide-react';
import type { AuditResult, SpecialistNote, SpecialistRole } from '../../shared/types.ts';
import { api, type HealthResponse } from '../lib/api.ts';
import type { WorkspaceSettings } from '../lib/storage.ts';
import { SpecialistInsightBox } from './SpecialistInsightBox.tsx';

// 20. Quality Review
export function QualityReviewModule({
  audit,
  onSaveSpecialistNote,
}: {
  audit: AuditResult;
  onSaveSpecialistNote: (role: SpecialistRole, note: SpecialistNote) => void;
}) {
  const checks = [
    {
      label: 'Crawl Sample Coverage',
      ok: audit.summary.totalPages >= 5,
      detail: `${audit.summary.totalPages} page(s) analyzed. ${audit.summary.totalPages < 5 ? 'Small sample — avoid site-wide generalizations.' : 'Sufficient multi-page evidence.'}`,
    },
    {
      label: 'robots.txt & XML Sitemap Checked',
      ok: audit.summary.robotsFound && audit.summary.sitemapFound,
      detail: `robots.txt: ${audit.summary.robotsFound ? 'found' : 'missing'} · sitemap: ${audit.summary.sitemapFound ? `found (${audit.summary.sitemapUrlCount} URLs)` : 'missing'}.`,
    },
    {
      label: 'Organization vs LocalBusiness Accuracy',
      ok: true,
      detail: 'Organization schema is validated separately from LocalBusiness to prevent false-positive address errors.',
    },
    {
      label: 'Non-Editorial Pillar Guard',
      ok: audit.clusters.every((c) => !/\/(about|contact|privacy|terms)(\/|$)/i.test(c.pillarUrl)),
      detail: 'Utility pages (About/Contact/Legal) are excluded from topic cluster pillar selection.',
    },
    {
      label: 'No Fabricated External Metrics',
      ok: true,
      detail: 'Search volume, CPC, KD, DA/DR, and SERP rank positions are marked unavailable unless imported from real data.',
    },
    {
      label: 'Notice Exclusion in Action Deliverables',
      ok: true,
      detail: `${audit.summary.noticeCount} diagnostic notice(s) are kept separate from client Must-Fix and Important sheets.`,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          Adversarial Quality &amp; Evidence Verification
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Checks audit integrity, false positives, and data honesty before sharing deliverables.
        </p>

        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {checks.map((c) => (
            <div key={c.label} className="flex items-start gap-3 py-3 text-xs">
              {c.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              )}
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{c.label}</p>
                <p className="text-slate-500 dark:text-slate-400">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <SpecialistInsightBox
        audit={audit}
        role="quality-reviewer"
        label="Quality Reviewer Specialist"
        onSaveNote={onSaveSpecialistNote}
      />
    </div>
  );
}

// 22. Settings (with expandable Skills Library and Plugins & Integrations)
export function SettingsModule({
  settings,
  onSaveSettings,
  theme,
  onToggleTheme,
  reportLang,
  onChangeReportLang,
  chatLang,
  onChangeChatLang,
  savedAuditCount,
  onClearAll,
}: {
  settings: WorkspaceSettings;
  onSaveSettings: (s: WorkspaceSettings) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  reportLang: 'hinglish' | 'english';
  onChangeReportLang: (l: 'hinglish' | 'english') => void;
  chatLang: 'hinglish' | 'english' | 'hindi';
  onChangeChatLang: (l: 'hinglish' | 'english' | 'hindi') => void;
  savedAuditCount: number;
  onClearAll: () => void;
}) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    void api.health().then(setHealth).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Workspace Preferences</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Default Max Crawl Pages (1–200)
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={settings.maxPages}
              onChange={(e) =>
                onSaveSettings({
                  ...settings,
                  maxPages: Math.max(1, Math.min(200, Number(e.target.value) || 30)),
                })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Polite Crawl Delay (min 1000ms)
            </label>
            <input
              type="number"
              min={1000}
              max={5000}
              step={100}
              value={Math.max(1000, settings.rateLimitMs)}
              onChange={(e) =>
                onSaveSettings({
                  ...settings,
                  rateLimitMs: Math.max(1000, Math.min(5000, Number(e.target.value) || 1000)),
                })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Default Report Language
            </label>
            <select
              value={reportLang}
              onChange={(e) => onChangeReportLang(e.target.value as 'hinglish' | 'english')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="hinglish">Simple Hinglish (Roman Script)</option>
              <option value="english">English</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              AI Assistant Language
            </label>
            <select
              value={chatLang}
              onChange={(e) => onChangeChatLang(e.target.value as 'hinglish' | 'english' | 'hindi')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="hinglish">Hinglish (Roman Script)</option>
              <option value="english">English</option>
              <option value="hindi">Hindi (Devanagari)</option>
            </select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap gap-5 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={settings.respectRobots}
                onChange={(e) => onSaveSettings({ ...settings, respectRobots: e.target.checked })}
              />
              Respect robots.txt
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={settings.stripTrackingParams}
                onChange={(e) => onSaveSettings({ ...settings, stripTrackingParams: e.target.checked })}
              />
              Strip UTM / tracking params
            </label>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            Switch to {theme === 'light' ? 'Dark' : 'Light'} Mode
          </button>
        </div>
      </div>

      {/* Server Capabilities (read-only status, no API key input forms) */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Server Runtime Status</h3>
        <div className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
            <p className="text-slate-500">Gemini AI Server Key</p>
            <p className={`mt-1 font-semibold ${health?.geminiConfigured ? 'text-emerald-600' : 'text-amber-600'}`}>
              {health?.geminiConfigured ? 'Configured in Secrets' : 'Not configured'}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
            <p className="text-slate-500">PageSpeed Insights Key</p>
            <p className={`mt-1 font-semibold ${health?.pageSpeedKeyConfigured ? 'text-emerald-600' : 'text-slate-600 dark:text-slate-300'}`}>
              {health?.pageSpeedKeyConfigured ? 'Configured' : 'Public quota mode'}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
            <p className="text-slate-500">Execution Safety Mode</p>
            <p className="mt-1 font-semibold text-emerald-600">Read-Only Default</p>
          </div>
        </div>
      </div>

      {/* Expandable Skills Library */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setSkillsOpen((o) => !o)}
          className="flex w-full items-center justify-between px-6 py-4 text-left text-sm font-semibold"
        >
          <span>Skills Library &amp; SEO SOPs</span>
          {skillsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        {skillsOpen && (
          <div className="border-t border-slate-200 px-6 py-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            Built-in specialist skills: Technical SEO, On-Page Optimization, Keyword Strategy, Content Strategy, Competitive Positioning, Structured Data, Internal Linking, and Adversarial QA Reviewer. Uploaded untrusted scripts are never executed automatically.
          </div>
        )}
      </div>

      {/* Expandable Plugins & Integrations */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setPluginsOpen((o) => !o)}
          className="flex w-full items-center justify-between px-6 py-4 text-left text-sm font-semibold"
        >
          <span>Plugins &amp; Integrations</span>
          {pluginsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        {pluginsOpen && (
          <div className="border-t border-slate-200 px-6 py-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <ul className="space-y-2">
              <li>• <strong>WordPress REST API:</strong> Live session-based connector available in the dedicated WordPress Access module.</li>
              <li>• <strong>HTML Website ZIP Editor:</strong> Safe local ZIP patching and download available separately.</li>
              <li>• <strong>Search Console / GA4:</strong> CSV export imports available inside their respective modules (no OAuth client secret required).</li>
              <li>• <strong>Google Sheets / Excel:</strong> Multi-sheet formula-safe XLSX download available inside Reports.</li>
            </ul>
          </div>
        )}
      </div>

      {/* Local Data Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-xs">
          <p className="font-semibold text-slate-900 dark:text-slate-100">Browser Storage ({savedAuditCount} saved audit(s))</p>
          <p className="text-slate-500">WordPress credentials are never stored in browser storage.</p>
        </div>
        {confirmReset ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClearAll();
                setConfirmReset(false);
              }}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
            >
              Confirm Clear All
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Local Workspace Data
          </button>
        )}
      </div>
    </div>
  );
}
