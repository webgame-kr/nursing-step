import type { ZodTypeAny, z } from 'zod';
import {
  BranchScenariosFileSchema,
  CalculationTemplatesFileSchema,
  DatabaseMetadataFileSchema,
  HandwrittenAnnotationsFileSchema,
  InjectionSitesFileSchema,
  ImportManifestSchema,
  NormalizedEMRFileSchema,
  NormalizedRubricFileSchema,
  RelatedRecordsFileSchema,
  ReviewIssuesFileSchema,
  RIScaleFileSchema,
  SkillAreasFileSchema,
  SkillMetaFileSchema,
  SourceDifferencesFileSchema,
  SourcesFileSchema,
  SubconceptsFileSchema,
  WrittenTopicMetaFileSchema,
} from '../schemas/normalized.schema';
import { SkillCoreSchema, WrittenExamSchema } from '../schemas/raw-database.schema';
import type { EMRDefinition, Skill, SkillRubric } from '../types';
import { zodToIssues, type ValidationIssue } from './validation/format';

import branchScenarios from './annotations/branch-scenarios.json';
import calculationTemplates from './annotations/calculation-templates.json';
import injectionSites from './annotations/injection-sites.json';
import relatedRecords from './annotations/related-records.json';
import riScale from './annotations/ri-scale.json';
import skillAreas from './annotations/skill-areas.json';
import skillMeta from './annotations/skill-meta.json';
import sourceDifferences from './annotations/source-differences.json';
import subconcepts from './annotations/subconcepts.json';
import writtenTopicMeta from './annotations/written-topics.json';
import databaseMetadata from './metadata/database.json';
import handwrittenAnnotations from './metadata/handwritten-annotations.json';
import importManifest from './metadata/import-manifest.json';
import reviewIssues from './metadata/review-issues.json';
import sources from './sources/sources.json';
import writtenExam from './written-exam/written-exam.json';

/**
 * 모든 화면과 스크립트가 쓰는 정규화 데이터 묶음.
 * 실습·EMR·평가표는 폴더의 파일을 자동으로 읽으므로, 새 실습을 추가할 때 이 파일을 고치지 않아도 된다.
 * 스키마를 통과하지 못한 파일은 빼고, 어느 파일이 왜 실패했는지 loadIssues에 남긴다(앱이 멈추지 않게).
 */

const skillModules = import.meta.glob<unknown>('./skills/*.json', { eager: true, import: 'default' });
const emrModules = import.meta.glob<unknown>('./emr/*.json', { eager: true, import: 'default' });
const rubricModules = import.meta.glob<unknown>('./rubrics/*.json', { eager: true, import: 'default' });

const loadIssues: ValidationIssue[] = [];

function parse<S extends ZodTypeAny>(file: string, schema: S, data: unknown): z.infer<S> | null {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  loadIssues.push(...zodToIssues(file, result.error, data));
  return null;
}

function parseFolder<S extends ZodTypeAny>(modules: Record<string, unknown>, schema: S): Map<string, z.infer<S>> {
  const out = new Map<string, z.infer<S>>();
  for (const [path, data] of Object.entries(modules)) {
    const file = `src/data/${path.replace(/^\.\//, '')}`;
    const key = path.replace(/^.*\/(.+)\.json$/, '$1');
    const parsed = parse(file, schema, data);
    if (parsed) out.set(key, parsed);
  }
  return out;
}

const manifest = parse('src/data/metadata/import-manifest.json', ImportManifestSchema, importManifest);
const skillFiles = parseFolder(skillModules, SkillCoreSchema);
const emrFiles = parseFolder(emrModules, NormalizedEMRFileSchema);
const rubricFiles = parseFolder(rubricModules, NormalizedRubricFileSchema);

// 원본 순서(manifest.skillOrder)를 따르고, manifest에 없는 새 파일은 뒤에 붙인 뒤 문제로 기록한다.
const order = manifest?.skillOrder ?? [];
for (const key of skillFiles.keys()) {
  if (!order.includes(key)) {
    loadIssues.push({ file: `src/data/skills/${key}.json`, target: key, message: 'import-manifest.json의 skillOrder에 없는 실습 파일' });
  }
}
const orderedKeys = [...order.filter((k) => skillFiles.has(k)), ...[...skillFiles.keys()].filter((k) => !order.includes(k))];

export interface Dataset {
  skills: Skill[];
  emr: Map<string, EMRDefinition>;
  rubrics: Map<string, SkillRubric>;
  /** 파일 이름(키)과 내용 속 id가 다를 때 찾기 위한 원래 파일 키 */
  skillFileKeys: Map<string, string>;
  writtenExam: z.infer<typeof WrittenExamSchema> | null;
  sources: z.infer<typeof SourcesFileSchema>;
  reviewIssues: string[];
  handwrittenAnnotations: z.infer<typeof HandwrittenAnnotationsFileSchema>;
  metadata: z.infer<typeof DatabaseMetadataFileSchema> | null;
  manifest: z.infer<typeof ImportManifestSchema> | null;
  annotations: {
    skillAreas: z.infer<typeof SkillAreasFileSchema>;
    branchScenarios: z.infer<typeof BranchScenariosFileSchema>;
    subconcepts: z.infer<typeof SubconceptsFileSchema>;
    relatedRecords: z.infer<typeof RelatedRecordsFileSchema>;
    riScale: z.infer<typeof RIScaleFileSchema>;
    writtenTopicMeta: z.infer<typeof WrittenTopicMetaFileSchema>;
    calculationTemplates: z.infer<typeof CalculationTemplatesFileSchema>;
    sourceDifferences: z.infer<typeof SourceDifferencesFileSchema>;
    skillMeta: z.infer<typeof SkillMetaFileSchema>;
    injectionSites: z.infer<typeof InjectionSitesFileSchema>;
  };
}

const annotationsDir = 'src/data/annotations';

export const dataset: Dataset = {
  skills: orderedKeys.map((k) => skillFiles.get(k)!),
  skillFileKeys: new Map(orderedKeys.map((k) => [skillFiles.get(k)!.id, k])),
  emr: new Map([...emrFiles.values()].map((e) => [e.skillId, e])),
  rubrics: new Map([...rubricFiles.values()].map((r) => [r.skillId, r])),
  writtenExam: parse('src/data/written-exam/written-exam.json', WrittenExamSchema, writtenExam),
  sources: parse('src/data/sources/sources.json', SourcesFileSchema, sources) ?? [],
  reviewIssues: parse('src/data/metadata/review-issues.json', ReviewIssuesFileSchema, reviewIssues) ?? [],
  handwrittenAnnotations:
    parse('src/data/metadata/handwritten-annotations.json', HandwrittenAnnotationsFileSchema, handwrittenAnnotations) ?? [],
  metadata: parse('src/data/metadata/database.json', DatabaseMetadataFileSchema, databaseMetadata),
  manifest,
  annotations: {
    skillAreas: parse(`${annotationsDir}/skill-areas.json`, SkillAreasFileSchema, skillAreas) ?? [],
    branchScenarios: parse(`${annotationsDir}/branch-scenarios.json`, BranchScenariosFileSchema, branchScenarios) ?? [],
    subconcepts: parse(`${annotationsDir}/subconcepts.json`, SubconceptsFileSchema, subconcepts) ?? [],
    relatedRecords: parse(`${annotationsDir}/related-records.json`, RelatedRecordsFileSchema, relatedRecords) ?? [],
    riScale: parse(`${annotationsDir}/ri-scale.json`, RIScaleFileSchema, riScale) ?? [],
    writtenTopicMeta: parse(`${annotationsDir}/written-topics.json`, WrittenTopicMetaFileSchema, writtenTopicMeta) ?? [],
    calculationTemplates:
      parse(`${annotationsDir}/calculation-templates.json`, CalculationTemplatesFileSchema, calculationTemplates) ?? [],
    sourceDifferences: parse(`${annotationsDir}/source-differences.json`, SourceDifferencesFileSchema, sourceDifferences) ?? [],
    skillMeta: parse(`${annotationsDir}/skill-meta.json`, SkillMetaFileSchema, skillMeta) ?? [],
    injectionSites: parse(`${annotationsDir}/injection-sites.json`, InjectionSitesFileSchema, injectionSites) ?? {
      skills: [],
      noSiteSkillIds: [],
      memos: [],
    },
  },
};

/** 파일을 읽으며 생긴 스키마 오류 */
export const datasetLoadIssues: readonly ValidationIssue[] = loadIssues;
