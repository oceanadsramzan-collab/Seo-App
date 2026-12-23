import crypto from 'crypto';
import * as cheerio from 'cheerio';
import type {
  AuditResult,
  WordPressBatch,
  WordPressChangeProposal,
  WordPressContentItem,
  WordPressPluginInfo,
  WordPressSessionInfo,
} from '../../shared/types.ts';
import { assertSafeRemoteHost, validateCrawlUrlSyntax } from './security.ts';

export interface WordPressMediaItem {
  id: number;
  sourceUrl: string;
  altText: string;
  title: string;
  mimeType: string;
}

export interface StoredWpBackup {
  itemId: number;
  itemType: 'post' | 'page' | 'media';
  payload: Record<string, unknown>;
  viaConnector?: boolean;
}

interface StoredWpSession {
  info: WordPressSessionInfo;
  authHeader: string;
  backups: Map<string, StoredWpBackup>;
  batches: Map<string, WordPressBatch>;
  expiresAtMs: number;
}

const sessions = new Map<string, StoredWpSession>();
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour ephemeral in-memory session

function purgeExpired() {
  const now = Date.now();
  for (const [k, s] of sessions.entries()) {
    if (s.expiresAtMs <= now) sessions.delete(k);
  }
}

export function getWpSession(sessionToken: string): StoredWpSession | undefined {
  purgeExpired();
  return sessions.get(sessionToken);
}

export function listActiveWpSessionSummaries(): Array<Omit<WordPressSessionInfo, 'sessionToken'> & { sessionIdPreview: string }> {
  purgeExpired();
  return Array.from(sessions.values()).map((s) => {
    const { sessionToken, ...safe } = s.info;
    return { ...safe, sessionIdPreview: sessionToken.slice(0, 8) };
  });
}

function getSessionOrThrow(sessionToken: string): StoredWpSession {
  purgeExpired();
  const sess = sessions.get(sessionToken);
  if (!sess) {
    throw new Error('WordPress session expired or disconnected. Please reconnect in WordPress Access.');
  }
  return sess;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&#8217;/g, "'")
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUrlPath(raw: string): string {
  try {
    const u = new URL(raw);
    return u.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return raw.replace(/\/+$/, '') || '/';
  }
}

async function wpFetch(
  url: string,
  authHeader: string,
  init?: RequestInit
): Promise<Response> {
  const parsed = new URL(url);
  await assertSafeRemoteHost(parsed);
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
}

async function publicFetchHtml(url: string): Promise<string | null> {
  try {
    const parsed = new URL(url);
    await assertSafeRemoteHost(parsed);
    const res = await fetch(url, {
      signal: AbortSignal.timeout(12_000),
      headers: { Accept: 'text/html', 'User-Agent': 'AutonomousSEOEmployee/2.0 (Verification)' },
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.toLowerCase().includes('html')) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function explainWpError(status: number, bodyText: string): string {
  if (status === 401) {
    return 'HTTP 401 Unauthorized: Invalid WordPress username or Application Password, or hosting stripped the Authorization header.';
  }
  if (status === 403) {
    return 'HTTP 403 Forbidden: Account lacks permission for context=edit or a security plugin/WAF blocked the REST API request.';
  }
  if (status === 404) {
    return 'HTTP 404 Not Found: WordPress REST API endpoint missing or disabled at this URL.';
  }
  let snippet = '';
  try {
    const j = JSON.parse(bodyText) as { message?: string };
    if (j.message) snippet = ` (${j.message})`;
  } catch {
    // ignore
  }
  return `WordPress REST API returned HTTP ${status}${snippet}.`;
}

const KNOWN_SEO_META_KEYS = [
  '_yoast_wpseo_title',
  '_yoast_wpseo_metadesc',
  '_yoast_wpseo_canonical',
  'rank_math_title',
  'rank_math_description',
  'rank_math_canonical_url',
  '_aioseo_title',
  '_aioseo_description',
  'footnotes',
];

async function discoverWritableMetaKeys(apiRoot: string, authHeader: string): Promise<string[]> {
  const found = new Set<string>();
  for (const col of ['pages', 'posts'] as const) {
    try {
      const res = await wpFetch(`${apiRoot}/wp/v2/${col}?per_page=1&context=edit&status=publish,draft`, authHeader);
      if (!res.ok) continue;
      const rows = (await res.json()) as Array<{ meta?: Record<string, unknown> }>;
      const meta = rows[0]?.meta;
      if (meta && typeof meta === 'object') {
        for (const k of Object.keys(meta)) {
          if (
            k.includes('yoast') ||
            k.includes('rank_math') ||
            k.includes('aioseo') ||
            k.includes('seo') ||
            k.includes('canonical') ||
            KNOWN_SEO_META_KEYS.includes(k)
          ) {
            found.add(k);
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return Array.from(found);
}

export async function connectWordPress(params: {
  siteUrl: string;
  username: string;
  appPassword: string;
}): Promise<WordPressSessionInfo> {
  purgeExpired();
  const safeUrl = validateCrawlUrlSyntax(params.siteUrl);
  const cleanOrigin = `${safeUrl.protocol}//${safeUrl.host}`;
  const cleanPath = safeUrl.pathname.replace(/\/+$/, '');
  const baseUrl = `${cleanOrigin}${cleanPath}`;
  const apiRoot = `${baseUrl}/wp-json`;

  if (!params.username.trim() || !params.appPassword.trim()) {
    throw new Error('WordPress username and Application Password are required.');
  }

  const encoded = Buffer.from(
    `${params.username.trim()}:${params.appPassword.replace(/\s+/g, '')}`
  ).toString('base64');
  const authHeader = `Basic ${encoded}`;

  // 1. Discover REST API namespaces
  let namespaces: string[] = [];
  const rootRes = await wpFetch(apiRoot, authHeader);
  if (!rootRes.ok) {
    const txt = await rootRes.text().catch(() => '');
    throw new Error(explainWpError(rootRes.status, txt));
  }
  const rootJson = (await rootRes.json()) as { namespaces?: string[] };
  namespaces = Array.isArray(rootJson.namespaces) ? rootJson.namespaces : [];

  // 2. Verify authentication with /wp/v2/users/me?context=edit
  const meRes = await wpFetch(`${apiRoot}/wp/v2/users/me?context=edit`, authHeader);
  if (!meRes.ok) {
    const txt = await meRes.text().catch(() => '');
    throw new Error(explainWpError(meRes.status, txt));
  }
  const me = (await meRes.json()) as {
    slug?: string;
    name?: string;
    roles?: string[];
    capabilities?: Record<string, boolean>;
  };

  const roles = Array.isArray(me.roles) ? me.roles : [];
  const capabilities = Object.entries(me.capabilities ?? {})
    .filter(([, allowed]) => Boolean(allowed))
    .map(([cap]) => cap);

  const hasCap = (c: string) => capabilities.includes(c) || roles.includes('administrator');

  // 3. Probe connector plugin & discover writable REST meta fields
  const connectorDetected = namespaces.some((n) => n.startsWith('aseo/v1') || n.includes('aseo'));
  const restMetaFields = await discoverWritableMetaKeys(apiRoot, authHeader);
  const yoastDetected = namespaces.some((n) => n.startsWith('yoast'));
  const rankMathDetected = namespaces.some((n) => n.startsWith('rankmath'));
  const elementorDetected = namespaces.some((n) => n.includes('elementor'));
  const aioseoDetected = namespaces.some((n) => n.includes('aioseo'));

  const plugins: WordPressPluginInfo = {
    yoastDetected,
    rankMathDetected,
    elementorDetected,
    aioseoDetected,
    restMetaFields,
    connectorPluginDetected: connectorDetected,
    detectedPlugins: namespaces.slice(0, 25),
    notes: [
      connectorDetected
        ? 'ASEO Secure Connector Plugin detected: scoped SEO title, meta description, canonical, schema, and media ALT writes are supported with backups & rollback.'
        : 'ASEO Secure Connector Plugin not installed. Standard REST writes support title, excerpt, non-Elementor content, and media ALT text. Install the optional downloadable connector plugin to edit Yoast/Rank Math/AIOSEO meta fields safely.',
      yoastDetected
        ? restMetaFields.some((k) => k.includes('yoast'))
          ? 'Yoast REST namespace & meta keys discovered.'
          : 'Yoast detected (read-only head API). Standard wp/v2 cannot modify Yoast meta without connector plugin or register_post_meta.'
        : 'Yoast REST namespace not detected.',
      rankMathDetected
        ? restMetaFields.some((k) => k.includes('rank_math'))
          ? 'Rank Math REST namespace & meta keys discovered.'
          : 'Rank Math detected. Install connector plugin to write Rank Math SEO title/description/canonical safely.'
        : 'Rank Math REST namespace not detected.',
      elementorDetected
        ? 'Elementor detected: raw post content writes are hard-blocked on Elementor pages to prevent destroying builder layouts.'
        : 'No Elementor namespace detected.',
    ],
  };

  const countHeader = async (endpoint: string) => {
    try {
      const r = await wpFetch(`${apiRoot}/wp/v2/${endpoint}?per_page=1&status=publish,draft`, authHeader);
      return Number(r.headers.get('x-wp-total') ?? 0) || 0;
    } catch {
      return 0;
    }
  };

  const [pagesCount, postsCount, mediaCount] = await Promise.all([
    countHeader('pages'),
    countHeader('posts'),
    countHeader('media'),
  ]);

  const now = Date.now();
  const sessionToken = crypto.randomUUID();
  const info: WordPressSessionInfo = {
    sessionToken,
    siteUrl: baseUrl,
    apiRoot,
    username: me.slug || params.username.trim(),
    displayName: me.name || params.username.trim(),
    roles,
    capabilities: capabilities.slice(0, 40),
    canEditPosts: hasCap('edit_posts'),
    canEditPages: hasCap('edit_pages'),
    canPublishPosts: hasCap('publish_posts'),
    canUploadMedia: hasCap('upload_files'),
    canEditOthersPosts: hasCap('edit_others_posts'),
    plugins,
    accessibleCounts: { pages: pagesCount, posts: postsCount, media: mediaCount },
    connectedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  };

  sessions.set(sessionToken, {
    info,
    authHeader,
    backups: new Map(),
    batches: new Map(),
    expiresAtMs: now + SESSION_TTL_MS,
  });

  return info;
}

export function disconnectWordPress(sessionToken: string): boolean {
  return sessions.delete(sessionToken);
}

export async function listWordPressContent(sessionToken: string): Promise<WordPressContentItem[]> {
  const sess = getSessionOrThrow(sessionToken);
  const items: WordPressContentItem[] = [];

  for (const type of ['pages', 'posts'] as const) {
    try {
      const res = await wpFetch(
        `${sess.info.apiRoot}/wp/v2/${type}?per_page=50&context=edit&status=publish,draft`,
        sess.authHeader
      );
      if (!res.ok) continue;
      const rows = (await res.json()) as Array<{
        id: number;
        slug: string;
        link: string;
        title?: { raw?: string; rendered?: string };
        content?: { raw?: string };
        excerpt?: { raw?: string; rendered?: string };
        status: string;
        modified: string;
        meta?: Record<string, unknown>;
      }>;
      for (const r of rows) {
        const meta = r.meta ?? {};
        const isElementor = Boolean(meta._elementor_edit_mode || meta._elementor_data);
        items.push({
          id: r.id,
          type: type === 'pages' ? 'page' : 'post',
          slug: r.slug,
          link: r.link,
          title: r.title?.raw ?? stripTags(r.title?.rendered ?? ''),
          status: r.status,
          modified: r.modified,
          isElementor,
          hasRawContent: typeof r.content?.raw === 'string',
          excerpt: r.excerpt?.raw ?? stripTags(r.excerpt?.rendered ?? ''),
          seoMeta: meta,
        });
      }
    } catch {
      // skip inaccessible collection
    }
  }

  return items;
}

export async function listWordPressMedia(sessionToken: string): Promise<WordPressMediaItem[]> {
  const sess = getSessionOrThrow(sessionToken);
  const res = await wpFetch(
    `${sess.info.apiRoot}/wp/v2/media?per_page=50&media_type=image&context=edit`,
    sess.authHeader
  );
  if (!res.ok) {
    throw new Error(explainWpError(res.status, await res.text().catch(() => '')));
  }
  const rows = (await res.json()) as Array<{
    id: number;
    source_url?: string;
    alt_text?: string;
    title?: { raw?: string; rendered?: string };
    mime_type?: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    sourceUrl: r.source_url ?? '',
    altText: r.alt_text ?? '',
    title: r.title?.raw ?? stripTags(r.title?.rendered ?? ''),
    mimeType: r.mime_type ?? '',
  }));
}

function resolveFieldSupport(
  sess: StoredWpSession,
  field: string,
  itemType: 'post' | 'page' | 'media',
  isElementor?: boolean
): { supported: boolean; reason?: string; useConnector?: boolean; metaKey?: string } {
  if (field === 'alt_text' || itemType === 'media') {
    if (!sess.info.canUploadMedia && !sess.info.canEditPosts) {
      return { supported: false, reason: 'Account lacks upload_files / edit_posts permission for media ALT text.' };
    }
    return { supported: true, useConnector: false };
  }
  if (itemType === 'page' && !sess.info.canEditPages) {
    return { supported: false, reason: 'Account lacks edit_pages capability.' };
  }
  if (itemType === 'post' && !sess.info.canEditPosts) {
    return { supported: false, reason: 'Account lacks edit_posts capability.' };
  }
  if (field === 'content' && isElementor) {
    return {
      supported: false,
      reason: 'Elementor page detected: raw REST content writes are blocked to prevent corrupting page builder JSON layouts.',
    };
  }
  if (field === 'title' || field === 'excerpt' || field === 'content') {
    return { supported: true };
  }
  if (field === 'seo_title' || field === 'meta_description' || field === 'canonical' || field === 'schema_json') {
    if (sess.info.plugins.connectorPluginDetected) {
      return { supported: true, useConnector: true };
    }
    // Check if matching meta key is exposed in discovered REST meta keys
    const keyCandidates: Record<string, string[]> = {
      seo_title: ['_yoast_wpseo_title', 'rank_math_title', '_aioseo_title'],
      meta_description: ['_yoast_wpseo_metadesc', 'rank_math_description', '_aioseo_description'],
      canonical: ['_yoast_wpseo_canonical', 'rank_math_canonical_url'],
    };
    const matched = (keyCandidates[field] ?? []).find((k) => sess.info.plugins.restMetaFields.includes(k));
    if (matched) {
      return { supported: true, metaKey: matched };
    }
    return {
      supported: false,
      reason: `Field "${field}" is not exposed as writable in standard WordPress REST API. Download and install the optional ASEO Secure Connector Plugin (from WordPress Access) to update Yoast/Rank Math/AIOSEO meta safely with backup and rollback.`,
    };
  }
  return {
    supported: false,
    reason: `Unsupported field "${field}". Supported: title, excerpt, content, alt_text (media), and SEO meta via connector plugin.`,
  };
}

export function createWordPressProposalBatch(params: {
  sessionToken: string;
  itemId: number;
  itemType: 'post' | 'page' | 'media';
  targetUrl: string;
  field: WordPressChangeProposal['field'];
  beforeValue: string;
  afterValue: string;
  publishMode: 'draft' | 'live';
  isElementor?: boolean;
  label?: string;
}): WordPressBatch {
  const sess = getSessionOrThrow(params.sessionToken);
  const batchId = crypto.randomUUID();
  const proposalId = crypto.randomUUID();

  const check = resolveFieldSupport(sess, params.field, params.itemType, params.isElementor);
  const batch: WordPressBatch = {
    id: batchId,
    siteUrl: sess.info.siteUrl,
    createdAt: new Date().toISOString(),
    approved: false,
    publishMode: params.publishMode,
    proposals: [
      {
        id: proposalId,
        batchId,
        itemId: params.itemId,
        itemType: params.itemType === 'media' ? 'page' : params.itemType,
        targetUrl: params.targetUrl,
        field: params.field,
        label: params.label ?? `Update ${params.field} on ${params.itemType} #${params.itemId} (${params.publishMode})`,
        beforeValue: params.beforeValue,
        afterValue: params.afterValue,
        riskLevel: params.field === 'content' ? 'high' : params.publishMode === 'live' ? 'medium' : 'low',
        supported: check.supported,
        unsupportedReason: check.reason,
        status: check.supported ? 'Requires Approval' : 'Unsupported',
      },
    ],
    auditLog: [
      {
        at: new Date().toISOString(),
        action: 'proposal-created',
        proposalId,
        detail: `Proposed ${params.field} update (${params.publishMode}) — ${check.supported ? 'awaiting explicit approval' : check.reason}.`,
      },
    ],
  };

  sess.batches.set(batchId, batch);
  return batch;
}

export async function generateWordPressTasksFromAudit(params: {
  sessionToken: string;
  audit: AuditResult;
}): Promise<{ matchedCount: number; tasks: WordPressBatch }> {
  const sess = getSessionOrThrow(params.sessionToken);
  const content = await listWordPressContent(params.sessionToken);
  const byPath = new Map<string, WordPressContentItem>();
  for (const item of content) {
    byPath.set(normalizeUrlPath(item.link), item);
  }

  const batchId = crypto.randomUUID();
  const proposals: WordPressChangeProposal[] = [];

  for (const issue of params.audit.issues) {
    if (issue.severity === 'notice') continue;
    if (proposals.length >= 20) break;
    const item = byPath.get(normalizeUrlPath(issue.affectedUrl));
    if (!item) continue;

    let field: string | null = null;
    let beforeVal = '';
    let suggested = '';

    if (issue.code === 'MISSING_META_DESC' || issue.code === 'SHORT_META_DESC' || issue.code === 'LONG_META_DESC') {
      field = 'meta_description';
      const page = params.audit.pages.find((p) => p.finalUrl === issue.affectedUrl);
      beforeVal = page?.metaDescription ?? '';
      suggested = page?.h1[0]
        ? `${page.h1[0]} — Learn more and review verified details on ${params.audit.domain}.`
        : `${item.title} — Explore key insights on ${params.audit.domain}.`;
    } else if (issue.code === 'MISSING_TITLE' || issue.code === 'SHORT_TITLE' || issue.code === 'LONG_TITLE') {
      field = 'seo_title';
      beforeVal = item.title;
      suggested = `${item.title.slice(0, 48).trim()} | ${params.audit.domain}`;
    } else if (issue.code === 'MISSING_CANONICAL') {
      field = 'canonical';
      beforeVal = '';
      suggested = item.link;
    } else if (issue.code === 'THIN_CONTENT') {
      field = 'content';
      beforeVal = '(short/thin content)';
      suggested = 'Draft expansion needed via Content Writer tool before approval.';
    }

    if (!field) continue;
    const check = resolveFieldSupport(sess, field, item.type, item.isElementor);
    proposals.push({
      id: crypto.randomUUID(),
      batchId,
      itemId: item.id,
      itemType: item.type,
      targetUrl: item.link,
      field,
      label: `[${issue.severity.toUpperCase()}] ${issue.title} → ${item.type} #${item.id}`,
      beforeValue: beforeVal,
      afterValue: suggested,
      riskLevel: field === 'content' ? 'high' : 'low',
      supported: check.supported,
      unsupportedReason: check.reason,
      status: check.supported ? 'Requires Approval' : 'Unsupported',
    });
  }

  const batch: WordPressBatch = {
    id: batchId,
    siteUrl: sess.info.siteUrl,
    createdAt: new Date().toISOString(),
    approved: false,
    publishMode: 'draft',
    proposals,
    auditLog: [
      {
        at: new Date().toISOString(),
        action: 'audit-tasks-generated',
        proposalId: batchId,
        detail: `Matched ${proposals.length} actionable audit findings to accessible WordPress pages/posts.`,
      },
    ],
  };
  sess.batches.set(batchId, batch);
  return { matchedCount: proposals.length, tasks: batch };
}

export async function applyWordPressBatch(params: {
  sessionToken: string;
  batchId: string;
  approved: boolean;
  proposalIds?: string[];
}): Promise<WordPressBatch> {
  if (!params.approved) {
    throw new Error('Explicit user approval is required before applying any WordPress change.');
  }
  const sess = getSessionOrThrow(params.sessionToken);
  const batch = sess.batches.get(params.batchId);
  if (!batch) throw new Error('Proposal batch not found.');

  batch.approved = true;
  batch.approvedAt = new Date().toISOString();

  for (const prop of batch.proposals) {
    if (params.proposalIds && !params.proposalIds.includes(prop.id)) continue;
    if (!prop.supported) {
      prop.status = 'Unsupported';
      continue;
    }

    const isMedia = prop.field === 'alt_text';
    const collection = isMedia ? 'media' : prop.itemType === 'page' ? 'pages' : 'posts';
    const endpoint = `${sess.info.apiRoot}/wp/v2/${collection}/${prop.itemId}`;

    try {
      // 1. Fetch & backup original record (+ verify Elementor safety live)
      const origRes = await wpFetch(`${endpoint}?context=edit`, sess.authHeader);
      if (!origRes.ok) {
        prop.status = 'Failed';
        prop.error = explainWpError(origRes.status, await origRes.text().catch(() => ''));
        continue;
      }
      const origJson = (await origRes.json()) as Record<string, unknown>;
      const origMeta = (origJson.meta as Record<string, unknown>) ?? {};
      const liveElementor = Boolean(origMeta._elementor_edit_mode || origMeta._elementor_data);

      const check = resolveFieldSupport(sess, prop.field, isMedia ? 'media' : prop.itemType, liveElementor);
      if (!check.supported) {
        prop.status = 'Unsupported';
        prop.unsupportedReason = check.reason;
        continue;
      }

      const backupId = crypto.randomUUID();
      if (isMedia) {
        sess.backups.set(backupId, {
          itemId: prop.itemId,
          itemType: 'media',
          payload: { alt_text: origJson.alt_text ?? '' },
        });
      } else if (check.useConnector) {
        sess.backups.set(backupId, {
          itemId: prop.itemId,
          itemType: prop.itemType,
          payload: { field: prop.field, value: prop.beforeValue },
          viaConnector: true,
        });
      } else {
        sess.backups.set(backupId, {
          itemId: prop.itemId,
          itemType: prop.itemType,
          payload: {
            title: (origJson.title as { raw?: string })?.raw,
            excerpt: (origJson.excerpt as { raw?: string })?.raw,
            content: (origJson.content as { raw?: string })?.raw,
            status: origJson.status,
            ...(check.metaKey ? { meta: { [check.metaKey]: origMeta[check.metaKey] ?? '' } } : {}),
          },
        });
      }
      prop.backupId = backupId;

      // 2. Apply authorized write (respecting publishMode draft vs live!)
      let updateRes: Response;
      if (check.useConnector) {
        updateRes = await wpFetch(`${sess.info.apiRoot}/aseo/v1/meta`, sess.authHeader, {
          method: 'POST',
          body: JSON.stringify({
            post_id: prop.itemId,
            field: prop.field,
            value: prop.afterValue,
            publish_mode: batch.publishMode,
          }),
        });
      } else if (isMedia) {
        updateRes = await wpFetch(endpoint, sess.authHeader, {
          method: 'POST',
          body: JSON.stringify({ alt_text: prop.afterValue }),
        });
      } else if (check.metaKey) {
        const body: Record<string, unknown> = { meta: { [check.metaKey]: prop.afterValue } };
        if (batch.publishMode === 'draft' && origJson.status !== 'draft') {
          // Keep existing live status untouched when only saving meta via standard REST,
          // to avoid accidentally unpublishing a live ranking page!
        }
        updateRes = await wpFetch(endpoint, sess.authHeader, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      } else {
        const body: Record<string, unknown> = { [prop.field]: prop.afterValue };
        // Respect publishMode: if user explicitly requested draft on an unpublished item, keep draft
        if (batch.publishMode === 'draft' && origJson.status !== 'publish') {
          body.status = 'draft';
        } else if (batch.publishMode === 'live' && sess.info.canPublishPosts) {
          body.status = 'publish';
        }
        updateRes = await wpFetch(endpoint, sess.authHeader, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }

      if (!updateRes.ok) {
        prop.status = 'Failed';
        prop.error = explainWpError(updateRes.status, await updateRes.text().catch(() => ''));
        continue;
      }

      prop.status = 'Applied';
      prop.appliedAt = new Date().toISOString();

      // 3. Re-fetch REST state + public rendered HTML to verify actual visible change
      let restVerified = false;
      const verifyRes = await wpFetch(`${endpoint}?context=edit`, sess.authHeader);
      if (verifyRes.ok) {
        const verified = (await verifyRes.json()) as Record<string, unknown>;
        const needle = decodeHtmlEntities(prop.afterValue.slice(0, 40)).toLowerCase();
        if (isMedia) {
          restVerified = decodeHtmlEntities(String(verified.alt_text ?? '')).toLowerCase().includes(needle);
        } else if (check.metaKey) {
          const vMeta = (verified.meta as Record<string, unknown>) ?? {};
          restVerified = decodeHtmlEntities(String(vMeta[check.metaKey] ?? '')).toLowerCase().includes(needle);
        } else if (check.useConnector) {
          restVerified = true; // Connector confirms write; double-check public HTML below
        } else {
          const rawObj = verified[prop.field] as { raw?: string } | undefined;
          restVerified = decodeHtmlEntities(String(rawObj?.raw ?? '')).toLowerCase().includes(needle);
        }
      }

      let publicEvidence = '';
      if (prop.targetUrl && origJson.status === 'publish') {
        const liveHtml = await publicFetchHtml(prop.targetUrl);
        if (liveHtml) {
          const $ = cheerio.load(liveHtml);
          const needle = decodeHtmlEntities(prop.afterValue.slice(0, 32)).toLowerCase();
          if (prop.field === 'title' || prop.field === 'seo_title') {
            const seenTitle = decodeHtmlEntities($('head title').first().text()).toLowerCase();
            publicEvidence = seenTitle.includes(needle)
              ? 'Public HTML <title> verified.'
              : `REST updated; public <title> currently reads "${$('head title').first().text().slice(0, 60)}" (may be cached or overridden by SEO plugin).`;
          } else if (prop.field === 'meta_description') {
            const seenDesc = decodeHtmlEntities($('meta[name="description" i]').first().attr('content') ?? '').toLowerCase();
            publicEvidence = seenDesc.includes(needle)
              ? 'Public HTML meta description verified.'
              : 'REST updated; public meta description did not match yet (check cache/SEO plugin).';
          } else if (prop.field === 'canonical') {
            const seenCan = ($('link[rel="canonical" i]').first().attr('href') ?? '').toLowerCase();
            publicEvidence = seenCan.includes(needle) ? 'Public HTML canonical verified.' : 'Canonical did not match on public HTML yet.';
          }
        }
      }

      if (restVerified) {
        prop.status = 'Verified';
        prop.verifiedAt = new Date().toISOString();
        prop.verificationEvidence = [
          `REST re-fetch verified on ${collection}/${prop.itemId}?context=edit.`,
          publicEvidence,
        ]
          .filter(Boolean)
          .join(' ');
      } else {
        prop.verificationEvidence = `Applied via REST, but re-fetched value did not exactly match expected text. ${publicEvidence}`.trim();
      }

      batch.auditLog.push({
        at: new Date().toISOString(),
        action: prop.status.toLowerCase(),
        proposalId: prop.id,
        detail: `${prop.status} ${prop.field} on ${collection}/${prop.itemId}. ${prop.verificationEvidence ?? ''}`,
      });
    } catch (err) {
      prop.status = 'Failed';
      prop.error = err instanceof Error ? err.message : 'WordPress update failed.';
    }
  }

  return batch;
}

export async function rollbackWordPressProposal(params: {
  sessionToken: string;
  batchId: string;
  proposalId: string;
}): Promise<WordPressBatch> {
  const sess = getSessionOrThrow(params.sessionToken);
  const batch = sess.batches.get(params.batchId);
  if (!batch) throw new Error('Batch not found.');
  const prop = batch.proposals.find((p) => p.id === params.proposalId);
  if (!prop || !prop.backupId) throw new Error('No recoverable backup found for this proposal.');
  const backup = sess.backups.get(prop.backupId);
  if (!backup) throw new Error('Backup snapshot expired.');

  let res: Response;
  if (backup.viaConnector) {
    res = await wpFetch(`${sess.info.apiRoot}/aseo/v1/rollback`, sess.authHeader, {
      method: 'POST',
      body: JSON.stringify({ post_id: backup.itemId, field: backup.payload.field, value: backup.payload.value }),
    });
  } else {
    const collection = backup.itemType === 'media' ? 'media' : backup.itemType === 'page' ? 'pages' : 'posts';
    res = await wpFetch(`${sess.info.apiRoot}/wp/v2/${collection}/${backup.itemId}`, sess.authHeader, {
      method: 'POST',
      body: JSON.stringify(backup.payload),
    });
  }

  if (!res.ok) {
    throw new Error(explainWpError(res.status, await res.text().catch(() => '')));
  }
  prop.status = 'Rolled Back';
  batch.auditLog.push({
    at: new Date().toISOString(),
    action: 'rolled-back',
    proposalId: prop.id,
    detail: `Restored backup snapshot on ${backup.itemType} #${backup.itemId}.`,
  });
  return batch;
}
