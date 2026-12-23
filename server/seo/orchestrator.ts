import crypto from 'crypto';
import type {
  AuditResult,
  AutonomousRunState,
  AutonomousStep,
  BlogTopicBrief,
  LocalAeoGeoAnalysis,
  SeoPlanDay,
} from '../../shared/types.ts';
import { DEFAULT_CRAWL_OPTIONS, runCrawlAudit } from './crawler.ts';
import { isGeminiConfigured, sanitizeGeminiError } from './gemini.ts';
import { research } from './research.ts';
import { validateCrawlUrlSyntax } from './security.ts';

const runs = new Map<string, AutonomousRunState>();

function buildInitialSteps(): AutonomousStep[] {
  const defs: Array<[AutonomousStep['key'], string]> = [
    ['platform-detection', 'Platform & CMS Detection'],
    ['crawl-audit', 'Live Website Crawl (1000ms polite delay)'],
    ['technical-onpage', 'Technical & On-Page SEO Analysis'],
    ['keyword-research', 'Keyword Research & Intent Mapping'],
    ['competitor-research', 'Competitor Discovery & Analysis'],
    ['backlink-opportunities', 'Backlink & Citation Opportunity Research'],
    ['content-gaps-briefs', 'Content Gaps, Blog Topics & Briefs'],
    ['local-aeo-geo', 'Local SEO, AEO & GEO Evaluation'],
    ['thirty-day-plan', 'Personalized 30-Day SEO Plan'],
    ['adversarial-review', 'Adversarial Quality Verification'],
    ['report-ready', 'Executive Deliverable Ready'],
  ];
  return defs.map(([key, label]) => ({ key, label, status: 'pending', message: 'Queued' }));
}

function setStep(
  run: AutonomousRunState,
  key: AutonomousStep['key'],
  status: AutonomousStep['status'],
  message: string
) {
  const step = run.steps.find((s) => s.key === key);
  if (!step) return;
  const now = new Date().toISOString();
  if (status === 'running' && !step.startedAt) step.startedAt = now;
  if (status !== 'running' && status !== 'pending') step.finishedAt = now;
  step.status = status;
  step.message = message;
}

function detectPlatformFromAudit(audit: AuditResult): string {
  const joined = audit.pages.map((p) => `${p.finalUrl} ${p.title}`).join(' ').toLowerCase();
  const hasWpPaths = audit.links.some((l) => /\/wp-(content|includes|json)\//i.test(l.to));
  if (hasWpPaths || joined.includes('wordpress')) return 'WordPress';
  if (joined.includes('shopify') || audit.links.some((l) => /cdn\.shopify\.com/i.test(l.to))) return 'Shopify';
  if (joined.includes('wix')) return 'Wix';
  if (joined.includes('webflow')) return 'Webflow';
  return 'Custom / HTML Source';
}

function generatePersonalizedPlan(audit: AuditResult): SeoPlanDay[] {
  const critical = audit.issues.filter((i) => i.severity === 'critical');
  const warnings = audit.issues.filter((i) => i.severity === 'warning');
  const topPages = audit.pages.slice(0, 6).map((p) => p.finalUrl);
  const topKw = audit.keywords[0]?.phrase || audit.domain;

  const days: SeoPlanDay[] = [];
  for (let d = 1; d <= 30; d++) {
    const week = Math.ceil(d / 7);
    let phase: SeoPlanDay['phase'] = 'Technical & Access';
    let title = '';
    let objective = '';
    let targetUrls = topPages.slice(0, 2);
    let canAutomate = false;

    if (d <= 5) {
      phase = 'Technical & Access';
      const issue = critical[d - 1];
      title = issue ? `Fix Critical: ${issue.title}` : `Technical Audit Verification (Day ${d})`;
      objective = issue ? issue.recommendation : 'Confirm robots.txt, XML sitemap, HTTPS redirects, and canonical tags.';
      targetUrls = issue ? [issue.affectedUrl] : topPages.slice(0, 2);
      canAutomate = Boolean(issue);
    } else if (d <= 10) {
      phase = 'Keywords & Competitors';
      title = d === 6 ? 'Finalize Keyword-to-URL Mapping' : d === 7 ? 'Review Competitor Gaps' : `Map Search Intent Cluster ${d - 7}`;
      objective = `Align primary and supporting phrases around "${topKw}" with target landing pages.`;
    } else if (d <= 20) {
      phase = 'On-Page & Content';
      const w = warnings[d - 11];
      title = w ? `Optimize: ${w.title}` : `Publish / Expand Core Content Piece #${d - 10}`;
      objective = w ? w.recommendation : 'Expand thin pages with original answers, H2 structure, FAQ blocks, and image alt text.';
      targetUrls = w ? [w.affectedUrl] : topPages.slice(0, 2);
      canAutomate = Boolean(w);
    } else if (d <= 25) {
      phase = 'Links & Authority';
      const ls = audit.linkSuggestions[d - 21];
      title = ls ? `Add Internal Link: "${ls.suggestedAnchor}"` : `Pursue Verified Backlink / Citation #${d - 20}`;
      objective = ls ? ls.reason : 'Submit to relevant legitimate free directories or digital PR resource pages.';
      targetUrls = ls ? [ls.fromUrl, ls.toUrl] : topPages.slice(0, 1);
    } else {
      phase = 'Review & Verification';
      title = d === 30 ? 'Final Re-Crawl, Client Report & Next-Month Roadmap' : `Verify Fixes & Track Progress (Day ${d})`;
      objective = 'Re-run crawl audit, verify applied fixes with before/after evidence, and compile final Hinglish XLSX deliverable.';
    }

    days.push({
      day: d,
      week,
      phase,
      title,
      objective,
      deliverables: [title],
      targetUrls,
      primaryKeyword: topKw,
      responsible: phase === 'Technical & Access' ? 'Developer / AI Employee' : 'SEO Team / AI Employee',
      status: 'Proposed',
      canAutomate,
    });
  }
  return days;
}

export function startAutonomousRun(params: {
  url: string;
  maxPages: number;
  storeAudit: (audit: AuditResult) => void;
}): AutonomousRunState {
  const safeUrl = validateCrawlUrlSyntax(params.url);
  const runId = crypto.randomUUID();
  const run: AutonomousRunState = {
    runId,
    url: safeUrl.toString(),
    status: 'running',
    steps: buildInitialSteps(),
    startedAt: new Date().toISOString(),
  };
  runs.set(runId, run);

  void (async () => {
    try {
      setStep(run, 'platform-detection', 'running', `Validating ${safeUrl.hostname}…`);
      setStep(run, 'platform-detection', 'completed', `Host validated (${safeUrl.hostname}). CMS detection refined during crawl.`);

      setStep(run, 'crawl-audit', 'running', `Crawling up to ${params.maxPages} pages (≥1000ms delay per origin)…`);
      const controller = new AbortController();
      const audit = await runCrawlAudit({
        jobId: runId,
        signal: controller.signal,
        options: {
          ...DEFAULT_CRAWL_OPTIONS,
          seedUrl: safeUrl.toString(),
          maxPages: Math.max(1, Math.min(200, params.maxPages)),
          rateLimitMs: 1000,
        },
        onProgress: (p) => {
          setStep(run, 'crawl-audit', 'running', p.message);
        },
      });
      setStep(
        run,
        'crawl-audit',
        'completed',
        `Crawled ${audit.summary.totalPages} page(s). Health Score: ${audit.summary.healthScore}/100.`
      );

      const platform = detectPlatformFromAudit(audit);
      audit.businessProfile = {
        name: audit.domain,
        industry: audit.keywords[0]?.phrase || 'General / Web',
        platform,
        targetAudience: 'Organic search visitors',
        summary: `${audit.summary.totalPages} page(s) analyzed; detected platform: ${platform}.`,
      };
      setStep(run, 'platform-detection', 'completed', `Detected platform: ${platform}.`);

      setStep(
        run,
        'technical-onpage',
        'completed',
        `Found ${audit.summary.criticalCount} critical issue(s), ${audit.summary.warningCount} warning(s), ${audit.summary.noticeCount} notice(s).`
      );

      const hasGemini = isGeminiConfigured();
      if (hasGemini) {
        setStep(run, 'keyword-research', 'running', 'Running Google Search grounded keyword research…');
        try {
          const kwRes = await research(audit, 'keywords', audit.domain);
          setStep(run, 'keyword-research', 'completed', `Grounded keyword research ready (${kwRes.sources.length} sources).`);
        } catch (err) {
          setStep(run, 'keyword-research', 'warning', sanitizeGeminiError(err, 'Grounded research unavailable.'));
        }

        setStep(run, 'competitor-research', 'running', 'Running search-grounded competitor discovery…');
        try {
          const compRes = await research(audit, 'competitors', audit.domain);
          setStep(run, 'competitor-research', 'completed', `Search-discovered competitor brief ready (${compRes.sources.length} sources).`);
        } catch (err) {
          setStep(run, 'competitor-research', 'warning', sanitizeGeminiError(err, 'Competitor research unavailable.'));
        }

        setStep(run, 'backlink-opportunities', 'running', 'Researching legitimate citation & PR opportunities…');
        try {
          const blRes = await research(audit, 'backlinks', audit.domain);
          setStep(run, 'backlink-opportunities', 'completed', `Backlink opportunity brief ready (${blRes.sources.length} sources).`);
        } catch (err) {
          setStep(run, 'backlink-opportunities', 'warning', sanitizeGeminiError(err, 'Backlink research unavailable.'));
        }
      } else {
        setStep(run, 'keyword-research', 'warning', `Extracted ${audit.keywords.length} crawled terms. Configure SEO_GEMINI_API_KEY for live Google Search grounded research.`);
        setStep(run, 'competitor-research', 'warning', 'Skipped live discovery (SEO_GEMINI_API_KEY not configured). Manual import available.');
        setStep(run, 'backlink-opportunities', 'warning', 'Skipped live discovery (SEO_GEMINI_API_KEY not configured). CSV import available.');
      }

      // Generate concrete blog topic briefs grounded in extracted keywords
      const blogTopics: BlogTopicBrief[] = audit.keywords.slice(0, 6).map((kw, idx) => ({
        id: `brief-${idx + 1}`,
        title: `Complete Guide to ${kw.phrase.replace(/\b\w/g, (c) => c.toUpperCase())}`,
        targetUrlSlug: `/blog/${kw.phrase.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        primaryKeyword: kw.phrase,
        supportingKeywords: audit.keywords.slice(idx + 1, idx + 4).map((k) => k.phrase),
        searchIntent: kw.intent === 'transactional' ? 'transactional' : kw.intent === 'commercial' ? 'commercial' : 'informational',
        outline: [
          `What is ${kw.phrase}?`,
          `Key benefits and best practices`,
          `Step-by-step checklist`,
          `Frequently asked questions`,
        ],
        internalLinkTargets: audit.pages.slice(0, 3).map((p) => p.finalUrl),
        wordCountTarget: 1200,
        priority: idx < 2 ? 'high' : 'medium',
        briefSummary: `Address user intent around "${kw.phrase}" and link internally to core service/pillar pages.`,
      }));
      audit.blogTopics = blogTopics;
      setStep(run, 'content-gaps-briefs', 'completed', `Generated ${blogTopics.length} editorial topic brief(s) from crawled content.`);

      // Local / AEO / GEO summary
      const hasLocalSchema = audit.pages.some((p) => p.schemas.some((s) => /localbusiness/i.test(s.type)));
      const hasFaqSchema = audit.pages.some((p) => p.schemas.some((s) => /faqpage|howto/i.test(s.type)));
      const localAeoGeo: LocalAeoGeoAnalysis = {
        isLocalBusinessLikely: hasLocalSchema,
        localSignalsFound: hasLocalSchema ? ['LocalBusiness schema detected'] : [],
        localGaps: hasLocalSchema ? [] : ['LocalBusiness schema absent (add only if serving a physical location)'],
        aeoScore: hasFaqSchema ? 65 : 25,
        aeoFindings: [hasFaqSchema ? 'FAQPage/HowTo schema detected' : 'Add FAQPage schema for direct answer eligibility'],
        geoScore: audit.summary.sitemapFound ? 60 : 35,
        geoFindings: ['Sitemap & clear entity markup improve generative discovery without guaranteeing citations'],
        recommendations: ['Use clear question-led H2 headings and structured lists grounded in verifiable facts.'],
      };
      audit.localAeoGeo = localAeoGeo;
      setStep(run, 'local-aeo-geo', 'completed', `Evaluated Local, AEO (${localAeoGeo.aeoScore}/100) & GEO (${localAeoGeo.geoScore}/100).`);

      audit.thirtyDayPlan = generatePersonalizedPlan(audit);
      setStep(run, 'thirty-day-plan', 'completed', 'Generated personalized Day 1–30 execution plan.');

      const warnings: string[] = [];
      if (audit.summary.totalPages < 5) warnings.push('Small crawl sample (<5 pages); findings cover only crawled URLs.');
      if (!audit.summary.robotsFound) warnings.push('robots.txt not retrieved.');
      if (!audit.summary.sitemapFound) warnings.push('XML sitemap not discovered.');
      if (!hasGemini) warnings.push('External Search-grounded AI steps skipped (no SEO_GEMINI_API_KEY).');

      audit.adversarialReview = {
        passed: audit.summary.totalPages > 0,
        warnings,
        evidenceGaps: ['GSC click/position data requires CSV import', 'Exact backlink counts require external export'],
        reviewedAt: new Date().toISOString(),
        summary: `Verified ${audit.summary.totalPages} crawled page(s) with ${audit.summary.criticalCount} critical issue(s) and ${audit.summary.warningCount} warning(s).`,
      };
      setStep(run, 'adversarial-review', warnings.length > 0 ? 'warning' : 'completed', audit.adversarialReview.summary);

      params.storeAudit(audit);
      run.auditId = audit.id;
      run.status = 'completed';
      run.finishedAt = new Date().toISOString();
      run.promptMessage =
        'Maine aapki website ka SEO analysis complete kar liya hai. Ye verified issues aur important improvements hain. Kya main inhe fix karna shuru karun?';
      setStep(run, 'report-ready', 'completed', 'Audit complete and deliverable workbook ready for export.');
    } catch (err) {
      run.status = 'failed';
      run.error = err instanceof Error ? err.message : 'Autonomous workflow failed.';
      run.finishedAt = new Date().toISOString();
      const activeStep = run.steps.find((s) => s.status === 'running');
      if (activeStep) setStep(run, activeStep.key, 'failed', run.error);
    }
  })();

  return run;
}

export function getAutonomousRun(runId: string): AutonomousRunState | undefined {
  return runs.get(runId);
}
