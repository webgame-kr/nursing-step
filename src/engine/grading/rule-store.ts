import type { ZodType } from 'zod';
import {
  AliasFileSchema,
  ChecklistRuleFileSchema,
  ConditionsFileSchema,
  EMRRuleFileSchema,
  WrittenRuleFileSchema,
  type AliasGroup,
  type ChecklistGradingRule,
  type ConditionDefinition,
  type EMRRuleFile,
  type WrittenGradingRule,
} from '../../schemas/grading-rule.schema';
import { zodToIssues, type ValidationIssue } from '../../data/validation/format';

/**
 * 채점 규칙 저장소. 단일 관리 경로:
 * - src/data/aliases/*.json                       별칭 사전
 * - src/data/grading-rules/<skillId>.json         체크리스트 규칙(실습별)
 * - src/data/grading-rules/conditions/conditions.json  조건 키
 * - src/data/grading-rules/emr/<skillId>.json     EMR 규칙
 * - src/data/grading-rules/written-exam/*.json    수기 규칙
 */

const aliasModules = import.meta.glob('../../data/aliases/*.json', { eager: true, import: 'default' });
const checklistModules = import.meta.glob('../../data/grading-rules/*.json', { eager: true, import: 'default' });
const conditionModules = import.meta.glob('../../data/grading-rules/conditions/*.json', { eager: true, import: 'default' });
const emrModules = import.meta.glob('../../data/grading-rules/emr/*.json', { eager: true, import: 'default' });
const writtenModules = import.meta.glob('../../data/grading-rules/written-exam/*.json', { eager: true, import: 'default' });

export const ruleLoadIssues: ValidationIssue[] = [];

function displayPath(key: string): string {
  return key.replace(/^(\.\.\/)+/, 'src/');
}

function parseAll<T>(modules: Record<string, unknown>, schema: ZodType<T>): Array<{ file: string; data: T }> {
  const out: Array<{ file: string; data: T }> = [];
  for (const [key, raw] of Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) {
    const file = displayPath(key);
    const r = schema.safeParse(raw);
    if (r.success) out.push({ file, data: r.data });
    else ruleLoadIssues.push(...zodToIssues(file, r.error, raw));
  }
  return out;
}

const aliasFiles = parseAll(aliasModules, AliasFileSchema);
export const aliasRegistry: ReadonlyMap<string, AliasGroup> = (() => {
  const m = new Map<string, AliasGroup>();
  for (const { file, data } of aliasFiles) {
    for (const g of data.groups) {
      if (m.has(g.id)) ruleLoadIssues.push({ file, target: g.id, message: '별칭 ID 중복' });
      m.set(g.id, g);
    }
  }
  return m;
})();
export const aliasFileOf: ReadonlyMap<string, string> = new Map(aliasFiles.flatMap(({ file, data }) => data.groups.map((g) => [g.id, file] as const)));

export const checklistRuleFiles = parseAll(checklistModules, ChecklistRuleFileSchema);
const checklistRules = new Map<string, { rule: ChecklistGradingRule; file: string }>();
for (const { file, data } of checklistRuleFiles) {
  for (const rule of data.rules) {
    if (checklistRules.has(rule.itemId)) ruleLoadIssues.push({ file, target: rule.itemId, message: '같은 항목 규칙이 두 번 있음' });
    checklistRules.set(rule.itemId, { rule, file });
  }
}

export const conditionDefinitions: ReadonlyMap<string, ConditionDefinition> = new Map(
  parseAll(conditionModules, ConditionsFileSchema).flatMap(({ data }) => data.conditions.map((c) => [c.key, c] as const)),
);

export const emrRuleFiles = parseAll(emrModules, EMRRuleFileSchema);
const emrRules = new Map<string, EMRRuleFile>(emrRuleFiles.map(({ data }) => [data.skillId, data]));

export const writtenRuleFiles = parseAll(writtenModules, WrittenRuleFileSchema);
const writtenRules = new Map<string, { rule: WrittenGradingRule; file: string }>();
for (const { file, data } of writtenRuleFiles) {
  for (const rule of data.rules) {
    if (writtenRules.has(rule.topicId)) ruleLoadIssues.push({ file, target: rule.topicId, message: '같은 주제 규칙이 두 번 있음' });
    writtenRules.set(rule.topicId, { rule, file });
  }
}

export function getChecklistRule(itemId: string): ChecklistGradingRule | undefined {
  return checklistRules.get(itemId)?.rule;
}
export function getChecklistRuleFile(itemId: string): string | undefined {
  return checklistRules.get(itemId)?.file;
}
export function getAllChecklistRules(): ChecklistGradingRule[] {
  return [...checklistRules.values()].map((v) => v.rule);
}
export function getEMRRule(skillId: string): EMRRuleFile | undefined {
  return emrRules.get(skillId);
}
export function getWrittenRule(topicId: string): WrittenGradingRule | undefined {
  return writtenRules.get(topicId)?.rule;
}
export function getAllWrittenRules(): WrittenGradingRule[] {
  return [...writtenRules.values()].map((v) => v.rule);
}

/** 실습 체크리스트 규칙 파일의 버전(학습 기록에 남겨 규칙이 바뀐 뒤의 결과와 구분한다). 규칙 파일이 없으면 null */
export function getChecklistRuleSetVersion(skillId: string): string | null {
  return checklistRuleFiles.find(({ data }) => data.skillId === skillId)?.data.version ?? null;
}
