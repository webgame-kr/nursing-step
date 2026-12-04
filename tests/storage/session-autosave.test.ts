import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudySession } from '../../src/engine/learning/types';
import { getStorageError, memoryStorage, setStorage, type KeyValueStorage } from '../../src/storage/local-store';
import { flushSessions, getSession, hasPendingSessionSave, listSessions, saveSession, saveSessionSoon } from '../../src/storage/sessions';

function fakeSession(id: string, text: string): StudySession<{ text: string }> {
  return {
    id,
    skillId: 'im',
    mode: 'full_write',
    status: 'in_progress',
    updatedAt: new Date('2026-12-04T09:00:00Z').toISOString(),
    modeState: { text },
  } as unknown as StudySession<{ text: string }>;
}

beforeEach(() => {
  vi.useFakeTimers();
  setStorage(memoryStorage());
});
afterEach(() => {
  vi.useRealTimers();
});

describe('입력 중 자동 저장(모아 쓰기)', () => {
  it('글자마다 바로 쓰지 않고 모아서 한 번 쓴다', () => {
    let writes = 0;
    const mem = memoryStorage();
    const counting: KeyValueStorage = {
      ...mem,
      getItem: (k) => mem.getItem(k),
      setItem: (k, v) => {
        writes++;
        mem.setItem(k, v);
      },
      removeItem: (k) => mem.removeItem(k),
      key: (i) => mem.key(i),
      get length() {
        return mem.length;
      },
    };
    setStorage(counting);
    for (let i = 1; i <= 20; i++) saveSessionSoon(fakeSession('s1', 'ㄱ'.repeat(i)) as StudySession<unknown>);
    expect(writes).toBe(0);
    expect(hasPendingSessionSave()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(writes).toBe(1);
    expect(hasPendingSessionSave()).toBe(false);
  });

  it('저장 전이라도 읽으면 최신 답이 보인다(제출·채점이 마지막 글자를 놓치지 않음)', () => {
    saveSessionSoon(fakeSession('s1', '물과 비누로') as StudySession<unknown>);
    saveSessionSoon(fakeSession('s1', '물과 비누로 손을 씻는다') as StudySession<unknown>);
    expect((getSession<{ text: string }>('s1')!.modeState as { text: string }).text).toBe('물과 비누로 손을 씻는다');
    expect(listSessions()).toHaveLength(1);
  });

  it('바로 저장(saveSession)은 같은 세션의 대기 중 자동 저장으로 덮어쓰이지 않는다', () => {
    saveSessionSoon(fakeSession('s1', '옛 답') as StudySession<unknown>);
    saveSession({ ...fakeSession('s1', '제출한 답'), status: 'submitted' } as StudySession<unknown>);
    vi.advanceTimersByTime(1000);
    flushSessions();
    const s = getSession<{ text: string }>('s1')!;
    expect(s.status).toBe('submitted');
    expect((s.modeState as { text: string }).text).toBe('제출한 답');
  });

  it('저장 공간이 가득 차도 예외로 멈추지 않고 오류를 남기며, 모아 둔 답은 버리지 않는다', () => {
    const mem = memoryStorage();
    let full = true;
    setStorage({
      ...mem,
      getItem: (k) => mem.getItem(k),
      setItem: (k, v) => {
        if (full) throw new Error('QuotaExceededError');
        mem.setItem(k, v);
      },
      removeItem: (k) => mem.removeItem(k),
      key: (i) => mem.key(i),
      get length() {
        return mem.length;
      },
    });
    saveSessionSoon(fakeSession('s1', '지워지면 안 되는 답') as StudySession<unknown>);
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
    expect(getStorageError()).toContain('저장하지 못했습니다');
    expect(hasPendingSessionSave()).toBe(true);
    // 읽기는 모아 둔 답을 합쳐서 보여 준다
    expect((getSession<{ text: string }>('s1')!.modeState as { text: string }).text).toBe('지워지면 안 되는 답');
    // 공간이 생기면 다음 저장 때 쓴다
    full = false;
    flushSessions();
    expect(hasPendingSessionSave()).toBe(false);
  });
});
