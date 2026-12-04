import { canonicalEndings, compactText } from './normalization';
import type { VerbatimDiffPart } from './types';

/**
 * 원문 암기 모드용 유사도와 차이 표시.
 * 띄어쓰기·문장부호·문장 어미 차이는 무시하고, 그 밖의 표현 차이는 그대로 드러낸다.
 * 정답 판정 자체는 개념·수치 검사가 하고, 유사도는 "원문에 얼마나 가까운가"만 더한다.
 */

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** 글자 2-gram Dice 계수 */
export function similarity(a: string, b: string): number {
  const ca = compactText(canonicalEndings(a));
  const cb = compactText(canonicalEndings(b));
  if (ca === cb) return 1;
  if (ca.length < 2 || cb.length < 2) return 0;
  const ga = bigrams(ca);
  const gb = bigrams(cb);
  let overlap = 0;
  for (const [g, n] of ga) overlap += Math.min(n, gb.get(g) ?? 0);
  return (2 * overlap) / (ca.length - 1 + (cb.length - 1));
}

function tokens(s: string): string[] {
  return canonicalEndings(s)
    .split(' ')
    .map((t) => t.replace(/[.,·;:()"'“”‘’]/g, ''))
    .filter(Boolean);
}

/** 단어 단위 LCS 차이. missing은 원문에만, extra는 답안에만 있는 단어 */
export function verbatimDiff(reference: string, answer: string): VerbatimDiffPart[] {
  const a = tokens(reference);
  const b = tokens(answer);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const out: VerbatimDiffPart[] = [];
  const push = (type: VerbatimDiffPart['type'], text: string) => {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += ` ${text}`;
    else out.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push('same', a[i]!);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) push('missing', a[i++]!);
    else push('extra', b[j++]!);
  }
  while (i < a.length) push('missing', a[i++]!);
  while (j < b.length) push('extra', b[j++]!);
  return out;
}
