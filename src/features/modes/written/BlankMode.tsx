import { ChevronLeft, ChevronRight, ClipboardCheck } from 'lucide-react';
import { Fragment } from 'react';
import { Badge } from '../../../components/common/Badge';
import { Notice, StatusBadge } from '../../../components/common/ui';
import { recordAttempt } from '../../../engine/learning';
import { blankParts, judgeWrittenBlanks } from '../../../engine/written';
import { getWrittenTopicById } from '../../../repositories/database-repository';
import { useSettings } from '../../settings/useSettings';
import type { ModeDefinition, ModeViewProps } from '../types';
import { blankWFinalize, blankWInit, blankWKey, encodeBlankAnswer, lastBlankAnswer, type BlankWState } from './logic';

/**
 * 수기 C 핵심 단어·수치 빈칸. 빈칸은 원문에 실제로 있는 표현에서만 만든다.
 * 확인하면 채점 엔진으로 판정한다(결과에는 첫 확인이 남는다).
 */

function BlankView({ session, update, locked, embeddedInExam }: ModeViewProps<BlankWState>) {
  const { fontSize } = useSettings();
  const st = session.modeState;
  const q = st.questions[st.pos];
  const set = (patch: Partial<BlankWState>) => update((s) => ({ ...s, modeState: { ...s.modeState, ...patch } }));

  if (!q) {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <Notice tone="warn">이 범위에서 빈칸을 만들 수 있는 주제가 없습니다.</Notice>
        {st.skipped.length > 0 && <SkippedList skipped={st.skipped} />}
      </div>
    );
  }
  const topic = getWrittenTopicById(q.topicId);
  const text = topic?.originalText ?? '';
  const answers = st.answers[q.topicId] ?? q.spans.map(() => '');
  const checkedAnswers = lastBlankAnswer(session, q.topicId);
  const showFeedback = !embeddedInExam && session.difficulty !== 'exam' && checkedAnswers !== null;
  const judged = showFeedback ? judgeWrittenBlanks(q, checkedAnswers, session.gradingMode) : null;
  const setAnswer = (i: number, v: string) =>
    update((s) => {
      const cur = s.modeState.answers[q.topicId] ?? q.spans.map(() => '');
      const next = [...cur];
      next[i] = v;
      return { ...s, modeState: { ...s.modeState, answers: { ...s.modeState.answers, [q.topicId]: next } } };
    });

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-24">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <span className="font-semibold tabular-nums text-brand-900">
          {st.pos + 1} / {st.questions.length}
        </span>
        <b className="text-ink">{topic?.title}</b>
        <span>· 자료집 p.{topic?.source.page}</span>
        <Badge>빈칸 {q.spans.length}개</Badge>
      </div>
      <div className="original-text whitespace-pre-line rounded-lg border border-line bg-surface p-4 leading-loose" style={{ fontSize }}>
        {blankParts(text, q.spans).map((p, i) =>
          p.type === 'text' ? (
            <Fragment key={i}>{p.text}</Fragment>
          ) : (
            <input
              key={i}
              aria-label={`빈칸 ${p.index + 1} (${q.spans[p.index]!.label})`}
              className="field mx-1 inline-block w-40 max-w-full px-2 py-0.5 align-baseline"
              value={answers[p.index] ?? ''}
              disabled={locked}
              onChange={(e) => setAnswer(p.index, e.target.value)}
              onKeyDown={(e) => {
                // 한글 조합 중 Enter로 제출·이동하지 않는다
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          ),
        )}
      </div>
      {!embeddedInExam && session.difficulty !== 'exam' && (
        <button
          type="button"
          className="btn"
          disabled={locked || answers.every((a) => !a.trim())}
          onClick={() => {
            const j = judgeWrittenBlanks(q, answers, session.gradingMode);
            update((s) => recordAttempt(s, blankWKey(q.topicId), `w:${q.topicId}`, encodeBlankAnswer(answers), j.correctCount === q.spans.length));
          }}
        >
          <ClipboardCheck size={15} aria-hidden /> 확인
        </button>
      )}
      {judged && (
        <ul className="space-y-1 rounded-lg border border-line bg-surface p-3 text-sm" aria-live="polite">
          {q.spans.map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <StatusBadge status={judged.perBlank[i] ? 'correct' : 'incorrect'} />
              <span className="text-xs text-muted">빈칸 {i + 1}</span>
              <span>원문: {s.answer}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="btn" disabled={st.pos === 0} onClick={() => set({ pos: st.pos - 1 })}>
          <ChevronLeft size={16} aria-hidden /> 이전
        </button>
        <button type="button" className="btn" disabled={st.pos >= st.questions.length - 1} onClick={() => set({ pos: st.pos + 1 })}>
          다음 <ChevronRight size={16} aria-hidden />
        </button>
      </div>
      {st.pos === 0 && st.skipped.length > 0 && <SkippedList skipped={st.skipped} />}
    </div>
  );
}

function SkippedList({ skipped }: { skipped: BlankWState['skipped'] }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3 text-sm">
      <div className="mb-1 text-xs font-semibold text-muted">빈칸을 만들지 않은 주제</div>
      <ul className="space-y-0.5">
        {skipped.map((s) => (
          <li key={s.topicId}>
            {getWrittenTopicById(s.topicId)?.title ?? s.topicId} <span className="text-xs text-muted">— {s.reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const writtenBlankMode: ModeDefinition<BlankWState> = {
  mode: 'w_blank',
  defaultOptions: () => ({}),
  init: blankWInit,
  finalize: (s) => blankWFinalize(s),
  View: BlankView,
  allowPartialSubmit: true,
};
