import {
  DataNotFoundError,
  getAllSkills,
  getBranchScenarios,
  getChecklist,
  getChecklistItem,
  getChecklistSection,
  getChecklistSections,
  getHandHygieneItems,
  getItemSubconcepts,
  getRIScale,
  getSkillAreas,
  getSkillById,
  getSkillMeta,
  getSkillRubric,
  getSourceReference,
  getWrittenTopicById,
} from '../../src/repositories/database-repository';

/** 실습별 검증 테스트 */

describe.each([
  ['oral', 29, 20],
  ['im', 25, 25],
  ['sc-bst', 36, 36],
  ['sc', 20, 20],
  ['id', 29, 29],
  ['iv', 39, 39],
  ['transfusion', 28, 27],
])('%s', (skillId, rows, lastMain) => {
  it(`${rows}개 행을 order 순서 그대로 돌려준다`, () => {
    const list = getChecklist(skillId);
    expect(list).toHaveLength(rows);
    expect(list.map((c) => c.order)).toEqual(Array.from({ length: rows }, (_, i) => i + 1));
  });
  it(`마지막 기본 번호는 ${lastMain}`, () => {
    expect(getSkillById(skillId)?.numberedMainItemCount).toBe(lastMain);
  });
});

describe('실습 7개', () => {
  it('원본 순서대로 나온다', () => {
    expect(getAllSkills().map((s) => s.id)).toEqual(['oral', 'im', 'sc-bst', 'sc', 'id', 'iv', 'transfusion']);
  });
});

describe('경구투약 분기', () => {
  it('알약·물약 분기는 전체 학습에서 모두 표시하고, 시험 적용은 미정이다', () => {
    const b = getBranchScenarios('oral');
    expect(b.map((x) => x.label)).toEqual(['알약', '물약']);
    expect(b.every((x) => x.studyDefault === 'show_all' && x.examActivation === 'undecided_requires_exam_instruction')).toBe(true);
    expect(getChecklist('oral').filter((c) => c.branchGroup)).toHaveLength(11);
  });
});

describe('근육주사 10번', () => {
  it('원문은 하나의 항목이고, 하위 개념 4개는 번호를 바꾸지 않는다', () => {
    const item = getChecklistItem('im:10')!;
    expect(item.number).toBe('10');
    const sub = getItemSubconcepts('im:10')!;
    expect(sub.officialItemCount).toBe(1);
    expect(sub.subconcepts.map((s) => s.label)).toEqual(['둔부의 배면 부위', '둔부의 복면 부위', '대퇴 부위', '삼각근 중앙 부위']);
    expect(getChecklist('im').filter((c) => c.number.startsWith('10'))).toHaveLength(1);
  });
});

describe('피하주사 및 간이 혈당측정', () => {
  it('구간: 혈당측정 1~15, 피하주사 16~36', () => {
    expect(getChecklistSections('sc-bst')).toEqual(['간이 혈당측정 검사', '피하주사']);
    expect(getChecklistSection('sc-bst', '간이 혈당측정 검사').map((c) => c.number)).toEqual(
      Array.from({ length: 15 }, (_, i) => String(i + 1)),
    );
    expect(getChecklistSection('sc-bst', '피하주사').map((c) => c.number)).toEqual(
      Array.from({ length: 21 }, (_, i) => String(i + 16)),
    );
  });
  it('R-I Scale 표는 자료에 없으므로 비어 있다', () => {
    const ri = getRIScale('sc-bst')!;
    expect(ri.tableStatus).toBe('not_provided_in_source');
    expect(ri.ranges).toEqual([]);
  });
  it('피하주사 단독(sc)은 별도 실습으로 남아 있고 제한 시간은 null', () => {
    expect(getSkillById('sc')?.durationMinutes).toBeNull();
    expect(getSkillMeta('sc')?.durationStatus).toBe('not_in_source');
  });
});

describe('피내주사', () => {
  it('PO1·PO5는 null 그대로다(다른 실습 평가표로 채우지 않음)', () => {
    const r = getSkillRubric('id');
    expect(r.PO1).toBeNull();
    expect(r.PO5).toBeNull();
    expect(r.PO2.checklistItemIds).toHaveLength(29);
  });
  it('28번 의양성 참고 절차는 조건부다', () => {
    expect(getChecklistItem('id:28')?.condition).toBe('의양성일 때 참고 절차 적용');
  });
  it('학습 영역 9개가 준비되어 있다', () => {
    expect(getSkillAreas('id')?.areas.map((a) => a.label)).toEqual([
      '약물 준비',
      '단계별 약물 희석',
      '대상자 확인',
      '주사 부위 선정',
      '피내주사 시행',
      '낭포 확인',
      '주사 부위 표시',
      '피부반응 판독',
      'EMR 기록',
    ]);
  });
});

describe('정맥주사', () => {
  it('제목은 확인 필요 상태다', () => {
    expect(getSkillMeta('iv')?.nameStatus).toBe('needs_confirmation');
  });
  it('학습 영역 13개', () => {
    expect(getSkillAreas('iv')?.areas).toHaveLength(13);
  });
});

describe('수혈', () => {
  it('2-1은 조건부 항목으로 2번과 3번 사이에 있다', () => {
    expect(getChecklist('transfusion').slice(1, 4).map((c) => c.number)).toEqual(['2', '2-1', '3']);
    expect(getChecklistItem('transfusion:2-1')?.condition).toBe('기관 지침에 따라 필요시');
  });
  it('의료인 2인 혈액 확인과 대상자 확인은 서로 다른 학습 요소다', () => {
    const areas = getSkillAreas('transfusion')!.areas;
    const blood = areas.find((a) => a.key === 'two-person-blood-check')!;
    const patient = areas.find((a) => a.key === 'patient-id')!;
    expect(blood.itemIds.filter((id) => patient.itemIds.includes(id))).toEqual([]);
  });
});

describe('손위생', () => {
  it('실습별 손위생을 손씻기·손소독으로 나눠 센다', () => {
    expect(getHandHygieneItems('oral').map((c) => c.number)).toEqual(['1', '6', '16', '18']);
    expect(getHandHygieneItems('oral', 'wash').map((c) => c.number)).toEqual(['1', '18']);
    expect(getHandHygieneItems('oral', 'rub').map((c) => c.number)).toEqual(['6', '16']);
  });
});

describe('없는 ID 접근', () => {
  it('단건 조회는 undefined', () => {
    expect(getSkillById('nope')).toBeUndefined();
    expect(getChecklistItem('oral:99')).toBeUndefined();
    expect(getWrittenTopicById('nope')).toBeUndefined();
    expect(getSourceReference('nope.webp')).toBeUndefined();
  });
  it('실습 ID로 목록을 구할 때는 DataNotFoundError', () => {
    expect(() => getChecklist('nope')).toThrow(DataNotFoundError);
    expect(() => getHandHygieneItems('nope')).toThrow(DataNotFoundError);
    expect(() => getSkillRubric('nope')).toThrow(DataNotFoundError);
  });
});
