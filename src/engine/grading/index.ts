/**
 * 채점 엔진 공개 API. 화면·학습 모드는 이 파일만 import한다(React 안에 채점 로직을 두지 않는다).
 * 같은 답안 + 같은 규칙 + 같은 시험 조건이면 항상 같은 결과를 낸다(외부 호출·난수·시간 의존 없음).
 */
export { normalizeText, prepareAnswer as normalizeAnswer, type PreparedAnswer } from './normalization';
export { gradeChecklistAnswer, gradeWithRule, DEFAULT_GRADING_MODE } from './checklist-grader';
export { gradeSkillSequence, segmentAnswers, type SequenceResult, type SequenceItemResult, type SequenceGradingOptions } from './sequence-aligner';
export { gradeEMRRecall, gradeEMRCase, type EMRCaseScenario, type EMRCaseValue, type PerformedAction } from './emr-grader';
export { gradeWrittenAnswer, checkCalculationExample, dropsPerMinute, type WrittenQuestionContext, type CalculationInput } from './written-grader';
export { getGradingRuleCoverage, getGradingRuleStatus, type GradingCoverage, type FixtureOutcome } from './coverage';
export { GRADING_MODE_INFO, getGradingModes, startGradingSession, type GradingSessionInfo } from './modes';
export type { GradingContext, GradingScenario } from './conditional-rules';
export { getChecklistRule, getWrittenRule, getEMRRule, conditionDefinitions } from './rule-store';
export * from './types';
export { getEMRSampleScenarios, EMR_SAMPLE_NOTICE, type EMRSampleScenario } from './emr-scenarios';
export { describeRule as describeNumericRule } from './numeric-validator';
export type { RuleReadiness, CoverageRow } from './coverage';
export { getChecklistRuleSetVersion } from './rule-store';
