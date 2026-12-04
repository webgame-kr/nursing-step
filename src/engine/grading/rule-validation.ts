import type { RuleBody } from '../../schemas/grading-rule.schema';
import { dataset } from '../../data';
import type { ValidationIssue } from '../../data/validation/format';
import { aliasRefs, compileExpression } from './alias-matcher';
import { gradeWithRule, ruleHasContent } from './checklist-grader';
import { parseConditionRef } from './conditional-rules';
import { compactText } from './normalization';
import { UNIT_DIMENSIONS } from './numeric-parser';
import {
  aliasFileOf,
  aliasRegistry,
  conditionDefinitions,
  getAllWrittenRules,
  getChecklistRule,
  getChecklistRuleFile,
  getEMRRule,
  ruleLoadIssues,
  writtenRuleFiles,
} from './rule-store';
import { getGradingModes } from './modes';
import { gradeWrittenAnswer } from './written-grader';

/**
 * 채점 규칙 검증. 규칙이 원문에 근거하는지, 서로 맞물리는지, 원문 자체를 정답으로 채점하는지 확인한다.
 * 실패는 [파일] 대상: 메시지 형식으로 돌려준다.
 */

/** 근거 원문 확인. "…"로 나눈 조각이 모두 원문에 있어야 한다. */
export function excerptInSource(excerpt: string, source: string): boolean {
  const src = compactText(source);
  return excerpt
    .split(/…|\.\.\./)
    .map((part) => compactText(part))
    .filter(Boolean)
    .every((part) => src.includes(part));
}

function checkBody(file: string, target: string, rule: RuleBody, source: string, extraAllowedConditions: string[] = [], isList = false): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (message: string) => issues.push({ file, target, message });

  const all = [...rule.requiredConcepts, ...rule.optionalConcepts];
  const ids = new Set<string>();
  for (const c of all) {
    if (ids.has(c.id)) add(`개념 ID 중복: ${c.id}`);
    ids.add(c.id);
  }
  for (const c of rule.requiredConcepts) if (!c.required) add(`${c.id}: requiredConcepts 안의 개념은 required=true여야 함`);
  for (const c of rule.optionalConcepts) if (c.required) add(`${c.id}: optionalConcepts 안의 개념은 required=false여야 함`);

  const declared = new Set(rule.conditionalRules.map((d) => d.conditionKey));
  for (const d of rule.conditionalRules) {
    if (!conditionDefinitions.has(d.conditionKey)) add(`정의되지 않은 조건 키: ${d.conditionKey}`);
    if (!excerptInSource(d.sourceExcerpt, source)) add(`조건 ${d.conditionKey}: 근거 원문이 원문에 없음 — "${d.sourceExcerpt}"`);
  }
  const checkCond = (where: string, ref?: string) => {
    if (!ref) return;
    const [key] = parseConditionRef(ref);
    if (!declared.has(key) && !extraAllowedConditions.includes(key)) add(`${where}: appliesWhen "${ref}"이(가) conditionalRules에 선언되지 않음`);
  };

  const exprs: Array<[string, string]> = [];
  for (const c of all) {
    checkCond(c.id, c.appliesWhen);
    if (!excerptInSource(c.sourceExcerpt, source)) add(`${c.id}: 근거 원문이 원문에 없음 — "${c.sourceExcerpt}"`);
    for (const e of c.acceptedExpressions) exprs.push([c.id, e]);
  }
  for (const n of rule.numericRules) {
    checkCond(n.id, n.appliesWhen);
    if (!(n.unit in UNIT_DIMENSIONS)) add(`${n.id}: 알 수 없는 단위 ${n.unit}`);
    if (!excerptInSource(n.sourceExcerpt, source)) add(`${n.id}: 근거 원문이 원문에 없음 — "${n.sourceExcerpt}"`);
    for (const e of n.contextExpressions) exprs.push([n.id, e]);
  }
  for (const k of rule.contradictions) {
    checkCond(k.id, k.appliesWhen);
    if (!excerptInSource(k.sourceExcerpt, source)) add(`${k.id}: 근거 원문이 원문에 없음 — "${k.sourceExcerpt}"`);
    for (const e of [...k.expressions, ...(k.contextExpressions ?? [])]) exprs.push([k.id, e]);
  }
  for (const r of rule.relationshipRules) {
    checkCond(r.id, r.appliesWhen);
    if (!excerptInSource(r.sourceExcerpt, source)) add(`${r.id}: 근거 원문이 원문에 없음 — "${r.sourceExcerpt}"`);
    for (const e of [...r.subjectExpressions, ...r.objectExpressions, ...(r.forbiddenObjectExpressions ?? [])]) exprs.push([r.id, e]);
  }
  for (const g of rule.alternativeGroups) {
    if (!excerptInSource(g.sourceExcerpt, source)) add(`${g.id}: 근거 원문이 원문에 없음 — "${g.sourceExcerpt}"`);
    for (const id of g.conceptIds) {
      const c = rule.optionalConcepts.find((x) => x.id === id);
      if (!c) add(`${g.id}: 묶음의 개념 ${id}은(는) optionalConcepts에 있어야 함`);
    }
  }
  for (const [owner, e] of exprs) {
    for (const ref of aliasRefs(e)) if (!aliasRegistry.has(ref)) add(`${owner}: 없는 별칭 {${ref}} — "${e}"`);
    try {
      compileExpression(e, aliasRegistry);
    } catch (err) {
      add(`${owner}: 표현을 해석할 수 없음 — "${e}" (${(err as Error).message})`);
    }
  }

  const hasCritical =
    rule.requiredConcepts.some((c) => c.critical) || rule.numericRules.some((n) => n.critical) || rule.alternativeGroups.some((g) => g.critical);
  // 나열형은 항목들이 대등하므로 핵심 개념 대신 listPolicy가 판정한다
  if (rule.status !== 'clinical_hold' && !hasCritical && !isList) add('핵심(critical) 개념·수치·묶음이 하나도 없음');
  if (rule.status !== 'clinical_hold' && !ruleHasContent(rule)) add('채점할 내용이 없는 빈 규칙');
  return issues;
}

/** 원문 자체를 세 모드 모두에서 정답으로 채점하는지 */
function selfCheck(file: string, target: string, kind: 'checklist' | 'written', rule: RuleBody, source: string): ValidationIssue[] {
  if (rule.status === 'clinical_hold') return [];
  const issues: ValidationIssue[] = [];
  for (const mode of getGradingModes()) {
    const r = gradeWithRule(kind, target, rule, source, source, mode, {});
    if (r.status !== 'correct') {
      issues.push({
        file,
        target,
        message: `원문을 ${mode} 모드로 채점하면 ${r.status} — ${[...r.missingConcepts.map((c) => `누락 ${c.id}`), ...r.contradictionErrors.map((c) => `반대 ${c.ruleId}`), ...r.numericErrors.map((n) => `수치 ${n.ruleId}:${n.outcome}`), ...r.uncertainReasons].join(', ')}`,
      });
    }
  }
  return issues;
}

export interface GradingValidationReport {
  issues: ValidationIssue[];
  checklistRules: number;
  writtenRules: number;
  emrRules: number;
}

export function validateGradingRules(): GradingValidationReport {
  const issues: ValidationIssue[] = [...ruleLoadIssues];
  let checklistRules = 0;

  for (const [id, group] of aliasRegistry) {
    for (const other of group.distinctFrom ?? []) {
      if (!aliasRegistry.has(other)) issues.push({ file: aliasFileOf.get(id) ?? 'src/data/aliases', target: id, message: `distinctFrom의 별칭 ${other}이(가) 없음` });
    }
  }

  for (const skill of dataset.skills) {
    for (const item of skill.checklist) {
      const rule = getChecklistRule(item.id);
      const file = getChecklistRuleFile(item.id) ?? `src/data/grading-rules/${skill.id}.json`;
      if (!rule) {
        issues.push({ file, target: item.id, message: '채점 규칙 없음' });
        continue;
      }
      checklistRules++;
      if (rule.itemCondition) {
        const [key] = parseConditionRef(rule.itemCondition);
        if (!conditionDefinitions.has(key)) issues.push({ file, target: item.id, message: `정의되지 않은 항목 조건: ${key}` });
      }
      const itemKey = rule.itemCondition ? [parseConditionRef(rule.itemCondition)[0]] : [];
      issues.push(...checkBody(file, item.id, rule, item.originalText, itemKey));
      issues.push(...selfCheck(file, item.id, 'checklist', rule, item.originalText));
    }
  }

  const writtenFile = writtenRuleFiles[0]?.file ?? 'src/data/grading-rules/written-exam';
  const topics = dataset.writtenExam?.topics ?? [];
  for (const topic of topics) {
    const rule = getAllWrittenRules().find((r) => r.topicId === topic.id);
    if (!rule) {
      issues.push({ file: writtenFile, target: topic.id, message: '수기 채점 규칙 없음' });
      continue;
    }
    const held = topic.gradingStatus === 'hold_for_clinical_review';
    if (held && rule.status !== 'clinical_hold') issues.push({ file: writtenFile, target: topic.id, message: '임상 안전 검토 보류 주제인데 규칙 상태가 clinical_hold가 아님' });
    if (!held && rule.status === 'clinical_hold') issues.push({ file: writtenFile, target: topic.id, message: '보류 주제가 아닌데 clinical_hold' });
    issues.push(...checkBody(writtenFile, topic.id, rule, topic.originalText, [], rule.questionKind === 'list' || rule.questionKind === 'calculation'));
    if (rule.status !== 'clinical_hold') {
      for (const mode of getGradingModes()) {
        const r = gradeWrittenAnswer(topic.id, topic.originalText, mode);
        if (r.status !== 'correct') {
          issues.push({ file: writtenFile, target: topic.id, message: `원문을 ${mode} 모드로 채점하면 ${r.status} — ${[...r.missingConcepts.map((c) => `누락 ${c.id}`), ...r.contradictionErrors.map((c) => `반대 ${c.ruleId}`), ...r.numericErrors.map((n) => `수치 ${n.ruleId}:${n.outcome}`)].join(', ')}` });
        }
      }
    }
    if (rule.questionKind === 'list' && !rule.listPolicy) issues.push({ file: writtenFile, target: topic.id, message: '나열형에는 listPolicy가 필요함' });
    if (rule.questionKind === 'calculation' && !rule.calculation) issues.push({ file: writtenFile, target: topic.id, message: '계산형에는 calculation이 필요함' });
  }
  for (const r of getAllWrittenRules()) {
    if (!topics.some((t) => t.id === r.topicId)) issues.push({ file: writtenFile, target: r.topicId, message: '없는 수기 주제' });
  }

  let emrRules = 0;
  for (const skill of dataset.skills) {
    const def = dataset.emr.get(skill.id);
    const rule = getEMRRule(skill.id);
    const file = `src/data/grading-rules/emr/${skill.id}.json`;
    if (!def) continue;
    if (!rule) {
      issues.push({ file, target: skill.id, message: 'EMR 채점 규칙 없음' });
      continue;
    }
    emrRules++;
    const labels = def.fieldRules.map((f) => f.label);
    for (const f of rule.fields) {
      const src = def.fieldRules.find((x) => x.label === f.sourceLabel);
      if (!src) issues.push({ file, target: f.fieldId, message: `원본 EMR 항목에 없는 이름: ${f.sourceLabel}` });
      if (src && src.conditional !== (f.conditionKey !== undefined)) issues.push({ file, target: f.fieldId, message: '원본의 conditional 여부와 conditionKey 유무가 다름' });
      if (f.conditionKey && !conditionDefinitions.has(f.conditionKey)) issues.push({ file, target: f.fieldId, message: `정의되지 않은 조건 키: ${f.conditionKey}` });
      for (const e of f.extraExpressions) {
        try {
          compileExpression(e, aliasRegistry);
        } catch (err) {
          issues.push({ file, target: f.fieldId, message: `표현을 해석할 수 없음 — "${e}" (${(err as Error).message})` });
        }
      }
    }
    for (const l of labels) if (!rule.fields.some((f) => f.sourceLabel === l)) issues.push({ file, target: skill.id, message: `원본 EMR 항목 "${l}"의 규칙 없음` });
  }

  return { issues, checklistRules, writtenRules: getAllWrittenRules().length, emrRules };
}
