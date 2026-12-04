import { hrefOf } from '../../app/useHashRoute';
import { Panel, Stat } from '../../components/common/Panel';
import { EmptyState, PageHeader } from '../../components/common/states';
import { Notice, Pct } from '../../components/common/ui';
import { DIFFICULTY_LABELS, DOMAIN_LABELS, domainOf, MODE_INFO } from '../../engine/learning';
import { allSkillReadiness, learningStatistics, masteryClass, type Accuracy } from '../../engine/mastery';
import { GRADING_MODE_INFO } from '../../engine/grading';
import { scopeName } from '../modes/domain';
import { getSettings } from '../../storage/settings';
import { listSessions } from '../../storage/sessions';
import { StorageNotice } from '../settings/StorageNotice';
import { useCompleted, useStarred } from '../settings/useSettings';
import { MasteryBadge } from '../wrong-note/badges';
import { PeerEvalPanel } from '../wrong-note/PeerEvalPanel';
import { itemTitle, useReviewData } from '../wrong-note/review-data';
import { formatDate, formatSeconds } from './format';

function Acc({ a }: { a: Accuracy }) {
  if (a.value === null) return <span className="text-muted">기록 없음</span>;
  return (
    <span>
      <Pct value={a.value} /> <span className="text-xs text-muted">({a.evaluated})</span>
    </span>
  );
}

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const w = max > 0 ? Math.max(value > 0 ? 2 : 0, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-3 w-full rounded-sm bg-canvas" role="img" aria-label={label}>
      <div className="h-3 rounded-sm bg-brand-600" style={{ width: `${w}%` }} />
    </div>
  );
}

const dayLabel = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/** 학습기록(STEP 7): 이 브라우저에 저장된 실제 기록만으로 만든 통계. 시험하지 않은 항목은 0이 아니라 "기록 없음" */
export function RecordsPage() {
  const data = useReviewData();
  const completed = useCompleted();
  const starred = useStarred();
  const countFor = (set: Set<string>, skillId: string) => [...set].filter((id) => id.startsWith(`${skillId}:`)).length;
  const now = Date.now();
  const stats = learningStatistics(data.results, data.attempts, data.items, now);
  const readiness = allSkillReadiness(data.itemMap, data.attempts, data.results, completed, data.settings, now);
  const recent = getSettings().recent;
  const active = listSessions().filter((s) => s.status === 'in_progress' && !s.examId);
  const maxDay = Math.max(...stats.daily.map((d) => d.elapsedSec), 0);
  const maxWeek = Math.max(...stats.weekly.map((d) => d.elapsedSec), 0);
  const maxErr = stats.errorDistribution[0]?.count ?? 0;
  const empty = data.results.length === 0;

  return (
    <div className="space-y-4">
      <PageHeader title="학습기록" description="이 브라우저에 저장된 실제 결과로만 계산합니다. 첫 오답 기록은 지우지 않습니다. 모든 수치는 웹 학습용입니다." />
      <StorageNotice />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="누적 학습(결과)" value={stats.resultCount} note={`오늘 ${stats.todayResults}`} />
        <Stat label="누적 경과 시간" value={formatSeconds(stats.elapsedSec)} note="시작~제출 시간(방치 시간 포함 가능)" />
        <Stat label="종합 실전시험" value={stats.examCount} note={`학습한 실습 ${stats.skillsStudied}개`} />
        <Stat
          label="오늘 복습 대상"
          value={stats.dueToday}
          note={
            <a className="underline" href={hrefOf({ page: 'wrong' })}>
              오답노트
            </a>
          }
        />
        <Stat label="검토 필요 답안" value={stats.pendingReview} note="정답·오답으로 세지 않음" />
        <Stat label="연습 점수 평균" value={<Pct value={stats.averagePracticeRate} />} note="확정 판정 행만 · 난이도·범위가 다른 결과가 섞임" />
      </div>

      <Panel title="영역별 정확도">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          <div>
            <dt className="text-xs text-muted">수행 순서(전체 행 기준, 누락 포함)</dt>
            <dd>
              <Acc a={stats.areas.order} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">수행 행동</dt>
            <dd>
              <Acc a={stats.areas.action} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">세부사항</dt>
            <dd>
              <Acc a={stats.areas.detail} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">EMR</dt>
            <dd>
              <Acc a={stats.areas.emr} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">수기 시험</dt>
            <dd>
              <Acc a={stats.areas.written} />
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-muted">
          (정답 + 부분×0.5) / 판정 수. 괄호는 판정 수. 자기평가·검토 필요·미채점은 넣지 않았습니다. 수행 순서는 빠뜨린 행도 틀린 것으로 셉니다(전체 행 기준).
          종합시험·결과 화면의 "수행 순서 정확도"는 내가 쓴 행만 기준이라 값이 다를 수 있습니다.
        </p>
      </Panel>

      <Panel title="실습별 학습 진행률">
        <p className="mb-2 text-xs text-muted">얼마나 공부했는지(본 행·판정된 행·별표·완료)입니다. 얼마나 잘하는지는 아래 숙련도에서 봅니다.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-2 pr-3 font-medium">실습</th>
                <th className="py-2 pr-3 font-medium">원문 학습한 행</th>
                <th className="py-2 pr-3 font-medium">시험으로 판정된 행</th>
                <th className="py-2 pr-3 font-medium">별표</th>
                <th className="py-2 font-medium">완료 표시</th>
              </tr>
            </thead>
            <tbody>
              {readiness.map((r) => (
                <tr key={r.skillId} className="border-b border-line align-top last:border-0">
                  <td className="py-2 pr-3">
                    <a className="font-medium text-brand-900 hover:underline" href={hrefOf({ page: 'learn', skillId: r.skillId })}>
                      {r.name}
                    </a>
                    <div className="text-xs text-muted">
                      {r.lastStudiedAt ? `최근 ${formatDate(new Date(r.lastStudiedAt).toISOString())}` : '학습 기록 없음'}
                    </div>
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    {r.readRows}/{r.rowCount}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    {r.testedRows}/{r.rowCount}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{countFor(starred, r.skillId)}</td>
                  <td className="py-2 tabular-nums">{countFor(completed, r.skillId)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="실습별 숙련도">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-2 pr-3 font-medium">실습</th>
                <th className="py-2 pr-3 font-medium">순서(전체 행)</th>
                <th className="py-2 pr-3 font-medium">세부사항</th>
                <th className="py-2 pr-3 font-medium">EMR 항목</th>
                <th className="py-2 pr-3 font-medium">EMR 사례</th>
                <th className="py-2 pr-3 font-medium">관련 수기</th>
                <th className="py-2 pr-3 font-medium">최근 종합시험</th>
                <th className="py-2 font-medium">취약</th>
              </tr>
            </thead>
            <tbody>
              {readiness.map((r) => (
                <tr key={r.skillId} className="border-b border-line align-top last:border-0">
                  <td className="py-2 pr-3 font-medium text-brand-900">{r.name}</td>
                  <td className="py-2 pr-3">
                    <Acc a={r.order} />
                  </td>
                  <td className="py-2 pr-3">
                    <Acc a={r.detail} />
                  </td>
                  <td className="py-2 pr-3">
                    <Acc a={r.emrRecall} />
                  </td>
                  <td className="py-2 pr-3">
                    <Acc a={r.emrCase} />
                  </td>
                  <td className="py-2 pr-3">{r.writtenTopics === 0 ? <span className="text-muted">관련 주제 없음</span> : <Acc a={r.written} />}</td>
                  <td className="py-2 pr-3">{r.lastExamRate === null ? <span className="text-muted">기록 없음</span> : <Pct value={r.lastExamRate} />}</td>
                  <td className="py-2 tabular-nums">{r.weakCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-brand-700">실습별 복습 안내</summary>
          <ul className="mt-2 space-y-2 text-sm">
            {readiness.map((r) => (
              <li key={r.skillId}>
                <b className="text-brand-900">{r.name}</b>
                <ul className="list-disc pl-5 text-muted">
                  {r.advice.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </details>
        <p className="mt-2 text-xs text-muted">웹 학습 기록만으로 실제 임상 수행 능력이나 학교 실기시험 합격 가능성을 보장하지 않습니다.</p>
      </Panel>

      {!empty && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="일별 경과 시간(최근 14일)">
            <ul className="space-y-1 text-xs">
              {stats.daily.map((d) => (
                <li key={d.day} className="grid grid-cols-[3rem_1fr_5rem] items-center gap-2">
                  <span className="tabular-nums text-muted">{dayLabel(d.day)}</span>
                  <Bar value={d.elapsedSec} max={maxDay} label={`${dayLabel(d.day)} ${formatSeconds(d.elapsedSec)}`} />
                  <span className="tabular-nums">{d.results > 0 ? formatSeconds(d.elapsedSec) : '—'}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">
              결과의 시작~제출 시간입니다. 탭을 열어 두고 방치한 시간이 들어갈 수 있으며, 실제 집중 시간은 측정하지 않습니다.
            </p>
          </Panel>
          <Panel title="주별 경과 시간(최근 8주)">
            <ul className="space-y-1 text-xs">
              {stats.weekly.map((w) => (
                <li key={w.weekStart} className="grid grid-cols-[3rem_1fr_5rem] items-center gap-2">
                  <span className="tabular-nums text-muted">{dayLabel(w.weekStart)}~</span>
                  <Bar value={w.elapsedSec} max={maxWeek} label={`${dayLabel(w.weekStart)} 주 ${formatSeconds(w.elapsedSec)}`} />
                  <span className="tabular-nums">{w.results > 0 ? `${w.results}회` : '—'}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="오류 유형 분포">
            {stats.errorDistribution.length === 0 ? (
              <p className="text-sm text-muted">확정 오류 기록이 없습니다.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {stats.errorDistribution.slice(0, 10).map((e) => (
                  <li key={e.type} className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-2">
                    <span className="truncate">{e.label}</span>
                    <Bar value={e.count} max={maxErr} label={`${e.label} ${e.count}회`} />
                    <span className="text-right tabular-nums">{e.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="취약 항목 순위">
            {stats.weakest.length === 0 ? (
              <p className="text-sm text-muted">틀린 기록이 없습니다.</p>
            ) : (
              <ol className="space-y-1 text-sm">
                {stats.weakest.map((i, k) => {
                  const t = itemTitle(i);
                  return (
                    <li key={i.id} className="flex flex-wrap items-center gap-2">
                      <span className="w-5 tabular-nums text-muted">{k + 1}</span>
                      <span className="min-w-0 flex-1 break-words">
                        {t.scope} · {t.label}
                      </span>
                      <MasteryBadge cls={masteryClass(i, data.settings, now)} />
                      <span className="tabular-nums text-xs text-muted">오답 {i.incorrectCount}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        </div>
      )}

      {stats.trends.length > 0 && (
        <Panel title="시험 점수 변화(같은 영역·모드·채점 방식끼리)">
          <ul className="space-y-3 text-sm">
            {stats.trends.map((t) => {
              const diffs = new Set(t.points.map((p) => p.difficulty));
              const ranges = new Set(t.points.map((p) => p.evaluated));
              return (
                <li key={t.key}>
                  <div className="font-medium">
                    {MODE_INFO[t.mode].label}
                    {t.gradingMode && (
                      <span className="text-xs text-muted">
                        {' '}
                        · 채점 {GRADING_MODE_INFO[t.gradingMode as keyof typeof GRADING_MODE_INFO]?.label ?? t.gradingMode}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {t.points.map((p, i) => (
                      <span
                        key={i}
                        className="rounded border border-line px-1.5 py-0.5 text-xs tabular-nums"
                        title={`${formatDate(p.at)} · 평가 ${p.evaluated}행`}
                      >
                        <Pct value={p.rate} />
                      </span>
                    ))}
                  </div>
                  {(diffs.size > 1 || ranges.size > 1) && (
                    <p className="text-xs text-warn-700">난이도·평가 범위가 다른 결과가 섞여 있어 직접 비교하기 어렵습니다.</p>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <Panel title={`결과 ${data.results.length}개`}>
        {recent && (
          <p className="mb-2 text-xs text-muted">
            최근 학습 위치: {scopeName(recent.skillId)} · {MODE_INFO[recent.mode as keyof typeof MODE_INFO]?.label ?? recent.mode} · {formatDate(recent.at)}
            {active.length > 0 && ` · 진행 중 세션 ${active.length}개`}
          </p>
        )}
        {empty ? (
          <EmptyState
            title="아직 결과가 없습니다"
            action={
              <a className="btn btn-sm btn-primary" href={hrefOf({ page: 'learn' })}>
                실습 고르기
              </a>
            }
          >
            학습·시험을 제출하면 결과가 여기에 쌓이고, 누르면 상세 결과로 이동합니다.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {data.results.slice(0, 100).map((r) => (
              <li key={r.id}>
                <a href={hrefOf({ page: 'result', resultId: r.id })} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 hover:text-brand-700">
                  <span className="w-32 shrink-0 text-xs text-muted">{formatDate(r.finishedAt)}</span>
                  <span className="text-xs text-muted">{DOMAIN_LABELS[domainOf(r)]}</span>
                  <b className="font-medium">{scopeName(r.skillId)}</b>
                  <span>
                    {MODE_INFO[r.mode].letter}. {MODE_INFO[r.mode].label}
                  </span>
                  <span className="text-muted">{DIFFICULTY_LABELS[r.difficulty]}</span>
                  {r.examId && <span className="text-xs text-muted">종합 실전시험</span>}
                  <span className="text-muted">{formatSeconds(r.durationSec)}</span>
                  <span className="ml-auto text-muted">
                    {r.mode === 'cover' || r.mode === 'emr_cover' || r.mode === 'w_cover' ? (
                      `자기평가 ${Object.keys(r.selfRatings).length}개`
                    ) : (
                      <>
                        행동 <Pct value={r.summary.actionAccuracy} />
                        {r.summary.orderAccuracy !== null && (
                          <>
                            {' '}
                            · 순서(쓴 행) <Pct value={r.summary.orderAccuracy} />
                          </>
                        )}
                        {r.summary.review > 0 && ` · 검토 ${r.summary.review}`}
                      </>
                    )}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {data.results.length > 100 && <p className="mt-2 text-xs text-muted">최근 100개만 보입니다.</p>}
      </Panel>

      <PeerEvalPanel />
      <Notice>모든 점수·정확도·숙련도는 웹 학습용 연습 지표이며 학교 공식 점수가 아닙니다.</Notice>
    </div>
  );
}
