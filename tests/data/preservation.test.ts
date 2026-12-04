import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dataset } from '../../src/data';
import { recombine } from '../../src/data/import/recombine';
import { splitDatabase } from '../../src/data/import/split-database';
import { RawDatabaseSchema } from '../../src/schemas/raw-database.schema';
import type { RawDatabase } from '../../src/types';

/** 원본 보존 테스트: 원본 파일, 정규화 파일, 원문 문장·번호·순서가 바뀌지 않았는지 */

const ROOT = resolve(__dirname, '../..');
const RAW_BYTES = readFileSync(resolve(ROOT, 'data/raw/nursing_step_database.json'));
const raw = JSON.parse(RAW_BYTES.toString('utf8')) as RawDatabase;
/** 사용자가 제공한 원본 파일의 SHA-256 (2026-12-04 수령) */
const PROVIDED_SHA256 = '8f18bea1fe5f470c4547cee0602d41502ec1717aae03d87c660a3d2074100d44';

describe('원본 파일', () => {
  it('제공된 원본과 바이트 단위로 같다', () => {
    expect(createHash('sha256').update(RAW_BYTES).digest('hex')).toBe(PROVIDED_SHA256);
  });
  it('manifest에 같은 해시가 기록되어 있다', () => {
    expect(dataset.manifest?.rawSha256).toBe(PROVIDED_SHA256);
  });
  it('원본 스키마를 통과한다', () => {
    expect(RawDatabaseSchema.safeParse(raw).success).toBe(true);
  });
});

describe('정규화 데이터', () => {
  it('다시 합치면 원본과 완전히 같다', () => {
    expect(recombine(dataset)).toStrictEqual(raw);
  });

  it('지금 import를 다시 돌려도 저장된 정규화 파일과 같다(수동 편집 없음)', () => {
    for (const f of splitDatabase(raw)) {
      const saved = JSON.parse(readFileSync(resolve(ROOT, 'src/data', f.path), 'utf8'));
      expect(saved, f.path).toStrictEqual(f.content);
    }
  });

  it('같은 데이터를 두 파일에 넣지 않는다(실습 파일에 emr·rubric 없음)', () => {
    for (const s of dataset.skills) {
      expect(s).not.toHaveProperty('emr');
      expect(s).not.toHaveProperty('rubric');
    }
  });
});

const rawItems = raw.skills.flatMap((s) => s.checklist);
const normItems = dataset.skills.flatMap((s) => s.checklist);

describe('체크리스트 원문·번호·순서', () => {
  it('206개 행의 문장·번호·order·출처가 원본과 하나하나 같다', () => {
    expect(normItems).toHaveLength(rawItems.length);
    rawItems.forEach((r, i) => {
      const n = normItems[i]!;
      expect(n.id).toBe(r.id);
      expect(n.originalText).toBe(r.originalText);
      expect(n.number).toBe(r.number);
      expect(n.order).toBe(r.order);
      expect(n.source).toEqual(r.source);
    });
  });

  it('번호는 문자열로 남아 있다(3-1, 4-7, 2-1)', () => {
    const numbers = normItems.map((c) => c.number);
    for (const n of ['oral:3-1', 'oral:4-7', 'transfusion:2-1']) expect(normItems.find((c) => c.id === n)?.number).toBe(n.split(':')[1]);
    expect(numbers.every((n) => typeof n === 'string')).toBe(true);
  });

  it('반복되는 손위생 37개가 각각 남아 있다(손씻기 13, 손소독 24)', () => {
    expect(normItems.filter((c) => c.type === 'hand_hygiene_wash')).toHaveLength(13);
    expect(normItems.filter((c) => c.type === 'hand_hygiene_rub')).toHaveLength(24);
    const rubIds = normItems.filter((c) => c.type === 'hand_hygiene_rub').map((c) => c.id);
    expect(new Set(rubIds).size).toBe(24);
  });

  it('조건부·분기·구간 정보가 그대로 있다', () => {
    const pick = (key: 'condition' | 'branchGroup' | 'branchActivation' | 'section') =>
      rawItems.filter((c) => c[key] !== undefined).map((c) => [c.id, c[key]]);
    for (const key of ['condition', 'branchGroup', 'branchActivation', 'section'] as const) {
      expect(normItems.filter((c) => c[key] !== undefined).map((c) => [c.id, c[key]])).toEqual(pick(key));
    }
    expect(normItems.filter((c) => c.condition).map((c) => c.id)).toEqual(['im:10', 'id:28', 'transfusion:2-1']);
    expect(normItems.filter((c) => c.branchGroup === 'oral-tablet').map((c) => c.number)).toEqual(['3-1', '3-2', '3-3', '3-4']);
    expect(normItems.filter((c) => c.branchGroup === 'oral-liquid').map((c) => c.number)).toEqual(['4-1', '4-2', '4-3', '4-4', '4-5', '4-6', '4-7']);
  });
});

describe('EMR·수기 원문', () => {
  it('EMR 기록 항목이 원본과 같다', () => {
    for (const s of raw.skills) {
      const e = dataset.emr.get(s.id)!;
      expect(e.fields).toEqual(s.emr.fields);
      expect(e.fieldRules).toEqual(s.emr.fieldRules);
      expect(e.checklistItemId).toBe(s.emr.checklistItemId);
    }
  });

  it('수기 28개 주제의 원문·연습문제·flag가 원본과 같다', () => {
    expect(dataset.writtenExam?.topics).toEqual(raw.writtenExam.topics);
  });

  it('필기 메모는 인쇄 원문과 따로 있다', () => {
    expect(dataset.handwrittenAnnotations).toEqual(raw.handwrittenAnnotations);
    for (const a of dataset.handwrittenAnnotations) {
      const item = normItems.find((c) => c.id === `${a.skillId}:${a.item}`)!;
      expect(item.originalText.includes(a.text)).toBe(false);
    }
  });

  it('reviewIssues가 누락 없이 있다', () => {
    expect(dataset.reviewIssues).toEqual(raw.reviewIssues);
  });
});
