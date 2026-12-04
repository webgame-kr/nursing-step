import { RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { Badge } from '../../components/common/Badge';
import { FilterChips, PageHeader } from '../../components/common/states';
import { Notice, Pct, StatusBadge } from '../../components/common/ui';
import { GRADING_MODE_INFO } from '../../engine/grading';
import { DIFFICULTY_LABELS, ERROR_TYPE_LABELS, MODE_INFO, SELF_RATING_LABELS, wrongItemIds, type ResultRow, type StudyResult } from '../../engine/learning';
import { getWrittenQuestion, topicIdOfItem, writtenRuleVersion } from '../../engine/written';
import { formatDate, formatSeconds } from '../records/format';
import { useSettings } from '../settings/useSettings';
import { scopeName } from '../modes/domain';
import { startWrittenSession } from './start-written';

/**
 * 수기 시험 결과(§29). 제출 뒤에만 정답·판정을 보인다.
 * 문제 · 내 답 · 자료집 원문 · 맞힌/빠뜨린/잘못 쓴 개념 · 수치 오류 · 계산 평가 · 비교 대상 오류 · 검토 사유 · 출처.
 */

type Filter = 'all' | 'wrong' | 'review' | 'correct';
const FILTERS: Array<{ value: Filter; label: string; test: (r: ResultRow) => boolean }> = [
  { value: 'all', label: '전체', test: () => true },
  { value: 'wrong', label: '틀림', test: (r) => r.status === 'incorrect' || r.status === 'partial' || r.status === 'unanswered' },
  { value: 'review', label: '검토·미채점', test: (r) => r.status === 'uncertain' || r.status === 'ungraded' },
  { value: 'correct', label: '정답', test: (r) => r.status === 'correct' },
];

function Stat({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className="bg-surface px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`font-semibold tabular-nums text-brand-900 ${strong ? 'text-2xl' : 'text-lg'}`}>{value}</dd>
    </div>
  );
}

function Line({ label, items, tone }: { label: string; items: string[]; tone?: 'danger' | 'ok' }) {
  if (items.length === 0) return null;
  return (
    <p className="text-sm">
      <span className="text-xs text-muted">{label}: </span>
      <span className={tone === 'danger' ? 'text-danger-700' : tone === 'ok' ? 'text-brand-700' : ''}>{items.join(', ')}</span>
    </p>
  );
}

function RowCard({ row, self }: { row: ResultRow; self?: string }) {
  const { fontSize } = useSettings();
  const q = row.questionId ? getWrittenQuestion(row.questionId) : undefined;
  const calc = q?.calculation;
  return (
    <li className="space-y-2 px-3 py-3 md:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-sm text-brand-900">{row.number}</b>
        {row.judgedBy === 'self' ? <Badge tone="brand">자기평가: {self ?? '평가 안 함'}</Badge> : <StatusBadge status={row.status} />}
        {q?.isVariant && <Badge>추가 연습 문제</Badge>}
        <span className="text-xs text-muted">{row.sourceRef}</span>
      </div>
      {q && <p className="text-sm font-medium leading-relaxed">{q.prompt}</p>}
      <div className={`grid gap-3 ${row.judgedBy !== 'self' ? 'lg:grid-cols-2' : ''}`}>
        {row.judgedBy !== 'self' && (
          <div>
            <div className="text-xs text-muted">내 답</div>
            <p className="whitespace-pre-line rounded border border-line bg-canvas px-2 py-1.5 text-sm" style={{ fontSize }}>
              {row.userAnswer.trim() ? row.userAnswer : <span className="text-muted">(쓰지 않음)</span>}
            </p>
          </div>
        )}
        <details open={row.status !== 'correct'}>
          <summary className="cursor-pointer text-xs text-brand-700">자료집 원문(정답 근거)</summary>
          <p className="original-text mt-1 whitespace-pre-line rounded border border-brand-100 bg-brand-50 px-2 py-1.5 leading-relaxed" style={{ fontSize }}>
            {row.originalText}
          </p>
        </details>
      </div>
      <Line label="맞힌 개념" items={row.matchedConcepts} tone="ok" />
      <Line label="빠뜨린 개념" items={row.missingConcepts} tone="danger" />
      <Line label="잘못 쓴 개념" items={row.incorrectConcepts} tone="danger" />
      <Line label="수치·단위" items={row.numericErrors} tone="danger" />
      <Line label="반대·대상 연결 오류" items={row.contradictions} tone="danger" />
      {calc && (
        <p className="text-sm">
          <span className="text-xs text-muted">계산 평가: </span>
          {calc.volumeMl}mL × {calc.dropFactor}gtt/mL ÷ {calc.durationMinutes}분({calc.hours}시간) = {Math.round(calc.exact * 100) / 100}gtt/min ·{' '}
          {calc.roundingNote}
        </p>
      )}
      {row.reviewReason && (
        <p className="text-sm text-warn-700">
          <span className="text-xs">검토·미채점 사유: </span>
          {row.reviewReason}
        </p>
      )}
      {row.feedback.length > 0 && <p className="text-xs text-muted">{row.feedback.join(' · ')}</p>}
      {row.errorTypes && row.errorTypes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {row.errorTypes.map((e) => (
            <Badge key={e} tone="warn">
              {ERROR_TYPE_LABELS[e]}
            </Badge>
          ))}
        </div>
      )}
    </li>
  );
}

export function WrittenResultView({ result: r }: { result: StudyResult }) {
  const [filter, setFilter] = useState<Filter>('all');
  const info = MODE_INFO[r.mode];
  const s = r.summary;
  const isSelf = r.mode === 'w_cover';
  const wrongTopics = [
    ...new Set(
      wrongItemIds(r)
        .map((id) => topicIdOfItem(id))
        .filter((t): t is string => !!t),
    ),
  ];
  const rows = r.rows.filter(FILTERS.find((f) => f.value === filter)!.test);
  const wrongRows = isSelf ? [] : r.rows.filter(FILTERS[1]!.test);

  const retryWrong = () => {
    const qs = r.rows
      .filter((row) => wrongTopics.includes(topicIdOfItem(row.itemId) ?? ''))
      .map((row) => (row.questionId ? getWrittenQuestion(row.questionId) : undefined))
      .filter((q): q is NonNullable<typeof q> => !!q && q.availability === 'gradable');
    const uniq = qs.filter((q, i) => qs.findIndex((x) => x.questionId === q.questionId) === i);
    startWrittenSession({
      mode: uniq.every((q) => q.kind === 'calculation') && uniq.length > 0 ? 'w_calc' : 'w_write',
      topicIds: wrongTopics,
      questions: uniq,
      difficulty: 'exam',
      gradingMode: r.gradingMode ?? 'strict_semantic',
      timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
      rangeLabel: '이전 오답 주제',
      requested: null,
      available: null,
    });
  };

  return (
    <div>
      <PageHeader title={`수기 결과 — ${info.label}`} crumbs={[{ label: '수기 시험', href: hrefOf({ page: 'writtenExam' }) }, { label: '결과' }]} />
      <p className="-mt-3 mb-4 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
        <span>{scopeName(r.skillId)}</span>
        <span>{DIFFICULTY_LABELS[r.difficulty]}</span>
        {r.gradingMode && <span>채점: {GRADING_MODE_INFO[r.gradingMode].label}</span>}
        <span>걸린 시간 {formatSeconds(r.durationSec)}</span>
        <span>{formatDate(r.finishedAt)}</span>
        {r.timedOut && <Badge tone="warn">시간 종료로 자동 제출</Badge>}
        {r.partialSubmission && <Badge>일부 미응답</Badge>}
        <span>규칙 {r.gradingRuleVersion ?? writtenRuleVersion() ?? '—'}</span>
      </p>

      {isSelf ? (
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line">
          {(['remembered', 'partial', 'forgot'] as const).map((k) => (
            <Stat key={k} label={SELF_RATING_LABELS[k]} value={Object.values(r.selfRatings).filter((v) => v === k).length} />
          ))}
        </dl>
      ) : (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
          <Stat strong label="정확도(연습)" value={<Pct value={s.actionAccuracy} />} />
          <Stat label="평가한 문제" value={s.evaluated} />
          <Stat label="정답" value={s.correct} />
          <Stat label="부분 정답" value={s.partial} />
          <Stat label="오답·미응답" value={s.incorrect} />
          <Stat label="검토 필요·미채점" value={s.review + s.ungraded} />
        </dl>
      )}
      {!isSelf && wrongRows.length > 0 && (
        <div className="mt-3 rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">
          <b>먼저 복습할 문제</b>
          <ul className="mt-1 list-disc pl-5">
            {wrongRows.map((row) => (
              <li key={row.key}>
                {row.number} — {row.missingConcepts.length > 0 ? `빠뜨린 개념 ${row.missingConcepts.join(', ')}` : ''}
                {row.numericErrors.length > 0 ? ` 수치·단위 ${row.numericErrors.join(', ')}` : ''}
                {row.missingConcepts.length === 0 && row.numericErrors.length === 0 ? (row.status === 'unanswered' ? '쓰지 않음' : '오답') : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3">
        <Notice>
          {isSelf ? '자기평가 결과입니다. 자동 채점과 섞지 않습니다.' : r.scoreDisclaimer} 검토 필요·미채점 문제는 정답으로 세지 않았습니다. 문제는 자료집 기반
          연습 문제이며 학교 기출이 아닙니다.
          {s.practiceScore !== null && !isSelf && ` 연습 점수 ${s.practiceScore} / ${s.maxPracticeScore}.`}
        </Notice>
      </div>

      <div className="my-4 flex flex-wrap gap-2">
        {!isSelf && (
          <button type="button" className="btn btn-primary" disabled={wrongTopics.length === 0} onClick={retryWrong}>
            <RotateCcw size={15} aria-hidden /> 틀린 주제만 다시 시험 ({wrongTopics.length})
          </button>
        )}
        <a className="btn" href={hrefOf({ page: 'writtenExam' })}>
          새로 설정
        </a>
      </div>

      {!isSelf && (
        <div className="mb-3">
          <FilterChips
            label="결과 거르기"
            value={filter}
            onChange={setFilter}
            options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: r.rows.filter(f.test).length }))}
          />
        </div>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted">해당하는 문제가 없습니다.</p>
      ) : (
        <ol className="divide-y divide-line rounded-lg border border-line bg-surface">
          {rows.map((row) => (
            <RowCard key={row.key} row={row} self={r.selfRatings[row.itemId] ? SELF_RATING_LABELS[r.selfRatings[row.itemId]!] : undefined} />
          ))}
        </ol>
      )}
    </div>
  );
}
