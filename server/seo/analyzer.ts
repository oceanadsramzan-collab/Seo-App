import * as cheerio from 'cheerio';
import crypto from 'crypto';
import type {
  AuditSummary,
  CrawledPage,
  DuplicateGroup,
  InternalLinkSuggestion,
  KeywordOpportunity,
  LinkEdge,
  RegressionDiff,
  SchemaItem,
  SeoIssue,
  TopicCluster,
} from '../../shared/types.ts';
import { isSameSite, normalizeUrl } from './security.ts';

const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'all', 'also', 'always', 'among', 'and', 'any',
  'are', 'around', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'can',
  'click', 'come', 'cookie', 'cookies', 'copyright', 'could', 'did', 'does', 'doing', 'done',
  'down', 'during', 'each', 'even', 'every', 'few', 'find', 'first', 'for', 'from', 'get', 'give',
  'good', 'great', 'had', 'has', 'have', 'having', 'help', 'here', 'high', 'home', 'how', 'into',
  'its', 'just', 'know', 'like', 'login', 'make', 'many', 'may', 'menu', 'more', 'most', 'much',
  'must', 'need', 'new', 'next', 'not', 'now', 'off', 'one', 'only', 'other', 'our', 'out', 'over',
  'own', 'page', 'pages', 'policy', 'privacy', 'read', 'reserved', 'right', 'rights', 'same', 'see',
  'should', 'show', 'sign', 'since', 'site', 'some', 'such', 'take', 'terms', 'than', 'that', 'the',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'time', 'too',
  'under', 'until', 'use', 'used', 'using', 'very', 'view', 'want', 'was', 'way', 'well', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'will', 'with', 'within', 'without', 'work',
  'would', 'you', 'your', 'https', 'http', 'www', 'com', 'org', 'net',
]);

const COMMERCIAL_HINTS = /\b(best|top|compare|vs|review|reviews|pricing|price|cost|service|services|agency|software|tool|tools|platform|solution|solutions|hire|enterprise)\b/i;
const TRANSACTIONAL_HINTS = /\b(buy|order|book|quote|free trial|demo|signup|sign up|download|purchase|shop|discount|deal|checkout|consult|consultation)\b/i;
const NAVIGATIONAL_HINTS = /\b(login|sign in|dashboard|portal|contact|about us|careers|support|docs|documentation)\b/i;

function makeIssue(
  pageUrl: string,
  code: string,
  severity: SeoIssue['severity'],
  category: SeoIssue['category'],
  title: string,
  description: string,
  evidence: string,
  recommendation: string,
  impactScore: number,
  effort: SeoIssue['effort']
): SeoIssue {
  const hash = crypto.createHash('sha1').update(`${code}|${pageUrl}`).digest('hex').slice(0, 10);
  return {
    id: `${code}-${hash}`,
    code,
    severity,
    category,
    title,
    description,
    affectedUrl: pageUrl,
    evidence,
    recommendation,
    impactScore,
    effort,
  };
}

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function extractSchemas($: cheerio.CheerioAPI): SchemaItem[] {
  const items: SchemaItem[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const rawText = $(el).text().trim();
    if (!rawText) return;
    try {
      const parsed = JSON.parse(rawText) as unknown;
      const nodes: unknown[] = [];
      if (Array.isArray(parsed)) {
        nodes.push(...parsed);
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) {
          nodes.push(...obj['@graph']);
        } else {
          nodes.push(obj);
        }
      }

      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const record = node as Record<string, unknown>;
        const rawType = record['@type'];
        const type = Array.isArray(rawType) ? rawType.join(', ') : String(rawType ?? 'Unknown');
        const issues: string[] = [];

        if (!rawType) {
          issues.push('Missing @type property.');
        }

        const typeLower = type.toLowerCase();
        // Avoid false positive: Organization does NOT require local address/telephone unless LocalBusiness
        if (typeLower.includes('organization') && !typeLower.includes('localbusiness')) {
          if (!record.name) issues.push('Organization schema is missing recommended "name".');
          if (!record.url) issues.push('Organization schema is missing recommended "url".');
        } else if (typeLower.includes('localbusiness')) {
          if (!record.name) issues.push('LocalBusiness schema is missing "name".');
          if (!record.address) issues.push('LocalBusiness schema is missing "address".');
        } else if (typeLower.includes('article') || typeLower.includes('blogposting')) {
          if (!record.headline) issues.push(`${type} schema is missing "headline".`);
          if (!record.datePublished) issues.push(`${type} schema is missing "datePublished".`);
        } else if (typeLower.includes('product')) {
          if (!record.name) issues.push('Product schema is missing "name".');
          if (!record.offers) issues.push('Product schema is missing "offers".');
        } else if (typeLower.includes('faqpage')) {
          if (!Array.isArray(record.mainEntity) || record.mainEntity.length === 0) {
            issues.push('FAQPage schema is missing "mainEntity" items.');
          }
        } else if (typeLower.includes('breadcrumblist')) {
          if (!Array.isArray(record.itemListElement) || record.itemListElement.length === 0) {
            issues.push('BreadcrumbList schema is missing "itemListElement".');
          }
        }

        items.push({
          type,
          raw: record,
          valid: issues.length === 0,
          issues,
        });
      }
    } catch {
      items.push({
        type: 'Invalid JSON-LD',
        raw: {},
        valid: false,
        issues: ['Could not parse JSON-LD script block (syntax error).'],
      });
    }
  });
  return items;
}

function extractTopKeywords(text: string): Array<{ term: string; count: number; density: number }> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !STOP_WORDS.has(w));

  if (words.length === 0) return [];
  const counts = new Map<string, number>();

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    counts.set(w, (counts.get(w) ?? 0) + 1);
    if (i < words.length - 1) {
      const next = words[i + 1];
      if (!STOP_WORDS.has(next) && w !== next) {
        const bigram = `${w} ${next}`;
        counts.set(bigram, (counts.get(bigram) ?? 0) + 1);
      }
    }
  }

  return Array.from(counts.entries())
    .filter(([term, count]) => (term.includes(' ') ? count >= 2 : count >= 2))
    .sort((a, b) => {
      // Slightly prefer bigrams when counts tie
      if (b[1] !== a[1]) return b[1] - a[1];
      return (b[0].includes(' ') ? 1 : 0) - (a[0].includes(' ') ? 1 : 0);
    })
    .slice(0, 12)
    .map(([term, count]) => ({
      term,
      count,
      density: Number(((count / words.length) * 100).toFixed(2)),
    }));
}

export interface AnalyzePageInput {
  url: string;
  finalUrl: string;
  status: number;
  redirectChain: string[];
  contentType: string;
  responseTimeMs: number;
  sizeBytes: number;
  depth: number;
  html: string;
  xRobotsTag?: string;
  robotsBlocked?: boolean;
  stripTrackingParams?: boolean;
  keepRawHtml?: boolean;
}

export interface AnalyzePageOutput {
  page: CrawledPage;
  discoveredLinks: LinkEdge[];
}

export function analyzeHtmlPage(input: AnalyzePageInput): AnalyzePageOutput {
  const {
    url,
    finalUrl,
    status,
    redirectChain,
    contentType,
    responseTimeMs,
    sizeBytes,
    depth,
    html,
    xRobotsTag = '',
    robotsBlocked = false,
    stripTrackingParams = true,
    keepRawHtml = false,
  } = input;

  const baseUrlObj = new URL(finalUrl || url);
  const $ = cheerio.load(html || '');

  const title = cleanText($('head title').first().text());
  const metaDescription = cleanText($('meta[name="description" i]').first().attr('content') ?? '');
  const metaRobots = cleanText($('meta[name="robots" i]').first().attr('content') ?? '').toLowerCase();
  const canonicalRaw = cleanText($('link[rel="canonical" i]').first().attr('href') ?? '');
  const lang = cleanText($('html').attr('lang') ?? '');
  const viewport = cleanText($('meta[name="viewport" i]').first().attr('content') ?? '');

  const openGraph = {
    title: cleanText($('meta[property="og:title" i]').attr('content') ?? ''),
    description: cleanText($('meta[property="og:description" i]').attr('content') ?? ''),
    image: cleanText($('meta[property="og:image" i]').attr('content') ?? ''),
    type: cleanText($('meta[property="og:type" i]').attr('content') ?? ''),
  };

  let canonical = '';
  let canonicalStatus: CrawledPage['canonicalStatus'] = 'missing';
  if (canonicalRaw) {
    try {
      const resolved = new URL(canonicalRaw, baseUrlObj);
      canonical = normalizeUrl(resolved.toString(), stripTrackingParams) ?? resolved.toString();
      const currentNorm = normalizeUrl(baseUrlObj.toString(), stripTrackingParams) ?? baseUrlObj.toString();
      if (redirectChain.length > 0 && canonical !== currentNorm) {
        canonicalStatus = 'redirect';
      } else if (canonical === currentNorm) {
        canonicalStatus = 'self';
      } else if (!isSameSite(baseUrlObj, resolved)) {
        canonicalStatus = 'external';
      } else {
        canonicalStatus = 'mismatch';
      }
    } catch {
      canonical = canonicalRaw;
      canonicalStatus = 'mismatch';
    }
  }

  const h1 = $('h1')
    .map((_, el) => cleanText($(el).text()))
    .get()
    .filter(Boolean);
  const h2 = $('h2')
    .map((_, el) => cleanText($(el).text()))
    .get()
    .filter(Boolean);
  const h3 = $('h3')
    .map((_, el) => cleanText($(el).text()))
    .get()
    .filter(Boolean);

  // Extract images before stripping non-content tags
  let imageCount = 0;
  let imagesMissingAlt = 0;
  $('img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src');
    if (!src) return;
    imageCount++;
    const alt = $(el).attr('alt');
    if (alt === undefined || alt.trim() === '') {
      imagesMissingAlt++;
    }
  });

  // Extract links before removing nav/footer
  const discoveredLinks: LinkEdge[] = [];
  let internalLinksCount = 0;
  let externalLinksCount = 0;

  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') ?? '').trim();
    if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:|data:)/i.test(href)) return;
    try {
      const target = new URL(href, baseUrlObj);
      if (target.protocol !== 'http:' && target.protocol !== 'https:') return;
      const normalizedTarget = normalizeUrl(target.toString(), stripTrackingParams);
      if (!normalizedTarget) return;
      const isExt = !isSameSite(baseUrlObj, target);
      const rel = ($(el).attr('rel') ?? '').toLowerCase();
      const anchorText = cleanText($(el).text() || $(el).find('img').attr('alt') || '');
      if (isExt) externalLinksCount++;
      else internalLinksCount++;
      discoveredLinks.push({
        from: finalUrl || url,
        to: normalizedTarget,
        anchorText: anchorText.slice(0, 120),
        isExternal: isExt,
        isNofollow: rel.includes('nofollow'),
      });
    } catch {
      // ignore invalid href
    }
  });

  const schemas = extractSchemas($);

  // Compute body text & word count
  const bodyClone = cheerio.load($.html('body') || html || '');
  bodyClone('script, style, noscript, svg, template').remove();
  const visibleText = cleanText(bodyClone.text());
  const words = visibleText ? visibleText.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)) : [];
  const wordCount = words.length;
  const textHtmlRatio = sizeBytes > 0 ? Number(((visibleText.length / sizeBytes) * 100).toFixed(1)) : 0;
  const contentHash = crypto.createHash('sha1').update(visibleText.toLowerCase().slice(0, 20000)).digest('hex').slice(0, 16);
  const topKeywords = extractTopKeywords(visibleText);

  const noindex =
    metaRobots.includes('noindex') ||
    xRobotsTag.toLowerCase().includes('noindex') ||
    robotsBlocked;
  const indexable = status >= 200 && status < 300 && !noindex && canonicalStatus !== 'external';

  const issues: SeoIssue[] = [];
  const targetUrl = finalUrl || url;

  if (status >= 400 || status === 0) {
    issues.push(
      makeIssue(
        targetUrl,
        'HTTP_ERROR',
        'critical',
        'technical',
        status === 0 ? 'Unreachable page' : `HTTP ${status} error status`,
        `This URL returned ${status === 0 ? 'a network/timeout error' : `status code ${status}`}. Search engines cannot index broken pages.`,
        `status=${status}`,
        'Fix the broken route, restore the page, or implement a 301 redirect to the most relevant live URL.',
        10,
        'medium'
      )
    );
  } else if (status >= 300 && status < 400) {
    issues.push(
      makeIssue(
        targetUrl,
        redirectChain.length > 1 ? 'REDIRECT_CHAIN' : 'REDIRECT_URL',
        redirectChain.length > 1 ? 'warning' : 'notice',
        'technical',
        redirectChain.length > 1 ? 'Multi-hop redirect chain detected' : 'URL redirects to another destination',
        `Request followed ${redirectChain.length} redirect hop(s) before reaching the final URL.`,
        redirectChain.join(' -> '),
        'Update internal links to point directly to the final 200 OK destination URL.',
        redirectChain.length > 1 ? 7 : 3,
        'low'
      )
    );
  }

  if (status >= 200 && status < 300 && contentType.includes('html')) {
    if (noindex) {
      issues.push(
        makeIssue(
          targetUrl,
          'NOINDEX_PAGE',
          'notice',
          'indexability',
          'Page is excluded from search indexing',
          'A noindex directive or robots.txt disallow prevents this URL from appearing in search results.',
          `metaRobots="${metaRobots}" xRobotsTag="${xRobotsTag}" robotsBlocked=${robotsBlocked}`,
          'Confirm this exclusion is intentional. Remove noindex/disallow if this page should drive organic traffic.',
          6,
          'low'
        )
      );
    }

    if (!title) {
      issues.push(
        makeIssue(
          targetUrl,
          'MISSING_TITLE',
          'critical',
          'on-page',
          'Missing title tag',
          'No <title> element was found in the document head.',
          '<title> missing',
          'Add a unique, descriptive title tag between 30 and 60 characters incorporating the primary topic.',
          9,
          'low'
        )
      );
    } else if (title.length < 30) {
      issues.push(
        makeIssue(
          targetUrl,
          'TITLE_TOO_SHORT',
          'warning',
          'on-page',
          'Title tag is too short',
          `Title is only ${title.length} characters long, missing valuable keyword and click-through context.`,
          `"${title}" (${title.length} chars)`,
          'Expand the title to 35-60 characters with clear user intent and brand framing.',
          5,
          'low'
        )
      );
    } else if (title.length > 65) {
      issues.push(
        makeIssue(
          targetUrl,
          'TITLE_TOO_LONG',
          'warning',
          'on-page',
          'Title tag may truncate in SERPs',
          `Title length is ${title.length} characters, which frequently gets truncated on desktop and mobile results.`,
          `"${title}" (${title.length} chars)`,
          'Tighten the title to under 60 characters while keeping primary keywords near the start.',
          4,
          'low'
        )
      );
    }

    if (!metaDescription) {
      issues.push(
        makeIssue(
          targetUrl,
          'MISSING_META_DESC',
          'warning',
          'on-page',
          'Missing meta description',
          'Search engines will auto-generate a snippet because no meta description was detected.',
          'meta[name="description"] missing',
          'Write a compelling, unique meta description of 120-155 characters summarizing the page value.',
          6,
          'low'
        )
      );
    } else if (metaDescription.length < 70) {
      issues.push(
        makeIssue(
          targetUrl,
          'META_DESC_SHORT',
          'notice',
          'on-page',
          'Meta description is short',
          `Meta description is ${metaDescription.length} characters and may under-utilize SERP snippet space.`,
          `"${metaDescription}" (${metaDescription.length} chars)`,
          'Consider expanding the meta description to 120-155 characters.',
          2,
          'low'
        )
      );
    } else if (metaDescription.length > 165) {
      issues.push(
        makeIssue(
          targetUrl,
          'META_DESC_LONG',
          'notice',
          'on-page',
          'Meta description may truncate',
          `Meta description is ${metaDescription.length} characters long.`,
          `${metaDescription.length} chars`,
          'Trim the meta description to around 145-155 characters.',
          2,
          'low'
        )
      );
    }

    if (canonicalStatus === 'missing') {
      issues.push(
        makeIssue(
          targetUrl,
          'MISSING_CANONICAL',
          'warning',
          'indexability',
          'Missing canonical URL tag',
          'No <link rel="canonical"> tag was found on this indexable page.',
          'canonical missing',
          'Add a self-referencing canonical tag to prevent parameter/trailing-slash duplication.',
          6,
          'low'
        )
      );
    } else if (canonicalStatus === 'redirect') {
      issues.push(
        makeIssue(
          targetUrl,
          'CANONICAL_REDIRECT',
          'warning',
          'indexability',
          'Canonical mismatch across redirect',
          'The page went through a redirect and its canonical URL differs from the final URL.',
          `final="${baseUrlObj.toString()}" canonical="${canonical}"`,
          'Ensure canonical points directly to the final preferred 200 OK URL.',
          7,
          'low'
        )
      );
    } else if (canonicalStatus === 'mismatch') {
      issues.push(
        makeIssue(
          targetUrl,
          'CANONICAL_MISMATCH',
          'notice',
          'indexability',
          'Canonical points to a different internal URL',
          'This page canonicalizes to another URL on the same site. Verify it is intended to consolidate signals.',
          `canonical="${canonical}"`,
          'If this page should rank independently, switch to a self-referencing canonical.',
          4,
          'low'
        )
      );
    }

    if (h1.length === 0) {
      issues.push(
        makeIssue(
          targetUrl,
          'MISSING_H1',
          'warning',
          'on-page',
          'Missing H1 heading',
          'No H1 heading was found on the page.',
          '0 <h1> elements',
          'Add a single descriptive H1 heading aligned with the page title and search intent.',
          7,
          'low'
        )
      );
    } else if (h1.length > 1) {
      issues.push(
        makeIssue(
          targetUrl,
          'MULTIPLE_H1',
          'notice',
          'on-page',
          'Multiple H1 headings detected',
          `Found ${h1.length} H1 elements on the page.`,
          h1.slice(0, 3).join(' | '),
          'Keep one primary H1 heading and demote secondary section headings to H2/H3.',
          3,
          'low'
        )
      );
    }

    if (wordCount < 250 && indexable) {
      issues.push(
        makeIssue(
          targetUrl,
          'THIN_CONTENT',
          wordCount < 100 ? 'warning' : 'notice',
          'content',
          'Thin body content',
          `Only ${wordCount} visible words detected. Thin pages struggle to rank for competitive topics.`,
          `wordCount=${wordCount}`,
          'Expand with helpful, original answers, proof points, FAQs, or structured comparisons (target 500+ words where appropriate).',
          6,
          'medium'
        )
      );
    }

    if (imagesMissingAlt > 0) {
      issues.push(
        makeIssue(
          targetUrl,
          'MISSING_IMAGE_ALT',
          'warning',
          'on-page',
          `${imagesMissingAlt} image(s) missing alt text`,
          `Out of ${imageCount} images, ${imagesMissingAlt} lack descriptive alt attributes.`,
          `${imagesMissingAlt}/${imageCount} missing alt`,
          'Add concise, descriptive alt text to meaningful images (use empty alt="" only for decorative icons).',
          4,
          'low'
        )
      );
    }

    if (!viewport) {
      issues.push(
        makeIssue(
          targetUrl,
          'MISSING_VIEWPORT',
          'warning',
          'technical',
          'Missing mobile viewport meta tag',
          'Page lacks a responsive viewport tag, affecting mobile rendering and Core Web Vitals.',
          'meta[name="viewport"] missing',
          'Add <meta name="viewport" content="width=device-width, initial-scale=1.0"> to the head.',
          7,
          'low'
        )
      );
    }

    if (!lang) {
      issues.push(
        makeIssue(
          targetUrl,
          'MISSING_LANG',
          'notice',
          'technical',
          'Missing HTML lang attribute',
          'The root <html> tag does not declare a language attribute.',
          'html[lang] missing',
          'Add lang="en" (or the appropriate BCP-47 language code) on the <html> element.',
          2,
          'low'
        )
      );
    }

    if (!openGraph.title || !openGraph.description) {
      issues.push(
        makeIssue(
          targetUrl,
          'INCOMPLETE_OG',
          'notice',
          'on-page',
          'Incomplete Open Graph social tags',
          'Missing og:title and/or og:description tags for social sharing previews.',
          `og:title=${Boolean(openGraph.title)}, og:description=${Boolean(openGraph.description)}`,
          'Add og:title, og:description, and og:image tags in the <head>.',
          2,
          'low'
        )
      );
    }

    if (responseTimeMs > 1500) {
      issues.push(
        makeIssue(
          targetUrl,
          'SLOW_TTFB',
          responseTimeMs > 3000 ? 'warning' : 'notice',
          'performance',
          'Slow server response time',
          `HTML response took ${responseTimeMs}ms to arrive.`,
          `responseTimeMs=${responseTimeMs}`,
          'Improve caching, CDN edge delivery, database queries, or server-side rendering latency.',
          6,
          'medium'
        )
      );
    }

    if (schemas.length === 0 && indexable) {
      issues.push(
        makeIssue(
          targetUrl,
          'NO_SCHEMA',
          'notice',
          'schema',
          'No structured data (JSON-LD) detected',
          'Adding relevant schema markup can improve search engine understanding and rich result eligibility.',
          '0 JSON-LD blocks',
          'Add valid JSON-LD (e.g., Organization, Article, Product, Service, FAQPage, or BreadcrumbList) matching visible content.',
          3,
          'low'
        )
      );
    } else {
      for (const s of schemas) {
        if (!s.valid) {
          issues.push(
            makeIssue(
              targetUrl,
              'SCHEMA_ISSUE',
              s.type === 'Invalid JSON-LD' ? 'critical' : 'warning',
              'schema',
              `Structured data issue: ${s.type}`,
              s.issues.join(' '),
              s.issues.join('; '),
              'Fix the flagged JSON-LD syntax or required properties and verify with a schema validator.',
              s.type === 'Invalid JSON-LD' ? 8 : 5,
              'low'
            )
          );
        }
      }
    }
  }

  return {
    page: {
      url,
      finalUrl: targetUrl,
      path: baseUrlObj.pathname || '/',
      status,
      redirectChain,
      contentType,
      responseTimeMs,
      sizeBytes,
      depth,
      indexable,
      robotsBlocked,
      title,
      titleLength: title.length,
      metaDescription,
      metaDescriptionLength: metaDescription.length,
      metaRobots,
      xRobotsTag,
      canonical,
      canonicalStatus,
      h1,
      h2,
      h3,
      wordCount,
      textHtmlRatio,
      lang,
      viewport,
      openGraph,
      imageCount,
      imagesMissingAlt,
      internalLinksCount,
      externalLinksCount,
      inboundLinksCount: 0,
      schemas,
      topKeywords,
      contentHash,
      issues,
      fetchedAt: new Date().toISOString(),
      ...(keepRawHtml ? { rawHtml: html } : {}),
    },
    discoveredLinks,
  };
}

export function postProcessAuditGraph(
  pages: CrawledPage[],
  links: LinkEdge[],
  robotsFound: boolean,
  sitemapFound: boolean,
  sitemapUrlCount: number
): {
  pages: CrawledPage[];
  allIssues: SeoIssue[];
  duplicates: DuplicateGroup[];
  keywords: KeywordOpportunity[];
  clusters: TopicCluster[];
  linkSuggestions: InternalLinkSuggestion[];
  summary: AuditSummary;
} {
  const inboundCounts = new Map<string, number>();
  const urlSet = new Set(pages.map((p) => p.finalUrl));
  const linkKeySet = new Set<string>();

  for (const link of links) {
    if (!link.isExternal && urlSet.has(link.to)) {
      inboundCounts.set(link.to, (inboundCounts.get(link.to) ?? 0) + 1);
      linkKeySet.add(`${link.from}|${link.to}`);
    }
  }

  // Assign inbound counts, normalized internal PageRank & detect orphan pages
  const nonEditorialRe = /\/(about|contact|privacy|terms|cookie|legal|login|signup|signin|cart|checkout|disclaimer|gdpr)(\/|$)/i;
  for (const page of pages) {
    page.inboundLinksCount = inboundCounts.get(page.finalUrl) ?? 0;
    page.isNonEditorial = nonEditorialRe.test(page.path);
  }

  // Normalized internal PageRank (d=0.85, 15 iterations)
  const nPages = pages.length || 1;
  const pr = new Map<string, number>(pages.map((p) => [p.finalUrl, 1 / nPages]));
  const outMap = new Map<string, string[]>();
  for (const edge of links) {
    if (!edge.isExternal && urlSet.has(edge.to) && edge.from !== edge.to) {
      const list = outMap.get(edge.from) ?? [];
      list.push(edge.to);
      outMap.set(edge.from, list);
    }
  }
  for (let iter = 0; iter < 15; iter++) {
    const nextPr = new Map<string, number>();
    let dangling = 0;
    for (const p of pages) {
      const out = outMap.get(p.finalUrl) ?? [];
      if (out.length === 0) dangling += pr.get(p.finalUrl) ?? 0;
    }
    for (const p of pages) {
      nextPr.set(p.finalUrl, (1 - 0.85) / nPages + (0.85 * dangling) / nPages);
    }
    for (const [from, targets] of outMap.entries()) {
      const share = ((pr.get(from) ?? 0) * 0.85) / Math.max(targets.length, 1);
      for (const t of targets) {
        nextPr.set(t, (nextPr.get(t) ?? 0) + share);
      }
    }
    for (const [k, v] of nextPr.entries()) pr.set(k, v);
  }
  const maxPr = Math.max(...Array.from(pr.values()), 0.0001);
  for (const p of pages) {
    p.internalPageRank = Number((((pr.get(p.finalUrl) ?? 0) / maxPr) * 100).toFixed(1));
  }

  const siteIssues: SeoIssue[] = [];
  for (const page of pages) {
    if (page.depth > 0 && page.inboundLinksCount === 0 && page.indexable && !page.isNonEditorial) {
      const orphanIssue = makeIssue(
        page.finalUrl,
        'ORPHAN_PAGE',
        'warning',
        'links',
        'Potential orphan page (0 internal inbound links)',
        'No other crawled page links to this URL internally.',
        'inboundLinksCount=0',
        'Add contextual internal links from related hub/pillar pages to distribute authority and aid discovery.',
        6,
        'low'
      );
      page.issues.push(orphanIssue);
    }
  }

  // Detect duplicate titles, meta descriptions, and near-exact content hashes
  const duplicates: DuplicateGroup[] = [];
  const byTitle = new Map<string, string[]>();
  const byMeta = new Map<string, string[]>();
  const byHash = new Map<string, string[]>();

  for (const p of pages) {
    if (p.status < 200 || p.status >= 300 || !p.indexable) continue;
    if (p.title) {
      const k = p.title.toLowerCase();
      byTitle.set(k, [...(byTitle.get(k) ?? []), p.finalUrl]);
    }
    if (p.metaDescription) {
      const k = p.metaDescription.toLowerCase();
      byMeta.set(k, [...(byMeta.get(k) ?? []), p.finalUrl]);
    }
    if (p.wordCount >= 100) {
      byHash.set(p.contentHash, [...(byHash.get(p.contentHash) ?? []), p.finalUrl]);
    }
  }

  for (const [val, urls] of byTitle.entries()) {
    if (urls.length > 1) {
      duplicates.push({ type: 'title', value: val, urls });
      for (const u of urls) {
        siteIssues.push(
          makeIssue(
            u,
            'DUPLICATE_TITLE',
            'warning',
            'on-page',
            'Duplicate title tag across multiple pages',
            `${urls.length} indexable URLs share the same title.`,
            `"${val}" (${urls.length} URLs)`,
            'Differentiate each page title to reflect its distinct topic and avoid keyword cannibalization.',
            6,
            'low'
          )
        );
      }
    }
  }

  for (const [val, urls] of byMeta.entries()) {
    if (urls.length > 1) {
      duplicates.push({ type: 'meta-description', value: val, urls });
      for (const u of urls) {
        siteIssues.push(
          makeIssue(
            u,
            'DUPLICATE_META_DESC',
            'notice',
            'on-page',
            'Duplicate meta description',
            `${urls.length} indexable URLs share this meta description.`,
            `"${val.slice(0, 100)}"`,
            'Customize meta descriptions so each page presents a unique value proposition in SERPs.',
            3,
            'low'
          )
        );
      }
    }
  }

  for (const [hash, urls] of byHash.entries()) {
    if (urls.length > 1) {
      duplicates.push({ type: 'content', value: hash, urls });
      for (const u of urls) {
        siteIssues.push(
          makeIssue(
            u,
            'DUPLICATE_CONTENT',
            'warning',
            'content',
            'Duplicate body content detected',
            `${urls.length} URLs appear to share identical body text.`,
            `contentHash=${hash} (${urls.length} URLs)`,
            'Consolidate duplicates via canonical tags, 301 redirects, or unique rewritten content.',
            7,
            'medium'
          )
        );
      }
    }
  }

  // Keyword aggregation across crawled pages (filtered for multi-word / meaningful terms)
  const kwMap = new Map<
    string,
    { freq: number; pages: Set<string>; densitySum: number }
  >();
  for (const p of pages) {
    if (!p.indexable || p.isNonEditorial) continue;
    for (const kw of p.topKeywords) {
      const existing = kwMap.get(kw.term) ?? { freq: 0, pages: new Set<string>(), densitySum: 0 };
      existing.freq += kw.count;
      existing.pages.add(p.finalUrl);
      existing.densitySum += kw.density;
      kwMap.set(kw.term, existing);
    }
  }

  const keywords: KeywordOpportunity[] = Array.from(kwMap.entries())
    .filter(([phrase]) => phrase.length >= 4 && !/^\d/.test(phrase))
    .sort((a, b) => {
      const scoreA = a[1].pages.size * 2 + a[1].freq * 0.5 + (a[0].includes(' ') ? 3 : 0);
      const scoreB = b[1].pages.size * 2 + b[1].freq * 0.5 + (b[0].includes(' ') ? 3 : 0);
      return scoreB - scoreA;
    })
    .slice(0, 60)
    .map(([phrase, data]) => {
      let intent: KeywordOpportunity['intent'] = 'informational';
      if (TRANSACTIONAL_HINTS.test(phrase)) intent = 'transactional';
      else if (COMMERCIAL_HINTS.test(phrase)) intent = 'commercial';
      else if (NAVIGATIONAL_HINTS.test(phrase)) intent = 'navigational';
      return {
        phrase,
        frequency: data.freq,
        pagesCount: data.pages.size,
        avgDensity: Number((data.densitySum / data.pages.size).toFixed(2)),
        intent,
        sampleUrls: Array.from(data.pages).slice(0, 4),
      };
    });

  // Topic clustering: exclude non-editorial pages & group meaningfully by path or shared primary phrase
  const clusterGroups = new Map<string, { urls: Set<string>; keywords: Set<string> }>();
  for (const p of pages) {
    if (!p.indexable || p.isNonEditorial) continue;
    const segments = p.path.split('/').filter(Boolean);
    const key =
      segments.length >= 2 && segments[0].length > 2
        ? segments[0].toLowerCase()
        : p.topKeywords.find((k) => k.term.includes(' '))?.term.split(' ')[0] ??
          segments[0]?.toLowerCase() ??
          'core-pages';
    const label = key.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const group = clusterGroups.get(label) ?? { urls: new Set<string>(), keywords: new Set<string>() };
    group.urls.add(p.finalUrl);
    for (const kw of p.topKeywords.slice(0, 4)) group.keywords.add(kw.term);
    clusterGroups.set(label, group);
  }

  const pageByUrl = new Map(pages.map((p) => [p.finalUrl, p]));
  const clusters: TopicCluster[] = Array.from(clusterGroups.entries())
    .filter(([, g]) => g.urls.size >= 1)
    .sort((a, b) => b[1].urls.size - a[1].urls.size)
    .slice(0, 12)
    .map(([label, g], idx) => {
      const clusterUrls = Array.from(g.urls);
      // Pillar must prefer editorial pages with highest inbound links + word count
      const pillarUrl = [...clusterUrls].sort((a, b) => {
        const pa = pageByUrl.get(a);
        const pb = pageByUrl.get(b);
        const aScore = (pa?.isNonEditorial ? -10000 : 0) + (pa?.inboundLinksCount ?? 0) * 60 + (pa?.wordCount ?? 0);
        const bScore = (pb?.isNonEditorial ? -10000 : 0) + (pb?.inboundLinksCount ?? 0) * 60 + (pb?.wordCount ?? 0);
        return bScore - aScore;
      })[0];
      const avgWordCount = Math.round(
        clusterUrls.reduce((acc, u) => acc + (pageByUrl.get(u)?.wordCount ?? 0), 0) / Math.max(clusterUrls.length, 1)
      );
      let possiblePairs = 0;
      let existingPairs = 0;
      for (const from of clusterUrls) {
        for (const to of clusterUrls) {
          if (from === to) continue;
          possiblePairs++;
          if (linkKeySet.has(`${from}|${to}`)) existingPairs++;
        }
      }
      // Single-page clusters have 0 internal cluster pairs -> report 0% instead of misleading 100%
      const internalLinkCoverage = possiblePairs > 0 ? Math.round((existingPairs / possiblePairs) * 100) : 0;
      const clusterId = `cluster-${idx + 1}`;
      for (const kw of keywords) {
        if (kw.sampleUrls.some((u) => g.urls.has(u)) && !kw.clusterId) {
          kw.clusterId = clusterId;
        }
      }
      return {
        id: clusterId,
        label,
        pillarUrl,
        keywords: Array.from(g.keywords).slice(0, 8),
        pages: clusterUrls,
        avgWordCount,
        internalLinkCoverage,
      };
    });

  // Internal link suggestions between pages in the same cluster missing links
  const linkSuggestions: InternalLinkSuggestion[] = [];
  for (const cluster of clusters) {
    if (cluster.pages.length < 2) continue;
    for (const url of cluster.pages) {
      if (url === cluster.pillarUrl) continue;
      if (!linkKeySet.has(`${url}|${cluster.pillarUrl}`)) {
        const targetPage = pageByUrl.get(cluster.pillarUrl);
        const anchor = targetPage?.topKeywords[0]?.term || targetPage?.h1[0] || cluster.label;
        linkSuggestions.push({
          id: `link-${crypto.createHash('sha1').update(`${url}|${cluster.pillarUrl}`).digest('hex').slice(0, 8)}`,
          fromUrl: url,
          toUrl: cluster.pillarUrl,
          suggestedAnchor: anchor.slice(0, 60),
          reason: `Strengthen "${cluster.label}" topic cluster authority by linking supporting content to the pillar page.`,
          priority: (targetPage?.inboundLinksCount ?? 0) <= 1 ? 'high' : 'medium',
        });
      }
      if (!linkKeySet.has(`${cluster.pillarUrl}|${url}`)) {
        const targetPage = pageByUrl.get(url);
        const anchor = targetPage?.topKeywords[0]?.term || targetPage?.h1[0] || targetPage?.title || url;
        linkSuggestions.push({
          id: `link-${crypto.createHash('sha1').update(`${cluster.pillarUrl}|${url}`).digest('hex').slice(0, 8)}`,
          fromUrl: cluster.pillarUrl,
          toUrl: url,
          suggestedAnchor: anchor.slice(0, 60),
          reason: `Improve discoverability of supporting page inside the "${cluster.label}" cluster.`,
          priority: (targetPage?.inboundLinksCount ?? 0) === 0 ? 'high' : 'low',
        });
      }
      if (linkSuggestions.length >= 40) break;
    }
    if (linkSuggestions.length >= 40) break;
  }

  const allIssues: SeoIssue[] = [
    ...pages.flatMap((p) => p.issues),
    ...siteIssues,
  ].sort((a, b) => {
    const rank = { critical: 3, warning: 2, notice: 1 };
    return rank[b.severity] - rank[a.severity] || b.impactScore - a.impactScore;
  });

  const criticalCount = allIssues.filter((i) => i.severity === 'critical').length;
  const warningCount = allIssues.filter((i) => i.severity === 'warning').length;
  const noticeCount = allIssues.filter((i) => i.severity === 'notice').length;

  const totalPages = pages.length || 1;
  const scoreFromIssues = (filterFn: (i: SeoIssue) => boolean) => {
    const subset = allIssues.filter(filterFn);
    const crit = subset.filter((i) => i.severity === 'critical').length;
    const warn = subset.filter((i) => i.severity === 'warning').length;
    const penalty = (crit * 14 + warn * 4.5) / Math.max(1, Math.sqrt(totalPages));
    return Math.max(10, Math.min(100, Math.round(100 - penalty)));
  };

  const technicalScore = scoreFromIssues((i) => i.category === 'technical' || i.category === 'indexability' || i.category === 'performance');
  const onPageScore = scoreFromIssues((i) => i.category === 'on-page' || i.category === 'links');
  const contentScore = scoreFromIssues((i) => i.category === 'content');
  const schemaScore = scoreFromIssues((i) => i.category === 'schema');
  const healthScore = Math.round(technicalScore * 0.35 + onPageScore * 0.3 + contentScore * 0.25 + schemaScore * 0.1);

  const summary: AuditSummary = {
    healthScore,
    technicalScore,
    onPageScore,
    contentScore,
    schemaScore,
    totalPages: pages.length,
    indexablePages: pages.filter((p) => p.indexable).length,
    nonIndexablePages: pages.filter((p) => !p.indexable).length,
    redirectPages: pages.filter((p) => p.status >= 300 && p.status < 400 || p.redirectChain.length > 0).length,
    brokenPages: pages.filter((p) => p.status >= 400 || p.status === 0).length,
    orphanPages: pages.filter((p) => p.depth > 0 && p.inboundLinksCount === 0 && p.indexable).length,
    criticalCount,
    warningCount,
    noticeCount,
    avgResponseTimeMs: Math.round(pages.reduce((a, p) => a + p.responseTimeMs, 0) / totalPages),
    avgWordCount: Math.round(pages.reduce((a, p) => a + p.wordCount, 0) / totalPages),
    pagesWithSchema: pages.filter((p) => p.schemas.length > 0).length,
    totalInternalLinks: links.filter((l) => !l.isExternal).length,
    totalExternalLinks: links.filter((l) => l.isExternal).length,
    robotsFound,
    sitemapFound,
    sitemapUrlCount,
  };

  return { pages, allIssues, duplicates, keywords, clusters, linkSuggestions, summary };
}

export function computeRegressionDiff(
  baseline: { id: string; createdAt: string; summary: AuditSummary; pages: CrawledPage[]; issues: SeoIssue[] },
  current: { id: string; createdAt: string; summary: AuditSummary; pages: CrawledPage[]; issues: SeoIssue[] }
): RegressionDiff {
  const issueKey = (i: SeoIssue) => `${i.code}|${i.affectedUrl}`;
  const baseIssueMap = new Map(baseline.issues.map((i) => [issueKey(i), i]));
  const currIssueMap = new Map(current.issues.map((i) => [issueKey(i), i]));

  const resolvedIssues = baseline.issues.filter((i) => !currIssueMap.has(issueKey(i)));
  const newIssues = current.issues.filter((i) => !baseIssueMap.has(issueKey(i)));

  const basePages = new Map(baseline.pages.map((p) => [p.finalUrl, p]));
  const currPages = new Map(current.pages.map((p) => [p.finalUrl, p]));

  const addedUrls = Array.from(currPages.keys()).filter((u) => !basePages.has(u));
  const removedUrls = Array.from(basePages.keys()).filter((u) => !currPages.has(u));

  const statusChanges: Array<{ url: string; from: number; to: number }> = [];
  for (const [url, curr] of currPages.entries()) {
    const prev = basePages.get(url);
    if (prev && prev.status !== curr.status) {
      statusChanges.push({ url, from: prev.status, to: curr.status });
    }
  }

  return {
    baselineAuditId: baseline.id,
    baselineCreatedAt: baseline.createdAt,
    currentAuditId: current.id,
    currentCreatedAt: current.createdAt,
    healthScoreDelta: current.summary.healthScore - baseline.summary.healthScore,
    pagesDelta: current.summary.totalPages - baseline.summary.totalPages,
    criticalDelta: current.summary.criticalCount - baseline.summary.criticalCount,
    warningDelta: current.summary.warningCount - baseline.summary.warningCount,
    resolvedIssues: resolvedIssues.slice(0, 100),
    newIssues: newIssues.slice(0, 100),
    addedUrls: addedUrls.slice(0, 100),
    removedUrls: removedUrls.slice(0, 100),
    statusChanges: statusChanges.slice(0, 100),
  };
}
