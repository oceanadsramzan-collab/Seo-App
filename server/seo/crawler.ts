import * as cheerio from 'cheerio';
import crypto from 'crypto';
import type {
  AuditResult,
  CrawlOptions,
  CrawlProgress,
  CrawledPage,
  LinkEdge,
} from '../../shared/types.ts';
import { analyzeHtmlPage, postProcessAuditGraph } from './analyzer.ts';
import { assertSafeRemoteHost, isLikelyAssetUrl, isSameSite, normalizeUrl } from './security.ts';

export const DEFAULT_CRAWL_OPTIONS: CrawlOptions = {
  seedUrl: '',
  maxPages: 30,
  rateLimitMs: 1000,
  timeoutMs: 12000,
  respectRobots: true,
  checkExternalLinks: false,
  stripTrackingParams: true,
};

const USER_AGENT = 'AutonomousSEOEmployeePro/1.0 (+read-only audit crawler)';

interface RobotsRules {
  disallow: string[];
  allow: string[];
  sitemaps: string[];
}

function parseRobotsTxt(text: string): RobotsRules {
  const disallow: string[] = [];
  const allow: string[] = [];
  const sitemaps: string[] = [];
  let inStarGroup = false;
  let seenDirectiveInGroup = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();

    if (key === 'sitemap' && val) {
      sitemaps.push(val);
      continue;
    }
    if (key === 'user-agent') {
      if (seenDirectiveInGroup) {
        inStarGroup = false;
        seenDirectiveInGroup = false;
      }
      if (val === '*') inStarGroup = true;
      continue;
    }
    if (inStarGroup) {
      seenDirectiveInGroup = true;
      if (key === 'disallow' && val) disallow.push(val);
      if (key === 'allow' && val) allow.push(val);
    }
  }
  return { disallow, allow, sitemaps };
}

function isDisallowedByRobots(urlPath: string, rules: RobotsRules): boolean {
  let matchedAllow = -1;
  let matchedDisallow = -1;

  for (const pattern of rules.allow) {
    if (urlPath.startsWith(pattern) && pattern.length > matchedAllow) {
      matchedAllow = pattern.length;
    }
  }
  for (const pattern of rules.disallow) {
    if (urlPath.startsWith(pattern) && pattern.length > matchedDisallow) {
      matchedDisallow = pattern.length;
    }
  }
  return matchedDisallow > matchedAllow;
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Crawl cancelled'));
      },
      { once: true }
    );
  });
}

async function safeFetchWithRedirects(
  startUrl: string,
  timeoutMs: number,
  signal?: AbortSignal,
  maxHops = 5
): Promise<{
  finalUrl: string;
  status: number;
  redirectChain: string[];
  contentType: string;
  body: string;
  xRobotsTag: string;
  responseTimeMs: number;
  sizeBytes: number;
}> {
  const chain: string[] = [];
  let current = startUrl;
  const started = Date.now();

  for (let hop = 0; hop <= maxHops; hop++) {
    const urlObj = new URL(current);
    await assertSafeRemoteHost(urlObj);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const res = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (location) {
          chain.push(current);
          current = new URL(location, urlObj).toString();
          continue;
        }
      }

      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      const xRobotsTag = res.headers.get('x-robots-tag') ?? '';
      let body = '';
      let sizeBytes = 0;

      if (contentType.includes('html') || contentType.includes('xml') || contentType.includes('text')) {
        const buf = await res.arrayBuffer();
        const maxBytes = 3_000_000;
        const sliced = buf.byteLength > maxBytes ? buf.slice(0, maxBytes) : buf;
        sizeBytes = buf.byteLength;
        body = new TextDecoder('utf-8', { fatal: false }).decode(sliced);
      }

      return {
        finalUrl: current,
        status: res.status,
        redirectChain: chain,
        contentType,
        body,
        xRobotsTag,
        responseTimeMs: Date.now() - started,
        sizeBytes,
      };
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  return {
    finalUrl: current,
    status: 310,
    redirectChain: chain,
    contentType: '',
    body: '',
    xRobotsTag: '',
    responseTimeMs: Date.now() - started,
    sizeBytes: 0,
  };
}

async function discoverSitemaps(
  origin: string,
  hintedSitemaps: string[],
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ found: boolean; urls: string[] }> {
  const candidates = Array.from(new Set([...hintedSitemaps, `${origin}/sitemap.xml`])).slice(0, 4);
  const discovered = new Set<string>();
  let found = false;

  for (const smUrl of candidates) {
    if (signal?.aborted) break;
    try {
      const res = await safeFetchWithRedirects(smUrl, Math.min(timeoutMs, 8000), signal, 3);
      if (res.status >= 200 && res.status < 300 && res.body.includes('<')) {
        found = true;
        const $ = cheerio.load(res.body, { xmlMode: true });
        $('url > loc').each((_, el) => {
          const loc = $(el).text().trim();
          if (loc) discovered.add(loc);
        });
        // Check one level of sitemap index
        const childSitemaps = $('sitemap > loc')
          .map((_, el) => $(el).text().trim())
          .get()
          .slice(0, 3);
        for (const child of childSitemaps) {
          if (signal?.aborted || discovered.size >= 500) break;
          try {
            const childRes = await safeFetchWithRedirects(child, Math.min(timeoutMs, 7000), signal, 2);
            if (childRes.status >= 200 && childRes.status < 300) {
              const $c = cheerio.load(childRes.body, { xmlMode: true });
              $c('url > loc').each((_, el) => {
                const loc = $c(el).text().trim();
                if (loc) discovered.add(loc);
              });
            }
          } catch {
            // ignore inaccessible child sitemap
          }
        }
      }
    } catch {
      // sitemap unavailable
    }
    if (discovered.size >= 500) break;
  }

  return { found, urls: Array.from(discovered).slice(0, 500) };
}

export async function runCrawlAudit(params: {
  jobId: string;
  options: CrawlOptions;
  signal: AbortSignal;
  onProgress: (progress: CrawlProgress) => void;
}): Promise<AuditResult> {
  const { jobId, options, signal, onProgress } = params;
  const seedParsed = new URL(options.seedUrl);
  const seedNorm = normalizeUrl(seedParsed.toString(), options.stripTrackingParams) ?? seedParsed.toString();
  const origin = seedParsed.origin;
  const startedAt = new Date().toISOString();

  const updateProgress = (partial: Partial<CrawlProgress>): CrawlProgress => {
    const p: CrawlProgress = {
      jobId,
      status: 'running',
      phase: 'init',
      message: '',
      discoveredCount: 1,
      crawledCount: 0,
      errorCount: 0,
      maxPages: options.maxPages,
      startedAt,
      ...partial,
    };
    onProgress(p);
    return p;
  };

  let robotsTxt = '';
  let robotsFound = false;
  let robotsRules: RobotsRules = { disallow: [], allow: [], sitemaps: [] };

  updateProgress({ phase: 'robots', message: `Fetching robots.txt for ${seedParsed.hostname}…` });
  try {
    const r = await safeFetchWithRedirects(`${origin}/robots.txt`, Math.min(options.timeoutMs, 7000), signal, 2);
    if (r.status >= 200 && r.status < 300 && r.body.length > 0 && !r.contentType.includes('html')) {
      robotsFound = true;
      robotsTxt = r.body.slice(0, 50_000);
      robotsRules = parseRobotsTxt(robotsTxt);
    }
  } catch {
    // robots.txt unreachable or missing
  }

  updateProgress({ phase: 'sitemap', message: `Discovering XML sitemaps…` });
  const sitemapData = await discoverSitemaps(origin, robotsRules.sitemaps, options.timeoutMs, signal);

  const visited = new Set<string>();
  const queue: Array<{ url: string; depth: number }> = [{ url: seedNorm, depth: 0 }];
  const enqueued = new Set<string>([seedNorm]);

  for (const smUrl of sitemapData.urls) {
    try {
      const u = new URL(smUrl);
      if (!isSameSite(seedParsed, u) || isLikelyAssetUrl(u)) continue;
      const norm = normalizeUrl(u.toString(), options.stripTrackingParams);
      if (norm && !enqueued.has(norm) && enqueued.size < Math.max(options.maxPages * 3, 150)) {
        enqueued.add(norm);
        queue.push({ url: norm, depth: 1 });
      }
    } catch {
      // skip invalid sitemap URL
    }
  }

  const pages: CrawledPage[] = [];
  const allLinks: LinkEdge[] = [];
  let errorCount = 0;

  while (queue.length > 0 && pages.length < options.maxPages) {
    if (signal.aborted) break;
    const next = queue.shift()!;
    if (visited.has(next.url)) continue;
    visited.add(next.url);

    let urlObj: URL;
    try {
      urlObj = new URL(next.url);
    } catch {
      continue;
    }

    const robotsBlocked = options.respectRobots && robotsFound && isDisallowedByRobots(urlObj.pathname, robotsRules);

    updateProgress({
      phase: 'crawling',
      currentUrl: next.url,
      discoveredCount: enqueued.size,
      crawledCount: pages.length,
      errorCount,
      message: `Crawling (${pages.length + 1}/${options.maxPages}): ${urlObj.pathname || '/'}`,
    });

    if (robotsBlocked) {
      const { page } = analyzeHtmlPage({
        url: next.url,
        finalUrl: next.url,
        status: 200,
        redirectChain: [],
        contentType: 'text/html',
        responseTimeMs: 0,
        sizeBytes: 0,
        depth: next.depth,
        html: '',
        robotsBlocked: true,
        stripTrackingParams: options.stripTrackingParams,
      });
      pages.push(page);
      continue;
    }

    try {
      const res = await safeFetchWithRedirects(next.url, options.timeoutMs, signal);
      if (res.status >= 400) errorCount++;

      const finalNorm = normalizeUrl(res.finalUrl, options.stripTrackingParams) ?? res.finalUrl;
      const { page, discoveredLinks } = analyzeHtmlPage({
        url: next.url,
        finalUrl: finalNorm,
        status: res.status,
        redirectChain: res.redirectChain,
        contentType: res.contentType,
        responseTimeMs: res.responseTimeMs,
        sizeBytes: res.sizeBytes,
        depth: next.depth,
        html: res.contentType.includes('html') ? res.body : '',
        xRobotsTag: res.xRobotsTag,
        stripTrackingParams: options.stripTrackingParams,
      });

      pages.push(page);
      visited.add(finalNorm);
      allLinks.push(...discoveredLinks);

      for (const edge of discoveredLinks) {
        if (edge.isExternal) continue;
        try {
          const targetObj = new URL(edge.to);
          if (isLikelyAssetUrl(targetObj) || !isSameSite(seedParsed, targetObj)) continue;
          if (!visited.has(edge.to) && !enqueued.has(edge.to) && enqueued.size < Math.max(options.maxPages * 4, 250)) {
            enqueued.add(edge.to);
            queue.push({ url: edge.to, depth: next.depth + 1 });
          }
        } catch {
          // ignore
        }
      }
    } catch (err) {
      errorCount++;
      if (signal.aborted) break;
      const { page } = analyzeHtmlPage({
        url: next.url,
        finalUrl: next.url,
        status: 0,
        redirectChain: [],
        contentType: '',
        responseTimeMs: options.timeoutMs,
        sizeBytes: 0,
        depth: next.depth,
        html: '',
        stripTrackingParams: options.stripTrackingParams,
      });
      page.issues.push({
        id: `FETCH_ERR-${crypto.randomUUID().slice(0, 8)}`,
        code: 'FETCH_ERROR',
        severity: 'critical',
        category: 'technical',
        title: 'Failed to fetch URL',
        description: err instanceof Error ? err.message : 'Network error during crawl.',
        affectedUrl: next.url,
        evidence: err instanceof Error ? err.message : 'Unknown error',
        recommendation: 'Verify DNS, TLS certificate, firewall rules, and server availability.',
        impactScore: 10,
        effort: 'medium',
      });
      pages.push(page);
    }

    if (queue.length > 0 && pages.length < options.maxPages) {
      try {
        await sleep(Math.max(1000, options.rateLimitMs), signal);
      } catch {
        break;
      }
    }
  }

  // Optional external link check (capped to 25 unique external URLs)
  let externalLinksChecked: AuditResult['externalLinksChecked'];
  if (options.checkExternalLinks && !signal.aborted) {
    const extMap = new Map<string, Set<string>>();
    for (const edge of allLinks) {
      if (!edge.isExternal) continue;
      const sources = extMap.get(edge.to) ?? new Set<string>();
      sources.add(edge.from);
      extMap.set(edge.to, sources);
    }
    const entries = Array.from(extMap.entries()).slice(0, 25);
    externalLinksChecked = [];
    for (const [extUrl, sources] of entries) {
      if (signal.aborted) break;
      try {
        await assertSafeRemoteHost(new URL(extUrl));
        const res = await fetch(extUrl, {
          method: 'HEAD',
          redirect: 'follow',
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(6000),
        });
        externalLinksChecked.push({
          url: extUrl,
          status: res.status,
          sourcePages: Array.from(sources).slice(0, 5),
        });
      } catch (err) {
        externalLinksChecked.push({
          url: extUrl,
          status: 0,
          error: err instanceof Error ? err.message : 'Check failed',
          sourcePages: Array.from(sources).slice(0, 5),
        });
      }
    }
  }

  updateProgress({
    phase: 'analyzing',
    discoveredCount: enqueued.size,
    crawledCount: pages.length,
    errorCount,
    message: `Analyzing ${pages.length} crawled pages, clusters, and internal links…`,
  });

  const processed = postProcessAuditGraph(
    pages,
    allLinks,
    robotsFound,
    sitemapData.found,
    sitemapData.urls.length
  );

  const finalStatus = signal.aborted ? 'cancelled' : 'completed';
  const finalProgress = updateProgress({
    status: finalStatus,
    phase: 'done',
    discoveredCount: enqueued.size,
    crawledCount: processed.pages.length,
    errorCount,
    finishedAt: new Date().toISOString(),
    message: signal.aborted
      ? `Crawl cancelled after ${processed.pages.length} pages.`
      : `Completed audit of ${processed.pages.length} pages (Health Score: ${processed.summary.healthScore}/100).`,
  });

  return {
    id: crypto.randomUUID(),
    domain: seedParsed.hostname,
    seedUrl: seedNorm,
    mode: 'live',
    createdAt: new Date().toISOString(),
    progress: finalProgress,
    summary: processed.summary,
    robotsTxt: robotsTxt || undefined,
    sitemapUrls: sitemapData.urls,
    pages: processed.pages,
    issues: processed.allIssues,
    links: allLinks.slice(0, 5000),
    duplicates: processed.duplicates,
    keywords: processed.keywords,
    clusters: processed.clusters,
    linkSuggestions: processed.linkSuggestions,
    externalLinksChecked,
    specialistNotes: {},
  };
}

export function runOfflineHtmlAudit(input: {
  domain: string;
  documents: Array<{ url: string; html: string; status?: number; contentType?: string }>;
}): AuditResult {
  const cleanDomain = input.domain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim() || 'imported-site.local';
  const seedUrl = `https://${cleanDomain}/`;
  const pages: CrawledPage[] = [];
  const allLinks: LinkEdge[] = [];

  for (let idx = 0; idx < input.documents.length; idx++) {
    const doc = input.documents[idx];
    let fullUrl = doc.url.trim();
    if (!/^https?:\/\//i.test(fullUrl)) {
      fullUrl = `https://${cleanDomain}${fullUrl.startsWith('/') ? '' : '/'}${fullUrl}`;
    }
    const { page, discoveredLinks } = analyzeHtmlPage({
      url: fullUrl,
      finalUrl: fullUrl,
      status: doc.status ?? 200,
      redirectChain: [],
      contentType: doc.contentType ?? 'text/html; charset=utf-8',
      responseTimeMs: 0,
      sizeBytes: Buffer.byteLength(doc.html, 'utf-8'),
      depth: idx === 0 ? 0 : 1,
      html: doc.html,
      stripTrackingParams: true,
      keepRawHtml: true,
    });
    pages.push(page);
    allLinks.push(...discoveredLinks);
  }

  const processed = postProcessAuditGraph(pages, allLinks, false, false, 0);
  const now = new Date().toISOString();

  return {
    id: crypto.randomUUID(),
    domain: cleanDomain,
    seedUrl,
    mode: 'offline-html',
    createdAt: now,
    progress: {
      jobId: crypto.randomUUID(),
      status: 'completed',
      phase: 'done',
      message: `Analyzed ${processed.pages.length} imported HTML document(s).`,
      discoveredCount: processed.pages.length,
      crawledCount: processed.pages.length,
      errorCount: 0,
      maxPages: processed.pages.length,
      startedAt: now,
      finishedAt: now,
    },
    summary: processed.summary,
    sitemapUrls: [],
    pages: processed.pages,
    issues: processed.allIssues,
    links: allLinks.slice(0, 5000),
    duplicates: processed.duplicates,
    keywords: processed.keywords,
    clusters: processed.clusters,
    linkSuggestions: processed.linkSuggestions,
    specialistNotes: {},
  };
}
