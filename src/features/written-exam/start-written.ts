import { WRITTEN_SCOPE_ID, type Difficulty, type StudyMode, type TimerSetting } from '../../engine/learning';
import { writtenItemId, writtenRuleVersion, type WrittenQuestion } from '../../engine/written';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { startStudySession } from '../setup/start';

export interface WrittenStartInput {
  mode: Extract<StudyMode, 'w_reference' | 'w_cover' | 'w_blank' | 'w_write' | 'w_calc'>;
  /** 실습 범위면 그 실습 ID(세션 제목용), 아니면 수기 전체 */
  skillId?: string | null;
  /** 원문 학습은 주제, 나머지는 확정된 문제 목록 */
  topicIds: string[];
  questions: WrittenQuestion[];
  difficulty: Difficulty;
  gradingMode: GradingMode;
  timer: TimerSetting;
  rangeLabel: string;
  requested: number | null;
  available: number | null;
}

/** 수기 세션 시작. 문제 ID를 세션에 고정해 새로고침 뒤에도 같은 문제·순서로 이어진다 */
export function startWrittenSession(input: WrittenStartInput): string {
  const topicIds = input.mode === 'w_reference' ? input.topicIds : [...new Set(input.questions.map((q) => q.topicId))];
  const itemIds = topicIds.map(writtenItemId);
  return startStudySession({
    skillId: input.skillId ?? WRITTEN_SCOPE_ID,
    mode: input.mode,
    range: { kind: 'manual', itemIds },
    itemIds,
    difficulty: input.difficulty,
    gradingMode: input.gradingMode,
    conditions: {},
    timer: input.timer,
    gradingRuleVersion: writtenRuleVersion(),
    options: {
      questionIds: input.questions.map((q) => q.questionId).join(','),
      rangeLabel: input.rangeLabel,
      requested: input.requested ?? '',
      available: input.available ?? '',
    },
  });
}
