import { DEFAULT_MASTERY_SETTINGS, type MasterySettings } from '../engine/mastery/types';
import { readJSON, writeJSON } from './local-store';

/** 숙련도·복습 간격 설정(사용자가 바꿀 수 있는 학습용 초기값). 바꾸면 오답노트 항목을 다시 계산한다 */
const KEY = 'review.settings';

export function getMasterySettings(): MasterySettings {
  const saved = readJSON<Partial<MasterySettings>>(KEY, {});
  return {
    ...DEFAULT_MASTERY_SETTINGS,
    ...saved,
    weights: { ...DEFAULT_MASTERY_SETTINGS.weights, ...(saved.weights ?? {}) },
    intervalsDays: Array.isArray(saved.intervalsDays) && saved.intervalsDays.length > 0 ? saved.intervalsDays : DEFAULT_MASTERY_SETTINGS.intervalsDays,
  };
}

/** 값 검사: 간격은 0 이상 오름차순, 첫 값은 0(오답 당일 복습) */
export function validateMasterySettings(s: MasterySettings): string | null {
  const iv = s.intervalsDays;
  if (iv.length < 2) return '복습 간격은 두 개 이상이어야 합니다.';
  if (iv.some((d) => !Number.isFinite(d) || d < 0 || d > 365)) return '복습 간격은 0~365일이어야 합니다.';
  if (iv[0] !== 0) return '첫 간격은 0(오답 당일 복습)이어야 합니다.';
  for (let i = 1; i < iv.length; i++) if (iv[i]! < iv[i - 1]!) return '복습 간격은 점점 길어져야 합니다.';
  for (const w of Object.values(s.weights)) if (!(w >= 0 && w <= 1)) return '가중치는 0~1 사이여야 합니다.';
  if (s.masteredFreeTextStreak < 2) return '숙달 연속 정답은 2회 이상이어야 합니다(한 번 맞혔다고 숙달로 보지 않음).';
  if (!(s.weakScore < s.stableScore && s.stableScore <= s.masteredScore && s.masteredScore <= 100)) return '점수 기준은 취약 < 안정 ≤ 숙달 ≤ 100 이어야 합니다.';
  if (!(s.learningRate > 0 && s.learningRate <= 1)) return '반영 비율은 0~1 사이여야 합니다.';
  return null;
}

export function saveMasterySettings(s: MasterySettings, rebuild: () => void): string | null {
  const err = validateMasterySettings(s);
  if (err) return err;
  writeJSON(KEY, s);
  rebuild();
  return null;
}

export function resetMasterySettings(rebuild: () => void): void {
  writeJSON(KEY, DEFAULT_MASTERY_SETTINGS);
  rebuild();
}
