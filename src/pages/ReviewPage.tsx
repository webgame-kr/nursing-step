import { Badge } from '../components/common/Badge';
import { PageTitle, Panel } from '../components/common/Panel';
import {
  getAllSources,
  getHandwrittenAnnotations,
  getReviewIssues,
  getSourceDifferences,
} from '../repositories/database-repository';

export function ReviewPage() {
  const sources = getAllSources();
  return (
    <>
      <PageTitle title="검토 사항" description="자료가 없어 확인하지 못했거나, 교수·기관 기준 확인이 필요한 내용입니다. 임의로 보완하지 않았습니다." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`데이터베이스 검토 사항 ${getReviewIssues().length}개`} className="lg:col-span-2">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {getReviewIssues().map((r) => (
              <li key={r.id}>{r.text}</li>
            ))}
          </ol>
        </Panel>

        <Panel title="체크리스트와 수기 자료의 기준 차이" className="lg:col-span-2">
          <ul className="space-y-3 text-sm">
            {getSourceDifferences().map((d) => (
              <li key={d.key} className="border-t border-line pt-3 first:border-0 first:pt-0">
                <div className="flex flex-wrap gap-1">
                  {d.needsConfirmation && <Badge tone="warn">확인 필요</Badge>}
                  {d.clinicalSafetyRelevant && <Badge tone="danger">임상 안전 관련</Badge>}
                  <Badge>{d.kind === 'different_standard' ? '다른 기준' : d.kind === 'different_detail' ? '세부 차이' : '용어 차이'}</Badge>
                </div>
                <p className="mt-1">{d.summary}</p>
                <p className="mt-1 text-xs text-muted">
                  체크리스트 {d.checklistItemIds.join(', ')} · 수기 {d.writtenTopicIds.join(', ')} — {d.usage}
                </p>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="필기 메모 (인쇄 원문에 합치지 않음)">
          <ul className="space-y-1 text-sm">
            {getHandwrittenAnnotations().map((a) => (
              <li key={`${a.skillId}-${a.item}`}>
                <span className="font-mono text-xs text-muted">
                  {a.skillId}:{a.item}
                </span>{' '}
                "{a.text}"
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={`원본 사진 ${sources.length}장`} aside={<Badge tone="warn">사진 대조 미완료</Badge>}>
          <p className="mb-2 text-xs text-muted">사진 파일이 제공되지 않아 JSON 구조 검증만 했습니다. 파일 이름과 페이지 기록만 있습니다.</p>
          <ul className="max-h-64 space-y-0.5 overflow-y-auto font-mono text-xs">
            {sources.map((s) => (
              <li key={s.image} className="flex justify-between gap-2">
                <span className="truncate">{s.image}</span>
                <span className="shrink-0">
                  p.{s.page}
                  {s.pageNumberStatus === 'inferred_from_sequence' ? ' 추정' : ''}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
