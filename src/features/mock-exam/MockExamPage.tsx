import { ArrowLeft, CheckCircle2, Circle, Clock, Lock, LogOut, Send } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { hrefOf, navigate } from '../../app/useHashRoute';
import { DisplayPolicyProvider } from '../../components/checklist/display-policy';
import { AutosaveIndicator } from '../../components/common/states';
import { ConfirmDialog, Notice } from '../../components/common/ui';
import {
  applyExpiry,
  canEditStep,
  checkExpiry,
  confirmCurrentStep,
  EXAM_LEVEL_LABELS,
  EXAM_PART_LABELS,
  EXAM_TYPE_LABELS,
  examPhaseOf,
  examRemainingMs,
  goToStep,
  type ExamPartKind,
  type ExamSession,
  type ExamStep,
} from '../../engine/exam';
import { formatDuration } from '../../engine/learning';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { useStudySession } from '../../hooks/useStudySession';
import { getChecklistItem, getSkillById } from '../../repositories/database-repository';
import { getExam, saveExam } from '../../storage/exams';
import type { ChecklistItem } from '../../types';
import { MODE_DEFINITIONS } from '../modes/registry';
import { abandonMockExam, finalizeMockExam } from './exam-controller';

function stepTitle(step: ExamStep): string {
  const name = step.skillId ? (getSkillById(step.skillId)?.name ?? step.skillId) : '관련 주제';
  return `${EXAM_PART_LABELS[step.kind]} · ${name}`;
}

const KINDS: ExamPartKind[] = ['checklist', 'emr', 'written'];
const KIND_SHORT: Record<ExamPartKind, string> = { checklist: '체크리스트', emr: 'EMR', written: '수기 시험' };

/** 시험 종료·나가기 확인(3가지 선택). 어느 쪽이든 쓴 답은 지우지 않는다 */
function LeaveDialog({ open, onClose, onLeave, onAbandon }: { open: boolean; onClose: () => void; onLeave: () => void; onAbandon: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="leave-title"
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-ink backdrop:bg-black/30"
    >
      <div className="p-5">
        <h2 id="leave-title" className="text-base font-semibold text-brand-900">
          시험을 어떻게 할까요?
        </h2>
        <ul className="mt-2 space-y-1.5 text-sm text-muted">
          <li>
            <b className="text-ink">나가기</b>: 시험은 계속 진행 중으로 남고, 쓴 답은 저장돼 있어 나중에 이어서 합니다. 시간 제한은 계속 흐릅니다.
          </li>
          <li>
            <b className="text-ink">시험 종료</b>: 채점하지 않고 끝냅니다. 쓴 답은 지우지 않지만 이어서 할 수 없습니다.
          </li>
        </ul>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn" onClick={onClose} autoFocus>
            계속 시험 보기
          </button>
          <button type="button" className="btn" onClick={onLeave}>
            <ArrowLeft size={14} aria-hidden /> 나가기
          </button>
          <button type="button" className="btn btn-danger" onClick={onAbandon}>
            시험 종료(채점 안 함)
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Bar({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 md:px-8">{children}</div>;
}

/** 단계 하나의 답 화면. 기존 학습 모드 화면을 시험 안에 넣어 쓴다(정답·힌트 없음) */
function StepBody({ step, editable, onRequestConfirm }: { step: ExamStep; editable: boolean; onRequestConfirm: () => void }) {
  const [session, update] = useStudySession<unknown>(step.sessionId);
  const items = useMemo(
    () => (session && step.kind === 'checklist' ? session.selectedItemIds.map((id) => getChecklistItem(id)).filter((i): i is ChecklistItem => !!i) : []),
    [session?.selectedItemIds, step.kind], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (!session) return <Notice tone="warn">이 단계의 답 저장 공간을 찾을 수 없습니다(브라우저 저장소가 지워졌을 수 있음).</Notice>;
  const View = MODE_DEFINITIONS[session.mode].View;
  return (
    <View session={session} items={items} update={editable ? update : () => undefined} locked={!editable} requestSubmit={onRequestConfirm} embeddedInExam />
  );
}

/**
 * 종합 실전시험 진행 화면(집중 화면).
 * - 정답이 있는 원문·EMR 비교·오답노트·개발자 메뉴로 가는 버튼이 없다. 나가기는 모의시험 화면으로만.
 * - 단계 결과·점수·누락을 최종 제출 전까지 보이지 않는다.
 * - 체크리스트 단계는 EMR 기록 행의 기록 항목 목록을 가린다(표시 정책).
 */
export function MockExamPage({ examId }: { examId: string }) {
  useStorageRevision();
  const exam = getExam(examId);
  const [now, setNow] = useState(() => new Date());
  const [dialog, setDialog] = useState<'confirm' | 'submit' | 'leave' | null>(null);

  const handleTime = useCallback(() => {
    const cur = getExam(examId);
    const t = new Date();
    setNow(t);
    if (!cur || cur.status !== 'in_progress') return;
    const action = checkExpiry(cur, t);
    if (action.kind === 'none' || action.kind === 'part_locked') return;
    if (action.kind === 'total_auto_submit') {
      finalizeMockExam(examId, true, t);
      navigate({ page: 'mockResult', examId });
      return;
    }
    saveExam(applyExpiry(cur, action, t));
  }, [examId]);

  useEffect(() => {
    handleTime();
    const timer = window.setInterval(handleTime, 500);
    document.addEventListener('visibilitychange', handleTime);
    window.addEventListener('focus', handleTime);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleTime);
      window.removeEventListener('focus', handleTime);
    };
  }, [handleTime]);

  if (!exam) {
    return (
      <div className="mx-auto max-w-xl p-6 text-sm text-muted">
        시험을 찾을 수 없습니다. 이 브라우저에서 시작한 시험만 이어서 할 수 있습니다.{' '}
        <a className="text-brand-700 underline" href={hrefOf({ page: 'exam' })}>
          모의시험으로
        </a>
      </div>
    );
  }
  if (exam.status === 'graded' || exam.status === 'submitted') {
    return (
      <div className="mx-auto max-w-xl p-6 text-sm text-muted">
        제출한 시험입니다.{' '}
        <a className="text-brand-700 underline" href={hrefOf({ page: 'mockResult', examId })}>
          결과 보기
        </a>
      </div>
    );
  }
  if (exam.status === 'abandoned') {
    return (
      <div className="mx-auto max-w-xl p-6 text-sm text-muted">
        종료한 시험입니다(채점하지 않음).{' '}
        <a className="text-brand-700 underline" href={hrefOf({ page: 'exam' })}>
          모의시험으로
        </a>
      </div>
    );
  }

  const phase = examPhaseOf(exam);
  const step = exam.steps[exam.currentStep];
  const left = examRemainingMs(exam, now);
  const editable = step ? canEditStep(exam, exam.currentStep, now) : false;
  const stepLocked = step && !editable && step.status === 'active';

  const save = (e: ExamSession) => saveExam(e);
  const confirmStep = () => {
    setDialog(null);
    save(confirmCurrentStep(exam, new Date()));
    window.scrollTo({ top: 0 });
  };
  const submitAll = () => {
    setDialog(null);
    finalizeMockExam(examId, false);
    navigate({ page: 'mockResult', examId });
  };

  const kinds = KINDS.filter((k) => exam.steps.some((s) => s.kind === k));
  const curKind = phase === 'review' ? null : (step?.kind ?? null);
  const skillNames = exam.config.skillIds.map((id) => getSkillById(id)?.name ?? id).join(', ');
  const prevIndex = phase === 'review' ? exam.steps.length - 1 : exam.currentStep - 1;
  const canPrev = exam.config.allowRevisit && prevIndex >= 0 && exam.steps[prevIndex]?.status === 'confirmed';
  const showStepChips = exam.steps.length > kinds.length || exam.config.allowRevisit;

  return (
    <div className="min-h-dvh-safe flex flex-col bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="py-2.5">
          <Bar>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-brand-900">{skillNames}</div>
              <div className="truncate text-xs text-muted">
                {EXAM_TYPE_LABELS[exam.config.examType]} · {EXAM_LEVEL_LABELS[exam.config.level]} ·{' '}
                {phase === 'review' ? '제출 전 확인' : step ? stepTitle(step) : ''}
              </div>
            </div>
            {left !== null && (
              <div
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-sm font-semibold tabular-nums ${left < 60_000 ? 'border-error text-danger-700' : 'border-line text-ink'}`}
                role="timer"
                aria-label={`남은 연습 시간 ${formatDuration(Math.ceil(left / 1000))}`}
              >
                <Clock size={15} aria-hidden /> {formatDuration(Math.ceil(left / 1000))}
              </div>
            )}
            <button type="button" className="btn btn-sm" onClick={() => setDialog('leave')}>
              <LogOut size={14} aria-hidden /> 시험 종료
            </button>
          </Bar>
        </div>
        {/* 단계 표시: 지금 단계만 강조, 점수·정답률·항목 수 없음 */}
        <Bar>
          <ol className="flex w-full items-center gap-1 overflow-x-auto pb-2 text-xs" aria-label="시험 단계">
            {kinds.map((k, i) => {
              const done = exam.steps.filter((s) => s.kind === k).every((s) => s.status === 'confirmed');
              const cur = k === curKind;
              return (
                <li key={k} className="flex shrink-0 items-center gap-1">
                  {i > 0 && <span className="h-px w-4 bg-line" aria-hidden />}
                  <span
                    aria-current={cur ? 'step' : undefined}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${cur ? 'bg-brand-900 font-semibold text-white' : 'text-muted'}`}
                  >
                    {done && !cur ? <CheckCircle2 size={12} aria-hidden /> : <span className="tabular-nums">{i + 1}</span>}
                    {KIND_SHORT[k]}
                    <span className="sr-only">{cur ? '(진행 중)' : done ? '(확정함)' : '(대기)'}</span>
                  </span>
                </li>
              );
            })}
            {phase === 'review' && (
              <li className="flex shrink-0 items-center gap-1">
                <span className="h-px w-4 bg-line" aria-hidden />
                <span aria-current="step" className="rounded-md bg-brand-900 px-2 py-1 font-semibold text-white">
                  제출 전 확인
                </span>
              </li>
            )}
          </ol>
        </Bar>
        {showStepChips && (
          <Bar>
            <ol className="flex w-full gap-1.5 overflow-x-auto pb-2" aria-label="세부 단계">
              {exam.steps.map((s, i) => {
                const can = s.status === 'active' || (s.status === 'confirmed' && exam.config.allowRevisit);
                const cur = i === exam.currentStep;
                return (
                  <li key={s.key} className="shrink-0">
                    <button
                      type="button"
                      disabled={!can || cur}
                      onClick={() => save(goToStep(exam, i, new Date()))}
                      aria-current={cur ? 'step' : undefined}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${cur ? 'border-brand-900 text-brand-900' : 'border-line bg-surface text-muted'}`}
                    >
                      {s.status === 'confirmed' ? <CheckCircle2 size={12} aria-hidden /> : <Circle size={12} aria-hidden />}
                      {i + 1}. {stepTitle(s)}
                      <span className="sr-only">{s.status === 'confirmed' ? '(확정함)' : s.status === 'active' ? '(진행 중)' : '(대기)'}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </Bar>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 md:px-8">
        {exam.locked && (
          <div className="mb-4">
            <Notice tone="warn">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Lock size={14} aria-hidden /> 시험 시간이 끝나 입력을 잠갔습니다.
              </span>{' '}
              쓴 답은 그대로 있습니다. 최종 제출하면 채점합니다.
            </Notice>
          </div>
        )}
        {stepLocked && !exam.locked && (
          <div className="mb-4">
            <Notice tone="warn">이 단계 시간이 끝나 입력을 잠갔습니다. 답은 그대로 있습니다. 확정하고 다음 단계로 가세요.</Notice>
          </div>
        )}
        {phase === 'review' ? (
          <section className="mx-auto max-w-2xl space-y-3">
            <h1 className="text-lg font-semibold text-brand-900">모든 단계를 확정했습니다</h1>
            <p className="text-sm text-muted">
              최종 제출하면 체크리스트·EMR·수기를 한꺼번에 채점하고 결과를 보여 줍니다.
              {exam.config.allowRevisit ? ' 제출 전에는 이전 단계로 돌아가 고칠 수 있습니다.' : ' 실전 설정이라 확정한 단계는 고칠 수 없습니다.'}
            </p>
            <ul className="space-y-1.5 text-sm">
              {exam.steps.map((s, i) => (
                <li key={s.key} className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2">
                  <CheckCircle2 size={15} className="text-brand-700" aria-hidden />
                  {i + 1}. {stepTitle(s)}
                  {s.timedOut && <span className="text-xs text-warn-700">(단계 시간 종료로 확정)</span>}
                </li>
              ))}
            </ul>
          </section>
        ) : step ? (
          <>
            {step.notices.length > 0 && (
              <div className="mb-3">
                <Notice>{step.notices.join(' ')}</Notice>
              </div>
            )}
            <DisplayPolicyProvider policy="exam_hide_emr_fields">
              <StepBody key={step.sessionId} step={step} editable={editable} onRequestConfirm={() => setDialog('confirm')} />
            </DisplayPolicyProvider>
          </>
        ) : null}
      </main>

      {/* 아래 막대: 이전 · 저장 상태 · 단계 확정/최종 제출 */}
      <footer className="pb-safe sticky bottom-0 z-20 border-t border-line bg-surface">
        <div className="py-2.5">
          <Bar>
            {exam.config.allowRevisit && (
              <button type="button" className="btn btn-sm" disabled={!canPrev} onClick={() => save(goToStep(exam, prevIndex, new Date()))}>
                <ArrowLeft size={14} aria-hidden /> 이전 단계
              </button>
            )}
            <div className="min-w-0 flex-1">
              <AutosaveIndicator detail="최종 제출 전까지 정답·점수 비공개" />
            </div>
            {phase === 'review' ? (
              <button type="button" className="btn btn-primary" onClick={() => setDialog('submit')}>
                <Send size={15} aria-hidden /> 최종 제출
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={!step} onClick={() => setDialog('confirm')}>
                <CheckCircle2 size={15} aria-hidden /> {step?.status === 'confirmed' ? '다음으로' : '이 단계 확정'}
              </button>
            )}
          </Bar>
        </div>
      </footer>

      <ConfirmDialog
        open={dialog === 'confirm'}
        title="이 단계를 확정할까요?"
        confirmLabel={step?.status === 'confirmed' ? '다음으로' : '확정하고 다음으로'}
        onConfirm={confirmStep}
        onCancel={() => setDialog(null)}
      >
        {exam.config.allowRevisit
          ? '확정한 뒤에도 최종 제출 전에는 돌아와 고칠 수 있습니다.'
          : '확정하면 이 단계 답은 더 고칠 수 없습니다. 빈 답·일부만 쓴 답도 그대로 제출됩니다.'}
      </ConfirmDialog>
      <LeaveDialog
        open={dialog === 'leave'}
        onClose={() => setDialog(null)}
        onLeave={() => {
          setDialog(null);
          navigate({ page: 'exam' });
        }}
        onAbandon={() => {
          setDialog(null);
          abandonMockExam(examId);
          navigate({ page: 'exam' });
        }}
      />
      <ConfirmDialog open={dialog === 'submit'} title="최종 제출할까요?" confirmLabel="최종 제출" onConfirm={submitAll} onCancel={() => setDialog(null)}>
        제출하면 모든 단계를 채점하고 결과를 엽니다. 제출 뒤에는 답을 고칠 수 없습니다.
      </ConfirmDialog>
    </div>
  );
}
