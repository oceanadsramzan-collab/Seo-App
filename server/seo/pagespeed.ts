import crypto from 'crypto';
import type { PageSpeedMetric } from '../../shared/types.ts';
import { validateCrawlUrlSyntax } from './security.ts';

function toScore(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 100) : null;
}

function toNum(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function parseLighthouseOrPsiJson(
  payload: Record<string, unknown>,
  fallbackUrl = '',
  source: PageSpeedMetric['source'] = 'uploaded-json',
  strategy: 'mobile' | 'desktop' = 'mobile'
): PageSpeedMetric {
  const lh = (payload.lighthouseResult as Record<string, unknown> | undefined) ?? payload;
  const categories = (lh.categories as Record<string, Record<string, unknown>> | undefined) ?? {};
  const audits = (lh.audits as Record<string, Record<string, unknown>> | undefined) ?? {};
  const loadingExp = (payload.loadingExperience as Record<string, Record<string, Record<string, unknown>>> | undefined)?.metrics ?? {};

  const finalUrl = String(lh.finalUrl ?? lh.requestedUrl ?? payload.id ?? fallbackUrl ?? '');

  const opportunities: PageSpeedMetric['opportunities'] = [];
  const diagnostics: PageSpeedMetric['diagnostics'] = [];

  for (const [id, audit] of Object.entries(audits)) {
    if (!audit || typeof audit !== 'object') continue;
    const score = toNum(audit.score);
    const details = audit.details as Record<string, unknown> | undefined;
    if (details?.type === 'opportunity' && score !== null && score < 0.9) {
      opportunities.push({
        id,
        title: String(audit.title ?? id),
        description: String(audit.description ?? ''),
        savingsMs: toNum(details.overallSavingsMs) ?? undefined,
        savingsBytes: toNum(details.overallSavingsBytes) ?? undefined,
        score,
      });
    } else if (details?.type === 'table' && score !== null && score < 0.9) {
      diagnostics.push({
        id,
        title: String(audit.title ?? id),
        displayValue: typeof audit.displayValue === 'string' ? audit.displayValue : undefined,
      });
    }
  }

  opportunities.sort((a, b) => (b.savingsMs ?? 0) - (a.savingsMs ?? 0));

  const fieldLcp = toNum(loadingExp.LARGEST_CONTENTFUL_PAINT_MS?.percentile);
  const fieldCls = toNum(loadingExp.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile);
  const fieldInp = toNum(loadingExp.INTERACTION_TO_NEXT_PAINT?.percentile);

  return {
    id: crypto.randomUUID(),
    url: finalUrl,
    strategy,
    source,
    fetchedAt: new Date().toISOString(),
    performanceScore: toScore(categories.performance?.score),
    seoScore: toScore(categories.seo?.score),
    accessibilityScore: toScore(categories.accessibility?.score),
    bestPracticesScore: toScore(categories['best-practices']?.score),
    lcpMs: fieldLcp ?? (toNum(audits['largest-contentful-paint']?.numericValue) ? Math.round(toNum(audits['largest-contentful-paint']?.numericValue)!) : null),
    cls: fieldCls !== null ? Number((fieldCls / 100).toFixed(3)) : (toNum(audits['cumulative-layout-shift']?.numericValue) !== null ? Number(toNum(audits['cumulative-layout-shift']?.numericValue)!.toFixed(3)) : null),
    inpMs: fieldInp ?? (toNum(audits['interaction-to-next-paint']?.numericValue) ? Math.round(toNum(audits['interaction-to-next-paint']?.numericValue)!) : null),
    fcpMs: toNum(audits['first-contentful-paint']?.numericValue) ? Math.round(toNum(audits['first-contentful-paint']?.numericValue)!) : null,
    ttfbMs: toNum(audits['server-response-time']?.numericValue) ? Math.round(toNum(audits['server-response-time']?.numericValue)!) : null,
    tbtMs: toNum(audits['total-blocking-time']?.numericValue) ? Math.round(toNum(audits['total-blocking-time']?.numericValue)!) : null,
    opportunities: opportunities.slice(0, 12),
    diagnostics: diagnostics.slice(0, 10),
  };
}

export async function fetchPageSpeedInsights(
  rawUrl: string,
  strategy: 'mobile' | 'desktop' = 'mobile'
): Promise<PageSpeedMetric> {
  const safeUrl = validateCrawlUrlSyntax(rawUrl);
  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', safeUrl.toString());
  endpoint.searchParams.set('strategy', strategy);
  endpoint.searchParams.append('category', 'performance');
  endpoint.searchParams.append('category', 'seo');
  endpoint.searchParams.append('category', 'accessibility');
  endpoint.searchParams.append('category', 'best-practices');

  const key = process.env.PAGESPEED_API_KEY?.trim();
  if (key) {
    endpoint.searchParams.set('key', key);
  }

  const res = await fetch(endpoint.toString(), {
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `PageSpeed Insights returned HTTP ${res.status}.`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed.error?.message) msg = parsed.error.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const data = (await res.json()) as Record<string, unknown>;
  return parseLighthouseOrPsiJson(data, safeUrl.toString(), 'pagespeed-api', strategy);
}
