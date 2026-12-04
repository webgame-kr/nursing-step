import { readJSON, writeJSON } from './local-store';

/**
 * 실제 술기 자가·동료 평가(STEP 6 §47). 실습실에서 사람이 직접 보고 매긴 연습 평가다.
 * 웹이 관찰한 결과가 아니며, 자동 채점 결과(StudyResult)와 따로 저장한다. 0·1·2는 연습용 기준(학교 공식 세부 판정 기준 미확인).
 */
export interface PeerEvalRow {
  itemId: string;
  /** 0 수행 안 함·틀림 · 1 일부 · 2 정확히 수행 · null 평가 안 함 */
  score: 0 | 1 | 2 | null;
  reason: string;
}

export interface PeerEvaluation {
  id: string;
  skillId: string;
  /** 수행자·평가자(이름 대신 별칭 권장. 실제 환자 정보 입력 금지) */
  performer: string;
  evaluator: string;
  /** self 자가평가 · peer 동료평가 */
  kind: 'self' | 'peer';
  startedAt: string;
  durationSec: number | null;
  savedAt: string;
  rows: PeerEvalRow[];
}

const KEY = 'peer-evals';

export function listPeerEvals(skillId?: string): PeerEvaluation[] {
  return readJSON<PeerEvaluation[]>(KEY, [])
    .filter((e) => !skillId || e.skillId === skillId)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function savePeerEval(e: PeerEvaluation): void {
  const list = readJSON<PeerEvaluation[]>(KEY, []);
  if (list.some((x) => x.id === e.id)) return;
  list.push(e);
  writeJSON(KEY, list);
}

/** 0·1점 항목(복습 대상) */
export function weakItemsOf(e: PeerEvaluation): string[] {
  return e.rows.filter((r) => r.score === 0 || r.score === 1).map((r) => r.itemId);
}
