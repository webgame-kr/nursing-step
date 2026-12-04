/**
 * 자유서술 답안 정규화.
 *
 * 원칙
 * - 숫자·부정 표현·방향·조건은 지우지 않는다.
 * - 동의어를 전역 치환하지 않는다. 동의어는 규칙의 {별칭} 자리에서만 쓴다(alias-matcher).
 * - 단위는 같은 뜻의 표기만 하나로 맞춘다(cc→ml 등). U(인슐린 단위)를 mL로 바꾸는 일은 절대 없다.
 * - 원래 답안과 정규화한 답안을 모두 남긴다.
 * - 화면에 보이는 원문(originalText)에는 이 함수를 쓰지 않는다.
 */

export interface Clause {
  /** normalized 기준 시작·끝 위치 */
  start: number;
  end: number;
}

export interface PreparedAnswer {
  original: string;
  /** 유니코드·대소문자·단위 표기를 맞추고 공백을 하나로 줄인 형태 */
  normalized: string;
  /** normalized에서 공백과 문장부호를 지운 형태. 개념 매칭에 쓴다. */
  compact: string;
  /** compact[i]가 normalized의 몇 번째 글자인지 */
  compactToNorm: number[];
  /** normalized[i]가 compact의 몇 번째 글자인지(지워진 글자는 바로 다음 글자 위치) */
  normToCompact: number[];
  /** 절(clause) 경계. 부정 표현의 범위와 수치·대상 연결 판단에 쓴다. */
  clauses: Clause[];
}

/** 대소문자를 바꾸기 전에 처리해야 하는 표기(G 게이지와 g 그램 구분, 인슐린 단위) */
const BEFORE_LOWER: Array<[RegExp, string]> = [
  [/(\d)\s*G(?![a-zA-Z])/g, '$1gauge'],
  [/(\d)\s*(?:게이지|gauge)/gi, '$1gauge'],
  [/(\d)\s*(?:IU|U|units?|단위)(?![a-zA-Z])/g, '$1u'],
];

/** 순서가 중요하다(긴 표현 먼저). */
const AFTER_LOWER: Array<[RegExp, string]> = [
  [/[〜∼～–—]/g, '~'],
  [/(\d+)\s*분의\s*(\d+)/g, '$2/$1'],
  [/°|º|˚/g, '도'],
  [/직각/g, '90도'],
  [/mg\s*\/\s*dl/g, 'mg/dl'],
  [/(?:mg|밀리그램)\s*\/\s*(?:ml|cc|밀리리터)/g, 'mg/ml'],
  [/분당\s*(\d+(?:\.\d+)?(?:\s*[~-]\s*\d+(?:\.\d+)?)?)\s*(?:gtts?|방울|drops?)/g, '$1gtt/min'],
  [/(?:gtts?|방울|drops?)\s*\/\s*(?:min|분)/g, 'gtt/min'],
  [/(?:gtts?|방울|drops?)\s*\/\s*(?:ml|cc)/g, 'gtt/ml'],
  [/시간당\s*(\d+(?:\.\d+)?(?:\s*[~-]\s*\d+(?:\.\d+)?)?)\s*(?:ml|cc|밀리리터)/g, '$1ml/hr'],
  [/(?:ml|cc)\s*\/\s*(?:hr|h|hour|시간)/g, 'ml/hr'],
  [/gtts/g, 'gtt'],
  [/(\d)\s*(?:방울|drops?)(?![가-힣])/g, '$1gtt'],
  [/밀리리터|씨씨|cc/g, 'ml'],
  [/(\d)\s*리터/g, '$1l'],
  [/센티미터|센치|센티/g, 'cm'],
  [/밀리미터/g, 'mm'],
  [/밀리그램/g, 'mg'],
  [/inch(?:es)?/g, '인치'],
  [/(\d)\s*(?:minutes?|mins?)(?![a-z])/g, '$1분'],
  [/(\d)\s*(?:seconds?|secs?)(?![a-z])/g, '$1초'],
  [/(\d)\s*(?:hours?|hrs?)(?![a-z])/g, '$1시간'],
];

/** compact에서 지우는 글자. 숫자 사이 소수점은 지우지 않는다. */
const COMPACT_DROP = /[\s,·・;:'"“”‘’()[\]{}<>!?※□■\-~…]/;

export function normalizeText(input: string): string {
  let s = input.normalize('NFKC');
  for (const [p, r] of BEFORE_LOWER) s = s.replace(p, r);
  s = s.toLowerCase();
  for (const [p, r] of AFTER_LOWER) s = s.replace(p, r);
  // 줄바꿈은 절 경계로 쓰므로 남긴다(다른 공백만 하나로 줄인다)
  return s.replace(/[^\S\n]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
}

function isDropped(text: string, i: number): boolean {
  const ch = text[i]!;
  if (ch === '.') {
    const prev = text[i - 1] ?? '';
    const next = text[i + 1] ?? '';
    return !(/\d/.test(prev) && /\d/.test(next));
  }
  return COMPACT_DROP.test(ch);
}

/** 절 경계: 문장부호, 줄바꿈, 띄어 쓴 " / ", 그리고 "~고 / ~며 / ~후 / ~뒤 / ~면서 / ~다음 / ~되(누르되)" 뒤의 띄어쓰기 */
const CLAUSE_BREAK = /[.;!?\n,]|(?<= )\/(?= )|(?<=(?:고|며|후|뒤|면서|다음|[르주하되]되))\s/g;

function splitClauses(normalized: string): Clause[] {
  const clauses: Clause[] = [];
  let start = 0;
  for (const m of normalized.matchAll(CLAUSE_BREAK)) {
    const i = m.index!;
    // 소수점은 경계가 아니다
    if (m[0] === '.' && /\d/.test(normalized[i - 1] ?? '') && /\d/.test(normalized[i + 1] ?? '')) continue;
    if (i > start) clauses.push({ start, end: i });
    start = i + m[0].length;
  }
  if (start < normalized.length) clauses.push({ start, end: normalized.length });
  return clauses;
}

export function prepareAnswer(answer: string): PreparedAnswer {
  const normalized = normalizeText(answer);
  let compact = '';
  const compactToNorm: number[] = [];
  const normToCompact: number[] = [];
  for (let i = 0; i < normalized.length; i++) {
    normToCompact.push(compact.length);
    if (isDropped(normalized, i)) continue;
    compactToNorm.push(i);
    compact += normalized[i];
  }
  normToCompact.push(compact.length);
  return { original: answer, normalized, compact, compactToNorm, normToCompact, clauses: splitClauses(normalized) };
}

/** 문자열 하나를 compact 형태로(규칙 표현·원문 비교용) */
export function compactText(input: string): string {
  return prepareAnswer(input).compact;
}

/** compact 위치가 속한 절 번호 */
export function clauseIndexAt(p: PreparedAnswer, compactIndex: number): number {
  const normIndex = p.compactToNorm[Math.min(compactIndex, p.compactToNorm.length - 1)] ?? 0;
  const idx = p.clauses.findIndex((c) => normIndex >= c.start && normIndex < c.end);
  return idx === -1 ? p.clauses.length - 1 : idx;
}

/** 절의 compact 범위 [start, end) */
export function clauseCompactRange(p: PreparedAnswer, clauseIndex: number): [number, number] {
  const c = p.clauses[clauseIndex];
  if (!c) return [0, p.compact.length];
  return [p.normToCompact[c.start] ?? 0, p.normToCompact[c.end] ?? p.compact.length];
}

/**
 * 문장 어미를 하나로 맞춘 형태. 원문 암기 모드의 유사도·차이 표시에만 쓴다.
 * (개념 매칭은 어간 표현으로 하므로 여기 의존하지 않는다.)
 */
export function canonicalEndings(input: string): string {
  return normalizeText(input)
    .replace(/(?:합니다|하였다|했다|한다|하기|함|하다)(?=[\s.,]|$)/g, '하')
    .replace(/(?:입니다|이다|임)(?=[\s.,]|$)/g, '')
    .replace(/(?:ㄴ다|는다|ㄹ것|을것|음)(?=[\s.,]|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
