import { dataset, datasetLoadIssues, type Dataset } from '../../src/data';
import { formatIssue } from '../../src/data/validation/format';
import { validateDataset } from '../../src/data/validation/validate-database';
import { ChecklistItemSchema } from '../../src/schemas/raw-database.schema';
import { getValidationReport } from '../../src/repositories/database-repository';

/** 구조·참조 무결성 테스트. 정상 데이터는 통과하고, 망가뜨린 데이터는 정확한 위치를 짚어야 한다. */

describe('현재 데이터', () => {
  it('스키마 오류가 없다', () => {
    expect(datasetLoadIssues.map(formatIssue)).toEqual([]);
  });
  it('관계·참조 오류가 없다', () => {
    expect(validateDataset(dataset).map(formatIssue)).toEqual([]);
  });
  it('회귀 기준값과 실제 집계가 모두 같다', () => {
    const report = getValidationReport();
    expect(report.baseline.filter((b) => !b.ok)).toEqual([]);
    expect(report.ok).toBe(true);
  });
});

/** 데이터셋을 깊게 복사해 일부만 망가뜨린다(원본 dataset은 건드리지 않음). */
function broken(mutate: (d: Dataset) => void): string[] {
  const copy = structuredClone(dataset);
  mutate(copy);
  return validateDataset(copy).map(formatIssue);
}

const oral = (d: Dataset) => d.skills.find((s) => s.id === 'oral')!;

describe('망가뜨린 데이터를 잡아낸다', () => {
  it('실습 ID 중복', () => {
    const issues = broken((d) => d.skills.push(structuredClone(oral(d))));
    expect(issues.some((m) => m.includes('[src/data/skills/oral.json] oral: 실습 ID 중복'))).toBe(true);
  });

  it('체크리스트 ID 중복 → 파일과 항목 ID를 표시', () => {
    const issues = broken((d) => {
      oral(d).checklist[1]!.id = 'oral:1';
    });
    expect(issues).toContain('[src/data/skills/oral.json] oral:1: 체크리스트 ID 중복');
  });

  it('수행 순서가 바뀜', () => {
    const issues = broken((d) => {
      const c = oral(d).checklist;
      [c[2], c[3]] = [c[3]!, c[2]!];
    });
    expect(issues.some((m) => m.includes('수행 순서가 끊기거나 섞임'))).toBe(true);
  });

  it('행이 삭제됨', () => {
    const issues = broken((d) => {
      oral(d).checklist.splice(5, 1);
    });
    expect(issues.some((m) => m.includes('실제 행 수 28 ≠ actualChecklistRowCount 29'))).toBe(true);
  });

  it('EMR이 없는 항목을 가리킴', () => {
    const issues = broken((d) => {
      d.emr.get('iv')!.checklistItemId = 'iv:99';
    });
    expect(issues).toContain('[src/data/emr/iv.json] iv:99: 체크리스트에 없는 항목을 가리킴');
  });

  it('PO2가 없는 항목을 가리킴', () => {
    const issues = broken((d) => {
      d.rubrics.get('im')!.PO2.checklistItemIds.push('im:77');
    });
    expect(issues).toContain('[src/data/rubrics/im.json] im:77: PO2가 체크리스트에 없는 항목을 가리킴');
  });

  it('writtenTopicIds가 없는 주제를 가리킴', () => {
    const issues = broken((d) => {
      oral(d).writtenTopicIds.push('no-such-topic');
    });
    expect(issues).toContain('[src/data/skills/oral.json] oral: writtenTopicIds의 no-such-topic가 수기 자료에 없음');
  });

  it('relatedSkillIds가 없는 실습을 가리킴', () => {
    const issues = broken((d) => {
      d.writtenExam!.topics[0]!.relatedSkillIds.push('ghost');
    });
    expect(issues).toContain('[src/data/written-exam/written-exam.json] rights6: relatedSkillIds의 ghost가 실습에 없음');
  });

  it('출처 이미지가 sources에 없음', () => {
    const issues = broken((d) => {
      oral(d).checklist[0]!.source.image = 'missing.webp';
    });
    expect(issues.some((m) => m.startsWith('[src/data/skills/oral.json] oral:1: 출처 이미지 missing.webp'))).toBe(true);
  });

  it('PO1만 있고 PO5가 없음', () => {
    const issues = broken((d) => {
      d.rubrics.get('oral')!.PO5 = null;
    });
    expect(issues).toContain('[src/data/rubrics/oral.json] oral: PO1과 PO5 중 하나만 있음');
  });

  it('하위 개념이 원문에 없는 이름을 씀', () => {
    const issues = broken((d) => {
      d.annotations.subconcepts[0]!.subconcepts[0]!.label = '없는 부위';
    });
    expect(issues.some((m) => m.includes('im:10/dorsogluteal'))).toBe(true);
  });

  it('수기 주제의 카테고리 누락', () => {
    const issues = broken((d) => {
      d.annotations.writtenTopicMeta = d.annotations.writtenTopicMeta.filter((m) => m.topicId !== 'eye');
    });
    expect(issues).toContain('[src/data/annotations/written-topics.json] eye: 카테고리 지정이 0개(정확히 1개여야 함)');
  });
});

describe('스키마(자료형) 검사', () => {
  const sample = dataset.skills[0]!.checklist[0]!;
  it('번호를 숫자로 쓰면 실패', () => {
    expect(ChecklistItemSchema.safeParse({ ...sample, number: 1 }).success).toBe(false);
  });
  it('원문이 비면 실패', () => {
    expect(ChecklistItemSchema.safeParse({ ...sample, originalText: '' }).success).toBe(false);
  });
  it('모르는 필드가 생기면 실패', () => {
    expect(ChecklistItemSchema.safeParse({ ...sample, extra: true }).success).toBe(false);
  });
  it('필수 필드가 빠지면 실패', () => {
    const { source: _source, ...rest } = sample;
    expect(ChecklistItemSchema.safeParse(rest).success).toBe(false);
  });
});
