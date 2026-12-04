import { readJSON, writeJSON } from './local-store';

export interface AppSettings {
  /** 원문 글자 크기(px) */
  fontSize: number;
  /** 화면 전체 글자 크기 배율(1 = 16px 기준) */
  uiScale: number;
  /** 최근 학습 위치 */
  recent: { skillId: string; mode: string; sessionId: string | null; at: string } | null;
}

const KEY = 'settings';
export const DEFAULT_SETTINGS: AppSettings = { fontSize: 17, uiScale: 1, recent: null };
export const FONT_SIZES = [14, 16, 17, 18, 20, 22];
export const UI_SCALES: Array<{ value: number; label: string }> = [
  { value: 0.9375, label: '작게' },
  { value: 1, label: '기본' },
  { value: 1.125, label: '크게' },
  { value: 1.25, label: '아주 크게' },
];

export function getSettings(): AppSettings {
  return { ...DEFAULT_SETTINGS, ...readJSON<Partial<AppSettings>>(KEY, {}) };
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...getSettings(), ...patch };
  writeJSON(KEY, next);
  return next;
}
