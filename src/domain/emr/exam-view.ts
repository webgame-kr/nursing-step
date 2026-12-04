import type { EMRDefinition } from '../../types';

/**
 * EMR 시험 화면에 넘기는 정보. 기록 항목 목록·개수·별칭·힌트는 넣지 않는다.
 * 시험 화면은 이 형태만 받으므로, 실수로 항목을 노출할 수 없다.
 */
export interface EMRExamView {
  skillId: string;
  checklistItemId: string;
  inputMode: 'single_free_text';
}

export function toExamView(def: EMRDefinition): EMRExamView {
  return { skillId: def.skillId, checklistItemId: def.checklistItemId, inputMode: def.inputMode };
}
