/**
 * 자유서술 답안 정규화.
 * 채점 비교용으로만 쓰며, 화면에 보이는 원문(originalText)은 절대 이 함수로 바꾸지 않는다.
 */

/** 채점 규칙에서 쓰는 표준 단위. 규칙 작성 시 이 목록의 철자만 쓴다. */
export const CANONICAL_UNITS = [
  'mg/dl',
  'gtt/min',
  'gtt/ml',
  'ml/hr',
  'gtt',
  'ml',
  'mg',
  'cm',
  'mm',
  'g',
  '인치',
  '도',
  '분',
  '시간',
  '초',
  '%',
] as const;
export type CanonicalUnit = (typeof CANONICAL_UNITS)[number];

/** 단위·기호 표기 차이를 표준형으로 바꾼다. 순서가 중요하다(긴 표현 먼저). */
const UNIT_REWRITES: Array<[RegExp, string]> = [
  [/방울\s*\/\s*분|방울\s*\/\s*min|gtts?\s*\/\s*min|gtts?\s*\/\s*분/g, 'gtt/min'],
  [/방울\s*\/\s*(?:cc|ml)|gtts?\s*\/\s*(?:cc|ml)/g, 'gtt/ml'],
  [/(?:cc|ml)\s*\/\s*(?:hr|h|시간)/g, 'ml/hr'],
  [/gtts\b/g, 'gtt'],
  [/(\d)\s*방울(?![가-힣])/g, '$1gtt'],
  [/밀리리터|씨씨|cc/g, 'ml'],
  [/센티미터|센치|센티/g, 'cm'],
  [/밀리미터/g, 'mm'],
  [/게이지|gauge/g, 'g'],
  [/inch(?:es)?|인치/g, '인치'],
  [/°|º|˚/g, '도'],
  [/mg\s*\/\s*dl/g, 'mg/dl'],
  [/[〜∼～–—]/g, '~'],
];

/** 유니코드·대소문자·단위 표기를 맞춘다. 공백은 하나로 줄인다. */
export function normalizeText(input: string): string {
  let s = input.normalize('NFKC').toLowerCase();
  for (const [pattern, replacement] of UNIT_REWRITES) s = s.replace(pattern, replacement);
  return s.replace(/\s+/g, ' ').trim();
}

/** 한국어 띄어쓰기 차이를 무시하기 위해 공백과 문장부호를 지운 형태. 개념 매칭에 쓴다. */
export function compactText(input: string): string {
  return normalizeText(input).replace(/[\s.,·・;:'"“”‘’()[\]{}<>!?※□■\-]/g, '');
}

/**
 * 규칙의 표현 하나를 정규식으로 만든다.
 * `*` 는 "사이에 최대 12글자가 끼어도 된다"는 뜻이다. 예: "손*씻" → "손을 깨끗이 씻"
 */
export function expressionToRegExp(expression: string): RegExp {
  const parts = expression.split('*').map((p) => compactText(p).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  return new RegExp(parts.join('.{0,12}'));
}
