import { describe, expect, it } from 'vitest';
import { attemptsFromResult, DEFAULT_MASTERY_SETTINGS, filterForRetest, rebuildItems } from '../../src/engine/mastery';
import { applyFilter, EMPTY_FILTER, sortItems } from '../../src/features/wrong-note/filters';
import { result, row } from './helpers';

const items = Object.values(
  rebuildItems(
    [
      ...attemptsFromResult(result([row('oral:2', { status: 'missing' }), row('oral:1', { status: 'missing' })], { at: '2026-12-01T10:00:00Z' })),
      ...attemptsFromResult(result([row('oral:2', { status: 'missing' })], { at: '2026-12-03T10:00:00Z' })),
      ...attemptsFromResult(result([row('emr:im:dose', { status: 'incorrect', errorTypes: ['emr_dose_wrong'] })], { mode: 'emr_case', skillId: 'im', at: '2026-12-02T10:00:00Z' })),
    ],
    DEFAULT_MASTERY_SETTINGS,
  ),
);
const ctx = { now: new Date('2026-12-04T10:00:00Z').getTime(), settings: DEFAULT_MASTERY_SETTINGS, starred: new Set(['oral:1']), titleOf: (i: { sourceItemId: string }) => i.sourceItemId };

describe('오답노트 거르기·정렬', () => {
  it('실습·영역·오류 유형·반복·별표로 거른다', () => {
    expect(applyFilter(items, { ...EMPTY_FILTER, skillId: 'im' }, ctx).map((i) => i.id)).toEqual(['emr:im:dose']);
    expect(applyFilter(items, { ...EMPTY_FILTER, domain: 'checklist' }, ctx)).toHaveLength(2);
    expect(applyFilter(items, { ...EMPTY_FILTER, errorType: 'cl_repeated_missing' }, ctx).map((i) => i.id)).toEqual(['oral:1']);
    expect(applyFilter(items, { ...EMPTY_FILTER, repeatedOnly: true }, ctx).map((i) => i.id)).toEqual(['oral:2']);
    expect(applyFilter(items, { ...EMPTY_FILTER, starredOnly: true }, ctx).map((i) => i.id)).toEqual(['oral:1']);
    expect(applyFilter(items, { ...EMPTY_FILTER, recentDays: 2 }, ctx).map((i) => i.id).sort()).toEqual(['emr:im:dose', 'oral:2']);
  });

  it('최근 순·누적 횟수 순·원본 순서', () => {
    expect(sortItems(items, 'recent')[0]!.id).toBe('oral:2');
    expect(sortItems(items, 'count')[0]!.id).toBe('oral:2');
    expect(sortItems(items, 'source').map((i) => i.id)).toEqual(['oral:1', 'oral:2', 'emr:im:dose']);
  });

  it('재시험 묶음: 손위생 누락만 · EMR 기록값 오류만', () => {
    expect(filterForRetest(items, 'hand_hygiene').map((i) => i.id)).toEqual(['oral:1']);
    expect(filterForRetest(items, 'emr_value').map((i) => i.id)).toEqual(['emr:im:dose']);
    expect(filterForRetest(items, 'emr_missing')).toHaveLength(0);
  });
});
