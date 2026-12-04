import type { GradingRule, RuleStatus } from '../../types';

/**
 * 채점 준비 상태. 원본 status를 화면·보고용 5단계로 옮긴다.
 * - not_authored: 규칙 미작성 (requires_concept_rule_authoring)
 * - draft: 규칙 초안, 검토 전 (draft_rule)
 * - review_required: 검토 필요 (EMR 별칭 초안 등)
 * - clinical_hold: 임상 안전 검토 보류
 * - validated: 테스트 완료 및 검증
 */
export type GradingReadiness = 'not_authored' | 'draft' | 'review_required' | 'clinical_hold' | 'validated';

export const READINESS_LABELS: Record<GradingReadiness, string> = {
  not_authored: '규칙 미작성',
  draft: '규칙 초안',
  review_required: '검토 필요',
  clinical_hold: '임상 안전 검토 보류',
  validated: '테스트 완료 및 검증',
};

export function readinessOf(status: RuleStatus): GradingReadiness {
  switch (status) {
    case 'requires_concept_rule_authoring':
      return 'not_authored';
    case 'draft_rule':
      return 'draft';
    case 'hold_for_clinical_review':
      return 'clinical_hold';
    case 'validated':
      return 'validated';
  }
}

/**
 * (STEP 1) 원본 DB grading 필드 기준. STEP 2부터 실제 채점은 src/data/grading-rules/ 규칙 파일만 쓰고
 * 원본 grading 필드는 보존용이다(src/engine/grading/checklist-grader.ts 참고).
 * 자동 채점을 켜도 되는지. 검증 완료(validated)이고 규칙 내용이 있을 때만 true.
 * 초안·미작성·보류·빈 규칙은 모두 false다. 기본값은 "자동 정답 처리하지 않음"이다.
 */
export function isAutoGradingEnabled(rule: GradingRule): boolean {
  return rule.status === 'validated' && rule.requiredConcepts.length + rule.numericConstraints.length > 0;
}
