import { useMemo } from 'react';
import { getEMRRule, DEFAULT_GRADING_MODE } from '../../engine/grading';
import { MODE_INFO, type ResultRow, type StudyResult } from '../../engine/learning';
import type { AttemptEntry, ManualJudgment, MasterySettings, RetestPlan, ReviewItem } from '../../engine/mastery';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getChecklistItem, getSkillById, getWrittenTopicById } from '../../repositories/database-repository';
import { readJSON } from '../../storage/local-store';
import { getMasterySettings } from '../../storage/mastery-settings';
import { getReviewItemMap, listAttempts, listJudgments } from '../../storage/review-items';
import { getResult, listResults } from '../../storage/study-results';
import { startStudySession } from '../setup/start';

/** 오답노트·기록·홈이 함께 쓰는 저장 데이터(저장소가 바뀔 때만 다시 읽는다) */
export interface ReviewData {
  itemMap: Record<string, ReviewItem>;
  items: ReviewItem[];
  attempts: AttemptEntry[];
  judgments: ManualJudgment[];
  settings: MasterySettings;
  results: StudyResult[];
}

export function useReviewData(): ReviewData {
  const rev = useStorageRevision();
  return useMemo(() => {
    const itemMap = getReviewItemMap();
    return { itemMap, items: Object.values(itemMap), attempts: listAttempts(), judgments: listJudgments(), settings: getMasterySettings(), results: listResults() };
  }, [rev]);
}

/** 실제 술기 자가·동료 평가(STEP 6, 키 'peer-evals'). 웹이 관찰한 결과가 아니며 자동 채점 근거로 쓰지 않는다 */
export interface PeerEvalRecord {
  id: string;
  skillId: string;
  performer?: string;
  evaluator?: string;
  startedAt?: string;
  savedAt?: string;
  durationSec?: number;
  rows: Array<{ itemId: string; score: 0 | 1 | 2 | null; reason?: string }>;
}

export function usePeerEvals(): PeerEvalRecord[] {
  const rev = useStorageRevision();
  return useMemo(() => {
    const list = readJSON<PeerEvalRecord[]>('peer-evals', []);
    return Array.isArray(list) ? [...list].sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? '')) : [];
  }, [rev]);
}

export function skillName(skillId: string | null): string {
  if (!skillId) return '수기';
  return getSkillById(skillId)?.name ?? skillId;
}

/** 항목 제목: 실습명 + 원본 번호 · EMR 기록 요소명 · 수기 주제명 */
export function itemTitle(item: Pick<ReviewItem, 'domain' | 'sourceItemId' | 'skillId'>): { scope: string; label: string; text: string | null } {
  const id = item.sourceItemId;
  if (item.domain === 'written') {
    const t = getWrittenTopicById(id.slice(2).split('#')[0]!);
    return { scope: '수기', label: t?.title ?? id, text: null };
  }
  if (item.domain === 'emr') {
    const [, skillId = '', fieldId = ''] = id.split(':');
    const f = getEMRRule(skillId)?.fields.find((x) => x.fieldId === fieldId);
    return { scope: `${skillName(skillId)} EMR`, label: f?.sourceLabel ?? fieldId, text: null };
  }
  const c = getChecklistItem(id);
  return { scope: skillName(id.split(':')[0] ?? null), label: c ? `${c.number}번` : id, text: c?.originalText ?? null };
}

export function rowOfAttempt(a: Pick<AttemptEntry, 'resultId' | 'rowKey'>): { result: StudyResult; row: ResultRow } | null {
  const result = getResult(a.resultId);
  const row = result?.rows.find((r) => r.key === a.rowKey);
  return result && row ? { result, row } : null;
}

export function modeLabel(mode: AttemptEntry['mode']): string {
  return MODE_INFO[mode]?.label ?? mode;
}

/** 재시험 시작(시간 제한 없음, 기본 채점 방식) */
export function startPlan(plan: RetestPlan): void {
  startStudySession({
    skillId: plan.skillId,
    mode: plan.mode,
    range: { kind: 'manual', itemIds: plan.itemIds },
    itemIds: plan.itemIds,
    difficulty: MODE_INFO[plan.mode].difficulties.includes(plan.difficulty) ? plan.difficulty : MODE_INFO[plan.mode].difficulties[0]!,
    gradingMode: DEFAULT_GRADING_MODE,
    conditions: {},
    timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
  });
}
