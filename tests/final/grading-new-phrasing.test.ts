import { describe, expect, it, vi } from 'vitest';
import { gradeChecklistAnswer, gradeWrittenAnswer, PRACTICE_SCORE, type GradingStatus } from '../../src/engine/grading';
import { ruleHasContent } from '../../src/engine/grading/checklist-grader';
import { getAllSkills, getChecklist } from '../../src/repositories/database-repository';

/**
 * STEP 9 §28 자유서술 채점 최종 검사 — 규칙을 만들 때 쓰지 않은 새 표현의 답안.
 * 기대값은 원문을 보고 정했다(엔진 출력을 복사하지 않음). 엔진이 기대대로 못 하면 기대값을 바꾸지 않고
 * it.fails로 남기고 docs/GRADING_VALIDATION_REPORT.md·docs/GRADING_LIMITATIONS.md에 적는다.
 * 기본 모드는 strict_semantic(실전 대비).
 */

// 규칙 미작성 경로를 확인하려고 한 항목만 규칙을 지운다(나머지는 원래 규칙)
vi.mock('../../src/engine/grading/rule-store', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../src/engine/grading/rule-store')>();
  return { ...mod, getChecklistRule: (id: string) => (id === 'oral:2' && (globalThis as { __dropRule?: boolean }).__dropRule ? undefined : mod.getChecklistRule(id)) };
});

const g = (id: string, a: string, ctx = {}) => gradeChecklistAnswer(id, a, 'strict_semantic', ctx);
const NOT_CORRECT: GradingStatus[] = ['partial', 'incorrect', 'uncertain'];

describe('같은 뜻은 인정', () => {
  it('원문 그대로 → 정답 (근육주사 14)', () => {
    expect(g('im:14', '주사바늘(주로 23G)을 90°각도로 빠른 동작으로 피부 속으로 삽입한다.').status).toBe('correct');
  });
  it('자연스러운 다른 표현 → 정답 ("23G 바늘을 90도 각도로 재빨리 피부에 찔러 넣는다")', () => {
    expect(g('im:14', '23G 바늘을 90도 각도로 재빨리 피부에 찔러 넣는다').status).toBe('correct');
  });
  it('조사·어미 차이 → 정답 ("물이랑 비누로 손 씻기")', () => {
    expect(g('oral:1', '물이랑 비누로 손 씻기').status).toBe('correct');
  });
  it('띄어쓰기 없음 → 정답 ("물과비누로손을씻는다", "주사부위를마사지하지않는다")', () => {
    expect(g('oral:1', '물과비누로손을씻는다').status).toBe('correct');
    expect(g('id:23', '주사부위를마사지하지않는다').status).toBe('correct');
  });
  it('약어(N/S = 생리식염수): 증류수 대신 N/S로 써도 같은 판정', () => {
    const full = g('id:5', '바이알에 증류수 5mL를 멸균적으로 주입한다');
    const abbr = g('id:5', '바이알에 N/S 5mL를 멸균적으로 주입한다');
    expect(abbr.status).toBe(full.status);
    expect(abbr.numericErrors.filter((n) => n.outcome === 'wrong_value')).toHaveLength(0);
  });
  it('세부(괄호 속 농도)만 뺀 핵심 행동은 오답이 아니다', () => {
    expect(['correct', 'partial']).toContain(g('id:5', '바이알에 증류수 5mL를 멸균적으로 주입한다').status);
  });
  it('불필요한 행동을 덧붙여도 그 행의 판정은 깎지 않는다(정보로만 남김)', () => {
    const r = g('oral:1', '물과 비누로 손을 씻고 노래를 부른다');
    expect(r.status).toBe('correct');
  });
  // 원문 기준: "직각" = 90°, "꽂는다" = 삽입. 뜻이 같으므로 정답이어야 하고, 적어도 오답이 아니라 검토 필요여야 한다.
  // 엔진은 "꽂는다"를 삽입으로 못 읽어 핵심 개념 누락 → 오답. 알려진 한계(표현 사전 부족).
  it('[수정됨] 사전에 없던 같은 뜻 표현("직각으로 꽂는다") → 23G까지 쓰면 정답', () => {
    expect(g('im:14', '23G 주삿바늘을 직각으로 빠르게 꽂는다').status).toBe('correct');
  });
  it('[수정됨] "직각으로 꽂는다"에서 23G만 빠지면 오답이 아니라 부분 정답(원문 "주로 23G" 세부 누락)', () => {
    const r = g('im:14', '주삿바늘을 직각으로 빠르게 꽂는다');
    expect(r.status).toBe('partial');
    expect(r.numericErrors.some((n) => n.ruleId === 'gauge-23' && n.outcome === 'missing')).toBe(true);
  });
});

describe('수치·단위', () => {
  it('5mL ≠ 15mL: 15mL로 쓰면 정답이 아니고 값 오류', () => {
    const r = g('id:5', '바이알에 증류수 15mL를 멸균적으로 주입한다');
    expect(NOT_CORRECT).toContain(r.status);
    expect(r.numericErrors.some((n) => n.outcome === 'wrong_value')).toBe(true);
  });
  it('90° ≠ 45°: 근육주사 각도를 45°로 쓰면 오답', () => {
    const r = g('im:14', '23G 주사바늘을 45° 각도로 빠르게 삽입한다');
    expect(r.status).toBe('incorrect');
    expect(r.numericErrors.some((n) => n.outcome === 'wrong_value')).toBe(true);
  });
  it('범위를 벗어난 값(15~20gtts/min → 20~25gtts/min)은 오답', () => {
    expect(g('transfusion:22', '첫 15분 동안 20~25gtts/min으로 맞춘다').status).toBe('incorrect');
  });
  it('다른 대상에 붙은 숫자(첫 15분 → 첫 20분, 속도 범위 일부만)는 정답이 아니다', () => {
    const r = g('transfusion:22', '첫 20분 동안 15gtts/min으로 주입속도를 맞춘다');
    expect(NOT_CORRECT).toContain(r.status);
    expect(r.numericErrors.length).toBeGreaterThan(0);
  });
  it('단위 오류(5mL → 5L)는 정답이 아니고 수치 오류로 기록된다', () => {
    const r = g('id:5', '바이알에 증류수 5L를 멸균적으로 주입한다');
    expect(NOT_CORRECT).toContain(r.status);
    expect(r.numericErrors.length).toBeGreaterThan(0);
  });
  // 원문 기준: 5L는 5mL의 1000배로 다른 값이다. 단위를 맞게 쓴 답(5mL)보다 낮게 평가돼야 한다.
  // 엔진은 이 수치 규칙이 핵심(critical)이 아니라서 둘 다 부분 정답(같은 연습 점수). 알려진 한계.
  it('[수정됨] 단위 오류 답(5L)이 단위를 맞게 쓴 답(5mL)보다 낮은 점수', () => {
    const ok = PRACTICE_SCORE[g('id:5', '바이알에 증류수 5mL를 멸균적으로 주입한다').status] ?? 0;
    const bad = PRACTICE_SCORE[g('id:5', '바이알에 증류수 5L를 멸균적으로 주입한다').status] ?? 0;
    expect(bad).toBeLessThan(ok);
  });
});

describe('부정·반대 행동·손위생', () => {
  it('"마사지하지 않는다" ≠ "마사지한다": 긍정으로 쓰면 오답', () => {
    expect(g('id:23', '주사부위는 마사지 하지 않는다.').status).toBe('correct');
    expect(g('id:23', '주사 부위를 마사지한다').status).toBe('incorrect');
  });
  it('반대 행동: 피하주사 후 주사부위를 마사지한다 → 오답', () => {
    expect(g('sc:15', '주사 부위에 알코올 솜을 대고 살짝 누르고 마사지한다').status).toBe('incorrect');
  });
  it('부정: "손을 씻지 않는다" → 오답', () => {
    expect(g('oral:1', '손을 씻지 않는다').status).toBe('incorrect');
  });
  it('손씻기 행(물·비누)에 손소독제를 쓰면 정답이 아니다', () => {
    expect(NOT_CORRECT).toContain(g('oral:1', '손소독제로 손을 소독한다').status);
  });
  it('손소독 행에 물·비누 손씻기를 쓰면 정답이 아니다(둘을 무조건 같은 행동으로 보지 않음)', () => {
    expect(g('oral:6', '손소독제로 손위생을 한다').status).toBe('correct');
    expect(NOT_CORRECT).toContain(g('oral:6', '물과 비누로 손을 씻는다').status);
  });
});

describe('누락·키워드만', () => {
  it('키워드만 나열("바늘 90")은 정답이 아니다', () => {
    expect(NOT_CORRECT).toContain(g('im:14', '바늘 90').status);
  });
  it('중요한 개념(각도·바늘 규격)을 빼면 정답이 아니다', () => {
    expect(NOT_CORRECT).toContain(g('im:14', '주사바늘을 빠르게 삽입한다').status);
  });
  it('세부사항(안에서 밖으로·원을 그리며)을 빼면 정답이 아니고 빠진 개념이 표시된다', () => {
    const r = g('im:12', '주사부위를 알코올솜으로 닦는다');
    expect(NOT_CORRECT).toContain(r.status);
    expect(r.missingConcepts.length).toBeGreaterThan(0);
    expect(g('im:12', '알코올솜으로 주사부위를 안에서 밖으로 직경 5-8cm 원을 그리며 닦는다').status).toBe('correct');
  });
});

describe('조건부·미작성·보류', () => {
  it('조건부: 물약 상황에서 알약 행은 해당 없음, 알약 상황에서는 채점', () => {
    expect(g('oral:3-1', '약통을 꺼내 투약카드와 대조한다', { scenario: { conditions: { oral_form_liquid: true } } }).status).toBe('not_applicable');
    expect(
      g('oral:3-1', '약통이나 약병을 약장에서 꺼낼 때 용기표지가 투약카드와 일치하는지 본다', { scenario: { conditions: { oral_form_tablet: true } } }).status,
    ).toBe('correct');
  });
  it('규칙이 없는 행 → 원문 그대로 써도 미채점(자동 정답 아님)', () => {
    const text = getChecklist('oral').find((x) => x.id === 'oral:2')!.originalText;
    (globalThis as { __dropRule?: boolean }).__dropRule = true;
    try {
      const r = g('oral:2', text);
      expect(r.status).toBe('ungraded');
      expect(r.practiceScore).toBeNull();
    } finally {
      (globalThis as { __dropRule?: boolean }).__dropRule = false;
    }
  });
  it('빈 규칙은 작성 완료가 아니다(ruleHasContent false)', () => {
    expect(ruleHasContent({ requiredConcepts: [], numericRules: [], alternativeGroups: [] })).toBe(false);
  });
  it('현재 체크리스트 206행은 모두 내용 있는 규칙이 있다(미채점 경로가 실제로 쓰이는 곳은 없음)', () => {
    let n = 0;
    for (const s of getAllSkills()) for (const it of getChecklist(s.id)) if (g(it.id, '').status === 'unanswered') n++;
    expect(n).toBe(206);
  });
  it('임상 보류 수기 주제는 원문 그대로 써도 미채점', () => {
    expect(gradeWrittenAnswer('transfusion-hemolytic', '수혈을 즉시 중단한다').status).toBe('ungraded');
  });
  it('판단 불확실은 정답·오답으로 세지 않는다(연습 점수 null)', () => {
    expect(PRACTICE_SCORE.uncertain).toBeNull();
    expect(PRACTICE_SCORE.ungraded).toBeNull();
  });
});
