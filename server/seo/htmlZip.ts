import * as cheerio from 'cheerio';
import crypto from 'crypto';
import { strToU8, unzipSync, zipSync } from 'fflate';
import type { HtmlChangeProposal, HtmlZipFileSummary, HtmlZipSessionSummary } from '../../shared/types.ts';

const MAX_ZIP_BYTES = 20 * 1024 * 1024; // 20 MB compressed
const MAX_TOTAL_UNCOMPRESSED = 60 * 1024 * 1024; // 60 MB uncompressed (ZIP bomb guard)
const MAX_ENTRIES = 600;

interface HtmlZipSession {
  summary: HtmlZipSessionSummary;
  originalFiles: Map<string, Uint8Array>;
  workingFiles: Map<string, Uint8Array>;
}

const zipSessions = new Map<string, HtmlZipSession>();

function isSafeEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.startsWith('/') || entryPath.startsWith('\\')) return false;
  if (entryPath.includes('\0') || entryPath.includes('..')) return false;
  if (/^[a-zA-Z]:/.test(entryPath)) return false;
  if (entryPath.startsWith('__MACOSX')) return false;
  return true;
}

function toSummaryFiles(files: Map<string, Uint8Array>): HtmlZipFileSummary[] {
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const list: HtmlZipFileSummary[] = [];

  for (const [entryPath, bytes] of files.entries()) {
    const isHtml = /\.(html?|xhtml)$/i.test(entryPath);
    const isEditable = /\.(html?|xhtml|txt|xml)$/i.test(entryPath);
    if (!isHtml) {
      list.push({ path: entryPath, sizeBytes: bytes.byteLength, isHtml: false, isEditable });
      continue;
    }
    const html = decoder.decode(bytes);
    const $ = cheerio.load(html);
    let imagesMissingAlt = 0;
    $('img').each((_, el) => {
      const alt = $(el).attr('alt');
      if (alt === undefined || alt.trim() === '') imagesMissingAlt++;
    });
    list.push({
      path: entryPath,
      sizeBytes: bytes.byteLength,
      isHtml: true,
      isEditable: true,
      title: $('head title').first().text().trim(),
      metaDescription: $('meta[name="description" i]').first().attr('content')?.trim() ?? '',
      h1Count: $('h1').length,
      imagesMissingAlt,
      hasCanonical: $('link[rel="canonical" i]').length > 0,
      hasSchema: $('script[type="application/ld+json"]').length > 0,
    });
  }

  return list.sort((a, b) => Number(b.isHtml) - Number(a.isHtml) || a.path.localeCompare(b.path));
}

export function uploadHtmlZipSession(params: {
  filename: string;
  domain: string;
  zipBase64: string;
}): HtmlZipSessionSummary {
  const raw = Buffer.from(params.zipBase64, 'base64');
  if (raw.byteLength === 0 || raw.byteLength > MAX_ZIP_BYTES) {
    throw new Error(`ZIP archive must be between 1 byte and ${MAX_ZIP_BYTES / 1024 / 1024} MB.`);
  }

  const unzipped = unzipSync(new Uint8Array(raw));
  const entries = Object.entries(unzipped);
  if (entries.length > MAX_ENTRIES) {
    throw new Error(`Archive contains too many entries (${entries.length} > ${MAX_ENTRIES}).`);
  }

  const originalFiles = new Map<string, Uint8Array>();
  const workingFiles = new Map<string, Uint8Array>();
  let totalBytes = 0;

  for (const [entryPath, bytes] of entries) {
    if (entryPath.endsWith('/')) continue;
    if (!isSafeEntryPath(entryPath)) continue;
    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED) {
      throw new Error('Archive exceeds maximum safe uncompressed size (60 MB).');
    }
    const copy = new Uint8Array(bytes);
    originalFiles.set(entryPath, copy);
    workingFiles.set(entryPath, new Uint8Array(bytes));
  }

  const files = toSummaryFiles(workingFiles);
  const sessionId = crypto.randomUUID();
  const summary: HtmlZipSessionSummary = {
    sessionId,
    originalZipName: params.filename || 'website.zip',
    domain: params.domain.trim() || 'site.local',
    uploadedAt: new Date().toISOString(),
    fileCount: files.length,
    totalBytes,
    htmlFileCount: files.filter((f) => f.isHtml).length,
    files,
    proposals: [],
    appliedCount: 0,
  };

  zipSessions.set(sessionId, { summary, originalFiles, workingFiles });
  return summary;
}

export function proposeHtmlZipChange(params: {
  sessionId: string;
  filePath: string;
  changeType: HtmlChangeProposal['changeType'];
  newValue: string;
  description?: string;
}): HtmlZipSessionSummary {
  const sess = zipSessions.get(params.sessionId);
  if (!sess) throw new Error('HTML ZIP session not found or expired.');
  const existingBytes = sess.workingFiles.get(params.filePath);
  if (!existingBytes) throw new Error(`File not found in archive: ${params.filePath}`);

  const decoder = new TextDecoder('utf-8');
  const html = decoder.decode(existingBytes);
  const $ = cheerio.load(html);

  let beforeSnippet = '';
  let afterSnippet = '';
  if (params.changeType === 'title') {
    beforeSnippet = `<title>${$('head title').first().text()}</title>`;
    afterSnippet = `<title>${params.newValue}</title>`;
  } else if (params.changeType === 'meta_description') {
    const oldMeta = $('meta[name="description" i]').first().attr('content') ?? '';
    beforeSnippet = oldMeta ? `<meta name="description" content="${oldMeta}">` : '(missing meta description)';
    afterSnippet = `<meta name="description" content="${params.newValue}">`;
  } else if (params.changeType === 'canonical') {
    const oldCan = $('link[rel="canonical" i]').first().attr('href') ?? '';
    beforeSnippet = oldCan ? `<link rel="canonical" href="${oldCan}">` : '(missing canonical)';
    afterSnippet = `<link rel="canonical" href="${params.newValue}">`;
  } else if (params.changeType === 'h1') {
    beforeSnippet = $('h1').first().length ? `<h1>${$('h1').first().text()}</h1>` : '(missing h1)';
    afterSnippet = `<h1>${params.newValue}</h1>`;
  } else {
    beforeSnippet = html.slice(0, 200);
    afterSnippet = params.newValue.slice(0, 400);
  }

  const proposal: HtmlChangeProposal = {
    id: crypto.randomUUID(),
    filePath: params.filePath,
    changeType: params.changeType,
    description: params.description || `Update ${params.changeType} in ${params.filePath}`,
    beforeSnippet,
    afterSnippet,
    approved: false,
    status: 'Requires Approval',
  };

  sess.summary.proposals = [proposal, ...sess.summary.proposals];
  return sess.summary;
}

export function applyHtmlZipProposal(params: {
  sessionId: string;
  proposalId: string;
  approved: boolean;
}): HtmlZipSessionSummary {
  if (!params.approved) throw new Error('Approval is required before applying changes.');
  const sess = zipSessions.get(params.sessionId);
  if (!sess) throw new Error('HTML ZIP session not found.');
  const prop = sess.summary.proposals.find((p) => p.id === params.proposalId);
  if (!prop) throw new Error('Proposal not found.');

  const bytes = sess.workingFiles.get(prop.filePath);
  if (!bytes) throw new Error('Target file not found.');

  const html = new TextDecoder('utf-8').decode(bytes);
  const $ = cheerio.load(html);

  const extractAttrOrText = (snippet: string, attr: RegExp, inner: RegExp) => {
    const m = snippet.match(attr) ?? snippet.match(inner);
    return m ? m[1] : snippet;
  };

  if (prop.changeType === 'title') {
    const val = extractAttrOrText(prop.afterSnippet, /<title>(.*?)<\/title>/is, /<title>(.*?)<\/title>/is);
    if ($('head title').length) $('head title').first().text(val);
    else $('head').append(`\n  <title>${val}</title>\n`);
  } else if (prop.changeType === 'meta_description') {
    const val = extractAttrOrText(prop.afterSnippet, /content="([^"]*)"/i, /(.*)/s);
    if ($('meta[name="description" i]').length) $('meta[name="description" i]').first().attr('content', val);
    else $('head').append(`\n  <meta name="description" content="${val}">\n`);
  } else if (prop.changeType === 'canonical') {
    const val = extractAttrOrText(prop.afterSnippet, /href="([^"]*)"/i, /(.*)/s);
    if ($('link[rel="canonical" i]').length) $('link[rel="canonical" i]').first().attr('href', val);
    else $('head').append(`\n  <link rel="canonical" href="${val}">\n`);
  } else if (prop.changeType === 'h1') {
    const val = extractAttrOrText(prop.afterSnippet, /<h1>(.*?)<\/h1>/is, /(.*)/s);
    if ($('h1').length) $('h1').first().text(val);
    else $('body').prepend(`\n  <h1>${val}</h1>\n`);
  } else if (prop.changeType === 'custom' && /\.(html?|xhtml|css|js|txt|xml|json)$/i.test(prop.filePath)) {
    sess.workingFiles.set(prop.filePath, strToU8(prop.afterSnippet));
    prop.approved = true;
    prop.status = 'Verified';
    sess.summary.appliedCount += 1;
    sess.summary.files = toSummaryFiles(sess.workingFiles);
    return sess.summary;
  } else {
    throw new Error(`Change type "${prop.changeType}" requires manual editing in source files.`);
  }

  sess.workingFiles.set(prop.filePath, strToU8($.html()));
  prop.approved = true;
  prop.status = 'Verified';
  sess.summary.appliedCount += 1;
  sess.summary.files = toSummaryFiles(sess.workingFiles);
  return sess.summary;
}

export function getHtmlZipSummary(sessionId: string): HtmlZipSessionSummary | undefined {
  return zipSessions.get(sessionId)?.summary;
}

export function listHtmlZipSessionIds(): string[] {
  return Array.from(zipSessions.keys());
}

export function readHtmlZipFile(sessionId: string, filePath: string): string {
  const sess = zipSessions.get(sessionId);
  if (!sess) throw new Error('HTML ZIP session not found or expired.');
  if (!isSafeEntryPath(filePath)) throw new Error('Unsafe file path rejected.');
  const bytes = sess.workingFiles.get(filePath);
  if (!bytes) throw new Error(`File not found in archive: ${filePath}`);
  return new TextDecoder('utf-8').decode(bytes).slice(0, 40_000);
}

export function buildCorrectedZip(sessionId: string): { filename: string; bytes: Uint8Array } {
  const sess = zipSessions.get(sessionId);
  if (!sess) throw new Error('HTML ZIP session not found.');
  const obj: Record<string, Uint8Array> = {};
  for (const [k, v] of sess.workingFiles.entries()) obj[k] = v;
  const out = zipSync(obj, { level: 6 });
  return {
    filename: `seo-updated-${sess.summary.originalZipName.replace(/[^a-z0-9.-]/gi, '_')}`,
    bytes: out,
  };
}
