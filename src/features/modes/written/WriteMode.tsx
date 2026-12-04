import { ChevronLeft, ChevronRight, ClipboardCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '../../../components/common/Badge';
import { AutosaveIndicator } from '../../../components/common/states';
import { Notice, StatusBadge } from '../../../components/common/ui';
import { recordAttempt, lastAttempt, type StudySession } from '../../../engine/learning';
import { gradeWrittenQuestion, WRITTEN_KIND_LABELS, type WrittenQuestion } from '../../../engine/written';
import { useSettings } from '../../settings/useSettings';
import type { ModeDefinition, ModeViewProps } from '../types';
import { canCheckEach, questionsOf, writeFinalize, writeInit, type WriteState } from './logic';

/**
 * 수기 자유서술 시험(D~F·H)과 계산 문제(G).
 * 문제마다 빈 입력란 하나. 이전·다음으로 오가고 건너뛸 수 있다. Enter는 줄바꿈일 뿐 제출하지 않는다(한글 조합 안전).
 * 실전·종합시험 안에서는 제출 전까지 정답·판정·개수를 보이지 않는다.
 */

/** showSource=false: 시험 화면에서는 자료집 출처(쪽)를 제출 뒤에만 보인다 */
export function QuestionHead({ q, index, total, showSource = true }: { q: WrittenQuestion; index?: number; total?: number; showSource?: boolean }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {index !== undefined && total !== undefined && (
          <span className="font-semibold tabular-nums text-brand-900">
            {index + 1} / {total}
          </span>
        )}
        <Badge tone="brand">{WRITTEN_KIND_LABELS[q.kind]}</Badge>
        {q.asksReason && <Badge>이유 설명 포함</Badge>}
        <span>{q.title}</span>
        {showSource && <span>· {q.sourceRef}</span>}
      </div>
      <p className="text-lg font-semibold leading-relaxed text-ink">{q.prompt}</p>
      <p className="text-[11px] text-muted">{q.originLabel}</p>
    </div>
  );
}

export function CalcGivens({ q }: { q: WrittenQuestion }) {
  const c = q.calculation;
  if (!c) return null;
  return (
    <dl className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface p-3 text-sm sm:grid-cols-4">
      <div>
        <dt className="text-xs text-muted">전체 주입량</dt>
        <dd className="font-semibold tabular-nums">{c.volumeMl}mL</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">주입 시간</dt>
        <dd className="font-semibold tabular-nums">{c.hours}시간</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">방울계수</dt>
        <dd className="font-semibold tabular-nums">{c.dropFactor}gtt/mL</dd>
      </div>
      <div className="col-span-2 sm:col-span-1">
        <dt className="text-xs text-muted">답 단위·반올림</dt>
        <dd className="text-xs">gtt/min · {c.roundingNote}</dd>
      </div>
    </dl>
  );
}

function PracticeFeedback({ session, q }: { session: StudySession<WriteState>; q: WrittenQuestion }) {
  const last = lastAttempt(session as StudySession, q.questionId);
  const first = session.attemptHistory.find((a) => a.questionKey === q.questionId && a.attemptNo === 1);
  const g = useMemo(() => (last ? gradeWrittenQuestion(q, last.answer, session.gradingMode) : null), [last, q, session.gradingMode]);
  if (!last || !g) return null;
  return (
    <div className="space-y-2 rounded-lg border border-line bg-surface p-3 text-sm" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={g.status} />
        {first && first !== last && <span className="text-xs text-muted">결과에는 첫 확인({first.correct ? '정답' : '정답 아님'})이 남습니다.</span>}
      </div>
      {g.missingConcepts.length > 0 && (
        <p>
          <span className="text-xs text-muted">빠진 개념: </span>
          <span className="text-danger-700">{g.missingConcepts.map((c) => c.label).join(', ')}</span>
        </p>
      )}
      {g.numericErrors.length > 0 && (
        <p className="text-danger-700">{g.numericErrors.map((e) => `${e.label}: 원문 ${e.expected}${e.found ? `, 답 ${e.found}` : ''}`).join(' · ')}</p>
      )}
      {g.relationshipErrors.length > 0 && <p className="text-danger-700">{g.relationshipErrors.map((e) => `대상 연결: ${e.label}`).join(' · ')}</p>}
      {g.feedback.length > 0 && <p className="text-xs text-muted">{g.feedback.join(' · ')}</p>}
      <details>
        <summary className="cursor-pointer text-xs text-brand-700">자료집 원문 보기</summary>
        <p className="original-text mt-1 whitespace-pre-line text-sm leading-relaxed">{g.referenceAnswer}</p>
      </details>
    </div>
  );
}

function WriteView({ session, update, locked, embeddedInExam }: ModeViewProps<WriteState>) {
  const { fontSize } = useSettings();
  const st = session.modeState;
  const qs = questionsOf(st);
  const [checking, setChecking] = useState(false);
  const q = qs[st.pos];
  const practice = canCheckEach(session, embeddedInExam);

  const set = (patch: Partial<WriteState>) => update((s) => ({ ...s, modeState: { ...s.modeState, ...patch } }));
  const go = (pos: number) => set({ pos: Math.max(0, Math.min(qs.length - 1, pos)) });

  if (qs.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <Notice tone="warn">이 범위에서 자동 출제할 수 있는 문제가 없습니다.</Notice>
        {st.excluded.length > 0 && <ExcludedList excluded={st.excluded} />}
      </div>
    );
  }
  if (!q) return null;
  const answer = st.answers[q.questionId] ?? '';

  return (
    <div className={`mx-auto max-w-3xl space-y-4 ${embeddedInExam ? '' : 'pb-24'}`}>
      {st.pos === 0 && st.requested !== null && st.available !== null && st.requested > st.available && (
        <Notice>
          요청한 {st.requested}문항보다 가능한 문제가 적어 {qs.length}문항만 냅니다(같은 문제를 반복 출제하지 않음).
        </Notice>
      )}
      <QuestionHead q={q} index={st.pos} total={qs.length} showSource={false} />
      <CalcGivens q={q} />
      {q.calculation && <p className="text-sm text-muted">계산 과정과 최종 답을 함께 쓰세요.</p>}
      <textarea
        aria-label={`${st.pos + 1}번 답안`}
        className={`field ${q.calculation ? 'min-h-[48vh]' : 'min-h-[38vh]'}`}
        rows={q.calculation ? 14 : 10}
        style={{ fontSize }}
        value={answer}
        disabled={locked}
        autoComplete="off"
        spellCheck={false}
        placeholder={q.calculation ? '계산 과정을 쓰고, 마지막 줄에 최종 답을 쓰세요.' : '여기에 답을 쓰세요.'}
        onChange={(e) => {
          const v = e.target.value;
          update((s) => ({ ...s, modeState: { ...s.modeState, answers: { ...s.modeState.answers, [q.questionId]: v } } }));
        }}
      />
      <AutosaveIndicator detail={`작성 ${qs.filter((x) => !!st.answers[x.questionId]?.trim()).length} / ${qs.length}문항`} />
      {practice && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn"
            disabled={locked || checking || !answer.trim()}
            onClick={() => {
              setChecking(true);
              const g = gradeWrittenQuestion(q, answer, session.gradingMode);
              update((s) => recordAttempt(s, q.questionId, q.itemId, answer, g.status === 'correct'));
              setChecking(false);
            }}
          >
            <ClipboardCheck size={15} aria-hidden /> 이 문제 채점 보기
          </button>
          <span className="text-xs text-muted">연습 모드: 결과에는 첫 채점이 남습니다.</span>
        </div>
      )}
      {practice && <PracticeFeedback session={session} q={q} />}

      <nav
        aria-label="문제 이동"
        className={
          embeddedInExam
            ? 'rounded-lg border border-line bg-surface px-3 py-2.5'
            : 'pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface px-4 py-2.5'
        }
      >
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <button type="button" className="btn" disabled={st.pos === 0} onClick={() => go(st.pos - 1)}>
            <ChevronLeft size={16} aria-hidden /> 이전
          </button>
          <div className="min-w-0 flex-1 overflow-x-auto">
            <ol className="flex gap-1" aria-label="문제 목록(답 작성 여부만 표시)">
              {qs.map((x, i) => {
                const written = !!st.answers[x.questionId]?.trim();
                return (
                  <li key={x.questionId}>
                    <button
                      type="button"
                      onClick={() => go(i)}
                      aria-current={i === st.pos ? 'step' : undefined}
                      aria-label={`${i + 1}번 ${written ? '작성함' : '비어 있음'}`}
                      className={`h-8 min-w-8 rounded border px-1.5 text-xs tabular-nums ${
                        i === st.pos ? 'border-brand-900 bg-brand-900 text-white' : written ? 'border-brand-600 text-brand-900' : 'border-line text-muted'
                      }`}
                    >
                      {i + 1}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
          <button type="button" className="btn" disabled={st.pos >= qs.length - 1} onClick={() => go(st.pos + 1)}>
            다음 <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      </nav>
    </div>
  );
}

export function ExcludedList({ excluded }: { excluded: Array<{ topicId: string; title: string; reason: string }> }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3 text-sm">
      <div className="mb-1 text-xs font-semibold text-muted">출제하지 않은 주제(자동 채점 불가)</div>
      <ul className="space-y-1">
        {excluded.map((e) => (
          <li key={e.topicId}>
            <b className="font-medium">{e.title}</b> <span className="text-xs text-muted">— {e.reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const writtenWriteMode: ModeDefinition<WriteState> = {
  mode: 'w_write',
  defaultOptions: () => ({}),
  init: writeInit(false),
  finalize: (s) => writeFinalize(s),
  View: WriteView,
  submitLabel: '제출',
  allowPartialSubmit: true,
};

export const writtenCalcMode: ModeDefinition<WriteState> = {
  mode: 'w_calc',
  defaultOptions: () => ({}),
  init: writeInit(true),
  finalize: (s) => writeFinalize(s),
  View: WriteView,
  submitLabel: '제출',
  allowPartialSubmit: true,
};
