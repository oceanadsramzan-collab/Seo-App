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
import { Trash2, Upload } from 'lucide-react';
import type { ExternalAnalyticsSnapshot } from '../../shared/types.ts';
import { findColumn, parseCsvText, parseNumeric } from '../lib/csv.ts';

// 17. Search Console Analysis
export function SearchConsoleModule({
  analytics,
  onSaveAnalytics,
}: {
  analytics: ExternalAnalyticsSnapshot;
  onSaveAnalytics: (next: ExternalAnalyticsSnapshot) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const queries = analytics.gscQueries ?? [];

  async function handleUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const parsed = parseCsvText(await file.text());
      const qCol = findColumn(parsed.headers, [/top queries/, /^query$/, /keyword/, /page/]);
      const pCol = findColumn(parsed.headers, [/top pages/, /^page$/, /url/]);
      const clickCol = findColumn(parsed.headers, [/clicks/]);
      const impCol = findColumn(parsed.headers, [/impressions/]);
      const ctrCol = findColumn(parsed.headers, [/ctr/]);
      const posCol = findColumn(parsed.headers, [/position/]);

      if (!qCol || !clickCol) {
        setError('Could not detect Query/Page and Clicks columns. Export Queries.csv or Pages.csv from Google Search Console.');
        return;
      }
      const rows = parsed.rows.slice(0, 500).map((r) => ({
        query: r[qCol] ?? '',
        page: pCol ? r[pCol] : undefined,
        clicks: parseNumeric(r[clickCol]),
        impressions: impCol ? parseNumeric(r[impCol]) : 0,
        ctr: ctrCol ? parseNumeric(r[ctrCol]) : 0,
        position: posCol ? parseNumeric(r[posCol]) : 0,
      }));
      onSaveAnalytics({
        ...analytics,
        gscQueries: rows,
        importedAt: new Date().toISOString(),
        sourceLabel: file.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse GSC CSV.');
    }
  }

  const totalClicks = queries.reduce((a, q) => a + q.clicks, 0);
  const totalImps = queries.reduce((a, q) => a + q.impressions, 0);
  const avgCtr = totalImps > 0 ? ((totalClicks / totalImps) * 100).toFixed(2) : '0.00';
  const striking = queries.filter((q) => q.position >= 4 && q.position <= 15 && q.impressions >= 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Google Search Console CSV Import
          </h3>
          <p className="text-xs text-slate-500">
            Upload Queries.csv or Pages.csv exported from GSC. No metrics are fabricated; missing OAuth does not block public audits.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700">
            <Upload className="h-3.5 w-3.5" />
            Import GSC CSV
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleUpload(e.target.files?.[0])} />
          </label>
          {queries.length > 0 && (
            <button
              type="button"
              onClick={() => onSaveAnalytics({ ...analytics, gscQueries: [] })}
              className="rounded-lg border border-slate-300 p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
              title="Clear GSC data"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

      {queries.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Total Clicks</p>
              <p className="mt-1 font-mono text-2xl font-bold">{totalClicks.toLocaleString()}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Impressions</p>
              <p className="mt-1 font-mono text-2xl font-bold">{totalImps.toLocaleString()}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Avg CTR</p>
              <p className="mt-1 font-mono text-2xl font-bold">{avgCtr}%</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Striking Distance (Pos 4–15)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-indigo-600">{striking.length}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-xs font-semibold uppercase text-slate-500">Top Queries by Clicks</h4>
            <div className="mt-3 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={queries.slice(0, 10)} margin={{ top: 4, right: 12, left: -12, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="query" tick={{ fontSize: 10, fill: '#64748b' }} interval={0} angle={-15} textAnchor="end" />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Bar dataKey="clicks" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Query / Page</th>
                    <th className="px-3 py-2 font-semibold">Clicks</th>
                    <th className="px-3 py-2 font-semibold">Impressions</th>
                    <th className="px-3 py-2 font-semibold">CTR</th>
                    <th className="px-3 py-2 font-semibold">Position</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {queries.slice(0, 80).map((q, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-2 font-medium">{q.query}</td>
                      <td className="px-3 py-2 font-mono">{q.clicks}</td>
                      <td className="px-3 py-2 font-mono">{q.impressions}</td>
                      <td className="px-3 py-2 font-mono">{q.ctr}%</td>
                      <td className="px-3 py-2 font-mono">{q.position.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// 18. GA4 Analysis
export function Ga4AnalysisModule({
  analytics,
  onSaveAnalytics,
}: {
  analytics: ExternalAnalyticsSnapshot;
  onSaveAnalytics: (next: ExternalAnalyticsSnapshot) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const pages = analytics.ga4Pages ?? [];

  async function handleUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const parsed = parseCsvText(await file.text());
      const pCol = findColumn(parsed.headers, [/landing page/, /page path/, /^page$/]);
      const sessCol = findColumn(parsed.headers, [/sessions/]);
      const userCol = findColumn(parsed.headers, [/total users/, /active users/, /users/]);
      const engCol = findColumn(parsed.headers, [/engagement rate/]);
      const convCol = findColumn(parsed.headers, [/conversions/, /key events/]);

      if (!pCol || !sessCol) {
        setError('Could not detect Page and Sessions columns. Export a GA4 Landing Page CSV.');
        return;
      }
      const rows = parsed.rows.slice(0, 500).map((r) => ({
        page: r[pCol] ?? '',
        sessions: parseNumeric(r[sessCol]),
        users: userCol ? parseNumeric(r[userCol]) : 0,
        engagementRate: engCol ? parseNumeric(r[engCol]) : 0,
        conversions: convCol ? parseNumeric(r[convCol]) : 0,
      }));
      onSaveAnalytics({
        ...analytics,
        ga4Pages: rows,
        importedAt: new Date().toISOString(),
        sourceLabel: file.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse GA4 CSV.');
    }
  }

  const totalSessions = pages.reduce((a, p) => a + p.sessions, 0);
  const totalUsers = pages.reduce((a, p) => a + p.users, 0);
  const totalConv = pages.reduce((a, p) => a + p.conversions, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            GA4 Landing Page CSV Import
          </h3>
          <p className="text-xs text-slate-500">
            Upload Landing Page or Pages &amp; Screens CSV exports from Google Analytics 4.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700">
            <Upload className="h-3.5 w-3.5" />
            Import GA4 CSV
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleUpload(e.target.files?.[0])} />
          </label>
          {pages.length > 0 && (
            <button
              type="button"
              onClick={() => onSaveAnalytics({ ...analytics, ga4Pages: [] })}
              className="rounded-lg border border-slate-300 p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
              title="Clear GA4 data"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

      {pages.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Sessions</p>
              <p className="mt-1 font-mono text-2xl font-bold">{totalSessions.toLocaleString()}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Users</p>
              <p className="mt-1 font-mono text-2xl font-bold">{totalUsers.toLocaleString()}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Conversions / Key Events</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-600">{totalConv.toLocaleString()}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-xs font-semibold uppercase text-slate-500">Top Landing Pages by Sessions</h4>
            <div className="mt-3 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pages.slice(0, 10)} margin={{ top: 4, right: 12, left: -12, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="page" tick={{ fontSize: 10, fill: '#64748b' }} interval={0} angle={-15} textAnchor="end" />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Bar dataKey="sessions" fill="#0d9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Page</th>
                    <th className="px-3 py-2 font-semibold">Sessions</th>
                    <th className="px-3 py-2 font-semibold">Users</th>
                    <th className="px-3 py-2 font-semibold">Engagement</th>
                    <th className="px-3 py-2 font-semibold">Conversions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pages.slice(0, 80).map((p, idx) => (
                    <tr key={idx}>
                      <td className="max-w-xs truncate px-4 py-2 font-mono">{p.page}</td>
                      <td className="px-3 py-2 font-mono">{p.sessions}</td>
                      <td className="px-3 py-2 font-mono">{p.users}</td>
                      <td className="px-3 py-2 font-mono">{p.engagementRate}%</td>
                      <td className="px-3 py-2 font-mono">{p.conversions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
