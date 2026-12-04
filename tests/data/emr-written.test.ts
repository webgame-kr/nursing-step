import { isAutoGradingEnabled, readinessOf } from '../../src/domain/grading/status';
import {
  DataNotFoundError,
  getAllSkills,
  getAllWrittenTopics,
  getChecklistItem,
  getEMRDefinition,
  getEMRExamView,
  getGradingStatusSummary,
  getRelatedRecords,
  getSourceDifferences,
  getWrittenTopicMeta,
  getWrittenTopicsByCategory,
  getWrittenTopicsBySkill,
} from '../../src/repositories/database-repository';
import { WRITTEN_CATEGORY_ORDER } from '../../src/domain/written-exam/categories';

/** 수기 및 EMR 검증 테스트 */

describe('EMR', () => {
  it('정의 7개, 각각 원본 체크리스트 항목에 연결', () => {
    const skills = getAllSkills();
    expect(skills.map((s) => getEMRDefinition(s.id).checklistItemId)).toEqual([
      'oral:19',
      'im:25',
      'sc-bst:36',
      'sc:20',
      'id:29',
      'iv:39',
      'transfusion:27',
    ]);
    for (const s of skills) expect(getChecklistItem(getEMRDefinition(s.id).checklistItemId)?.type).toBe('emr_record');
  });

  it('실습별 차이를 하나의 양식으로 합치지 않았다', () => {
    expect(getEMRDefinition('id').fields).not.toContain('용량');
    expect(getEMRDefinition('id').fields).toContain('피부반응결과: 양성 혹은 음성');
    expect(getEMRDefinition('iv').fields).toEqual(expect.arrayContaining(['바늘 크기', '주입속도']));
    expect(getEMRDefinition('transfusion').fields).toEqual([
      '혈액제제의 종류',
      '혈액형',
      'irradiation 유무',
      '수혈 양',
      '주입 시작시간',
      '주입속도',
      '수혈 전·중·후 활력징후',
      '수혈 부작용 발생 유무',
    ]);
    expect(getEMRDefinition('sc').fields).toEqual(expect.arrayContaining(['혈당측정결과', '인슐린 투여량']));
  });

  it('시험용 보기에는 기록 항목 목록·개수·별칭이 없다', () => {
    for (const s of getAllSkills()) {
      const view = getEMRExamView(s.id);
      expect(Object.keys(view).sort()).toEqual(['checklistItemId', 'inputMode', 'skillId']);
      expect(JSON.stringify(view)).not.toContain('대상자명');
    }
  });

  it('혈당 기록지·인슐린 주사부위 기록지·수액백 라벨·필름드레싱이 EMR과 구분되어 연결된다', () => {
    expect(getRelatedRecords('sc-bst').map((r) => [r.itemId, r.kind])).toEqual([
      ['sc-bst:15', 'glucose_record_sheet'],
      ['sc-bst:32', 'insulin_site_record_sheet'],
      ['sc-bst:36', 'emr'],
    ]);
    expect(getRelatedRecords('iv').map((r) => r.kind)).toEqual(['infusion_bag_label', 'film_dressing_record', 'emr']);
  });

  it('EMR 별칭은 모두 검토 필요 초안이다', () => {
    for (const s of getAllSkills()) expect(getEMRDefinition(s.id).fieldRules.every((f) => f.status === 'draft_aliases_review_required')).toBe(true);
  });

  it('없는 실습의 EMR은 DataNotFoundError', () => {
    expect(() => getEMRDefinition('nope')).toThrow(DataNotFoundError);
  });
});

describe('수기 자료', () => {
  it('28개 주제 전부가 정확히 하나의 카테고리에 들어간다', () => {
    const all = getAllWrittenTopics();
    expect(all).toHaveLength(28);
    const byCategory = WRITTEN_CATEGORY_ORDER.flatMap((c) => getWrittenTopicsByCategory(c).map((t) => t.id));
    expect([...byCategory].sort()).toEqual(all.map((t) => t.id).sort());
  });

  it('국소투약 7개 주제가 빠지지 않는다(연결된 실습이 없어도)', () => {
    const topical = getWrittenTopicsByCategory('topical');
    expect(topical.map((t) => t.id)).toEqual(['eye', 'nasal', 'ear', 'nebulizer', 'vaginal', 'rectal', 'powder']);
    expect(topical.every((t) => t.relatedSkillIds.length === 0)).toBe(true);
  });

  it('실습별 수기 주제는 writtenTopicIds 순서', () => {
    expect(getWrittenTopicsBySkill('iv').map((t) => t.id)).toEqual(['rights6', 'iv-sites', 'iv-rate', 'iv-complications', 'stopcock']);
  });

  it('분당 방울 수는 계산형 문제로 분류된다', () => {
    expect(getWrittenTopicMeta('iv-rate')?.questionType).toBe('calculation');
  });

  it('연습 문제는 공식 기출이 아니라고 표시되어 있다', () => {
    expect(getAllWrittenTopics().every((t) => t.practicePromptStatus === 'generated_from_source_not_official_question')).toBe(true);
  });

  it('5 rights(체크리스트)와 6원칙(수기)을 합치지 않고 차이로 기록한다', () => {
    const d = getSourceDifferences().find((x) => x.key === 'five-rights-vs-six-rights')!;
    expect(d.kind).toBe('different_standard');
    expect(getChecklistItem('oral:2')?.originalText).toContain('5 rights');
    expect(getAllWrittenTopics().find((t) => t.id === 'rights6')?.originalText).toBe('정확한 대상자, 약물, 용량, 경로, 시간, 기록');
  });
});

describe('채점 상태', () => {
  it('체크리스트: 초안 37, 미작성 169 / 수기: 미작성 25, 임상 보류 3', () => {
    const g = getGradingStatusSummary();
    expect(g.checklist.draft).toBe(37);
    expect(g.checklist.not_authored).toBe(169);
    expect(g.written.not_authored).toBe(25);
    expect(g.written.clinical_hold).toBe(3);
  });

  it('수혈반응 3개 주제는 임상 보류 상태를 유지한다', () => {
    const held = getAllWrittenTopics().filter((t) => readinessOf(t.gradingStatus) === 'clinical_hold');
    expect(held.map((t) => t.id)).toEqual(['transfusion-hemolytic', 'transfusion-febrile', 'transfusion-allergic']);
  });

  it('검증되지 않은 규칙은 자동 채점이 꺼져 있다(초안·미작성·보류·빈 규칙)', () => {
    expect(getGradingStatusSummary().autoGradingEnabled).toBe(0);
    for (const s of getAllSkills()) for (const c of s.checklist) expect(isAutoGradingEnabled(c.grading)).toBe(false);
    expect(isAutoGradingEnabled({ status: 'validated', requiredConcepts: [], numericConstraints: [], contradictions: [] })).toBe(false);
    expect(
      isAutoGradingEnabled({ status: 'hold_for_clinical_review', requiredConcepts: [{ label: 'x', acceptedExpressions: ['x'] }], numericConstraints: [], contradictions: [] }),
    ).toBe(false);
  });
});
