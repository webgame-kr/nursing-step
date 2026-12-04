import type { ComponentType } from 'react';
import type { GradingContext, SequenceResult } from '../../engine/grading';
import type { Difficulty, ResultRow, ScenarioConditions, StudyMode, StudySession } from '../../engine/learning';
import type { ChecklistItem } from '../../types';

/**
 * 학습 모드 하나의 정의. 세션 화면(SessionPage)은 모드를 모르고 이 계약만 쓴다.
 *
 * - init: 설정 화면에서 고른 값으로 처음 modeState를 만든다(JSON으로 저장 가능해야 함).
 * - finalize: 저장된 세션만 보고 결과 행을 만든다(순수 함수). 시간 초과 자동 제출도 이것을 쓴다.
 *   결과를 남기지 않는 모드(A 원문 학습)는 null.
 * - View: 문제 화면. 상태를 바꿀 때는 update만 쓴다(바로 LocalStorage에 저장됨).
 * - Options: 설정 화면의 모드별 선택(없으면 생략).
 */

export type ModeOptions = Record<string, string | number | boolean>;

export interface ModeInitInput {
  skillId: string;
  /** 체크리스트 모드의 범위 항목(다른 영역은 빈 배열) */
  items: ChecklistItem[];
  /** 선택한 원본 ID(체크리스트 행 · EMR 기록 요소 `emr:<skill>:<field>` · 수기 주제 `w:<topic>`) */
  itemIds?: string[];
  seed: number;
  difficulty: Difficulty;
  conditions: ScenarioConditions;
  options: ModeOptions;
}

export interface FinalizeOutput {
  rows: ResultRow[];
  /** 결과에서 순서 정확도를 보이는가 */
  orderMatters: boolean;
  sequence?: SequenceResult;
  /** 일부만 풀고 제출했는가 */
  partial: boolean;
  /** 채점 엔진(채점 모드)을 썼는가 */
  gradingModeUsed: boolean;
  /** EMR 사례 ID 등(결과에 남김) */
  scenarioId?: string | null;
}

export interface ModeViewProps<S> {
  session: StudySession<S>;
  /** 범위 안 항목(원본 order 순) */
  items: ChecklistItem[];
  update: (fn: (s: StudySession<S>) => StudySession<S>) => void;
  /** 시간이 끝나 입력이 잠김 */
  locked: boolean;
  /** 제출(확인 대화상자를 거침) */
  requestSubmit: () => void;
  /**
   * 종합 실전시험(STEP 6) 안에서 보이는 중이다. 이때는 정답·개수·힌트·피드백을 보이지 않고,
   * 자체 제출 버튼 대신 시험 컨트롤러의 버튼을 쓴다(requestSubmit은 "이 단계 확정"으로 연결됨).
   */
  embeddedInExam?: boolean;
}

export interface ModeOptionsProps {
  skillId: string;
  items: ChecklistItem[];
  difficulty: Difficulty;
  value: ModeOptions;
  onChange: (next: ModeOptions) => void;
}

export interface ModeDefinition<S> {
  mode: StudyMode;
  defaultOptions: (difficulty: Difficulty) => ModeOptions;
  init: (input: ModeInitInput) => S;
  finalize: (session: StudySession<S>, items: ChecklistItem[]) => FinalizeOutput | null;
  View: ComponentType<ModeViewProps<S>>;
  Options?: ComponentType<ModeOptionsProps>;
  /** 제출 버튼 문구(기본 "제출") */
  submitLabel?: string;
  /** 문제를 다 풀기 전에도 제출할 수 있는가(일부 제출) */
  allowPartialSubmit: boolean;
  /** 지금 제출할 수 있는가. 안 되면 이유 문자열(예: 일부 제출을 끈 조립 모드에서 카드가 남음). 없으면 언제나 가능 */
  canSubmit?: (session: StudySession<S>, items: ChecklistItem[]) => true | string;
}

/** 세션의 상황 조건 → 채점 엔진 문맥 */
export function gradingContextOf(session: Pick<StudySession, 'conditions'>): GradingContext {
  return Object.keys(session.conditions).length > 0 ? { scenario: { conditions: session.conditions } } : {};
}

/** 실전(정답 비공개) 세션인가 */
export function isExamSession(session: Pick<StudySession, 'difficulty' | 'mode' | 'examId'>): boolean {
  return session.difficulty === 'exam' || session.mode === 'full_write' || !!session.examId;
}
