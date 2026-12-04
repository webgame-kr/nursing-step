import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { AutosaveIndicator } from '../../../components/common/states';
import { Kbd, Notice, StatusBadge } from '../../../components/common/ui';
import { GapSeparator, NumberTag, OriginalText } from '../../../components/checklist/ItemText';
import { GradeFeedback } from '../../../components/quiz/GradeFeedback';
import { firstAttempt, lastAttempt, recordAttempt, type StudySession } from '../../../engine/learning';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import { getChecklist } from '../../../repositories/database-repository';
import type { ModeDefinition, ModeViewProps } from '../types';
import { finalizeStepWrite, gradeStep, initStepWrite, stepKey, type StepLine, type StepWriteState } from './logic';

/** 기본·심화: 한 단계씩 쓰고 바로 확인 */
function GuidedView({ session, items, update, locked }: ModeViewProps<StepWriteState>) {
  const idx = Math.min(session.currentIndex, items.length - 1);
  const item = items[idx]!;
  const basic = session.difficulty === 'basic';
  const go = (d: number) => update((s) => ({ ...s, currentIndex: Math.max(0, Math.min(items.length - 1, s.currentIndex + d)) }));
  useKeyboardShortcuts({ ArrowLeft: () => go(-1), ArrowRight: () => go(1) });

  const full = useMemo(() => getChecklist(session.skillId), [session.skillId]);
  const pos = full.findIndex((i) => i.id === item.id);
  const prevOriginal = pos > 0 ? full[pos - 1] : undefined;
  const prevSelected = idx > 0 ? items[idx - 1] : undefined;
  // 원본의 바로 앞 항목이 범위 밖이면 이어진 단계처럼 보이지 않게 알린다
  const prevOutside = !!prevOriginal && prevOriginal.id !== prevSelected?.id;

  const key = stepKey(item.id);
  const draft = session.modeState.drafts[item.id] ?? '';
  const last = lastAttempt(session as StudySession, key);
  const first = firstAttempt(session as StudySession, key);
  const attempts = session.attemptHistory.filter((a) => a.questionKey === key).length;
  const lastGrade = useMemo(() => (last ? gradeStep(session, item.id, last.answer) : null), [last, session, item.id]);
  const firstGrade = useMemo(() => (first && attempts > 1 ? gradeStep(session, item.id, first.answer) : null), [first, attempts, session, item.id]);

  const setDraft = (v: string) => update((s) => ({ ...s, modeState: { ...s.modeState, drafts: { ...s.modeState.drafts, [item.id]: v } } }));
  const check = () => {
    const g = gradeStep(session, item.id, draft);
    update((s) => recordAttempt(s, key, item.id, draft, g.status === 'correct'));
  };
  const checkedCount = items.filter((i) => session.attemptHistory.some((a) => a.questionKey === stepKey(i.id))).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>
          {idx + 1}번째 단계 / 전체 {items.length}단계
        </span>
        <span>확인 {checkedCount}개</span>
      </div>

      {basic && (
        <div className="rounded-lg border border-line bg-canvas p-3">
          {prevOriginal ? (
            <>
              <div className="mb-1 text-xs text-muted">{prevOutside ? '직전 원본 단계(학습 범위 밖)' : '직전 단계'}</div>
              {prevOutside && idx > 0 && <GapSeparator />}
              <div className="flex gap-2">
                <NumberTag item={prevOriginal} />
                <OriginalText text={prevOriginal.originalText} className="min-w-0 flex-1" />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">첫 단계입니다.</p>
          )}
        </div>
      )}
      {!basic && prevOutside && idx > 0 && <GapSeparator>앞 단계와 이어지지 않음 — 사이에 범위 밖 항목이 있습니다</GapSeparator>}

      <div className="space-y-2">
        <label htmlFor="step-answer" className="text-sm font-semibold">
          {basic ? '다음 단계를 쓰세요' : `${idx + 1}번째 단계를 쓰세요`}
        </label>
        <textarea
          id="step-answer"
          className="field min-h-36"
          rows={5}
          disabled={locked}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !locked && draft.trim()) {
              e.preventDefault();
              e.stopPropagation();
              check();
            }
          }}
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={locked || !draft.trim()} onClick={check}>
            {last ? '다시 확인' : '확인'}
          </button>
          <button type="button" className="btn" disabled={idx >= items.length - 1} onClick={() => go(1)}>
            건너뛰기
          </button>
          <span className="self-center">
            <AutosaveIndicator
              detail={
                <span className="hidden md:inline">
                  <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> 확인
                </span>
              }
            />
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
          <div>
            <div className="mb-1 text-xs text-muted">원문</div>
            <div className="flex gap-2">
              <NumberTag item={item} />
              <OriginalText text={item.originalText} className="min-w-0 flex-1" />
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between">
        <button type="button" className="btn" disabled={idx === 0} onClick={() => go(-1)}>
          <ChevronLeft size={16} aria-hidden /> 이전
        </button>
        <button type="button" className="btn" disabled={idx >= items.length - 1} onClick={() => go(1)}>
          다음 <ChevronRight size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** 실전: 단계 목록을 쓰고 제출 뒤 전체 순서 채점. 진행 중에는 정답 여부를 보이지 않는다 */
function ExamListView({ session, update, locked }: ModeViewProps<StepWriteState>) {
  const lines = session.modeState.lines;
  const setLines = (fn: (ls: StepLine[]) => StepLine[], bumpId = false) =>
    update((s) => ({
      ...s,
      modeState: { ...s.modeState, lines: fn(s.modeState.lines), nextLineId: s.modeState.nextLineId + (bumpId ? 1 : 0) },
    }));
  const addAfter = (i: number) =>
    setLines((ls) => {
      const out = [...ls];
      out.splice(i + 1, 0, { id: `l${session.modeState.nextLineId}`, text: '' });
      return out;
    }, true);
  const move = (i: number, d: number) =>
    setLines((ls) => {
      const j = i + d;
      if (j < 0 || j >= ls.length) return ls;
      const out = [...ls];
      [out[i], out[j]] = [out[j]!, out[i]!];
      return out;
    });

  return (
    <div className="space-y-3">
      <Notice>단계마다 한 칸에 씁니다. 진행 중에는 정답 여부를 보여주지 않습니다. 칸 안에서 Ctrl+Enter를 누르면 아래에 단계를 추가합니다.</Notice>
      <ol className="space-y-3">
        {lines.map((l, i) => (
          <li key={l.id} className="rounded-lg border border-line bg-surface p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-brand-900">{i + 1}단계</span>
              <div className="flex gap-1">
                <button type="button" className="btn btn-icon btn-sm" aria-label={`${i + 1}단계 위로`} disabled={locked || i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={`${i + 1}단계 아래로`}
                  disabled={locked || i === lines.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={`${i + 1}단계 삭제`}
                  disabled={locked || lines.length === 1}
                  onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
            </div>
            <textarea
              className="field"
              rows={3}
              aria-label={`${i + 1}단계 내용`}
              disabled={locked}
              value={l.text}
              id={`sw-line-${l.id}`}
              onChange={(e) => setLines((ls) => ls.map((x) => (x.id === l.id ? { ...x, text: e.target.value } : x)))}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !locked) {
                  e.preventDefault();
                  e.stopPropagation();
                  const newId = `l${session.modeState.nextLineId}`;
                  addAfter(i);
                  requestAnimationFrame(() => document.getElementById(`sw-line-${newId}`)?.focus());
                }
              }}
            />
            <button type="button" className="btn btn-sm mt-2" disabled={locked} onClick={() => addAfter(i)}>
              <Plus size={14} aria-hidden /> 아래에 단계 추가
            </button>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">
        빈 칸은 제출할 때 빼고 채점합니다. · <AutosaveIndicator />
      </p>
    </div>
  );
}

function StepWriteView(props: ModeViewProps<StepWriteState>) {
  return props.session.difficulty === 'exam' ? <ExamListView {...props} /> : <GuidedView {...props} />;
}

export const stepWriteMode: ModeDefinition<StepWriteState> = {
  mode: 'step_write',
  defaultOptions: () => ({}),
  init: initStepWrite,
  finalize: (session) => finalizeStepWrite(session),
  View: StepWriteView,
  allowPartialSubmit: true,
};
