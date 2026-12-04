import { Check } from 'lucide-react';
import { StarButton } from '../../../components/checklist/ItemText';
import { Badge } from '../../../components/common/Badge';
import { Notice } from '../../../components/common/ui';
import { AVAILABILITY_LABELS, baseQuestionOf, CATEGORY_LABEL, writtenItemId } from '../../../engine/written';
import { getSkillById, getWrittenTopicById } from '../../../repositories/database-repository';
import { toggleCompleted } from '../../../storage/bookmarks';
import { useCompleted, useSettings } from '../../settings/useSettings';
import type { ModeDefinition, ModeViewProps } from '../types';
import { referenceWInit, type ReferenceWState } from './logic';

/**
 * 수기 A 원문 학습. 자료집 원문 전체를 그대로 보여준다(요약·삭제 없음).
 * 임상 안전 검토 보류 주제도 숨기지 않고 보류 사유와 함께 보인다(원문 보존용, 정답 학습 아님).
 */

export function WrittenTopicCard({ topicId }: { topicId: string }) {
  const { fontSize } = useSettings();
  const completed = useCompleted();
  const topic = getWrittenTopicById(topicId);
  const q = baseQuestionOf(topicId);
  if (!topic || !q) return null;
  const itemId = writtenItemId(topicId);
  const done = completed.has(itemId);
  return (
    <article className="rounded-lg border border-line bg-surface p-4" aria-labelledby={`wt-${topicId}`}>
      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 id={`wt-${topicId}`} className="text-base font-semibold text-brand-900">
            {topic.title}
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span>{CATEGORY_LABEL[q.category]}</span>
            <span>· 자료집 p.{topic.source.page}</span>
            {topic.relatedSkillIds.length > 0 ? (
              <span>· 관련 실습: {topic.relatedSkillIds.map((s) => getSkillById(s)?.name ?? s).join(', ')}</span>
            ) : (
              <span>· 연결된 실습 체크리스트 없음(수기 자료 전용)</span>
            )}
            <Badge tone={q.availability === 'gradable' ? 'brand' : 'warn'}>{AVAILABILITY_LABELS[q.availability]}</Badge>
          </div>
        </div>
        <StarButton itemId={itemId} />
      </header>
      {q.availability === 'clinical_hold' && (
        <div className="mt-3">
          <Notice tone="warn">{q.holdReason} 원문은 출처 확인용으로만 보존합니다. 실제 임상 지시로 쓰지 말고, 자동 채점·시험 출제에서 뺐습니다.</Notice>
        </div>
      )}
      {topic.flags.length > 0 && q.availability !== 'clinical_hold' && <p className="mt-2 text-xs text-warn-700">자료 메모: {topic.flags.join(' / ')}</p>}
      <p className="original-text mt-3 whitespace-pre-line leading-relaxed text-ink" style={{ fontSize }}>
        {topic.originalText}
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
        <span>
          연습 문제: {topic.practicePrompt} <span className="whitespace-nowrap">(자료집 기반 연습 문제 · 학교 기출 아님)</span>
        </span>
        <button type="button" className="btn btn-sm" aria-pressed={done} onClick={() => toggleCompleted(itemId)}>
          <Check size={14} aria-hidden /> {done ? '학습 완료됨' : '학습 완료 표시'}
        </button>
      </div>
    </article>
  );
}

function ReferenceView({ session }: ModeViewProps<ReferenceWState>) {
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <p className="text-xs text-muted">자료집 74~77쪽 수기 원문 그대로입니다. 별표와 학습 완료 표시는 이 브라우저에 저장됩니다.</p>
      {session.modeState.topicIds.map((id) => (
        <WrittenTopicCard key={id} topicId={id} />
      ))}
    </div>
  );
}

export const writtenReferenceMode: ModeDefinition<ReferenceWState> = {
  mode: 'w_reference',
  defaultOptions: () => ({}),
  init: referenceWInit,
  finalize: () => null,
  View: ReferenceView,
  allowPartialSubmit: true,
};
