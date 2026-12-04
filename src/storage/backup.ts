import { z } from 'zod';
import { domainOf, WRITTEN_SCOPE_ID, type StudyResult, type StudySession } from '../engine/learning/types';
import { rebuildItems } from '../engine/mastery/mastery';
import { DEFAULT_MASTERY_SETTINGS, type AttemptEntry, type ManualJudgment, type MasterySettings } from '../engine/mastery/types';
import { notifyChanged, readJSON, readRaw, restoreRaw, STORAGE_VERSION, writeJSONQuiet } from './local-store';
import { backfillAttempts, getSchemaRevision } from './migrations';

/**
 * 학습 기록 백업·복구·초기화. 이 브라우저의 LocalStorage만 다룬다(다른 기기와 자동 동기화하지 않음).
 * - 내보내기: 모든 학습 기록을 버전 있는 JSON 하나로.
 * - 가져오기: 먼저 검사(Zod)하고 요약을 보여 준 뒤, 사용자가 병합 또는 교체를 고르면 쓴다.
 *   쓰는 도중 실패하면 쓰기 전 상태로 되돌린다. 잘못된 파일은 기존 기록을 건드리지 않는다.
 * - 오답노트 항목(review.items)은 시도 기록에서 다시 계산하므로 내보내지 않는다.
 */

export const BACKUP_FORMAT = 'nursing-step-learning-backup';
export const BACKUP_VERSION = 1;

/** 백업에 들어가는 저장 키 */
export const BACKUP_KEYS = [
  'results',
  'sessions',
  'attempts',
  'review.judgments',
  'review.settings',
  'bookmarks.starred',
  'bookmarks.completed',
  'settings',
  'exams',
  'peer-evals',
] as const;
export type BackupKey = (typeof BACKUP_KEYS)[number];

const obj = z.object({}).passthrough();
const ResultSchema = z
  .object({
    id: z.string().min(1),
    sessionId: z.string(),
    skillId: z.string(),
    mode: z.string(),
    finishedAt: z.string(),
    rows: z.array(obj),
    summary: obj,
  })
  .passthrough();
const SessionSchema = z.object({ id: z.string().min(1), skillId: z.string(), mode: z.string(), updatedAt: z.string() }).passthrough();
const AttemptSchema = z.object({ id: z.string().min(1), resultId: z.string(), sourceItemId: z.string(), at: z.number(), outcome: z.string() }).passthrough();
const JudgmentSchema = z.object({ attemptId: z.string().min(1), verdict: z.enum(['correct', 'partial', 'wrong']), at: z.number() }).passthrough();

const BackupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  backupVersion: z.number().int().min(1).max(BACKUP_VERSION),
  storageVersion: z.number().int(),
  schemaRevision: z.number().int().optional(),
  exportedAt: z.string(),
  data: z
    .object({
      results: z.array(ResultSchema).optional(),
      sessions: z.record(SessionSchema).optional(),
      attempts: z.array(AttemptSchema).optional(),
      'review.judgments': z.array(JudgmentSchema).optional(),
      'review.settings': obj.optional(),
      'bookmarks.starred': z.array(z.string()).optional(),
      'bookmarks.completed': z.array(z.string()).optional(),
      settings: obj.optional(),
      exams: z.record(obj).optional(),
      'peer-evals': z.array(z.object({ id: z.string().min(1) }).passthrough()).optional(),
    })
    .strict(),
});

export type LearningBackup = z.infer<typeof BackupSchema>;

const FALLBACK: Record<BackupKey, unknown> = {
  results: [],
  sessions: {},
  attempts: [],
  'review.judgments': [],
  'review.settings': {},
  'bookmarks.starred': [],
  'bookmarks.completed': [],
  settings: {},
  exams: {},
  'peer-evals': [],
};

export function exportLearningData(now: Date = new Date()): LearningBackup {
  const data: Record<string, unknown> = {};
  for (const k of BACKUP_KEYS) {
    const raw = readRaw(k);
    if (raw !== null) data[k] = readJSON(k, FALLBACK[k]);
  }
  return {
    format: BACKUP_FORMAT,
    backupVersion: BACKUP_VERSION,
    storageVersion: STORAGE_VERSION,
    schemaRevision: getSchemaRevision(),
    exportedAt: now.toISOString(),
    data: data as LearningBackup['data'],
  };
}

export function backupFileName(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `nursing-step-backup-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

export interface ImportSummary {
  exportedAt: string;
  results: { incoming: number; duplicate: number; fresh: number };
  sessions: { incoming: number; duplicate: number };
  attempts: { incoming: number; duplicate: number };
  starred: number;
  completed: number;
  judgments: number;
  exams: number;
  peerEvals: number;
}

export type ImportAnalysis = { ok: true; backup: LearningBackup; summary: ImportSummary } | { ok: false; error: string };

/** 가져올 파일 검사. 저장소에는 아무것도 쓰지 않는다 */
export function analyzeImport(text: string): ImportAnalysis {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON 파일이 아니거나 깨졌습니다. 기존 기록은 그대로입니다.' };
  }
  const parsed = BackupSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: `NURSING STEP 학습 기록 백업 형식이 아닙니다(${first ? `${first.path.join('.') || '최상위'}: ${first.message}` : '형식 오류'}). 기존 기록은 그대로입니다.` };
  }
  const b = parsed.data;
  if (b.storageVersion > STORAGE_VERSION) return { ok: false, error: '이 앱보다 새 버전에서 만든 백업입니다. 기존 기록은 그대로입니다.' };
  const curResults = new Set(readJSON<StudyResult[]>('results', []).map((r) => r.id));
  const curSessions = readJSON<Record<string, StudySession>>('sessions', {});
  const curAttempts = new Set(readJSON<AttemptEntry[]>('attempts', []).map((a) => a.id));
  const inR = b.data.results ?? [];
  const inS = Object.keys(b.data.sessions ?? {});
  const inA = b.data.attempts ?? [];
  const dupR = inR.filter((r) => curResults.has(r.id)).length;
  return {
    ok: true,
    backup: b,
    summary: {
      exportedAt: b.exportedAt,
      results: { incoming: inR.length, duplicate: dupR, fresh: inR.length - dupR },
      sessions: { incoming: inS.length, duplicate: inS.filter((id) => id in curSessions).length },
      attempts: { incoming: inA.length, duplicate: inA.filter((a) => curAttempts.has(a.id)).length },
      starred: b.data['bookmarks.starred']?.length ?? 0,
      completed: b.data['bookmarks.completed']?.length ?? 0,
      judgments: b.data['review.judgments']?.length ?? 0,
      exams: Object.keys(b.data.exams ?? {}).length,
      peerEvals: b.data['peer-evals']?.length ?? 0,
    },
  };
}

function byId<T>(cur: T[], inc: T[], id: (x: T) => string): T[] {
  const seen = new Set(cur.map(id));
  return [...cur, ...inc.filter((x) => !seen.has(id(x)))];
}

/** 여러 키를 한꺼번에 쓰고, 하나라도 실패하면 모두 쓰기 전으로 되돌린다 */
function writeAll(values: Partial<Record<string, unknown>>): string | null {
  const names = Object.keys(values);
  const before = new Map(names.map((n) => [n, readRaw(n)]));
  try {
    for (const n of names) writeJSONQuiet(n, values[n]);
    return null;
  } catch (e) {
    for (const [n, raw] of before) {
      try {
        restoreRaw(n, raw);
      } catch {
        /* 되돌리기도 실패하면 남은 값 유지 */
      }
    }
    return e instanceof Error ? e.message : String(e);
  } finally {
    notifyChanged();
  }
}

function withDerived(values: Record<string, unknown>): Record<string, unknown> {
  const results = (values.results as StudyResult[]).map((r) => (r.domain ? r : { ...r, domain: domainOf(r) }));
  const { attempts } = backfillAttempts(results, values.attempts as AttemptEntry[]);
  const saved = (values['review.settings'] ?? {}) as Partial<MasterySettings>;
  const settings: MasterySettings = { ...DEFAULT_MASTERY_SETTINGS, ...saved, weights: { ...DEFAULT_MASTERY_SETTINGS.weights, ...(saved.weights ?? {}) } };
  return {
    ...values,
    results,
    attempts,
    'review.items': rebuildItems(attempts, settings, values['review.judgments'] as ManualJudgment[]),
  };
}

/**
 * 가져오기 적용.
 * - merge: 기존 기록을 지우지 않는다. 같은 ID는 기존 것을 남긴다(세션은 더 최근에 저장된 것). 별표·완료는 합친다. 설정은 기존 값 유지.
 * - replace: 이 앱의 학습 기록을 백업 내용으로 바꾼다(확인 대화상자를 거친 뒤에만 호출).
 * 반환: 오류 문구 또는 null
 */
export function applyImport(backup: LearningBackup, mode: 'merge' | 'replace'): string | null {
  const d = backup.data;
  const inc = (k: BackupKey) => (d[k] ?? FALLBACK[k]) as never;
  let values: Record<string, unknown>;
  if (mode === 'replace') {
    values = Object.fromEntries(BACKUP_KEYS.map((k) => [k, inc(k)]));
  } else {
    const cur = <T>(k: BackupKey) => readJSON<T>(k, FALLBACK[k] as T);
    const sessions = { ...cur<Record<string, StudySession>>('sessions') };
    for (const [id, s] of Object.entries((d.sessions ?? {}) as unknown as Record<string, StudySession>)) {
      if (!sessions[id] || sessions[id]!.updatedAt < s.updatedAt) sessions[id] = s;
    }
    const judg = new Map(cur<ManualJudgment[]>('review.judgments').map((j) => [j.attemptId, j]));
    for (const j of (d['review.judgments'] ?? []) as ManualJudgment[]) if (!judg.has(j.attemptId) || judg.get(j.attemptId)!.at < j.at) judg.set(j.attemptId, j);
    values = {
      results: byId(cur<StudyResult[]>('results'), (d.results ?? []) as unknown as StudyResult[], (r) => r.id),
      sessions,
      attempts: byId(cur<AttemptEntry[]>('attempts'), (d.attempts ?? []) as unknown as AttemptEntry[], (a) => a.id),
      'review.judgments': [...judg.values()],
      'review.settings': readRaw('review.settings') !== null ? cur('review.settings') : inc('review.settings'),
      'bookmarks.starred': [...new Set([...cur<string[]>('bookmarks.starred'), ...(d['bookmarks.starred'] ?? [])])],
      'bookmarks.completed': [...new Set([...cur<string[]>('bookmarks.completed'), ...(d['bookmarks.completed'] ?? [])])],
      settings: readRaw('settings') !== null ? cur('settings') : inc('settings'),
      exams: { ...(d.exams ?? {}), ...cur<Record<string, unknown>>('exams') },
      'peer-evals': byId(cur<Array<{ id: string }>>('peer-evals'), (d['peer-evals'] ?? []) as Array<{ id: string }>, (p) => p.id),
    };
  }
  return writeAll(withDerived(values));
}

/**
 * 한 실습(또는 수기 전체: WRITTEN_SCOPE_ID)의 학습 기록 초기화.
 * 결과·세션·시도·사용자 판정·별표·완료 표시·실제 술기 평가를 지운다.
 * 종합 실전시험 기록(exams)은 여러 실습을 묶을 수 있어 지우지 않는다(시험 단계 결과는 지워짐).
 */
export function resetScope(scopeId: string): string | null {
  const isWritten = scopeId === WRITTEN_SCOPE_ID;
  const results = readJSON<StudyResult[]>('results', []);
  const drop = (r: StudyResult) => (isWritten ? domainOf(r) === 'written' : r.skillId === scopeId && domainOf(r) !== 'written');
  const removed = new Set(results.filter(drop).map((r) => r.id));
  const attempts = readJSON<AttemptEntry[]>('attempts', []);
  const keepAttempt = (a: AttemptEntry) => !removed.has(a.resultId) && (isWritten ? a.domain !== 'written' : a.skillId !== scopeId || a.domain === 'written');
  const removedAttempts = new Set(attempts.filter((a) => !keepAttempt(a)).map((a) => a.id));
  const ownsId = (id: string) =>
    isWritten ? id.startsWith('w:') : id.startsWith(`${scopeId}:`) || id.startsWith(`emr:${scopeId}:`) || id === `skill:${scopeId}`;
  const sessions = readJSON<Record<string, StudySession>>('sessions', {});
  const values: Record<string, unknown> = {
    results: results.filter((r) => !removed.has(r.id)),
    sessions: Object.fromEntries(Object.entries(sessions).filter(([, s]) => (isWritten ? domainOf(s) !== 'written' : s.skillId !== scopeId || domainOf(s) === 'written'))),
    attempts: attempts.filter(keepAttempt),
    'review.judgments': readJSON<ManualJudgment[]>('review.judgments', []).filter((j) => !removedAttempts.has(j.attemptId)),
    'review.settings': readJSON('review.settings', {}),
    'bookmarks.starred': readJSON<string[]>('bookmarks.starred', []).filter((id) => !ownsId(id)),
    'bookmarks.completed': readJSON<string[]>('bookmarks.completed', []).filter((id) => !ownsId(id)),
    'peer-evals': readJSON<Array<{ id: string; skillId?: string }>>('peer-evals', []).filter((p) => isWritten || p.skillId !== scopeId),
  };
  return writeAll(withDerived(values));
}
