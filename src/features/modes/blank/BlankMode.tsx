import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { StatusBadge, Notice, Kbd } from '../../../components/common/ui';
import { NumberTag } from '../../../components/checklist/ItemText';
import { GradeFeedback } from '../../../components/quiz/GradeFeedback';
import { blankMatchesOriginal, lastAttempt, recordAttempt, firstAttempt, type StudySession } from '../../../engine/learning';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import { getChecklistItem } from '../../../repositories/database-repository';
import type { ModeDefinition, ModeViewProps } from '../types';
import { blankKey, fillQuestion, finalizeBlank, gradeFilled, initBlank, type BlankState } from './logic';

const KIND_LABEL = { numeric: '수치', concept: '핵심 표현', condition: '조건' } as const;

function BlankView({ session, update, locked }: ModeViewProps<BlankState>) {
  const { questions, skipped } = session.modeState;
  const idx = Math.min(session.currentIndex, Math.max(0, questions.length - 1));
  const q = questions[idx];
  const [showSkipped, setShowSkipped] = useState(false);
  const go = (d: number) => update((s) => ({ ...s, currentIndex: Math.max(0, Math.min(questions.length - 1, s.currentIndex + d)) }));
  useKeyboardShortcuts({ ArrowLeft: () => go(-1), ArrowRight: () => go(1) });

  const key = q ? blankKey(q) : '';
  const answers = q ? (session.modeState.answers[idx] ?? q.spans.map(() => '')) : [];
  const last = q ? lastAttempt(session as StudySession, key) : undefined;
  const first = q ? firstAttempt(session as StudySession, key) : undefined;
  const attempts = q ? session.attemptHistory.filter((a) => a.questionKey === key).length : 0;
  const lastGrade = useMemo(() => (q && last ? gradeFilled(session, q, last.answer) : null), [q, last, session]);
  const firstGrade = useMemo(() => (q && first && attempts > 1 ? gradeFilled(session, q, first.answer) : null), [q, first, attempts, session]);

  if (!q) {
    return (
      <Notice tone="warn">
        이 범위에서는 빈칸 문제를 만들 수 없습니다(위치가 하나로 정해지는 원문 표현 없음, 또는 자동 채점하지 않는 항목).
        {skipped.length > 0 && ` 제외 ${skipped.length}개.`}
      </Notice>
    );
  }
  const item = getChecklistItem(q.itemId)!;
  const setAnswer = (i: number, v: string) =>
    update((s) => {
      const cur = [...(s.modeState.answers[idx] ?? q.spans.map(() => ''))];
      cur[i] = v;
      return { ...s, modeState: { ...s.modeState, answers: { ...s.modeState.answers, [idx]: cur } } };
    });
  const check = () => {
    const filled = fillQuestion(q, answers);
    const g = gradeFilled(session, q, filled);
    update((s) => {
      const next = recordAttempt(s, key, q.itemId, filled, g.status === 'correct');
      return { ...next, modeState: { ...next.modeState, checked: { ...next.modeState.checked, [idx]: true } } };
    });
  };
  const empty = answers.every((a) => !a.trim());

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>
          {idx + 1} / {questions.length} 문제
        </span>
        <span>빈칸 {q.spans.length}개</span>
      </div>
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="mb-3 flex items-center gap-2">
          <NumberTag item={item} />
          <span className="text-xs text-muted">{q.spans.map((s) => KIND_LABEL[s.kind]).join(' · ')}</span>
        </div>
        <p className="original-text text-base leading-[2.4]">
          {q.parts.map((p, i) =>
            p.type === 'text' ? (
              <span key={i}>{p.text}</span>
            ) : (
              <input
                key={i}
                aria-label={`빈칸 ${p.index + 1}`}
                className="field mx-1 inline-block w-auto align-baseline !py-0.5"
                style={{ width: `${Math.max(6, (answers[p.index] ?? '').length + 2)}em`, maxWidth: '100%' }}
                value={answers[p.index] ?? ''}
                disabled={locked}
                onChange={(e) => setAnswer(p.index, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.ctrlKey) {
                    e.preventDefault();
                    if (!empty) check();
                  }
                }}
              />
            ),
          )}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={locked || empty} onClick={check}>
            {session.modeState.checked[idx] ? '다시 확인' : '확인'}
          </button>
          <span className="self-center text-xs text-muted">
            <Kbd>Enter</Kbd> 확인
          </span>
        </div>
      </div>

      {lastGrade && (
        <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <GradeFeedback grade={lastGrade} title={attempts > 1 ? `최근 시도(${attempts}번째)` : '확인 결과'} />
          {firstGrade && (
            <div className="flex items-center gap-2 text-xs text-muted">
              결과에는 첫 시도만 반영: <StatusBadge status={firstGrade.status} />
            </div>
          )}
          <ul className="space-y-1 text-sm">
            {q.spans.map((s, i) => {
              const same = blankMatchesOriginal(s, answers[i] ?? '');
              return (
                <li key={i} className="flex flex-wrap gap-x-2">
                  <span className="text-muted">빈칸 {i + 1} 원문:</span>
                  <span className="font-medium text-brand-900">{s.answer}</span>
                  <span className="text-xs text-muted">({same ? '원문과 같음' : '원문과 다름'})</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex justify-between">
        <button type="button" className="btn" disabled={idx === 0} onClick={() => go(-1)}>
          <ChevronLeft size={16} aria-hidden /> 이전
        </button>
        <button type="button" className="btn" disabled={idx >= questions.length - 1} onClick={() => go(1)}>
          다음 <ChevronRight size={16} aria-hidden />
        </button>
      </div>

      {skipped.length > 0 && (
        <div className="text-sm">
          <button type="button" className="text-muted underline" aria-expanded={showSkipped} onClick={() => setShowSkipped((v) => !v)}>
            빈칸을 만들지 않은 항목 {skipped.length}개
          </button>
          {showSkipped && (
            <ul className="mt-1 space-y-0.5 text-xs text-muted">
              {skipped.map((s) => (
                <li key={s.itemId}>
                  {getChecklistItem(s.itemId)?.number ?? s.itemId}번 — {s.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export const blankMode: ModeDefinition<BlankState> = {
  mode: 'blank',
  defaultOptions: () => ({}),
  init: initBlank,
  finalize: (session) => finalizeBlank(session),
  View: BlankView,
  allowPartialSubmit: true,
};
