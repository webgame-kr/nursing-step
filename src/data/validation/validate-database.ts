import { mainNumberOf } from '../../domain/checklist/numbering';
import type { Dataset } from '../index';
import baseline from '../metadata/regression-baseline.json';
import type { ValidationIssue } from './format';
import type { DatabaseSummary } from './summary';

/**
 * 정규화 데이터의 관계·순서·참조를 검사한다. 스키마(모양) 검사는 데이터를 읽을 때 이미 했다.
 * 문제를 고치지 않고 보고만 한다. 오류를 없애려고 데이터나 기대값을 바꾸지 않는다.
 */

const skillFile = (ds: Dataset, skillId: string) => `src/data/skills/${ds.skillFileKeys.get(skillId) ?? skillId}.json`;
const WRITTEN = 'src/data/written-exam/written-exam.json';
const ANN = 'src/data/annotations';

export function validateDataset(ds: Dataset): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (file: string, target: string, message: string) => issues.push({ file, target, message });

  const sourceByImage = new Map(ds.sources.map((s) => [s.image, s]));
  const skillIds = new Set<string>();
  const itemById = new Map<string, { skillId: string; type: string; originalText: string }>();
  const topics = ds.writtenExam?.topics ?? [];
  const topicIds = new Set(topics.map((t) => t.id));

  const checkSource = (file: string, target: string, ref: { image: string; page: number }) => {
    const src = sourceByImage.get(ref.image);
    if (!src) add(file, target, `출처 이미지 ${ref.image}가 sources 목록에 없음`);
    else if (src.page !== ref.page) add(file, target, `출처 페이지 ${ref.page}가 sources의 ${src.page}와 다름`);
  };

  // ── 출처 목록
  const imageSeen = new Set<string>();
  for (const s of ds.sources) {
    if (imageSeen.has(s.image)) add('src/data/sources/sources.json', s.image, '출처 이미지 중복');
    imageSeen.add(s.image);
  }

  // ── 실습·체크리스트
  for (const skill of ds.skills) {
    const file = skillFile(ds, skill.id);
    if (skillIds.has(skill.id)) add(file, skill.id, '실습 ID 중복');
    skillIds.add(skill.id);
    if (ds.skillFileKeys.get(skill.id) !== skill.id) add(file, skill.id, '파일 이름과 실습 id가 다름');

    if (skill.checklist.length !== skill.actualChecklistRowCount) {
      add(file, skill.id, `실제 행 수 ${skill.checklist.length} ≠ actualChecklistRowCount ${skill.actualChecklistRowCount}`);
    }
    for (const img of skill.sourceImages) if (!sourceByImage.has(img)) add(file, skill.id, `sourceImages의 ${img}가 sources에 없음`);

    const orders = skill.checklist.map((c) => c.order);
    orders.forEach((o, i) => {
      if (o !== i + 1) add(file, skill.checklist[i]!.id, `수행 순서가 끊기거나 섞임: ${i + 1}번째 행의 order가 ${o}`);
    });
    if (new Set(orders).size !== orders.length) add(file, skill.id, '수행 순서(order) 중복');

    const mains = [...new Set(skill.checklist.map((c) => mainNumberOf(c.number)))];
    const expectedMains = Array.from({ length: skill.numberedMainItemCount }, (_, i) => i + 1);
    if (mains.join(',') !== expectedMains.join(',')) {
      add(file, skill.id, `기본 번호가 1~${skill.numberedMainItemCount}로 순서대로 이어지지 않음 (${mains.join(',')})`);
    }

    const numbers = new Set<string>();
    for (const item of skill.checklist) {
      if (itemById.has(item.id)) add(file, item.id, '체크리스트 ID 중복');
      itemById.set(item.id, { skillId: skill.id, type: item.type, originalText: item.originalText });
      if (item.id !== `${skill.id}:${item.number}`) add(file, item.id, `ID가 "${skill.id}:${item.number}" 형식이 아님`);
      if (numbers.has(item.number)) add(file, item.id, `원본 번호 ${item.number} 중복`);
      numbers.add(item.number);
      if (Number.isNaN(mainNumberOf(item.number))) add(file, item.id, `원본 번호 ${item.number}를 읽을 수 없음`);
      checkSource(file, item.id, item.source);
      if (!skill.sourceImages.includes(item.source.image)) add(file, item.id, `출처 ${item.source.image}가 실습 sourceImages에 없음`);
      if (Boolean(item.branchGroup) !== Boolean(item.branchActivation)) add(file, item.id, 'branchGroup과 branchActivation이 짝이 맞지 않음');
    }

    // EMR
    const emr = ds.emr.get(skill.id);
    const emrFile = `src/data/emr/${skill.id}.json`;
    const emrItems = skill.checklist.filter((c) => c.type === 'emr_record');
    if (!emr) add(emrFile, skill.id, 'EMR 정의 파일 없음');
    else {
      const target = skill.checklist.find((c) => c.id === emr.checklistItemId);
      if (!target) add(emrFile, emr.checklistItemId, '체크리스트에 없는 항목을 가리킴');
      else if (target.type !== 'emr_record') add(emrFile, emr.checklistItemId, `EMR 항목의 유형이 emr_record가 아님(${target.type})`);
      if (emrItems.length !== 1 || emrItems[0]?.id !== emr.checklistItemId) {
        add(file, skill.id, `emr_record 항목(${emrItems.map((c) => c.id).join(', ')})과 EMR 정의(${emr.checklistItemId})가 맞지 않음`);
      }
      const labels = emr.fieldRules.map((f) => f.label);
      if (labels.join('|') !== emr.fields.join('|')) add(emrFile, skill.id, 'fields와 fieldRules의 항목 이름·순서가 다름');
    }

    // 평가표
    const rubric = ds.rubrics.get(skill.id);
    const rubricFile = `src/data/rubrics/${skill.id}.json`;
    if (!rubric) add(rubricFile, skill.id, '평가표 파일 없음');
    else {
      for (const id of rubric.PO2.checklistItemIds) {
        if (!skill.checklist.some((c) => c.id === id)) add(rubricFile, id, 'PO2가 체크리스트에 없는 항목을 가리킴');
      }
      const missing = skill.checklist.filter((c) => !rubric.PO2.checklistItemIds.includes(c.id));
      if (missing.length) add(rubricFile, skill.id, `PO2에 빠진 체크리스트 항목: ${missing.map((c) => c.id).join(', ')}`);
      if ((rubric.PO1 === null) !== (rubric.PO5 === null)) add(rubricFile, skill.id, 'PO1과 PO5 중 하나만 있음');
      for (const r of [...(rubric.PO1 ?? []), ...(rubric.PO5 ?? [])]) checkSource(rubricFile, r.id, r.source);
    }

    for (const id of skill.writtenTopicIds) if (!topicIds.has(id)) add(file, skill.id, `writtenTopicIds의 ${id}가 수기 자료에 없음`);
  }

  for (const key of ds.emr.keys()) if (!skillIds.has(key)) add(`src/data/emr/${key}.json`, key, '없는 실습의 EMR 정의');
  for (const key of ds.rubrics.keys()) if (!skillIds.has(key)) add(`src/data/rubrics/${key}.json`, key, '없는 실습의 평가표');

  // ── 수기 자료
  if (!ds.writtenExam) add(WRITTEN, '(root)', '수기 자료를 읽지 못함');
  const topicSeen = new Set<string>();
  for (const t of topics) {
    if (topicSeen.has(t.id)) add(WRITTEN, t.id, '수기 주제 ID 중복');
    topicSeen.add(t.id);
    checkSource(WRITTEN, t.id, t.source);
    for (const sid of t.relatedSkillIds) if (!skillIds.has(sid)) add(WRITTEN, t.id, `relatedSkillIds의 ${sid}가 실습에 없음`);
  }

  // ── 필기 메모
  for (const [i, a] of ds.handwrittenAnnotations.entries()) {
    const f = 'src/data/metadata/handwritten-annotations.json';
    if (!itemById.has(`${a.skillId}:${a.item}`)) add(f, `#${i}`, `${a.skillId}:${a.item} 항목이 없음`);
    if (!sourceByImage.has(a.source)) add(f, `#${i}`, `출처 ${a.source}가 sources에 없음`);
  }

  // ── 학습 메타데이터(annotations)
  const ann = ds.annotations;
  const itemIn = (skillId: string, itemId: string) => itemById.get(itemId)?.skillId === skillId;
  for (const sa of ann.skillAreas) {
    if (!skillIds.has(sa.skillId)) add(`${ANN}/skill-areas.json`, sa.skillId, '없는 실습');
    for (const area of sa.areas) {
      for (const id of area.itemIds) if (!itemIn(sa.skillId, id)) add(`${ANN}/skill-areas.json`, `${sa.skillId}/${area.key}`, `${id}가 이 실습 항목이 아님`);
    }
  }
  for (const b of ann.branchScenarios) {
    const skill = ds.skills.find((s) => s.id === b.skillId);
    if (!skill?.checklist.some((c) => c.branchGroup === b.branchGroup)) {
      add(`${ANN}/branch-scenarios.json`, b.branchGroup, '원본에 없는 분기 그룹');
    }
  }
  for (const s of ds.skills) {
    for (const g of new Set(s.checklist.flatMap((c) => (c.branchGroup ? [c.branchGroup] : [])))) {
      if (!ann.branchScenarios.some((b) => b.skillId === s.id && b.branchGroup === g)) {
        add(`${ANN}/branch-scenarios.json`, g, '원본 분기 그룹에 대한 설정이 없음');
      }
    }
  }
  for (const sc of ann.subconcepts) {
    const parent = itemById.get(sc.parentItemId);
    if (!parent) add(`${ANN}/subconcepts.json`, sc.parentItemId, '없는 항목');
    else {
      for (const sub of sc.subconcepts) {
        if (!parent.originalText.includes(`${sub.marker} ${sub.label}`)) {
          add(`${ANN}/subconcepts.json`, `${sc.parentItemId}/${sub.key}`, `원문에 "${sub.marker} ${sub.label}"가 없음`);
        }
      }
    }
  }
  for (const r of ann.relatedRecords) {
    if (!itemIn(r.skillId, r.itemId)) add(`${ANN}/related-records.json`, r.itemId, `${r.skillId}의 항목이 아님`);
    if (ds.emr.get(r.skillId)?.checklistItemId !== r.linkedEmrItemId) {
      add(`${ANN}/related-records.json`, r.itemId, `linkedEmrItemId ${r.linkedEmrItemId}가 이 실습의 EMR 항목이 아님`);
    }
  }
  for (const s of ann.injectionSites.skills) {
    const F = `${ANN}/injection-sites.json`;
    for (const id of s.itemIds) if (!itemIn(s.skillId, id)) add(F, id, `${s.skillId}의 항목이 아님`);
    for (const q of Object.values(s.summary)) {
      if (!itemIn(s.skillId, q.itemId)) add(F, q.itemId, `${s.skillId}의 항목이 아님`);
      else if (!(itemById.get(q.itemId)?.originalText ?? '').includes(q.quote)) add(F, q.itemId, `인용 "${q.quote}"가 원문에 없음`);
    }
    for (const t of s.writtenTopicIds) if (!topicIds.has(t)) add(F, t, '없는 수기 주제');
  }
  for (const ri of ann.riScale) for (const id of ri.referencedByItemIds) if (!itemIn(ri.skillId, id)) add(`${ANN}/ri-scale.json`, id, `${ri.skillId}의 항목이 아님`);
  const metaTopicIds = ann.writtenTopicMeta.map((m) => m.topicId);
  for (const id of metaTopicIds) if (!topicIds.has(id)) add(`${ANN}/written-topics.json`, id, '없는 수기 주제');
  for (const id of topicIds) {
    const n = metaTopicIds.filter((m) => m === id).length;
    if (n !== 1) add(`${ANN}/written-topics.json`, id, `카테고리 지정이 ${n}개(정확히 1개여야 함)`);
  }
  for (const c of ann.calculationTemplates) {
    if (c.topicId && !topicIds.has(c.topicId)) add(`${ANN}/calculation-templates.json`, c.key, `없는 수기 주제 ${c.topicId}`);
    for (const id of c.relatedItemIds) if (!itemById.has(id)) add(`${ANN}/calculation-templates.json`, c.key, `없는 항목 ${id}`);
  }
  for (const d of ann.sourceDifferences) {
    for (const id of d.checklistItemIds) if (!itemById.has(id)) add(`${ANN}/source-differences.json`, d.key, `없는 항목 ${id}`);
    for (const id of d.writtenTopicIds) if (!topicIds.has(id)) add(`${ANN}/source-differences.json`, d.key, `없는 수기 주제 ${id}`);
  }
  for (const s of ds.skills) {
    const meta = ann.skillMeta.filter((m) => m.skillId === s.id);
    if (meta.length !== 1) add(`${ANN}/skill-meta.json`, s.id, `실습 메타가 ${meta.length}개(정확히 1개여야 함)`);
    else if ((meta[0]!.durationStatus === 'not_in_source') !== (s.durationMinutes === null)) {
      add(`${ANN}/skill-meta.json`, s.id, 'durationStatus와 durationMinutes(null 여부)가 맞지 않음');
    }
  }

  // ── manifest
  if (!ds.manifest) add('src/data/metadata/import-manifest.json', '(root)', 'manifest를 읽지 못함');
  else for (const id of ds.manifest.skillOrder) if (!skillIds.has(id)) add('src/data/metadata/import-manifest.json', id, 'skillOrder의 실습 파일이 없음');

  return issues;
}

export interface BaselineComparison {
  label: string;
  expected: number | string;
  actual: number | string;
  ok: boolean;
}

/** 실제 집계값과 회귀 기준값 비교. 기준값이 다르면 데이터를 고치지 말고 원인을 확인한다. */
export function compareWithBaseline(summary: DatabaseSummary): BaselineComparison[] {
  const rows: BaselineComparison[] = [];
  const push = (label: string, expected: number | string, actual: number | string | undefined) =>
    rows.push({ label, expected, actual: actual ?? '(없음)', ok: expected === actual });

  push('schemaVersion', baseline.schemaVersion, summary.schemaVersion ?? undefined);
  for (const [k, v] of Object.entries(baseline.counts)) push(k, v, summary.counts[k as keyof DatabaseSummary['counts']]);
  for (const [k, v] of Object.entries(baseline.rowsBySkill)) push(`rows:${k}`, v, summary.rowsBySkill[k]);
  for (const [k, v] of Object.entries(baseline.lastMainNumberBySkill)) push(`lastMainNumber:${k}`, v, summary.lastMainNumberBySkill[k]);
  for (const [k, v] of Object.entries(baseline.emrItemBySkill)) push(`emr:${k}`, v, summary.emrItemBySkill[k]);
  push('clinicalHoldTopicIds', [...baseline.clinicalHoldTopicIds].sort().join(','), [...summary.clinicalHoldTopicIds].sort().join(','));
  return rows;
}
