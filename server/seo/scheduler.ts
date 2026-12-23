import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface ScheduledSeoTask {
  id: string;
  domain: string;
  cadence: 'daily' | 'weekly' | 'monthly';
  taskType:
    | 'site-monitoring'
    | 'keyword-analysis'
    | 'competitor-research'
    | 'backlink-monitoring'
    | 'content-prep'
    | 'monthly-audit'
    | 'monthly-report';
  instruction: string;
  requiresWriteApproval: boolean;
  enabled: boolean;
  createdAt: string;
  lastRunAt?: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SCHEDULES_FILE = path.join(DATA_DIR, 'schedules.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function listSchedules(): {
  runtimeNote: string;
  backgroundPersistenceSupported: boolean;
  schedules: ScheduledSeoTask[];
} {
  ensureDir();
  let schedules: ScheduledSeoTask[] = [];
  try {
    if (fs.existsSync(SCHEDULES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SCHEDULES_FILE, 'utf-8'));
      if (Array.isArray(parsed)) schedules = parsed;
    }
  } catch {
    schedules = [];
  }
  return {
    backgroundPersistenceSupported: false,
    runtimeNote:
      'Schedules are saved in ./data/schedules.json for planning and manual execution. This container does not provide a 24/7 background cron daemon when idle; connect Cloud Scheduler or a persistent worker to execute recurring jobs unattended.',
    schedules,
  };
}

export function createSchedule(input: {
  domain: string;
  cadence: ScheduledSeoTask['cadence'];
  taskType: ScheduledSeoTask['taskType'];
  instruction: string;
}): ScheduledSeoTask {
  const { schedules } = listSchedules();
  const task: ScheduledSeoTask = {
    id: `sched-${crypto.randomUUID().slice(0, 8)}`,
    domain: input.domain.trim(),
    cadence: input.cadence,
    taskType: input.taskType,
    instruction: input.instruction.trim().slice(0, 1000),
    requiresWriteApproval: true, // Always require explicit approval for recurring modifications/publishing
    enabled: true,
    createdAt: new Date().toISOString(),
  };
  ensureDir();
  fs.writeFileSync(SCHEDULES_FILE, JSON.stringify([task, ...schedules].slice(0, 50), null, 2), 'utf-8');
  return task;
}

export function deleteSchedule(id: string): boolean {
  const { schedules } = listSchedules();
  const next = schedules.filter((s) => s.id !== id);
  if (next.length === schedules.length) return false;
  ensureDir();
  fs.writeFileSync(SCHEDULES_FILE, JSON.stringify(next, null, 2), 'utf-8');
  return true;
}
