import { beforeEach, describe, expect, it } from 'vitest';
import {
  createSession,
  elapsedSec,
  firstAttempt,
  isExpired,
  lastAttempt,
  recordAttempt,
  remainingMs,
  sourceTimeLimit,
  timerMinutes,
  buildStudyResult,
  rowFromChoice,
} from '../../src/engine/learning';
import { clearAll, fullKey, getStorage, memoryStorage, readJSON, setStorage, STORAGE_VERSION, writeJSON } from '../../src/storage/local-store';
import { findActiveSession, getSession, listSessions, saveSession } from '../../src/storage/sessions';
import { getCompleted, getStarred, toggleCompleted, toggleStar } from '../../src/storage/bookmarks';
import { getResult, getWrongItemIds, listResults, saveResult } from '../../src/storage/study-results';
import { keyName, shouldHandle } from '../../src/hooks/useKeyboardShortcuts';

const T0 = new Date('2026-12-04T10:00:00Z');

function makeSession(extra: Partial<Parameters<typeof createSession>[0]> = {}) {
  return createSession({
    skillId: 'id',
    mode: 'next_choice',
    range: { kind: 'all' },
    selectedItemIds: ['id:1', 'id:2', 'id:3'],
    difficulty: 'basic',
    modeState: { pos: 0 },
    now: T0,
    seed: 42,
    ...extra,
  });
}

beforeEach(() => setStorage(memoryStorage()));

describe('세션(session)', () => {
  it('공통 필드를 모두 가진다', () => {
    const s = makeSession();
    for (const k of ['id', 'skillId', 'mode', 'selectedItemIds', 'difficulty', 'gradingMode', 'currentIndex', 'userAnswers', 'attemptHistory', 'startedAt', 'deadlineAt', 'updatedAt', 'status', 'dataVersion', 'gradingRuleVersion']) {
      expect(s).toHaveProperty(k);
    }
    expect(s.gradingMode).toBe('strict_semantic');
    expect(s.status).toBe('in_progress');
    expect(s.gradingRuleVersion).not.toBeNull();
  });
  it('시간 제한: 자료 시간 → 마감 시각 저장, 현재 시각으로 남은 시간 계산', () => {
    const s = makeSession({ timer: { kind: 'source', minutes: null, onExpire: 'auto_submit' } });
    expect(s.timer.minutes).toBe(sourceTimeLimit('id'));
    expect(s.deadlineAt).toBe(new Date(T0.getTime() + sourceTimeLimit('id')! * 60_000).toISOString());
    expect(remainingMs(s, new Date(T0.getTime() + 60_000))).toBe((sourceTimeLimit('id')! - 1) * 60_000);
    expect(isExpired(s, new Date(T0.getTime() + 11 * 60_000))).toBe(true);
    expect(elapsedSec(s, new Date(T0.getTime() + 90_000))).toBe(90);
  });
  it('피하주사(sc)는 자료 시간이 없어 시간 제한 없음(null)', () => {
    expect(sourceTimeLimit('sc')).toBeNull();
    const s = makeSession({ skillId: 'sc', selectedItemIds: ['sc:1'], timer: { kind: 'source', minutes: null, onExpire: 'auto_submit' } });
    expect(s.deadlineAt).toBeNull();
    expect(remainingMs(s)).toBeNull();
    expect(timerMinutes('sc', { kind: 'custom', minutes: 5, onExpire: 'lock' })).toBe(5);
  });
  it('시도 기록: 첫 시도를 지우지 않고 덧붙인다', () => {
    let s = makeSession();
    s = recordAttempt(s, 'q1', 'id:1', '오답', false, T0);
    s = recordAttempt(s, 'q1', 'id:1', '정답', true, T0);
    expect(s.attemptHistory).toHaveLength(2);
    expect(firstAttempt(s, 'q1')!.answer).toBe('오답');
    expect(lastAttempt(s, 'q1')!.attemptNo).toBe(2);
    expect(s.userAnswers.q1).toBe('정답');
  });
});

describe('저장소(storage)', () => {
  it('세션 저장 → 다시 읽기(새로고침 복원)', () => {
    const s = makeSession();
    saveSession(s);
    expect(getSession(s.id)).toEqual(s);
    expect(findActiveSession('id', 'next_choice')?.id).toBe(s.id);
    saveSession({ ...s, status: 'submitted' });
    expect(findActiveSession('id')).toBeUndefined();
  });
  it('버전이 다른 저장 값은 읽지 않는다', () => {
    getStorage().setItem(fullKey('sessions'), JSON.stringify({ v: STORAGE_VERSION + 1, savedAt: '', data: { x: 1 } }));
    expect(listSessions()).toEqual([]);
    expect(fullKey('a')).toContain(`:v${STORAGE_VERSION}:`);
  });
  it('깨진 JSON은 기본값', () => {
    getStorage().setItem(fullKey('k'), '{oops');
    expect(readJSON('k', 7)).toBe(7);
  });
  it('별표와 완료는 따로 저장되고 항목 ID로 저장된다', () => {
    toggleStar('oral:3-1');
    toggleCompleted('oral:3-2');
    expect([...getStarred()]).toEqual(['oral:3-1']);
    expect([...getCompleted()]).toEqual(['oral:3-2']);
    toggleStar('oral:3-1');
    expect(getStarred().size).toBe(0);
    expect(getCompleted().size).toBe(1);
  });
  it('결과는 덮어쓰지 않고 쌓인다. 첫 오답 결과도 남는다', () => {
    const s = makeSession();
    const r1 = buildStudyResult(s, [rowFromChoice('a', 'id:1', 'x', false)], { id: 'r1', orderMatters: false, gradingModeUsed: false, now: new Date(T0.getTime() + 1000) });
    const r2 = buildStudyResult(s, [rowFromChoice('a', 'id:1', 'y', true)], { id: 'r2', orderMatters: false, gradingModeUsed: false, now: new Date(T0.getTime() + 2000) });
    saveResult(r1);
    saveResult(r2);
    saveResult({ ...r1, rows: [] }); // 같은 ID 재저장은 무시
    expect(listResults('id').map((r) => r.id)).toEqual(['r2', 'r1']);
    expect(getResult('r1')!.rows).toHaveLength(1);
    // 최근 판정이 정답이면 '이전 오답'에서 빠진다(기록 자체는 남음)
    expect(getWrongItemIds('id').has('id:1')).toBe(false);
  });
  it('최근 판정이 오답이면 이전 오답 범위에 들어간다', () => {
    const s = makeSession();
    saveResult(buildStudyResult(s, [rowFromChoice('a', 'id:2', 'x', false)], { id: 'r3', orderMatters: false, gradingModeUsed: false, now: T0 }));
    expect(getWrongItemIds('id').has('id:2')).toBe(true);
  });
  it('전체 지우기는 이 앱 키만 지운다', () => {
    getStorage().setItem('other-app', '1');
    writeJSON('x', 1);
    clearAll();
    expect(readJSON('x', null)).toBeNull();
    expect(getStorage().getItem('other-app')).toBe('1');
  });
});

describe('키보드 단축키 규칙', () => {
  const ev = (key: string, extra: Record<string, unknown> = {}) =>
    ({ key, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 0, target: { tagName: 'DIV' }, ...extra }) as unknown as KeyboardEvent;
  it('숫자 키는 입력창 밖에서만', () => {
    expect(shouldHandle(ev('1'))).toBe(true);
    expect(shouldHandle(ev('1', { target: { tagName: 'TEXTAREA' } }))).toBe(false);
    expect(shouldHandle(ev('1', { target: { tagName: 'INPUT' } }))).toBe(false);
  });
  it('한글 조합 중에는 동작하지 않는다', () => {
    expect(shouldHandle(ev('1', { isComposing: true }))).toBe(false);
    expect(shouldHandle(ev('Process', { keyCode: 229 }))).toBe(false);
    expect(shouldHandle(ev('Enter', { ctrlKey: true, isComposing: true }))).toBe(false);
  });
  it('Ctrl+Enter(제출)·Esc는 입력창 안에서도', () => {
    expect(keyName(ev('Enter', { ctrlKey: true }))).toBe('Ctrl+Enter');
    expect(shouldHandle(ev('Enter', { ctrlKey: true, target: { tagName: 'TEXTAREA' } }))).toBe(true);
    expect(shouldHandle(ev('Escape', { target: { tagName: 'INPUT' } }))).toBe(true);
    expect(keyName(ev(' '))).toBe('Space');
  });
});
