import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getAllSkills,
  getAllWrittenTopics,
  getChecklist,
  getEMRDefinition,
  getReviewIssues,
  getSkillRubric,
} from '../../src/repositories/database-repository';
import { getWrittenRule } from '../../src/engine/grading';

/**
 * STEP 9 §27 최종 데이터 검증. 원본 JSON(data/raw)과 화면이 쓰는 정규화 데이터(repository)를 직접 비교한다.
 * 기준값(206행·EMR 7·수기 28)은 초기 데이터베이스 버전의 값이며, 숫자를 바꿔 통과시키지 않는다.
 */

interface RawItem {
  id: string;
  number: string;
  order: number;
  originalText: string;
  source: { image: string; page: number };
}
interface RawSkill {
  id: string;
  name: string;
  durationMinutes?: number | null;
  checklist: RawItem[];
  emr: { fields: string[] };
  rubric: Record<string, unknown>;
}
interface RawTopic {
  id: string;
  originalText: string;
  gradingStatus: string;
}
const raw = JSON.parse(readFileSync(resolve(__dirname, '../../data/raw/nursing_step_database.json'), 'utf8')) as {
  skills: RawSkill[];
  writtenExam: { topics: RawTopic[] };
  reviewIssues: unknown[];
};

const EXPECTED_ROWS: Record<string, number> = { oral: 29, im: 25, 'sc-bst': 36, sc: 20, id: 29, iv: 39, transfusion: 28 };
const EXPECTED_MINUTES: Record<string, number | null> = { oral: 7, im: 7, 'sc-bst': 10, sc: null, id: 10, iv: 15, transfusion: 10 };

describe('최종 데이터 검증(§27)', () => {
  it('실습 7개, ID·순서가 원본과 같다', () => {
    expect(getAllSkills().map((s) => s.id)).toEqual(raw.skills.map((s) => s.id));
    expect(getAllSkills()).toHaveLength(7);
  });

  it('체크리스트 행 수: 29/25/36/20/29/39/28, 합계 206', () => {
    let total = 0;
    for (const s of raw.skills) {
      const rows = getChecklist(s.id);
      expect(rows.length, s.id).toBe(EXPECTED_ROWS[s.id]);
      expect(s.checklist.length, `${s.id} 원본`).toBe(EXPECTED_ROWS[s.id]);
      total += rows.length;
    }
    expect(total).toBe(206);
  });

  it('제한 시간: 원본 값 그대로(피하주사 단독은 자료에 없음 → 임의로 채우지 않음)', () => {
    for (const s of raw.skills) {
      expect(s.durationMinutes ?? null, s.id).toBe(EXPECTED_MINUTES[s.id]);
      expect(getAllSkills().find((x) => x.id === s.id)!.durationMinutes ?? null, s.id).toBe(EXPECTED_MINUTES[s.id]);
    }
  });

  it('행마다 ID·원본 번호(세부 번호 포함)·order·원문 전체·출처 페이지가 원본과 한 글자도 다르지 않다', () => {
    for (const s of raw.skills) {
      const norm = getChecklist(s.id);
      s.checklist.forEach((r, i) => {
        const n = norm[i]!;
        expect(n.id, r.id).toBe(r.id);
        expect(n.number, r.id).toBe(r.number);
        expect(n.order, r.id).toBe(r.order);
        expect(n.originalText, r.id).toBe(r.originalText);
        expect(n.source.page, r.id).toBe(r.source.page);
      });
      // order는 1부터 끊김 없이 증가(순서 보존)
      expect(norm.map((x) => x.order)).toEqual(norm.map((_, i) => i + 1));
    }
  });

  it('괄호 속 설명·수치·단위가 원문에 그대로 있다(예시 행)', () => {
    const text = (id: string) => getChecklist(id.split(':')[0]!).find((x) => x.id === id)!.originalText;
    expect(text('im:14')).toContain('(주로 23G)');
    expect(text('im:14')).toContain('90°');
    expect(text('id:5')).toContain('5mL');
    expect(text('id:5')).toContain('(1000mg/5mL)');
    expect(text('id:19')).toContain('10~15°');
    expect(text('transfusion:22')).toContain('15~20gtts/min');
    expect(text('iv:17')).toContain('12-15cm');
  });

  it('세부 번호(3-1, 4-7, 2-1)가 문자열로 남아 있다', () => {
    const nums = raw.skills.flatMap((s) => getChecklist(s.id).map((x) => x.number));
    for (const n of ['3-1', '3-4', '4-1', '4-7', '2-1']) expect(nums).toContain(n);
  });

  it('EMR 정의 7개, 기록 항목이 원본과 같다', () => {
    for (const s of raw.skills) expect(getEMRDefinition(s.id).fields, s.id).toEqual(s.emr.fields);
    expect(raw.skills.filter((s) => getEMRDefinition(s.id).fields.length > 0)).toHaveLength(7);
  });

  it('수기 주제 28개, 원문이 원본과 같다', () => {
    const topics = getAllWrittenTopics();
    expect(topics).toHaveLength(28);
    expect(topics.map((t) => t.id)).toEqual(raw.writtenExam.topics.map((t) => t.id));
    raw.writtenExam.topics.forEach((t, i) => expect(topics[i]!.originalText, t.id).toBe(t.originalText));
  });

  it('PO 평가표가 실습마다 있다(PO2 포함)', () => {
    for (const s of raw.skills) {
      expect(Object.keys(s.rubric), s.id).toContain('PO2');
      expect(getSkillRubric(s.id), s.id).toBeDefined();
    }
  });

  it('검토 필요 사항(reviewIssues)이 원본 수 그대로', () => {
    expect(getReviewIssues()).toHaveLength(raw.reviewIssues.length);
  });

  it('수혈반응 3개 주제는 원본·규칙 모두 임상 검토 보류를 유지한다', () => {
    const held = raw.writtenExam.topics.filter((t) => t.gradingStatus === 'hold_for_clinical_review').map((t) => t.id);
    expect(held).toEqual(['transfusion-hemolytic', 'transfusion-febrile', 'transfusion-allergic']);
    for (const id of held) {
      expect(getAllWrittenTopics().find((t) => t.id === id)!.gradingStatus).toBe('hold_for_clinical_review');
      const rule = getWrittenRule(id);
      if (rule) expect(rule.status, id).toBe('clinical_hold');
    }
  });
});
