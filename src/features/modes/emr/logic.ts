import { emrCaseRows, emrRecallRows, emrSelfRatingRows, getEMRFields, getEMRScenario, getEMRScenarios } from '../../../engine/emr';
import { createRng, type SelfRating, type StudySession } from '../../../engine/learning';
import type { FinalizeOutput, ModeInitInput, ModeOptions } from '../types';

/**
 * EMR 모드 상태·결과(React 밖, 순수 함수). 채점은 src/engine/emr → STEP 2 gradeEMRRecall·gradeEMRCase.
 */

// ── A 원문 학습 ──
export type EmrReferenceState = Record<string, never>;

// ── B 가리기 암기 ──
export interface EmrCoverState {
  /** recall: 항목을 가린 채 떠올림 · revealed: 공개하고 자기평가 · summary: 회차 요약 */
  phase: 'recall' | 'revealed' | 'summary';
  round: number;
  /** 이번 회차에 공개할 기록 요소 ID */
  queue: string[];
  /** 떠올린 것을 적어 보는 메모(채점하지 않음) */
  scratch: string;
  roundRatings: Record<string, SelfRating>;
}

export function emrCoverInit(input: ModeInitInput): EmrCoverState {
  const ids = input.itemIds && input.itemIds.length > 0 ? input.itemIds : getEMRFields(input.skillId).map((f) => f.itemId);
  return { phase: 'recall', round: 1, queue: ids, scratch: '', roundRatings: {} };
}

export function emrCoverRate(s: StudySession<EmrCoverState>, itemId: string, r: SelfRating): StudySession<EmrCoverState> {
  return {
    ...s,
    selfRatings: { ...s.selfRatings, [itemId]: r },
    modeState: { ...s.modeState, roundRatings: { ...s.modeState.roundRatings, [itemId]: r } },
  };
}

/** 기억 못한(부분·못함) 항목만 또는 전체를 다시 */
export function emrCoverRestart(s: StudySession<EmrCoverState>, which: 'weak' | 'all'): StudySession<EmrCoverState> {
  const st = s.modeState;
  const queue =
    which === 'weak' ? st.queue.filter((id) => st.roundRatings[id] === 'partial' || st.roundRatings[id] === 'forgot') : getEMRFields(s.skillId).map((f) => f.itemId);
  return { ...s, modeState: { phase: 'recall', round: st.round + 1, queue: queue.length > 0 ? queue : st.queue, scratch: '', roundRatings: {} } };
}

export function emrCoverFinalize(s: StudySession<EmrCoverState>): FinalizeOutput {
  const rows = emrSelfRatingRows(s.skillId, s.selfRatings);
  return { rows, orderMatters: false, partial: rows.some((r) => r.status === 'unanswered'), gradingModeUsed: false };
}

// ── C 무힌트 기록 항목 쓰기 ──
export interface EmrRecallState {
  text: string;
}

export function emrRecallInit(): EmrRecallState {
  return { text: '' };
}

export function emrRecallFinalize(s: StudySession<EmrRecallState>): FinalizeOutput {
  const { rows } = emrRecallRows(s.skillId, s.modeState.text, s.gradingMode);
  return { rows, orderMatters: false, partial: false, gradingModeUsed: true };
}

// ── D 사례 기반 작성 ──
export interface EmrCaseState {
  scenarioId: string | null;
  text: string;
}

export function emrCaseDefaultOptions(): ModeOptions {
  return { scenarioId: '' };
}

/** 사례 고르기: 옵션으로 고른 사례, 없으면 자동 채점 가능한 사례 중 시드로 하나 */
export function emrCaseInit(input: ModeInitInput): EmrCaseState {
  const chosen = typeof input.options.scenarioId === 'string' && input.options.scenarioId ? getEMRScenario(input.options.scenarioId) : undefined;
  if (chosen && chosen.skillId === input.skillId) return { scenarioId: chosen.scenarioId, text: '' };
  const list = getEMRScenarios(input.skillId);
  const gradable = list.filter((s) => s.reviewStatus !== 'needs_review');
  const pool = gradable.length > 0 ? gradable : list;
  if (pool.length === 0) return { scenarioId: null, text: '' };
  const rng = createRng(input.seed);
  return { scenarioId: pool[Math.floor(rng() * pool.length)]!.scenarioId, text: '' };
}

export function emrCaseFinalize(s: StudySession<EmrCaseState>): FinalizeOutput {
  const sc = s.modeState.scenarioId ? getEMRScenario(s.modeState.scenarioId) : undefined;
  if (!sc) {
    const { rows } = emrRecallRows(s.skillId, '', s.gradingMode);
    return {
      rows: rows.map((r) => ({ ...r, status: 'ungraded', reviewReason: '사례가 없어 채점하지 않았습니다.', errorTypes: [] })),
      orderMatters: false,
      partial: false,
      gradingModeUsed: false,
      scenarioId: null,
    };
  }
  const { rows } = emrCaseRows(sc, s.modeState.text, s.gradingMode);
  return { rows, orderMatters: false, partial: false, gradingModeUsed: sc.reviewStatus !== 'needs_review', scenarioId: sc.scenarioId };
}

export function emrCaseCanSubmit(s: StudySession<EmrCaseState>): true | string {
  return s.modeState.scenarioId ? true : '이 실습에는 사례가 없어 사례 기반 시험을 할 수 없습니다.';
}
