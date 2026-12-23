import 'dotenv/config';
import { research } from './server/seo/research.ts';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import type {
  AuditResult,
  CrawlProgress,
  ImplementationTask,
  ReportType,
  SpecialistRole,
} from './shared/types.ts';
import { computeRegressionDiff } from './server/seo/analyzer.ts';
import { DEFAULT_CRAWL_OPTIONS, runCrawlAudit, runOfflineHtmlAudit } from './server/seo/crawler.ts';
import {
  generatePatchProposal,
  isGeminiConfigured,
  runSeoAssistantChat,
  runSpecialistWorkflow,
  sanitizeGeminiError,
  SPECIALIST_META,
  testGeminiConnection,
} from './server/seo/gemini.ts';
import { fetchPageSpeedInsights, parseLighthouseOrPsiJson } from './server/seo/pagespeed.ts';
import { buildReport, REPORT_CATALOG } from './server/seo/reports.ts';
import { validateCrawlUrlSyntax } from './server/seo/security.ts';
import { buildSeoWorkbookXlsx } from './server/seo/xlsx.ts';
import { getAutonomousRun, startAutonomousRun } from './server/seo/orchestrator.ts';
import {
  applyWordPressBatch,
  connectWordPress,
  createWordPressProposalBatch,
  disconnectWordPress,
  generateWordPressTasksFromAudit,
  listWordPressContent,
  listWordPressMedia,
  rollbackWordPressProposal,
} from './server/seo/wordpress.ts';
import { buildWordPressConnectorZip } from './server/seo/wordpressPlugin.ts';
import {
  applyHtmlZipProposal,
  buildCorrectedZip,
  proposeHtmlZipChange,
  uploadHtmlZipSession,
} from './server/seo/htmlZip.ts';
import {
  cancelAgentRun,
  getAgentRun,
  pauseAgentRun,
  resumeAgentRun,
  startAgentRun,
} from './server/seo/agentEngine.ts';
import { getPublicToolCatalog } from './server/seo/tools.ts';
import { addCustomSkill, deleteCustomSkill, listAllSkills } from './server/seo/skills.ts';
import { getBrowserAutomationStatus, getIntegrationRegistry } from './server/seo/integrations.ts';
import { deleteProjectMemory, listProjectMemories, loadProjectMemory, updateProjectMemory } from './server/seo/memory.ts';
import { createSchedule, deleteSchedule, listSchedules } from './server/seo/scheduler.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));

// In-memory store for active crawl jobs and recent audits (also mirrored client-side in localStorage)
interface StoredJob {
  jobId: string;
  controller: AbortController;
  progress: CrawlProgress;
  auditId?: string;
  error?: string;
}

const activeJobs = new Map<string, StoredJob>();
const auditStore = new Map<string, AuditResult>();
const MAX_STORED_AUDITS = 20;

function storeAudit(audit: AuditResult): void {
  if (auditStore.size >= MAX_STORED_AUDITS) {
    const oldestKey = auditStore.keys().next().value;
    if (oldestKey) auditStore.delete(oldestKey);
  }
  auditStore.set(audit.id, audit);
}

// Health / capability probe (does not expose secrets)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: isGeminiConfigured(),
    pageSpeedKeyConfigured: Boolean(process.env.PAGESPEED_API_KEY?.trim()),
    maxCrawlPages: 200,
    readOnlyDefault: true,
    reportsAvailable: REPORT_CATALOG.length,
    specialistsAvailable: Object.keys(SPECIALIST_META).length,
  });
});

// Server-side Gemini API connectivity check (never exposes API key)
app.post('/api/ai/test', async (_req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      ok: false,
      configured: false,
      error: 'SEO_GEMINI_API_KEY is not configured on the server. Add SEO_GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  try {
    const result = await testGeminiConnection();
    res.json({ ...result, configured: true });
  } catch (err) {
    res.status(502).json({
      ok: false,
      configured: true,
      error: sanitizeGeminiError(err, 'Gemini API connection test failed.'),
    });
  }
});

// Start asynchronous crawl job
const StartCrawlSchema = z.object({
  seedUrl: z.string().min(1).max(2048),
  maxPages: z.number().int().min(1).max(200).optional(),
  rateLimitMs: z.number().int().min(0).max(5000).optional(),
  timeoutMs: z.number().int().min(2000).max(30000).optional(),
  respectRobots: z.boolean().optional(),
  checkExternalLinks: z.boolean().optional(),
  stripTrackingParams: z.boolean().optional(),
  baselineAuditId: z.string().optional(),
});

app.post('/api/crawl/start', (req, res) => {
  const parsed = StartCrawlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid crawl options.', details: parsed.error.flatten() });
    return;
  }

  let safeUrl: URL;
  try {
    safeUrl = validateCrawlUrlSyntax(parsed.data.seedUrl);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid URL' });
    return;
  }

  const jobId = crypto.randomUUID();
  const controller = new AbortController();
  const maxPages = parsed.data.maxPages ?? DEFAULT_CRAWL_OPTIONS.maxPages;

  const initialProgress: CrawlProgress = {
    jobId,
    status: 'running',
    phase: 'init',
    message: `Preparing crawl for ${safeUrl.hostname}…`,
    discoveredCount: 1,
    crawledCount: 0,
    errorCount: 0,
    maxPages,
    startedAt: new Date().toISOString(),
  };

  const job: StoredJob = { jobId, controller, progress: initialProgress };
  activeJobs.set(jobId, job);

  // Fire-and-forget background execution inside server process
  void (async () => {
    try {
      const audit = await runCrawlAudit({
        jobId,
        signal: controller.signal,
        options: {
          ...DEFAULT_CRAWL_OPTIONS,
          seedUrl: safeUrl.toString(),
          maxPages,
          rateLimitMs: parsed.data.rateLimitMs ?? DEFAULT_CRAWL_OPTIONS.rateLimitMs,
          timeoutMs: parsed.data.timeoutMs ?? DEFAULT_CRAWL_OPTIONS.timeoutMs,
          respectRobots: parsed.data.respectRobots ?? true,
          checkExternalLinks: parsed.data.checkExternalLinks ?? false,
          stripTrackingParams: parsed.data.stripTrackingParams ?? true,
        },
        onProgress: (p) => {
          job.progress = p;
        },
      });

      if (parsed.data.baselineAuditId && auditStore.has(parsed.data.baselineAuditId)) {
        const baseline = auditStore.get(parsed.data.baselineAuditId)!;
        audit.regression = computeRegressionDiff(baseline, audit);
      }

      storeAudit(audit);
      job.auditId = audit.id;
      job.progress = audit.progress;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Crawl failed unexpectedly.';
      job.error = msg;
      job.progress = {
        ...job.progress,
        status: 'failed',
        phase: 'done',
        finishedAt: new Date().toISOString(),
        message: msg,
      };
    }
  })();

  res.status(202).json({ jobId, progress: initialProgress });
});

app.get('/api/crawl/:jobId/status', (req, res) => {
  const job = activeJobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Crawl job not found.' });
    return;
  }
  res.json({
    jobId: job.jobId,
    progress: job.progress,
    auditId: job.auditId ?? null,
    error: job.error ?? null,
  });
});

app.post('/api/crawl/:jobId/cancel', (req, res) => {
  const job = activeJobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Crawl job not found.' });
    return;
  }
  job.controller.abort();
  res.json({ ok: true, message: 'Cancellation requested.' });
});

app.get('/api/audits', (_req, res) => {
  const items = Array.from(auditStore.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((a) => ({
      id: a.id,
      domain: a.domain,
      seedUrl: a.seedUrl,
      mode: a.mode,
      createdAt: a.createdAt,
      summary: a.summary,
    }));
  res.json({ audits: items });
});

app.get('/api/audits/:id', (req, res) => {
  const audit = auditStore.get(req.params.id);
  if (!audit) {
    res.status(404).json({ error: 'Audit not found in server memory. Upload/re-run or restore from browser history.' });
    return;
  }
  res.json({ audit });
});

// Allow client to sync a saved audit from localStorage back into server memory for AI/reports
app.post('/api/audits/sync', (req, res) => {
  const audit = req.body?.audit as AuditResult | undefined;
  if (!audit || typeof audit.id !== 'string' || !Array.isArray(audit.pages)) {
    res.status(400).json({ error: 'Invalid audit payload.' });
    return;
  }
  storeAudit(audit);
  res.json({ ok: true, id: audit.id });
});

// Offline HTML import audit
const OfflineImportSchema = z.object({
  domain: z.string().min(1).max(255),
  documents: z
    .array(
      z.object({
        url: z.string().min(1).max(2048),
        html: z.string().max(3_000_000),
        status: z.number().int().min(0).max(599).optional(),
        contentType: z.string().optional(),
      })
    )
    .min(1)
    .max(50),
});

app.post('/api/audit/offline-html', (req, res) => {
  const parsed = OfflineImportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid HTML import payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const audit = runOfflineHtmlAudit(parsed.data);
    storeAudit(audit);
    res.json({ audit });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to parse HTML import.' });
  }
});

// Regression comparison
app.post('/api/audit/regression', (req, res) => {
  const baseline = req.body?.baseline as AuditResult | undefined;
  const current = req.body?.current as AuditResult | undefined;
  if (!baseline || !current || !Array.isArray(baseline.pages) || !Array.isArray(current.pages)) {
    res.status(400).json({ error: 'Both baseline and current audit objects are required.' });
    return;
  }
  const diff = computeRegressionDiff(baseline, current);
  res.json({ diff });
});

// Reports export (supports passing audit directly if server restarted)
const ReportSchema = z.object({
  auditId: z.string().optional(),
  audit: z.any().optional(),
  type: z.enum([
    'complete-audit',
    'technical-seo',
    'keyword-research',
    'on-page-seo',
    'content-strategy',
    'competitor-analysis',
    'schema-report',
    'internal-linking',
    'implementation-tracker',
    'final-client',
  ]),
  tasks: z.array(z.any()).optional(),
  externalSummary: z.record(z.string(), z.unknown()).optional(),
});

app.post('/api/reports/generate', (req, res) => {
  const parsed = ReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid report request.' });
    return;
  }
  const audit =
    (parsed.data.auditId ? auditStore.get(parsed.data.auditId) : undefined) ??
    (parsed.data.audit as AuditResult | undefined);

  if (!audit || !Array.isArray(audit.pages)) {
    res.status(404).json({ error: 'Audit data not available. Run an audit first.' });
    return;
  }
  const report = buildReport(
    audit,
    parsed.data.type as ReportType,
    (parsed.data.tasks as ImplementationTask[]) ?? [],
    parsed.data.externalSummary ?? {}
  );
  res.json({ report });
});

// PageSpeed Insights proxy & Lighthouse JSON parser
app.post('/api/pagespeed/analyze', async (req, res) => {
  const schema = z.object({
    url: z.string().min(1).max(2048),
    strategy: z.enum(['mobile', 'desktop']).default('mobile'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid URL and strategy are required.' });
    return;
  }
  try {
    const metrics = await fetchPageSpeedInsights(parsed.data.url, parsed.data.strategy);
    res.json({ metrics });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach PageSpeed Insights API.',
    });
  }
});

app.post('/api/pagespeed/parse', (req, res) => {
  const payload = req.body?.payload as Record<string, unknown> | undefined;
  const strategy = req.body?.strategy === 'desktop' ? 'desktop' : 'mobile';
  if (!payload || typeof payload !== 'object') {
    res.status(400).json({ error: 'Lighthouse or PageSpeed JSON payload is required.' });
    return;
  }
  try {
    const metrics = parseLighthouseOrPsiJson(payload, '', 'uploaded-json', strategy);
    res.json({ metrics });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse JSON report.' });
  }
});

// Gemini Multi-Specialist Workflow
const SpecialistSchema = z.object({
  role: z.enum([
    'technical',
    'keywords',
    'onpage',
    'content',
    'competitors',
    'schema',
    'internal-links',
    'quality-reviewer',
  ]),
  auditId: z.string().optional(),
  audit: z.any().optional(),
  externalContextSummary: z.string().max(4000).optional(),
});

app.post('/api/ai/specialist', async (req, res) => {
  const parsed = SpecialistSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid specialist workflow request.' });
    return;
  }
  const audit =
    (parsed.data.auditId ? auditStore.get(parsed.data.auditId) : undefined) ??
    (parsed.data.audit as AuditResult | undefined);

  if (!audit || !Array.isArray(audit.pages)) {
    res.status(404).json({ error: 'Run or import an SEO audit before invoking AI specialists.' });
    return;
  }

  try {
    const result = await runSpecialistWorkflow(
      audit,
      parsed.data.role as SpecialistRole,
      parsed.data.externalContextSummary
    );
    if (auditStore.has(audit.id)) {
      const target = auditStore.get(audit.id)!;
      target.specialistNotes = target.specialistNotes ?? {};
      target.specialistNotes[parsed.data.role] = {
        role: parsed.data.role,
        title: SPECIALIST_META[parsed.data.role].title,
        status: 'completed',
        content: result.content,
        evidenceUsedCount: result.evidenceUsedCount,
        model: result.model,
        generatedAt: new Date().toISOString(),
      };
    }
    res.json({
      role: parsed.data.role,
      title: SPECIALIST_META[parsed.data.role].title,
      generatedAt: new Date().toISOString(),
      ...result,
    });
  } catch (err) {
    res.status(500).json({ error: sanitizeGeminiError(err, 'Gemini specialist analysis failed.') });
  }
});

app.post('/api/seo/research', async (req,res) => {
  const parsed=z.object({auditId:z.string(),kind:z.enum(['keywords','competitors','backlinks','plan']),target:z.string().max(500).default('')}).safeParse(req.body);
  if(!parsed.success) {res.status(400).json({error:'Invalid research request'});return;}
  const audit=auditStore.get(parsed.data.auditId);
  if(!audit){res.status(404).json({error:'Run a fresh audit first; server audit unavailable.'});return;}
  try {res.json(await research(audit,parsed.data.kind,parsed.data.target));}
  catch(e){res.status(502).json({error:sanitizeGeminiError(e,'Research failed')});}
});

// Gemini SEO Assistant Chat
const ChatSchema = z.object({
  question: z.string().min(1).max(3000),
  auditId: z.string().optional(),
  audit: z.any().optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) }))
    .max(20)
    .optional(),
});

app.post('/api/ai/chat', async (req, res) => {
  const parsed = ChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid question is required.' });
    return;
  }
  const audit =
    (parsed.data.auditId ? auditStore.get(parsed.data.auditId) : undefined) ??
    (parsed.data.audit as AuditResult | undefined) ??
    null;

  try {
    const reply = await runSeoAssistantChat({
      audit,
      question: parsed.data.question,
      history: parsed.data.history ?? [],
    });
    res.json(reply);
  } catch (err) {
    res.status(500).json({ error: sanitizeGeminiError(err, 'Gemini chat request failed.') });
  }
});

// Gemini Safe Patch Proposal Generator (read-only proposal requiring approval)
const PatchSchema = z.object({
  auditId: z.string().optional(),
  audit: z.any().optional(),
  affectedUrl: z.string().min(1).max(2048),
  issue: z.string().min(1).max(500),
  recommendedFix: z.string().min(1).max(1000),
  platform: z.enum(['html', 'wordpress']).default('html'),
});

app.post('/api/ai/patch', async (req, res) => {
  const parsed = PatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid patch proposal request.' });
    return;
  }
  const audit =
    (parsed.data.auditId ? auditStore.get(parsed.data.auditId) : undefined) ??
    (parsed.data.audit as AuditResult | undefined);

  if (!audit || !Array.isArray(audit.pages)) {
    res.status(404).json({ error: 'Run or import an audit first to generate code patches.' });
    return;
  }
  try {
    const proposal = await generatePatchProposal({
      audit,
      affectedUrl: parsed.data.affectedUrl,
      issue: parsed.data.issue,
      recommendedFix: parsed.data.recommendedFix,
      platform: parsed.data.platform,
    });
    res.json({ proposal });
  } catch (err) {
    res.status(500).json({ error: sanitizeGeminiError(err, 'Failed to generate patch proposal.') });
  }
});

// Multi-sheet Google-Sheets-compatible XLSX workbook export (formula-injection protected)
app.post('/api/reports/xlsx', (req, res) => {
  const audit =
    (typeof req.body?.auditId === 'string' ? auditStore.get(req.body.auditId) : undefined) ??
    (req.body?.audit as AuditResult | undefined);
  if (!audit || !Array.isArray(audit.pages)) {
    res.status(404).json({ error: 'Audit data not available.' });
    return;
  }
  const tasks = Array.isArray(req.body?.tasks) ? (req.body.tasks as ImplementationTask[]) : [];
  const language = req.body?.language === 'english' ? 'english' : 'hinglish';
  try {
    const bytes = buildSeoWorkbookXlsx(audit, tasks, language);
    const filename = `${audit.domain.replace(/[^a-z0-9.-]/gi, '_')}-seo-report-${language}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(bytes));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build XLSX workbook.' });
  }
});

// Autonomous AI SEO Employee orchestrator
app.post('/api/autonomous/start', (req, res) => {
  const schema = z.object({
    url: z.string().min(1).max(2048),
    maxPages: z.number().int().min(1).max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid website URL is required.' });
    return;
  }
  try {
    const run = startAutonomousRun({
      url: parsed.data.url,
      maxPages: parsed.data.maxPages ?? 25,
      storeAudit,
    });
    res.status(202).json({ run });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not start autonomous run.' });
  }
});

app.get('/api/autonomous/:runId/status', (req, res) => {
  const run = getAutonomousRun(req.params.runId);
  if (!run) {
    res.status(404).json({ error: 'Autonomous run not found.' });
    return;
  }
  res.json({ run });
});

// Secure WordPress Access REST API routes (in-memory session tokens only; credentials never logged or sent to Gemini)
app.post('/api/wp/connect', async (req, res) => {
  const schema = z.object({
    siteUrl: z.string().min(1).max(2048),
    username: z.string().min(1).max(200),
    appPassword: z.string().min(1).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'WordPress URL, username, and Application Password are required.' });
    return;
  }
  try {
    const session = await connectWordPress(parsed.data);
    res.json({ session });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'WordPress connection failed.' });
  }
});

app.post('/api/wp/disconnect', (req, res) => {
  const token = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
  if (token) disconnectWordPress(token);
  res.json({ ok: true });
});

app.post('/api/wp/content', async (req, res) => {
  const token = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
  if (!token) {
    res.status(401).json({ error: 'Missing WordPress session token.' });
    return;
  }
  try {
    const items = await listWordPressContent(token);
    res.json({ items });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to load WordPress content.' });
  }
});

app.post('/api/wp/media', async (req, res) => {
  const token = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
  if (!token) {
    res.status(401).json({ error: 'Missing WordPress session token.' });
    return;
  }
  try {
    const items = await listWordPressMedia(token);
    res.json({ items });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to load WordPress media.' });
  }
});

app.post('/api/wp/generate-tasks', async (req, res) => {
  const token = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
  const auditId = typeof req.body?.auditId === 'string' ? req.body.auditId : '';
  const audit = (auditId ? auditStore.get(auditId) : undefined) ?? (req.body?.audit as AuditResult | undefined);
  if (!token) {
    res.status(401).json({ error: 'Missing WordPress session token.' });
    return;
  }
  if (!audit || !Array.isArray(audit.pages)) {
    res.status(400).json({ error: 'Active audit is required to generate WordPress tasks.' });
    return;
  }
  try {
    const result = await generateWordPressTasksFromAudit({ sessionToken: token, audit });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate WordPress tasks.' });
  }
});

app.get('/api/wp/connector-plugin', (_req, res) => {
  const { filename, bytes } = buildWordPressConnectorZip();
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(Buffer.from(bytes));
});

app.post('/api/wp/propose', (req, res) => {
  const schema = z.object({
    sessionToken: z.string().min(1),
    itemId: z.number().int().positive(),
    itemType: z.enum(['post', 'page', 'media']),
    targetUrl: z.string().min(1),
    field: z.enum(['title', 'content', 'excerpt', 'seo_title', 'meta_description', 'canonical', 'robots', 'schema_json', 'alt_text', 'image_alt', 'draft_post']),
    beforeValue: z.string(),
    afterValue: z.string(),
    publishMode: z.enum(['draft', 'live']).default('draft'),
    isElementor: z.boolean().optional(),
    label: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid WordPress proposal request.' });
    return;
  }
  try {
    const batch = createWordPressProposalBatch(parsed.data);
    res.json({ batch });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create proposal.' });
  }
});

app.post('/api/wp/apply', async (req, res) => {
  const schema = z.object({
    sessionToken: z.string().min(1),
    batchId: z.string().min(1),
    approved: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid apply request.' });
    return;
  }
  try {
    const batch = await applyWordPressBatch(parsed.data);
    res.json({ batch });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to apply batch.' });
  }
});

app.post('/api/wp/rollback', async (req, res) => {
  const schema = z.object({
    sessionToken: z.string().min(1),
    batchId: z.string().min(1),
    proposalId: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid rollback request.' });
    return;
  }
  try {
    const batch = await rollbackWordPressProposal(parsed.data);
    res.json({ batch });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Rollback failed.' });
  }
});

// Separate HTML Website ZIP Editor routes (safe extraction, zero code execution)
app.post('/api/html-zip/upload', (req, res) => {
  const schema = z.object({
    filename: z.string().min(1).max(200),
    domain: z.string().max(255).default('site.local'),
    zipBase64: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ZIP upload payload.' });
    return;
  }
  try {
    const session = uploadHtmlZipSession(parsed.data);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to inspect ZIP archive.' });
  }
});

app.post('/api/html-zip/propose', (req, res) => {
  const schema = z.object({
    sessionId: z.string().min(1),
    filePath: z.string().min(1),
    changeType: z.enum(['title', 'meta_description', 'h1', 'canonical', 'image_alt', 'schema', 'internal_link', 'robots_txt', 'sitemap_xml', 'content', 'custom']),
    newValue: z.string(),
    description: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid HTML change proposal.' });
    return;
  }
  try {
    const session = proposeHtmlZipChange(parsed.data);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to propose HTML change.' });
  }
});

app.post('/api/html-zip/apply', (req, res) => {
  const schema = z.object({
    sessionId: z.string().min(1),
    proposalId: z.string().min(1),
    approved: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid apply request.' });
    return;
  }
  try {
    const session = applyHtmlZipProposal(parsed.data);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to apply HTML change.' });
  }
});

app.get('/api/html-zip/:sessionId/download', (req, res) => {
  try {
    const { filename, bytes } = buildCorrectedZip(req.params.sessionId);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(bytes));
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Archive not available.' });
  }
});

// Autonomous Tool-Calling Agent Engine routes
app.get('/api/agent/tools', (_req, res) => {
  res.json({ tools: getPublicToolCatalog(), browserAutomation: getBrowserAutomationStatus() });
});

app.post('/api/agent/run', (req, res) => {
  const schema = z.object({
    instruction: z.string().min(1).max(3000),
    url: z.string().max(2048).optional(),
    auditId: z.string().optional(),
    audit: z.any().optional(),
    wpSessionToken: z.string().optional(),
    htmlZipSessionId: z.string().optional(),
    maxTurns: z.number().int().min(2).max(10).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid agent instruction is required.' });
    return;
  }
  const audit =
    (parsed.data.auditId ? auditStore.get(parsed.data.auditId) : undefined) ??
    (parsed.data.audit as AuditResult | undefined) ??
    null;

  const state = startAgentRun({
    instruction: parsed.data.instruction,
    url: parsed.data.url,
    audit,
    storeAudit,
    wpSessionToken: parsed.data.wpSessionToken,
    htmlZipSessionId: parsed.data.htmlZipSessionId,
    maxTurns: parsed.data.maxTurns,
  });
  res.json({ run: state });
});

app.get('/api/agent/:runId/status', (req, res) => {
  const run = getAgentRun(req.params.runId);
  if (!run) {
    res.status(404).json({ error: 'Agent run not found.' });
    return;
  }
  res.json({ run });
});

app.post('/api/agent/:runId/pause', (req, res) => {
  const run = pauseAgentRun(req.params.runId);
  if (!run) { res.status(404).json({ error: 'Agent run not found.' }); return; }
  res.json({ run });
});

app.post('/api/agent/:runId/resume', (req, res) => {
  const run = resumeAgentRun(req.params.runId);
  if (!run) { res.status(404).json({ error: 'Agent run not found.' }); return; }
  res.json({ run });
});

app.post('/api/agent/:runId/cancel', (req, res) => {
  const run = cancelAgentRun(req.params.runId);
  if (!run) { res.status(404).json({ error: 'Agent run not found.' }); return; }
  res.json({ run });
});

// Skills Library routes
app.get('/api/skills', (_req, res) => {
  res.json({ skills: listAllSkills() });
});

app.post('/api/skills', (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(80),
    category: z.string().max(40).optional(),
    description: z.string().max(240).optional(),
    keywords: z.array(z.string()).optional(),
    instructions: z.string().min(1).max(12000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Skill name and instructions are required.' });
    return;
  }
  try {
    res.json({ skill: addCustomSkill(parsed.data) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save skill.' });
  }
});

app.delete('/api/skills/:id', (req, res) => {
  res.json({ deleted: deleteCustomSkill(req.params.id) });
});

// Integrations Registry route (real runtime status only)
app.get('/api/integrations', (_req, res) => {
  res.json({
    integrations: getIntegrationRegistry(),
    browserAutomation: getBrowserAutomationStatus(),
  });
});

// Persistent Project Memory routes (credential-scrubbed, strictly isolated per domain)
app.get('/api/memory', (_req, res) => {
  res.json({ projects: listProjectMemories() });
});

app.get('/api/memory/:domain', (req, res) => {
  res.json({ memory: loadProjectMemory(req.params.domain) });
});

app.post('/api/memory/:domain', (req, res) => {
  const patch = req.body && typeof req.body === 'object' ? req.body : {};
  res.json({ memory: updateProjectMemory(req.params.domain, patch) });
});

app.delete('/api/memory/:domain', (req, res) => {
  res.json({ deleted: deleteProjectMemory(req.params.domain) });
});

// Recurring SEO Schedules routes (explicitly reports runtime scheduler limitations)
app.get('/api/schedules', (_req, res) => {
  res.json(listSchedules());
});

app.post('/api/schedules', (req, res) => {
  const schema = z.object({
    domain: z.string().min(1).max(255),
    cadence: z.enum(['daily', 'weekly', 'monthly']),
    taskType: z.enum([
      'site-monitoring',
      'keyword-analysis',
      'competitor-research',
      'backlink-monitoring',
      'content-prep',
      'monthly-audit',
      'monthly-report',
    ]),
    instruction: z.string().min(1).max(1000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule payload.' });
    return;
  }
  res.json({ schedule: createSchedule(parsed.data) });
});

app.delete('/api/schedules/:id', (req, res) => {
  res.json({ deleted: deleteSchedule(req.params.id) });
});

// Mount Vite dev server or production static assets
const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const isProd = process.env.NODE_ENV === 'production';

async function start() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Autonomous SEO Employee Pro listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
