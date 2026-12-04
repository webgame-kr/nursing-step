import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import { Kbd, Notice, Segmented, StatusBadge } from '../../../components/common/ui';
import { NumberTag, OriginalText } from '../../../components/checklist/ItemText';
import { GradeFeedback } from '../../../components/quiz/GradeFeedback';
import {
  MISSING_TYPE_LABELS,
  availableMissingTypes,
  firstAttempt,
  lastAttempt,
  recordAttempt,
  type MissingBlank,
  type MissingType,
  type StudySession,
} from '../../../engine/learning';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import { getChecklistItem } from '../../../repositories/database-repository';
import type { ModeDefinition, ModeOptionsProps, ModeViewProps } from '../types';
import {
  MISSING_DEFAULTS,
  answerTextOf,
  contentKey,
  finalizeMissing,
  initMissing,
  judgeContent,
  judgePosition,
  positionKey,
  type BlankAnswer,
  type MissingState,
} from './logic';

function MissingOptions({ items, value, onChange }: ModeOptionsProps) {
  const avail = availableMissingTypes(items);
  if (avail.length === 0) {
    return <Notice tone="warn">범위가 너무 작아 누락 문제를 만들 수 없습니다. 3개 이상(두 행 누락은 4개 이상)의 조건 없는 항목을 고르세요.</Notice>;
  }
  const type = avail.includes(value.type as MissingType) ? (value.type as MissingType) : avail[0]!;
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 text-sm font-medium">누락 유형</div>
        <Segmented
          name="누락 유형"
          value={type}
          options={avail.map((t) => ({ value: t, label: MISSING_TYPE_LABELS[t] }))}
          onChange={(t) => onChange({ ...value, type: t })}
        />
      </div>
      <div>
        <div className="mb-1 text-sm font-medium">답하는 방식</div>
        <Segmented
          name="답하는 방식"
          value={value.style === 'text' ? 'text' : 'choice'}
          options={[
            { value: 'choice', label: '보기 선택' },
            { value: 'text', label: '직접 쓰기(채점 엔진)' },
          ]}
          onChange={(v) => onChange({ ...value, style: v })}
        />
      </div>
      <div>
        <div className="mb-1 text-sm font-medium">문제 수</div>
        <Segmented
          name="문제 수"
          value={String(value.count ?? 3)}
          options={['1', '2', '3', '4', '5'].map((n) => ({ value: n, label: `${n}문제` }))}
          onChange={(v) => onChange({ ...value, count: Number(v) })}
        />
      </div>
      <p className="text-xs text-muted">조건부 항목(분기·기관 지침 필요시)은 빠진 항목 후보에서 제외합니다.</p>
    </div>
  );
}

function GapButton({ active, disabled, onClick }: { active: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`tap my-1 w-full rounded border border-dashed px-2 py-1 text-xs ${active ? 'border-brand-900 bg-brand-50 font-semibold text-brand-900' : 'border-line text-muted hover:border-brand-600'}`}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {active ? '✓ 여기에 빠짐(선택함)' : '여기에 빠짐'}
    </button>
  );
}

function MissingView({ session, update, locked }: ModeViewProps<MissingState>) {
  const st = session.modeState;
  const qs = st.questions;
  const idx = Math.min(session.currentIndex, Math.max(0, qs.length - 1));
  const q = qs[idx];
  const advanced = session.difficulty === 'advanced';
  const go = (d: number) => update((s) => ({ ...s, currentIndex: Math.max(0, Math.min(qs.length - 1, s.currentIndex + d)) }));
  const answers = q ? (st.answers[q.key] ?? {}) : {};
  const checked = q ? !!st.checked[q.key] : false;
  // 한 행 누락이면 숫자 키로 보기 선택
  const single = q && q.blanks.length === 1 && st.style === 'choice' ? q.blanks[0]! : null;
  const setAnswer = (b: MissingBlank, patch: BlankAnswer) =>
    update((s) => {
      const cur = s.modeState.answers[q!.key] ?? {};
      return {
        ...s,
        modeState: { ...s.modeState, answers: { ...s.modeState.answers, [q!.key]: { ...cur, [b.itemId]: { ...cur[b.itemId], ...patch } } } },
      };
    });
  useKeyboardShortcuts({
    ArrowLeft: () => go(-1),
    ArrowRight: () => go(1),
    ...(single && !locked ? Object.fromEntries(single.options.map((_, i) => [String(i + 1), () => setAnswer(single, { choice: i })])) : {}),
  });

  const results = useMemo(() => {
    if (!q || !checked) return null;
    return q.blanks.map((b) => {
      const last = lastAttempt(session as StudySession, contentKey(q, b));
      const first = firstAttempt(session as StudySession, contentKey(q, b));
      const lastPos = lastAttempt(session as StudySession, positionKey(q, b));
      const content = last ? judgeContent(session, b, last.answer) : { ok: false, grade: null };
      const n = session.attemptHistory.filter((a) => a.questionKey === contentKey(q, b)).length;
      return { b, content, posOk: !advanced || lastPos?.correct === true, firstCorrect: first?.correct ?? null, attempts: n };
    });
  }, [q, checked, session, advanced]);

  if (!q) {
    return <Notice tone="warn">이 범위·유형으로는 누락 문제를 만들 수 없습니다. 범위를 넓히거나 다른 유형을 고르세요.</Notice>;
  }

  const shown = q.shownIds.map((id) => getChecklistItem(id)!);
  const blankAt = new Map<number, MissingBlank[]>();
  for (const b of q.blanks) blankAt.set(b.gapIndex, [...(blankAt.get(b.gapIndex) ?? []), b]);
  const activeBlank = q.blanks.find((b) => answers[b.itemId]?.gap === undefined) ?? q.blanks[q.blanks.length - 1]!;
  const ready = q.blanks.every((b) => answerTextOf(st, b, answers[b.itemId]).trim() && (!advanced || answers[b.itemId]?.gap !== undefined));

  const check = () => {
    update((s) => {
      let next = s;
      for (const b of q.blanks) {
        const a = answers[b.itemId];
        const text = answerTextOf(st, b, a);
        const { ok } = judgeContent(s, b, text);
        next = recordAttempt(next, contentKey(q, b), b.itemId, text, ok);
        if (advanced) next = recordAttempt(next, positionKey(q, b), b.itemId, String(a?.gap ?? -1), judgePosition(s, q, b, a?.gap));
      }
      return { ...next, modeState: { ...next.modeState, checked: { ...next.modeState.checked, [q.key]: true } } };
    });
  };

  // 심화: 자리 버튼은 아직 자리를 안 고른 빠진 항목(모두 골랐으면 마지막)에 적용. 각 항목의 자리는 아래 선택 상자로도 바꿀 수 있다
  const gapButtons = (g: number) =>
    advanced ? (
      <GapButton active={q.blanks.some((b) => answers[b.itemId]?.gap === g)} disabled={locked} onClick={() => setAnswer(activeBlank, { gap: g })} />
    ) : null;

  const slotFor = (g: number) =>
    (blankAt.get(g) ?? []).map((b) => (
      <div key={b.itemId} className="my-1 rounded border-2 border-dashed border-brand-600 bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-900">
        빠진 항목 {q.blanks.indexOf(b) + 1}
      </div>
    ));

  return (
    <div className="space-y-4">
      <div className="text-sm text-muted">
        {idx + 1} / {qs.length} 문제 · {st.type ? MISSING_TYPE_LABELS[st.type] : ''}
        {advanced && ' · 빠진 위치도 고르세요'}
      </div>
      <ol className="rounded-lg border border-line bg-surface p-3">
        {shown.map((item, i) => (
          <Fragment key={item.id}>
            {advanced ? gapButtons(i) : slotFor(i)}
            <li className="flex gap-3 py-2">
              <NumberTag item={item} />
              <OriginalText text={item.originalText} className="min-w-0 flex-1" />
            </li>
          </Fragment>
        ))}
        {advanced ? gapButtons(shown.length) : slotFor(shown.length)}
      </ol>
      {advanced && q.blanks.length > 1 && <p className="text-xs text-muted">두 행 누락: 빠진 항목마다 아래에서 자리를 고르세요.</p>}

      {q.blanks.map((b, bi) => {
        const a = answers[b.itemId];
        return (
          <div key={b.itemId} className="space-y-2 rounded-lg border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">빠진 항목 {bi + 1}</span>
              {advanced && (
                <label className="text-xs text-muted">
                  자리:{' '}
                  <select
                    className="input"
                    disabled={locked}
                    value={a?.gap ?? ''}
                    onChange={(e) => setAnswer(b, { gap: e.target.value === '' ? undefined : Number(e.target.value) })}
                  >
                    <option value="">고르기</option>
                    {Array.from({ length: shown.length + 1 }, (_, g) => (
                      <option key={g} value={g}>
                        {g === 0 ? '맨 앞' : g === shown.length ? '맨 뒤' : `${shown[g - 1]!.number}번 다음`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {st.style === 'choice' ? (
              <div className="space-y-2" role="radiogroup" aria-label={`빠진 항목 ${bi + 1} 보기`}>
                {b.options.map((o, oi) => (
                  <button
                    key={o.itemId}
                    type="button"
                    role="radio"
                    aria-checked={a?.choice === oi}
                    className={`choice ${a?.choice === oi ? 'border-brand-900 bg-brand-50' : ''}`}
                    disabled={locked}
                    onClick={() => setAnswer(b, { choice: oi })}
                  >
                    <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-line text-xs">{oi + 1}</span>
                    <span className="original-text text-sm">{o.text}</span>
                  </button>
                ))}
              </div>
            ) : (
              <textarea
                className="field"
                rows={4}
                aria-label={`빠진 항목 ${bi + 1} 내용`}
                disabled={locked}
                value={a?.text ?? ''}
                onChange={(e) => setAnswer(b, { text: e.target.value })}
              />
            )}
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" disabled={locked || !ready} onClick={check}>
          {checked ? '다시 확인' : '확인'}
        </button>
        {single && (
          <span className="text-xs text-muted">
            <Kbd>1</Kbd>~<Kbd>{single.options.length}</Kbd> 보기 선택
          </span>
        )}
      </div>

      {results && (
        <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
          {results.map(({ b, content, posOk, firstCorrect, attempts }, bi) => {
            const item = getChecklistItem(b.itemId)!;
            return (
              <div key={b.itemId} className="space-y-1.5 border-b border-line pb-3 last:border-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">빠진 항목 {bi + 1}</span>
                  {content.grade ? (
                    <StatusBadge
                      status={content.grade.status}
                      label={`내용: ${content.grade.status === 'correct' ? '정답' : content.grade.status === 'partial' ? '부분 정답' : content.grade.status === 'uncertain' ? '검토 필요' : '오답'}`}
                    />
                  ) : (
                    <StatusBadge status={content.ok ? 'correct' : 'incorrect'} label={`내용: ${content.ok ? '정답' : '오답'}`} />
                  )}
                  {advanced && <StatusBadge status={posOk ? 'correct' : 'incorrect'} label={`위치: ${posOk ? '맞음' : '틀림'}`} />}
                  {attempts > 1 && <span className="text-xs text-muted">첫 시도 {firstCorrect ? '맞음' : '틀림'} · 결과에는 첫 시도만 반영</span>}
                </div>
                {content.grade && <GradeFeedback grade={content.grade} />}
                <div className="flex gap-2 text-sm">
                  <NumberTag item={item} />
                  <OriginalText text={item.originalText} className="min-w-0 flex-1" />
                </div>
                <p className="text-xs text-muted">원래 자리: {b.gapIndex === 0 ? '맨 앞' : `${shown[b.gapIndex - 1]!.number}번 다음`}</p>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex justify-between">
        <button type="button" className="btn" disabled={idx === 0} onClick={() => go(-1)}>
          <ChevronLeft size={16} aria-hidden /> 이전
        </button>
        <button type="button" className="btn" disabled={idx >= qs.length - 1} onClick={() => go(1)}>
          다음 <ChevronRight size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export const missingMode: ModeDefinition<MissingState> = {
  mode: 'missing',
  defaultOptions: () => ({ ...MISSING_DEFAULTS }),
  init: initMissing,
  finalize: (session) => finalizeMissing(session),
  View: MissingView,
  Options: MissingOptions,
  allowPartialSubmit: true,
};
