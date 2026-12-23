import fs from 'fs';
import path from 'path';

export interface ProjectMemoryRecord {
  projectKey: string;
  domain: string;
  businessDetails?: string;
  targetLocations: string[];
  targetKeywords: string[];
  competitors: string[];
  contentPlans: string[];
  approvedChanges: Array<{ at: string; summary: string; verified: boolean }>;
  completedTasks: Array<{ at: string; task: string; status: string }>;
  auditSummaries: Array<{ auditId: string; createdAt: string; healthScore: number; totalPages: number; criticalCount: number }>;
  preferences: { language?: 'hinglish' | 'english' | 'hindi'; notes?: string };
  updatedAt: string;
}

const MEMORY_DIR = path.resolve(process.cwd(), 'data', 'memory');

const FORBIDDEN_KEY_RE = /(password|secret|token|apikey|api_key|auth|cookie|credential)/i;

function normalizeProjectKey(domain: string): string {
  const cleaned = domain
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/[^a-z0-9.-]/g, '_')
    .slice(0, 100);
  return cleaned || 'default-project';
}

function safeMemoryPath(projectKey: string): string {
  if (!fs.existsSync(MEMORY_DIR)) fs.mkdirSync(MEMORY_DIR, { recursive: true });
  const target = path.resolve(MEMORY_DIR, `${projectKey}.json`);
  if (!target.startsWith(MEMORY_DIR + path.sep)) {
    throw new Error('Invalid project memory path.');
  }
  return target;
}

function scrubSecrets(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(scrubSecrets);
  if (obj && typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (FORBIDDEN_KEY_RE.test(k)) continue;
      out[k] = scrubSecrets(v);
    }
    return out;
  }
  if (typeof obj === 'string') {
    return obj.replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED]');
  }
  return obj;
}

export function loadProjectMemory(domain: string): ProjectMemoryRecord {
  const projectKey = normalizeProjectKey(domain);
  const filePath = safeMemoryPath(projectKey);
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as ProjectMemoryRecord;
    }
  } catch {
    // start fresh on corrupt file
  }
  return {
    projectKey,
    domain: projectKey,
    targetLocations: [],
    targetKeywords: [],
    competitors: [],
    contentPlans: [],
    approvedChanges: [],
    completedTasks: [],
    auditSummaries: [],
    preferences: { language: 'hinglish' },
    updatedAt: new Date().toISOString(),
  };
}

export function updateProjectMemory(domain: string, patch: Partial<ProjectMemoryRecord>): ProjectMemoryRecord {
  const current = loadProjectMemory(domain);
  const safePatch = scrubSecrets(patch) as Partial<ProjectMemoryRecord>;
  const merged: ProjectMemoryRecord = {
    ...current,
    ...safePatch,
    projectKey: current.projectKey,
    domain: current.domain,
    targetLocations: Array.from(new Set([...(safePatch.targetLocations ?? current.targetLocations)])).slice(0, 30),
    targetKeywords: Array.from(new Set([...(safePatch.targetKeywords ?? current.targetKeywords)])).slice(0, 100),
    competitors: Array.from(new Set([...(safePatch.competitors ?? current.competitors)])).slice(0, 50),
    contentPlans: Array.from(new Set([...(safePatch.contentPlans ?? current.contentPlans)])).slice(0, 50),
    approvedChanges: (safePatch.approvedChanges ?? current.approvedChanges).slice(0, 100),
    completedTasks: (safePatch.completedTasks ?? current.completedTasks).slice(0, 150),
    auditSummaries: (safePatch.auditSummaries ?? current.auditSummaries).slice(0, 20),
    preferences: { ...current.preferences, ...(safePatch.preferences ?? {}) },
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(safeMemoryPath(current.projectKey), JSON.stringify(merged, null, 2), 'utf-8');
  return merged;
}

export function listProjectMemories(): ProjectMemoryRecord[] {
  try {
    if (!fs.existsSync(MEMORY_DIR)) return [];
    return fs
      .readdirSync(MEMORY_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        try {
          return JSON.parse(fs.readFileSync(path.join(MEMORY_DIR, f), 'utf-8')) as ProjectMemoryRecord;
        } catch {
          return null;
        }
      })
      .filter((x): x is ProjectMemoryRecord => Boolean(x))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function deleteProjectMemory(domain: string): boolean {
  const projectKey = normalizeProjectKey(domain);
  const filePath = safeMemoryPath(projectKey);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    return true;
  }
  return false;
}
