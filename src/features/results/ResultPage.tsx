import { NotebookPen, RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { StarButton } from '../../components/checklist/ItemText';
import { Badge } from '../../components/common/Badge';
import { EmptyState, PageHeader } from '../../components/common/states';
import { Notice, Pct, Segmented, StatusBadge } from '../../components/common/ui';
import { conditionDefinitions, GRADING_MODE_INFO } from '../../engine/grading';
import {
  DIFFICULTY_LABELS,
  domainOf,
  MODE_INFO,
  SELF_RATING_LABELS,
  wrongItemIds,
  type ResultRow,
  type SelfRating,
  type StudyResult,
} from '../../engine/learning';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getSkillById } from '../../repositories/database-repository';
import { isExamOpen } from '../../storage/exams';
import { getResult } from '../../storage/study-results';
import { formatDate, formatSeconds } from '../records/format';
import { startStudySession } from '../setup/start';
import { useSettings } from '../settings/useSettings';
import { EmrResultView } from '../emr/EmrResultView';
import { WrittenResultView } from '../written-exam/WrittenResultView';
import { KeyErrors, pendingCount } from './KeyErrors';

type Filter = 'all' | 'wrong' | 'missing' | 'order' | 'review' | 'correct';

const FILTERS: Array<{ value: Filter; label: string; test: (r: ResultRow) => boolean }> = [
  { value: 'all', label: '전체', test: () => true },
  { value: 'wrong', label: '틀림', test: (r) => r.status === 'incorrect' || r.status === 'partial' || r.status === 'unanswered' },
  { value: 'missing', label: '누락', test: (r) => r.status === 'missing' },
  { value: 'order', label: '순서 오류', test: (r) => r.orderError },
  { value: 'review', label: '검토 필요', test: (r) => r.status === 'uncertain' || (r.reviewReason !== null && r.status !== 'correct') },
  { value: 'correct', label: '정답', test: (r) => r.status === 'correct' && !r.orderError },
];

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-lg font-semibold tabular-nums text-brand-900">{value}</div>
      {note && <div className="text-[11px] text-muted">{note}</div>}
    </div>
  );
}

function List({ label, items, tone }: { label: string; items: string[]; tone?: 'danger' | 'ok' }) {
  if (items.length === 0) return null;
  return (
    <div className="text-sm">
      <span className="text-xs text-muted">{label}: </span>
      <span className={tone === 'danger' ? 'text-danger-700' : tone === 'ok' ? 'text-brand-700' : 'text-ink'}>{items.join(', ')}</span>
    </div>
  );
}

function RowView({ row, selfRating, showAnswer }: { row: ResultRow; selfRating?: SelfRating; showAnswer: boolean }) {
  const { fontSize } = useSettings();
  return (
    <li className="rounded-md border border-line bg-surface p-3 md:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-7 min-w-9 items-center justify-center rounded border border-brand-100 bg-brand-50 px-1.5 text-sm font-semibold tabular-nums text-brand-900">
          {row.number}
        </span>
        {row.judgedBy === 'self' ? (
          <Badge tone="brand">자기평가: {selfRating ? SELF_RATING_LABELS[selfRating] : '평가 안 함'}</Badge>
        ) : (
          <StatusBadge status={row.status} />
        )}
        {row.orderError && <Badge tone="warn">순서 오류</Badge>}
        {row.userPosition !== null && <span className="text-xs text-muted">내 답 {row.userPosition}번째 줄</span>}
        {row.firstAttemptCorrect === false && <span className="text-xs text-muted">첫 시도 오답</span>}
        {row.ruleStatus && row.ruleStatus !== 'draft' && row.ruleStatus !== 'validated' && <span className="text-xs text-muted">규칙 {row.ruleStatus}</span>}
        <span className="ml-auto">
          <StarButton itemId={row.itemId} size={16} />
        </span>
      </div>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <div>
          <div className="mb-0.5 text-xs font-semibold text-muted">원문</div>
          <p className="original-text leading-relaxed" style={{ fontSize: fontSize - 1 }}>
            {row.originalText}
          </p>
        </div>
        {showAnswer && (
          <div>
            <div className="mb-0.5 text-xs font-semibold text-muted">내 답</div>
            <p className="original-text leading-relaxed text-ink" style={{ fontSize: fontSize - 1 }}>
              {row.userAnswer || <span className="text-muted">(없음)</span>}
            </p>
          </div>
        )}
      </div>
      <div className="mt-2 space-y-0.5">
        <List label="맞은 개념" items={row.matchedConcepts} tone="ok" />
        <List label="빠진 개념" items={row.missingConcepts} tone="danger" />
        <List label="반대로 쓴 개념" items={row.incorrectConcepts} tone="danger" />
        <List label="수치" items={row.numericErrors} tone="danger" />
        <List label="반대 행동" items={row.contradictions} tone="danger" />
        {row.reviewReason && <div className="text-sm text-warn-700">검토 필요: {row.reviewReason} — 원문과 직접 비교해 판단하세요.</div>}
        {row.feedback.length > 0 && <div className="text-xs text-muted">{row.feedback.join(' / ')}</div>}
      </div>
    </li>
  );
}

function Summary({ r }: { r: StudyResult }) {
  const s = r.summary;
  if (r.mode === 'cover') {
    const ratings = Object.values(r.selfRatings);
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="평가한 항목" value={`${ratings.length} / ${r.rows.length}`} />
        {(['remembered', 'partial', 'forgot'] as SelfRating[]).map((k) => (
          <Stat key={k} label={SELF_RATING_LABELS[k]} value={ratings.filter((x) => x === k).length} />
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      <Stat
        label="평가한 행"
        value={s.evaluated}
        note={s.notApplicable + s.ungraded > 0 ? `해당 없음·미채점 ${s.notApplicable + s.ungraded} 제외` : undefined}
      />
      <Stat label="정답" value={s.correct} />
      <Stat label="부분 정답" value={s.partial} />
      <Stat label="오답·미응답" value={s.incorrect} />
      <Stat label="누락" value={s.missing} />
      <Stat label="순서 오류" value={s.orderErrors} />
      <Stat label="검토 필요" value={s.review} note="정답으로 세지 않음" />
      <Stat label="행동 정확도" value={<Pct value={s.actionAccuracy} />} note="(정답+부분×0.5)/평가 행" />
      {s.orderAccuracy !== null && <Stat label="순서 정확도" value={<Pct value={s.orderAccuracy} />} note="내가 쓴 행 기준" />}
      {s.firstAttemptAccuracy !== null && <Stat label="첫 시도 정답률" value={<Pct value={s.firstAttemptAccuracy} />} />}
      {s.practiceScore !== null && <Stat label="연습 점수" value={`${s.practiceScore} / ${s.maxPracticeScore}`} note="공식 점수 아님" />}
      {s.extras !== null && <Stat label="추가·중복 문장" value={`${s.extras} · ${s.duplicates ?? 0}`} />}
    </div>
  );
}

export function ResultPage({ resultId }: { resultId: string }) {
  useStorageRevision();
  const [filter, setFilter] = useState<Filter>('all');
  const r = getResult(resultId);
  if (!r) {
    return (
      <p className="text-sm text-muted">
        결과를 찾을 수 없습니다(이 브라우저에 저장된 결과만 볼 수 있습니다).{' '}
        <a className="text-brand-700 underline" href={hrefOf({ page: 'records' })}>
          학습기록
        </a>
      </p>
    );
  }
  // 종합 실전시험이 끝나기 전에는 단계 결과를 보이지 않는다
  if (isExamOpen(r.examId)) {
    return (
      <p className="text-sm text-muted">
        종합 실전시험이 끝난 뒤에 볼 수 있습니다.{' '}
        <a className="text-brand-700 underline" href={hrefOf({ page: 'mock', examId: r.examId! })}>
          시험으로
        </a>
      </p>
    );
  }
  // EMR·수기 결과는 영역별 화면(STEP 4·5)
  const domain = domainOf(r);
  if (domain === 'emr') return <EmrResultView result={r} />;
  if (domain === 'written') return <WrittenResultView result={r} />;
  const skill = getSkillById(r.skillId);
  const info = MODE_INFO[r.mode];
  const wrong = [...new Set(wrongItemIds(r))];
  const weakSelf = Object.entries(r.selfRatings)
    .filter(([, v]) => v !== 'remembered')
    .map(([k]) => k);
  const retryIds = r.mode === 'cover' ? weakSelf : wrong;
  const f = FILTERS.find((x) => x.value === filter)!;
  const rows = r.rows.filter(f.test);
  const showAnswer = r.mode !== 'cover';

  const retry = () => {
    const mode = r.mode === 'full_write' ? 'step_write' : r.mode;
    const difficulty = MODE_INFO[mode].difficulties.includes(r.difficulty) ? r.difficulty : MODE_INFO[mode].difficulties[0]!;
    startStudySession({
      skillId: r.skillId,
      mode,
      range: { kind: 'manual', itemIds: retryIds },
      itemIds: retryIds,
      difficulty,
      gradingMode: r.gradingMode ?? 'strict_semantic',
      conditions: r.conditions,
      timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
    });
  };

  const s0 = r.summary;
  const applicable = r.rows.length - s0.notApplicable;
  const keyErrorCount = s0.incorrect + s0.missing + s0.orderErrors + s0.partial;
  const pending = pendingCount(r.rows);

  return (
    <div className="space-y-4">
      <PageHeader
        crumbs={[
          { label: '실습 학습', href: hrefOf({ page: 'learn' }) },
          { label: skill?.name ?? r.skillId, href: hrefOf({ page: 'learn', skillId: r.skillId }) },
          { label: '결과' },
        ]}
        title={`결과 — ${info.label}`}
        description={
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <span>{DIFFICULTY_LABELS[r.difficulty]}</span>
            {r.gradingMode && <span>채점: {GRADING_MODE_INFO[r.gradingMode].label}</span>}
            <span>걸린 시간 {formatSeconds(r.durationSec)}</span>
            <span>{formatDate(r.finishedAt)}</span>
            {r.timedOut && <Badge tone="warn">시간 종료로 자동 제출</Badge>}
            {r.partialSubmission && <Badge>일부 제출</Badge>}
            {Object.keys(r.conditions).length > 0 && (
              <span>
                상황:{' '}
                {Object.entries(r.conditions)
                  .map(([k, v]) => `${conditionDefinitions.get(k)?.label ?? k}${v ? '' : ' 아님'}`)
                  .join(', ')}
              </span>
            )}
          </span>
        }
      />

      {r.mode !== 'cover' && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat
            label="학습 점수(연습)"
            value={s0.practiceScore !== null ? `${s0.practiceScore} / ${s0.maxPracticeScore}` : <Pct value={s0.actionAccuracy} />}
            note={s0.practiceScore !== null ? '공식 점수 아님' : '행동 정확도 · 공식 점수 아님'}
          />
          <Stat label="평가 가능 범위" value={`${s0.evaluated} / ${applicable}`} note="확정 판정 행 / 해당 행" />
          <Stat label="주요 오류" value={keyErrorCount} note="오답·부분·누락·순서" />
          <Stat label="검토 필요·미채점" value={pending} note="정답·오답으로 세지 않음" />
        </div>
      )}

      {r.mode !== 'cover' && <KeyErrors rows={r.rows} />}

      <details className="rounded-md border border-line bg-surface">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold">세부 집계</summary>
        <div className="border-t border-line p-3">
          <Summary r={r} />
        </div>
      </details>
      {r.mode === 'cover' && <Summary r={r} />}
      <Notice>
        {r.mode === 'cover' ? '자기평가 결과입니다. 자동 채점 점수와 섞지 않습니다.' : r.scoreDisclaimer} 검토 필요·미채점 항목은 정답으로 세지 않았습니다.
      </Notice>

      {r.extraStatements.length > 0 && (
        <div className="mb-4 rounded-lg border border-line bg-white p-3 text-sm">
          <div className="mb-1 text-xs font-semibold text-muted">어느 행에도 맞지 않은 문장 · 중복 문장</div>
          <ul className="space-y-0.5">
            {r.extraStatements.map((e, i) => (
              <li key={i}>
                <Badge>{e.role === 'duplicate' ? '중복' : '추가'}</Badge> {e.text}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-3">
        <Segmented
          name="결과 거르기"
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((x) => ({ value: x.value, label: `${x.label} ${r.rows.filter(x.test).length}` }))}
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState title="해당하는 항목이 없습니다">다른 거르기를 고르세요.</EmptyState>
      ) : (
        <ol className="space-y-2">
          {rows.map((row) => (
            <RowView key={row.key} row={row} selfRating={r.selfRatings[row.itemId]} showAnswer={showAnswer} />
          ))}
        </ol>
      )}

      <nav aria-label="다음 학습" className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button type="button" className="btn btn-primary" disabled={retryIds.length === 0} onClick={retry}>
          <RotateCcw size={15} aria-hidden /> {r.mode === 'cover' ? '약한 항목' : '틀린 항목'} 다시 학습 ({retryIds.length})
        </button>
        <a className="btn" href={hrefOf({ page: 'learn', skillId: r.skillId, mode: r.mode })}>
          같은 시험 다시 보기
        </a>
        <a className="btn" href={hrefOf({ page: 'learn' })}>
          다른 실습 선택
        </a>
        <a className="btn" href={hrefOf({ page: 'wrong' })}>
          <NotebookPen size={15} aria-hidden /> 오답노트
        </a>
      </nav>
    </div>
  );
}
