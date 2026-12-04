import { buildStudyResult, createSession, rowFromChoice, type ResultRow, type StudyMode, type StudyResult, type Difficulty } from '../../src/engine/learning';

let n = 0;

/** 결과 행(필요한 필드만 바꿔 쓴다) */
export function row(itemId: string, patch: Partial<ResultRow> = {}): ResultRow {
  return { ...rowFromChoice(`${itemId}`, itemId, 'x', true), judgedBy: 'auto', ...patch };
}

export function result(
  rows: ResultRow[],
  opts: { mode?: StudyMode; skillId?: string; at?: string; difficulty?: Difficulty; id?: string; examId?: string | null; selfRatings?: Record<string, 'remembered' | 'partial' | 'forgot'> } = {},
): StudyResult {
  n++;
  const at = new Date(opts.at ?? '2026-12-04T10:00:00Z');
  const session = createSession({
    skillId: opts.skillId ?? 'oral',
    mode: opts.mode ?? 'full_write',
    range: { kind: 'all' },
    selectedItemIds: rows.map((r) => r.itemId),
    difficulty: opts.difficulty ?? 'exam',
    modeState: null,
    now: new Date(at.getTime() - 60_000),
    seed: 1,
    examId: opts.examId ?? null,
  });
  const s = { ...session, selfRatings: opts.selfRatings ?? {} };
  return buildStudyResult(s, rows, { id: opts.id ?? `res_${n}`, orderMatters: true, now: at, gradingModeUsed: true });
}
