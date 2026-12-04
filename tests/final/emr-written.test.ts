import { describe, expect, it } from 'vitest';
import { dropsPerMinute, gradeEMRRecall, gradeWrittenAnswer } from '../../src/engine/grading';
import { getAllSkills, getAllWrittenTopics, getEMRDefinition, getEMRExamView } from '../../src/repositories/database-repository';
import { getEMRScenarios } from '../../src/engine/emr';

/**
 * STEP 9 §30·§31 — tests/emr·tests/written·tests/data가 이미 덮는 부분은 다시 쓰지 않고 빈 곳만 확인한다.
 */

describe('EMR 최종 확인(§30)', () => {
  for (const s of getAllSkills()) {
    describe(s.id, () => {
      const fields = getEMRDefinition(s.id).fields;
      it('항목 이름을 쉼표 없이 띄어 써도 모두 인정(정답)', () => {
        expect(gradeEMRRecall(s.id, fields.join(' ')).status).toBe('correct');
      });
      it('한 항목만 쓰면 부분 정답(완전 정답 아님)', () => {
        expect(gradeEMRRecall(s.id, fields[0]!).status).toBe('partial');
      });
      it('관계없는 글은 오답(점수 0), 항목을 지어내 정답 처리하지 않음', () => {
        const r = gradeEMRRecall(s.id, '오늘 날씨가 맑다');
        expect(r.status).toBe('incorrect');
        expect(r.practiceScore).toBe(0);
      });
      it('시험용 보기에는 기록 항목 이름·개수가 없다', () => {
        const view = JSON.stringify(getEMRExamView(s.id));
        for (const f of fields) expect(view.includes(`"${f}"`), f).toBe(false);
      });
    });
  }

  it('사례는 7개 실습에 있고, 교수 검토(verified) 사례는 아직 없다(가상 연습 사례만)', () => {
    const all = getAllSkills().flatMap((s) => getEMRScenarios(s.id));
    expect(all.length).toBeGreaterThanOrEqual(7);
    expect(all.filter((x) => x.reviewStatus === 'verified')).toHaveLength(0);
  });
});

describe('수기 최종 확인(§31)', () => {
  const topics = getAllWrittenTopics();
  const held = new Set(['transfusion-hemolytic', 'transfusion-febrile', 'transfusion-allergic']);

  it('28개 주제 전부: 보류 3개는 미채점, 나머지 25개는 원문 그대로 쓰면 정답', () => {
    expect(topics).toHaveLength(28);
    for (const t of topics) {
      const r = gradeWrittenAnswer(t.id, t.originalText);
      expect(r.status, t.id).toBe(held.has(t.id) ? 'ungraded' : 'correct');
    }
  });

  it('국소투약 7개 주제가 채점 가능한 주제로 남아 있다', () => {
    for (const id of ['eye', 'nasal', 'ear', 'nebulizer', 'vaginal', 'rectal', 'powder']) {
      expect(topics.some((t) => t.id === id), id).toBe(true);
      expect(gradeWrittenAnswer(id, topics.find((t) => t.id === id)!.originalText).status, id).toBe('correct');
    }
  });

  it('보류 주제는 어떤 답이든 자동 채점하지 않는다(정답 처리 없음)', () => {
    for (const id of held) {
      for (const a of ['', '수혈을 중단하고 의사에게 보고한다', topics.find((t) => t.id === id)!.originalText]) {
        const r = gradeWrittenAnswer(id, a);
        expect(r.status, `${id}:${a.slice(0, 10)}`).toBe('ungraded');
        expect(r.practiceScore).toBeNull();
      }
    }
  });

  it('계산 공식: 분당 방울 수 = 총량(mL) × 방울계수 ÷ 시간(분), 시간 단위 변환 포함', () => {
    expect(dropsPerMinute({ volumeMl: 1000, durationMinutes: 8 * 60, dropFactor: 20 })).toBeCloseTo(41.667, 2);
    expect(dropsPerMinute({ volumeMl: 500, durationMinutes: 4 * 60, dropFactor: 15 })).toBeCloseTo(31.25, 2);
  });

  it('계산 답(공식 포함): 반올림 41.7·소수 둘째 41.67 모두 정답, 단위를 빼면 부분 정답, mL/hr로 답하면 오답', () => {
    const ctx = { calculation: { volumeMl: 1000, durationMinutes: 480, dropFactor: 20 } };
    const f = '분당 방울수 = 전체주입량 × 방울수/cc ÷ 전체 주입시간(분)\n';
    const w = (a: string) => gradeWrittenAnswer('iv-rate', f + a, 'strict_semantic', ctx).status;
    expect(w('1000 × 20 ÷ 480 = 41.7gtt/min')).toBe('correct');
    expect(w('1000 × 20 ÷ 480 = 41.67gtt/min')).toBe('correct');
    expect(w('1000 × 20 ÷ 480 = 41.7')).toBe('partial');
    expect(w('1000 ÷ 8 = 125mL/hr')).toBe('incorrect');
    expect(w('1000 × 20 ÷ 480 = 45gtt/min')).toBe('incorrect');
  });
});
