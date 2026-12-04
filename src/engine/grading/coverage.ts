import { dataset } from '../../data';
import { ruleHasContent } from './checklist-grader';
import { getEMRSampleScenarios } from './emr-scenarios';
import { getChecklistRule, getEMRRule, getWrittenRule } from './rule-store';
import type { GradingStatus } from './types';

/**
 * 채점 규칙 구축률. 빈 규칙 객체는 작성 완료로 세지 않는다.
 * "테스트 완료"는 그 항목의 테스트 답안이 3개 이상이고 정답·비정답 사례가 모두 있으며, 전부 통과한 경우만이다.
 * (테스트 통과 여부는 호출하는 쪽이 실제로 실행한 결과를 넘긴다.)
 */

export interface FixtureOutcome {
  itemId: string;
  expectedStatus: GradingStatus;
  passed: boolean;
}

export type RuleReadiness = 'not_authored' | 'draft' | 'review_required' | 'clinical_hold' | 'validated';

export function getGradingRuleStatus(itemId: string): RuleReadiness {
  const rule = getChecklistRule(itemId) ?? getWrittenRule(itemId);
  if (!rule || (!ruleHasContent(rule) && rule.status !== 'clinical_hold')) return 'not_authored';
  return rule.status;
}

function testedSet(fixtures: readonly FixtureOutcome[]): Set<string> {
  const by = new Map<string, FixtureOutcome[]>();
  for (const f of fixtures) by.set(f.itemId, [...(by.get(f.itemId) ?? []), f]);
  const out = new Set<string>();
  for (const [id, fs] of by) {
    const allPass = fs.every((f) => f.passed);
    const hasCorrect = fs.some((f) => f.expectedStatus === 'correct');
    const hasOther = fs.some((f) => f.expectedStatus !== 'correct');
    const held = fs.every((f) => f.expectedStatus === 'ungraded');
    if (allPass && ((fs.length >= 3 && hasCorrect && hasOther) || held)) out.add(id);
  }
  return out;
}

export interface CoverageRow {
  id: string;
  total: number;
  authored: number;
  draft: number;
  reviewRequired: number;
  clinicalHold: number;
  validated: number;
  notAuthored: number;
  tested: number;
}

export interface GradingCoverage {
  checklist: CoverageRow[];
  checklistTotal: CoverageRow;
  written: CoverageRow;
  /** caseBased: 사례 채점 엔진 지원 여부, sampleScenarios: 확인용 가상 사례 수 */
  emr: Array<{ skillId: string; fields: number; status: RuleReadiness; recall: boolean; caseBased: boolean; sampleScenarios: number }>;
}

function row(id: string, ids: string[], tested: Set<string>): CoverageRow {
  const r: CoverageRow = { id, total: ids.length, authored: 0, draft: 0, reviewRequired: 0, clinicalHold: 0, validated: 0, notAuthored: 0, tested: 0 };
  for (const i of ids) {
    const s = getGradingRuleStatus(i);
    if (s === 'not_authored') r.notAuthored++;
    else {
      if (s !== 'clinical_hold') r.authored++;
      if (s === 'draft') r.draft++;
      if (s === 'review_required') r.reviewRequired++;
      if (s === 'clinical_hold') r.clinicalHold++;
      if (s === 'validated') r.validated++;
    }
    if (tested.has(i)) r.tested++;
  }
  return r;
}

export function getGradingRuleCoverage(fixtures: readonly FixtureOutcome[] = []): GradingCoverage {
  const tested = testedSet(fixtures);
  const checklist = dataset.skills.map((s) => row(s.id, s.checklist.map((c) => c.id), tested));
  const sum = (k: keyof Omit<CoverageRow, 'id'>) => checklist.reduce((n, r) => n + r[k], 0);
  const checklistTotal: CoverageRow = {
    id: 'all',
    total: sum('total'),
    authored: sum('authored'),
    draft: sum('draft'),
    reviewRequired: sum('reviewRequired'),
    clinicalHold: sum('clinicalHold'),
    validated: sum('validated'),
    notAuthored: sum('notAuthored'),
    tested: sum('tested'),
  };
  const written = row('written', (dataset.writtenExam?.topics ?? []).map((t) => t.id), tested);
  const emr = dataset.skills.map((s) => {
    const r = getEMRRule(s.id);
    return { skillId: s.id, fields: r?.fields.length ?? 0, status: (r?.status ?? 'not_authored') as RuleReadiness, recall: !!r, caseBased: !!r, sampleScenarios: getEMRSampleScenarios(s.id).length };
  });
  return { checklist, checklistTotal, written, emr };
}
