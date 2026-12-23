import * as cheerio from 'cheerio';
import type { AuditResult } from '../../shared/types.ts';
import { DEFAULT_CRAWL_OPTIONS, runCrawlAudit } from './crawler.ts';
import { sanitizeGeminiError } from './gemini.ts';
import {
  buildCorrectedZip,
  getHtmlZipSummary,
  proposeHtmlZipChange,
  readHtmlZipFile,
} from './htmlZip.ts';
import { loadProjectMemory, updateProjectMemory } from './memory.ts';
import { fetchPageSpeedInsights } from './pagespeed.ts';
import { buildReport } from './reports.ts';
import { research } from './research.ts';
import { assertSafeRemoteHost, validateCrawlUrlSyntax } from './security.ts';
import { selectRelevantSkills } from './skills.ts';
import {
  createWordPressProposalBatch,
  generateWordPressTasksFromAudit,
  getWpSession,
  listWordPressContent,
  listWordPressMedia,
} from './wordpress.ts';
import { buildSeoWorkbookXlsx } from './xlsx.ts';

export type ToolRiskLevel = 'read' | 'propose' | 'write' | 'external';

export interface ToolContext {
  audit: AuditResult | null;
  setAudit: (audit: AuditResult) => void;
  domain: string;
  wpSessionToken?: string;
  htmlZipSessionId?: string;
  signal: AbortSignal;
  onArtifact?: (artifact: { type: string; label: string; url?: string; detail?: string }) => void;
}

export interface RegisteredTool {
  name: string;
  description: string;
  riskLevel: ToolRiskLevel;
  requiredPermissions: string[];
  verificationMethod: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  handler: (args: Record<string, unknown>, ctx: ToolContext) => Promise<Record<string, unknown>>;
}

async function safeHttpInspect(urlStr: string): Promise<Record<string, unknown>> {
  const safe = validateCrawlUrlSyntax(urlStr);
  await assertSafeRemoteHost(safe);
  const start = Date.now();
  const res = await fetch(safe.toString(), {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(12_000),
    headers: { 'User-Agent': 'AutonomousSEOEmployee/2.0 (Inspector)' },
  });
  const elapsedMs = Date.now() - start;
  const contentType = res.headers.get('content-type') ?? '';
  const body = contentType.toLowerCase().includes('html') ? (await res.text()).slice(0, 120_000) : '';
  const $ = body ? cheerio.load(body) : null;
  return {
    url: safe.toString(),
    status: res.status,
    location: res.headers.get('location') ?? null,
    contentType,
    xRobotsTag: res.headers.get('x-robots-tag') ?? null,
    responseTimeMs: elapsedMs,
    title: $ ? $('head title').first().text().trim() : null,
    metaDescription: $ ? $('meta[name="description" i]').first().attr('content') ?? null : null,
    canonical: $ ? $('link[rel="canonical" i]').first().attr('href') ?? null : null,
    h1: $ ? $('h1').first().text().trim() : null,
    schemaCount: $ ? $('script[type="application/ld+json"]').length : 0,
  };
}

export function createToolRegistry(): RegisteredTool[] {
  return [
    {
      name: 'crawl_website',
      description: 'Run a polite read-only crawl (min 1000ms delay per origin) and analyze technical, on-page, schema, keyword, cluster, and internal link data.',
      riskLevel: 'external',
      requiredPermissions: ['network:public_http'],
      verificationMethod: 'Verify totalPages > 0 and auditId stored.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Target website URL (https://...)' },
          maxPages: { type: 'number', description: 'Max pages to crawl (1 to 30).' },
        },
        required: ['url'],
      },
      outputSchema: { type: 'object', properties: { auditId: { type: 'string' }, summary: { type: 'object' } } },
      handler: async (args, ctx) => {
        const target = String(args.url || '');
        const maxPages = Math.max(1, Math.min(30, Number(args.maxPages) || 12));
        const audit = await runCrawlAudit({
          jobId: `agent-${Date.now()}`,
          signal: ctx.signal,
          options: { ...DEFAULT_CRAWL_OPTIONS, seedUrl: target, maxPages, rateLimitMs: 1000 },
          onProgress: () => {},
        });
        ctx.setAudit(audit);
        updateProjectMemory(audit.domain, {
          auditSummaries: [
            {
              auditId: audit.id,
              createdAt: audit.createdAt,
              healthScore: audit.summary.healthScore,
              totalPages: audit.summary.totalPages,
              criticalCount: audit.summary.criticalCount,
            },
            ...loadProjectMemory(audit.domain).auditSummaries,
          ],
          targetKeywords: audit.keywords.slice(0, 12).map((k) => k.phrase),
        });
        return {
          auditId: audit.id,
          domain: audit.domain,
          summary: audit.summary,
          topIssues: audit.issues.filter((i) => i.severity !== 'notice').slice(0, 12).map((i) => ({
            code: i.code,
            severity: i.severity,
            title: i.title,
            affectedUrl: i.affectedUrl,
            recommendation: i.recommendation,
          })),
        };
      },
    },
    {
      name: 'http_inspect',
      description: 'Inspect HTTP status code, redirect Location, headers, response time, title, meta description, canonical, H1, and JSON-LD count for a public URL.',
      riskLevel: 'external',
      requiredPermissions: ['network:public_http'],
      verificationMethod: 'Live HTTP response received.',
      inputSchema: {
        type: 'object',
        properties: { url: { type: 'string', description: 'Public URL to inspect.' } },
        required: ['url'],
      },
      outputSchema: { type: 'object', properties: { status: { type: 'number' }, title: { type: 'string' } } },
      handler: async (args) => safeHttpInspect(String(args.url || '')),
    },
    {
      name: 'analyze_technical_seo',
      description: 'Return verified technical, indexability, redirect, robots.txt, sitemap, and performance findings from the active audit.',
      riskLevel: 'read',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Matches stored audit issues.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      handler: async (_args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit. Call crawl_website first.' };
        const issues = ctx.audit.issues.filter((i) => ['technical', 'indexability', 'performance'].includes(i.category));
        return {
          domain: ctx.audit.domain,
          robotsFound: ctx.audit.summary.robotsFound,
          sitemapFound: ctx.audit.summary.sitemapFound,
          sitemapUrlCount: ctx.audit.summary.sitemapUrlCount,
          brokenPages: ctx.audit.summary.brokenPages,
          redirectPages: ctx.audit.summary.redirectPages,
          issues: issues.slice(0, 25),
        };
      },
    },
    {
      name: 'analyze_onpage_and_content',
      description: 'Inspect titles, meta descriptions, H1 headings, word counts, thin pages, duplicate metadata, and missing image ALT tags from the active audit.',
      riskLevel: 'read',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Matches crawled page snapshots.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      handler: async (_args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit. Call crawl_website first.' };
        return {
          domain: ctx.audit.domain,
          avgWordCount: ctx.audit.summary.avgWordCount,
          duplicates: ctx.audit.duplicates.slice(0, 15),
          pages: ctx.audit.pages.slice(0, 25).map((p) => ({
            url: p.finalUrl,
            title: p.title,
            titleLength: p.titleLength,
            metaDescriptionLength: p.metaDescriptionLength,
            h1: p.h1,
            wordCount: p.wordCount,
            imagesMissingAlt: p.imagesMissingAlt,
            isNonEditorial: Boolean(p.isNonEditorial),
            internalPageRank: p.internalPageRank ?? 0,
          })),
        };
      },
    },
    {
      name: 'keyword_research',
      description: 'Run Google Search grounded keyword & search-intent research for the active domain without fabricating volume, CPC, or KD metrics.',
      riskLevel: 'external',
      requiredPermissions: ['gemini:search_grounding'],
      verificationMethod: 'Citations returned from url_citation annotations.',
      inputSchema: {
        type: 'object',
        properties: { focus: { type: 'string', description: 'Optional niche/topic focus.' } },
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit. Call crawl_website first.' };
        try {
          const res = await research(ctx.audit, 'keywords', String(args.focus || ctx.audit.domain));
          return { model: res.model, sourcesCount: res.sources.length, sources: res.sources.slice(0, 8), content: res.content.slice(0, 4000) };
        } catch (err) {
          return { error: sanitizeGeminiError(err, 'Keyword research unavailable.') };
        }
      },
    },
    {
      name: 'competitor_research',
      description: 'Run Google Search grounded competitor discovery and positioning gap analysis.',
      riskLevel: 'external',
      requiredPermissions: ['gemini:search_grounding'],
      verificationMethod: 'Web citations included.',
      inputSchema: {
        type: 'object',
        properties: { focus: { type: 'string' } },
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit. Call crawl_website first.' };
        try {
          const res = await research(ctx.audit, 'competitors', String(args.focus || ctx.audit.domain));
          return { model: res.model, sourcesCount: res.sources.length, sources: res.sources.slice(0, 8), content: res.content.slice(0, 4000) };
        } catch (err) {
          return { error: sanitizeGeminiError(err, 'Competitor research unavailable.') };
        }
      },
    },
    {
      name: 'backlink_opportunity_research',
      description: 'Find publicly visible directory, digital PR, resource-page, and editorial citation opportunities (no fabricated DA/DR counts).',
      riskLevel: 'external',
      requiredPermissions: ['gemini:search_grounding'],
      verificationMethod: 'Web citations included.',
      inputSchema: {
        type: 'object',
        properties: { focus: { type: 'string' } },
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit. Call crawl_website first.' };
        try {
          const res = await research(ctx.audit, 'backlinks', String(args.focus || ctx.audit.domain));
          return { model: res.model, sourcesCount: res.sources.length, sources: res.sources.slice(0, 8), content: res.content.slice(0, 4000) };
        } catch (err) {
          return { error: sanitizeGeminiError(err, 'Backlink research unavailable.') };
        }
      },
    },
    {
      name: 'internal_linking_plan',
      description: 'Return normalized internal PageRank scores, orphan editorial pages, topic cluster link coverage, and suggested internal links.',
      riskLevel: 'read',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Matches crawl link graph.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      handler: async (_args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit.' };
        return {
          orphans: ctx.audit.pages.filter((p) => p.depth > 0 && p.inboundLinksCount === 0 && p.indexable && !p.isNonEditorial).map((p) => p.finalUrl),
          clusters: ctx.audit.clusters.slice(0, 10),
          suggestions: ctx.audit.linkSuggestions.slice(0, 20),
        };
      },
    },
    {
      name: 'image_seo_audit',
      description: 'Summarize images missing ALT attributes across crawled pages and WordPress media library if connected.',
      riskLevel: 'read',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Count matches crawled pages.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      handler: async (_args, ctx) => {
        const crawled = ctx.audit
          ? ctx.audit.pages.filter((p) => p.imagesMissingAlt > 0).map((p) => ({ url: p.finalUrl, imageCount: p.imageCount, missingAlt: p.imagesMissingAlt }))
          : [];
        let wpMissingAlt: Array<{ id: number; sourceUrl: string }> = [];
        if (ctx.wpSessionToken && getWpSession(ctx.wpSessionToken)) {
          try {
            const media = await listWordPressMedia(ctx.wpSessionToken);
            wpMissingAlt = media.filter((m) => !m.altText.trim()).map((m) => ({ id: m.id, sourceUrl: m.sourceUrl }));
          } catch {
            // ignore
          }
        }
        return { crawledPagesMissingAlt: crawled.slice(0, 20), wpMediaMissingAlt: wpMissingAlt.slice(0, 20) };
      },
    },
    {
      name: 'generate_schema_jsonld',
      description: 'Generate valid starter JSON-LD markup (Organization, Article, BreadcrumbList, FAQPage) strictly from visible site data.',
      riskLevel: 'propose',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Valid JSON.parse output.',
      inputSchema: {
        type: 'object',
        properties: {
          schemaType: { type: 'string', enum: ['Organization', 'LocalBusiness', 'Article', 'FAQPage'] },
          name: { type: 'string' },
          url: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['schemaType', 'name', 'url'],
      },
      outputSchema: { type: 'object' },
      handler: async (args) => {
        const type = String(args.schemaType || 'Organization');
        const obj: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': type,
          name: String(args.name || ''),
          url: String(args.url || ''),
          ...(args.description ? { description: String(args.description) } : {}),
        };
        if (type === 'FAQPage') {
          obj.mainEntity = [{ '@type': 'Question', name: 'Add verified FAQ question matching visible text', acceptedAnswer: { '@type': 'Answer', text: 'Replace with exact answer visible on page.' } }];
        }
        return { jsonLd: JSON.stringify(obj, null, 2), note: 'Only deploy schema matching visible page content.' };
      },
    },
    {
      name: 'write_content_brief',
      description: 'Generate a structured editorial content brief grounded in target keywords and internal link URLs.',
      riskLevel: 'propose',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Structured brief object created.',
      inputSchema: {
        type: 'object',
        properties: {
          primaryKeyword: { type: 'string' },
          title: { type: 'string' },
          targetUrlSlug: { type: 'string' },
        },
        required: ['primaryKeyword', 'title'],
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        const kw = String(args.primaryKeyword || '');
        const title = String(args.title || '');
        const slug = String(args.targetUrlSlug || `/blog/${kw.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
        const targets = ctx.audit ? ctx.audit.pages.filter((p) => !p.isNonEditorial).slice(0, 3).map((p) => p.finalUrl) : [];
        return {
          title,
          primaryKeyword: kw,
          targetUrlSlug: slug,
          recommendedH2s: [`What is ${kw}?`, `Key Benefits & Use Cases`, `Step-by-Step Guide`, `Frequently Asked Questions`],
          internalLinkTargets: targets,
          wordCountTarget: 1200,
        };
      },
    },
    {
      name: 'performance_pagespeed',
      description: 'Query live Google PageSpeed Insights if PAGESPEED_API_KEY is configured.',
      riskLevel: 'external',
      requiredPermissions: ['pagespeed:api_key'],
      verificationMethod: 'Core Web Vitals JSON returned.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string' },
          strategy: { type: 'string', enum: ['mobile', 'desktop'] },
        },
        required: ['url'],
      },
      outputSchema: { type: 'object' },
      handler: async (args) => {
        if (!process.env.PAGESPEED_API_KEY?.trim()) {
          return { status: 'unavailable', message: 'PAGESPEED_API_KEY is not configured. Upload a Lighthouse JSON export inside Core Web Vitals.' };
        }
        try {
          const metrics = await fetchPageSpeedInsights(String(args.url), args.strategy === 'desktop' ? 'desktop' : 'mobile');
          return { ok: true, metrics };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'PageSpeed request failed.' };
        }
      },
    },
    {
      name: 'wordpress_status_and_content',
      description: 'Check active WordPress authentication status, user capabilities, detected SEO plugins (Yoast/Rank Math/Elementor/Connector), and accessible pages/posts.',
      riskLevel: 'read',
      requiredPermissions: ['wp:session'],
      verificationMethod: 'Live authenticated session lookup (never exposes credentials).',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      handler: async (_args, ctx) => {
        if (!ctx.wpSessionToken) {
          return { connected: false, message: 'No active WordPress session. Ask the user to authenticate in WordPress Access.' };
        }
        const sess = getWpSession(ctx.wpSessionToken);
        if (!sess) {
          return { connected: false, message: 'WordPress session expired. Reconnect in WordPress Access.' };
        }
        const items = await listWordPressContent(ctx.wpSessionToken);
        return {
          connected: true,
          siteUrl: sess.info.siteUrl,
          roles: sess.info.roles,
          canEditPages: sess.info.canEditPages,
          canEditPosts: sess.info.canEditPosts,
          canUploadMedia: sess.info.canUploadMedia,
          plugins: sess.info.plugins,
          contentCount: items.length,
          sampleItems: items.slice(0, 15).map((i) => ({ id: i.id, type: i.type, title: i.title, link: i.link, status: i.status, isElementor: i.isElementor })),
        };
      },
    },
    {
      name: 'wordpress_propose_audit_fixes',
      description: 'Match actionable audit findings to accessible WordPress pages/posts and generate reviewable change proposals (NEVER auto-applies without explicit approval).',
      riskLevel: 'propose',
      requiredPermissions: ['wp:session', 'audit:read'],
      verificationMethod: 'Proposals awaiting approval returned.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      handler: async (_args, ctx) => {
        if (!ctx.wpSessionToken || !ctx.audit) {
          return { error: 'Requires both an active WordPress session and a completed audit.' };
        }
        const result = await generateWordPressTasksFromAudit({ sessionToken: ctx.wpSessionToken, audit: ctx.audit });
        return {
          matchedCount: result.matchedCount,
          batchId: result.tasks.id,
          proposals: result.tasks.proposals.map((p) => ({
            id: p.id,
            label: p.label,
            field: p.field,
            supported: p.supported,
            status: p.status,
            unsupportedReason: p.unsupportedReason,
          })),
          approvalRequired: true,
        };
      },
    },
    {
      name: 'wordpress_propose_single_edit',
      description: 'Create a safe before/after WordPress change proposal for title, excerpt, non-Elementor content, media alt_text, or connector-supported SEO meta. Does NOT apply changes without user approval.',
      riskLevel: 'propose',
      requiredPermissions: ['wp:session'],
      verificationMethod: 'Proposal batch created with Requires Approval or Unsupported status.',
      inputSchema: {
        type: 'object',
        properties: {
          itemId: { type: 'number' },
          itemType: { type: 'string', enum: ['page', 'post', 'media'] },
          targetUrl: { type: 'string' },
          field: { type: 'string' },
          beforeValue: { type: 'string' },
          afterValue: { type: 'string' },
          publishMode: { type: 'string', enum: ['draft', 'live'] },
        },
        required: ['itemId', 'itemType', 'field', 'afterValue'],
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.wpSessionToken) return { error: 'No active WordPress session.' };
        const batch = createWordPressProposalBatch({
          sessionToken: ctx.wpSessionToken,
          itemId: Number(args.itemId),
          itemType: args.itemType === 'media' ? 'media' : args.itemType === 'post' ? 'post' : 'page',
          targetUrl: String(args.targetUrl || ''),
          field: String(args.field || 'title'),
          beforeValue: String(args.beforeValue || ''),
          afterValue: String(args.afterValue || ''),
          publishMode: args.publishMode === 'live' ? 'live' : 'draft',
        });
        return { batchId: batch.id, proposal: batch.proposals[0], note: 'Awaiting explicit user approval in WordPress Access before applying.' };
      },
    },
    {
      name: 'html_zip_list_and_read',
      description: 'List or inspect authorized HTML/CSS/JS/robots.txt/sitemap.xml files inside an active HTML Website Editor ZIP session.',
      riskLevel: 'read',
      requiredPermissions: ['html_zip:session'],
      verificationMethod: 'Reads working archive bytes.',
      inputSchema: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Optional specific file path to read.' },
        },
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.htmlZipSessionId) {
          return { connected: false, message: 'No active HTML ZIP session. Ask the user to upload a ZIP in HTML Website Editor.' };
        }
        const summary = getHtmlZipSummary(ctx.htmlZipSessionId);
        if (!summary) return { connected: false, message: 'HTML ZIP session expired.' };
        if (args.filePath) {
          const content = readHtmlZipFile(ctx.htmlZipSessionId, String(args.filePath));
          return { filePath: String(args.filePath), content: content.slice(0, 8000) };
        }
        return { sessionId: summary.sessionId, fileCount: summary.fileCount, files: summary.files.slice(0, 40) };
      },
    },
    {
      name: 'html_zip_propose_edit',
      description: 'Prepare a before/after diff proposal inside the active HTML Website ZIP session (title, meta_description, canonical, h1, or custom safe text file). Requires explicit approval before applying.',
      riskLevel: 'propose',
      requiredPermissions: ['html_zip:session'],
      verificationMethod: 'Proposal recorded with Requires Approval status.',
      inputSchema: {
        type: 'object',
        properties: {
          filePath: { type: 'string' },
          changeType: { type: 'string', enum: ['title', 'meta_description', 'canonical', 'h1', 'custom'] },
          newValue: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['filePath', 'changeType', 'newValue'],
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.htmlZipSessionId) return { error: 'No active HTML ZIP session.' };
        const updated = proposeHtmlZipChange({
          sessionId: ctx.htmlZipSessionId,
          filePath: String(args.filePath),
          changeType: String(args.changeType),
          newValue: String(args.newValue),
          description: args.description ? String(args.description) : undefined,
        });
        return { proposal: updated.proposals[0], note: 'Review & approve in HTML Website Editor to apply and download updated ZIP.' };
      },
    },
    {
      name: 'html_zip_build_download',
      description: 'Verify and expose the download URL for the active HTML Website Editor corrected ZIP archive.',
      riskLevel: 'read',
      requiredPermissions: ['html_zip:session'],
      verificationMethod: 'ZIP archive generated in memory.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      handler: async (_args, ctx) => {
        if (!ctx.htmlZipSessionId) return { error: 'No active HTML ZIP session.' };
        const built = buildCorrectedZip(ctx.htmlZipSessionId);
        const url = `/api/html-zip/${encodeURIComponent(ctx.htmlZipSessionId)}/download`;
        ctx.onArtifact?.({ type: 'zip', label: built.filename, url, detail: `${built.bytes.byteLength} bytes` });
        return { filename: built.filename, sizeBytes: built.bytes.byteLength, downloadUrl: url };
      },
    },
    {
      name: 'generate_xlsx_report',
      description: 'Generate the 21-sheet Google-Sheets-compatible Roman Hinglish/English XLSX workbook for the active audit.',
      riskLevel: 'read',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Valid OOXML ZIP bytes generated.',
      inputSchema: {
        type: 'object',
        properties: { language: { type: 'string', enum: ['hinglish', 'english'] } },
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit. Run crawl_website first.' };
        const lang = args.language === 'english' ? 'english' : 'hinglish';
        const outBytes = buildSeoWorkbookXlsx(ctx.audit, [], lang);
        const safeDomain = ctx.audit.domain.replace(/[^a-z0-9.-]/gi, '_');
        const filename = `seo-report-${safeDomain}-${lang}.xlsx`;
        ctx.onArtifact?.({ type: 'xlsx', label: filename, detail: `21 sheets (${lang}), ${outBytes.byteLength} bytes` });
        return { filename, sizeBytes: outBytes.byteLength, sheets: 21, language: lang, note: 'Downloadable from Reports module.' };
      },
    },
    {
      name: 'generate_markdown_report',
      description: 'Generate a specific structured SEO report (complete-audit, technical-seo, on-page-seo, content-strategy, schema-report, internal-linking, or final-client).',
      riskLevel: 'read',
      requiredPermissions: ['audit:read'],
      verificationMethod: 'Report Markdown built from live audit.',
      inputSchema: {
        type: 'object',
        properties: {
          reportType: {
            type: 'string',
            enum: ['complete-audit', 'technical-seo', 'on-page-seo', 'content-strategy', 'schema-report', 'internal-linking', 'final-client'],
          },
        },
        required: ['reportType'],
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        if (!ctx.audit) return { error: 'No active audit.' };
        const r = buildReport(ctx.audit, String(args.reportType || 'complete-audit') as Parameters<typeof buildReport>[1], []);
        return { title: r.title, stats: r.stats, preview: r.markdown.slice(0, 1800) };
      },
    },
    {
      name: 'project_memory_read_write',
      description: 'Read or safely update project-isolated persistent memory (keywords, target locations, competitors, notes). Never stores passwords or tokens.',
      riskLevel: 'write',
      requiredPermissions: ['memory:project'],
      verificationMethod: 'Persisted JSON read back.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['read', 'update'] },
          businessDetails: { type: 'string' },
          targetKeywords: { type: 'array', items: { type: 'string' } },
          targetLocations: { type: 'array', items: { type: 'string' } },
          competitors: { type: 'array', items: { type: 'string' } },
        },
        required: ['action'],
      },
      outputSchema: { type: 'object' },
      handler: async (args, ctx) => {
        const domain = ctx.audit?.domain || ctx.domain;
        if (!domain) return { error: 'No project domain specified.' };
        if (args.action === 'update') {
          const updated = updateProjectMemory(domain, {
            ...(args.businessDetails ? { businessDetails: String(args.businessDetails) } : {}),
            ...(Array.isArray(args.targetKeywords) ? { targetKeywords: args.targetKeywords.map(String) } : {}),
            ...(Array.isArray(args.targetLocations) ? { targetLocations: args.targetLocations.map(String) } : {}),
            ...(Array.isArray(args.competitors) ? { competitors: args.competitors.map(String) } : {}),
          });
          return { saved: true, memory: updated };
        }
        return { memory: loadProjectMemory(domain) };
      },
    },
    {
      name: 'select_seo_skills',
      description: 'Select relevant built-in and custom SKILL.md guidelines for the current SEO objective (treated strictly as untrusted passive instructions).',
      riskLevel: 'read',
      requiredPermissions: ['skills:read'],
      verificationMethod: 'Returns matched skills.',
      inputSchema: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
      outputSchema: { type: 'object' },
      handler: async (args) => {
        const skills = selectRelevantSkills(String(args.query || ''), 5);
        return { selected: skills.map((s) => ({ name: s.name, category: s.category, instructions: s.instructions })) };
      },
    },
  ];
}

export function getPublicToolCatalog() {
  return createToolRegistry().map((t) => ({
    name: t.name,
    description: t.description,
    riskLevel: t.riskLevel,
    requiredPermissions: t.requiredPermissions,
    verificationMethod: t.verificationMethod,
    inputSchema: t.inputSchema,
  }));
}
