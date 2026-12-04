import { ArrowLeft, Clock, Lock, Send } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { hrefOf, navigate } from '../../app/useHashRoute';
import { AutosaveIndicator, ErrorState } from '../../components/common/states';
import { ConfirmDialog, Kbd, Notice } from '../../components/common/ui';
import { buildStudyResult, DIFFICULTY_LABELS, formatDuration, isExpired, newId, type StudySession } from '../../engine/learning';
import { useExamTimer } from '../../hooks/useExamTimer';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useStudySession } from '../../hooks/useStudySession';
import { getChecklistItem } from '../../repositories/database-repository';
import { backHref, backRoute, sessionTitle } from '../modes/domain';
import { saveSession } from '../../storage/sessions';
import { saveResult } from '../../storage/study-results';
import { MODE_DEFINITIONS } from '../modes/registry';
import { isExamSession } from '../modes/types';
import type { ChecklistItem } from '../../types';

/**
 * 학습·시험 세션 집중 화면. 주 메뉴·힌트 메뉴를 보이지 않는다.
 * 답은 바뀔 때마다 저장된다. 시간 제한은 마감 시각 기준이며, 끝나면 자동 제출하거나 입력을 잠근다(답은 보존).
 */
export function SessionPage({ sessionId }: { sessionId: string }) {
  const [session, update] = useStudySession<unknown>(sessionId);
  const [confirm, setConfirm] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const items = useMemo(
    () => (session ? session.selectedItemIds.map((id) => getChecklistItem(id)).filter((i): i is ChecklistItem => !!i) : []),
    [session?.selectedItemIds], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const submit = useCallback(
    (timedOut: boolean) => {
      if (!session || session.status === 'submitted') return;
      const def = MODE_DEFINITIONS[session.mode];
      const now = new Date();
      const out = def.finalize(session, items);
      if (!out) {
        saveSession({ ...session, status: 'submitted', submittedAt: now.toISOString(), updatedAt: now.toISOString() });
        navigate(backRoute(session));
        return;
      }
      try {
        const result = buildStudyResult(session, out.rows, {
          id: newId('res'),
          orderMatters: out.orderMatters,
          now,
          timedOut,
          partialSubmission: out.partial,
          sequence: out.sequence,
          gradingModeUsed: out.gradingModeUsed,
          scenarioId: out.scenarioId ?? null,
        });
        saveResult(result);
        saveSession({ ...session, status: 'submitted', submittedAt: now.toISOString(), updatedAt: now.toISOString(), resultId: result.id });
        navigate({ page: 'result', resultId: result.id });
      } catch (e) {
        setSubmitError(e instanceof Error ? e.message : String(e));
      }
    },
    [session, items],
  );

  const onExpire = useCallback(() => {
    if (!session || session.status !== 'in_progress') return;
    if (session.timer.onExpire === 'auto_submit') submit(true);
    else update((s) => ({ ...s, status: 'expired' }));
  }, [session, submit, update]);

  const left = useExamTimer(session?.deadlineAt ?? null, session?.status === 'in_progress', onExpire);

  useKeyboardShortcuts({
    'Ctrl+Enter': () => {
      if (!session || session.status === 'submitted' || session.status === 'abandoned') return;
      const def = MODE_DEFINITIONS[session.mode];
      if (!def.canSubmit || def.canSubmit(session as StudySession<never>, items) === true) setConfirm(true);
    },
  });

  if (!session) {
    return (
      <div className="mx-auto max-w-xl p-4 md:p-6">
        <ErrorState
          title="학습 세션을 찾을 수 없습니다"
          action={
            <div className="flex flex-wrap gap-2">
              <a className="btn btn-sm" href="#/">
                홈으로
              </a>
              <a className="btn btn-sm" href={hrefOf({ page: 'learn' })}>
                실습 목록
              </a>
            </div>
          }
        >
          이 브라우저에서 시작한 세션만 이어서 할 수 있습니다. 브라우저 데이터를 지웠거나 다른 기기에서 시작한 세션일 수 있습니다. 다른 학습 기록은
          그대로입니다.
        </ErrorState>
      </div>
    );
  }

  // 종합 실전시험의 단계 세션은 시험 화면에서만 연다(단독 제출·정답 확인 방지)
  if (session.examId) {
    return (
      <div className="mx-auto max-w-xl p-6 text-sm text-muted">
        종합 실전시험의 한 단계입니다. 시험 화면에서 이어서 하세요.{' '}
        <a className="text-brand-700 underline" href={hrefOf({ page: 'mock', examId: session.examId })}>
          시험으로 돌아가기
        </a>
      </div>
    );
  }

  const def = MODE_DEFINITIONS[session.mode];
  const exam = isExamSession(session);
  const locked = session.status === 'expired' || (session.status === 'in_progress' && session.timer.onExpire === 'lock' && isExpired(session));
  const finished = session.status === 'submitted' || session.status === 'abandoned';
  const canSubmit = def.canSubmit ? def.canSubmit(session as StudySession<never>, items) : true;
  const isReading = session.mode === 'original' || session.mode === 'emr_reference' || session.mode === 'w_reference';
  const View = def.View;

  return (
    <div className="min-h-dvh-safe bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-8">
          <a href={backHref(session)} className="btn btn-sm" aria-label="나가기(진행 내용은 저장됨)">
            <ArrowLeft size={15} aria-hidden /> 나가기
          </a>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-brand-900">{sessionTitle(session)}</div>
            <div className="text-xs text-muted">
              {DIFFICULTY_LABELS[session.difficulty]}
              {exam && ' · 제출 전까지 정답 비공개'} · <AutosaveIndicator />
            </div>
          </div>
          {left !== null && (
            <div
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-sm font-semibold tabular-nums ${left < 60_000 ? 'border-danger-700 text-danger-700' : 'border-line text-ink'}`}
              role="timer"
              aria-label={`남은 연습 시간 ${formatDuration(left / 1000)}`}
            >
              <Clock size={15} aria-hidden /> {formatDuration(Math.ceil(left / 1000))}
              <span className="sr-only">남음</span>
            </div>
          )}
          {!finished && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={canSubmit !== true}
              title={canSubmit === true ? undefined : canSubmit}
              onClick={() => setConfirm(true)}
            >
              <Send size={14} aria-hidden /> {isReading ? '학습 마침' : (def.submitLabel ?? '제출')} <Kbd>Ctrl+Enter</Kbd>
            </button>
          )}
        </div>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-4 py-5 md:px-8">
        {locked && (
          <div className="mb-4">
            <Notice tone="warn">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Lock size={14} aria-hidden /> 시간이 끝나 입력을 잠갔습니다.
              </span>{' '}
              쓴 답은 그대로 남아 있습니다. 제출하면 채점합니다.
            </Notice>
          </div>
        )}
        {finished && (
          <div className="mb-4">
            <Notice>
              {session.status === 'abandoned' ? '중단한 세션입니다(결과 없음).' : '제출한 세션입니다.'}{' '}
              {session.resultId && (
                <a className="text-brand-700 underline" href={hrefOf({ page: 'result', resultId: session.resultId })}>
                  결과 보기
                </a>
              )}
            </Notice>
          </div>
        )}
        {submitError && (
          <div className="mb-4">
            <ErrorState title="제출하지 못했습니다">
              쓴 답은 이 화면에 남아 있습니다. 잠시 뒤 다시 제출하세요. 계속되면 설정에서 기록을 내보내 두세요.
              <span className="mt-1 block text-xs opacity-80">({submitError})</span>
            </ErrorState>
          </div>
        )}
        {canSubmit !== true && !finished && <p className="mb-3 text-xs text-muted">{canSubmit}</p>}
        <View
          session={session}
          items={items}
          update={update}
          locked={locked || finished}
          requestSubmit={() => canSubmit === true && !finished && setConfirm(true)}
        />
      </main>

      <ConfirmDialog
        open={confirm}
        title={isReading ? '원문 학습을 마칠까요?' : '제출할까요?'}
        confirmLabel={isReading ? '마치기' : '제출'}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          submit(false);
        }}
      >
        {isReading
          ? '완료 표시와 별표는 이미 저장되어 있습니다.'
          : '제출하면 이 세션의 답은 고칠 수 없습니다. 풀지 않은 문제는 미응답·누락으로 채점합니다. 점수는 웹 학습용 연습 점수입니다.'}
      </ConfirmDialog>
    </div>
  );
}
