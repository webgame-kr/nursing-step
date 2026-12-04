import * as grading from '../../src/engine/grading';

// 규칙 조회만 바꿔 끼울 수 있게 한다(기본은 실제 규칙). 규칙 없음·임상 보류 처리를 실제 생성기로 확인하기 위함
const ruleOverride = new Map<string, 'none' | 'clinical_hold'>();
vi.mock('../../src/engine/grading', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../src/engine/grading')>();
  return {
    ...orig,
    getChecklistRule: (id: string) => {
      const o = ruleOverride.get(id);
      const rule = orig.getChecklistRule(id);
      if (o === 'none') return undefined;
      if (o === 'clinical_hold' && rule) return { ...rule, status: 'clinical_hold' as const };
      return rule;
    },
  };
});
import { blankCandidates, createSession, fillBlanks, generateBlankQuestions, recordAttempt } from '../../src/engine/learning';
import { blankKey, finalizeBlank, initBlank, type BlankState } from '../../src/features/modes/blank/logic';
import { getAllSkills, getChecklist, getChecklistItem } from '../../src/repositories/database-repository';
import type { ChecklistItem } from '../../src/types';

/** 세부사항 빈칸(E): 빈칸은 원문에 한 번만 나오는 규칙 표현에서만, 채점은 STEP 2 엔진 */

const ALL: ChecklistItem[] = getAllSkills().flatMap((s) => getChecklist(s.id));

function sessionFor(skillId: string, items: ChecklistItem[], difficulty: 'basic' | 'advanced' | 'expert' = 'basic') {
  const state = initBlank({ skillId, items, seed: 7, difficulty, conditions: {}, options: {} });
  return createSession<BlankState>({ skillId, mode: 'blank', range: { kind: 'all' }, selectedItemIds: items.map((i) => i.id), difficulty, modeState: state, seed: 7 });
}

describe('빈칸 위치', () => {
  it('모든 실습·난이도에서 빈칸 표현은 원문에 정확히 한 번 나오고 위치가 원문과 일치한다', () => {
    for (const s of getAllSkills()) {
      for (const d of ['basic', 'advanced', 'expert'] as const) {
        const { questions } = generateBlankQuestions(getChecklist(s.id), d, 11);
        for (const q of questions) {
          const text = getChecklistItem(q.itemId)!.originalText;
          for (const sp of q.spans) {
            expect(text.slice(sp.start, sp.end)).toBe(sp.answer);
            const first = text.indexOf(sp.answer);
            expect(text.indexOf(sp.answer, first + 1)).toBe(-1);
          }
          // 겹치지 않고 위치 순
          for (let k = 1; k < q.spans.length; k++) expect(q.spans[k]!.start).toBeGreaterThanOrEqual(q.spans[k - 1]!.end);
          if (d === 'basic') expect(q.spans.length).toBe(1);
        }
      }
    }
  });

  it('원문 표현으로 채우면 원문과 같은 문장이 된다(원문 변경 없음)', () => {
    const { questions } = generateBlankQuestions(getChecklist('iv'), 'expert', 3);
    for (const q of questions) {
      const text = getChecklistItem(q.itemId)!.originalText;
      expect(fillBlanks(text, q.spans, q.spans.map((s) => s.answer))).toBe(text);
    }
  });
});

describe('빈칸 채점(STEP 2 엔진)', () => {
  it('원문 표현으로 채우면 정답', () => {
    const items = getChecklist('id');
    const { questions } = generateBlankQuestions(items, 'advanced', 5);
    expect(questions.length).toBeGreaterThan(0);
    for (const q of questions.slice(0, 10)) {
      const text = getChecklistItem(q.itemId)!.originalText;
      const g = grading.gradeChecklistAnswer(q.itemId, fillBlanks(text, q.spans, q.spans.map((s) => s.answer)));
      expect(g.status).toBe('correct');
    }
  });

  it('수치 빈칸에 틀린 숫자를 쓰면 정답이 아니다', () => {
    let tested = 0;
    for (const item of ALL) {
      const num = blankCandidates(item).spans.find((s) => s.kind === 'numeric' && /\d/.test(s.answer));
      if (!num) continue;
      const wrong = num.answer.replace(/\d+/, (d) => String(Number(d) + 7));
      const g = grading.gradeChecklistAnswer(item.id, fillBlanks(item.originalText, [num], [wrong]));
      expect(g.status, `${item.id}: ${num.answer} → ${wrong}`).not.toBe('correct');
      tested++;
    }
    expect(tested).toBeGreaterThan(5);
  });
});

describe('규칙 없음·임상 보류 항목', () => {
  it('규칙이 없거나 clinical_hold인 행은 문제를 만들지 않고 제외 사유를 남긴다', () => {
    const [a, b, c] = getChecklist('transfusion');
    ruleOverride.set(a!.id, 'none');
    ruleOverride.set(b!.id, 'clinical_hold');
    try {
      expect(blankCandidates(a!)).toEqual({ spans: [], reason: '채점 규칙 없음' });
      expect(blankCandidates(b!)).toEqual({ spans: [], reason: '임상 검토 보류' });
      const { questions, skipped } = generateBlankQuestions([a!, b!, c!], 'basic', 1);
      expect(questions.map((q) => q.itemId)).toEqual([c!.id]);
      expect(skipped.map((x) => x.itemId)).toEqual([a!.id, b!.id]);
    } finally {
      ruleOverride.clear();
    }
  });

  it('실제 데이터: 제외된 행은 문제 목록에 없고, 문제 행은 모두 채점 규칙이 있으며 보류 상태가 아니다', () => {
    for (const s of getAllSkills()) {
      const { questions, skipped } = generateBlankQuestions(getChecklist(s.id), 'basic', 1);
      const qIds = new Set(questions.map((q) => q.itemId));
      for (const sk of skipped) expect(qIds.has(sk.itemId)).toBe(false);
      for (const q of questions) {
        const rule = grading.getChecklistRule(q.itemId);
        expect(rule).toBeDefined();
        expect(rule!.status).not.toBe('clinical_hold');
      }
    }
  });

  it('제외 항목을 자동 정답으로 결과에 넣지 않는다', () => {
    const items = getChecklist('transfusion');
    const ses = sessionFor('transfusion', items);
    const out = finalizeBlank(ses);
    expect(out.rows).toHaveLength(ses.modeState.questions.length);
    expect(out.rows.every((r) => r.status === 'unanswered')).toBe(true);
    const skippedIds = new Set(ses.modeState.skipped.map((s) => s.itemId));
    expect(out.rows.some((r) => skippedIds.has(r.itemId))).toBe(false);
  });
});

describe('첫 시도 기준 결과', () => {
  it('틀린 뒤 고쳐 맞혀도 결과는 첫 시도(정답 아님)이고 기록은 둘 다 남는다', () => {
    const items = getChecklist('iv');
    let ses = sessionFor('iv', items);
    const q = ses.modeState.questions[0]!;
    const text = getChecklistItem(q.itemId)!.originalText;
    const key = blankKey(q);
    ses = recordAttempt(ses, key, q.itemId, fillBlanks(text, q.spans, q.spans.map(() => '')), false);
    ses = recordAttempt(ses, key, q.itemId, fillBlanks(text, q.spans, q.spans.map((s) => s.answer)), true);
    const row = finalizeBlank(ses).rows.find((r) => r.key === key)!;
    expect(row.status).not.toBe('correct');
    expect(row.firstAttemptCorrect).toBe(false);
    expect(ses.attemptHistory.filter((a) => a.questionKey === key)).toHaveLength(2);
  });

  it('첫 시도에 원문으로 채우면 정답, 일부만 풀면 partial 제출', () => {
    const items = getChecklist('id');
    let ses = sessionFor('id', items);
    const q = ses.modeState.questions[0]!;
    const text = getChecklistItem(q.itemId)!.originalText;
    ses = recordAttempt(ses, blankKey(q), q.itemId, fillBlanks(text, q.spans, q.spans.map((s) => s.answer)), true);
    const out = finalizeBlank(ses);
    expect(out.rows[0]!.status).toBe('correct');
    expect(out.rows[0]!.firstAttemptCorrect).toBe(true);
    expect(out.partial).toBe(true);
    expect(out.gradingModeUsed).toBe(true);
    expect(out.orderMatters).toBe(false);
  });
});
