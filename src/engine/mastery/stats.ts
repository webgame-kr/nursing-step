import { getAllSkills, getChecklist, getSkillById, getWrittenTopicById, getWrittenTopicsBySkill } from '../../repositories/database-repository';
import { domainOf, ERROR_TYPE_LABELS, type ErrorType, type StudyMode, type StudyResult } from '../learning/types';
import { isDue, isInNotebook, masteryClass, startOfDay } from './mastery';
import { emrItemIdsOf, planRetests, planStarred } from './plans';
import type { AttemptEntry, MasteryClass, MasterySettings, RetestPlan, ReviewItem } from './types';

/**
 * 학습 통계·준비 상태·오늘의 추천. 저장된 실제 기록만 쓴다.
 * - 시험하지 않은 항목을 0점으로 세지 않는다(값이 없으면 null = "기록 없음").
 * - 시간은 결과의 시작~제출 경과 시간만 측정한다(방치 시간 포함 가능). 집중 학습 시간은 측정하지 않는다.
 */

const DAY = 86_400_000;

export interface Accuracy {
  /** (정답 + 부분×0.5) / 판정 수. 판정이 없으면 null */
  value: number | null;
  evaluated: number;
}

function accuracyOf(attempts: readonly AttemptEntry[]): Accuracy {
  const judged = attempts.filter((a) => a.outcome === 'correct' || a.outcome === 'partial' || a.outcome === 'wrong');
  if (judged.length === 0) return { value: null, evaluated: 0 };
  const pts = judged.reduce((s, a) => s + (a.outcome === 'correct' ? 1 : a.outcome === 'partial' ? 0.5 : 0), 0);
  return { value: pts / judged.length, evaluated: judged.length };
}

const ORDER_MODES: ReadonlySet<StudyMode> = new Set(['next_choice', 'assemble', 'full_write']);
const DETAIL_MODES: ReadonlySet<StudyMode> = new Set(['blank', 'missing', 'step_write']);

/** 영역별 정확도: 수행 순서 · 수행 행동 · 세부사항 · EMR · 수기 */
export interface AreaAccuracy {
  order: Accuracy;
  action: Accuracy;
  detail: Accuracy;
  emr: Accuracy;
  written: Accuracy;
}

export function areaAccuracy(attempts: readonly AttemptEntry[]): AreaAccuracy {
  const auto = attempts.filter((a) => a.evidence !== 'self' && a.evidence !== 'peer');
  const cl = auto.filter((a) => a.domain === 'checklist');
  // 순서: 순서를 보는 모드에서 순서 오류가 없었는가
  const orderAtt = cl
    .filter((a) => ORDER_MODES.has(a.mode) && (a.outcome === 'correct' || a.outcome === 'partial' || a.outcome === 'wrong'))
    .map((a) => ({ ...a, outcome: a.orderError || a.autoStatus === 'missing' ? ('wrong' as const) : ('correct' as const) }));
  // 행동: 순서와 무관하게 행동을 맞게 썼는가(순서 오류는 행동 정답)
  const actionAtt = cl.filter((a) => ORDER_MODES.has(a.mode)).map((a) => (a.orderError && a.autoStatus === 'correct' ? { ...a, outcome: 'correct' as const } : a));
  return {
    order: accuracyOf(orderAtt),
    action: accuracyOf(actionAtt),
    detail: accuracyOf(cl.filter((a) => DETAIL_MODES.has(a.mode))),
    emr: accuracyOf(auto.filter((a) => a.domain === 'emr')),
    written: accuracyOf(auto.filter((a) => a.domain === 'written')),
  };
}

export interface LearningStatistics {
  resultCount: number;
  /** 결과의 시작~제출 경과 시간 합(초). 방치한 시간이 들어갈 수 있다 */
  elapsedSec: number;
  /** 종합 실전시험 수(시험 ID 기준) */
  examCount: number;
  skillsStudied: number;
  todayResults: number;
  dueToday: number;
  /** 연습 점수 평균(확정 판정 행이 있는 결과만). 없으면 null */
  averagePracticeRate: number | null;
  pendingReview: number;
  areas: AreaAccuracy;
  daily: Array<{ day: number; elapsedSec: number; results: number }>;
  weekly: Array<{ weekStart: number; elapsedSec: number; results: number }>;
  errorDistribution: Array<{ type: ErrorType; label: string; count: number }>;
  weakest: ReviewItem[];
  /** 같은 영역·모드·채점 방식끼리 묶은 최근 점수 */
  trends: Array<{ key: string; mode: StudyMode; gradingMode: string | null; points: Array<{ at: string; rate: number; evaluated: number; difficulty: string }> }>;
}

export function learningStatistics(
  results: readonly StudyResult[],
  attempts: readonly AttemptEntry[],
  items: readonly ReviewItem[],
  now: number,
): LearningStatistics {
  const today = startOfDay(now);
  const rated = results.filter((r) => r.summary.practiceScore !== null && r.summary.maxPracticeScore);
  const daily: LearningStatistics['daily'] = [];
  for (let k = 13; k >= 0; k--) {
    const day = today - k * DAY;
    const rs = results.filter((r) => startOfDay(new Date(r.finishedAt).getTime()) === day);
    daily.push({ day, elapsedSec: rs.reduce((s, r) => s + r.durationSec, 0), results: rs.length });
  }
  const weekly: LearningStatistics['weekly'] = [];
  const dow = (new Date(today).getDay() + 6) % 7; // 월요일 시작
  const thisWeek = today - dow * DAY;
  for (let k = 7; k >= 0; k--) {
    const ws = thisWeek - k * 7 * DAY;
    const rs = results.filter((r) => {
      const t = new Date(r.finishedAt).getTime();
      return t >= ws && t < ws + 7 * DAY;
    });
    weekly.push({ weekStart: ws, elapsedSec: rs.reduce((s, r) => s + r.durationSec, 0), results: rs.length });
  }
  const dist = new Map<ErrorType, number>();
  for (const it of items) for (const [k, v] of Object.entries(it.errorTypeCounts)) dist.set(k as ErrorType, (dist.get(k as ErrorType) ?? 0) + (v ?? 0));
  const trendMap = new Map<string, LearningStatistics['trends'][number]>();
  for (const r of [...results].sort((a, b) => a.finishedAt.localeCompare(b.finishedAt))) {
    if (r.summary.practiceScore === null || !r.summary.maxPracticeScore) continue;
    const key = `${domainOf(r)}|${r.mode}|${r.gradingMode ?? '-'}`;
    const t = trendMap.get(key) ?? { key, mode: r.mode, gradingMode: r.gradingMode, points: [] };
    t.points.push({ at: r.finishedAt, rate: r.summary.practiceScore / r.summary.maxPracticeScore, evaluated: r.summary.evaluated, difficulty: r.difficulty });
    trendMap.set(key, t);
  }
  return {
    resultCount: results.length,
    elapsedSec: results.reduce((s, r) => s + r.durationSec, 0),
    examCount: new Set(results.map((r) => r.examId).filter(Boolean)).size,
    skillsStudied: new Set(attempts.map((a) => a.skillId).filter((s): s is string => !!s && !!getSkillById(s))).size,
    todayResults: results.filter((r) => new Date(r.finishedAt).getTime() >= today).length,
    dueToday: items.filter((i) => isInNotebook(i) && isDue(i, now)).length,
    averagePracticeRate: rated.length === 0 ? null : rated.reduce((s, r) => s + r.summary.practiceScore! / r.summary.maxPracticeScore!, 0) / rated.length,
    pendingReview: attempts.filter((a) => a.outcome === 'pending').length,
    areas: areaAccuracy(attempts),
    daily,
    weekly,
    errorDistribution: [...dist]
      .filter(([k]) => k !== 'review_uncertain' && k !== 'rule_missing' && k !== 'clinical_hold')
      .map(([type, count]) => ({ type, label: ERROR_TYPE_LABELS[type], count }))
      .sort((a, b) => b.count - a.count),
    weakest: items
      .filter(isInNotebook)
      .sort((a, b) => b.incorrectCount + b.partialCount * 0.5 - (a.incorrectCount + a.partialCount * 0.5) || (b.lastIncorrectAt ?? 0) - (a.lastIncorrectAt ?? 0))
      .slice(0, 10),
    trends: [...trendMap.values()].map((t) => ({ ...t, points: t.points.slice(-8) })),
  };
}

// ── 실습별 준비 상태(§61) ─────────────────────────────

export interface SkillReadiness {
  skillId: string;
  name: string;
  rowCount: number;
  /** 원문 학습 완료 표시 행 수 */
  readRows: number;
  /** 한 번이라도 판정된 행 수 */
  testedRows: number;
  /** 숙련도 평균(판정된 행만). 없으면 null */
  checklistMastery: number | null;
  order: Accuracy;
  detail: Accuracy;
  emrRecall: Accuracy;
  emrCase: Accuracy;
  emrMastery: number | null;
  written: Accuracy;
  writtenTopics: number;
  /** 최근 종합 실전시험 단계 결과(연습 점수 비율) */
  lastExamRate: number | null;
  lastExamAt: string | null;
  untestedRows: number;
  pendingReview: number;
  weakCount: number;
  lastStudiedAt: number | null;
  /** 더 복습할 영역 안내(기록이 없는 영역은 "기록 없음"으로만 안내) */
  advice: string[];
}

function mean(xs: number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function skillReadiness(
  skillId: string,
  itemMap: Readonly<Record<string, ReviewItem>>,
  attempts: readonly AttemptEntry[],
  results: readonly StudyResult[],
  completed: ReadonlySet<string>,
  settings: MasterySettings,
  now: number,
): SkillReadiness {
  const rows = getChecklist(skillId);
  const own = attempts.filter((a) => a.skillId === skillId && a.evidence !== 'peer');
  const clItems = rows.map((r) => itemMap[r.id]).filter((i): i is ReviewItem => !!i && i.masteryScore !== null);
  const topicIds = new Set(getWrittenTopicsBySkill(skillId).map((t) => `w:${t.id}`));
  const writtenAtt = attempts.filter((a) => a.domain === 'written' && topicIds.has(a.sourceItemId) && a.evidence !== 'self');
  const emrIds = emrItemIdsOf(skillId);
  const emrItems = emrIds.map((id) => itemMap[id]).filter((i): i is ReviewItem => !!i && i.masteryScore !== null);
  const examResults = results.filter((r) => r.examId && r.skillId === skillId && r.summary.maxPracticeScore);
  const lastExam = examResults.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))[0];
  const auto = own.filter((a) => a.evidence !== 'self');
  const area = areaAccuracy(auto);
  const r: SkillReadiness = {
    skillId,
    name: getSkillById(skillId)?.name ?? skillId,
    rowCount: rows.length,
    readRows: rows.filter((x) => completed.has(x.id)).length,
    testedRows: clItems.length,
    checklistMastery: mean(clItems.map((i) => i.masteryScore!)),
    order: area.order,
    detail: area.detail,
    emrRecall: accuracyOf(auto.filter((a) => a.domain === 'emr' && a.mode === 'emr_recall')),
    emrCase: accuracyOf(auto.filter((a) => a.domain === 'emr' && a.mode === 'emr_case')),
    emrMastery: mean(emrItems.map((i) => i.masteryScore!)),
    written: accuracyOf(writtenAtt),
    writtenTopics: topicIds.size,
    lastExamRate: lastExam ? lastExam.summary.practiceScore! / lastExam.summary.maxPracticeScore! : null,
    lastExamAt: lastExam?.finishedAt ?? null,
    untestedRows: rows.length - clItems.length,
    pendingReview: own.filter((a) => a.outcome === 'pending').length,
    weakCount: [...rows.map((x) => x.id), ...emrIds]
      .map((id) => itemMap[id])
      .filter((i): i is ReviewItem => !!i && ['weak', 'due'].includes(masteryClass(i, settings, now))).length,
    lastStudiedAt: own.length === 0 ? null : Math.max(...own.map((a) => a.at)),
    advice: [],
  };
  const pct = (a: Accuracy) => (a.value === null ? null : Math.round(a.value * 100));
  if (r.testedRows === 0) r.advice.push('체크리스트 시험 기록이 없습니다. 순서 학습부터 시작하세요.');
  else if (r.untestedRows > 0) r.advice.push(`아직 판정되지 않은 행 ${r.untestedRows}개가 있습니다.`);
  if (pct(r.order) !== null && pct(r.order)! < 80) r.advice.push(`수행 순서 정확도 ${pct(r.order)}% — 순서 조립·전체 쓰기를 더 하세요.`);
  if (pct(r.detail) !== null && pct(r.detail)! < 80) r.advice.push(`세부사항 정확도 ${pct(r.detail)}% — 빈칸·단계별 쓰기를 더 하세요.`);
  if (r.emrRecall.value === null) r.advice.push('EMR 기록 항목 무힌트 시험 기록이 없습니다.');
  else if (pct(r.emrRecall)! < 100) r.advice.push(`EMR 기록 항목 정확도 ${pct(r.emrRecall)}% — 빠뜨린 요소를 다시 떠올리세요.`);
  if (r.writtenTopics > 0 && r.written.value === null) r.advice.push(`관련 수기 주제 ${r.writtenTopics}개의 시험 기록이 없습니다.`);
  if (r.weakCount > 0) r.advice.push(`취약·복습 필요 항목 ${r.weakCount}개`);
  if (r.pendingReview > 0) r.advice.push(`자동 판단이 보류된 답 ${r.pendingReview}개(검토 필요)`);
  return r;
}

export function allSkillReadiness(
  itemMap: Readonly<Record<string, ReviewItem>>,
  attempts: readonly AttemptEntry[],
  results: readonly StudyResult[],
  completed: ReadonlySet<string>,
  settings: MasterySettings,
  now: number,
): SkillReadiness[] {
  return getAllSkills().map((s) => skillReadiness(s.id, itemMap, attempts, results, completed, settings, now));
}

// ── 오늘의 추천(§62) ─────────────────────────────

export interface Recommendation {
  key: string;
  title: string;
  /** 추천 이유(실제 기록에서 만든 문장) */
  reasons: string[];
  plan: RetestPlan;
  priority: number;
}

function itemLabel(item: ReviewItem): string {
  if (item.domain === 'written') return getWrittenTopicById(item.sourceItemId.slice(2))?.title ?? item.sourceItemId;
  if (item.domain === 'emr') return item.sourceItemId.split(':').slice(2).join(':');
  return item.sourceItemId.split(':').slice(1).join(':') + '번';
}

/**
 * 오늘 복습할 것. 순서: 반복 오답 행동 → 무힌트 쓰기에서 빠뜨린 항목 → 반복해서 빠뜨린 EMR 요소 →
 * 복습일이 지난 수기 주제 → 오래 복습하지 않은 실습 → 별표.
 */
export function recommendations(
  items: readonly ReviewItem[],
  attempts: readonly AttemptEntry[],
  starred: readonly string[],
  settings: MasterySettings,
  now: number,
  opts: { labelOf?: (item: ReviewItem) => string; staleDays?: number; limit?: number } = {},
): Recommendation[] {
  const label = opts.labelOf ?? itemLabel;
  const out: Recommendation[] = [];
  const nb = items.filter(isInNotebook);
  const due = nb.filter((i) => isDue(i, now));
  const add = (priority: number, group: ReviewItem[], reasonOf: (i: ReviewItem) => string) => {
    for (const plan of planRetests(group)) {
      if (out.some((r) => r.plan.key === plan.key)) continue;
      const rel = group.filter((i) => plan.itemIds.includes(i.sourceItemId) || (plan.domain === 'emr' && i.domain === 'emr' && i.skillId === plan.skillId));
      if (rel.length === 0) continue;
      out.push({ key: `${priority}:${plan.key}`, title: plan.title, reasons: rel.slice(0, 3).map(reasonOf), plan, priority });
    }
  };

  // 1. 반복해서 틀린 수행 행동
  add(1, due.filter((i) => i.domain === 'checklist' && i.incorrectCount + i.partialCount >= 2), (i) => `${label(i)}: 지금까지 ${i.incorrectCount + i.partialCount}회 오답`);
  // 2. 무힌트 자유서술에서 누락
  const freeMissIds = new Set(attempts.filter((a) => a.evidence === 'free_text' && a.outcome === 'wrong').map((a) => a.sourceItemId));
  add(2, due.filter((i) => i.domain === 'checklist' && freeMissIds.has(i.sourceItemId)), (i) => `${label(i)}: 무힌트 쓰기에서 빠뜨림`);
  // 3. 반복해서 빠뜨린 EMR 기록 요소
  add(3, due.filter((i) => i.domain === 'emr'), (i) => `${getSkillById(i.skillId ?? '')?.name ?? ''} EMR ${label(i)}: ${i.incorrectCount + i.partialCount}회 기록 누락·오류`);
  // 4. 복습일이 지난 수기 주제
  add(4, due.filter((i) => i.domain === 'written'), (i) => `${label(i)}: 복습 예정일 지남${i.errorTypes.includes('w_unit_conversion') ? ' · 단위 변환 복습 필요' : ''}`);
  // 1·2에 들지 않은 나머지 체크리스트 오답(복습일 지남)
  add(4.5, due.filter((i) => i.domain === 'checklist'), (i) => `${label(i)}: 복습 예정일 지남`);

  // 5. 오래 복습하지 않은 실습
  const staleDays = opts.staleDays ?? 7;
  const lastBySkill = new Map<string, number>();
  for (const a of attempts) if (a.skillId && getSkillById(a.skillId)) lastBySkill.set(a.skillId, Math.max(lastBySkill.get(a.skillId) ?? 0, a.at));
  for (const [skillId, last] of lastBySkill) {
    const days = Math.floor((now - last) / DAY);
    if (days < staleDays) continue;
    const ids = getChecklist(skillId).map((x) => x.id);
    out.push({
      key: `5:stale:${skillId}`,
      title: `${getSkillById(skillId)?.name} · 전체 다음 행동 선택`,
      reasons: [`마지막 학습 ${days}일 전`],
      plan: { key: `stale:${skillId}`, domain: 'checklist', skillId, mode: 'next_choice', difficulty: 'advanced', itemIds: ids, title: '', reason: '' },
      priority: 5,
    });
  }
  // 6. 별표
  for (const plan of planStarred(starred)) {
    if (out.some((r) => r.plan.key === plan.key)) continue;
    out.push({ key: `6:${plan.key}`, title: plan.title, reasons: [plan.reason], plan, priority: 6 });
  }
  void settings;
  return out.sort((a, b) => a.priority - b.priority).slice(0, opts.limit ?? 8);
}

export type { MasteryClass };
