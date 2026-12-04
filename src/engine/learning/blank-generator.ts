import { getChecklistRule } from '../grading';
import type { ChecklistItem } from '../../types';
import type { Difficulty } from './types';
import { createRng, deriveSeed, shuffle } from './random';
import { compactText } from './distractor-generator';

/**
 * 세부사항 빈칸(E) 만들기.
 * 빈칸은 그 행 채점 규칙의 sourceExcerpt(원문에 실제로 있는 표현)에서만 만든다. 지어낸 빈칸 없음.
 * - 그 표현이 원문에 두 번 이상 나오면 어느 위치인지 모호하므로 쓰지 않는다.
 * - 행 전체에 가까운 표현(원문의 80% 이상)은 빈칸으로 만들지 않는다.
 * - 규칙이 없거나 임상 검토 보류 행은 문제를 만들지 않는다(자동 채점 불가).
 * 기본: 빈칸 1개(핵심 개념) · 심화: 2~3개 · 고급: 방법 + 수치 + 조건을 함께.
 */

export type BlankKind = 'numeric' | 'concept' | 'condition';

export interface BlankSpan {
  start: number;
  end: number;
  answer: string;
  kind: BlankKind;
  label: string;
  critical: boolean;
}

export type BlankPart = { type: 'text'; text: string } | { type: 'blank'; index: number };

export interface BlankQuestion {
  itemId: string;
  spans: BlankSpan[];
  parts: BlankPart[];
}

export interface BlankSkip {
  itemId: string;
  reason: string;
}

const NUMBER_TOKEN = /\d+(?:\.\d+)?(?:\s*[-~–]\s*\d+(?:\.\d+)?)?\s*(?:cm|mm|mL|ml|cc|gtts\/min|gtts|°|도|초|분|시간|U|unit|IU|mg|g|%|개)?/;

function onlyOnce(text: string, sub: string): number {
  const a = text.indexOf(sub);
  if (a === -1) return -1;
  return text.indexOf(sub, a + 1) === -1 ? a : -1;
}

/** 이 행에서 빈칸으로 쓸 수 있는 표현(겹침 포함, 우선순위 순) */
export function blankCandidates(item: ChecklistItem): { spans: BlankSpan[]; reason: string | null } {
  const rule = getChecklistRule(item.id);
  if (!rule) return { spans: [], reason: '채점 규칙 없음' };
  if (rule.status === 'clinical_hold') return { spans: [], reason: '임상 검토 보류' };
  const text = item.originalText;
  const out: BlankSpan[] = [];
  const add = (sub: string, kind: BlankKind, label: string, critical: boolean) => {
    const s = sub.trim();
    if (compactText(s).length < 2) return;
    if (s.length >= text.length * 0.8) return;
    const at = onlyOnce(text, s);
    if (at === -1) return;
    if (out.some((o) => o.start === at && o.end === at + s.length)) return;
    out.push({ start: at, end: at + s.length, answer: s, kind, label, critical });
  };
  for (const n of rule.numericRules) {
    // 수치 규칙은 표현 안의 숫자+단위만 빈칸으로(원문에 한 번만 나올 때)
    const m = NUMBER_TOKEN.exec(n.sourceExcerpt);
    if (m && onlyOnce(text, m[0].trim()) !== -1) add(m[0], 'numeric', n.label, n.critical);
    else add(n.sourceExcerpt, 'numeric', n.label, n.critical);
  }
  for (const c of rule.conditionalRules) add(c.sourceExcerpt, 'condition', '상황 조건', false);
  for (const c of [...rule.requiredConcepts, ...rule.optionalConcepts]) add(c.sourceExcerpt, 'concept', c.label, c.critical);
  if (out.length === 0) return { spans: [], reason: '원문에서 위치가 하나로 정해지는 핵심 표현 없음' };
  return { spans: out, reason: null };
}

function overlaps(a: BlankSpan, b: BlankSpan): boolean {
  return a.start < b.end && b.start < a.end;
}

function pick(cands: BlankSpan[], difficulty: Difficulty, rng: () => number): BlankSpan[] {
  const chosen: BlankSpan[] = [];
  const tryAdd = (s: BlankSpan | undefined) => {
    if (s && !chosen.some((c) => overlaps(c, s))) chosen.push(s);
  };
  // 짧은 표현을 먼저(빈칸이 문장 대부분을 덮지 않게)
  const byLen = (xs: BlankSpan[]) => shuffle(xs, rng).sort((a, b) => a.answer.length - b.answer.length);
  const critical = byLen(cands.filter((c) => c.critical));
  const numeric = byLen(cands.filter((c) => c.kind === 'numeric'));
  const condition = byLen(cands.filter((c) => c.kind === 'condition'));
  const concept = byLen(cands.filter((c) => c.kind === 'concept'));
  if (difficulty === 'basic') {
    tryAdd(critical[0] ?? byLen(cands)[0]);
  } else if (difficulty === 'advanced') {
    for (const s of [...critical, ...numeric, ...concept]) if (chosen.length < 3) tryAdd(s);
  } else {
    tryAdd(numeric[0]);
    tryAdd(condition[0]);
    for (const s of concept) if (chosen.length < 4) tryAdd(s);
  }
  return chosen.sort((a, b) => a.start - b.start);
}

export function partsOf(text: string, spans: readonly BlankSpan[]): BlankPart[] {
  const parts: BlankPart[] = [];
  let at = 0;
  spans.forEach((s, index) => {
    if (s.start > at) parts.push({ type: 'text', text: text.slice(at, s.start) });
    parts.push({ type: 'blank', index });
    at = s.end;
  });
  if (at < text.length) parts.push({ type: 'text', text: text.slice(at) });
  return parts;
}

export function generateBlankQuestions(
  items: readonly ChecklistItem[],
  difficulty: Difficulty,
  seed: number,
): { questions: BlankQuestion[]; skipped: BlankSkip[] } {
  const questions: BlankQuestion[] = [];
  const skipped: BlankSkip[] = [];
  for (const item of items) {
    const { spans, reason } = blankCandidates(item);
    if (reason) {
      skipped.push({ itemId: item.id, reason });
      continue;
    }
    const chosen = pick(spans, difficulty, createRng(deriveSeed(seed, item.id)));
    if (chosen.length === 0) {
      skipped.push({ itemId: item.id, reason: '빈칸 후보 없음' });
      continue;
    }
    questions.push({ itemId: item.id, spans: chosen, parts: partsOf(item.originalText, chosen) });
  }
  return { questions, skipped };
}

/** 빈칸을 사용자 답으로 채운 문장(채점 엔진에 넣는다) */
export function fillBlanks(text: string, spans: readonly BlankSpan[], answers: readonly string[]): string {
  let out = '';
  let at = 0;
  spans.forEach((s, i) => {
    out += text.slice(at, s.start) + (answers[i] ?? '').trim();
    at = s.end;
  });
  return out + text.slice(at);
}

/** 빈칸 하나가 원문 표현과 같은가(공백·문장부호 무시). 정보용, 판정은 채점 엔진이 한다 */
export function blankMatchesOriginal(span: BlankSpan, answer: string): boolean {
  return compactText(span.answer) === compactText(answer);
}
