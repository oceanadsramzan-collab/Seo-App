import { strToU8, zipSync } from 'fflate';
import type { AuditResult, ImplementationTask } from '../../shared/types.ts';

export interface XlsxSheetSpec {
  name: string;
  columns: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

// Sanitize spreadsheet formula injection (=, +, -, @, tab, CR)
export function sanitizeCell(raw: unknown): string {
  const s = String(raw ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colRef(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function safeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet';
  let candidate = cleaned;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${i++}`;
    candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function buildWorksheetXml(sheet: XlsxSheetSpec): string {
  const lastCol = colRef(Math.max(0, sheet.columns.length - 1));
  const lastRow = Math.max(1, sheet.rows.length + 1);
  const colsXml = sheet.columns
    .map((h, idx) => {
      let maxLen = h.length;
      for (let r = 0; r < Math.min(sheet.rows.length, 40); r++) {
        const len = String(sheet.rows[r]?.[idx] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      const width = Math.max(14, Math.min(54, maxLen + 4));
      return `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`;
    })
    .join('');

  const headerCells = sheet.columns
    .map(
      (h, cIdx) =>
        `<c r="${colRef(cIdx)}1" t="inlineStr" s="1"><is><t xml:space="preserve">${xmlEscape(
          sanitizeCell(h)
        )}</t></is></c>`
    )
    .join('');

  const bodyRows = sheet.rows
    .map((row, rIdx) => {
      const rowNum = rIdx + 2;
      const cells = sheet.columns
        .map((_, cIdx) => {
          const val = row[cIdx];
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${colRef(cIdx)}${rowNum}" s="2"><v>${val}</v></c>`;
          }
          const txt = sanitizeCell(val);
          return `<c r="${colRef(cIdx)}${rowNum}" t="inlineStr" s="2"><is><t xml:space="preserve">${xmlEscape(
            txt.slice(0, 3000)
          )}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cells}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>
    <row r="1" ht="24" customHeight="1">${headerCells}</row>
    ${bodyRows}
  </sheetData>
  <autoFilter ref="A1:${lastCol}${lastRow}"/>
</worksheet>`;
}

export function buildXlsxBuffer(sheets: XlsxSheetSpec[]): Uint8Array {
  const used = new Set<string>();
  const normalized = sheets.map((s) => ({ ...s, name: safeSheetName(s.name, used) }));

  const files: Record<string, Uint8Array> = {};

  const overrides = normalized
    .map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${overrides}
</Types>`
  );

  files['_rels/.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  const sheetNodes = normalized
    .map(
      (s, idx) =>
        `<sheet name="${xmlEscape(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('');

  files['xl/workbook.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetNodes}</sheets>
</workbook>`
  );

  const sheetRels = normalized
    .map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('');

  files['xl/_rels/workbook.xml.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheetRels}
  <Relationship Id="rId${normalized.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  files['xl/styles.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`
  );

  normalized.forEach((s, idx) => {
    files[`xl/worksheets/sheet${idx + 1}.xml`] = strToU8(buildWorksheetXml(s));
  });

  return zipSync(files, { level: 6 });
}

function whyImportant(severity: string, category: string): string {
  if (severity === 'critical') {
    return 'Yeh critical issue Google crawling, indexing ya ranking ko directly block kar sakta hai.';
  }
  if (category === 'on-page') return 'Click-through rate (CTR) aur topic relevance ke liye zaroori hai.';
  if (category === 'content') return 'Thin ya duplicate content organic rankings ko kamzor karta hai.';
  if (category === 'schema') return 'Rich results aur search engines ki entity understanding improve hoti hai.';
  if (category === 'links') return 'Internal authority flow aur page discovery improve hoti hai.';
  return 'Search performance aur user experience ke liye important improvement hai.';
}

export function buildSeoWorkbookXlsx(
  audit: AuditResult,
  tasks: ImplementationTask[] = [],
  language: 'hinglish' | 'english' = 'hinglish'
): Uint8Array {
  const isHi = language === 'hinglish';
  const issueCols = isHi
    ? ['Priority', 'Problem kya hai', 'Problem kahan hai', 'Evidence kya hai', 'Problem important kyun hai', 'Kya karna hai', 'Kaise karna hai', 'Kaun karega', 'Status', 'Verification result']
    : ['Priority', 'Issue', 'Affected URL', 'Evidence', 'Why It Matters', 'What To Do', 'How To Fix', 'Owner', 'Status', 'Verification Result'];

  const taskStatusMap = new Map(
    tasks.filter((t) => t.auditId === audit.id).map((t) => [`${t.issueCode}|${t.affectedUrl}`, t])
  );

  const mapIssueRow = (i: AuditResult['issues'][number]) => {
    const task = taskStatusMap.get(`${i.code}|${i.affectedUrl}`);
    const owner = i.category === 'technical' || i.category === 'performance' || i.category === 'schema'
      ? 'Developer / Technical SEO'
      : 'SEO / Content Team';
    return [
      i.severity.toUpperCase(),
      i.title,
      i.affectedUrl,
      i.evidence,
      whyImportant(i.severity, i.category),
      i.recommendation,
      `Staging mein change apply karke re-crawl/verify karein (${i.code}).`,
      task?.responsible || owner,
      task?.status || 'Proposed',
      task?.afterEvidence || 'Pending verification',
    ];
  };

  const critical = audit.issues.filter((i) => i.severity === 'critical');
  const warnings = audit.issues.filter((i) => i.severity === 'warning');
  const notices = audit.issues.filter((i) => i.severity === 'notice');

  const sheets: XlsxSheetSpec[] = [
    {
      name: 'Executive Summary',
      columns: ['Metric', 'Value', 'Note'],
      rows: [
        ['Website Domain', audit.domain, `Mode: ${audit.mode}`],
        ['Audit Date', audit.createdAt, 'Read-only audit snapshot'],
        ['Health Score', audit.summary.healthScore, 'Out of 100 (weighted pillars)'],
        ['Technical Score', audit.summary.technicalScore, 'Crawlability, status, indexability, speed'],
        ['On-Page Score', audit.summary.onPageScore, 'Titles, metas, headings, alts, links'],
        ['Content Score', audit.summary.contentScore, 'Depth & duplication'],
        ['Schema Score', audit.summary.schemaScore, 'JSON-LD syntax & coverage'],
        ['Total Pages Crawled', audit.summary.totalPages, `${audit.summary.indexablePages} indexable`],
        ['Must Fix (Critical)', critical.length, 'Action required immediately'],
        ['Important Improvements', warnings.length, 'Prioritized optimizations'],
        ['Diagnostic Notices', notices.length, 'Excluded from client action sheets (see Raw Notices)'],
        ['robots.txt', audit.summary.robotsFound ? 'Found' : 'Missing', 'Checked at origin root'],
        ['XML Sitemap', audit.summary.sitemapFound ? `Found (${audit.summary.sitemapUrlCount} URLs)` : 'Missing', 'Checked via robots.txt & /sitemap.xml'],
      ],
    },
    { name: 'Must Fix Issues', columns: issueCols, rows: critical.map(mapIssueRow) },
    { name: 'Important Improvements', columns: issueCols, rows: warnings.map(mapIssueRow) },
    {
      name: 'Technical SEO',
      columns: issueCols,
      rows: audit.issues
        .filter((i) => i.severity !== 'notice' && ['technical', 'indexability', 'performance'].includes(i.category))
        .map(mapIssueRow),
    },
    {
      name: 'On-Page SEO',
      columns: ['URL', 'Title', 'Title Len', 'Meta Description', 'Meta Len', 'H1 Count', 'Word Count', 'Images Missing Alt', 'Canonical Status'],
      rows: audit.pages.map((p) => [
        p.finalUrl,
        p.title || 'MISSING',
        p.titleLength,
        p.metaDescription || 'MISSING',
        p.metaDescriptionLength,
        p.h1.length,
        p.wordCount,
        p.imagesMissingAlt,
        p.canonicalStatus,
      ]),
    },
    {
      name: 'Keyword Research',
      columns: ['Primary/Phrase', 'Intent', 'Frequency', 'Pages', 'Avg Density %', 'Source', 'Verified Volume'],
      rows: audit.keywords.map((k) => [
        k.phrase,
        k.intent,
        k.frequency,
        k.pagesCount,
        k.avgDensity,
        'crawled-content (unverified external volume)',
        'Not provided',
      ]),
    },
    {
      name: 'Keyword Mapping',
      columns: ['Target URL', 'Primary Keyword', 'Focus Keyword', 'Supporting Keywords', 'Word Count'],
      rows: audit.pages.map((p) => {
        const primary = p.topKeywords[0]?.term || '';
        return [
          p.finalUrl,
          primary,
          primary,
          p.topKeywords.slice(1, 5).map((k) => k.term).join(', '),
          p.wordCount,
        ];
      }),
    },
    {
      name: 'Competitor Research',
      columns: ['Name', 'Website URL', 'Target Keyword', 'Discovery Label', 'Position', 'Strengths', 'Content Gaps'],
      rows: (audit.competitors ?? []).map((c) => [
        c.name,
        c.websiteUrl,
        c.targetKeyword,
        c.discoveryLabel,
        c.organicPosition ?? 'Not verified',
        c.strengths.join('; '),
        c.contentGaps.join('; '),
      ]),
    },
    {
      name: 'Backlink Analysis',
      columns: ['Source URL', 'Target URL', 'Anchor', 'Rel', 'Status', 'Source'],
      rows: (audit.existingBacklinks ?? []).map((b) => [
        b.sourceUrl,
        b.targetUrl,
        b.anchorText,
        b.rel,
        b.status,
        b.importedFrom,
      ]),
    },
    {
      name: 'Backlink Opportunities',
      columns: ['Website', 'URL', 'Submission/Contact URL', 'Type', 'Cost', 'Priority', 'Status'],
      rows: (audit.backlinkOpportunities ?? []).map((o) => [
        o.websiteName,
        o.websiteUrl,
        o.submissionOrContactUrl,
        o.opportunityType,
        o.costModel,
        o.priority,
        o.status,
      ]),
    },
    {
      name: 'Content Strategy',
      columns: ['Cluster', 'Pillar URL', 'Pages', 'Avg Words', 'Internal Link Coverage %', 'Keywords'],
      rows: audit.clusters.map((c) => [
        c.label,
        c.pillarUrl,
        c.pages.length,
        c.avgWordCount,
        c.internalLinkCoverage,
        c.keywords.join(', '),
      ]),
    },
    {
      name: 'Blog Topics',
      columns: ['Title', 'Slug', 'Primary Keyword', 'Intent', 'Word Target', 'Priority', 'Summary'],
      rows: (audit.blogTopics ?? []).map((b) => [
        b.title,
        b.targetUrlSlug,
        b.primaryKeyword,
        b.searchIntent,
        b.wordCountTarget,
        b.priority,
        b.briefSummary,
      ]),
    },
    {
      name: 'Content Briefs',
      columns: ['Title', 'Primary Keyword', 'Supporting Keywords', 'Outline', 'Internal Link Targets'],
      rows: (audit.blogTopics ?? []).map((b) => [
        b.title,
        b.primaryKeyword,
        b.supportingKeywords.join(', '),
        b.outline.join(' | '),
        b.internalLinkTargets.join(', '),
      ]),
    },
    {
      name: 'Internal Linking',
      columns: ['Priority', 'From URL', 'To URL', 'Suggested Anchor', 'Reason'],
      rows: audit.linkSuggestions.map((l) => [
        l.priority.toUpperCase(),
        l.fromUrl,
        l.toUrl,
        l.suggestedAnchor,
        l.reason,
      ]),
    },
    {
      name: 'Schema SEO',
      columns: ['URL', 'Schema Types', 'Valid Count', 'Validation Issues'],
      rows: audit.pages.map((p) => [
        p.finalUrl,
        p.schemas.map((s) => s.type).join(', ') || 'None',
        p.schemas.filter((s) => s.valid).length,
        p.schemas.flatMap((s) => s.issues).join(' | ') || 'OK',
      ]),
    },
    {
      name: 'Local SEO',
      columns: ['Signal / Finding', 'Detail'],
      rows: audit.localAeoGeo
        ? [
            ['Local Business Likely', audit.localAeoGeo.isLocalBusinessLikely ? 'Yes' : 'No'],
            ...audit.localAeoGeo.localSignalsFound.map((s) => ['Found', s]),
            ...audit.localAeoGeo.localGaps.map((g) => ['Gap', g]),
          ]
        : [['Status', 'Inspect Local SEO tab for live check results.']],
    },
    {
      name: '30-Day SEO Plan',
      columns: ['Day', 'Week', 'Phase', 'Title', 'Objective', 'Target URLs', 'Responsible', 'Status'],
      rows: (audit.thirtyDayPlan ?? []).map((d) => [
        d.day,
        d.week,
        d.phase,
        d.title,
        d.objective,
        d.targetUrls.join(', '),
        d.responsible,
        d.status,
      ]),
    },
    {
      name: 'Implementation Tracker',
      columns: ['Task ID', 'Status', 'Severity', 'Category', 'Title', 'Affected URL', 'Owner', 'Updated At'],
      rows: tasks
        .filter((t) => t.auditId === audit.id)
        .map((t) => [t.id, t.status, t.severity, t.category, t.title, t.affectedUrl, t.responsible ?? '', t.updatedAt]),
    },
    {
      name: 'Before vs After',
      columns: ['URL', 'Status Change', 'Resolved / Notes'],
      rows: audit.regression
        ? audit.regression.statusChanges.map((sc) => [sc.url, `${sc.from} -> ${sc.to}`, 'Baseline comparison'])
        : [['Info', 'No baseline audit attached yet', 'Run a follow-up audit with baseline selected']],
    },
    {
      name: 'Final Report',
      columns: ['Section', 'Summary'],
      rows: [
        ['Overall Health', `${audit.summary.healthScore}/100 across ${audit.summary.totalPages} crawled pages`],
        ['Actionable Issues', `${critical.length} critical, ${warnings.length} warnings (notices excluded)`],
        ['Adversarial Review', audit.adversarialReview?.summary ?? 'Run Quality Review for verification sign-off'],
      ],
    },
    {
      name: 'Raw Notices',
      columns: issueCols,
      rows: notices.map(mapIssueRow),
    },
  ];

  return buildXlsxBuffer(sheets);
}
