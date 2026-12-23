import type { AuditResult, ResearchResult } from '../../shared/types.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './gemini.ts';

function resolveResearchModel(): string {
  const configured = process.env.SEO_RESEARCH_MODEL?.trim();
  if (!configured) return DEFAULT_GEMINI_MODEL;
  // Guard against deprecated model strings accidentally left in env
  if (/^gemini-(1\.5|2\.0|pro$)/i.test(configured)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return configured;
}

export async function research(
  audit: AuditResult,
  kind: 'keywords' | 'competitors' | 'backlinks' | 'plan',
  target = ''
): Promise<ResearchResult> {
  const ai = getGeminiClient();
  const model = resolveResearchModel();

  const topTerms = audit.keywords
    .slice(0, 12)
    .map((k) => k.phrase)
    .join(', ');

  const focusTarget = target.trim() || topTerms || audit.domain;

  const prompts: Record<typeof kind, string> = {
    keywords: `Conduct web-grounded keyword and search-intent research for domain "${audit.domain}" focusing on: ${focusTarget}.
Existing crawled site themes: ${topTerms || 'not available'}.
Organize into: 1) High-intent topic opportunities, 2) Question/FAQ keywords, 3) Comparison & commercial terms, 4) Content gaps vs current crawled site.
Do NOT invent search volume, CPC, or exact keyword difficulty numbers.`,
    competitors: `Identify and analyze likely organic search competitors for "${audit.domain}" in the space of: ${focusTarget}.
Summarize positioning, content formats, page architecture patterns, and actionable differentiation angles for ${audit.domain}.
Do NOT invent exact SERP rank positions or traffic estimates.`,
    backlinks: `Research publicly visible brand mentions, directories, industry publications, digital PR angles, and linkable-asset opportunities relevant to "${audit.domain}" (focus: ${focusTarget}).
Do NOT claim access to a backlink index or fabricate DA/DR/referring-domain counts.`,
    plan: `Build a practical 90-day SEO execution plan for "${audit.domain}" based on:
- Health Score: ${audit.summary.healthScore}/100 (Critical: ${audit.summary.criticalCount}, Warnings: ${audit.summary.warningCount}, Orphans: ${audit.summary.orphanPages})
- Top extracted themes: ${topTerms || 'general'}
- Target focus: ${focusTarget}
Break into Month 1 (Technical & Quick Wins), Month 2 (On-Page & Internal Linking), and Month 3 (Content & Authority). Cite real web context where helpful and do not fabricate metrics.`,
  };

  const interaction = await ai.interactions.create({
    model,
    system_instruction:
      'You are an evidence-driven SEO researcher using live Google Search grounding. Always be transparent about limits: you do not have exact SERP rank trackers, search volume databases, or private backlink crawlers. Format clearly in Markdown.',
    input: prompts[kind],
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const content = interaction.output_text?.trim();
  if (!content) {
    throw new Error('Grounded research returned an empty response.');
  }

  const sourcesByUrl = new Map<string, { url: string; title?: string }>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !sourcesByUrl.has(ann.url)) {
              sourcesByUrl.set(ann.url, { url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }

  return {
    kind,
    target: focusTarget,
    model,
    generatedAt: new Date().toISOString(),
    content,
    sources: Array.from(sourcesByUrl.values()).slice(0, 15),
    caveat:
      'Generated with Google Search grounding. No exact SERP positions, search volume numbers, or private backlink database metrics are provided; verify findings independently.',
  };
}
