import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface SeoSkill {
  id: string;
  name: string;
  category: string;
  description: string;
  keywords: string[];
  instructions: string;
  builtin: boolean;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SKILLS_FILE = path.join(DATA_DIR, 'skills.json');

const BUILTIN_SKILLS: SeoSkill[] = [
  {
    id: 'builtin-technical-seo',
    name: 'Technical SEO',
    category: 'technical',
    description: 'Crawlability, indexability, status codes, redirects, robots.txt, sitemaps, canonicals, and TTFB.',
    keywords: ['technical', 'crawl', 'robots', 'sitemap', 'canonical', 'redirect', '404', 'index', 'status'],
    instructions: 'Prioritize crawl blockers (5xx, 4xx, redirect chains, noindex on money pages, canonical mismatches) before minor warnings. Never fabricate server logs.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-on-page',
    name: 'On-Page SEO',
    category: 'on-page',
    description: 'Titles, meta descriptions, H1-H6 hierarchy, keyword alignment, URL hygiene, and CTR.',
    keywords: ['on-page', 'title', 'meta', 'description', 'h1', 'heading', 'ctr'],
    instructions: 'Keep title tags concise (~50–60 chars), meta descriptions compelling (~140–155 chars), one clear H1 per page, and logical H2/H3 nesting.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-keywords',
    name: 'Advanced Keyword Research',
    category: 'keywords',
    description: 'Search intent clustering, topic mapping, cannibalization checks, and grounded discovery.',
    keywords: ['keyword', 'intent', 'cluster', 'search', 'cannibalization', 'mapping'],
    instructions: 'Classify informational/commercial/transactional/navigational intent. Exclude About/Contact/Privacy/Terms from keyword pillar targeting. Never fabricate search volume or KD.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-competitors',
    name: 'Competitor Intelligence',
    category: 'competitors',
    description: 'SERP gap analysis, positioning angles, and content structure comparisons.',
    keywords: ['competitor', 'gap', 'serp', 'benchmark', 'compare'],
    instructions: 'Focus on observable page architecture, topic coverage, schema usage, and differentiation. Never invent exact traffic or rank positions.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-backlinks',
    name: 'Backlink Research',
    category: 'authority',
    description: 'Linkable assets, PR outreach, citations, and existing link CSV auditing.',
    keywords: ['backlink', 'link building', 'outreach', 'pr', 'directory', 'citation'],
    instructions: 'Separate existing backlinks from new outreach opportunities. Recommend white-hat editorial links and verified directories only. Never invent DA/DR.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-content',
    name: 'Content SEO',
    category: 'content',
    description: 'Editorial briefs, thin-page expansion, E-E-A-T trust signals, and content refresh plans.',
    keywords: ['content', 'blog', 'brief', 'thin', 'eeat', 'article', 'write'],
    instructions: 'Write helpful, original, people-first outlines grounded in verified facts. Add clear author/experience signals and internal link anchors.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-wordpress',
    name: 'WordPress SEO',
    category: 'cms',
    description: 'Safe REST API editing, Yoast/Rank Math/AIOSEO handling, Elementor protection, and rollback.',
    keywords: ['wordpress', 'wp', 'yoast', 'rank math', 'elementor', 'aioseo', 'plugin'],
    instructions: 'Check user capabilities and Elementor status before proposing writes. Never overwrite Elementor post_content directly. Require approval and verify re-fetched state.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-semantic',
    name: 'Semantic SEO',
    category: 'semantic',
    description: 'Entity coverage, topical completeness, related concepts, and internal link context.',
    keywords: ['semantic', 'entity', 'nlp', 'topic', 'pillar', 'spoke'],
    instructions: 'Connect pillar pages to supporting spokes with descriptive anchor text. Treat single-page clusters honestly as 0% link coverage.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-image-seo',
    name: 'Image SEO',
    category: 'media',
    description: 'Descriptive ALT text, file naming, lazy loading, and responsive dimensions.',
    keywords: ['image', 'alt', 'media', 'webp', 'avif', 'lazy'],
    instructions: 'Write accurate, concise ALT text describing the image subject without keyword stuffing. Skip decorative empty-alt icons.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-local-seo',
    name: 'Local SEO',
    category: 'local',
    description: 'Organization vs LocalBusiness accuracy, NAP consistency, and local schema checks.',
    keywords: ['local', 'gbp', 'nap', 'map', 'city', 'location'],
    instructions: 'Use LocalBusiness schema only when verifiable physical location or service-area signals exist; otherwise use Organization.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-schema',
    name: 'Schema SEO',
    category: 'schema',
    description: 'Valid JSON-LD markup for Organization, Article, Product, FAQPage, and BreadcrumbList.',
    keywords: ['schema', 'json-ld', 'structured', 'rich result', 'faq'],
    instructions: 'Only generate schema matching visible on-page content. Never fabricate ratings, reviews, or prices.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-aeo-geo',
    name: 'AEO and GEO',
    category: 'ai-search',
    description: 'Answer Engine & Generative Engine clarity: concise definitions, FAQs, and authoritative citations.',
    keywords: ['aeo', 'geo', 'ai overview', 'answer', 'citation', 'faq'],
    instructions: 'Format clear Q&A blocks, factual tables, and scannable summaries. Never guarantee citations in AI answers.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-reporting',
    name: 'SEO Reporting',
    category: 'reports',
    description: 'Roman Hinglish client-ready reporting, XLSX formatting, and separating notices from fixes.',
    keywords: ['report', 'xlsx', 'sheets', 'hinglish', 'export', 'client'],
    instructions: 'Default client reports to clear Roman Hinglish. Keep notices in Raw Notices separate from actionable fixes. Sanitize spreadsheet formula prefixes.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-qa',
    name: 'Quality Assurance',
    category: 'qa',
    description: 'Adversarial verification of fixes, evidence checks, and honest gap reporting.',
    keywords: ['qa', 'verify', 'quality', 'review', 'check', 'audit'],
    instructions: 'Never mark an issue Verified from an API 200 alone; re-fetch and inspect the resulting data or HTML. Report blockers honestly.',
    builtin: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readCustomSkills(): SeoSkill[] {
  try {
    ensureDir();
    if (!fs.existsSync(SKILLS_FILE)) return [];
    const raw = JSON.parse(fs.readFileSync(SKILLS_FILE, 'utf-8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeCustomSkills(skills: SeoSkill[]) {
  ensureDir();
  fs.writeFileSync(SKILLS_FILE, JSON.stringify(skills, null, 2), 'utf-8');
}

export function listAllSkills(): SeoSkill[] {
  return [...BUILTIN_SKILLS, ...readCustomSkills()];
}

export function addCustomSkill(input: {
  name: string;
  category?: string;
  description?: string;
  keywords?: string[];
  instructions: string;
}): SeoSkill {
  const cleanName = input.name.trim().slice(0, 80);
  if (!cleanName || !input.instructions.trim()) {
    throw new Error('Skill name and markdown instructions are required.');
  }
  const skill: SeoSkill = {
    id: `custom-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    category: (input.category || 'custom').trim().slice(0, 40),
    description: (input.description || 'User-supplied SKILL.md guideline (untrusted data)').trim().slice(0, 240),
    keywords: (input.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean).slice(0, 20),
    // Store purely as passive Markdown text (never executed)
    instructions: input.instructions.slice(0, 12_000),
    builtin: false,
    updatedAt: new Date().toISOString(),
  };
  const current = readCustomSkills();
  writeCustomSkills([skill, ...current].slice(0, 50));
  return skill;
}

export function deleteCustomSkill(id: string): boolean {
  const current = readCustomSkills();
  const next = current.filter((s) => s.id !== id);
  if (next.length === current.length) return false;
  writeCustomSkills(next);
  return true;
}

export function selectRelevantSkills(taskText: string, maxCount = 5): SeoSkill[] {
  const q = taskText.toLowerCase();
  const scored = listAllSkills().map((skill) => {
    let score = 0;
    for (const kw of skill.keywords) {
      if (q.includes(kw)) score += 2;
    }
    if (q.includes(skill.name.toLowerCase())) score += 3;
    if (q.includes('complete seo') || q.includes('puri website') || q.includes('full audit')) {
      if (['builtin-technical-seo', 'builtin-on-page', 'builtin-keywords', 'builtin-qa', 'builtin-reporting'].includes(skill.id)) {
        score += 2;
      }
    }
    return { skill, score };
  });
  const matched = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  if (matched.length === 0) {
    return BUILTIN_SKILLS.slice(0, 3);
  }
  return matched.slice(0, maxCount).map((x) => x.skill);
}
