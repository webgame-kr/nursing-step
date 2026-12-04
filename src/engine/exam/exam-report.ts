import type { ResultRow, StudyResult } from '../learning/types';
import type { ExamPartKind, ExamSession } from './types';

/**
 * 종합 실전시험 채점 정리.
 * - 영역(체크리스트·EMR·수기)을 따로 보인다. 하나의 불투명한 총점만 내지 않는다.
 * - 검토 필요·미채점은 판정 보류(확정 점수에서 빼고 따로 센다). 해당 없음은 평가 대상에서 뺀다.
 * - 총점이 필요하면 사용자가 고른 학습용 가중치로만 계산한다(학교 공식 배점 아님).
 */

export const EMR_ROLE_NOTE = 'EMR 기록 내용(기록 항목·값)은 EMR 영역에서 따로 평가합니다. 체크리스트에서는 기록하는 행동과 시점만 봅니다(중복 감점 방지).';

/**
 * 중복 감점 방지(§45). 체크리스트의 EMR 기록 행은 "기록하는 행동·시점"만 평가한다.
 * 그 행이 답과 짝지어졌는데(행동은 함) 기록 항목 세부가 빠져 부분 정답이 된 경우 정답으로 보고,
 * 기록 내용은 EMR 단계 결과에서만 평가한다. 반대 행동·누락·순서 오류는 그대로 둔다.
 */
export function separateEmrRole(rows: ResultRow[], isEmrRecordRow: (itemId: string) => boolean): ResultRow[] {
  return rows.map((r) => {
    if (!isEmrRecordRow(r.itemId)) return r;
    if (r.status === 'partial' && r.userPosition !== null && r.contradictions.length === 0) {
      return {
        ...r,
        status: 'correct',
        missingConcepts: [],
        feedback: [...r.feedback, '체크리스트 판정: 기록 행동 수행(원래 부분 정답 — 기록 항목 세부 누락은 EMR 영역에서 평가)', EMR_ROLE_NOTE],
        errorTypes: (r.errorTypes ?? []).filter((e) => e !== 'cl_detail_missing'),
      };
    }
    return { ...r, feedback: [...r.feedback, EMR_ROLE_NOTE] };
  });
}

export interface PartSummary {
  kind: ExamPartKind;
  skillIds: string[];
  resultIds: string[];
  /** 전체 행(해당 없음 포함) */
  totalRows: number;
  /** 확정 평가 행(정답·부분·오답·미응답·누락) */
  evaluated: number;
  correct: number;
  partial: number;
  incorrect: number;
  missing: number;
  orderErrors: number;
  /** 판정 보류(검토 필요) */
  review: number;
  ungraded: number;
  notApplicable: number;
  /** (정답 + 부분×0.5) / 평가 행. 평가 행 없으면 null */
  accuracy: number | null;
  /** 체크리스트 순서 정확도 */
  orderAccuracy: number | null;
  practiceScore: number | null;
  maxPracticeScore: number | null;
}

export interface ExamReport {
  parts: PartSummary[];
  /** 확정 점수 합(학습용) */
  practiceScore: number | null;
  maxPracticeScore: number | null;
  /** 평가 가능 범위: 확정 평가 행 / (전체 행 - 해당 없음) */
  evaluableRatio: number | null;
  reviewCount: number;
  ungradedCount: number;
}

const KINDS: ExamPartKind[] = ['checklist', 'emr', 'written'];

export function buildExamReport(exam: Pick<ExamSession, 'steps'>, results: StudyResult[]): ExamReport {
  const byId = new Map(results.map((r) => [r.sessionId, r]));
  const parts: PartSummary[] = [];
  for (const kind of KINDS) {
    const steps = exam.steps.filter((s) => s.kind === kind);
    if (steps.length === 0) continue;
    const rs = steps.map((s) => byId.get(s.sessionId)).filter((r): r is StudyResult => !!r);
    const sum = (f: (r: StudyResult) => number) => rs.reduce((a, r) => a + f(r), 0);
    const evaluated = sum((r) => r.summary.evaluated);
    const correct = sum((r) => r.summary.correct);
    const partial = sum((r) => r.summary.partial);
    const placedOrder = rs.filter((r) => r.summary.orderAccuracy !== null);
    let orderAccuracy: number | null = null;
    if (kind === 'checklist' && placedOrder.length > 0) {
      const placed = placedOrder.reduce((a, r) => a + r.rows.filter((x) => x.userPosition !== null && x.status !== 'not_applicable').length, 0);
      const errs = placedOrder.reduce((a, r) => a + r.summary.orderErrors, 0);
      orderAccuracy = placed > 0 ? (placed - errs) / placed : null;
    }
    const scored = rs.filter((r) => r.summary.practiceScore !== null);
    parts.push({
      kind,
      skillIds: steps.map((s) => s.skillId).filter((x): x is string => x !== null),
      resultIds: rs.map((r) => r.id),
      totalRows: sum((r) => r.rows.length),
      evaluated,
      correct,
      partial,
      incorrect: sum((r) => r.summary.incorrect),
      missing: sum((r) => r.summary.missing),
      orderErrors: sum((r) => r.summary.orderErrors),
      review: sum((r) => r.summary.review),
      ungraded: sum((r) => r.summary.ungraded),
      notApplicable: sum((r) => r.summary.notApplicable),
      accuracy: evaluated === 0 ? null : (correct + partial * 0.5) / evaluated,
      orderAccuracy,
      practiceScore: scored.length === 0 ? null : scored.reduce((a, r) => a + (r.summary.practiceScore ?? 0), 0),
      maxPracticeScore: scored.length === 0 ? null : scored.reduce((a, r) => a + (r.summary.maxPracticeScore ?? 0), 0),
    });
  }
  const scoredParts = parts.filter((p) => p.practiceScore !== null);
  const applicable = parts.reduce((a, p) => a + p.totalRows - p.notApplicable, 0);
  const evaluated = parts.reduce((a, p) => a + p.evaluated, 0);
  return {
    parts,
    practiceScore: scoredParts.length === 0 ? null : scoredParts.reduce((a, p) => a + (p.practiceScore ?? 0), 0),
    maxPracticeScore: scoredParts.length === 0 ? null : scoredParts.reduce((a, p) => a + (p.maxPracticeScore ?? 0), 0),
    evaluableRatio: applicable === 0 ? null : evaluated / applicable,
    reviewCount: parts.reduce((a, p) => a + p.review, 0),
    ungradedCount: parts.reduce((a, p) => a + p.ungraded, 0),
  };
}

/**
 * 사용자가 고른 학습용 가중치로 영역 정확도를 합친다. 정확도가 없는(평가 행 없는) 영역은 빼고 남은 가중치로 나눈다.
 * 학교 공식 배점이 아니다.
 */
export function weightedAccuracy(report: ExamReport, weights: Partial<Record<ExamPartKind, number>>): number | null {
  let w = 0;
  let acc = 0;
  for (const p of report.parts) {
    const wk = weights[p.kind] ?? 0;
    if (wk <= 0 || p.accuracy === null) continue;
    w += wk;
    acc += wk * p.accuracy;
  }
  return w === 0 ? null : acc / w;
}
