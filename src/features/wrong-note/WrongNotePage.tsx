import { ChevronDown, ChevronRight, PlayCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { StarButton } from '../../components/checklist/ItemText';
import { Panel } from '../../components/common/Panel';
import { EmptyState, FilterChips, PageHeader } from '../../components/common/states';
import { Notice, Segmented } from '../../components/common/ui';
import { DOMAIN_LABELS, ERROR_TYPE_LABELS, type ErrorType, type StudyDomain } from '../../engine/learning';
import {
  filterForRetest,
  isDue,
  isInNotebook,
  MASTERY_LABELS,
  masteryClass,
  planRetests,
  planStarred,
  RETEST_FILTER_LABELS,
  type MasteryClass,
  type RetestFilter,
  type RetestPlan,
  type ReviewItem,
} from '../../engine/mastery';
import { getAllSkills } from '../../repositories/database-repository';
import { STAR_KIND_LABELS, starKind, type StarKind } from '../../storage/bookmarks';
import { StorageNotice } from '../settings/StorageNotice';
import { useStarred } from '../settings/useSettings';
import { ErrorTypeBadges, MasteryBadge } from './badges';
import { applyFilter, EMPTY_FILTER, SORT_LABELS, sortItems, type NotebookFilter, type NotebookSort } from './filters';
import { ItemDetail } from './ItemDetail';
import { ManualReviewBox } from './ManualReviewBox';
import { PeerEvalPanel } from './PeerEvalPanel';
import { itemTitle, startPlan, useReviewData } from './review-data';

type Tab = 'wrong' | 'due' | 'repeated' | 'review' | 'starred' | 'peer';

function PlanList({ plans, empty }: { plans: RetestPlan[]; empty: string }) {
  if (plans.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2">
      {plans.map((p) => (
        <li key={p.key} className="flex flex-wrap items-center gap-2 rounded-md border border-line p-2.5 text-sm">
          <div className="min-w-0 flex-1">
            <div className="font-medium text-ink">{p.title}</div>
            <div className="text-xs text-muted">{p.reason}</div>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => startPlan(p)}>
            <PlayCircle size={14} aria-hidden /> 시작
          </button>
        </li>
      ))}
    </ul>
  );
}

function Select<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5 text-xs text-muted">
      {label}
      <select className="field py-1.5 text-sm" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex min-h-9 items-center gap-1.5 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** 통합 오답노트(STEP 7). 저장된 실제 시험·학습 결과에서 만든다 */
export function WrongNotePage() {
  const data = useReviewData();
  const starred = useStarred();
  const now = Date.now();
  const [tab, setTab] = useState<Tab>('wrong');
  const [filter, setFilter] = useState<NotebookFilter>(EMPTY_FILTER);
  const [sort, setSort] = useState<NotebookSort>('recent');
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [retest, setRetest] = useState<RetestFilter | 'selected' | null>(null);

  const notebook = useMemo(() => data.items.filter(isInNotebook), [data.items]);
  const titleOf = (i: ReviewItem) => {
    const t = itemTitle(i);
    return `${t.scope} ${t.label} ${t.text ?? ''}`;
  };
  const count = (d: StudyDomain) => notebook.filter((i) => i.domain === d).length;
  const due = notebook.filter((i) => isDue(i, now));
  const pendingCount = data.attempts.filter((a) => a.outcome === 'pending').length;
  const repeated = notebook.filter((i) => i.incorrectCount + i.partialCount >= 2);
  const base = tab === 'due' ? due : tab === 'repeated' ? repeated : notebook;
  const shown = sortItems(applyFilter(base, filter, { now, settings: data.settings, starred, titleOf }), sort);
  const set = (patch: Partial<NotebookFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const errorTypes = [...new Set(notebook.flatMap((i) => i.errorTypes))] as ErrorType[];

  const retestPlans =
    retest === null ? [] : retest === 'selected' ? planRetests(notebook.filter((i) => selected.has(i.id))) : planRetests(filterForRetest(notebook, retest));

  const starGroups = new Map<StarKind, string[]>();
  for (const id of starred) starGroups.set(starKind(id), [...(starGroups.get(starKind(id)) ?? []), id]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="오답노트"
        description="체크리스트·EMR·수기·종합 실전시험에서 틀린 항목을 모읍니다. 첫 오답 기록은 지우지 않습니다. 검토 필요 답안은 확정 오답과 따로 둡니다."
      />
      <StorageNotice />

      <p className="text-sm text-muted">
        영역별 오답: 체크리스트 <b className="tabular-nums text-ink">{count('checklist')}</b> · EMR <b className="tabular-nums text-ink">{count('emr')}</b> ·
        수기 <b className="tabular-nums text-ink">{count('written')}</b>
      </p>

      <Segmented
        name="오답노트 보기"
        value={tab}
        onChange={(v) => {
          setTab(v);
          setOpen(null);
        }}
        options={[
          { value: 'wrong', label: `전체 오답 ${notebook.length}` },
          { value: 'due', label: `오늘 복습 ${due.length}` },
          { value: 'repeated', label: `반복 오답 ${repeated.length}` },
          { value: 'review', label: `검토 필요 ${pendingCount}` },
          { value: 'starred', label: `별표 ${starred.size}` },
          { value: 'peer', label: '실제 술기 평가' },
        ]}
      />

      {(tab === 'wrong' || tab === 'due' || tab === 'repeated') && (
        <>
          <Panel title="오답 다시 시험">
            {notebook.length === 0 ? (
              <p className="text-sm text-muted">아직 틀린 기록이 없습니다. 시험·학습 결과를 제출하면 틀린 항목이 여기에 모입니다.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(RETEST_FILTER_LABELS) as RetestFilter[]).map((k) => {
                    const n = filterForRetest(notebook, k).length;
                    return (
                      <button
                        key={k}
                        type="button"
                        className={`btn btn-sm ${retest === k ? 'btn-primary' : ''}`}
                        disabled={n === 0}
                        onClick={() => setRetest(k)}
                        aria-pressed={retest === k}
                      >
                        {RETEST_FILTER_LABELS[k]} {n}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`btn btn-sm ${retest === 'selected' ? 'btn-primary' : ''}`}
                    disabled={selected.size === 0}
                    onClick={() => setRetest('selected')}
                  >
                    선택한 항목 {selected.size}
                  </button>
                </div>
                {retest !== null && (
                  <div className="mt-3">
                    <PlanList plans={retestPlans} empty="해당하는 오답이 없습니다." />
                    <p className="mt-2 text-xs text-muted">
                      순서 오류는 틀린 행과 앞뒤 행동을 묶은 구간으로, EMR 누락은 그 실습의 기록 항목 전체를 힌트 없이 다시 씁니다. 실습별로 따로 시작합니다.
                    </p>
                  </div>
                )}
              </>
            )}
          </Panel>

          <section aria-label="거르기" className="space-y-2">
            <FilterChips<StudyDomain | ''>
              label="영역"
              value={filter.domain}
              onChange={(v) => set({ domain: v })}
              options={[
                { value: '', label: '전체', count: base.length },
                ...(Object.keys(DOMAIN_LABELS) as StudyDomain[]).map((d) => ({
                  value: d,
                  label: DOMAIN_LABELS[d],
                  count: base.filter((i) => i.domain === d).length,
                })),
              ]}
            />
            <div className="flex flex-wrap gap-x-4">
              <Check label="별표만" checked={filter.starredOnly} onChange={(v) => set({ starredOnly: v })} />
              <Check label="아직 복습 안 함" checked={filter.notReviewedOnly} onChange={(v) => set({ notReviewedOnly: v })} />
              {tab !== 'repeated' && <Check label="반복 오답(2회 이상)" checked={filter.repeatedOnly} onChange={(v) => set({ repeatedOnly: v })} />}
            </div>
            <details className="rounded-md border border-line bg-surface">
              <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold">실습·오류 유형·숙련도·기간·정렬·검색</summary>
              <div className="grid grid-cols-2 gap-2 border-t border-line p-3 md:grid-cols-4">
                <Select
                  label="실습"
                  value={filter.skillId}
                  onChange={(v) => set({ skillId: v })}
                  options={[{ value: '', label: '전체' }, ...getAllSkills().map((s) => ({ value: s.id, label: s.name }))]}
                />
                <Select<ErrorType | ''>
                  label="오류 유형"
                  value={filter.errorType}
                  onChange={(v) => set({ errorType: v })}
                  options={[{ value: '', label: '전체' }, ...errorTypes.map((e) => ({ value: e, label: ERROR_TYPE_LABELS[e] }))]}
                />
                <Select<MasteryClass | ''>
                  label="숙련도"
                  value={filter.mastery}
                  onChange={(v) => set({ mastery: v })}
                  options={[
                    { value: '', label: '전체' },
                    ...(Object.keys(MASTERY_LABELS) as MasteryClass[]).map((m) => ({ value: m, label: MASTERY_LABELS[m] })),
                  ]}
                />
                <Select
                  label="기간"
                  value={String(filter.recentDays)}
                  onChange={(v) => set({ recentDays: Number(v) })}
                  options={[
                    { value: '0', label: '전체' },
                    { value: '1', label: '오늘·어제' },
                    { value: '7', label: '최근 7일' },
                    { value: '30', label: '최근 30일' },
                  ]}
                />
                <Select<NotebookSort>
                  label="정렬"
                  value={sort}
                  onChange={setSort}
                  options={(Object.keys(SORT_LABELS) as NotebookSort[]).map((s) => ({ value: s, label: SORT_LABELS[s] }))}
                />
                <label className="col-span-2 flex flex-col gap-0.5 text-xs text-muted">
                  검색
                  <input
                    className="field py-1.5 text-sm"
                    value={filter.query}
                    onChange={(e) => set({ query: e.target.value })}
                    placeholder="번호·문장·기록 요소·주제"
                  />
                </label>
              </div>
            </details>
          </section>

          <section aria-label="오답 항목">
            <div className="mb-2 flex items-center justify-between text-sm text-muted">
              <span>{shown.length}개</span>
              <span className="flex flex-wrap items-center gap-3">
                {shown.length > 0 && (
                  <button type="button" className="text-brand-700 underline" onClick={() => setSelected(new Set(shown.map((i) => i.id)))}>
                    보이는 항목 모두 선택
                  </button>
                )}
                {selected.size > 0 && (
                  <>
                    <button type="button" className="text-brand-700 underline" onClick={() => setSelected(new Set())}>
                      선택 해제
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        setRetest('selected');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      <PlayCircle size={14} aria-hidden /> 선택한 {selected.size}개로 시험
                    </button>
                  </>
                )}
              </span>
            </div>
            {shown.length === 0 ? (
              <EmptyState title={notebook.length === 0 ? '틀린 기록이 없습니다' : '조건에 맞는 항목이 없습니다'}>
                {notebook.length === 0 ? '시험·학습 결과를 제출하면 틀린 항목이 여기에 모입니다.' : '거르기 조건을 줄여 보세요.'}
              </EmptyState>
            ) : (
              <ul className="space-y-2">
                {shown.slice(0, 200).map((item) => {
                  const t = itemTitle(item);
                  const isOpen = open === item.id;
                  return (
                    <li key={item.id} className="rounded-md border border-line bg-surface p-3">
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-1.5"
                          aria-label={`${t.scope} ${t.label} 선택`}
                          checked={selected.has(item.id)}
                          onChange={(e) =>
                            setSelected((s) => {
                              const n = new Set(s);
                              if (e.target.checked) n.add(item.id);
                              else n.delete(item.id);
                              return n;
                            })
                          }
                        />
                        <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : item.id)}>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            {isOpen ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}
                            <b className="text-sm text-brand-900">
                              {t.scope} · {t.label}
                            </b>
                            <MasteryBadge cls={masteryClass(item, data.settings, now)} score={item.masteryScore} />
                            <span className="text-xs tabular-nums text-muted">
                              오답 {item.incorrectCount} · 부분 {item.partialCount} · 연속 정답 {item.consecutiveCorrectCount}
                            </span>
                            {isDue(item, now) && <span className="text-xs font-semibold text-warn-700">오늘 복습</span>}
                          </div>
                          {t.text && <p className="original-text mt-1 line-clamp-2 break-words text-sm text-ink">{t.text}</p>}
                          <div className="mt-1">
                            <ErrorTypeBadges types={item.errorTypes} counts={item.errorTypeCounts} />
                          </div>
                        </button>
                        <StarButton itemId={item.sourceItemId} />
                      </div>
                      {isOpen && <ItemDetail item={item} attempts={data.attempts} />}
                    </li>
                  );
                })}
              </ul>
            )}
            {shown.length > 200 && <p className="mt-2 text-xs text-muted">처음 200개만 보입니다. 거르기로 좁혀 보세요.</p>}
          </section>
        </>
      )}

      {tab === 'starred' && (
        <Panel title="별표">
          {starred.size === 0 ? (
            <p className="text-sm text-muted">별표한 항목이 없습니다. 원문 학습·결과·오답노트의 별 버튼으로 표시합니다.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {[...starGroups].map(([k, ids]) => `${STAR_KIND_LABELS[k]} ${ids.length}`).join(' · ')} — 별표를 해제해도 오답·학습 기록은 남습니다.
              </p>
              <PlanList plans={planStarred([...starred])} empty="별표 항목으로 시작할 수 있는 학습이 없습니다." />
              <ul className="divide-y divide-line text-sm">
                {[...starred].sort().map((id) => {
                  const kind = starKind(id);
                  const t =
                    kind === 'skill'
                      ? { scope: '실습 전체', label: id.slice(6), text: null }
                      : itemTitle({ sourceItemId: id, domain: kind === 'emr' ? 'emr' : kind === 'checklist' ? 'checklist' : 'written', skillId: null });
                  return (
                    <li key={id} className="flex items-center gap-2 py-1.5">
                      <span className="min-w-0 flex-1 break-words">
                        <span className="text-xs text-muted">{STAR_KIND_LABELS[kind]}</span> {t.scope} · {t.label}
                      </span>
                      <StarButton itemId={id} size={16} />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Panel>
      )}

      {tab === 'review' && (
        <Panel title="자동 판단 검토함">
          <ManualReviewBox attempts={data.attempts} judgments={data.judgments} />
        </Panel>
      )}

      {tab === 'peer' && <PeerEvalPanel />}

      <Notice>숙련도·복습 일정은 웹 학습용 지표입니다. 학교 공식 평가나 실기시험 합격 가능성을 뜻하지 않습니다.</Notice>
    </div>
  );
}
