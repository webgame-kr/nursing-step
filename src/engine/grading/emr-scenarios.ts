import samples from '../../data/grading-rules/emr-scenarios/samples.json';
import type { EMRCaseScenario, PerformedAction } from './emr-grader';

/**
 * 채점 엔진 확인용 가상 EMR 사례(실제 환자·처방 아님).
 * 개발자 채점 콘솔과 테스트에서만 쓴다.
 */
export interface EMRSampleScenario extends EMRCaseScenario {
  performedActions?: PerformedAction[];
}

export const EMR_SAMPLE_NOTICE: string = samples.notice;

export function getEMRSampleScenarios(skillId?: string): EMRSampleScenario[] {
  const all = samples.scenarios as unknown as EMRSampleScenario[];
  return skillId ? all.filter((s) => s.skillId === skillId) : all;
}
