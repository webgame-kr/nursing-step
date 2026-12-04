import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { hrefOf } from '../app/useHashRoute';
import { Badge } from '../components/common/Badge';
import { PageTitle, Panel } from '../components/common/Panel';
import { READINESS_LABELS } from '../domain/grading/status';
import { getGradingRuleStatus } from '../engine/grading';
import { QUESTION_TYPE_LABELS, WRITTEN_CATEGORY_LABELS, WRITTEN_CATEGORY_ORDER } from '../domain/written-exam/categories';
import {
  getSkillById,
  getSourceReference,
  getWrittenTopicById,
  getWrittenTopicMeta,
  getWrittenTopicsByCategory,
} from '../repositories/database-repository';
import type { WrittenExamTopic } from '../types';

const isHeld = (t: WrittenExamTopic) => t.gradingStatus === 'hold_for_clinical_review';

export function WrittenPage({ topicId }: { topicId?: string }) {
  if (topicId) {
    const topic = getWrittenTopicById(topicId);
    if (!topic) {
      return (
        <Panel>
          <p className="text-sm">
            "{topicId}" 주제를 찾을 수 없습니다. <a className="text-brand-600 underline" href={hrefOf({ page: 'written' })}>목록으로</a>
          </p>
        </Panel>
      );
    }
    return <TopicDetail topic={topic} />;
  }

  return (
    <>
      <PageTitle
        title="수기 자료"
        description="자료집 74~77쪽 학습 내용 28개 주제입니다. 동료가 술기를 관찰해 매기는 체크리스트 평가와는 다른 필기·서술형 학습 자료입니다."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {WRITTEN_CATEGORY_ORDER.map((category) => {
          const topics = getWrittenTopicsByCategory(category);
          const held = topics.filter(isHeld);
          const normal = topics.filter((t) => !isHeld(t));
          return (
            <Panel key={category} title={WRITTEN_CATEGORY_LABELS[category]} aside={<span className="text-xs text-muted">{topics.length}개</span>}>
              <ul className="space-y-1">
                {normal.map((t) => (
                  <TopicRow key={t.id} topic={t} />
                ))}
              </ul>
              {held.length > 0 && (
                <div className="mt-3 rounded border border-danger-200 bg-danger-50 p-3">
                  <div className="mb-2 flex items-center gap-1 text-xs font-semibold text-danger-700">
                    <ShieldAlert size={14} /> 임상 안전 검토 보류 — 정답 학습 자료로 쓰지 않음
                  </div>
                  <ul className="space-y-1">
                    {held.map((t) => (
                      <TopicRow key={t.id} topic={t} />
                    ))}
                  </ul>
                </div>
              )}
            </Panel>
          );
        })}
      </div>
    </>
  );
}

function TopicRow({ topic }: { topic: WrittenExamTopic }) {
  const meta = getWrittenTopicMeta(topic.id);
  return (
    <li className="flex items-center justify-between gap-2 text-sm">
      <a className="min-w-0 text-brand-900 hover:underline" href={hrefOf({ page: 'written', topicId: topic.id })}>
        {topic.title}
      </a>
      <span className="flex shrink-0 gap-1">
        {meta && <Badge>{QUESTION_TYPE_LABELS[meta.questionType]}</Badge>}
        {topic.flags.length > 0 && <Badge tone="warn">확인 필요</Badge>}
      </span>
    </li>
  );
}

function TopicDetail({ topic }: { topic: WrittenExamTopic }) {
  const meta = getWrittenTopicMeta(topic.id);
  const source = getSourceReference(topic.source.image);
  const held = isHeld(topic);
  return (
    <>
      <a href={hrefOf({ page: 'written' })} className="mb-3 inline-flex items-center gap-1 text-sm text-brand-600 hover:underline">
        <ArrowLeft size={14} /> 수기 자료 목록
      </a>
      <PageTitle title={topic.title} description={meta ? `${WRITTEN_CATEGORY_LABELS[meta.category]} · ${QUESTION_TYPE_LABELS[meta.questionType]}` : undefined} />

      {held && (
        <div className="mb-4 flex gap-2 rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">
          <ShieldAlert className="mt-0.5 shrink-0" size={18} />
          <div>
            <div className="font-semibold">임상 안전 검토 보류</div>
            출처 확인을 위해 원문을 보존만 합니다. 실제 간호 수행 지침으로 쓰지 마세요. 교수 또는 기관 지침으로 확인되기 전까지 자동 채점과 정답 학습에 쓰지 않습니다.
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Panel title="자료집 원문">
          <p className={`original-text text-sm leading-relaxed ${held ? 'text-muted' : ''}`}>{topic.originalText}</p>
        </Panel>
        <div className="space-y-4">
          <Panel title="정보">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">출처</dt>
                <dd>
                  p.{topic.source.page}
                  {source?.pageNumberStatus === 'inferred_from_sequence' && ' (추정)'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">채점 규칙</dt>
                <dd>
                  <Badge tone={held ? 'danger' : 'warn'}>{READINESS_LABELS[getGradingRuleStatus(topic.id)]}</Badge>
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">관련 실습</dt>
                <dd className="text-right">
                  {topic.relatedSkillIds.length === 0
                    ? '없음 (독립 카테고리)'
                    : topic.relatedSkillIds.map((id) => (
                        <a key={id} className="block text-brand-700 hover:underline" href={hrefOf({ page: 'skills', skillId: id })}>
                          {getSkillById(id)?.name ?? id}
                        </a>
                      ))}
                </dd>
              </div>
            </dl>
          </Panel>
          {topic.flags.length > 0 && (
            <Panel title="검토 표시">
              <ul className="list-disc space-y-1 pl-4 text-xs text-warn-700">
                {topic.flags.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="연습 문제">
            <p className="text-sm">{topic.practicePrompt}</p>
            <p className="mt-2 text-xs text-muted">자료집을 바탕으로 만든 연습 문제이며 학교 기출문제가 아닙니다. 풀이 기능은 이후 단계에서 만듭니다.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
