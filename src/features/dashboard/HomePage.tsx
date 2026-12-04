import { ArrowRight, ChevronRight, PlayCircle, RotateCcw, Timer } from 'lucide-react';
import { hrefOf } from '../../app/useHashRoute';
import { EmptyState } from '../../components/common/states';
import { DIFFICULTY_LABELS, MODE_INFO } from '../../engine/learning';
import { EXAM_TYPE_LABELS } from '../../engine/exam/types';
import { recommendations } from '../../engine/mastery';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { listExams } from '../../storage/exams';
import { listSessions } from '../../storage/sessions';
import { getSkillProgress, listResults } from '../../storage/study-results';
import { scopeName } from '../modes/domain';
import { formatDate } from '../records/format';
import { StorageNotice } from '../settings/StorageNotice';
import { useCompleted, useStarred } from '../settings/useSettings';
import { getAllSkillInfo } from '../skills/skill-info';
import { SkillCard } from '../skills/SkillCard';
import { startPlan, useReviewData } from '../wrong-note/review-data';

/**
 * 홈: 접속하자마자 학습을 이어 가거나 시작하도록.
 * 순서: 이어서 학습 → 실습 단원 → 종합 실전시험 → 오늘의 복습. 실제 저장된 기록만 쓴다(가짜 추천·수치 없음).
 */
export function HomePage() {
  useStorageRevision();
  const completed = useCompleted();
  const starred = useStarred();
  const skills = getAllSkillInfo();
  const sessions = listSessions().filter((s) => s.status === 'in_progress' && !s.examId);
  const openExam = listExams().find((e) => e.status === 'in_progress');
  const lastResult = listResults()[0];
  const data = useReviewData();
  const recs = recommendations(data.items, data.attempts, [...starred], data.settings, Date.now(), { limit: 5 });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-brand-900">NURSING STEP</h1>
        <p className="mt-1 text-sm text-muted">
          기본간호학 실기시험 대비
          {lastResult ? (
            <>
              {' '}
              · 최근 학습 {formatDate(lastResult.finishedAt)} ({scopeName(lastResult.skillId)} {MODE_INFO[lastResult.mode].label})
            </>
          ) : (
            ' · 아직 학습 기록이 없습니다'
          )}
        </p>
      </header>

      {/* 이어서 학습하기: 저장된 세션·시험이 있을 때만 */}
      {(openExam || sessions.length > 0) && (
        <section aria-labelledby="continue-h">
          <h2 id="continue-h" className="mb-2 text-lg font-semibold text-ink">
            이어서 학습하기
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-brand-600 bg-surface">
            {openExam && (
              <li>
                <a href={hrefOf({ page: 'mock', examId: openExam.examId })} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-brand-50">
                  <Timer size={20} className="shrink-0 text-brand-700" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm">
                    <b className="text-ink">진행 중인 종합 실전시험</b> · {EXAM_TYPE_LABELS[openExam.config.examType]} ·{' '}
                    {openExam.config.skillIds.map(scopeName).join(', ')}
                    <span className="block text-xs text-muted">
                      {openExam.currentStep + 1}/{openExam.steps.length}단계 · 마지막 저장 {formatDate(openExam.updatedAt)}
                    </span>
                  </span>
                  <span className="btn btn-primary btn-sm">시험 계속</span>
                </a>
              </li>
            )}
            {sessions.slice(0, 3).map((s) => (
              <li key={s.id}>
                <a href={hrefOf({ page: 'session', sessionId: s.id })} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-brand-50">
                  <PlayCircle size={20} className="shrink-0 text-brand-700" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm">
                    <b className="text-ink">{scopeName(s.skillId)}</b> · {MODE_INFO[s.mode].label} ({DIFFICULTY_LABELS[s.difficulty]})
                    <span className="block text-xs text-muted">
                      {s.selectedItemIds.length > 1 &&
                        !(s.mode === 'full_write' || s.difficulty === 'exam') &&
                        `${Math.min(s.currentIndex + 1, s.selectedItemIds.length)}번째 문제 · `}
                      마지막 저장 {formatDate(s.updatedAt)}
                    </span>
                  </span>
                  <span className="btn btn-sm">이어서 학습</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!openExam && sessions.length === 0 && !lastResult && (
        <EmptyState
          title="처음이라면 이렇게 시작하세요"
          action={
            <a className="btn btn-primary btn-sm" href={hrefOf({ page: 'learn' })}>
              실습 고르기 <ArrowRight size={14} aria-hidden />
            </a>
          }
        >
          실습 하나를 골라 <b>01 원문 익히기</b>로 체크리스트를 읽고, 순서 익히기 → 실전 대비 → EMR·수기 → 종합 실전시험 순서로 넘어가면 됩니다.
        </EmptyState>
      )}

      <section aria-labelledby="skills-h">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="skills-h" className="text-lg font-semibold text-ink">
            실습 단원
          </h2>
          <a className="text-sm text-brand-700 hover:underline" href={hrefOf({ page: 'learn' })}>
            전체 보기
          </a>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {skills.map((s) => (
            <SkillCard
              key={s.id}
              info={s}
              progress={getSkillProgress(s.id, completed)}
              activeSessionId={sessions.find((x) => x.skillId === s.id && MODE_INFO[x.mode].domain === 'checklist')?.id ?? null}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="mock-h" className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="mock-h" className="text-lg font-semibold text-ink">
              종합 실전시험
            </h2>
            <ol className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted" aria-label="시험 흐름">
              <li>체크리스트</li>
              <li aria-hidden>→</li>
              <li>EMR</li>
              <li aria-hidden>→</li>
              <li>수기 시험</li>
              <li aria-hidden>→</li>
              <li>최종 제출 뒤 통합 결과</li>
            </ol>
          </div>
          {openExam ? (
            <a className="btn" href={hrefOf({ page: 'mock', examId: openExam.examId })}>
              진행 중인 시험 계속
            </a>
          ) : (
            <a className="btn btn-primary" href={hrefOf({ page: 'exam' })}>
              모의시험 설정 <ChevronRight size={15} aria-hidden />
            </a>
          )}
        </div>
      </section>

      <section aria-labelledby="review-h">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="review-h" className="text-lg font-semibold text-ink">
            오늘의 복습
          </h2>
          <a className="text-sm text-brand-700 hover:underline" href={hrefOf({ page: 'wrong' })}>
            오답노트
          </a>
        </div>
        {recs.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-3 text-sm text-muted">
            아직 복습할 항목이 없습니다. 학습·시험 결과가 쌓이면 틀린 항목과 복습일이 된 항목을 이유와 함께 보여 줍니다.
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {recs.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-ink">{r.title}</div>
                  <ul className="text-xs text-muted">
                    {r.reasons.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => startPlan(r.plan)}>
                  <RotateCcw size={14} aria-hidden /> 복습 시작
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <StorageNotice />
      <p className="text-xs text-muted">모든 점수는 웹 학습용 연습 점수이며 학교 공식 채점 기준이 아닙니다. 학교 시험 학습용이며 실제 임상 지침이 아닙니다.</p>
    </div>
  );
}
