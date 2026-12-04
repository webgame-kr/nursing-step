import { getWrittenRule, type CalculationInput } from '../grading';
import { getAllWrittenTopics, getWrittenTopicById, getWrittenTopicMeta } from '../../repositories/database-repository';
import type { WrittenCategory, WrittenExamTopic } from '../../types';

/**
 * 수기 시험 문제 은행(STEP 5).
 * - 문제는 자료집 74~77쪽 수기 주제(writtenExam.topics)의 practicePrompt에서 만든다. 학교 기출문제가 아니다.
 * - 모든 정답은 그 주제의 originalText에 연결된다(answerSource = originalText). 일반 국가고시 문제로 바꾸지 않는다.
 * - 주제 하나에 기본 문제 하나. 같은 개념을 문장만 바꾸어 반복하지 않는다.
 * - 계산(iv-rate)만 자료집 공식 구조 그대로 수치를 바꾼 연습 문제를 덧붙인다("자료집 기반 추가 연습 문제").
 * - 임상 안전 검토 보류 주제(수혈반응 3개)는 목록·원문에는 남기고, 자동 출제·자동 채점에서는 뺀다.
 */

export const WRITTEN_ITEM_PREFIX = 'w:';
export const writtenItemId = (topicId: string) => `${WRITTEN_ITEM_PREFIX}${topicId}`;
export function topicIdOfItem(itemId: string): string | null {
  return itemId.startsWith(WRITTEN_ITEM_PREFIX) ? itemId.slice(WRITTEN_ITEM_PREFIX.length) : null;
}

/** 출제 유형. reason(이유 설명)은 서술형·나열형 안에 이유 개념이 있으면 태그로 붙는다 */
export type WrittenQuestionKind = 'short' | 'list' | 'descriptive' | 'comparison' | 'calculation';

export const WRITTEN_KIND_LABELS: Record<WrittenQuestionKind, string> = {
  short: '단답형',
  list: '나열형',
  descriptive: '서술형',
  comparison: '비교형',
  calculation: '계산형',
};

/** gradable 자동 채점 · clinical_hold 임상 안전 검토 보류 · no_rule 채점 규칙 없음 */
export type QuestionAvailability = 'gradable' | 'clinical_hold' | 'no_rule';

export const AVAILABILITY_LABELS: Record<QuestionAvailability, string> = {
  gradable: '자동 채점',
  clinical_hold: '임상 안전 검토 보류',
  no_rule: '채점 규칙 없음',
};

export interface CategoryInfo {
  key: WrittenCategory;
  letter: string;
  label: string;
}

/** 스펙 §18 순서: A 투약 공통 … H 수혈. 국소투약은 실습 체크리스트가 없어도 독립 카테고리 */
export const WRITTEN_CATEGORIES: CategoryInfo[] = [
  { key: 'medication-common', letter: 'A', label: '투약 공통' },
  { key: 'oral', letter: 'B', label: '경구투약' },
  { key: 'im', letter: 'C', label: '근육주사' },
  { key: 'sc', letter: 'D', label: '피하주사' },
  { key: 'id', letter: 'E', label: '피내주사' },
  { key: 'topical', letter: 'F', label: '국소투약' },
  { key: 'iv', letter: 'G', label: '정맥주사' },
  { key: 'transfusion', letter: 'H', label: '수혈' },
];

export const CATEGORY_LABEL: Record<WrittenCategory, string> = Object.fromEntries(WRITTEN_CATEGORIES.map((c) => [c.key, c.label])) as Record<
  WrittenCategory,
  string
>;

/**
 * 임상 안전 검토가 끝난 개념만 켜는 자리. 기본은 비어 있다(보류 주제 전체 보류).
 * 교수 검토 뒤 사람이 topicId → 검토 완료 개념 ID를 적고, 규칙 상태를 바꾸고, 회귀 테스트를 돌린다.
 * 사용자 자가판정으로는 바뀌지 않는다.
 */
export const CLINICAL_REVIEW_ENABLED: Readonly<Record<string, readonly string[]>> = {};

export interface CalculationSpec extends CalculationInput {
  /** 문제에 주어진 시간(시간 단위). 분으로 바꾸는 것은 학생 몫 */
  hours: number;
  /** 최종값만 묻는 문제(계산 과정 누락으로 감점하지 않음: concept 모드로 채점) */
  finalOnly: boolean;
  /** 문제에 표시하는 반올림·허용 오차 기준(채점 규칙의 rounding·tolerance에서 만든다) */
  roundingNote: string;
  /** 공식으로 계산한 정확한 값 */
  exact: number;
}

export interface WrittenQuestion {
  /** wq:<topicId> 또는 계산 변형 wq:iv-rate:v1 */
  questionId: string;
  topicId: string;
  /** 오답노트·별표용 원본 ID(w:<topicId>) */
  itemId: string;
  title: string;
  category: WrittenCategory;
  kind: WrittenQuestionKind;
  /** 이유를 설명해야 하는 개념이 있는가 */
  asksReason: boolean;
  prompt: string;
  /** 화면 표시용 출처 구분 */
  origin: 'source_practice_prompt' | 'calculation_variant';
  originLabel: string;
  /** 나열형: all 전체 암기(개수 비공개) · count 지정 개수 */
  listPolicy: { mode: 'all' } | { mode: 'count'; count: number } | null;
  calculation: CalculationSpec | null;
  availability: QuestionAvailability;
  holdReason: string | null;
  page: number;
  sourceRef: string;
  relatedSkillIds: string[];
  ruleStatus: string | null;
  isVariant: boolean;
  /** 원본 주제 안에서의 순서(자료집 순서 정렬용) */
  sourceOrder: number;
}

const SOURCE_LABEL = '자료집 기반 연습 문제 · 학교 기출 아님';
const VARIANT_LABEL = '자료집 기반 추가 연습 문제(수치 변경) · 학교 기출 아님';

function kindOf(topic: WrittenExamTopic): WrittenQuestionKind {
  const rule = getWrittenRule(topic.id);
  if (rule) return rule.questionKind === 'case' ? 'descriptive' : rule.questionKind;
  switch (getWrittenTopicMeta(topic.id)?.questionType) {
    case 'enumeration':
      return 'list';
    case 'short_answer':
      return 'short';
    case 'comparison':
      return 'comparison';
    case 'calculation':
      return 'calculation';
    default:
      return 'descriptive';
  }
}

export function availabilityOf(topic: WrittenExamTopic): { availability: QuestionAvailability; holdReason: string | null } {
  const rule = getWrittenRule(topic.id);
  if (topic.gradingStatus === 'hold_for_clinical_review' || rule?.status === 'clinical_hold') {
    const enabled = CLINICAL_REVIEW_ENABLED[topic.id] ?? [];
    return {
      availability: 'clinical_hold',
      holdReason:
        (topic.flags.find((f) => f.includes('임상 안전')) ?? '임상 안전 검토 보류') +
        (enabled.length > 0 ? ` (검토 완료 개념 ${enabled.length}개 별도 활성)` : ''),
    };
  }
  const hasContent = !!rule && (rule.requiredConcepts.length > 0 || rule.numericRules.length > 0 || rule.alternativeGroups.length > 0);
  if (!hasContent) return { availability: 'no_rule', holdReason: '채점 규칙이 아직 없습니다.' };
  return { availability: 'gradable', holdReason: null };
}

/** 채점 규칙의 반올림 기준을 문제 문장으로 */
export function roundingNoteOf(topicId: string): string {
  const calc = getWrittenRule(topicId)?.calculation;
  if (!calc) return '반올림 기준 없음';
  const tol = `허용 오차 ±${calc.tolerance}`;
  switch (calc.rounding) {
    case 'round':
      return `정수로 반올림(${tol})`;
    case 'floor':
      return `정수로 내림(${tol})`;
    case 'ceil':
      return `정수로 올림(${tol})`;
    case 'one_decimal':
      return `소수 첫째 자리까지(${tol})`;
    case 'any':
      return `정수(내림·반올림·올림) 또는 소수 첫째 자리 모두 인정(${tol})`;
  }
}

function baseQuestion(topic: WrittenExamTopic, index: number): WrittenQuestion {
  const rule = getWrittenRule(topic.id);
  const { availability, holdReason } = availabilityOf(topic);
  const kind = kindOf(topic);
  const policy = rule?.listPolicy;
  const ex = topic.calculationExample;
  return {
    questionId: `wq:${topic.id}`,
    topicId: topic.id,
    itemId: writtenItemId(topic.id),
    title: topic.title,
    category: getWrittenTopicMeta(topic.id)?.category ?? 'medication-common',
    kind,
    asksReason: !!rule?.requiredConcepts.some((c) => c.label.startsWith('이유')),
    prompt: topic.practicePrompt,
    origin: 'source_practice_prompt',
    originLabel: SOURCE_LABEL,
    listPolicy: kind === 'list' ? (policy && policy.requiredCount !== 'all' ? { mode: 'count', count: policy.requiredCount } : { mode: 'all' }) : null,
    calculation: ex
      ? {
          volumeMl: ex.volumeMl,
          durationMinutes: ex.durationMinutes,
          dropFactor: ex.dropFactorGttPerMl,
          hours: ex.durationMinutes / 60,
          finalOnly: false,
          roundingNote: `${roundingNoteOf(topic.id)} · 자료집 예시 답: 약 ${ex.printedResultGttPerMin}방울/분`,
          exact: (ex.volumeMl * ex.dropFactorGttPerMl) / ex.durationMinutes,
        }
      : null,
    availability,
    holdReason,
    page: topic.source.page,
    sourceRef: `자료집 p.${topic.source.page}`,
    relatedSkillIds: [...topic.relatedSkillIds],
    ruleStatus: rule?.status ?? null,
    isVariant: false,
    sourceOrder: index * 10,
  };
}

/**
 * 계산 변형 문제. 자료집 공식(분당 방울 수 = 전체 주입량 × 방울계수 ÷ 전체 주입 시간(분))과 같은 구조에서 수치만 바꾼다.
 * 방울계수는 문제마다 명시한다(모든 수액세트를 20gtt/mL로 고정하지 않음). 시간은 '시간'으로 주어 분 변환을 직접 하게 한다.
 * 공식은 문제에 보이지 않는다(공식 암기).
 */
const CALC_VARIANTS: Array<{ id: string; volumeMl: number; hours: number; dropFactor: number; finalOnly: boolean }> = [
  { id: 'v1', volumeMl: 1000, hours: 8, dropFactor: 20, finalOnly: false },
  { id: 'v2', volumeMl: 500, hours: 4, dropFactor: 15, finalOnly: false },
  { id: 'v3', volumeMl: 1200, hours: 10, dropFactor: 60, finalOnly: false },
  { id: 'v4', volumeMl: 600, hours: 5, dropFactor: 20, finalOnly: true },
];

function calcVariants(base: WrittenQuestion): WrittenQuestion[] {
  if (base.kind !== 'calculation' || !base.calculation) return [];
  const note = roundingNoteOf(base.topicId);
  return CALC_VARIANTS.map((v, i) => {
    const minutes = v.hours * 60;
    const prompt = v.finalOnly
      ? `수액 ${v.volumeMl}mL를 ${v.hours}시간 동안 방울계수 ${v.dropFactor}gtt/mL 수액세트로 주입한다. 분당 방울 수(gtt/min)만 쓰시오.`
      : `수액 ${v.volumeMl}mL를 ${v.hours}시간 동안 방울계수 ${v.dropFactor}gtt/mL 수액세트로 주입한다. 분당 방울 수 계산 공식과 계산 과정, 답(gtt/min)을 쓰시오.`;
    return {
      ...base,
      questionId: `wq:${base.topicId}:${v.id}`,
      prompt,
      origin: 'calculation_variant' as const,
      originLabel: VARIANT_LABEL,
      calculation: {
        volumeMl: v.volumeMl,
        durationMinutes: minutes,
        dropFactor: v.dropFactor,
        hours: v.hours,
        finalOnly: v.finalOnly,
        roundingNote: v.finalOnly ? `${note} · 최종값만 채점(계산 과정 없어도 감점 없음)` : note,
        exact: (v.volumeMl * v.dropFactor) / minutes,
      },
      isVariant: true,
      sourceOrder: base.sourceOrder + i + 1,
    };
  });
}

let cache: WrittenQuestion[] | null = null;

/** 전체 문제 은행(기본 문제 28개 + 계산 변형). 결정적이다(같은 데이터면 같은 ID·문장) */
export function getWrittenQuestionBank(): WrittenQuestion[] {
  if (!cache) {
    cache = getAllWrittenTopics().flatMap((t, i) => {
      const base = baseQuestion(t, i);
      return [base, ...calcVariants(base)];
    });
  }
  return cache;
}

export function getWrittenQuestion(questionId: string): WrittenQuestion | undefined {
  return getWrittenQuestionBank().find((q) => q.questionId === questionId);
}

/** 주제의 기본 문제 */
export function baseQuestionOf(topicId: string): WrittenQuestion | undefined {
  return getWrittenQuestion(`wq:${topicId}`);
}

export function questionsOfTopic(topicId: string): WrittenQuestion[] {
  return getWrittenQuestionBank().filter((q) => q.topicId === topicId);
}

/** 수기 규칙 파일 버전(세션·결과에 남긴다) */
export function writtenRuleVersion(): string | null {
  const first = getAllWrittenTopics().map((t) => getWrittenRule(t.id)).find((r) => !!r);
  return first?.version ?? null;
}

export function topicOrderOf(topicId: string): number {
  return getAllWrittenTopics().findIndex((t) => t.id === topicId);
}

export function topicOf(topicId: string): WrittenExamTopic | undefined {
  return getWrittenTopicById(topicId);
}

/** 주제별 기본 문제(변형 제외, 자료집 순서). 보류 주제 포함 */
export function baseQuestions(): WrittenQuestion[] {
  return getWrittenQuestionBank().filter((q) => !q.isVariant);
}
