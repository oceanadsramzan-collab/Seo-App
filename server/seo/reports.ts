import type {
  AuditResult,
  GeneratedReport,
  ImplementationTask,
  ReportSection,
  ReportType,
  SeoIssue,
} from '../../shared/types.ts';

export interface ReportCatalogItem {
  type: ReportType;
  title: string;
  description: string;
  excludesNotices: boolean;
}

export const REPORT_CATALOG: ReportCatalogItem[] = [
  {
    type: 'complete-audit',
    title: 'Complete SEO Audit',
    description: 'Executive summary, scores, priority issues (notices excluded), and page inventory.',
    excludesNotices: true,
  },
  {
    type: 'technical-seo',
    title: 'Technical SEO Report',
    description: 'Crawlability, status codes, redirects, canonicals, robots.txt, and sitemap coverage.',
    excludesNotices: true,
  },
  {
    type: 'keyword-research',
    title: 'Keyword Research Report',
    description: 'Extracted keyword phrases, frequency, page counts, density, and search intent.',
    excludesNotices: false,
  },
  {
    type: 'on-page-seo',
    title: 'On-Page SEO Report',
    description: 'Title tags, meta descriptions, H1 hierarchy, duplicates, and image alt coverage.',
    excludesNotices: true,
  },
  {
    type: 'content-strategy',
    title: 'Content Strategy & Clusters',
    description: 'Topic clusters, pillar pages, word count benchmarks, and thin content priorities.',
    excludesNotices: true,
  },
  {
    type: 'competitor-analysis',
    title: 'Competitor Analysis Brief',
    description: 'AI specialist competitor notes and market positioning evidence.',
    excludesNotices: false,
  },
  {
    type: 'schema-report',
    title: 'Structured Data (Schema) Report',
    description: 'JSON-LD coverage by page, validation issues, and schema recommendations.',
    excludesNotices: false,
  },
  {
    type: 'internal-linking',
    title: 'Internal Linking Report',
    description: 'Orphan pages, inbound link distribution, and cluster linking suggestions.',
    excludesNotices: true,
  },
  {
    type: 'implementation-tracker',
    title: 'Implementation Action Tracker',
    description: 'Current status of tracked SEO fixes with priorities and recommendations.',
    excludesNotices: true,
  },
  {
    type: 'final-client',
    title: 'Final Client Deliverable',
    description: 'Client-ready narrative report combining metrics, top fixes, and specialist notes.',
    excludesNotices: true,
  },
];

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(columns: string[], rows: string[][]): string {
  return [columns.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\n');
}

function toMarkdownTable(columns: string[], rows: string[][]): string {
  if (rows.length === 0) return '_No rows available._';
  const header = `| ${columns.join(' | ')} |`;
  const sep = `| ${columns.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`).join('\n');
  return `${header}\n${sep}\n${body}`;
}

function issueTable(issues: SeoIssue[]): { columns: string[]; rows: string[][] } {
  return {
    columns: ['Severity', 'Category', 'Issue', 'URL', 'Evidence', 'Recommendation'],
    rows: issues.slice(0, 150).map((i) => [
      i.severity.toUpperCase(),
      i.category,
      i.title,
      i.affectedUrl,
      i.evidence,
      i.recommendation,
    ]),
  };
}

export function buildReport(
  audit: AuditResult,
  type: ReportType,
  tasks: ImplementationTask[] = [],
  externalSummary: Record<string, unknown> = {}
): GeneratedReport {
  const meta = REPORT_CATALOG.find((r) => r.type === type) ?? REPORT_CATALOG[0];
  const actionableIssues = audit.issues.filter((i) => i.severity !== 'notice');
  const sections: ReportSection[] = [];
  let csv = '';
  const stats: GeneratedReport['stats'] = [
    { label: 'Health Score', value: `${audit.summary.healthScore}/100` },
    { label: 'Pages Crawled', value: audit.summary.totalPages },
    { label: 'Critical Issues', value: audit.summary.criticalCount },
    { label: 'Warnings', value: audit.summary.warningCount },
  ];

  if (type === 'complete-audit' || type === 'final-client') {
    sections.push({
      heading: 'Executive Summary',
      body: `Audit completed for **${audit.domain}** (${audit.mode === 'live' ? 'Live Crawl' : 'Offline HTML Import'}). Overall health score is **${audit.summary.healthScore}/100** across **${audit.summary.totalPages}** URLs (${audit.summary.indexablePages} indexable). Informational notices are excluded from the action list below to keep execution focused on critical issues and warnings.`,
    });
    const tbl = issueTable(actionableIssues);
    sections.push({
      heading: `Priority Action Items (${actionableIssues.length})`,
      body: 'Ordered by severity and estimated SEO impact.',
      table: tbl,
    });
    csv = toCsv(tbl.columns, tbl.rows);

    if (type === 'final-client' && audit.specialistNotes) {
      for (const note of Object.values(audit.specialistNotes)) {
        if (!note || note.status !== 'completed') continue;
        sections.push({
          heading: `Specialist Review: ${note.title}`,
          body: note.content,
        });
      }
    }
  } else if (type === 'technical-seo') {
    const techIssues = actionableIssues.filter((i) =>
      ['technical', 'indexability', 'performance'].includes(i.category)
    );
    sections.push({
      heading: 'Crawl & Indexability Overview',
      body: `robots.txt: **${audit.summary.robotsFound ? 'Found' : 'Not found'}** | XML Sitemap: **${audit.summary.sitemapFound ? `Found (${audit.summary.sitemapUrlCount} URLs)` : 'Not found'}** | Broken URLs: **${audit.summary.brokenPages}** | Redirects: **${audit.summary.redirectPages}** | Avg Response: **${audit.summary.avgResponseTimeMs}ms**.`,
    });
    const tbl = issueTable(techIssues);
    sections.push({ heading: `Technical Issues (${techIssues.length})`, body: 'Notices excluded.', table: tbl });
    csv = toCsv(tbl.columns, tbl.rows);
  } else if (type === 'keyword-research') {
    const tbl = {
      columns: ['Phrase', 'Frequency', 'Pages', 'Avg Density %', 'Intent', 'Sample URL'],
      rows: audit.keywords.map((k) => [
        k.phrase,
        String(k.frequency),
        String(k.pagesCount),
        String(k.avgDensity),
        k.intent,
        k.sampleUrls[0] ?? '',
      ]),
    };
    sections.push({
      heading: 'Extracted Keyword Opportunities',
      body: 'Derived directly from crawled page content (no third-party search volume claims included).',
      table: tbl,
    });
    csv = toCsv(tbl.columns, tbl.rows);
  } else if (type === 'on-page-seo') {
    const onPageIssues = actionableIssues.filter((i) => i.category === 'on-page');
    const tbl = issueTable(onPageIssues);
    sections.push({
      heading: `On-Page Optimization Issues (${onPageIssues.length})`,
      body: 'Titles, meta descriptions, H1 hierarchy, duplicates, and image alt attributes (notices excluded).',
      table: tbl,
    });
    csv = toCsv(tbl.columns, tbl.rows);
  } else if (type === 'content-strategy') {
    const tbl = {
      columns: ['Cluster', 'Pillar URL', 'Pages', 'Avg Word Count', 'Internal Link Coverage %', 'Top Keywords'],
      rows: audit.clusters.map((c) => [
        c.label,
        c.pillarUrl,
        String(c.pages.length),
        String(c.avgWordCount),
        `${c.internalLinkCoverage}%`,
        c.keywords.slice(0, 5).join(', '),
      ]),
    };
    sections.push({
      heading: 'Topic Clusters & Pillar Architecture',
      body: `Average word count across site: **${audit.summary.avgWordCount}**.`,
      table: tbl,
    });
    csv = toCsv(tbl.columns, tbl.rows);
  } else if (type === 'competitor-analysis') {
    const note = audit.specialistNotes?.competitors?.content ?? 'Run the Competitors AI specialist or grounded Competitor Research panel to populate external competitive insights.';
    sections.push({ heading: 'Competitive Landscape Notes', body: note });
    const rows = Object.entries(externalSummary).map(([k, v]) => [k, String(v)]);
    csv = toCsv(['Metric', 'Value'], rows.length ? rows : [['Domain', audit.domain], ['Health Score', String(audit.summary.healthScore)]]);
  } else if (type === 'schema-report') {
    const tbl = {
      columns: ['URL', 'Schema Types', 'Valid Count', 'Issues'],
      rows: audit.pages.map((p) => [
        p.finalUrl,
        p.schemas.map((s) => s.type).join(', ') || 'None',
        String(p.schemas.filter((s) => s.valid).length),
        p.schemas.flatMap((s) => s.issues).join(' | ') || 'OK',
      ]),
    };
    sections.push({
      heading: 'JSON-LD Structured Data Inventory',
      body: `**${audit.summary.pagesWithSchema} / ${audit.summary.totalPages}** pages contain JSON-LD markup.`,
      table: tbl,
    });
    csv = toCsv(tbl.columns, tbl.rows);
  } else if (type === 'internal-linking') {
    const tbl = {
      columns: ['Priority', 'From URL', 'To URL', 'Suggested Anchor', 'Reason'],
      rows: audit.linkSuggestions.map((s) => [s.priority.toUpperCase(), s.fromUrl, s.toUrl, s.suggestedAnchor, s.reason]),
    };
    sections.push({
      heading: 'Internal Link Graph Summary',
      body: `Internal links: **${audit.summary.totalInternalLinks}** | External links: **${audit.summary.totalExternalLinks}** | Orphan pages: **${audit.summary.orphanPages}**.`,
      table: tbl,
    });
    csv = toCsv(tbl.columns, tbl.rows);
  } else if (type === 'implementation-tracker') {
    const tbl = {
      columns: ['Status', 'Severity', 'Category', 'Task', 'Affected URL', 'Recommendation'],
      rows: tasks.map((t) => [t.status, t.severity, t.category, t.title, t.affectedUrl, t.recommendation]),
    };
    sections.push({
      heading: `Implementation Tracker (${tasks.length} tasks)`,
      body: 'Tasks synced from your workspace tracker.',
      table: tbl,
    });
    csv = toCsv(tbl.columns, tbl.rows);
  }

  const markdownParts: string[] = [
    `# ${meta.title} — ${audit.domain}`,
    `Generated: ${new Date().toISOString()} | Mode: ${audit.mode} | Health Score: ${audit.summary.healthScore}/100`,
    meta.excludesNotices ? '_Note: Informational notices are excluded from this actionable report._' : '',
    '',
  ];

  for (const sec of sections) {
    markdownParts.push(`## ${sec.heading}`);
    markdownParts.push(sec.body);
    if (sec.table) {
      markdownParts.push('');
      markdownParts.push(toMarkdownTable(sec.table.columns, sec.table.rows));
    }
    markdownParts.push('');
  }

  return {
    type,
    title: meta.title,
    subtitle: meta.description,
    domain: audit.domain,
    generatedAt: new Date().toISOString(),
    markdown: markdownParts.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n'),
    csv,
    csvFilename: `${audit.domain.replace(/[^a-z0-9.-]/gi, '_')}-${type}.csv`,
    sections,
    noticesExcluded: meta.excludesNotices,
    stats,
  };
}
