import type { Dataset } from '../index';

/**
 * 정규화 파일을 원본 모양으로 다시 합친다. 원본 보존 확인(재결합 = 원본)에만 쓴다.
 * split-database.ts와 정확히 반대로 동작해야 한다.
 */
export function recombine(ds: Dataset): unknown {
  const stripSkillId = <T extends { skillId: string }>(o: T | undefined) => {
    if (!o) return undefined;
    const { skillId: _skillId, ...rest } = o;
    return rest;
  };
  return {
    ...(ds.metadata ? { schemaVersion: ds.metadata.schemaVersion, project: ds.metadata.project, language: ds.metadata.language } : {}),
    sourcePolicy: ds.metadata?.sourcePolicy,
    sources: ds.sources,
    skills: ds.skills.map((s) => ({ ...s, emr: stripSkillId(ds.emr.get(s.id)), rubric: stripSkillId(ds.rubrics.get(s.id)) })),
    writtenExam: ds.writtenExam,
    handwrittenAnnotations: ds.handwrittenAnnotations,
    reviewIssues: ds.reviewIssues,
    settings: ds.metadata?.settings,
    validation: ds.metadata?.validation,
  };
}
