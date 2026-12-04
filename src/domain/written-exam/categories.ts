import type { WrittenCategory, WrittenQuestionType } from '../../types';

/** 수기 학습 카테고리. 국소투약은 연결된 실습 체크리스트가 없지만 독립 카테고리로 유지한다. */
export const WRITTEN_CATEGORY_ORDER: WrittenCategory[] = [
  'medication-common',
  'oral',
  'im',
  'sc',
  'id',
  'topical',
  'iv',
  'transfusion',
];

export const WRITTEN_CATEGORY_LABELS: Record<WrittenCategory, string> = {
  'medication-common': '투약 공통',
  oral: '경구투약',
  im: '근육주사',
  sc: '피하주사',
  id: '피내주사',
  topical: '국소투약',
  iv: '정맥주사',
  transfusion: '수혈',
};

export const QUESTION_TYPE_LABELS: Record<WrittenQuestionType, string> = {
  enumeration: '나열형',
  short_answer: '단답형',
  descriptive: '서술형',
  comparison: '비교형',
  calculation: '계산형',
  case_based: '사례형',
};
