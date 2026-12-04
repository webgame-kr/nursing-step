import type { AliasGroup } from '../../schemas/grading-rule.schema';
import { compactText } from './normalization';

/**
 * 규칙 표현을 정규식으로 바꾼다.
 * - `*`: 사이에 최대 12글자
 * - `{별칭ID}`: 그 별칭 묶음의 표현 중 하나(그 자리에서만 적용, 전역 치환 아님)
 */

export type AliasRegistry = ReadonlyMap<string, AliasGroup>;

export class UnknownAliasError extends Error {
  constructor(public readonly aliasId: string, public readonly expression: string) {
    super(`알 수 없는 별칭 {${aliasId}} — 표현 "${expression}"`);
  }
}

// 사이 글자는 최대 12자. 부정 표현을 건너뛰어 붙지 않게 한다("손을 씻지 않고 손소독제" ≠ "손*소독제" 한 덩어리).
const GAP = String.raw`(?:(?!지않|않|(?<![편불])안하|(?<![편불])안함|말고|말아|못하|못함|금지|생략)[\s\S]){0,12}?`;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/** `*` 없는 글자 조각을 compact 정규식 조각으로 */
function literal(fragment: string): string {
  return escapeRe(compactText(fragment));
}

function plainExpressionSource(expr: string): string {
  return expr.split('*').map(literal).join(GAP);
}

export function expressionSource(expression: string, aliases: AliasRegistry): string {
  let out = '';
  let rest = expression;
  while (rest.length > 0) {
    const open = rest.indexOf('{');
    if (open === -1) {
      out += plainExpressionSource(rest);
      break;
    }
    out += plainExpressionSource(rest.slice(0, open));
    const close = rest.indexOf('}', open);
    if (close === -1) throw new UnknownAliasError(rest.slice(open + 1), expression);
    const id = rest.slice(open + 1, close);
    const group = aliases.get(id);
    if (!group) throw new UnknownAliasError(id, expression);
    // 긴 표현을 먼저 시도해야 "손소독제"가 "손소독"보다 먼저 잡힌다
    const terms = [...group.terms].sort((a, b) => compactText(b).length - compactText(a).length);
    out += `(?:${terms.map(plainExpressionSource).join('|')})`;
    rest = rest.slice(close + 1);
  }
  return out;
}

const cache = new WeakMap<AliasRegistry, Map<string, RegExp>>();

/** 전역(g) 정규식. 사용할 때마다 lastIndex를 초기화한다. */
export function compileExpression(expression: string, aliases: AliasRegistry): RegExp {
  let byExpr = cache.get(aliases);
  if (!byExpr) {
    byExpr = new Map();
    cache.set(aliases, byExpr);
  }
  let re = byExpr.get(expression);
  if (!re) {
    re = new RegExp(expressionSource(expression, aliases), 'g');
    byExpr.set(expression, re);
  }
  re.lastIndex = 0;
  return re;
}

export interface ExpressionHit {
  expression: string;
  start: number;
  end: number;
  text: string;
}

/** compact 답안에서 표현이 나오는 모든 위치 */
export function findAll(compact: string, expression: string, aliases: AliasRegistry): ExpressionHit[] {
  const re = compileExpression(expression, aliases);
  const hits: ExpressionHit[] = [];
  for (const m of compact.matchAll(re)) {
    if (m[0].length === 0) continue;
    hits.push({ expression, start: m.index!, end: m.index! + m[0].length, text: m[0] });
  }
  return hits;
}

export function findAny(compact: string, expressions: readonly string[], aliases: AliasRegistry): ExpressionHit[] {
  return expressions.flatMap((e) => findAll(compact, e, aliases));
}

/** 표현 안의 별칭 ID 목록(검증용) */
export function aliasRefs(expression: string): string[] {
  return [...expression.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);
}
