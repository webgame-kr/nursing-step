import { gradeWrittenAnswer, getWrittenRule, type GradingResult } from '../grading';
import { compactText } from '../learning/distractor-generator';
import { createRng, deriveSeed, shuffle } from '../learning/random';
import type { Difficulty } from '../learning/types';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { getWrittenTopicById } from '../../repositories/database-repository';
import { availabilityOf } from './question-bank';

/**
 * 수기 핵심 단어·수치 빈칸(모드 C).
 * 빈칸은 그 주제 채점 규칙의 sourceExcerpt 중 원문(originalText)에 실제로, 한 번만 나오는 표현에서만 만든다.
 * 원문에 없는 내용을 일반 지식으로 보태지 않는다. 보류·규칙 없음 주제는 만들지 않는다.
 * 판정: 빈칸을 채운 원문 전체를 gradeWrittenAnswer로 채점하고, 그 빈칸에 연결된 개념·수치 규칙이 충족됐는지 본다.
 */

export interface WrittenBlankSpan {
  start: number;
  end: number;
  answer: string;
  kind: 'numeric' | 'concept';
  label: string;
  /** 이 빈칸이 연결된 규칙 */
  ruleRef: { type: 'concept' | 'numeric'; id: string };
}

export interface WrittenBlankQuestion {
  topicId: string;
  spans: WrittenBlankSpan[];
}

const NUMBER_TOKEN = /\d+(?:\.\d+)?(?:\s*[-~–]\s*\d+(?:\.\d+)?)?\s*(?:㎖|mL|ml|cc|cm|mg\/dL|G|인치|도|분|시간|gtt)?/;

function onlyOnce(text: string, sub: string): number {
  const a = text.indexOf(sub);
  if (a === -1) return -1;
  return text.indexOf(sub, a + 1) === -1 ? a : -1;
}

export function writtenBlankCandidates(topicId: string): { spans: WrittenBlankSpan[]; reason: string | null } {
  const topic = getWrittenTopicById(topicId);
  if (!topic) return { spans: [], reason: '주제 없음' };
  const { availability } = availabilityOf(topic);
  if (availability === 'clinical_hold') return { spans: [], reason: '임상 안전 검토 보류' };
  const rule = getWrittenRule(topicId);
  if (!rule || availability === 'no_rule') return { spans: [], reason: '채점 규칙 없음' };
  const text = topic.originalText;
  const out: WrittenBlankSpan[] = [];
  const add = (sub: string, kind: WrittenBlankSpan['kind'], label: string, ruleRef: WrittenBlankSpan['ruleRef']) => {
    const s = sub.trim();
    if (compactText(s).length < 1) return;
    if (s.length >= text.length * 0.8) return;
    const at = onlyOnce(text, s);
    if (at === -1) return;
    if (out.some((o) => o.start < at + s.length && at < o.end)) return;
    out.push({ start: at, end: at + s.length, answer: s, kind, label, ruleRef });
  };
  for (const n of rule.numericRules) {
    const m = NUMBER_TOKEN.exec(n.sourceExcerpt);
    if (m && onlyOnce(text, m[0].trim()) !== -1) add(m[0], 'numeric', n.label, { type: 'numeric', id: n.id });
  }
  for (const c of rule.requiredConcepts) {
    if (compactText(c.sourceExcerpt).length < 2) continue;
    add(c.sourceExcerpt, 'concept', c.label, { type: 'concept', id: c.id });
  }
  if (out.length === 0) return { spans: [], reason: '원문에서 위치가 하나로 정해지는 핵심 표현 없음' };
  return { spans: out.sort((a, b) => a.start - b.start), reason: null };
}

/** 기본: 빈칸 2개(짧은 것 우선) · 심화: 최대 5개(수치 먼저) */
export function generateWrittenBlanks(
  topicIds: readonly string[],
  difficulty: Difficulty,
  seed: number,
): { questions: WrittenBlankQuestion[]; skipped: Array<{ topicId: string; reason: string }> } {
  const questions: WrittenBlankQuestion[] = [];
  const skipped: Array<{ topicId: string; reason: string }> = [];
  for (const topicId of topicIds) {
    const { spans, reason } = writtenBlankCandidates(topicId);
    if (reason) {
      skipped.push({ topicId, reason });
      continue;
    }
    const rng = createRng(deriveSeed(seed, topicId));
    const limit = difficulty === 'basic' ? 2 : 5;
    const numeric = shuffle(spans.filter((s) => s.kind === 'numeric'), rng);
    const concept = shuffle(spans.filter((s) => s.kind === 'concept'), rng).sort((a, b) => a.answer.length - b.answer.length);
    const chosen = (difficulty === 'basic' ? [...concept, ...numeric] : [...numeric, ...concept]).slice(0, limit);
    questions.push({ topicId, spans: chosen.sort((a, b) => a.start - b.start) });
  }
  return { questions, skipped };
}

export type BlankPart = { type: 'text'; text: string } | { type: 'blank'; index: number };

export function blankParts(text: string, spans: readonly WrittenBlankSpan[]): BlankPart[] {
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

export function fillWrittenBlanks(text: string, spans: readonly WrittenBlankSpan[], answers: readonly string[]): string {
  let out = '';
  let at = 0;
  spans.forEach((s, i) => {
    out += text.slice(at, s.start) + (answers[i] ?? '').trim();
    at = s.end;
  });
  return out + text.slice(at);
}

export interface BlankJudgement {
  grade: GradingResult;
  /** 빈칸별 판정 */
  perBlank: boolean[];
  correctCount: number;
}

/** 빈칸 답을 원문에 넣어 채점 엔진으로 판정 */
export function judgeWrittenBlanks(q: WrittenBlankQuestion, answers: readonly string[], mode: GradingMode): BlankJudgement {
  const topic = getWrittenTopicById(q.topicId);
  const filled = fillWrittenBlanks(topic?.originalText ?? '', q.spans, answers);
  const grade = gradeWrittenAnswer(q.topicId, filled, mode);
  const perBlank = q.spans.map((s, i) => {
    const a = (answers[i] ?? '').trim();
    if (!a) return false;
    if (compactText(a) === compactText(s.answer)) return true;
    if (s.ruleRef.type === 'concept') return grade.matchedConcepts.some((c) => c.id === s.ruleRef.id) && !grade.incorrectConcepts.some((c) => c.id === s.ruleRef.id);
    return !grade.numericErrors.some((e) => e.ruleId === s.ruleRef.id);
  });
  return { grade, perBlank, correctCount: perBlank.filter(Boolean).length };
}
