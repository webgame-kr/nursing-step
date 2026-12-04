import file from '../../data/emr-scenarios/scenarios.json';
import { EMRScenarioFileSchema, type EMRScenario, type EMRScenarioReviewStatus } from '../../data/emr-scenarios/schema';
import type { EMRCaseScenario, PerformedAction } from '../grading';

/**
 * 사례 기반 EMR 작성용 가상 사례. 불러올 때 Zod로 검증한다(형식이 틀리면 바로 오류).
 * 자동 채점은 reviewStatus가 verified 또는 abstract_practice일 때만 한다.
 */

const parsed = EMRScenarioFileSchema.parse(file);

export const EMR_SCENARIO_NOTICE: string = parsed.notice;
export const EMR_SCENARIO_FILE_VERSION: string = parsed.version;

export const REVIEW_STATUS_LABELS: Record<EMRScenarioReviewStatus, string> = {
  verified: '검토 완료 사례',
  abstract_practice: '검토 전 가상 연습 사례 · 기록값 대조만 채점',
  needs_review: '자료 확인 필요 · 자동 채점 안 함',
};

export function getEMRScenarios(skillId?: string): EMRScenario[] {
  return skillId ? parsed.scenarios.filter((s) => s.skillId === skillId) : parsed.scenarios;
}

export function getEMRScenario(scenarioId: string): EMRScenario | undefined {
  return parsed.scenarios.find((s) => s.scenarioId === scenarioId);
}

/** 자동 채점을 켜는가 */
export function isScenarioGradable(s: Pick<EMRScenario, 'reviewStatus'>): boolean {
  return s.reviewStatus === 'verified' || s.reviewStatus === 'abstract_practice';
}

/** STEP 2 채점 엔진 형식으로 바꾼다 */
export function toEngineScenario(s: EMRScenario): EMRCaseScenario {
  return {
    id: s.scenarioId,
    description: s.patientContext.summary,
    fictional: true,
    skillId: s.skillId,
    conditions: { ...s.applicableConditions },
    values: s.expectedRecordValues as EMRCaseScenario['values'],
    unconfirmedReactions: s.unconfirmedReactions,
  };
}

/** 사례에서 하지 않은 행동(기록하면 오류). 한 행동은 performedActions로 넘기지 않아도 된다 */
export function performedActionsOf(s: EMRScenario): PerformedAction[] {
  return s.procedureEvents
    .filter((e) => !e.performed && e.expressions && e.expressions.length > 0)
    .map((e) => ({ key: e.key ?? e.text, label: e.label ?? e.text, expressions: e.expressions!, performed: false }));
}
