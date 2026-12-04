/**
 * 버전 있는 LocalStorage 저장소. 이 브라우저에만 저장되고 다른 기기와 동기화되지 않는다.
 * 저장 형식이 바뀌면 STORAGE_VERSION을 올린다. 다른 버전의 값은 읽지 않는다(잘못된 복원 방지).
 */

export const STORAGE_VERSION = 1;
export const STORAGE_PREFIX = 'nursing-step';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

/** 메모리 저장소(테스트, LocalStorage를 못 쓰는 환경) */
export function memoryStorage(): KeyValueStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

let backend: KeyValueStorage | null = null;
let storageWorks = true;
/** 저장소가 바뀔 때마다 오른다(마이그레이션 1회 실행 표시용) */
let epoch = 0;
let lastError: string | null = null;

function detect(): KeyValueStorage {
  try {
    const ls = globalThis.localStorage;
    const probe = `${STORAGE_PREFIX}:probe`;
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    storageWorks = false;
    return memoryStorage();
  }
}

export function getStorage(): KeyValueStorage {
  if (!backend) backend = detect();
  return backend;
}

/** 테스트용: 저장소 바꾸기 */
export function setStorage(s: KeyValueStorage): void {
  backend = s;
  storageWorks = true;
  epoch++;
  lastError = null;
  for (const l of listeners) l();
}

/** LocalStorage를 쓸 수 있는가(사생활 보호 모드 등에서는 메모리에만 저장됨) */
export function isPersistent(): boolean {
  getStorage();
  return storageWorks;
}

export function fullKey(name: string): string {
  return `${STORAGE_PREFIX}:v${STORAGE_VERSION}:${name}`;
}

interface Envelope<T> {
  v: number;
  savedAt: string;
  data: T;
}

const listeners = new Set<() => void>();
let revision = 0;

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
/** useSyncExternalStore 스냅샷용: 저장할 때마다 바뀐다 */
export function getRevision(): number {
  return revision;
}

function notify() {
  revision++;
  for (const l of listeners) l();
}

export function readJSON<T>(name: string, fallback: T): T {
  const raw = getStorage().getItem(fullKey(name));
  if (raw === null) return fallback;
  try {
    const env = JSON.parse(raw) as Envelope<T>;
    if (env.v !== STORAGE_VERSION) return fallback;
    return env.data;
  } catch {
    return fallback;
  }
}

export class StorageFullError extends Error {}

export function getStorageEpoch(): number {
  return epoch;
}

/** 마지막 저장 실패(저장 공간 부족 등). 화면에 알리기 위해 남긴다 */
export function getStorageError(): string | null {
  return lastError;
}
export function clearStorageError(): void {
  lastError = null;
  notify();
}

function put<T>(name: string, data: T): void {
  const env: Envelope<T> = { v: STORAGE_VERSION, savedAt: new Date().toISOString(), data };
  try {
    getStorage().setItem(fullKey(name), JSON.stringify(env));
  } catch (e) {
    lastError = `저장 공간이 부족하거나 브라우저 저장소를 쓸 수 없어 저장하지 못했습니다(${name}). 기존 기록은 그대로입니다. 설정에서 기록을 내보낸 뒤 오래된 기록을 정리하세요.`;
    throw new StorageFullError(`${lastError} [${String(e)}]`);
  }
}

export function writeJSON<T>(name: string, data: T): void {
  put(name, data);
  notify();
}

/** 화면을 다시 그리지 않고 저장(마이그레이션처럼 읽는 중에 형식만 맞추는 경우) */
export function writeJSONQuiet<T>(name: string, data: T): void {
  put(name, data);
}

/** 원래 문자열 그대로 읽기·쓰기(가져오기 실패 시 되돌리기용) */
export function readRaw(name: string): string | null {
  return getStorage().getItem(fullKey(name));
}
export function restoreRaw(name: string, raw: string | null): void {
  if (raw === null) getStorage().removeItem(fullKey(name));
  else getStorage().setItem(fullKey(name), raw);
}

/** 여러 번 쓴 뒤 한 번만 다시 그리기 */
export function notifyChanged(): void {
  notify();
}

export function removeKey(name: string): void {
  getStorage().removeItem(fullKey(name));
  notify();
}

/** 이 앱이 저장한 키 전부(이전 버전 포함) */
export function listAppKeys(): string[] {
  const s = getStorage();
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k && k.startsWith(`${STORAGE_PREFIX}:`)) out.push(k);
  }
  return out;
}

export function clearAll(): void {
  const s = getStorage();
  for (const k of listAppKeys()) s.removeItem(k);
  notify();
}

// 다른 탭에서 바뀌면 다시 읽는다
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key?.startsWith(`${STORAGE_PREFIX}:`)) notify();
  });
}
