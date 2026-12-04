import type { Skill } from '../domain/schema';
import { compactText, expressionToRegExp, normalizeText } from './normalize';

/**
 * EMR 기록 채점. 답안은 하나의 빈 자유서술 칸에 쓴 글 전체다.
 * 항목 이름이나 힌트는 제출 전에 보여주지 않으며(hideFieldHints), 채점 후에만 결과로 보여준다.
 *
 * 판정 근거
 * - label: 항목 이름이나 별칭이 글에 있다 (예: "주사부위: 우측 배둔근")
 * - value_pattern: 이름은 없지만 값의 모양으로 알아볼 수 있다 (예: "09:30" → 시간)
 * 값 모양 판정은 오인 가능성이 낮은 몇 항목에만 쓴다.
 */

export type EmrEvidence = 'label' | 'value_pattern' | null;

export interface EmrFieldResult {
  label: string;
  conditional: boolean;
  present: boolean;
  evidence: EmrEvidence;
}

export interface EmrGradeResult {
  /** 별칭 목록이 아직 검토 전(draft)이므로 결과도 초안이다. */
  ruleStatus: 'draft_aliases_review_required';
  passed: boolean;
  fields: EmrFieldResult[];
  missingRequired: string[];
}

const VALUE_PATTERNS: Record<string, RegExp> = {
  시간: /\d{1,2}\s*:\s*\d{2}|(?:오전|오후|am|pm)\s*\d{1,2}\s*시(?!간)/,
  '주입 시작시간': /\d{1,2}\s*:\s*\d{2}/,
  경로: /\b(?:po|im|sc|sq|id|iv)\b|경구|근육주사|피하주사|피내주사|정맥주사/,
  주입속도: /\d+(?:\.\d+)?\s*(?:gtt\/min|ml\/hr)/,
  혈액형: /\b(?:a|b|o|ab)\s*(?:rh)?\s*[+-]|rh\s*[+-]|rh\s*(?:양성|음성)/,
};

export function gradeEmr(skill: Skill, answer: string): EmrGradeResult {
  const compact = compactText(answer);
  const normalized = normalizeText(answer);

  const fields = skill.emr.fieldRules.map((rule): EmrFieldResult => {
    const names = [rule.label, ...rule.aliases];
    let evidence: EmrEvidence = null;
    if (names.some((n) => expressionToRegExp(n).test(compact))) evidence = 'label';
    else if (VALUE_PATTERNS[rule.label]?.test(normalized)) evidence = 'value_pattern';
    return { label: rule.label, conditional: rule.conditional, present: evidence !== null, evidence };
  });

  const missingRequired = fields.filter((f) => !f.conditional && !f.present).map((f) => f.label);
  return {
    ruleStatus: 'draft_aliases_review_required',
    passed: answer.trim() !== '' && missingRequired.length === 0,
    fields,
    missingRequired,
  };
}
