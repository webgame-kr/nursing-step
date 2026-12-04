import { emrRuleVersion, getEMRFields } from '../../engine/emr';
import { DEFAULT_GRADING_MODE } from '../../engine/grading';
import { MODE_INFO, type TimerSetting } from '../../engine/learning';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { buildStudySession, startStudySession, type StartInput } from '../setup/start';

export type EmrMode = 'emr_reference' | 'emr_cover' | 'emr_recall' | 'emr_case';

export interface EmrStartOptions {
  skillId: string;
  mode: EmrMode;
  gradingMode?: GradingMode;
  timer?: TimerSetting;
  scenarioId?: string | null;
  /** 종합 실전시험의 단계로 만들 때 */
  examId?: string | null;
  seed?: number;
}

/**
 * EMR 세션 입력. 범위는 언제나 그 실습의 기록 요소 전체다(항목 암기 시험은 원문 항목 모두를 평가).
 * EMR에는 자료상 공식 시간이 없어 타이머는 없음 또는 사용자 지정만 쓴다.
 */
export function emrStartInput(o: EmrStartOptions): StartInput {
  const ids = getEMRFields(o.skillId).map((f) => f.itemId);
  return {
    skillId: o.skillId,
    mode: o.mode,
    range: { kind: 'all' },
    itemIds: ids,
    difficulty: MODE_INFO[o.mode].difficulties[0]!,
    gradingMode: o.gradingMode ?? DEFAULT_GRADING_MODE,
    conditions: {},
    timer: o.timer && o.timer.kind !== 'source' ? o.timer : { kind: 'none', minutes: null, onExpire: 'auto_submit' },
    options: o.mode === 'emr_case' ? { scenarioId: o.scenarioId ?? '' } : {},
    examId: o.examId ?? null,
    gradingRuleVersion: emrRuleVersion(o.skillId),
    seed: o.seed,
  };
}

/** 저장·이동 없이 세션만 만든다(종합 실전시험 컨트롤러용) */
export function buildEmrSession(o: EmrStartOptions) {
  return buildStudySession(emrStartInput(o));
}

/** 세션을 만들고 세션 화면으로 간다 */
export function startEmrSession(o: EmrStartOptions): string {
  return startStudySession(emrStartInput(o));
}
