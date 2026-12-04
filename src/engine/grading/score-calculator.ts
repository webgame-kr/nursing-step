import type { GradingMode } from '../../schemas/grading-rule.schema';
import type { Evaluation } from './rule-evaluator';
import type { GradingStatus } from './types';

/**
 * 평가 사실(Evaluation)로 결과 상태를 정한다.
 *
 * 핵심 오류(critical) — 하나라도 있으면 오답
 *  - 핵심 개념 누락 / 필수 개념을 원문과 반대로 씀
 *  - 반대 행동(major·critical) / 핵심 수치의 값·단위·연결 오류 / 핵심 관계 오류 / 핵심 대체 묶음 미충족
 *  단, 핵심 개념을 "못 찾은" 것뿐이고 다른 오류가 없는데 원문과 비슷하거나 개념 절반 이상을 맞혔다면
 *  표현 사전에 없는 말일 수 있으므로 오답 대신 검토 필요(uncertain)로 둔다.
 *
 * 정확도 문제(accuracy) — 일반 학습 모드에서도 부분 정답
 *  - 핵심 수치 누락, 범위 일부만 씀, 비핵심 수치 오류, 가벼운 반대 표현, 비핵심 관계 오류
 * 세부 누락(detail) — 실전 대비·원문 암기 모드에서만 부분 정답
 *  - 비핵심 필수 개념 누락, 단위 생략, 비핵심 수치 누락, 비핵심 대체 묶음 미충족
 *
 * 원문 암기 모드는 실전 대비 판정이 정답이어도 원문 유사도가 기준보다 낮으면 부분 정답이다.
 */

export const NEAR_VERBATIM_THRESHOLD = 0.85;
/** 핵심 표현을 못 찾았을 때 검토 필요로 넘기는 원문 유사도 */
export const UNCERTAIN_SIMILARITY = 0.6;
/** 핵심 표현을 못 찾았을 때 검토 필요로 넘기는 개념 충족률 */
export const UNCERTAIN_COVERAGE = 0.5;

export interface Issue {
  level: 'critical' | 'accuracy' | 'detail';
  /** 핵심 개념을 단지 못 찾은 경우(표현 차이일 수 있음) */
  onlyNotFound?: boolean;
  message: string;
}

export interface Decision {
  status: Exclude<GradingStatus, 'unanswered' | 'not_applicable' | 'ungraded'>;
  issues: Issue[];
  uncertainReasons: string[];
}

export function collectIssues(ev: Evaluation): { issues: Issue[]; uncertain: string[] } {
  const issues: Issue[] = [];
  const uncertain: string[] = [];

  for (const c of ev.concepts) {
    if (c.outcome === 'not_applicable' || c.groupId) continue;
    const label = c.concept.label;
    if (c.outcome === 'contradicted') {
      issues.push({
        level: c.effectiveRequired || c.concept.critical ? 'critical' : 'accuracy',
        message: `"${label}"을(를) 원문과 반대로 씀`,
      });
    } else if (c.outcome === 'uncertain') {
      if (c.effectiveRequired) uncertain.push(`"${label}": ${c.reason ?? '판단 불확실'}`);
    } else if (c.outcome === 'missing' && c.effectiveRequired) {
      issues.push(
        c.concept.critical
          ? { level: 'critical', onlyNotFound: true, message: `핵심 내용 "${label}" 누락` }
          : { level: 'detail', message: `"${label}" 누락` },
      );
    }
  }

  for (const g of ev.groups) {
    if (!g.group.required || g.met) continue;
    issues.push({ level: g.group.critical ? 'critical' : 'detail', onlyNotFound: true, message: `"${g.group.label}" 중 하나 이상 필요` });
  }

  for (const n of ev.numerics) {
    if (n.outcome === 'ok' || n.outcome === 'not_applicable') continue;
    const optional = n.applicability === 'optional';
    const crit = n.rule.critical && !optional;
    switch (n.outcome) {
      case 'wrong_value':
      case 'wrong_unit':
      case 'misbound':
        issues.push({ level: crit ? 'critical' : 'accuracy', message: `${n.rule.label}: ${n.outcome === 'wrong_unit' ? '단위 오류' : n.outcome === 'misbound' ? '다른 대상에 연결된 수치' : '값 오류'} (기준 ${n.expected}${n.found ? `, 답안 ${n.found}` : ''})` });
        break;
      case 'range_incomplete':
        issues.push({ level: 'accuracy', message: `${n.rule.label}: 범위 전체(${n.expected})를 써야 함` });
        break;
      case 'unit_missing':
        issues.push({ level: 'detail', message: `${n.rule.label}: 단위 누락` });
        break;
      case 'unbound':
        if (!optional) uncertain.push(`${n.rule.label}: 수치 ${n.found ?? ''}이(가) 무엇의 값인지 확인할 수 없음`);
        break;
      case 'missing':
        if (!optional) issues.push({ level: crit ? 'accuracy' : 'detail', message: `${n.rule.label} 누락 (기준 ${n.expected})` });
        break;
    }
  }

  for (const h of ev.contradictions) {
    if (h.uncertain) {
      uncertain.push(`반대 행동 "${h.rule.label}" 여부가 불확실함`);
      continue;
    }
    issues.push({ level: h.rule.severity === 'minor' ? 'accuracy' : 'critical', message: `잘못된 수행: ${h.rule.label}` });
  }

  for (const r of ev.relationships) {
    if (r.outcome === 'ok' || r.outcome === 'not_applicable') continue;
    const level = r.rule.critical ? 'critical' : 'accuracy';
    issues.push({
      level,
      onlyNotFound: r.outcome === 'missing',
      message: `${r.rule.label}: ${r.outcome === 'mismatched' ? '대상 연결 오류' : r.outcome === 'wrong_order' ? '순서 오류' : '연결 확인 불가'}${r.detail ? ` (${r.detail})` : ''}`,
    });
  }
  return { issues, uncertain };
}

export function decideStatus(ev: Evaluation, mode: GradingMode, similarity: number): Decision {
  const { issues, uncertain } = collectIssues(ev);
  const critical = issues.filter((i) => i.level === 'critical');

  if (critical.length > 0) {
    const onlyNotFound = critical.every((i) => i.onlyNotFound);
    if (onlyNotFound && (uncertain.length > 0 || similarity >= UNCERTAIN_SIMILARITY || ev.coverage >= UNCERTAIN_COVERAGE)) {
      return {
        status: 'uncertain',
        issues,
        uncertainReasons: [...uncertain, '핵심 표현을 사전에서 찾지 못했지만 명백한 오류도 없음 — 원문과 비교해 확인 필요'],
      };
    }
    return { status: 'incorrect', issues, uncertainReasons: uncertain };
  }
  if (uncertain.length > 0) return { status: 'uncertain', issues, uncertainReasons: uncertain };

  const accuracy = issues.some((i) => i.level === 'accuracy');
  const detail = issues.some((i) => i.level === 'detail');
  if (mode === 'concept') return { status: accuracy ? 'partial' : 'correct', issues, uncertainReasons: [] };
  if (accuracy || detail) return { status: 'partial', issues, uncertainReasons: [] };
  if (mode === 'near_verbatim' && similarity < NEAR_VERBATIM_THRESHOLD) {
    return {
      status: 'partial',
      issues: [...issues, { level: 'detail', message: `원문과 표현 차이가 큼 (유사도 ${Math.round(similarity * 100)}%, 기준 ${NEAR_VERBATIM_THRESHOLD * 100}%)` }],
      uncertainReasons: [],
    };
  }
  return { status: 'correct', issues, uncertainReasons: [] };
}
