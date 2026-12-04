import { NotebookPen, RotateCcw, Star } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { Badge } from '../../components/common/Badge';
import { PageHeader } from '../../components/common/states';
import { toast } from '../../components/common/toast';
import { Notice, Pct, Segmented, StatusBadge } from '../../components/common/ui';
import {
  buildExamReport,
  EXAM_LEVEL_LABELS,
  EXAM_PART_LABELS,
  EXAM_TYPE_LABELS,
  weightedAccuracy,
  type ExamPartKind,
  type PartSummary,
} from '../../engine/exam';
import { GRADING_MODE_INFO, SCORE_DISCLAIMER, getEMRRule } from '../../engine/grading';
import { ERROR_TYPE_LABELS, WRITTEN_SCOPE_ID, type ResultRow, type StudyResult } from '../../engine/learning';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getSkillById } from '../../repositories/database-repository';
import { addStars } from './stars';
import { getExam } from '../../storage/exams';
import { EmrResultView } from '../emr/EmrResultView';
import { formatDate, formatSeconds } from '../records/format';
import { KeyErrors, pendingCount } from '../results/KeyErrors';
import { ResultPage } from '../results/ResultPage';
import { startStudySession } from '../setup/start';
import { WrittenResultView } from '../written-exam/WrittenResultView';
import { examResults, startMockExam } from './exam-controller';

type Tab = 'summary' | ExamPartKind | 'weak';

const isWrong = (r: ResultRow) => r.judgedBy !== 'self' && (r.status === 'incorrect' || r.status === 'partial' || r.status === 'missing' || r.orderError);

function PartCard({ p }: { p: PartSummary }) {
  if (p.evaluated === 0) {
    // 평가된 행이 없으면 점수를 0이나 100으로 보이지 않는다
    return (
      <div className="rounded-md border border-dashed border-line bg-surface p-3 text-sm">
        <div className="font-semibold text-brand-900">{EXAM_PART_LABELS[p.kind]}</div>
        <p className="mt-2 text-muted">
          확정 평가 행이 없어 점수를 표시하지 않습니다. 판정 보류 {p.review + p.ungraded}개 · 해당 없음 {p.notApplicable}개.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-md border border-line bg-surface p-3">
      <div className="text-sm font-semibold text-brand-900">{EXAM_PART_LABELS[p.kind]}</div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">{p.kind === 'checklist' ? '수행 행동 정확도' : p.kind === 'emr' ? 'EMR 기록 정확도' : '수기 정확도'}</dt>
        <dd className="text-right font-semibold tabular-nums">
          <Pct value={p.accuracy} />
        </dd>
        {p.kind === 'checklist' && (
          <>
            <dt className="text-muted">수행 순서 정확도(쓴 행 기준)</dt>
            <dd className="text-right font-semibold tabular-nums">
              <Pct value={p.orderAccuracy} />
            </dd>
          </>
        )}
        <dt className="text-muted">확정 평가 행</dt>
        <dd className="text-right tabular-nums">{p.evaluated}</dd>
        <dt className="text-muted">정답 · 부분 · 오답</dt>
        <dd className="text-right tabular-nums">
          {p.correct} · {p.partial} · {p.incorrect}
        </dd>
        <dt className="text-muted">누락</dt>
        <dd className="text-right tabular-nums">{p.missing}</dd>
        <dt className="text-muted">판정 보류(검토 필요·미채점)</dt>
        <dd className="text-right tabular-nums">
          {p.review} · {p.ungraded}
        </dd>
        <dt className="text-muted">연습 점수</dt>
        <dd className="text-right tabular-nums">{p.practiceScore === null ? '—' : `${p.practiceScore} / ${p.maxPracticeScore}`}</dd>
      </dl>
    </div>
  );
}

function detail(r: StudyResult) {
  if (r.domain === 'emr') return <EmrResultView result={r} />;
  if (r.domain === 'written') return <WrittenResultView result={r} />;
  return <ResultPage resultId={r.id} />;
}

/** 종합 실전시험 결과(최종 제출 뒤에만 정답·채점 결과 공개) */
export function MockResultPage({ examId }: { examId: string }) {
  useStorageRevision();
  const [tab, setTab] = useState<Tab>('summary');
  const [weights, setWeights] = useState<Record<ExamPartKind, number>>({
    checklist: 0,
    emr: 0,
    written: 0,
  });
  const exam = getExam(examId);
  if (!exam) return <p className="text-sm text-muted">시험을 찾을 수 없습니다.</p>;
  if (exam.status !== 'graded') {
    return (
      <p className="text-sm text-muted">
        아직 최종 제출하지 않은 시험입니다. 결과는 최종 제출 뒤에 볼 수 있습니다.{' '}
        {exam.status === 'in_progress' && (
          <a className="text-brand-700 underline" href={hrefOf({ page: 'mock', examId })}>
            시험으로
          </a>
        )}
      </p>
    );
  }
  const results = examResults(exam);
  const report = buildExamReport(exam, results);
  const weighted = weightedAccuracy(report, weights);
  const skillNames = exam.config.skillIds.map((s) => getSkillById(s)?.name ?? s).join(', ');
  const duration = exam.submittedAt ? Math.round((new Date(exam.submittedAt).getTime() - new Date(exam.startedAt).getTime()) / 1000) : null;
  const byKind = (k: ExamPartKind) => results.filter((r) => exam.steps.find((s) => s.sessionId === r.sessionId)?.kind === k);
  const weak = results.flatMap((r) => r.rows.filter(isWrong).map((row) => ({ r, row })));

  const tabs: Array<{ value: Tab; label: string }> = [
    { value: 'summary', label: '전체 요약' },
    ...report.parts.map((p) => ({
      value: p.kind as Tab,
      label: `${EXAM_PART_LABELS[p.kind]} 결과`,
    })),
    { value: 'weak', label: `취약 항목 ${weak.length}` },
  ];

  const retryChecklist = (r: StudyResult) => {
    const ids = [...new Set(r.rows.filter(isWrong).map((x) => x.itemId))];
    startStudySession({
      skillId: r.skillId,
      mode: 'step_write',
      range: { kind: 'manual', itemIds: ids },
      itemIds: ids,
      difficulty: 'basic',
      gradingMode: exam.config.gradingMode,
      conditions: {},
      timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
    });
  };
  const retryEmr = (r: StudyResult) => {
    const ids = (getEMRRule(r.skillId)?.fields ?? []).map((f) => `emr:${r.skillId}:${f.fieldId}`);
    startStudySession({
      skillId: r.skillId,
      mode: 'emr_recall',
      range: { kind: 'all' },
      itemIds: ids,
      difficulty: 'exam',
      gradingMode: exam.config.gradingMode,
      conditions: {},
      timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
    });
  };
  const retryWritten = (r: StudyResult) => {
    const ids = [...new Set(r.rows.filter(isWrong).map((x) => x.itemId))];
    startStudySession({
      skillId: WRITTEN_SCOPE_ID,
      mode: 'w_write',
      range: { kind: 'manual', itemIds: ids },
      itemIds: ids,
      difficulty: 'exam',
      gradingMode: exam.config.gradingMode,
      conditions: {},
      timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
    });
  };

  const allRows = results.flatMap((r) => r.rows);
  const pending = pendingCount(allRows);
  const domainLabel = (r: StudyResult) => (r.domain === 'emr' ? 'EMR' : r.domain === 'written' ? '수기' : '체크리스트');
  const rowRefs = new Map(results.flatMap((r) => r.rows.map((row) => [row, `${domainLabel(r)} ${row.number}`] as const)));

  return (
    <div className="space-y-4">
      <PageHeader
        crumbs={[{ label: '모의시험', href: hrefOf({ page: 'exam' }) }, { label: '결과' }]}
        title={`종합시험 결과 — ${EXAM_TYPE_LABELS[exam.config.examType]}`}
        description={
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <span>{skillNames}</span>
            <span>{formatDate(exam.startedAt)}</span>
            <span>{EXAM_LEVEL_LABELS[exam.config.level]}</span>
            <span>채점: {GRADING_MODE_INFO[exam.config.gradingMode].label}</span>
            {exam.timedOut && <Badge tone="warn">시간 종료로 자동 제출</Badge>}
            <span>데이터 {exam.dataVersion}</span>
          </span>
        }
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <HeadStat label="소요 시간" value={duration !== null ? formatSeconds(duration) : '—'} />
        <HeadStat
          label="학습 점수(연습)"
          value={report.practiceScore === null ? '—' : `${report.practiceScore} / ${report.maxPracticeScore}`}
          note="확정 판정만 · 공식 점수 아님"
        />
        <HeadStat label="평가 가능 범위" value={<Pct value={report.evaluableRatio} />} note="해당 없음 제외 행 중 확정 판정" />
        <HeadStat label="주요 오류" value={weak.length} note="오답·부분·누락·순서" />
        <HeadStat label="검토 필요·미채점" value={pending} note="점수에서 뺌" />
      </div>
      <Notice>{SCORE_DISCLAIMER} 영역별로 따로 보입니다. 검토 필요·미채점은 판정 보류로 확정 점수에서 뺐습니다.</Notice>
      <Segmented name="결과 탭" value={tab} onChange={setTab} options={tabs} />

      {tab === 'summary' && (
        <div className="space-y-3">
          <KeyErrors rows={allRows} refOf={(row) => rowRefs.get(row) ?? row.number} />
          <div className="grid gap-3 md:grid-cols-3">
            {report.parts.map((p) => (
              <PartCard key={p.kind} p={p} />
            ))}
          </div>
          <div className="rounded-md border border-line bg-surface p-3 text-sm">
            <div>
              평가 가능 범위:{' '}
              <b>
                <Pct value={report.evaluableRatio} />
              </b>{' '}
              (해당 없음 제외 행 중 확정 판정 행) · 검토 필요 {report.reviewCount} · 미채점 {report.ungradedCount}
            </div>
            <div>확정 연습 점수 합: {report.practiceScore === null ? '—' : `${report.practiceScore} / ${report.maxPracticeScore}`}</div>
            <details className="mt-2">
              <summary className="cursor-pointer text-brand-700">학습용 가중치로 합친 정확도(선택)</summary>
              <div className="mt-2 flex flex-wrap gap-3">
                {report.parts.map((p) => (
                  <label key={p.kind} className="inline-flex items-center gap-1.5">
                    {EXAM_PART_LABELS[p.kind]}
                    <input
                      type="number"
                      min={0}
                      max={10}
                      className="field w-16"
                      value={weights[p.kind]}
                      onChange={(e) =>
                        setWeights((w) => ({
                          ...w,
                          [p.kind]: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2">
                가중 정확도:{' '}
                <b>
                  <Pct value={weighted} />
                </b>{' '}
                <span className="text-xs text-muted">(사용자가 고른 학습용 가중치. 학교 공식 배점 아님)</span>
              </p>
            </details>
          </div>
          {exam.scopeNotices.length > 0 && <Notice>시험 시작 때 안내한 평가 범위: {exam.scopeNotices.join(' ')}</Notice>}
        </div>
      )}

      {(tab === 'checklist' || tab === 'emr' || tab === 'written') && (
        <div className="space-y-6">
          {byKind(tab).map((r) => (
            <section key={r.id} className="border-t border-line pt-4 first:border-t-0 first:pt-0">
              {detail(r)}
            </section>
          ))}
          {byKind(tab).length === 0 && <p className="text-sm text-muted">이 영역 결과가 없습니다.</p>}
        </div>
      )}

      {tab === 'weak' && (
        <div>
          {weak.length === 0 ? (
            <p className="text-sm text-muted">확정 오답·부분·누락·순서 오류가 없습니다(판정 보류 항목은 따로).</p>
          ) : (
            <>
              <button
                type="button"
                className="btn mb-3"
                onClick={() => {
                  addStars(weak.map((w) => w.row.itemId));
                  toast('취약 항목에 별표를 달았습니다');
                }}
              >
                <Star size={15} aria-hidden /> 취약 항목 모두 별표
              </button>
              <ul className="space-y-1.5">
                {weak.map(({ r, row }) => (
                  <li key={`${r.id}-${row.key}`} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm">
                    <Badge>{r.domain === 'emr' ? 'EMR' : r.domain === 'written' ? '수기' : '체크리스트'}</Badge>
                    <span className="font-semibold text-brand-900">{row.number}</span>
                    <StatusBadge status={row.status} />
                    {row.orderError && <Badge tone="warn">순서 오류</Badge>}
                    {(row.errorTypes ?? []).map((e) => (
                      <span key={e} className="text-xs text-muted">
                        {ERROR_TYPE_LABELS[e]}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <nav aria-label="다음 학습" className="border-t border-line pt-4">
        <h2 className="mb-2 text-sm font-semibold text-ink">다시 학습하기</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              startMockExam(
                {
                  ...exam.config,
                  skillIds: exam.config.examType === 'random' ? [] : exam.config.skillIds,
                },
                exam.scopeNotices,
              )
            }
          >
            <RotateCcw size={15} aria-hidden /> 같은 설정으로 다시 시험
          </button>
          {byKind('checklist').map((r) => (
            <button key={r.id} type="button" className="btn" disabled={!r.rows.some(isWrong)} onClick={() => retryChecklist(r)}>
              {getSkillById(r.skillId)?.name} 틀린 체크리스트 항목 복습
            </button>
          ))}
          {byKind('emr').map((r) => (
            <button key={r.id} type="button" className="btn" disabled={!r.rows.some(isWrong)} onClick={() => retryEmr(r)}>
              {getSkillById(r.skillId)?.name} EMR 무힌트 다시 쓰기
            </button>
          ))}
          {byKind('written').map((r) => (
            <button key={r.id} type="button" className="btn" disabled={!r.rows.some(isWrong)} onClick={() => retryWritten(r)}>
              수기 오답 다시 시험
            </button>
          ))}
          <a className="btn" href={hrefOf({ page: 'exam' })}>
            다른 실습 선택
          </a>
          <a className="btn" href={hrefOf({ page: 'wrong' })}>
            <NotebookPen size={15} aria-hidden /> 오답노트
          </a>
        </div>
      </nav>
    </div>
  );
}

function HeadStat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-lg font-semibold tabular-nums text-brand-900">{value}</div>
      {note && <div className="text-[11px] text-muted">{note}</div>}
    </div>
  );
}
