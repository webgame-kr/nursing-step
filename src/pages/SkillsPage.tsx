import { ArrowLeft, Droplets, FileText, GitBranch, HandMetal, TriangleAlert } from 'lucide-react';
import { hrefOf } from '../app/useHashRoute';
import { getGradingRuleCoverage } from '../engine/grading';
import { Badge } from '../components/common/Badge';
import { PageTitle, Panel } from '../components/common/Panel';
import { handHygieneKindOf } from '../domain/checklist/numbering';
import {
  getAllSkills,
  getBranchScenarios,
  getChecklist,
  getEMRDefinition,
  getHandHygieneItems,
  getHandwrittenAnnotations,
  getItemSubconcepts,
  getRelatedRecords,
  getSkillAreas,
  getSkillById,
  getSkillMeta,
  getSkillRubric,
  getSourceReference,
  getWrittenTopicsBySkill,
} from '../repositories/database-repository';
import type { ChecklistItem, Skill } from '../types';

function pagesOf(skill: Skill): string {
  const pages = skill.sourceImages.flatMap((img) => getSourceReference(img)?.page ?? []);
  const inferred = skill.sourceImages.some((img) => getSourceReference(img)?.pageNumberStatus === 'inferred_from_sequence');
  return `p.${Math.min(...pages)}–${Math.max(...pages)}${inferred ? ' (일부 추정)' : ''}`;
}

function duration(skill: Skill): string {
  return skill.durationMinutes === null ? '자료에 없음' : `${skill.durationMinutes}분`;
}

export function SkillsPage({ skillId }: { skillId?: string }) {
  if (skillId) {
    const skill = getSkillById(skillId);
    if (!skill) {
      return (
        <Panel>
          <p className="text-sm">
            "{skillId}" 실습을 찾을 수 없습니다. <a className="text-brand-600 underline" href={hrefOf({ page: 'skills' })}>목록으로</a>
          </p>
        </Panel>
      );
    }
    return <SkillDetail skill={skill} />;
  }

  const coverage = getGradingRuleCoverage().checklist;
  return (
    <>
      <PageTitle title="실습 체크리스트" description="실습을 선택하면 체크리스트 원문을 수행 순서대로 볼 수 있습니다." />
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-line bg-brand-50 text-left text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">실습</th>
              <th className="px-3 py-2 font-medium">제한 시간</th>
              <th className="px-3 py-2 text-right font-medium">행 수</th>
              <th className="px-3 py-2 font-medium">원본 페이지</th>
              <th className="px-3 py-2 font-medium">EMR</th>
              <th className="px-3 py-2 text-right font-medium">수기 연결</th>
              <th className="px-3 py-2 font-medium">채점 규칙</th>
            </tr>
          </thead>
          <tbody>
            {getAllSkills().map((s) => {
              const meta = getSkillMeta(s.id);
              const g = coverage.find((b) => b.id === s.id)!;
              return (
                <tr key={s.id} className="border-t border-line hover:bg-brand-50/50">
                  <td className="px-3 py-2">
                    <a className="font-medium text-brand-900 underline-offset-2 hover:underline" href={hrefOf({ page: 'skills', skillId: s.id })}>
                      {s.name}
                    </a>
                    {meta?.nameStatus === 'needs_confirmation' && (
                      <span className="ml-1">
                        <Badge tone="warn">명칭 확인 필요</Badge>
                      </span>
                    )}
                    <div className="font-mono text-xs text-muted">{s.id}</div>
                  </td>
                  <td className="px-3 py-2">{s.durationMinutes === null ? <Badge tone="warn">자료에 없음</Badge> : duration(s)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {s.checklist.length}
                    {s.numberedMainItemCount !== s.checklist.length && <div className="text-xs text-muted">기본 번호 {s.numberedMainItemCount}</div>}
                  </td>
                  <td className="px-3 py-2 text-xs">{pagesOf(s)}</td>
                  <td className="px-3 py-2">
                    <Badge tone="brand">등록 · {getEMRDefinition(s.id).checklistItemId}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.writtenTopicIds.length}개</td>
                  <td className="px-3 py-2 text-xs tabular-nums">
                    작성 {g.authored}/{g.total} · 검토 필요 {g.reviewRequired}
                    {g.notAuthored > 0 && <span className="text-danger-700"> · 미작성 {g.notAuthored}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ItemBadges({ item }: { item: ChecklistItem }) {
  const hh = handHygieneKindOf(item);
  const branch = item.branchGroup ? getBranchScenarios(item.id.split(':')[0]!).find((b) => b.branchGroup === item.branchGroup) : undefined;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {hh === 'wash' && (
        <Badge tone="brand">
          <Droplets size={11} /> 물·비누 손씻기
        </Badge>
      )}
      {hh === 'rub' && (
        <Badge tone="brand">
          <HandMetal size={11} /> 손소독제
        </Badge>
      )}
      {item.type === 'emr_record' && (
        <Badge tone="brand">
          <FileText size={11} /> EMR 기록 항목
        </Badge>
      )}
      {branch && (
        <Badge tone="warn" title="전체 원문 학습에서는 모두 표시. 시험 적용 방식은 미확인">
          <GitBranch size={11} /> 분기: {branch.label}
        </Badge>
      )}
      {item.condition && (
        <Badge tone="warn" title={item.condition}>
          <TriangleAlert size={11} /> 조건부: {item.condition}
        </Badge>
      )}
      {getItemSubconcepts(item.id) && <Badge>하위 개념 {getItemSubconcepts(item.id)!.subconcepts.length}개 연결 (평가 항목은 1개)</Badge>}
    </div>
  );
}

function SkillDetail({ skill }: { skill: Skill }) {
  const items = getChecklist(skill.id);
  const meta = getSkillMeta(skill.id);
  const rubric = getSkillRubric(skill.id);
  const areas = getSkillAreas(skill.id);
  const records = getRelatedRecords(skill.id).filter((r) => r.kind !== 'emr');
  const topics = getWrittenTopicsBySkill(skill.id);
  const notes = getHandwrittenAnnotations().filter((a) => a.skillId === skill.id);
  const wash = getHandHygieneItems(skill.id, 'wash').length;
  const rub = getHandHygieneItems(skill.id, 'rub').length;
  let lastSection: string | undefined;

  return (
    <>
      <a href={hrefOf({ page: 'skills' })} className="mb-3 inline-flex items-center gap-1 text-sm text-brand-600 hover:underline">
        <ArrowLeft size={14} /> 실습 목록
      </a>
      <PageTitle
        title={skill.name}
        description={
          <>
            {skill.checklist.length}개 행 · 기본 번호 1~{skill.numberedMainItemCount} · 제한 시간 {duration(skill)} · {pagesOf(skill)}
          </>
        }
      />
      {meta?.reviewNote && (
        <div className="mb-4 rounded-lg border border-warn-200 bg-warn-50 px-4 py-2 text-sm text-warn-700">{meta.reviewNote}</div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Panel title="체크리스트 원문 (수행 순서)" aside={<span className="text-xs text-muted">원문 그대로 · 요약 없음</span>}>
          <ol className="divide-y divide-line">
            {items.map((item) => {
              const header = item.section && item.section !== lastSection ? item.section : null;
              lastSection = item.section ?? lastSection;
              return (
                <li key={item.id} className="py-3">
                  {header && <div className="-mt-1 mb-3 rounded bg-brand-900 px-3 py-1.5 text-xs font-semibold text-white">구간: {header}</div>}
                  <div className="flex gap-3">
                    <div className="w-10 shrink-0 text-right font-mono text-sm font-semibold text-brand-700">{item.number}</div>
                    <div className="min-w-0 flex-1">
                      <p className="original-text text-sm leading-relaxed">{item.originalText}</p>
                      <ItemBadges item={item} />
                      <div className="mt-1 text-[11px] text-muted">
                        {item.id} · order {item.order} · p.{item.source.page}
                        {getSourceReference(item.source.image)?.pageNumberStatus === 'inferred_from_sequence' && ' (페이지 추정)'}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </Panel>

        <div className="space-y-4">
          <Panel title="데이터 연결">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">EMR</dt>
                <dd>등록 · {getEMRDefinition(skill.id).checklistItemId}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">손위생</dt>
                <dd>
                  손씻기 {wash} · 손소독 {rub}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">PO2</dt>
                <dd>{rubric.PO2.checklistItemIds.length}개 항목</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">PO1 · PO5</dt>
                <dd>{rubric.PO1 && rubric.PO5 ? `${rubric.PO1.length} · ${rubric.PO5.length}개` : <Badge tone="warn">자료 미제공</Badge>}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">배점 기준</dt>
                <dd className="text-right">0·1·2점 선택지만 확인 (세부 기준 미제공)</dd>
              </div>
            </dl>
            {records.length > 0 && (
              <div className="mt-3 border-t border-line pt-3 text-xs">
                <div className="mb-1 font-medium text-muted">EMR 외 기록</div>
                {records.map((r) => (
                  <div key={r.itemId}>
                    {r.label} <span className="font-mono text-muted">({r.itemId})</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title={`수기 학습 자료 ${topics.length}개`}>
            <ul className="space-y-1 text-sm">
              {topics.map((t) => (
                <li key={t.id}>
                  <a className="text-brand-700 hover:underline" href={hrefOf({ page: 'written', topicId: t.id })}>
                    {t.title}
                  </a>
                </li>
              ))}
            </ul>
          </Panel>

          {areas && (
            <Panel title="학습 영역 (분류 초안)">
              <ul className="space-y-1 text-xs">
                {areas.areas.map((a) => (
                  <li key={a.key} className="flex justify-between gap-2">
                    <span>{a.label}</span>
                    <span className="font-mono text-muted">{a.itemIds.map((id) => id.split(':')[1]).join(', ')}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {notes.length > 0 && (
            <Panel title="필기 메모 (인쇄 원문 아님)">
              <ul className="space-y-1 text-xs">
                {notes.map((n) => (
                  <li key={`${n.item}-${n.text}`}>
                    {n.item}번 옆: "{n.text}"
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {skill.notes.length > 0 && (
            <Panel title="자료 메모">
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted">
                {skill.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
