export type AuditMode = 'live' | 'offline-html';

export type CrawlPhase =
  | 'init'
  | 'robots'
  | 'sitemap'
  | 'crawling'
  | 'analyzing'
  | 'done';

export type CrawlStatus = 'idle' | 'running' | 'completed' | 'cancelled' | 'failed';

export interface CrawlProgress {
  jobId: string;
  status: CrawlStatus;
  phase: CrawlPhase;
  message: string;
  discoveredCount: number;
  crawledCount: number;
  errorCount: number;
  maxPages: number;
  currentUrl?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface CrawlOptions {
  seedUrl: string;
  maxPages: number;
  rateLimitMs: number;
  timeoutMs: number;
  respectRobots: boolean;
  checkExternalLinks: boolean;
  stripTrackingParams: boolean;
}

export type IssueSeverity = 'critical' | 'warning' | 'notice';

export type IssueCategory =
  | 'technical'
  | 'on-page'
  | 'content'
  | 'schema'
  | 'links'
  | 'indexability'
  | 'performance';

export interface SeoIssue {
  id: string;
  code: string;
  severity: IssueSeverity;
  category: IssueCategory;
  title: string;
  description: string;
  affectedUrl: string;
  evidence: string;
  recommendation: string;
  impactScore: number; // 1-10
  effort: 'low' | 'medium' | 'high';
}

export interface SchemaItem {
  type: string;
  raw: Record<string, unknown>;
  valid: boolean;
  issues: string[];
}

export interface LinkEdge {
  from: string;
  to: string;
  anchorText: string;
  isExternal: boolean;
  isNofollow: boolean;
  statusCode?: number;
}

export interface CrawledPage {
  url: string;
  finalUrl: string;
  path: string;
  status: number;
  redirectChain: string[];
  contentType: string;
  responseTimeMs: number;
  sizeBytes: number;
  depth: number;
  indexable: boolean;
  robotsBlocked: boolean;
  title: string;
  titleLength: number;
  metaDescription: string;
  metaDescriptionLength: number;
  metaRobots: string;
  xRobotsTag: string;
  canonical: string;
  canonicalStatus: 'self' | 'external' | 'missing' | 'mismatch' | 'redirect';
  h1: string[];
  h2: string[];
  h3: string[];
  wordCount: number;
  textHtmlRatio: number;
  lang: string;
  viewport: string;
  openGraph: {
    title: string;
    description: string;
    image: string;
    type: string;
  };
  imageCount: number;
  imagesMissingAlt: number;
  internalLinksCount: number;
  externalLinksCount: number;
  inboundLinksCount: number;
  internalPageRank?: number;
  isNonEditorial?: boolean;
  schemas: SchemaItem[];
  topKeywords: Array<{ term: string; count: number; density: number }>;
  contentHash: string;
  issues: SeoIssue[];
  fetchedAt: string;
  // Retained optionally for offline HTML editing/download workflows
  rawHtml?: string;
}

export interface KeywordOpportunity {
  phrase: string;
  frequency: number;
  pagesCount: number;
  avgDensity: number;
  intent: 'informational' | 'commercial' | 'transactional' | 'navigational';
  sampleUrls: string[];
  clusterId?: string;
}

export interface TopicCluster {
  id: string;
  label: string;
  pillarUrl: string;
  keywords: string[];
  pages: string[];
  avgWordCount: number;
  internalLinkCoverage: number; // 0-100
}

export interface InternalLinkSuggestion {
  id: string;
  fromUrl: string;
  toUrl: string;
  suggestedAnchor: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
}

export interface DuplicateGroup {
  type: 'title' | 'meta-description' | 'content';
  value: string;
  urls: string[];
}

export interface AuditSummary {
  healthScore: number; // 0-100
  technicalScore: number;
  onPageScore: number;
  contentScore: number;
  schemaScore: number;
  totalPages: number;
  indexablePages: number;
  nonIndexablePages: number;
  redirectPages: number;
  brokenPages: number;
  orphanPages: number;
  criticalCount: number;
  warningCount: number;
  noticeCount: number;
  avgResponseTimeMs: number;
  avgWordCount: number;
  pagesWithSchema: number;
  totalInternalLinks: number;
  totalExternalLinks: number;
  robotsFound: boolean;
  sitemapFound: boolean;
  sitemapUrlCount: number;
}

export interface RegressionDiff {
  baselineAuditId: string;
  baselineCreatedAt: string;
  currentAuditId: string;
  currentCreatedAt: string;
  healthScoreDelta: number;
  pagesDelta: number;
  criticalDelta: number;
  warningDelta: number;
  resolvedIssues: SeoIssue[];
  newIssues: SeoIssue[];
  addedUrls: string[];
  removedUrls: string[];
  statusChanges: Array<{ url: string; from: number; to: number }>;
}

export type SpecialistRole =
  | 'technical'
  | 'keywords'
  | 'onpage'
  | 'content'
  | 'competitors'
  | 'schema'
  | 'internal-links'
  | 'quality-reviewer';

export interface SpecialistNote {
  role: SpecialistRole;
  title: string;
  status: 'completed' | 'error';
  content: string;
  evidenceUsedCount: number;
  model: string;
  generatedAt: string;
}

export interface AuditResult {
  id: string;
  domain: string;
  seedUrl: string;
  mode: AuditMode;
  createdAt: string;
  progress: CrawlProgress;
  summary: AuditSummary;
  robotsTxt?: string;
  sitemapUrls: string[];
  pages: CrawledPage[];
  issues: SeoIssue[];
  links: LinkEdge[];
  duplicates: DuplicateGroup[];
  keywords: KeywordOpportunity[];
  clusters: TopicCluster[];
  linkSuggestions: InternalLinkSuggestion[];
  externalLinksChecked?: Array<{
    url: string;
    status: number;
    error?: string;
    sourcePages: string[];
  }>;
  regression?: RegressionDiff;
  specialistNotes?: Partial<Record<SpecialistRole, SpecialistNote>>;
  businessProfile?: BusinessProfile;
  competitors?: CompetitorRecord[];
  existingBacklinks?: BacklinkRecord[];
  backlinkOpportunities?: BacklinkOpportunity[];
  blogTopics?: BlogTopicBrief[];
  localAeoGeo?: LocalAeoGeoAnalysis;
  thirtyDayPlan?: SeoPlanDay[];
  adversarialReview?: AdversarialReviewSummary;
}

export type TaskStatus =
  | 'todo'
  | 'in-progress'
  | 'done'
  | 'ignored'
  | 'Proposed'
  | 'Requires Website Access'
  | 'Requires Source Files'
  | 'Requires Approval'
  | 'Approved'
  | 'In Progress'
  | 'Applied'
  | 'Verified'
  | 'Failed'
  | 'Rolled Back'
  | 'Unsupported';

export interface ImplementationTask {
  id: string;
  auditId: string;
  issueCode: string;
  title: string;
  affectedUrl: string;
  severity: IssueSeverity;
  category: IssueCategory;
  recommendation: string;
  status: TaskStatus;
  notes?: string;
  responsible?: string;
  afterEvidence?: string;
  updatedAt: string;
}

export type ReportType =
  | 'complete-audit'
  | 'technical-seo'
  | 'keyword-research'
  | 'on-page-seo'
  | 'content-strategy'
  | 'competitor-analysis'
  | 'schema-report'
  | 'internal-linking'
  | 'implementation-tracker'
  | 'final-client';

export interface ReportSection {
  heading: string;
  body: string;
  table?: {
    columns: string[];
    rows: string[][];
  };
}

export interface GeneratedReport {
  type: ReportType;
  title: string;
  subtitle: string;
  domain: string;
  generatedAt: string;
  markdown: string;
  csv: string;
  csvFilename: string;
  sections: ReportSection[];
  noticesExcluded: boolean;
  stats: Array<{ label: string; value: string | number }>;
}

export interface PageSpeedMetric {
  id: string;
  url: string;
  strategy: 'mobile' | 'desktop';
  source: 'pagespeed-api' | 'uploaded-json';
  fetchedAt: string;
  performanceScore: number | null;
  seoScore: number | null;
  accessibilityScore: number | null;
  bestPracticesScore: number | null;
  lcpMs: number | null;
  cls: number | null;
  inpMs: number | null;
  fcpMs: number | null;
  ttfbMs: number | null;
  tbtMs: number | null;
  opportunities: Array<{
    id: string;
    title: string;
    description: string;
    savingsMs?: number;
    savingsBytes?: number;
    score?: number | null;
  }>;
  diagnostics: Array<{
    id: string;
    title: string;
    displayValue?: string;
  }>;
}

export interface ResearchResult {
  kind: 'keywords' | 'competitors' | 'backlinks' | 'plan';
  target: string;
  model: string;
  generatedAt: string;
  content: string;
  sources: Array<{ url: string; title?: string }>;
  caveat: string;
}

export interface PatchProposal {
  platform: 'html' | 'wordpress';
  affectedUrl: string;
  issue: string;
  summary: string;
  beforeSnippet: string;
  afterSnippet: string;
  instructions: string[];
  riskLevel: 'low' | 'medium' | 'high';
  readOnlyNotice: string;
  model: string;
  generatedAt: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  timestamp?: string;
}

export interface BusinessProfile {
  name: string;
  industry: string;
  platform: string;
  targetAudience: string;
  summary: string;
}

export interface CompetitorRecord {
  name: string;
  websiteUrl: string;
  targetKeyword: string;
  discoveryLabel: string;
  organicPosition?: number | string | null;
  strengths: string[];
  contentGaps: string[];
}

export interface BacklinkRecord {
  id: string;
  sourceUrl: string;
  sourceDomain: string;
  targetUrl: string;
  anchorText: string;
  rel: 'dofollow' | 'nofollow' | 'sponsored' | 'ugc' | 'unknown';
  status: 'active' | 'lost' | 'pending' | 'unknown';
  importedFrom: string;
  verifiedAt?: string;
}

export interface BacklinkOpportunity {
  websiteName: string;
  websiteUrl: string;
  submissionOrContactUrl: string;
  opportunityType: string;
  costModel: string;
  priority: 'high' | 'medium' | 'low';
  status: string;
}

export interface BlogTopicBrief {
  id: string;
  title: string;
  targetUrlSlug: string;
  primaryKeyword: string;
  supportingKeywords: string[];
  searchIntent: 'informational' | 'commercial' | 'transactional' | 'navigational';
  outline: string[];
  internalLinkTargets: string[];
  wordCountTarget: number;
  priority: 'high' | 'medium' | 'low';
  briefSummary: string;
}

export interface LocalAeoGeoAnalysis {
  isLocalBusinessLikely: boolean;
  localSignalsFound: string[];
  localGaps: string[];
  aeoScore: number;
  aeoFindings: string[];
  geoScore: number;
  geoFindings: string[];
  recommendations: string[];
}

export interface SeoPlanDay {
  day: number;
  week: number;
  phase:
    | 'Technical & Access'
    | 'Keywords & Competitors'
    | 'On-Page & Content'
    | 'Links & Authority'
    | 'Review & Verification';
  title: string;
  objective: string;
  deliverables: string[];
  targetUrls: string[];
  primaryKeyword: string;
  responsible: string;
  status: TaskStatus;
  canAutomate: boolean;
}

export interface AdversarialReviewSummary {
  passed: boolean;
  warnings: string[];
  evidenceGaps: string[];
  reviewedAt: string;
  summary: string;
}

export interface ExternalAnalyticsSnapshot {
  gscQueries?: Array<{
    query: string;
    page?: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }>;
  ga4Pages?: Array<{
    page: string;
    sessions: number;
    users: number;
    engagementRate: number;
    conversions: number;
  }>;
  importedAt?: string;
  sourceLabel?: string;
}

export type AutonomousStepKey =
  | 'platform-detection'
  | 'crawl-audit'
  | 'technical-onpage'
  | 'keyword-research'
  | 'competitor-research'
  | 'backlink-opportunities'
  | 'content-gaps-briefs'
  | 'local-aeo-geo'
  | 'thirty-day-plan'
  | 'adversarial-review'
  | 'report-ready';

export interface AutonomousStep {
  key: AutonomousStepKey;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'warning' | 'failed';
  message: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface AutonomousRunState {
  runId: string;
  url: string;
  status: 'running' | 'completed' | 'failed';
  steps: AutonomousStep[];
  auditId?: string;
  promptMessage?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface WordPressPluginInfo {
  yoastDetected: boolean;
  rankMathDetected: boolean;
  elementorDetected: boolean;
  aioseoDetected: boolean;
  restMetaFields: string[];
  connectorPluginDetected: boolean;
  detectedPlugins: string[];
  notes: string[];
}

export interface WordPressSessionInfo {
  sessionToken: string;
  siteUrl: string;
  apiRoot: string;
  username: string;
  displayName: string;
  roles: string[];
  capabilities: string[];
  canEditPosts: boolean;
  canEditPages: boolean;
  canPublishPosts: boolean;
  canUploadMedia: boolean;
  canEditOthersPosts: boolean;
  plugins: WordPressPluginInfo;
  accessibleCounts: { pages: number; posts: number; media: number };
  connectedAt: string;
  expiresAt: string;
}

export interface WordPressContentItem {
  id: number;
  type: 'page' | 'post';
  slug: string;
  link: string;
  title: string;
  status: string;
  modified: string;
  isElementor: boolean;
  hasRawContent: boolean;
  excerpt: string;
  seoMeta: Record<string, unknown>;
}

export interface WordPressChangeProposal {
  id: string;
  batchId: string;
  itemId: number;
  itemType: 'page' | 'post';
  targetUrl: string;
  field: 'title' | 'excerpt' | 'content' | 'meta_description' | 'seo_title' | string;
  label: string;
  beforeValue: string;
  afterValue: string;
  riskLevel: 'low' | 'medium' | 'high';
  supported: boolean;
  unsupportedReason?: string;
  status: TaskStatus;
  backupId?: string;
  appliedAt?: string;
  verifiedAt?: string;
  verificationEvidence?: string;
  error?: string;
}

export interface WordPressBatch {
  id: string;
  siteUrl: string;
  createdAt: string;
  approved: boolean;
  approvedAt?: string;
  publishMode: 'draft' | 'live';
  proposals: WordPressChangeProposal[];
  auditLog: Array<{
    at: string;
    action: string;
    proposalId: string;
    detail: string;
  }>;
}

export interface HtmlZipFileSummary {
  path: string;
  sizeBytes: number;
  isHtml: boolean;
  isEditable: boolean;
  title?: string;
  metaDescription?: string;
  h1Count?: number;
  imagesMissingAlt?: number;
  hasCanonical?: boolean;
  hasSchema?: boolean;
}

export interface HtmlChangeProposal {
  id: string;
  filePath: string;
  changeType: 'title' | 'meta_description' | 'canonical' | 'h1' | 'custom' | string;
  description: string;
  beforeSnippet: string;
  afterSnippet: string;
  approved: boolean;
  status: TaskStatus;
}

export interface HtmlZipSessionSummary {
  sessionId: string;
  originalZipName: string;
  domain: string;
  uploadedAt: string;
  fileCount: number;
  totalBytes: number;
  htmlFileCount: number;
  files: HtmlZipFileSummary[];
  proposals: HtmlChangeProposal[];
  appliedCount: number;
}

