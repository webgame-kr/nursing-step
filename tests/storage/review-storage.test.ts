import { beforeEach, describe, expect, it } from 'vitest';
import { canJudgeManually } from '../../src/engine/mastery';
import { analyzeImport, applyImport, exportLearningData, resetScope } from '../../src/storage/backup';
import { getStarred, starKind, toggleStar } from '../../src/storage/bookmarks';
import { fullKey, getStorage, getStorageError, memoryStorage, readJSON, setStorage, writeJSON, type KeyValueStorage } from '../../src/storage/local-store';
import { getMasterySettings, saveMasterySettings, validateMasterySettings } from '../../src/storage/mastery-settings';
import { getSchemaRevision, SCHEMA_REVISION } from '../../src/storage/migrations';
import { getNotebookItems, getReviewItemMap, listAttempts, rebuildReviewItems, saveJudgment } from '../../src/storage/review-items';
import { listResults, saveResult } from '../../src/storage/study-results';
import { result, row } from '../review/helpers';

beforeEach(() => setStorage(memoryStorage()));

describe('결과 저장 → 시도 기록·오답노트', () => {
  it('저장하면 시도와 오답 항목이 생기고, 같은 결과를 다시 저장해도 두 번 세지 않는다', () => {
    const r = result([row('oral:2', { status: 'missing' }), row('oral:3-1')]);
    saveResult(r);
    saveResult(r);
    expect(listResults()).toHaveLength(1);
    expect(listAttempts()).toHaveLength(2);
    expect(getReviewItemMap()['oral:2']!.incorrectCount).toBe(1);
    expect(getNotebookItems().map((i) => i.id)).toEqual(['oral:2']);
  });

  it('같은 항목을 여러 시험에서 틀리면 항목은 하나, 누적 오답 수가 오른다', () => {
    saveResult(result([row('emr:im:injection-site', { status: 'missing' })], { mode: 'emr_recall', skillId: 'im', at: '2026-12-01T10:00:00Z' }));
    saveResult(result([row('emr:im:injection-site', { status: 'missing' })], { mode: 'emr_recall', skillId: 'im', at: '2026-12-02T10:00:00Z' }));
    saveResult(result([row('emr:im:injection-site', { status: 'missing' })], { mode: 'emr_recall', skillId: 'im', at: '2026-12-03T10:00:00Z' }));
    const it3 = getReviewItemMap()['emr:im:injection-site']!;
    expect(it3.incorrectCount).toBe(3);
    expect(getNotebookItems()).toHaveLength(1);
    // 이후 무힌트 정답 → 숙련도·복습일 변경, 오답 이력 유지
    saveResult(result([row('emr:im:injection-site')], { mode: 'emr_recall', skillId: 'im', at: '2026-12-04T10:00:00Z' }));
    const it4 = getReviewItemMap()['emr:im:injection-site']!;
    expect(it4.incorrectCount).toBe(3);
    expect(it4.correctCount).toBe(1);
    expect(it4.masteryScore!).toBeGreaterThan(it3.masteryScore ?? 0);
    expect(it4.nextReviewAt!).toBeGreaterThan(it3.nextReviewAt!);
    expect(it4.firstIncorrectAt).toBe(it3.firstIncorrectAt);
  });

  it('검토 필요 답안을 사용자가 판정할 수 있고, 안전 보류는 판정할 수 없다', () => {
    saveResult(
      result([row('w:rights6', { status: 'uncertain', reviewReason: '?' }), row('w:transfusion-hemolytic', { status: 'ungraded', ruleStatus: 'clinical_hold' })], {
        mode: 'w_write',
        skillId: 'written',
      }),
    );
    const [u, h] = listAttempts();
    expect(saveJudgment(h!.id, 'correct', canJudgeManually)).not.toBeNull();
    expect(saveJudgment(u!.id, 'partial', canJudgeManually)).toBeNull();
    expect(getReviewItemMap()['w:rights6']!.partialCount).toBe(1);
    expect(listAttempts()[0]!.outcome).toBe('pending'); // 자동 판정 보존
    expect(getReviewItemMap()['w:transfusion-hemolytic']!.correctCount).toBe(0);
  });
});

describe('마이그레이션', () => {
  it('STEP 3에 저장된 결과(domain 없음)를 읽을 때 영역을 채우고 오답노트에 넣는다', () => {
    const old = result([row('oral:2', { status: 'missing' })]);
    delete (old as { domain?: string }).domain;
    writeJSON('results', [old]);
    expect(listResults()[0]!.domain).toBe('checklist');
    expect(getReviewItemMap()['oral:2']!.incorrectCount).toBe(1);
    expect(getSchemaRevision()).toBe(SCHEMA_REVISION);
  });
});

describe('저장 실패 처리', () => {
  it('오답노트 반영이 저장 공간 부족으로 실패해도 결과는 남고 오류를 알린다. 다음에 다시 반영된다', () => {
    const mem = memoryStorage();
    let fail = true;
    const flaky: KeyValueStorage = {
      getItem: (k) => mem.getItem(k),
      setItem: (k, v) => {
        if (fail && k === fullKey('attempts')) throw new Error('QuotaExceededError');
        mem.setItem(k, v);
      },
      removeItem: (k) => mem.removeItem(k),
      key: (i) => mem.key(i),
      get length() {
        return mem.length;
      },
    };
    setStorage(flaky);
    saveResult(result([row('oral:2', { status: 'missing' })], { id: 'res_quota' }));
    expect(getStorageError()).toContain('저장');
    expect(readJSON<unknown[]>('results', [])).toHaveLength(1);
    fail = false;
    setStorage(flaky); // 새로 열기
    expect(listAttempts()).toHaveLength(1);
  });
});

describe('백업·복구', () => {
  function seed() {
    saveResult(result([row('oral:2', { status: 'missing' })], { id: 'res_a' }));
    saveResult(result([row('emr:im:drug', { status: 'missing' })], { id: 'res_b', mode: 'emr_recall', skillId: 'im' }));
    toggleStar('oral:2');
    toggleStar('skill:im');
    writeJSON('peer-evals', [{ id: 'pe_1', skillId: 'oral', rows: [] }]);
    writeJSON('exams', { ex_1: { examId: 'ex_1' } });
  }

  it('내보낸 JSON을 다른 저장소에서 가져오면 결과·별표·오답·숙련도가 복구된다', () => {
    seed();
    const items = getReviewItemMap();
    const json = JSON.stringify(exportLearningData());
    setStorage(memoryStorage());
    const a = analyzeImport(json);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.summary.results).toEqual({ incoming: 2, duplicate: 0, fresh: 2 });
    expect(applyImport(a.backup, 'replace')).toBeNull();
    expect(listResults()).toHaveLength(2);
    expect([...getStarred()].sort()).toEqual(['oral:2', 'skill:im']);
    expect(getReviewItemMap()).toEqual(items);
    expect(readJSON<unknown[]>('peer-evals', [])).toHaveLength(1);
    expect(Object.keys(readJSON('exams', {}))).toEqual(['ex_1']);
  });

  it('잘못된 파일은 기존 기록을 건드리지 않는다', () => {
    seed();
    const before = JSON.stringify(exportLearningData(new Date(0)));
    expect(analyzeImport('{not json').ok).toBe(false);
    expect(analyzeImport(JSON.stringify({ format: 'other' })).ok).toBe(false);
    expect(analyzeImport(JSON.stringify({ ...JSON.parse(before), data: { results: [{ id: 1 }] } })).ok).toBe(false);
    expect(JSON.stringify(exportLearningData(new Date(0)))).toBe(before);
  });

  it('병합은 중복을 세고 기존 기록을 지우지 않는다', () => {
    seed();
    const backup = exportLearningData();
    saveResult(result([row('oral:3-1', { status: 'missing' })], { id: 'res_c' }));
    const a = analyzeImport(JSON.stringify(backup));
    if (!a.ok) throw new Error(a.error);
    expect(a.summary.results.duplicate).toBe(2);
    expect(applyImport(a.backup, 'merge')).toBeNull();
    expect(listResults().map((r) => r.id).sort()).toEqual(['res_a', 'res_b', 'res_c']);
    expect(listAttempts()).toHaveLength(3);
  });

  it('쓰는 도중 실패하면 가져오기 전 상태로 되돌린다', () => {
    seed();
    const before = JSON.stringify(exportLearningData(new Date(0)));
    const a = analyzeImport(JSON.stringify({ ...exportLearningData(), data: { results: [] } }));
    if (!a.ok) throw new Error(a.error);
    const mem = getStorage();
    let writes = 0;
    setStorage({
      getItem: (k) => mem.getItem(k),
      setItem: (k, v) => {
        if (++writes === 3) throw new Error('QuotaExceededError');
        mem.setItem(k, v);
      },
      removeItem: (k) => mem.removeItem(k),
      key: (i) => mem.key(i),
      get length() {
        return mem.length;
      },
    });
    expect(applyImport(a.backup, 'replace')).not.toBeNull();
    expect(JSON.stringify(exportLearningData(new Date(0)))).toBe(before);
  });

  it('실습 하나만 초기화하면 다른 실습 기록은 남는다', () => {
    seed();
    expect(resetScope('im')).toBeNull();
    expect(listResults().map((r) => r.id)).toEqual(['res_a']);
    expect(getReviewItemMap()['emr:im:drug']).toBeUndefined();
    expect(getReviewItemMap()['oral:2']!.incorrectCount).toBe(1);
    expect([...getStarred()]).toEqual(['oral:2']);
    expect(Object.keys(readJSON('exams', {}))).toEqual(['ex_1']); // 시험 기록은 남김
  });
});

describe('설정·별표', () => {
  it('복습 간격 설정을 검사하고, 바꾸면 다시 계산한다', () => {
    const s = getMasterySettings();
    expect(validateMasterySettings({ ...s, intervalsDays: [1, 2] })).not.toBeNull();
    expect(validateMasterySettings({ ...s, masteredFreeTextStreak: 1 })).not.toBeNull();
    saveResult(result([row('oral:2')], { at: '2026-12-04T10:00:00Z' }));
    const before = getReviewItemMap()['oral:2']!.nextReviewAt!;
    expect(saveMasterySettings({ ...s, intervalsDays: [0, 2, 5] }, rebuildReviewItems)).toBeNull();
    expect(getReviewItemMap()['oral:2']!.nextReviewAt!).toBe(before + 86_400_000);
  });

  it('별표 대상 종류', () => {
    expect(starKind('oral:3-1')).toBe('checklist');
    expect(starKind('emr:im:dose')).toBe('emr');
    expect(starKind('w:eye')).toBe('written');
    expect(starKind('w:iv-rate#v2')).toBe('question');
    expect(starKind('skill:iv')).toBe('skill');
  });
});
