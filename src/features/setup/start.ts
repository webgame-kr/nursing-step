import { navigate } from '../../app/useHashRoute';
import {
  createSession,
  MODE_INFO,
  type Difficulty,
  type RangeSpec,
  type ScenarioConditions,
  type StudyMode,
  type StudySession,
  type TimerSetting,
} from '../../engine/learning';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { getChecklistItem } from '../../repositories/database-repository';
import { saveSession } from '../../storage/sessions';
import { updateSettings } from '../../storage/settings';
import { MODE_DEFINITIONS } from '../modes/registry';
import type { ModeOptions } from '../modes/types';
import type { ChecklistItem } from '../../types';

export interface StartInput {
  /** 체크리스트·EMR은 실습 ID, 수기는 WRITTEN_SCOPE_ID 또는 관련 실습 ID */
  skillId: string;
  mode: StudyMode;
  range: RangeSpec;
  /** 체크리스트 행 ID · EMR 기록 요소 ID · 수기 주제 ID(w:<topic>) */
  itemIds: string[];
  difficulty: Difficulty;
  gradingMode: GradingMode;
  conditions: ScenarioConditions;
  timer: TimerSetting;
  options?: ModeOptions;
  /** 종합 실전시험의 한 단계로 만들 때 */
  examId?: string | null;
  /** 체크리스트가 아닌 영역의 채점 규칙 버전 */
  gradingRuleVersion?: string | null;
  seed?: number;
  now?: Date;
}

/**
 * 세션을 만든다(저장·이동 없음). 종합 실전시험 컨트롤러도 이 함수로 단계별 세션을 만든다.
 * 체크리스트 모드는 원본 order 순으로 정렬하고, 다른 영역은 넘긴 ID 순서를 그대로 쓴다.
 */
export function buildStudySession(input: StartInput): StudySession<unknown> {
  const def = MODE_DEFINITIONS[input.mode];
  const isChecklist = MODE_INFO[input.mode].domain === 'checklist';
  const items = isChecklist
    ? input.itemIds
        .map((id) => getChecklistItem(id))
        .filter((i): i is ChecklistItem => !!i)
        .sort((a, b) => a.order - b.order)
    : [];
  const itemIds = isChecklist ? items.map((i) => i.id) : [...input.itemIds];
  const base = createSession({
    skillId: input.skillId,
    mode: input.mode,
    range: input.range,
    selectedItemIds: itemIds,
    difficulty: input.difficulty,
    gradingMode: input.gradingMode,
    conditions: input.conditions,
    timer: input.timer,
    modeState: null as unknown,
    examId: input.examId ?? null,
    gradingRuleVersion: input.gradingRuleVersion,
    seed: input.seed,
    now: input.now,
  });
  const options = input.options ?? def.defaultOptions(input.difficulty);
  return {
    ...base,
    modeState: def.init({ skillId: input.skillId, items, itemIds, seed: base.seed, difficulty: input.difficulty, conditions: input.conditions, options }),
  };
}

/** 세션을 만들고 저장한 뒤 세션 화면으로 간다 */
export function startStudySession(input: StartInput): string {
  const session = buildStudySession(input);
  saveSession(session);
  updateSettings({ recent: { skillId: input.skillId, mode: input.mode, sessionId: session.id, at: session.startedAt } });
  navigate({ page: 'session', sessionId: session.id });
  return session.id;
}
