import { useState } from 'react';
import { Download, FileCode2, Lock, Upload } from 'lucide-react';
import type { AuditResult } from '../../shared/types.ts';

function updateTitleAndMeta(html: string, title: string, description: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  let titleEl = doc.querySelector('head title');
  if (!titleEl) {
    titleEl = doc.createElement('title');
    doc.head.appendChild(titleEl);
  }
  titleEl.textContent = title;

  let metaEl = doc.querySelector('meta[name="description"]');
  if (!metaEl) {
    metaEl = doc.createElement('meta');
    metaEl.setAttribute('name', 'description');
    doc.head.appendChild(metaEl);
  }
  metaEl.setAttribute('content', description);

  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function HtmlEditorTab({ audit }: { audit: AuditResult | null }) {
  const editablePages = (audit?.pages ?? []).filter((p) => Boolean(p.rawHtml));
  const [filename, setFilename] = useState(editablePages[0]?.path?.replace(/^\//, '') || 'index.html');
  const [sourceHtml, setSourceHtml] = useState(
    editablePages[0]?.rawHtml ||
      '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>Example Page</title>\n  <meta name="description" content="Sample description" />\n</head>\n<body>\n  <h1>Hello</h1>\n</body>\n</html>'
  );
  const [title, setTitle] = useState(editablePages[0]?.title || 'Example Page');
  const [description, setDescription] = useState(editablePages[0]?.metaDescription || 'Sample description');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, 'text/html');
    setFilename(file.name);
    setSourceHtml(text);
    setTitle(doc.querySelector('title')?.textContent?.trim() ?? '');
    setDescription(doc.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ?? '');
    setSavedNotice(null);
  }

  function loadAuditPage(idx: number) {
    const page = editablePages[idx];
    if (!page || !page.rawHtml) return;
    setFilename(page.path.replace(/^\/+/, '') || 'index.html');
    setSourceHtml(page.rawHtml);
    setTitle(page.title);
    setDescription(page.metaDescription);
    setSavedNotice(null);
  }

  function downloadUpdated() {
    const updated = updateTitleAndMeta(sourceHtml, title, description);
    setSourceHtml(updated);
    const blob = new Blob([updated], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.html') ? filename : `${filename}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setSavedNotice(`Downloaded updated ${a.download}. Review locally before deploying.`);
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <FileCode2 className="h-4 w-4 text-indigo-600" />
              Local HTML Metadata Editor
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Manually edit and export updated &lt;title&gt; and meta description tags locally. No live site files are modified.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">
            <Upload className="h-3.5 w-3.5" />
            Load HTML File
            <input
              type="file"
              accept=".html,.htm"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
            />
          </label>
        </div>

        {editablePages.length > 0 && (
          <div className="mt-4">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Or pick an imported offline page from the current audit
            </label>
            <select
              onChange={(e) => loadAuditPage(Number(e.target.value))}
              className="w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {editablePages.map((p, idx) => (
                <option key={p.finalUrl} value={idx}>
                  {p.path || '/'} — {p.title || 'Untitled'}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label className="font-medium text-slate-700 dark:text-slate-300">Title Tag</label>
              <span className={`font-mono ${title.length > 60 ? 'text-amber-600' : 'text-slate-500'}`}>
                {title.length} / 60 chars
              </span>
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Export Filename
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <label className="font-medium text-slate-700 dark:text-slate-300">Meta Description</label>
            <span className={`font-mono ${description.length > 155 ? 'text-amber-600' : 'text-slate-500'}`}>
              {description.length} / 155 chars
            </span>
          </div>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={downloadUpdated}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Download className="h-4 w-4" />
            Download Edited HTML
          </button>
          {savedNotice && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{savedNotice}</span>
          )}
        </div>
      </div>

      {/* Live SERP Preview */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs font-semibold uppercase text-slate-500">SERP Snippet Preview</p>
        <div className="mt-3 max-w-xl rounded-lg border border-slate-200 p-4 dark:border-slate-800">
          <p className="text-xs text-slate-500">https://{audit?.domain || 'example.com'}/{filename.replace(/^index\.html$/, '')}</p>
          <p className="mt-1 text-lg font-medium text-indigo-700 dark:text-indigo-400">
            {title || 'Untitled page'}
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {description || 'No meta description set.'}
          </p>
        </div>
      </div>
    </div>
  );
}

export function WordPressAccessTab() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-amber-100 p-2.5 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          <Lock className="h-5 w-5" />
        </div>
        <div className="space-y-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            WordPress Live Editing Disabled (Read-Only Default)
          </h3>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Direct WordPress REST API credential storage and autonomous live publishing are intentionally disabled pending secure per-user authentication and encrypted secret handling. No WordPress passwords or application tokens are requested or stored in this workspace.
          </p>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            In the meantime, you can generate copy-pasteable WordPress patch proposals from the{' '}
            <strong>Issues &amp; Tracker</strong> tab and apply approved changes safely inside your staging environment.
          </p>
        </div>
      </div>
    </div>
  );
}
