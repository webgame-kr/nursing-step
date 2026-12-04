import { clauseCompactRange, clauseIndexAt, type PreparedAnswer } from './normalization';

/**
 * 부정 표현 검출.
 *
 * 문장에 부정 표현이 있다고 문장 전체를 오답 처리하지 않는다.
 * 매칭된 행동 표현 "바로 뒤(같은 절 안)"에 부정 표현이 붙었는지, 또는 바로 앞에 "안/못"이 있는지만 본다.
 * 같은 절이지만 거리가 멀어 어떤 행동을 부정하는지 확실하지 않으면 uncertain으로 돌려준다.
 */

export type Polarity = 'affirmative' | 'negated' | 'uncertain';

/** compact 형태(띄어쓰기 없음) 기준 부정 표지 */
export const NEGATION_MARKERS =
  /(지않|는않|않다|(?<![편불])안하|(?<![편불])안함|(?<![편불])안한|(?<![편불])안해|안돼|않는|않음|않아|않고|않도록|말아|말고|말것|말아야|금지|금한|금함|생략|필요없|하지마|피한다|피해야|피하고|피하며|피하도록|피할것|피함|못하|못함|불필요|삼가)/;
// '안하/안한/안해'는 편안하게·불안한과 구분한다.
// '피하'는 단독으로 쓰지 않는다: 피하주사·피하조직·피하지방(subcutaneous)과 구분하기 위해 동사 활용형만 표지로 본다.
const NEGATION_MARKERS_G = new RegExp(NEGATION_MARKERS.source, 'g');

/** 이 거리(compact 글자)보다 멀리 떨어진 부정 표지는 범위가 불확실하다 */
export const NEGATION_SCOPE_LIMIT = 10;

export interface NegationResult {
  polarity: Polarity;
  marker?: string;
  /** 판단 이유(uncertain일 때 피드백에 쓴다) */
  reason?: string;
}

/** 표현 자체에 부정이 들어 있는지(예: "문지르지 않") */
export function isInherentlyNegative(matchedCompact: string): boolean {
  return NEGATION_MARKERS.test(matchedCompact);
}

/** 일치한 낱말이 이 어미로 끝나면 그 낱말은 따로 끝난 서술이다(예: "조여서", "녹을 때까지", "흡수되도록", "들어가는지"). */
const CONNECTIVE_END = /(?:(?<!에)서|도록|까지|는지|은지|면|려고|하여|해서)$/;
/** 일치한 낱말이 이 조사로 끝나면 명사구다(예: "주사부위는"). */
const PARTICLE_END = /[은는이가을를에의도]$/;
/** 명사구와 함께 한 행동을 이루는 일반 동사("피부상태는 확인하지 않는다", "장갑을 착용하지 않으면") */
const GENERIC_VERBS = /^(?:확인|사정|관찰|실시|시행|측정|기록|준비|설명|교육|소개|점검|체크|수행|착용|사용|적용|작성|보고|대조|제공|유지)$/;

/**
 * 부정 표지가 일치한 표현이 아니라 뒤에 오는 다른 서술어에 붙었는지.
 * - 일치한 표현이 끝나는 낱말이 연결 어미로 끝나면 그 서술은 거기서 끝났다.
 * - 일치한 낱말이 조사로 끝나는 명사구이고, 그 뒤에 다른 내용어나 다른 동사("마사지하지")가 있으면 부정은 그 뒤 서술어 것이다.
 * 부사("꼭", "절대")만 끼어 있으면 그대로 부정으로 본다.
 */
function belongsToLaterPredicate(p: PreparedAnswer, matchEnd: number, markerStart: number): boolean {
  const n = p.normalized;
  const lastNorm = p.compactToNorm[matchEnd - 1];
  const markerNorm = p.compactToNorm[markerStart];
  if (lastNorm === undefined || markerNorm === undefined) return false;
  const wordEnd = (() => {
    const i = n.slice(lastNorm + 1).search(/\s/);
    return i === -1 ? n.length : lastNorm + 1 + i;
  })();
  // 부정 표지가 같은 낱말 안에서 시작하면(예: "씻지않는다") 그 낱말의 부정이다
  if (markerNorm < wordEnd) return false;
  const matchWord = n.slice(n.lastIndexOf(' ', lastNorm) + 1, wordEnd).replace(/[.,;:()]/g, '');
  if (CONNECTIVE_END.test(matchWord)) return true;
  // 일치한 낱말과 부정 표지 낱말 사이에 연결 어미로 끝난 서술이 끼어 있으면(예: "꽉 [조여서] 떨어지지 않도록") 부정은 그 뒤 서술어 것이다
  {
    const mws = n.lastIndexOf(' ', markerNorm) + 1;
    const mid = n.slice(wordEnd, mws).trim();
    if (mid && mid.split(/\s+/).some((w) => CONNECTIVE_END.test(w.replace(/[.,;:()]/g, '')))) return true;
  }
  // 일치한 낱말이 조사로 끝나는 명사구이고 부정 표지가 다른 낱말에 있으면 부정은 뒤 서술어 것이다
  // (예: "주사부위는 마사지하지 않는다"에서 "주사부위"는 부정되지 않는다)
  // 단, "손위생을 하지 않는다"·"자기소개를 하지 않음"처럼 바로 뒤가 '하다'면 그 명사구의 부정이다.
  if (PARTICLE_END.test(matchWord)) {
    const markerWordStart0 = n.lastIndexOf(' ', markerNorm) + 1;
    const betweenWords = n.slice(wordEnd, markerWordStart0).trim();
    const prefix = n.slice(markerWordStart0, markerNorm).replace(/(?:하|되|시행하|실시하)$/, '');
    if (betweenWords.length > 0 && !/^(?:꼭|절대|절대로|전혀|잘|아직|다시|반드시)$/.test(betweenWords)) return true;
    // 다른 내용 동사("마사지하지")만 해당. 확인·착용·실시처럼 명사구와 한 행동을 이루는 일반 동사는 그 명사구의 부정이다.
    if (prefix.length >= 2 && !GENERIC_VERBS.test(prefix)) return true;
  }
  return false;
}

export function detectNegation(p: PreparedAnswer, start: number, end: number): NegationResult {
  const clause = clauseIndexAt(p, Math.max(start, end - 1));
  const [, clauseEnd] = clauseCompactRange(p, clause);

  // 앞쪽: 바로 앞 단어가 "안" / "못" (예: "안 씻는다")
  const normStart = p.compactToNorm[start] ?? 0;
  const before = p.normalized.slice(Math.max(0, normStart - 4), normStart);
  if (/(?:^|\s)(?:안|못)\s+$/.test(before)) return { polarity: 'negated', marker: before.trim() };

  // 뒤쪽: 같은 절 안의 부정 표지
  const after = p.compact.slice(end, clauseEnd);
  NEGATION_MARKERS_G.lastIndex = 0;
  const m = NEGATION_MARKERS_G.exec(after);
  if (!m) return { polarity: 'affirmative' };
  if (belongsToLaterPredicate(p, end, end + m.index)) return { polarity: 'affirmative' };
  if (m.index <= NEGATION_SCOPE_LIMIT) return { polarity: 'negated', marker: m[0] };
  return {
    polarity: 'uncertain',
    marker: m[0],
    reason: `"${m[0]}"이(가) 어떤 행동을 부정하는지 확실하지 않음`,
  };
}
