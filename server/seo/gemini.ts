import { GoogleGenAI } from '@google/genai';
import type { AuditResult, PatchProposal, SpecialistRole } from '../../shared/types.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.SEO_GEMINI_API_KEY?.trim());
}

export function sanitizeGeminiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  const key = process.env.SEO_GEMINI_API_KEY?.trim();
  const cleaned = key && raw.includes(key) ? raw.replaceAll(key, '[REDACTED]') : raw;
  return cleaned.replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED]');
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.SEO_GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'SEO_GEMINI_API_KEY is not configured on the server. Add SEO_GEMINI_API_KEY in Settings > Secrets to use Gemini AI features.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function testGeminiConnection(): Promise<{ ok: boolean; model: string; responsePreview: string }> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    input: 'Reply with the single word: OK',
    generation_config: { thinking_level: 'minimal' },
    store: false,
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini API responded without output text.');
  }
  return {
    ok: true,
    model: DEFAULT_GEMINI_MODEL,
    responsePreview: text.slice(0, 60),
  };
}

export const SPECIALIST_META: Record<
  SpecialistRole,
  { title: string; focus: string; shortLabel: string }
> = {
  technical: {
    title: 'Technical SEO Specialist',
    shortLabel: 'Technical',
    focus: 'Crawlability, indexation, HTTP statuses, redirect chains, canonicals, robots.txt, sitemaps, and server latency.',
  },
  keywords: {
    title: 'Keyword Strategy Specialist',
    shortLabel: 'Keywords',
    focus: 'Search intent alignment, topic coverage, keyword cannibalization, and high-opportunity content themes based on crawled terms.',
  },
  onpage: {
    title: 'On-Page Optimization Specialist',
    shortLabel: 'On-Page',
    focus: 'Title tags, meta descriptions, H1/H2 structure, image alt text, Open Graph metadata, and CTR optimization.',
  },
  content: {
    title: 'Content Strategy Specialist',
    shortLabel: 'Content',
    focus: 'Thin content remediation, E-E-A-T signals, topic cluster depth, duplicate content consolidation, and editorial briefs.',
  },
  competitors: {
    title: 'Competitive Positioning Specialist',
    shortLabel: 'Competitors',
    focus: 'Information architecture strengths/gaps, positioning angles, and prioritized differentiators grounded in audit evidence.',
  },
  schema: {
    title: 'Structured Data Specialist',
    shortLabel: 'Schema',
    focus: 'JSON-LD validation, rich result eligibility, Organization vs LocalBusiness accuracy, Article/Product/FAQ markup.',
  },
  'internal-links': {
    title: 'Internal Linking Architect',
    shortLabel: 'Internal Links',
    focus: 'Orphan page recovery, pillar-to-spoke link equity flow, anchor text improvements, and crawl depth reduction.',
  },
  'quality-reviewer': {
    title: 'Executive QA & Priority Reviewer',
    shortLabel: 'QA Reviewer',
    focus: 'Synthesize cross-specialist priorities, separate high-impact fixes from low-value notices, and flag evidence gaps.',
  },
};

function buildEvidencePack(audit: AuditResult): { text: string; count: number } {
  const topIssues = audit.issues
    .filter((i) => i.severity !== 'notice')
    .slice(0, 40)
    .map(
      (i) =>
        `[${i.severity.toUpperCase()}] (${i.category}) ${i.title} | URL: ${i.affectedUrl} | Evidence: ${i.evidence}`
    );

  const samplePages = audit.pages.slice(0, 30).map(
    (p) =>
      `${p.finalUrl} | status=${p.status} indexable=${p.indexable} words=${p.wordCount} ttfb=${p.responseTimeMs}ms title="${p.title.slice(0, 70)}" h1="${(p.h1[0] ?? '').slice(0, 60)}" inbound=${p.inboundLinksCount} schema=${p.schemas.map((s) => s.type).join(',') || 'none'}`
  );

  const topKeywords = audit.keywords
    .slice(0, 20)
    .map((k) => `${k.phrase} (freq=${k.frequency}, pages=${k.pagesCount}, intent=${k.intent})`);

  const clusterLines = audit.clusters
    .slice(0, 8)
    .map((c) => `${c.label}: pillar=${c.pillarUrl}, pages=${c.pages.length}, avgWords=${c.avgWordCount}, linkCoverage=${c.internalLinkCoverage}%`);

  const evidenceCount = topIssues.length + samplePages.length + topKeywords.length + clusterLines.length;

  const text = [
    `DOMAIN: ${audit.domain} (${audit.mode} audit)`,
    `SUMMARY: Health=${audit.summary.healthScore}/100 | Tech=${audit.summary.technicalScore} | OnPage=${audit.summary.onPageScore} | Content=${audit.summary.contentScore} | Schema=${audit.summary.schemaScore}`,
    `CRAWL STATS: totalPages=${audit.summary.totalPages}, indexable=${audit.summary.indexablePages}, broken=${audit.summary.brokenPages}, redirects=${audit.summary.redirectPages}, orphans=${audit.summary.orphanPages}, critical=${audit.summary.criticalCount}, warnings=${audit.summary.warningCount}, notices=${audit.summary.noticeCount}, robotsFound=${audit.summary.robotsFound}, sitemapFound=${audit.summary.sitemapFound} (${audit.summary.sitemapUrlCount} URLs)`,
    '',
    'TOP ACTIONABLE ISSUES (notices excluded):',
    ...(topIssues.length ? topIssues : ['None detected in crawl.']),
    '',
    'SAMPLED PAGES:',
    ...samplePages,
    '',
    'EXTRACTED KEYWORDS (no external search volume data):',
    ...(topKeywords.length ? topKeywords : ['None extracted.']),
    '',
    'TOPIC CLUSTERS:',
    ...(clusterLines.length ? clusterLines : ['None formed.']),
  ].join('\n');

  return { text, count: evidenceCount };
}

export async function runSpecialistWorkflow(
  audit: AuditResult,
  role: SpecialistRole,
  externalContextSummary?: string
): Promise<{ content: string; evidenceUsedCount: number; model: string }> {
  const ai = getGeminiClient();
  const meta = SPECIALIST_META[role];
  const evidence = buildEvidencePack(audit);

  const systemInstruction = `You are the ${meta.title} inside Autonomous SEO Employee Pro.
Focus area: ${meta.focus}
Rules:
- Ground EVERY claim strictly in the provided crawl evidence. Never invent traffic, exact SERP rankings, Domain Authority, or backlink counts.
- Clearly distinguish verified crawl findings from hypotheses or items requiring external tools (GSC, GA4, CrUX, etc.).
- Output crisp Markdown with sections: ## Executive Diagnosis, ## Prioritized Recommendations (with exact affected URLs), ## Quick Wins (next 7 days), and ## Evidence Gaps / Next Checks.`;

  const input = [
    `Analyze the following SEO audit evidence for ${audit.domain}:`,
    '',
    evidence.text,
    externalContextSummary ? `\nADDITIONAL USER/TOOL CONTEXT:\n${externalContextSummary}` : '',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    system_instruction: systemInstruction,
    input,
    store: false,
  });

  const content = interaction.output_text?.trim();
  if (!content) {
    throw new Error('Gemini returned an empty specialist analysis.');
  }

  return {
    content,
    evidenceUsedCount: evidence.count,
    model: DEFAULT_GEMINI_MODEL,
  };
}

export async function runSeoAssistantChat(params: {
  audit: AuditResult | null;
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ answer: string; model: string }> {
  const ai = getGeminiClient();
  const evidence = params.audit ? buildEvidencePack(params.audit).text : 'No audit loaded yet.';

  const systemInstruction = `You are the Autonomous SEO Employee Pro assistant.
Answer concisely and practically in Markdown, referencing exact URLs and metrics from the provided audit evidence pack when available.
Never fabricate rankings, search volume, backlink counts, or tool results. If no audit is loaded, guide the user to run a live crawl or import offline HTML.`;

  const historyLines = params.history
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const input = [
    `CURRENT AUDIT EVIDENCE:\n${evidence}`,
    historyLines ? `\nCONVERSATION HISTORY:\n${historyLines}` : '',
    `\nUSER QUESTION:\n${params.question}`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    system_instruction: systemInstruction,
    input,
    store: false,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('Gemini returned an empty chat reply.');
  }

  return { answer, model: DEFAULT_GEMINI_MODEL };
}

export async function generatePatchProposal(params: {
  audit: AuditResult;
  affectedUrl: string;
  issue: string;
  recommendedFix: string;
  platform: 'html' | 'wordpress';
}): Promise<PatchProposal> {
  const ai = getGeminiClient();
  const page = params.audit.pages.find(
    (p) => p.finalUrl === params.affectedUrl || p.url === params.affectedUrl
  );

  const pageContext = page
    ? `Title: "${page.title}"\nMeta Description: "${page.metaDescription}"\nCanonical: "${page.canonical}"\nH1: ${JSON.stringify(page.h1)}\nMeta Robots: "${page.metaRobots}"\nSchemas: ${page.schemas.map((s) => s.type).join(', ') || 'None'}\nWord Count: ${page.wordCount}`
    : 'Exact page snapshot not found in audit; propose a clean template snippet.';

  const interaction = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    system_instruction:
      'You produce read-only SEO patch proposals for manual human review and approval. Never claim changes were deployed to a live site. Return strictly valid JSON matching the schema.',
    input: `Create a safe ${params.platform.toUpperCase()} patch proposal for:
URL: ${params.affectedUrl}
Issue: ${params.issue}
Recommended Fix: ${params.recommendedFix}

Page Snapshot:
${pageContext}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          beforeSnippet: { type: 'string' },
          afterSnippet: { type: 'string' },
          instructions: {
            type: 'array',
            items: { type: 'string' },
          },
          riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
        required: ['summary', 'beforeSnippet', 'afterSnippet', 'instructions', 'riskLevel'],
      },
    },
    store: false,
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Gemini returned an empty patch proposal.');
  }

  const parsed = JSON.parse(raw) as {
    summary: string;
    beforeSnippet: string;
    afterSnippet: string;
    instructions: string[];
    riskLevel: 'low' | 'medium' | 'high';
  };

  return {
    platform: params.platform,
    affectedUrl: params.affectedUrl,
    issue: params.issue,
    summary: parsed.summary,
    beforeSnippet: parsed.beforeSnippet,
    afterSnippet: parsed.afterSnippet,
    instructions: parsed.instructions,
    riskLevel: parsed.riskLevel,
    readOnlyNotice:
      'Read-only proposal only. Review carefully and apply manually after testing in staging.',
    model: DEFAULT_GEMINI_MODEL,
    generatedAt: new Date().toISOString(),
  };
}
