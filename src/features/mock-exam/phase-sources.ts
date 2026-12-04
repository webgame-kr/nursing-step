import type { ExamConfig, EmrMethod } from '../../engine/exam';
import { emrRuleVersion, getEMRFields, getEMRScenarios, isScenarioGradable } from '../../engine/emr';
import { WRITTEN_SCOPE_ID, type StudyMode } from '../../engine/learning';
import { getAllSkills } from '../../repositories/database-repository';
import { candidatesFor, orderQuestions, writtenItemId, writtenRuleVersion, type WrittenQuestion, type WrittenRange } from '../../engine/written';
import type { ModeOptions } from '../modes/types';

/**
 * 종합시험 단계가 쓰는 문제 출처(EMR 기록 요소·사례, 수기 주제).
 * (작업 중: EMR 사례·수기 문항 선택은 STEP 4·5 엔진 연결 후 교체)
 */

export function examSkillCandidates(): string[] {
  return getAllSkills().map((s) => s.id);
}

export interface EmrStepSource {
  mode: StudyMode;
  itemIds: string[];
  conditions: Record<string, boolean>;
  options: ModeOptions;
  scenarioId: string | null;
  gradingRuleVersion: string | null;
  notices: string[];
}

/** 자동 채점 가능한 사례(검토 전 연습 사례 포함, needs_review 제외). 첫 사례를 쓴다(고정 → 새로고침해도 같음) */
function gradableScenario(skillId: string) {
  return getEMRScenarios(skillId).find((x) => isScenarioGradable(x));
}

export function emrStepSource(skillId: string, method: EmrMethod): EmrStepSource {
  const itemIds = getEMRFields(skillId).map((f) => f.itemId);
  const version = emrRuleVersion(skillId);
  if (method === 'case') {
    const sc = gradableScenario(skillId);
    if (!sc) throw new Error(`${skillId}: 자동 채점할 수 있는 EMR 사례가 없습니다.`);
    const notices =
      sc.reviewStatus === 'abstract_practice'
        ? ['검토 전 가상 연습 사례입니다(추상 약물명, 임상 처방 아님). 사례에 적힌 값을 기록에 옮겼는지만 채점합니다.']
        : [];
    return {
      mode: 'emr_case',
      itemIds,
      conditions: {},
      options: { scenarioId: sc.scenarioId },
      scenarioId: sc.scenarioId,
      gradingRuleVersion: version,
      notices,
    };
  }
  return {
    mode: 'emr_recall',
    itemIds,
    conditions: {},
    options: {},
    scenarioId: null,
    gradingRuleVersion: version,
    notices: [],
  };
}

export interface WrittenStepSource {
  skillId: string;
  itemIds: string[];
  options: ModeOptions;
  gradingRuleVersion: string | null;
  notices: string[];
}

function writtenCandidates(config: Pick<ExamConfig, 'skillIds' | 'writtenScope'>) {
  const ranges: WrittenRange[] = config.writtenScope === 'all' ? [{ kind: 'all' }] : config.skillIds.map((skillId) => ({ kind: 'skill', skillId }));
  if (config.writtenScope === 'related_common') ranges.push({ kind: 'topic', topicId: 'rights6' });
  const usable = new Map<string, WrittenQuestion>();
  const excluded = new Map<string, string>();
  for (const r of ranges) {
    const c = candidatesFor(r);
    for (const q of c.usable) usable.set(q.questionId, q);
    for (const e of c.excluded) excluded.set(e.topicId, e.title);
  }
  return { usable: [...usable.values()], excluded: [...excluded.values()] };
}

/**
 * 수기 단계 문항: 선택 실습 관련 주제(relatedSkillIds) · 투약 공통 · 전체. 임상 안전 보류·규칙 없음 주제는 내지 않는다.
 * 순서는 시드로 섞고(새로고침해도 세션에 고정), 요청 수가 가용 수보다 많으면 가용 수만 낸다(중복 생성 없음).
 */
export function writtenStepSource(config: Pick<ExamConfig, 'skillIds' | 'writtenScope' | 'writtenCount'>, seed = 1): WrittenStepSource {
  const { usable, excluded } = writtenCandidates(config);
  const ordered = orderQuestions(usable, 'random', seed);
  const chosen = ordered.slice(0, Math.max(0, Math.min(config.writtenCount, ordered.length)));
  const notices: string[] = [];
  if (excluded.length > 0) notices.push(`출제하지 않은 주제(검토 보류 등): ${excluded.join(', ')}.`);
  notices.push('자료집 기반 연습 문제입니다(학교 기출 아님). 문항마다 빈 입력란 하나에 쓰고, 건너뛰어도 됩니다.');
  return {
    skillId: config.skillIds.length === 1 ? config.skillIds[0]! : WRITTEN_SCOPE_ID,
    itemIds: [...new Set(chosen.map((q) => writtenItemId(q.topicId)))],
    options: { questionIds: chosen.map((q) => q.questionId).join(','), rangeLabel: '종합시험 수기', requested: config.writtenCount, available: usable.length },
    gradingRuleVersion: writtenRuleVersion(),
    notices,
  };
}

/** 사례 기반 EMR을 이 실습에서 자동 채점으로 쓸 수 있는가(시작 전 안내용) */
export function emrCaseAvailability(skillId: string): {
  available: boolean;
  reason: string;
} {
  if (gradableScenario(skillId)) return { available: true, reason: '' };
  return getEMRScenarios(skillId).length > 0
    ? {
        available: false,
        reason: '사례가 임상 검토 대기(needs_review)라 자동 채점하지 않음',
      }
    : { available: false, reason: '사례 자료 없음' };
}

/** 수기 단계에 낼 수 있는 문항 수(검토 보류 제외, 중복 생성 없음) */
export function writtenAvailableCount(config: Pick<ExamConfig, 'skillIds' | 'writtenScope'>): number {
  return writtenStepSource({ ...config, writtenCount: Number.MAX_SAFE_INTEGER }).itemIds.length;
}
