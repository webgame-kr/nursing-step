import { blankCandidates, rowFromSelfRating, type SelfRating, type StudySession } from '../../../engine/learning';
import type { ChecklistItem } from '../../../types';
import type { FinalizeOutput, ModeInitInput, ModeOptions } from '../types';

/**
 * B 가리기 암기의 순수 로직.
 * 가리는 범위(scope): current 현재 항목만 · after 현재 이후 전체 · all 이전 항목까지 전부
 * 가리는 방식(style): full 원문 전체(번호는 보임) · no_number 원문과 번호 모두 · keywords 핵심 표현만 · numbers 숫자·단위만
 * 자기평가는 자동 채점과 섞지 않는다.
 */

export type CoverScope = 'current' | 'after' | 'all';
export type CoverStyle = 'full' | 'no_number' | 'keywords' | 'numbers';

export const COVER_SCOPE_LABELS: Record<CoverScope, string> = {
  current: '현재 항목만',
  after: '현재 이후 전체',
  all: '이전 항목까지',
};
export const COVER_STYLE_LABELS: Record<CoverStyle, string> = {
  full: '번호만 보이기',
  no_number: '번호 없이',
  keywords: '핵심 표현만 가리기',
  numbers: '숫자·단위만 가리기',
};

export interface CoverState {
  scope: CoverScope;
  style: CoverStyle;
  /** 이번 회차에 볼 항목(원본 순서) */
  queue: string[];
  pos: number;
  revealed: boolean;
  phase: 'study' | 'summary';
  round: number;
  /** 이번 회차 평가(회차 요약용). 누적 최종 평가는 session.selfRatings */
  roundRatings: Record<string, SelfRating>;
}

export function coverDefaultOptions(): ModeOptions {
  return { scope: 'current', style: 'full' };
}

export function coverInit(input: ModeInitInput): CoverState {
  return {
    scope: (input.options.scope as CoverScope) ?? 'current',
    style: (input.options.style as CoverStyle) ?? 'full',
    queue: input.items.map((i) => i.id),
    pos: 0,
    revealed: false,
    phase: 'study',
    round: 1,
    roundRatings: {},
  };
}

/** 이 위치의 행을 가리는가 */
export function isMasked(scope: CoverScope, k: number, pos: number, revealed: boolean): boolean {
  if (k === pos) return !revealed;
  if (k < pos) return scope === 'all';
  return scope !== 'current';
}

const NUMBER_RE = /\d+(?:\.\d+)?(?:\s*[-~–]\s*\d+(?:\.\d+)?)?(?!\))\s*(?:cm|mm|mL|ml|cc|gtts\/min|gtts|°|도|초|분|시간|U|IU|mg|%)?/g;

/** 가릴 구간 [start, end) 목록(겹침 합침). full·no_number는 전체 */
export function maskRanges(item: ChecklistItem, style: CoverStyle): Array<[number, number]> {
  const text = item.originalText;
  if (style === 'full' || style === 'no_number') return [[0, text.length]];
  let ranges: Array<[number, number]> = [];
  if (style === 'keywords') {
    ranges = blankCandidates(item).spans.filter((s) => s.kind !== 'numeric').map((s) => [s.start, s.end]);
  } else {
    for (const m of text.matchAll(NUMBER_RE)) {
      const t = m[0].trimEnd();
      if (/\d/.test(t)) ranges.push([m.index!, m.index! + t.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
}

export function rate(session: StudySession<CoverState>, itemId: string, rating: SelfRating, now = new Date()): StudySession<CoverState> {
  const st = session.modeState;
  const questionKey = `cover:${itemId}`;
  const attemptNo = session.attemptHistory.filter((a) => a.questionKey === questionKey).length + 1;
  const nextPos = st.pos + 1;
  return {
    ...session,
    selfRatings: { ...session.selfRatings, [itemId]: rating },
    attemptHistory: [...session.attemptHistory, { questionKey, itemId, attemptNo, answer: rating, correct: null, at: now.toISOString() }],
    modeState: {
      ...st,
      roundRatings: { ...st.roundRatings, [itemId]: rating },
      pos: Math.min(nextPos, st.queue.length - 1),
      revealed: false,
      phase: nextPos >= st.queue.length ? 'summary' : 'study',
    },
  };
}

/** 약한 항목(부분·기억 못함)만, 또는 전체를 다시 */
export function restart(session: StudySession<CoverState>, which: 'weak' | 'all', allIds: string[]): StudySession<CoverState> {
  const st = session.modeState;
  const weak = st.queue.filter((id) => st.roundRatings[id] === 'partial' || st.roundRatings[id] === 'forgot');
  const queue = which === 'weak' ? weak : allIds;
  if (queue.length === 0) return session;
  return { ...session, modeState: { ...st, queue, pos: 0, revealed: false, phase: 'study', round: st.round + 1, roundRatings: {} } };
}

export function coverFinalize(session: StudySession<CoverState>, items: ChecklistItem[]): FinalizeOutput {
  const rows = items.map((i) => rowFromSelfRating(i.id, session.selfRatings[i.id]));
  return { rows, orderMatters: false, partial: items.some((i) => !session.selfRatings[i.id]), gradingModeUsed: false };
}
