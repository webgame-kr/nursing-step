import { describe, expect, it } from 'vitest';
import file from '../../src/data/emr-scenarios/scenarios.json';
import { EMRScenarioFileSchema } from '../../src/data/emr-scenarios/schema';
import {
  buildEMRComparison,
  emrCaseRows,
  emrItemId,
  emrRecallRows,
  getEMRFields,
  getEMRScenario,
  getEMRScenarios,
  getEMRSkillIds,
  getEMRSource,
  isScenarioGradable,
  parseEmrItemId,
} from '../../src/engine/emr';
import { getEMRRule } from '../../src/engine/grading';
import { buildStudyResult, newId, type ErrorType, type ResultRow, type StudySession } from '../../src/engine/learning';
import { getEMRDefinition } from '../../src/repositories/database-repository';
import { MODE_DEFINITIONS } from '../../src/features/modes/registry';
import { emrCaseFinalize, emrCoverFinalize, emrCoverRate, emrCoverRestart, emrRecallFinalize, type EmrCaseState, type EmrCoverState, type EmrRecallState } from '../../src/features/modes/emr/logic';
import { buildEmrSession, emrStartInput } from '../../src/features/emr/start-emr';

const SKILLS = ['oral', 'im', 'sc-bst', 'sc', 'id', 'iv', 'transfusion'];
const row = (rows: ResultRow[], skillId: string, fieldId: string) => rows.find((r) => r.itemId === emrItemId(skillId, fieldId))!;
const types = (r: ResultRow) => r.errorTypes ?? [];

describe('EMR 데이터 연결(7개 실습)', () => {
  it('7개 실습 모두 EMR 정의·채점 규칙·체크리스트 행과 연결', () => {
    expect(getEMRSkillIds()).toEqual(SKILLS);
    for (const s of SKILLS) {
      const def = getEMRDefinition(s);
      const fields = getEMRFields(s);
      expect(getEMRRule(s), s).toBeDefined();
      // 기록 요소 이름은 원본 정의 표기 그대로, 개수·순서 일치
      expect(fields.map((f) => f.label), s).toEqual(def.fields);
      expect(getEMRSource(s).originalText.length, s).toBeGreaterThan(0);
      expect(getEMRSource(s).checklistItemId).toBe(def.checklistItemId);
    }
  });
  it('실습별 기록 요소 수(현재 데이터 집계)', () => {
    const n = Object.fromEntries(SKILLS.map((s) => [s, getEMRFields(s).length]));
    expect(n).toEqual({ oral: 9, im: 10, 'sc-bst': 12, sc: 12, id: 11, iv: 12, transfusion: 8 });
  });
  it('기록 요소 ID는 emr:<skill>:<fieldId> 형식이고 고유', () => {
    const ids = SKILLS.flatMap((s) => getEMRFields(s).map((f) => f.itemId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(parseEmrItemId('emr:sc-bst:insulin-dose')).toEqual({ skillId: 'sc-bst', fieldId: 'insulin-dose' });
    expect(parseEmrItemId('im:25')).toBeNull();
  });
  it('실습별 차이: 피내주사는 용량 없음, 피부반응결과·결과 둘 다 보존 / 피하주사 단독도 혈당·인슐린 항목 보존', () => {
    const id = getEMRFields('id').map((f) => f.label);
    expect(id).not.toContain('용량');
    expect(id).toContain('피부반응결과: 양성 혹은 음성');
    expect(id).toContain('결과');
    expect(getEMRFields('sc').map((f) => f.fieldId)).toEqual(expect.arrayContaining(['glucose-result', 'insulin-dose']));
    expect(getEMRFields('iv').map((f) => f.label)).toEqual(expect.arrayContaining(['바늘 크기', '주입속도', '투여목적']));
    // 수혈은 투약 기록 양식으로 합치지 않는다
    expect(getEMRFields('transfusion').map((f) => f.label)).not.toContain('약명');
  });
});

describe('기록 항목 암기(C) 결과 행', () => {
  const full = (s: string) => getEMRDefinition(s).fields.join(', ');
  it('시나리오 A: 근육주사에서 주사부위·서명을 빠뜨리면 그 두 요소만 누락(emr_field_missing)', () => {
    const answer = '대상자명, 약명, 용량, 경로, 시간, 필요시 투약목적, 대상자의 반응, 투약 못한 이유';
    const { grade, rows } = emrRecallRows('im', answer, 'strict_semantic');
    expect(grade.status).toBe('partial');
    const missing = rows.filter((r) => r.status === 'missing').map((r) => r.itemId);
    expect(missing.sort()).toEqual([emrItemId('im', 'injection-site'), emrItemId('im', 'signature')].sort());
    for (const r of rows.filter((x) => x.status === 'missing')) expect(types(r)).toEqual(['emr_field_missing']);
    expect(rows.every((r) => r.userAnswer === answer)).toBe(true);
  });
  it('7개 실습 원문 항목 전체 → 모든 행 정답', () => {
    for (const s of SKILLS) {
      const { rows } = emrRecallRows(s, full(s), 'strict_semantic');
      expect(rows.every((r) => r.status === 'correct'), s).toBe(true);
    }
  });
  it('유사 표현 인정(환자 이름·약물명·투여경로·투여부위·미투약 사유), 순서 무관, 같은 항목 반복은 한 번', () => {
    const { rows } = emrRecallRows('im', '미투약 사유\n환자 이름, 환자 이름\n약물명 / 투여량 / 투여경로 / 투약시간 / 간호사 서명 / 필요시 투약 목적 / 투여부위 / 환자 반응', 'strict_semantic');
    expect(rows.filter((r) => r.status !== 'correct').map((r) => r.number)).toEqual([]);
    expect(rows.length).toBe(10);
  });
  it('항목 암기 시험은 조건부 항목도 평가(strict) / 개념 모드는 조건부를 해당 없음으로', () => {
    const answer = '대상자명, 약명, 용량, 경로, 시간, 서명, 주사부위, 대상자의 반응';
    expect(row(emrRecallRows('im', answer, 'strict_semantic').rows, 'im', 'not-given-reason').status).toBe('missing');
    expect(row(emrRecallRows('im', answer, 'concept').rows, 'im', 'not-given-reason').status).toBe('not_applicable');
  });
  it('빈 답안 → 모든 행 미응답(오류 분류 없음)', () => {
    const { rows } = emrRecallRows('oral', '  ', 'strict_semantic');
    expect(rows.every((r) => r.status === 'unanswered' && types(r).length === 0)).toBe(true);
  });
  it('피내주사: 결과를 한 번만 써도(피부반응결과 표현) 중복 감점 없이 두 요소가 같은 답에 맞을 수 있다', () => {
    const { rows } = emrRecallRows('id', '대상자명, 약명, 경로, 시간, 서명, 피부반응결과, 필요시 투약목적, 주사부위, 대상자의 반응, 투약못한 이유', 'strict_semantic');
    expect(row(rows, 'id', 'skin-test-result').status).toBe('correct');
    // 원문 '결과'는 따로 있는 요소. 같은 단어가 들어 있어 맞은 것으로 본다(중복 감점·중복 가점 판단은 하지 않음)
    expect(row(rows, 'id', 'reading-result').status).toBe('correct');
  });
});

describe('사례 데이터', () => {
  it('스키마 검증 통과, 7개 실습에 사례 1개씩', () => {
    const parsed = EMRScenarioFileSchema.parse(file);
    expect(new Set(parsed.scenarios.map((s) => s.scenarioId)).size).toBe(parsed.scenarios.length);
    for (const s of SKILLS) expect(getEMRScenarios(s).length, s).toBe(1);
  });
  it('검토 완료(verified) 사례는 없다. 수혈은 자료 확인 필요(자동 채점 안 함), 나머지는 추상 연습 사례', () => {
    expect(getEMRScenarios().some((s) => s.reviewStatus === 'verified')).toBe(false);
    expect(getEMRScenario('transfusion-review-1')!.reviewStatus).toBe('needs_review');
    for (const s of getEMRScenarios().filter((x) => x.skillId !== 'transfusion')) expect(s.reviewStatus, s.scenarioId).toBe('abstract_practice');
  });
  it('기대 기록값의 fieldId는 모두 그 실습 채점 규칙의 기록 요소', () => {
    for (const s of getEMRScenarios()) {
      const ids = new Set(getEMRFields(s.skillId).map((f) => f.fieldId));
      for (const k of Object.keys(s.expectedRecordValues)) expect(ids.has(k), `${s.scenarioId}:${k}`).toBe(true);
    }
  });
  it('조건이 적용되는 비조건부 기록 요소는 사례에 기대값이 있다', () => {
    for (const s of getEMRScenarios()) {
      for (const f of getEMRFields(s.skillId)) {
        const applies = !f.conditionKey || s.applicableConditions[f.conditionKey] === true;
        if (applies) expect(s.expectedRecordValues[f.fieldId], `${s.scenarioId}:${f.fieldId}`).toBeDefined();
      }
    }
  });
  it('약물명은 추상 이름(실제 약물 처방값 아님), 인슐린은 처방값이며 혈당으로 계산하지 않음', () => {
    for (const s of getEMRScenarios().filter((x) => x.reviewStatus === 'abstract_practice')) {
      const drug = s.expectedRecordValues.drug;
      expect(drug && 'display' in drug ? drug.display : '', s.scenarioId).toMatch(/^(약물|인슐린|수액)[A-Z]$/);
    }
    expect(getEMRScenario('sc-bst-practice-1')!.medicationOrder.join(' ')).toContain('혈당 수치로 정한 값 아님');
  });
  it('참고 기록(referenceNote)을 그대로 쓰면 자동 채점 사례는 모두 정답(사례 값과 참고 기록이 일치)', () => {
    for (const s of getEMRScenarios().filter(isScenarioGradable)) {
      const { grade, rows } = emrCaseRows(s, s.referenceNote, 'strict_semantic');
      expect(grade!.status, `${s.scenarioId}: ${grade!.feedback.join(' | ')}`).toBe('correct');
      expect(rows.filter((r) => r.status === 'incorrect' || r.status === 'missing').length, s.scenarioId).toBe(0);
    }
  });
  it('수혈 사례: 수혈 후 활력징후는 아직 관찰 전이라 요구하지 않는다', () => {
    const t = getEMRScenario('transfusion-review-1')!;
    expect(t.observationEvents.some((e) => e.phase === 'after')).toBe(false);
    expect(t.expectedRecordValues['vital-signs']!.display).toContain('수혈 후는 아직 관찰 전');
  });
});

describe('사례 기반 기록(D) 결과 행', () => {
  const iv = getEMRScenario('iv-practice-1')!;
  const good = iv.referenceNote;
  it('시나리오 B: 주입속도를 사례와 다르게 쓰면 실제 기록값 오류', () => {
    const { rows } = emrCaseRows(iv, good.replace('100mL/hr', '80mL/hr'), 'strict_semantic');
    const r = row(rows, 'iv', 'infusion-rate');
    expect(r.status).toBe('incorrect');
    expect(types(r)).toContain('emr_value_wrong');
  });
  it('시나리오 B: 투여 경로를 사례와 다르게 쓰면 경로 오류', () => {
    const { rows } = emrCaseRows(iv, good.replace('정맥(IV) 천자', '근육주사(IM)'), 'strict_semantic');
    const r = row(rows, 'iv', 'route');
    expect(r.status).toBe('incorrect');
    expect(types(r)).toEqual(expect.arrayContaining(['emr_value_wrong', 'emr_route_wrong']));
  });
  it('항목 이름만 쓰고 실제 값이 없으면 기록한 것으로 보지 않는다(누락, 점수 없음)', () => {
    const im = getEMRScenario('im-practice-1')!;
    const { rows } = emrCaseRows(im, '홍길동, 약물A 50mg, IM, 09:00, 주사부위, 특이 반응 없음, 김간호 서명', 'strict_semantic');
    const r = row(rows, 'im', 'injection-site');
    expect(r.status).toBe('missing');
    expect(r.feedback.join(' ')).toContain('항목 이름만');
  });
  it('예정 시각과 실제 투약 시각 구분: 처방 예정 09:00만 쓰면 시간 오류', () => {
    const oral = getEMRScenario('oral-practice-1')!;
    const { rows } = emrCaseRows(oral, oral.referenceNote.replace('09:10', '09:00'), 'strict_semantic');
    const r = row(rows, 'oral', 'time');
    expect(r.status).toBe('incorrect');
    expect(types(r)).toContain('emr_time_wrong');
  });
  it('하지 않은 행동·관찰되지 않은 반응을 기록하면 잘못 추가된 기록(emr_unconfirmed)', () => {
    const im = getEMRScenario('im-practice-1')!;
    const { rows } = emrCaseRows(im, `${im.referenceNote} 주사 후 마사지함. 통증 호소함.`, 'strict_semantic');
    const extra = rows.filter((r) => types(r).includes('emr_unconfirmed'));
    expect(extra.length).toBeGreaterThanOrEqual(2);
    expect(extra.every((r) => r.status === 'incorrect')).toBe(true);
  });
  it('조건부 기록: 해당 없는 조건(혈당 미측정)은 해당 없음, 실제 투약했는데 투약 못한 이유를 쓰면 조건부 기록 오류', () => {
    const sc = getEMRScenario('sc-practice-1')!;
    const ok = emrCaseRows(sc, sc.referenceNote, 'strict_semantic').rows;
    expect(row(ok, 'sc', 'glucose-result').status).toBe('not_applicable');
    expect(row(ok, 'sc', 'insulin-dose').status).toBe('not_applicable');
    const bad = emrCaseRows(sc, `${sc.referenceNote} 투약 못한 이유: 대상자 거부`, 'strict_semantic').rows;
    expect(types(row(bad, 'sc', 'not-given-reason'))).toContain('emr_conditional');
  });
  it('항목 암기 오류와 사례 기록값 오류는 오류 분류로 구분된다', () => {
    const recallTypes = new Set<ErrorType>(emrRecallRows('iv', '대상자명', 'strict_semantic').rows.flatMap(types));
    expect([...recallTypes]).toEqual(['emr_field_missing']);
    const caseTypes = new Set<ErrorType>(emrCaseRows(iv, good.replace('100mL/hr', '80mL/hr'), 'strict_semantic').rows.flatMap(types));
    expect(caseTypes.has('emr_value_wrong')).toBe(true);
  });
  it('자료 확인 필요 사례(수혈)는 자동 채점하지 않는다 — 정답 처리 없음', () => {
    const t = getEMRScenario('transfusion-review-1')!;
    const { grade, rows } = emrCaseRows(t, t.referenceNote, 'strict_semantic');
    expect(grade).toBeNull();
    expect(rows.some((r) => r.status === 'correct')).toBe(false);
    expect(rows.every((r) => r.status === 'ungraded' || r.status === 'not_applicable')).toBe(true);
  });
});

describe('EMR 모드(세션·finalize)', () => {
  function sessionOf<S>(mode: 'emr_cover' | 'emr_recall' | 'emr_case', skillId: string, extra: Parameters<typeof buildEmrSession>[0] extends infer O ? Partial<O> : never = {}) {
    return buildEmrSession({ skillId, mode, ...extra, seed: 7 }) as StudySession<S>;
  }
  it('레지스트리에 4개 EMR 모드가 등록되고 세션 영역은 emr', () => {
    for (const m of ['emr_reference', 'emr_cover', 'emr_recall', 'emr_case'] as const) expect(MODE_DEFINITIONS[m].mode).toBe(m);
    const s = sessionOf<EmrRecallState>('emr_recall', 'im');
    expect(s.domain).toBe('emr');
    expect(s.selectedItemIds).toEqual(getEMRFields('im').map((f) => f.itemId));
    expect(s.difficulty).toBe('exam');
    expect(s.gradingRuleVersion).toBe(getEMRRule('im')!.version);
  });
  it('공식 시간이 없으므로 자료 시간(source) 타이머는 쓰지 않는다', () => {
    const input = emrStartInput({ skillId: 'im', mode: 'emr_recall', timer: { kind: 'source', minutes: null, onExpire: 'auto_submit' } });
    expect(input.timer.kind).toBe('none');
  });
  it('C 제출 → 결과(domain emr) 저장 형식', () => {
    const s = sessionOf<EmrRecallState>('emr_recall', 'oral');
    const filled = { ...s, modeState: { text: '대상자명, 약명, 용량' } };
    const out = emrRecallFinalize(filled);
    const result = buildStudyResult(filled, out.rows, { id: newId('res'), orderMatters: false, gradingModeUsed: true });
    expect(result.domain).toBe('emr');
    expect(result.summary.evaluated).toBe(9);
    expect(result.summary.actionAccuracy).toBeCloseTo(3 / 9);
  });
  it('D: 같은 시드면 같은 사례, 사례 ID가 결과에 남는다', () => {
    const a = sessionOf<EmrCaseState>('emr_case', 'iv');
    const b = sessionOf<EmrCaseState>('emr_case', 'iv');
    expect(a.modeState.scenarioId).toBe('iv-practice-1');
    expect(b.modeState.scenarioId).toBe(a.modeState.scenarioId);
    const out = emrCaseFinalize({ ...a, modeState: { ...a.modeState, text: iv().referenceNote } });
    expect(out.scenarioId).toBe('iv-practice-1');
    expect(out.rows.every((r) => r.status === 'correct' || r.status === 'not_applicable')).toBe(true);
  });
  it('B: 자기평가는 selfRatings에 따로, 결과 행은 자동 채점 상태가 아니다. 기억 못한 항목만 다시', () => {
    let s = sessionOf<EmrCoverState>('emr_cover', 'im');
    const [a, b] = s.modeState.queue;
    s = emrCoverRate(s, a!, 'remembered');
    s = emrCoverRate(s, b!, 'forgot');
    const out = emrCoverFinalize(s);
    expect(out.rows.every((r) => r.judgedBy === 'self')).toBe(true);
    expect(out.rows.some((r) => r.status === 'correct')).toBe(false);
    expect(s.selfRatings[b!]).toBe('forgot');
    const again = emrCoverRestart(s, 'weak');
    expect(again.modeState.queue).toEqual([b]);
    expect(again.modeState.phase).toBe('recall');
    expect(again.selfRatings[b!]).toBe('forgot'); // 이전 평가 보존
  });
});

describe('실습별 EMR 비교', () => {
  it('경구투약·근육주사: 공통 항목 + 근육주사 특수 항목(주사부위)', () => {
    const rows = buildEMRComparison(['oral', 'im']);
    const site = rows.find((r) => r.fieldId === 'injection-site')!;
    expect(site.categories).toContain('specific');
    expect(site.cells.oral).toBeNull();
    expect(rows.find((r) => r.fieldId === 'drug')!.categories).toContain('common');
    expect(rows.find((r) => r.fieldId === 'not-given-reason')!.categories).toContain('conditional');
  });
  it('피내주사 포함 시 피부반응결과·결과 의미 중복 확인 필요 표시', () => {
    const rows = buildEMRComparison(['sc', 'id']);
    expect(rows.find((r) => r.fieldId === 'reading-result')!.categories).toContain('needs_check');
  });
  it('일반 투약과 수혈: 공통 항목 없음(강제로 합치지 않음)', () => {
    const rows = buildEMRComparison(['im', 'transfusion']);
    expect(rows.filter((r) => r.categories.includes('common')).length).toBe(0);
  });
  it('칸은 각 실습 원문 표기(필요 시/필요시 차이 보존)', () => {
    const rows = buildEMRComparison(['oral', 'im']);
    const prn = rows.find((r) => r.fieldId === 'prn-purpose')!;
    expect(prn.cells.oral).toContain('필요 시 투약목적');
    expect(prn.cells.im).toContain('필요시 투약목적');
  });
});

function iv() {
  return getEMRScenario('iv-practice-1')!;
}
