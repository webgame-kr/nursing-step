import { createContext, useContext, type ReactNode } from 'react';
import { getAllSkills, getChecklist } from '../../repositories/database-repository';

/**
 * 원문 표시 정책(STEP 6 §37).
 * 체크리스트 EMR 기록 행 원문에는 EMR에 쓸 기록 항목 목록이 괄호로 들어 있다.
 * 종합 실전시험의 체크리스트 단계에서 이 목록을 보이면 뒤의 EMR 시험 정답을 미리 알려주게 되므로,
 * 시험 중에는 "기록 행동"만 보이고 기록 항목 목록은 가린다. 원본 데이터는 바꾸지 않는다(표시만 다름).
 * 원문 학습·순서 학습(정책 'full')은 원문 그대로 보인다.
 */
export type DisplayPolicy = 'full' | 'exam_hide_emr_fields';

const EMR_FIELDS_HIDDEN_NOTE = '(기록 항목은 EMR 단계에서 평가)';

let emrRowTexts: Map<string, string> | null = null;

/** EMR 기록 행 원문 → 시험용 표시 문장(괄호 안 기록 항목 목록을 뺀 행동 문장) */
function emrRowMap(): Map<string, string> {
  if (emrRowTexts) return emrRowTexts;
  const m = new Map<string, string>();
  for (const skill of getAllSkills()) {
    for (const item of getChecklist(skill.id)) {
      if (item.type !== 'emr_record') continue;
      m.set(item.originalText, examDisplayOfEmrRow(item.originalText));
    }
  }
  emrRowTexts = m;
  return m;
}

/** 괄호로 붙은 기록 항목 목록을 떼어낸 행동 문장 */
export function examDisplayOfEmrRow(originalText: string): string {
  const cut = originalText.indexOf('(');
  const action = (cut >= 0 ? originalText.slice(0, cut) : originalText).trim();
  return `${action} ${EMR_FIELDS_HIDDEN_NOTE}`;
}

/** 정책에 따른 표시 문장. EMR 기록 행이 아니면 원문 그대로 */
export function displayTextFor(text: string, policy: DisplayPolicy): string {
  if (policy === 'full') return text;
  return emrRowMap().get(text) ?? text;
}

const PolicyContext = createContext<DisplayPolicy>('full');

export function DisplayPolicyProvider({ policy, children }: { policy: DisplayPolicy; children: ReactNode }) {
  return <PolicyContext.Provider value={policy}>{children}</PolicyContext.Provider>;
}

/** 화면에서 원문을 보일 때 쓰는 함수 */
export function useDisplayText(): (text: string) => string {
  const policy = useContext(PolicyContext);
  return (text: string) => displayTextFor(text, policy);
}
