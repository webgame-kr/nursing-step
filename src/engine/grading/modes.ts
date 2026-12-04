import type { GradingMode } from '../../schemas/grading-rule.schema';

/**
 * 채점 엄격도.
 * 모드는 시험 시작 전에 고르고 시험 중에는 바꾸지 않는다(GradingSession이 고정한다).
 */
export const GRADING_MODE_INFO: Record<GradingMode, { label: string; description: string }> = {
  concept: {
    label: '일반 학습',
    description: '핵심 행동 중심. 비핵심 세부사항 누락은 피드백만 하고, 수치 오류·반대 행동·안전 관련 오류는 정답 처리하지 않는다.',
  },
  strict_semantic: {
    label: '실전 대비(기본)',
    description: '핵심 행동, 대상, 방법, 세부사항, 수치·단위, 조건, 반대 행동을 모두 본다. 표현이 달라도 필수 내용이 모두 맞으면 정답.',
  },
  near_verbatim: {
    label: '원문 암기',
    description: '실전 대비 판정에 더해 원문과의 유사도(85% 이상)를 요구한다. 띄어쓰기·문장부호·어미 차이는 허용하고 달라진 부분을 표시한다.',
  },
};

export function getGradingModes(): GradingMode[] {
  return ['concept', 'strict_semantic', 'near_verbatim'];
}

export interface GradingSessionInfo {
  mode: GradingMode;
  /** 시험 시작 시각(ISO) */
  startedAt: string;
  /** 채점에 쓴 규칙 버전(실습·수기·EMR별) */
  ruleVersions: Record<string, string>;
}

/** 시험 한 번의 채점 설정. 만든 뒤에는 모드를 바꿀 수 없다. */
export function startGradingSession(mode: GradingMode, ruleVersions: Record<string, string>, now: Date = new Date()): Readonly<GradingSessionInfo> {
  return Object.freeze({ mode, startedAt: now.toISOString(), ruleVersions: Object.freeze({ ...ruleVersions }) });
}
