/** STEP 4 EMR 학습 엔진 공개 API(React 밖). 채점은 src/engine/grading의 gradeEMRRecall·gradeEMRCase를 쓴다. */
export * from './fields';
export * from './scenarios';
export * from './rows';
export * from './compare';
export type { EMRScenario, EMRScenarioReviewStatus } from '../../data/emr-scenarios/schema';
