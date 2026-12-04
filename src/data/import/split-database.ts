import type { RawDatabase } from '../../types';

/**
 * 원본 DB를 정규화 파일로 나눈다. 순수 함수다(파일을 쓰지 않음).
 * 원칙: 값은 하나도 바꾸지 않는다. 같은 데이터를 두 파일에 넣지 않는다.
 * 분리 후 연결을 위해 emr·rubric 파일에만 skillId를 붙인다.
 */

export interface SplitFile {
  /** src/data/ 기준 경로 */
  path: string;
  /** 원본에서 어느 부분인지 (JSON Pointer) */
  rawPointer: string;
  content: unknown;
}

export const RAW_PATH = 'data/raw/nursing_step_database.json';
export const MANIFEST_PATH = 'metadata/import-manifest.json';

export function splitDatabase(raw: RawDatabase): SplitFile[] {
  const files: SplitFile[] = [];

  raw.skills.forEach((skill, index) => {
    const { emr, rubric, ...core } = skill;
    files.push({ path: `skills/${skill.id}.json`, rawPointer: `/skills/${index} (emr, rubric 제외)`, content: core });
    files.push({ path: `emr/${skill.id}.json`, rawPointer: `/skills/${index}/emr`, content: { skillId: skill.id, ...emr } });
    files.push({ path: `rubrics/${skill.id}.json`, rawPointer: `/skills/${index}/rubric`, content: { skillId: skill.id, ...rubric } });
  });

  files.push({ path: 'written-exam/written-exam.json', rawPointer: '/writtenExam', content: raw.writtenExam });
  files.push({ path: 'sources/sources.json', rawPointer: '/sources', content: raw.sources });
  files.push({ path: 'metadata/review-issues.json', rawPointer: '/reviewIssues', content: raw.reviewIssues });
  files.push({
    path: 'metadata/handwritten-annotations.json',
    rawPointer: '/handwrittenAnnotations',
    content: raw.handwrittenAnnotations,
  });
  files.push({
    path: 'metadata/database.json',
    rawPointer: '/{schemaVersion, project, language, sourcePolicy, settings, validation}',
    content: {
      schemaVersion: raw.schemaVersion,
      project: raw.project,
      language: raw.language,
      sourcePolicy: raw.sourcePolicy,
      settings: raw.settings,
      validation: raw.validation,
    },
  });
  return files;
}

export function buildManifest(raw: RawDatabase, rawSha256: string, files: SplitFile[]) {
  return {
    rawPath: RAW_PATH,
    rawSha256,
    schemaVersion: raw.schemaVersion,
    skillOrder: raw.skills.map((s) => s.id),
    files: files.map((f) => ({ path: f.path, rawPointer: f.rawPointer })),
  };
}
