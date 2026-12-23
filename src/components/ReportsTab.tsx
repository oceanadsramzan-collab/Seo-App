import { useState } from 'react';
import { strToU8, zipSync } from 'fflate';
import { Check, Copy, Download, FileSpreadsheet, FileText, Loader2, Package } from 'lucide-react';
import type { AuditResult, GeneratedReport, ImplementationTask, ReportType } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { downloadFile } from '../lib/csv.ts';
import { MarkdownView } from './MarkdownView.tsx';

const REPORTS: Array<{ type: ReportType; title: string; desc: string }> = [
  { type: 'complete-audit', title: 'Complete SEO Audit', desc: 'Executive overview & actionable issues (no notices)' },
  { type: 'technical-seo', title: 'Technical SEO Report', desc: 'Status codes, redirects, canonicals & indexability' },
  { type: 'keyword-research', title: 'Keyword Research', desc: 'Extracted phrases, density & search intent' },
  { type: 'on-page-seo', title: 'On-Page SEO Report', desc: 'Titles, metas, H1 hierarchy & alt text' },
  { type: 'content-strategy', title: 'Content Strategy', desc: 'Topic clusters, pillars & word counts' },
  { type: 'competitor-analysis', title: 'Competitor Analysis', desc: 'Competitive landscape & specialist notes' },
  { type: 'schema-report', title: 'Schema Report', desc: 'JSON-LD coverage & validation findings' },
  { type: 'internal-linking', title: 'Internal Linking', desc: 'Orphan pages & cluster link suggestions' },
  { type: 'implementation-tracker', title: 'Implementation Tracker', desc: 'Status of tracked tasks for this site' },
  { type: 'final-client', title: 'Final Client Deliverable', desc: 'Complete report with specialist reviews' },
];

export function ReportsTab({
  audit,
  tasks,
  defaultLanguage = 'hinglish',
}: {
  audit: AuditResult;
  tasks: ImplementationTask[];
  defaultLanguage?: 'hinglish' | 'english';
}) {
  const [selectedType, setSelectedType] = useState<ReportType>('complete-audit');
  const [xlsxLang, setXlsxLang] = useState<'hinglish' | 'english'>(defaultLanguage);
  const [report, setReport] = useState<GeneratedReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const siteTasks = tasks.filter((t) => t.auditId === audit.id);

  async function generate(type: ReportType) {
    setSelectedType(type);
    setError(null);
    setLoading(true);
    try {
      const res = await api.generateReport({ auditId: audit.id, audit, type, tasks: siteTasks });
      setReport(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setLoading(false);
    }
  }

  async function exportXlsx() {
    setError(null);
    setExportingXlsx(true);
    try {
      const { blob, filename } = await api.downloadXlsx({ audit, tasks: siteTasks, language: xlsxLang });
      downloadFile(filename, blob, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate XLSX workbook.');
    } finally {
      setExportingXlsx(false);
    }
  }

  async function exportZipBundle() {
    setError(null);
    setExportingZip(true);
    try {
      const files: Record<string, Uint8Array> = {};
      for (const item of REPORTS) {
        const res = await api.generateReport({ auditId: audit.id, audit, type: item.type, tasks: siteTasks });
        files[`${item.type}.md`] = strToU8(res.report.markdown);
        files[`${item.type}.csv`] = strToU8(res.report.csv);
      }
      files['raw-audit.json'] = strToU8(JSON.stringify(audit, null, 2));
      const zipped = zipSync(files);
      downloadFile(`${audit.domain.replace(/[^a-z0-9.-]/gi, '_')}-seo-reports.zip`, new Uint8Array(zipped), 'application/zip');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to bundle ZIP archive.');
    } finally {
      setExportingZip(false);
    }
  }

  async function copyMarkdown() {
    if (!report) return;
    await navigator.clipboard.writeText(report.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      {/* XLSX Workbook Export (Google Sheets compatible, Roman Hinglish default, formula-safe) */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/20">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            Google Sheets-Compatible XLSX Workbook (21 Sheets)
          </h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Frozen headers, auto-filters, formula-injection protection, notices excluded from action sheets (Raw Notices kept separate).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={xlsxLang}
            onChange={(e) => setXlsxLang(e.target.value as 'hinglish' | 'english')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="hinglish">Simple Hinglish (Roman)</option>
            <option value="english">English</option>
          </select>
          <button
            type="button"
            onClick={exportXlsx}
            disabled={exportingXlsx}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {exportingXlsx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Download XLSX
          </button>
          <button
            type="button"
            onClick={exportZipBundle}
            disabled={exportingZip}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-indigo-600"
          >
            {exportingZip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Package className="h-3.5 w-3.5" />}
            ZIP Bundle
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {REPORTS.map((r) => {
          const active = selectedType === r.type && report?.type === r.type;
          return (
            <button
              key={r.type}
              type="button"
              onClick={() => generate(r.type)}
              className={`rounded-xl border p-4 text-left transition ${
                active
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <p className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">{r.title}</p>
              <p className="mt-1 text-[11px] text-slate-500">{r.desc}</p>
            </button>
          );
        })}
      </div>

      {loading && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-14 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          Building report…
        </div>
      )}

      {report && !loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h4 className="text-base font-semibold">{report.title}</h4>
              <p className="text-xs text-slate-500">
                {report.domain} · {new Date(report.generatedAt).toLocaleString()}
                {report.noticesExcluded ? ' · Notices excluded' : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copyMarkdown} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700">
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy MD'}
              </button>
              <button
                type="button"
                onClick={() => downloadFile(report.csvFilename, report.csv, 'text/csv;charset=utf-8')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => downloadFile(`${audit.domain}-${report.type}.md`, report.markdown, 'text/markdown;charset=utf-8')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                Markdown
              </button>
            </div>
          </div>
          <div className="mt-5">
            <MarkdownView content={report.markdown} />
          </div>
        </div>
      )}
    </div>
  );
}
