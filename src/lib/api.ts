import type {
  AuditResult,
  AutonomousRunState,
  ChatMessage,
  CrawlProgress,
  GeneratedReport,
  HtmlChangeProposal,
  HtmlZipSessionSummary,
  ImplementationTask,
  PageSpeedMetric,
  PatchProposal,
  RegressionDiff,
  ReportType,
  ResearchResult,
  SpecialistRole,
  WordPressBatch,
  WordPressChangeProposal,
  WordPressContentItem,
  WordPressSessionInfo,
} from '../../shared/types.ts';

async function jsonRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { error?: string }).error || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export interface HealthResponse {
  ok: boolean;
  geminiConfigured: boolean;
  pageSpeedKeyConfigured: boolean;
  maxCrawlPages: number;
  readOnlyDefault: boolean;
  reportsAvailable: number;
  specialistsAvailable: number;
}

export const api = {
  health: () => jsonRequest<HealthResponse>('/api/health'),

  startCrawl: (payload: {
    seedUrl: string;
    maxPages?: number;
    rateLimitMs?: number;
    timeoutMs?: number;
    respectRobots?: boolean;
    checkExternalLinks?: boolean;
    stripTrackingParams?: boolean;
    baselineAuditId?: string;
  }) =>
    jsonRequest<{ jobId: string; progress: CrawlProgress }>('/api/crawl/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  crawlStatus: (jobId: string) =>
    jsonRequest<{
      jobId: string;
      progress: CrawlProgress;
      auditId: string | null;
      error: string | null;
    }>(`/api/crawl/${encodeURIComponent(jobId)}/status`),

  cancelCrawl: (jobId: string) =>
    jsonRequest<{ ok: boolean; message: string }>(`/api/crawl/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),

  getAudit: (id: string) => jsonRequest<{ audit: AuditResult }>(`/api/audits/${encodeURIComponent(id)}`),

  syncAudit: (audit: AuditResult) =>
    jsonRequest<{ ok: boolean; id: string }>('/api/audits/sync', {
      method: 'POST',
      body: JSON.stringify({ audit }),
    }),

  offlineHtmlAudit: (payload: {
    domain: string;
    documents: Array<{ url: string; html: string; status?: number; contentType?: string }>;
  }) =>
    jsonRequest<{ audit: AuditResult }>('/api/audit/offline-html', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  regression: (baseline: AuditResult, current: AuditResult) =>
    jsonRequest<{ diff: RegressionDiff }>('/api/audit/regression', {
      method: 'POST',
      body: JSON.stringify({ baseline, current }),
    }),

  generateReport: (payload: {
    auditId?: string;
    audit?: AuditResult;
    type: ReportType;
    tasks?: ImplementationTask[];
    externalSummary?: Record<string, unknown>;
  }) =>
    jsonRequest<{ report: GeneratedReport }>('/api/reports/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  downloadXlsx: async (payload: {
    audit: AuditResult;
    tasks: ImplementationTask[];
    language: 'hinglish' | 'english';
  }): Promise<{ blob: Blob; filename: string }> => {
    const res = await fetch('/api/reports/xlsx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        auditId: payload.audit.id,
        audit: payload.audit,
        tasks: payload.tasks,
        language: payload.language,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `XLSX export failed (${res.status})` }));
      throw new Error((err as { error?: string }).error || 'XLSX export failed.');
    }
    const blob = await res.blob();
    const filename = `${payload.audit.domain.replace(/[^a-z0-9.-]/gi, '_')}-seo-report-${payload.language}.xlsx`;
    return { blob, filename };
  },

  analyzePageSpeed: (url: string, strategy: 'mobile' | 'desktop') =>
    jsonRequest<{ metrics: PageSpeedMetric }>('/api/pagespeed/analyze', {
      method: 'POST',
      body: JSON.stringify({ url, strategy }),
    }),

  parsePageSpeedJson: (payload: Record<string, unknown>, strategy: 'mobile' | 'desktop') =>
    jsonRequest<{ metrics: PageSpeedMetric }>('/api/pagespeed/parse', {
      method: 'POST',
      body: JSON.stringify({ payload, strategy }),
    }),

  runSpecialist: (payload: {
    role: SpecialistRole;
    audit: AuditResult;
    externalContextSummary?: string;
  }) =>
    jsonRequest<{
      role: SpecialistRole;
      title: string;
      content: string;
      evidenceUsedCount: number;
      model: string;
      generatedAt: string;
    }>('/api/ai/specialist', {
      method: 'POST',
      body: JSON.stringify({
        role: payload.role,
        auditId: payload.audit.id,
        audit: payload.audit,
        externalContextSummary: payload.externalContextSummary,
      }),
    }),

  research: (auditId: string, kind: 'keywords' | 'competitors' | 'backlinks' | 'plan', target: string) =>
    jsonRequest<ResearchResult>('/api/seo/research', {
      method: 'POST',
      body: JSON.stringify({ auditId, kind, target }),
    }),

  chat: (payload: {
    question: string;
    audit: AuditResult | null;
    history: ChatMessage[];
  }) =>
    jsonRequest<{ answer: string; model: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({
        question: payload.question,
        auditId: payload.audit?.id,
        audit: payload.audit ?? undefined,
        history: payload.history.map((m) => ({ role: m.role, content: m.content })),
      }),
    }),

  patchProposal: (payload: {
    audit: AuditResult;
    affectedUrl: string;
    issue: string;
    recommendedFix: string;
    platform: 'html' | 'wordpress';
  }) =>
    jsonRequest<{ proposal: PatchProposal }>('/api/ai/patch', {
      method: 'POST',
      body: JSON.stringify({
        auditId: payload.audit.id,
        audit: payload.audit,
        affectedUrl: payload.affectedUrl,
        issue: payload.issue,
        recommendedFix: payload.recommendedFix,
        platform: payload.platform,
      }),
    }),

  // Autonomous AI SEO Employee
  startAutonomous: (url: string, maxPages = 25) =>
    jsonRequest<{ run: AutonomousRunState }>('/api/autonomous/start', {
      method: 'POST',
      body: JSON.stringify({ url, maxPages }),
    }),

  autonomousStatus: (runId: string) =>
    jsonRequest<{ run: AutonomousRunState }>(`/api/autonomous/${encodeURIComponent(runId)}/status`),

  // WordPress Access (credentials sent once to server memory session only)
  wpConnect: (payload: { siteUrl: string; username: string; appPassword: string }) =>
    jsonRequest<{ session: WordPressSessionInfo }>('/api/wp/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  wpDisconnect: (sessionToken: string) =>
    jsonRequest<{ ok: boolean }>('/api/wp/disconnect', {
      method: 'POST',
      body: JSON.stringify({ sessionToken }),
    }),

  wpContent: (sessionToken: string) =>
    jsonRequest<{ items: WordPressContentItem[] }>('/api/wp/content', {
      method: 'POST',
      body: JSON.stringify({ sessionToken }),
    }),

  wpMedia: (sessionToken: string) =>
    jsonRequest<{ items: Array<{ id: number; sourceUrl: string; altText: string; title: string; mimeType: string }> }>('/api/wp/media', {
      method: 'POST',
      body: JSON.stringify({ sessionToken }),
    }),

  wpGenerateTasks: (payload: { sessionToken: string; audit: AuditResult }) =>
    jsonRequest<{ matchedCount: number; tasks: WordPressBatch }>('/api/wp/generate-tasks', {
      method: 'POST',
      body: JSON.stringify({ sessionToken: payload.sessionToken, auditId: payload.audit.id, audit: payload.audit }),
    }),

  wpPropose: (payload: {
    sessionToken: string;
    itemId: number;
    itemType: 'post' | 'page' | 'media';
    targetUrl: string;
    field: WordPressChangeProposal['field'];
    beforeValue: string;
    afterValue: string;
    publishMode: 'draft' | 'live';
    isElementor?: boolean;
  }) =>
    jsonRequest<{ batch: WordPressBatch }>('/api/wp/propose', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  wpApply: (payload: { sessionToken: string; batchId: string; approved: boolean }) =>
    jsonRequest<{ batch: WordPressBatch }>('/api/wp/apply', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  wpRollback: (payload: { sessionToken: string; batchId: string; proposalId: string }) =>
    jsonRequest<{ batch: WordPressBatch }>('/api/wp/rollback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Autonomous Tool-Calling Agent Engine
  agentTools: () =>
    jsonRequest<{
      tools: Array<{ name: string; description: string; riskLevel: string; requiredPermissions: string[]; verificationMethod: string }>;
      browserAutomation: { available: boolean; reason: string; alternative: string };
    }>('/api/agent/tools'),

  agentRun: (payload: {
    instruction: string;
    url?: string;
    audit?: AuditResult | null;
    wpSessionToken?: string;
    htmlZipSessionId?: string;
    maxTurns?: number;
  }) =>
    jsonRequest<{ run: AgentSessionStateView }>('/api/agent/run', {
      method: 'POST',
      body: JSON.stringify({
        instruction: payload.instruction,
        url: payload.url,
        auditId: payload.audit?.id,
        audit: payload.audit ?? undefined,
        wpSessionToken: payload.wpSessionToken,
        htmlZipSessionId: payload.htmlZipSessionId,
        maxTurns: payload.maxTurns,
      }),
    }),

  agentStatus: (runId: string) =>
    jsonRequest<{ run: AgentSessionStateView }>(`/api/agent/${encodeURIComponent(runId)}/status`),

  agentPause: (runId: string) =>
    jsonRequest<{ run: AgentSessionStateView }>(`/api/agent/${encodeURIComponent(runId)}/pause`, { method: 'POST' }),

  agentResume: (runId: string) =>
    jsonRequest<{ run: AgentSessionStateView }>(`/api/agent/${encodeURIComponent(runId)}/resume`, { method: 'POST' }),

  agentCancel: (runId: string) =>
    jsonRequest<{ run: AgentSessionStateView }>(`/api/agent/${encodeURIComponent(runId)}/cancel`, { method: 'POST' }),

  integrations: () =>
    jsonRequest<{
      integrations: Array<{ id: string; name: string; category: string; status: string; note: string; capabilities: string[] }>;
      browserAutomation: { available: boolean; reason: string; alternative: string };
    }>('/api/integrations'),

  // HTML Website ZIP Editor
  htmlZipUpload: (payload: { filename: string; domain: string; zipBase64: string }) =>
    jsonRequest<{ session: HtmlZipSessionSummary }>('/api/html-zip/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  htmlZipPropose: (payload: {
    sessionId: string;
    filePath: string;
    changeType: HtmlChangeProposal['changeType'];
    newValue: string;
    description?: string;
  }) =>
    jsonRequest<{ session: HtmlZipSessionSummary }>('/api/html-zip/propose', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  htmlZipApply: (payload: { sessionId: string; proposalId: string; approved: boolean }) =>
    jsonRequest<{ session: HtmlZipSessionSummary }>('/api/html-zip/apply', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export interface AgentSessionStateView {
  agentRunId: string;
  instruction: string;
  domain: string;
  status: 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
  turnCount: number;
  maxTurns: number;
  selectedSkills: string[];
  events: Array<{
    id: string;
    at: string;
    phase: string;
    toolName?: string;
    status: 'running' | 'completed' | 'failed' | 'warning' | 'blocked';
    message: string;
    detail?: string;
  }>;
  artifacts: Array<{ type: string; label: string; url?: string; detail?: string }>;
  finalSummary?: string;
  promptMessage?: string;
  auditId?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
  browserAutomationAvailable: boolean;
}
