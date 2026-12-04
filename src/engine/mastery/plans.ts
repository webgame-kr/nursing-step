import { getChecklist, getChecklistItem, getSkillById, getWrittenTopicById } from '../../repositories/database-repository';
import { getEMRRule, getWrittenRule } from '../grading';
import { WRITTEN_SCOPE_ID, type ErrorType } from '../learning/types';
import type { RetestPlan, ReviewItem } from './types';

/**
 * 오답 재시험 계획. 실제로 시작할 수 있는 세션 설정만 만든다(UI가 startStudySession으로 시작).
 * - 순서 오류·행동 누락: 그 행과 앞뒤 행동(±2)을 묶은 구간을 다시 조립한다(행동 하나의 뜻만 묻지 않는다).
 * - 세부사항: 단계별 자유서술(심화) · 수치·단위: 빈칸(심화)
 * - EMR: 그 실습의 EMR 기록 항목 전체를 무힌트로 다시 쓴다(기록값 오류는 사례 기반 작성)
 * - 수기: 원본 주제를 다시 쓴다(계산 주제는 계산 문제)
 */

export type RetestFilter =
  | 'all'
  | 'order'
  | 'hand_hygiene'
  | 'numeric'
  | 'emr_missing'
  | 'emr_value'
  | 'written_calc'
  | 'written_text';

export const RETEST_FILTER_LABELS: Record<RetestFilter, string> = {
  all: '전체 오답',
  order: '순서 오류만',
  hand_hygiene: '손위생 누락만',
  numeric: '수치·단위 오류만',
  emr_missing: 'EMR 기록 항목 누락만',
  emr_value: 'EMR 실제 기록값 오류만',
  written_calc: '수기 계산 문제만',
  written_text: '수기 서술형 오답만',
};

const ORDER_TYPES: ErrorType[] = ['cl_order', 'cl_missing_action', 'cl_repeated_missing', 'cl_duplicate', 'cl_extra'];
const DETAIL_TYPES: ErrorType[] = ['cl_detail_missing', 'cl_contradiction', 'cl_condition'];
const NUMERIC_TYPES: ErrorType[] = ['cl_numeric', 'cl_unit'];
const EMR_VALUE_TYPES: ErrorType[] = ['emr_value_wrong', 'emr_drug_wrong', 'emr_route_wrong', 'emr_dose_wrong', 'emr_site_wrong', 'emr_time_wrong', 'emr_unconfirmed', 'emr_timing_confused'];
const EMR_RECALL_TYPES: ErrorType[] = ['emr_field_missing', 'emr_conditional'];

const has = (item: Pick<ReviewItem, 'errorTypes'>, types: ErrorType[]) => item.errorTypes.some((e) => types.includes(e));

/** 체크리스트 행 ID(`oral:3-1`)의 실습 ID */
export function checklistSkillOf(itemId: string): string {
  return itemId.slice(0, Math.max(0, itemId.indexOf(':')));
}

export function isHandHygieneItem(itemId: string): boolean {
  const t = getChecklistItem(itemId)?.type;
  return t === 'hand_hygiene_wash' || t === 'hand_hygiene_rub';
}

export function isCalculationTopic(topicId: string): boolean {
  return getWrittenRule(topicId)?.questionKind === 'calculation' || !!getWrittenTopicById(topicId)?.calculationExample;
}

/** 원본 순서 기준 앞뒤 radius개를 포함한 구간(원본 order 순). 다른 실습 행은 섞지 않는다 */
export function neighborWindow(itemIds: readonly string[], radius = 2): string[] {
  const out = new Set<string>();
  for (const id of itemIds) {
    const item = getChecklistItem(id);
    if (!item) continue;
    const list = getChecklist(checklistSkillOf(item.id));
    const idx = list.findIndex((i) => i.id === id);
    for (let k = Math.max(0, idx - radius); k <= Math.min(list.length - 1, idx + radius); k++) out.add(list[k]!.id);
  }
  return [...out].sort((a, b) => (getChecklistItem(a)?.order ?? 0) - (getChecklistItem(b)?.order ?? 0));
}

export function emrItemIdsOf(skillId: string): string[] {
  return (getEMRRule(skillId)?.fields ?? []).map((f) => `emr:${skillId}:${f.fieldId}`);
}

function skillName(skillId: string): string {
  return getSkillById(skillId)?.name ?? skillId;
}

function groupBy<T>(xs: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const arr = m.get(k);
    if (arr) arr.push(x);
    else m.set(k, [x]);
  }
  return m;
}

export function filterForRetest(items: readonly ReviewItem[], filter: RetestFilter): ReviewItem[] {
  switch (filter) {
    case 'all':
      return [...items];
    case 'order':
      return items.filter((i) => i.domain === 'checklist' && i.errorTypes.includes('cl_order'));
    case 'hand_hygiene':
      return items.filter((i) => i.domain === 'checklist' && isHandHygieneItem(i.sourceItemId) && has(i, ['cl_missing_action', 'cl_repeated_missing', 'cl_order']));
    case 'numeric':
      return items.filter((i) => has(i, [...NUMERIC_TYPES, 'emr_dose_wrong', 'w_numeric', 'w_calc_result', 'w_unit_conversion']));
    case 'emr_missing':
      return items.filter((i) => i.domain === 'emr' && has(i, EMR_RECALL_TYPES));
    case 'emr_value':
      return items.filter((i) => i.domain === 'emr' && has(i, EMR_VALUE_TYPES));
    case 'written_calc':
      return items.filter((i) => i.domain === 'written' && isCalculationTopic(i.sourceItemId.slice(2)));
    case 'written_text':
      return items.filter((i) => i.domain === 'written' && !isCalculationTopic(i.sourceItemId.slice(2)));
  }
}

/** 고른 오답 항목 → 재시험 계획(실습·영역별로 나뉜다) */
export function planRetests(items: readonly ReviewItem[]): RetestPlan[] {
  const plans: RetestPlan[] = [];
  const checklist = items.filter((i) => i.domain === 'checklist' && getChecklistItem(i.sourceItemId));
  for (const [skillId, group] of groupBy(checklist, (i) => checklistSkillOf(i.sourceItemId))) {
    const order = group.filter((i) => has(i, ORDER_TYPES) || i.errorTypes.length === 0);
    const detail = group.filter((i) => has(i, DETAIL_TYPES));
    const numeric = group.filter((i) => has(i, NUMERIC_TYPES));
    if (order.length > 0) {
      const ids = neighborWindow(order.map((i) => i.sourceItemId));
      plans.push({
        key: `cl-order:${skillId}`,
        domain: 'checklist',
        skillId,
        mode: 'assemble',
        difficulty: 'basic',
        itemIds: ids,
        title: `${skillName(skillId)} · 틀린 구간 순서 조립`,
        reason: `순서·누락 오류 ${order.length}개 행과 앞뒤 행동(±2)을 함께 다시 조립합니다(${ids.length}개 행).`,
      });
    }
    if (detail.length > 0) {
      plans.push({
        key: `cl-detail:${skillId}`,
        domain: 'checklist',
        skillId,
        mode: 'step_write',
        difficulty: 'advanced',
        itemIds: detail.map((i) => i.sourceItemId),
        title: `${skillName(skillId)} · 세부사항 다시 쓰기`,
        reason: `세부사항·반대 행동 오류 ${detail.length}개 행을 단계별로 다시 씁니다.`,
      });
    }
    if (numeric.length > 0) {
      plans.push({
        key: `cl-numeric:${skillId}`,
        domain: 'checklist',
        skillId,
        mode: 'blank',
        difficulty: 'advanced',
        itemIds: numeric.map((i) => i.sourceItemId),
        title: `${skillName(skillId)} · 수치·단위 빈칸`,
        reason: `수치·단위 오류 ${numeric.length}개 행을 빈칸으로 다시 풉니다.`,
      });
    }
  }

  const emr = items.filter((i) => i.domain === 'emr');
  for (const [skillId, group] of groupBy(emr, (i) => i.skillId ?? i.sourceItemId.split(':')[1] ?? '')) {
    if (!skillId || !getSkillById(skillId)) continue;
    const all = emrItemIdsOf(skillId);
    if (all.length === 0) continue;
    const value = group.filter((i) => has(i, EMR_VALUE_TYPES));
    const recall = group.filter((i) => !has(i, EMR_VALUE_TYPES) || has(i, EMR_RECALL_TYPES));
    if (recall.length > 0) {
      plans.push({
        key: `emr-recall:${skillId}`,
        domain: 'emr',
        skillId,
        mode: 'emr_recall',
        difficulty: 'exam',
        itemIds: all,
        title: `${skillName(skillId)} · EMR 기록 항목 전체 다시 쓰기`,
        reason: `빠뜨린 기록 요소 ${recall.length}개가 있던 실습의 기록 항목 전체를 힌트 없이 다시 떠올립니다.`,
      });
    }
    if (value.length > 0) {
      plans.push({
        key: `emr-case:${skillId}`,
        domain: 'emr',
        skillId,
        mode: 'emr_case',
        difficulty: 'exam',
        itemIds: all,
        title: `${skillName(skillId)} · 사례 기반 EMR 다시 작성`,
        reason: `실제 기록값 오류 ${value.length}개가 있었습니다. 사례를 보고 기록을 다시 씁니다.`,
      });
    }
  }

  const written = items.filter((i) => i.domain === 'written');
  const calc = written.filter((i) => isCalculationTopic(i.sourceItemId.slice(2)));
  const text = written.filter((i) => !isCalculationTopic(i.sourceItemId.slice(2)));
  if (text.length > 0) {
    plans.push({
      key: 'w-write',
      domain: 'written',
      skillId: WRITTEN_SCOPE_ID,
      mode: 'w_write',
      difficulty: 'advanced',
      itemIds: text.map((i) => i.sourceItemId),
      title: '수기 · 틀린 주제 다시 쓰기',
      reason: `틀린 수기 주제 ${text.length}개를 원본 주제 단위로 다시 씁니다.`,
    });
  }
  if (calc.length > 0) {
    plans.push({
      key: 'w-calc',
      domain: 'written',
      skillId: WRITTEN_SCOPE_ID,
      mode: 'w_calc',
      difficulty: 'advanced',
      itemIds: calc.map((i) => i.sourceItemId),
      title: '수기 · 계산 문제 다시 풀기',
      reason: `계산 주제 오답 ${calc.length}개. 공식·단위 변환·결과를 다시 계산합니다.`,
    });
  }
  return plans;
}

/** 별표 대상(체크리스트 행·EMR 요소·수기 주제·실습 전체) → 학습 계획 */
export function planStarred(starredIds: readonly string[]): RetestPlan[] {
  const plans: RetestPlan[] = [];
  const cl = starredIds.filter((id) => getChecklistItem(id));
  for (const [skillId, ids] of groupBy(cl, (id) => checklistSkillOf(id))) {
    plans.push({
      key: `star-cl:${skillId}`,
      domain: 'checklist',
      skillId,
      mode: 'step_write',
      difficulty: 'advanced',
      itemIds: ids.sort((a, b) => getChecklistItem(a)!.order - getChecklistItem(b)!.order),
      title: `${skillName(skillId)} · 별표 행 다시 쓰기`,
      reason: `별표한 체크리스트 행 ${ids.length}개`,
    });
  }
  const emrSkills = new Set(starredIds.filter((id) => id.startsWith('emr:')).map((id) => id.split(':')[1]!));
  for (const skillId of emrSkills) {
    if (!getSkillById(skillId) || emrItemIdsOf(skillId).length === 0) continue;
    plans.push({
      key: `star-emr:${skillId}`,
      domain: 'emr',
      skillId,
      mode: 'emr_recall',
      difficulty: 'exam',
      itemIds: emrItemIdsOf(skillId),
      title: `${skillName(skillId)} · EMR 기록 항목 쓰기`,
      reason: '별표한 EMR 기록 요소가 있는 실습',
    });
  }
  const topics = [...new Set(starredIds.filter((id) => id.startsWith('w:')).map((id) => id.split('#')[0]!))].filter((id) => getWrittenTopicById(id.slice(2)));
  if (topics.length > 0) {
    plans.push({
      key: 'star-w',
      domain: 'written',
      skillId: WRITTEN_SCOPE_ID,
      mode: 'w_write',
      difficulty: 'advanced',
      itemIds: topics,
      title: '수기 · 별표 주제 쓰기',
      reason: `별표한 수기 주제 ${topics.length}개`,
    });
  }
  for (const id of starredIds.filter((x) => x.startsWith('skill:'))) {
    const skillId = id.slice(6);
    if (!getSkillById(skillId)) continue;
    plans.push({
      key: `star-skill:${skillId}`,
      domain: 'checklist',
      skillId,
      mode: 'next_choice',
      difficulty: 'advanced',
      itemIds: getChecklist(skillId).map((i) => i.id),
      title: `${skillName(skillId)} · 전체 다음 행동 선택`,
      reason: '별표한 실습',
    });
  }
  return plans;
}
