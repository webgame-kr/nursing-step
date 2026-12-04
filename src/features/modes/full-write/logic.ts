import { gradeSkillSequence } from '../../../engine/grading';
import { rowsFromSequence, type StudySession } from '../../../engine/learning';
import type { ChecklistItem } from '../../../types';
import { gradingContextOf, type FinalizeOutput, type ModeInitInput, type ModeOptions } from '../types';

/** 전체 자유서술 실전(H). 힌트·정답 여부를 보이지 않는다. */
export type FullWriteStyle = 'lines' | 'textarea';

export interface FullWriteState {
  style: FullWriteStyle;
  lines: string[];
  text: string;
}

export function fullWriteDefaultOptions(): ModeOptions {
  return { style: 'lines' };
}

export function fullWriteInit(input: ModeInitInput): FullWriteState {
  const style: FullWriteStyle = input.options.style === 'textarea' ? 'textarea' : 'lines';
  return { style, lines: [''], text: '' };
}

/** 채점에 넣을 답안 줄(빈 줄 제외) */
export function answerLines(s: FullWriteState): string[] {
  const raw = s.style === 'lines' ? s.lines : s.text.split('\n');
  return raw.map((l) => l.trim()).filter((l) => l !== '');
}

export function fullWriteFinalize(session: StudySession<FullWriteState>, _items: ChecklistItem[]): FinalizeOutput {
  const lines = answerLines(session.modeState);
  const seq = gradeSkillSequence(session.skillId, lines, session.gradingMode, gradingContextOf(session), { itemIds: session.selectedItemIds });
  return { rows: rowsFromSequence(seq), orderMatters: true, sequence: seq, partial: lines.length === 0, gradingModeUsed: true };
}
