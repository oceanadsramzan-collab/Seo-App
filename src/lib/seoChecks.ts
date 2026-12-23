import type { AuditResult, CrawledPage } from '../../shared/types.ts';

export interface CheckItem {
  label: string;
  passed: boolean;
  detail: string;
  priority: 'high' | 'medium' | 'low';
}

export function analyzeLocalSeo(audit: AuditResult): {
  score: number;
  isLocalLikely: boolean;
  checks: CheckItem[];
  contactPages: CrawledPage[];
  locationTerms: string[];
} {
  const allSchemas = audit.pages.flatMap((p) => p.schemas);
  const hasLocalSchema = allSchemas.some((s) =>
    /localbusiness|dentist|restaurant|physician|store|attorney|plumber|electrician|realestate/i.test(s.type)
  );
  const hasOrgSchema = allSchemas.some((s) => /organization/i.test(s.type));
  const localSchemaWithNap = allSchemas.some(
    (s) => /localbusiness/i.test(s.type) && Boolean(s.raw?.address) && Boolean(s.raw?.telephone)
  );

  const contactPages = audit.pages.filter((p) =>
    /\/(contact|location|locations|directions|find-us|store-locator|about)/i.test(p.path)
  );
  const hasPhoneLink = audit.pages.some(
    (p) => (p.rawHtml ?? '').includes('tel:') || /(\+?\d[\d\s\-()]{7,}\d)/.test(p.metaDescription)
  );
  const hasMapEmbed = audit.pages.some((p) => /google\.com\/maps|maps\.googleapis\.com/i.test(p.rawHtml ?? ''));
  const mobileReadyCount = audit.pages.filter((p) => Boolean(p.viewport)).length;
  const viewportOk = audit.pages.length > 0 && mobileReadyCount === audit.pages.length;

  const locationHints = /\b(near me|city|local|downtown|clinic|office|branch|street|ave|blvd|road|suite|serving|area)\b/i;
  const locationTerms = audit.keywords
    .filter((k) => locationHints.test(k.phrase))
    .slice(0, 15)
    .map((k) => k.phrase);

  const isLocalLikely = hasLocalSchema || locationTerms.length >= 2 || hasPhoneLink;

  const checks: CheckItem[] = [
    {
      label: 'LocalBusiness JSON-LD Schema',
      passed: hasLocalSchema,
      detail: hasLocalSchema
        ? 'LocalBusiness (or subtype) markup detected on crawled pages.'
        : hasOrgSchema
        ? 'Organization schema found (fine for non-local sites). Add LocalBusiness only if serving a physical location.'
        : 'No LocalBusiness schema detected.',
      priority: hasLocalSchema ? 'low' : 'high',
    },
    {
      label: 'NAP (Address & Telephone) in Schema',
      passed: localSchemaWithNap,
      detail: localSchemaWithNap
        ? 'Both address and telephone properties are present.'
        : 'LocalBusiness schema with complete address + telephone was not found.',
      priority: 'high',
    },
    {
      label: 'Dedicated Contact / Location Page',
      passed: contactPages.length > 0,
      detail: contactPages.length > 0 ? `Found ${contactPages.length} contact/location URL(s).` : 'No /contact or /locations URL crawled.',
      priority: 'medium',
    },
    {
      label: 'Click-to-Call Phone Signal',
      passed: hasPhoneLink,
      detail: hasPhoneLink ? 'Telephone pattern or tel: link detected.' : 'No clear tel: link detected in audited sample (live HTML not stored in cache).',
      priority: 'medium',
    },
    {
      label: 'Mobile Viewport Readiness',
      passed: viewportOk,
      detail: `${mobileReadyCount}/${audit.pages.length} pages declare a responsive viewport meta tag.`,
      priority: 'high',
    },
    {
      label: 'Embedded Map / Directions',
      passed: hasMapEmbed,
      detail: hasMapEmbed ? 'Google Maps embed reference found.' : 'No embedded map detected in stored HTML snapshots.',
      priority: 'low',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  return { score, isLocalLikely, checks, contactPages, locationTerms };
}

export function analyzeEcommerceSeo(audit: AuditResult): {
  score: number;
  isEcommerceLikely: boolean;
  productPages: CrawledPage[];
  categoryPages: CrawledPage[];
  parameterPages: CrawledPage[];
  checks: CheckItem[];
} {
  const productPages = audit.pages.filter(
    (p) =>
      /\/(product|products|item|shop|buy|p)\//i.test(p.path) ||
      p.schemas.some((s) => /product/i.test(s.type))
  );
  const categoryPages = audit.pages.filter((p) =>
    /\/(category|categories|collection|collections|catalog|c)\//i.test(p.path)
  );
  const parameterPages = audit.pages.filter((p) => p.finalUrl.includes('?'));
  const productSchemas = audit.pages
    .flatMap((p) => p.schemas)
    .filter((s) => /product/i.test(s.type));
  const validOfferSchemas = productSchemas.filter((s) => Boolean(s.raw?.offers));
  const ratingSchemas = productSchemas.filter((s) => Boolean(s.raw?.aggregateRating));
  const canonicalsOk = audit.pages.filter((p) => p.canonicalStatus === 'self').length;
  const totalMissingAlt = audit.pages.reduce((a, p) => a + p.imagesMissingAlt, 0);
  const dupTitles = audit.duplicates.filter((d) => d.type === 'title').length;
  const isEcommerceLikely =
    productSchemas.length > 0 || productPages.length > 0 || categoryPages.length > 0;

  const checks: CheckItem[] = [
    {
      label: 'Product Schema Coverage',
      passed: productSchemas.length > 0,
      detail: `${productSchemas.length} Product JSON-LD block(s) found across ${productPages.length} likely product URL(s).`,
      priority: 'high',
    },
    {
      label: 'Offers / Price Markup',
      passed: validOfferSchemas.length > 0,
      detail: `${validOfferSchemas.length} Product schema(s) include an "offers" property.`,
      priority: 'high',
    },
    {
      label: 'Review / AggregateRating Markup',
      passed: ratingSchemas.length > 0,
      detail: ratingSchemas.length > 0 ? `${ratingSchemas.length} product(s) include rating markup.` : 'No AggregateRating markup found.',
      priority: 'medium',
    },
    {
      label: 'Parameterized URL Control',
      passed: parameterPages.length === 0 || parameterPages.every((p) => p.canonicalStatus !== 'missing'),
      detail: `${parameterPages.length} crawled URL(s) contain query parameters.`,
      priority: 'high',
    },
    {
      label: 'Self-Referencing Canonicals',
      passed: canonicalsOk >= Math.ceil(audit.pages.length * 0.8),
      detail: `${canonicalsOk}/${audit.pages.length} pages use a self-referencing canonical.`,
      priority: 'high',
    },
    {
      label: 'Unique Titles (No Cannibalization)',
      passed: dupTitles === 0,
      detail: `${dupTitles} duplicate title group(s) detected.`,
      priority: 'medium',
    },
    {
      label: 'Product / Gallery Image Alt Text',
      passed: totalMissingAlt === 0,
      detail: `${totalMissingAlt} image(s) missing alt attributes site-wide.`,
      priority: 'medium',
    },
  ];

  const score = Math.round((checks.filter((c) => c.passed).length / checks.length) * 100);
  return { score, isEcommerceLikely, productPages, categoryPages, parameterPages, checks };
}

export function analyzeAeoGeo(audit: AuditResult): {
  aeoScore: number;
  geoScore: number;
  questionHeadings: Array<{ url: string; heading: string }>;
  aiCrawlerDirectives: string[];
  checks: CheckItem[];
} {
  const questionHeadings: Array<{ url: string; heading: string }> = [];
  for (const p of audit.pages) {
    for (const h of [...p.h2, ...p.h3]) {
      if (/\?$/.test(h) || /^(what|how|why|when|where|who|which|can|does|is|are|should)\b/i.test(h)) {
        questionHeadings.push({ url: p.finalUrl, heading: h });
      }
    }
  }

  const allSchemas = audit.pages.flatMap((p) => p.schemas);
  const hasFaqOrHowTo = allSchemas.some((s) => /faqpage|howto|qapage/i.test(s.type));
  const hasOrgOrPerson = allSchemas.some((s) => /organization|person|author/i.test(s.type));
  const hasArticle = allSchemas.some((s) => /article|blogposting|newsarticle/i.test(s.type));
  const hasAboutOrAuthorPage = audit.pages.some((p) => /\/(about|team|author|editorial|privacy|terms)/i.test(p.path));
  const deepContentPages = audit.pages.filter((p) => p.wordCount >= 600).length;

  const robots = audit.robotsTxt ?? '';
  const aiBots = ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'CCBot'];
  const aiCrawlerDirectives = robots
    .split(/\r?\n/)
    .filter((line) => aiBots.some((b) => line.toLowerCase().includes(b.toLowerCase())));

  const checks: CheckItem[] = [
    {
      label: 'FAQPage / HowTo Structured Data',
      passed: hasFaqOrHowTo,
      detail: hasFaqOrHowTo ? 'FAQPage / HowTo schema detected.' : 'No FAQPage or HowTo JSON-LD found on crawled pages.',
      priority: 'high',
    },
    {
      label: 'Question-Led Subheadings (H2/H3)',
      passed: questionHeadings.length >= 3,
      detail: `${questionHeadings.length} question-style headings discovered across ${audit.pages.length} pages.`,
      priority: 'high',
    },
    {
      label: 'Entity Schema (Organization / Person)',
      passed: hasOrgOrPerson,
      detail: hasOrgOrPerson ? 'Entity identity schema present.' : 'Add Organization or Person schema to clarify brand entity.',
      priority: 'medium',
    },
    {
      label: 'Editorial Trust & About Pages',
      passed: hasAboutOrAuthorPage,
      detail: hasAboutOrAuthorPage ? 'Trust/about/policy URLs detected.' : 'No /about, /team, or /policy pages crawled.',
      priority: 'medium',
    },
    {
      label: 'Article / BlogPosting Schema',
      passed: hasArticle,
      detail: hasArticle ? 'Article markup found.' : 'No Article or BlogPosting JSON-LD found.',
      priority: 'low',
    },
    {
      label: 'In-Depth Citation-Ready Content (600+ words)',
      passed: deepContentPages >= Math.min(3, Math.ceil(audit.pages.length * 0.3)),
      detail: `${deepContentPages} page(s) contain 600+ visible words.`,
      priority: 'medium',
    },
  ];

  const aeoScore = Math.min(
    100,
    (hasFaqOrHowTo ? 35 : 0) +
      Math.min(35, questionHeadings.length * 5) +
      (hasArticle ? 15 : 0) +
      (deepContentPages > 0 ? 15 : 0)
  );
  const geoScore = Math.min(
    100,
    (hasOrgOrPerson ? 30 : 0) +
      (hasAboutOrAuthorPage ? 25 : 0) +
      (audit.summary.sitemapFound ? 20 : 0) +
      (deepContentPages > 0 ? 25 : 0)
  );

  return { aeoScore, geoScore, questionHeadings, aiCrawlerDirectives, checks };
}

export function analyzeSemanticSeo(audit: AuditResult): {
  headingTerms: Array<{ term: string; count: number; urls: string[] }>;
  coverageMatrix: Array<{ phrase: string; inTitle: number; inH1: number; inH2: number; inBodyPages: number }>;
  totalHeadings: number;
} {
  const termMap = new Map<string, { count: number; urls: Set<string> }>();
  let totalHeadings = 0;
  const stop = new Set(['the', 'and', 'for', 'with', 'your', 'our', 'from', 'that', 'this', 'are', 'you', 'how', 'what']);

  for (const p of audit.pages) {
    const heads = [...p.h1, ...p.h2, ...p.h3];
    totalHeadings += heads.length;
    for (const h of heads) {
      const tokens = h
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stop.has(w));
      for (const tok of tokens) {
        const entry = termMap.get(tok) ?? { count: 0, urls: new Set<string>() };
        entry.count++;
        entry.urls.add(p.finalUrl);
        termMap.set(tok, entry);
      }
    }
  }

  const headingTerms = Array.from(termMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 24)
    .map(([term, d]) => ({ term, count: d.count, urls: Array.from(d.urls) }));

  const coverageMatrix = audit.keywords.slice(0, 18).map((kw) => {
    const needle = kw.phrase.toLowerCase();
    let inTitle = 0;
    let inH1 = 0;
    let inH2 = 0;
    for (const p of audit.pages) {
      if (p.title.toLowerCase().includes(needle)) inTitle++;
      if (p.h1.some((h) => h.toLowerCase().includes(needle))) inH1++;
      if (p.h2.some((h) => h.toLowerCase().includes(needle))) inH2++;
    }
    return {
      phrase: kw.phrase,
      inTitle,
      inH1,
      inH2,
      inBodyPages: kw.pagesCount,
    };
  });

  return { headingTerms, coverageMatrix, totalHeadings };
}
