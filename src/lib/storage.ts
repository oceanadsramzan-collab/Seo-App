import type {
  AuditResult,
  BacklinkRecord,
  BlogTopicBrief,
  ExternalAnalyticsSnapshot,
  ImplementationTask,
  PageSpeedMetric,
} from '../../shared/types.ts';

const AUDITS_KEY = 'aseo_audits_v1';
const TASKS_KEY = 'aseo_tasks_v1';
const PSI_KEY = 'aseo_psi_v1';
const THEME_KEY = 'aseo_theme_v1';
const SETTINGS_KEY = 'aseo_settings_v1';
const ANALYTICS_KEY = 'aseo_analytics_v1';
const COMPETITORS_KEY = 'aseo_competitors_v1';
const BACKLINKS_KEY = 'aseo_backlinks_v1';
const BRIEFS_KEY = 'aseo_briefs_v1';
const MAX_SAVED_AUDITS = 8;

export interface WorkspaceSettings {
  maxPages: number;
  rateLimitMs: number;
  respectRobots: boolean;
  checkExternalLinks: boolean;
  stripTrackingParams: boolean;
}

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  maxPages: 30,
  rateLimitMs: 1000,
  respectRobots: true,
  checkExternalLinks: false,
  stripTrackingParams: true,
};

export interface ManualCompetitor {
  id: string;
  name: string;
  domain: string;
  targetKeyword: string;
  notes: string;
  addedAt: string;
}

function compactAuditForStorage(audit: AuditResult): AuditResult {
  let totalRaw = 0;
  const pages = audit.pages.map((p) => {
    if (!p.rawHtml) return p;
    totalRaw += p.rawHtml.length;
    if (totalRaw > 1_200_000) {
      const { rawHtml: _drop, ...rest } = p;
      return rest;
    }
    return p;
  });
  return { ...audit, pages, links: audit.links.slice(0, 1000) };
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export const loadSavedAudits = (): AuditResult[] => {
  const val = safeRead<AuditResult[]>(AUDITS_KEY, []);
  return Array.isArray(val) ? val : [];
};

export function saveAudits(audits: AuditResult[]): void {
  const list = audits.slice(0, MAX_SAVED_AUDITS).map(compactAuditForStorage);
  try {
    localStorage.setItem(AUDITS_KEY, JSON.stringify(list));
  } catch {
    try {
      const minimal = list.slice(0, 2).map((a) => ({
        ...a,
        pages: a.pages.map(({ rawHtml: _drop, ...rest }) => rest),
        links: a.links.slice(0, 300),
      }));
      localStorage.setItem(AUDITS_KEY, JSON.stringify(minimal));
    } catch {
      // storage full
    }
  }
}

export const loadTasks = (): ImplementationTask[] => {
  const val = safeRead<ImplementationTask[]>(TASKS_KEY, []);
  return Array.isArray(val) ? val : [];
};
export const saveTasks = (tasks: ImplementationTask[]) => safeWrite(TASKS_KEY, tasks.slice(0, 500));

export const loadPsiMetrics = (): PageSpeedMetric[] => {
  const val = safeRead<PageSpeedMetric[]>(PSI_KEY, []);
  return Array.isArray(val) ? val : [];
};
export const savePsiMetrics = (metrics: PageSpeedMetric[]) => safeWrite(PSI_KEY, metrics.slice(0, 20));

export const loadTheme = (): 'light' | 'dark' => {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'dark' || v === 'light') return v;
  } catch {
    // ignore
  }
  return 'light';
};
export const saveTheme = (theme: 'light' | 'dark') => {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
};

export const loadSettings = (): WorkspaceSettings => {
  const merged = {
    ...DEFAULT_SETTINGS,
    ...safeRead<Partial<WorkspaceSettings>>(SETTINGS_KEY, {}),
  };
  return {
    ...merged,
    rateLimitMs: Math.max(1000, Number(merged.rateLimitMs) || 1000),
  };
};
export const saveSettings = (s: WorkspaceSettings) => safeWrite(SETTINGS_KEY, s);

export const loadAnalytics = (): ExternalAnalyticsSnapshot =>
  safeRead<ExternalAnalyticsSnapshot>(ANALYTICS_KEY, {});
export const saveAnalytics = (a: ExternalAnalyticsSnapshot) => safeWrite(ANALYTICS_KEY, a);

export const loadCompetitors = (): ManualCompetitor[] => {
  const val = safeRead<ManualCompetitor[]>(COMPETITORS_KEY, []);
  return Array.isArray(val) ? val : [];
};
export const saveCompetitors = (list: ManualCompetitor[]) => safeWrite(COMPETITORS_KEY, list.slice(0, 100));

export const loadBacklinks = (): BacklinkRecord[] => {
  const val = safeRead<BacklinkRecord[]>(BACKLINKS_KEY, []);
  return Array.isArray(val) ? val : [];
};
export const saveBacklinks = (list: BacklinkRecord[]) => safeWrite(BACKLINKS_KEY, list.slice(0, 1000));

export const loadBriefs = (): BlogTopicBrief[] => {
  const val = safeRead<BlogTopicBrief[]>(BRIEFS_KEY, []);
  return Array.isArray(val) ? val : [];
};
export const saveBriefs = (list: BlogTopicBrief[]) => safeWrite(BRIEFS_KEY, list.slice(0, 100));

export function clearAllWorkspaceData(): void {
  [
    AUDITS_KEY,
    TASKS_KEY,
    PSI_KEY,
    ANALYTICS_KEY,
    COMPETITORS_KEY,
    BACKLINKS_KEY,
    BRIEFS_KEY,
  ].forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
  });
}
