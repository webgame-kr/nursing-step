import { Minus, Plus, Search } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { GapSeparator, NumberTag, OriginalText, SourceTag, StarButton } from '../../../components/checklist/ItemText';
import { Badge } from '../../../components/common/Badge';
import { FilterChips, EmptyState } from '../../../components/common/states';
import { handHygieneKindOf } from '../../../domain/checklist/numbering';
import { continuity, getSectionOptions } from '../../../engine/learning';
import { getWrongItemIds } from '../../../storage/study-results';
import type { ChecklistItem } from '../../../types';
import { getBranchScenarios, getChecklist, getItemSubconcepts } from '../../../repositories/database-repository';
import { toggleCompleted } from '../../../storage/bookmarks';
import { FONT_SIZES, updateSettings } from '../../../storage/settings';
import { useCompleted, useSettings, useStarred } from '../../settings/useSettings';
import type { ModeDefinition, ModeViewProps } from '../types';

/**
 * A 원문 학습. 원문을 그대로 순서대로 보인다(요약·수정 없음).
 * 별표(중요)와 완료(다 읽음)는 따로 저장한다. 결과(점수)를 만들지 않는다.
 */

type OriginalState = Record<string, never>;

function FontSizeControl() {
  const { fontSize } = useSettings();
  const idx = FONT_SIZES.indexOf(fontSize);
  return (
    <div className="flex items-center gap-1" role="group" aria-label="글자 크기">
      <button
        type="button"
        className="btn btn-sm btn-icon"
        aria-label="글자 작게"
        disabled={idx <= 0}
        onClick={() => updateSettings({ fontSize: FONT_SIZES[Math.max(0, idx - 1)]! })}
      >
        <Minus size={14} aria-hidden />
      </button>
      <span className="w-14 text-center text-xs tabular-nums text-muted">글자 {fontSize}</span>
      <button
        type="button"
        className="btn btn-sm btn-icon"
        aria-label="글자 크게"
        disabled={idx === FONT_SIZES.length - 1}
        onClick={() => updateSettings({ fontSize: FONT_SIZES[Math.min(FONT_SIZES.length - 1, idx + 1)]! })}
      >
        <Plus size={14} aria-hidden />
      </button>
    </div>
  );
}

type OriginalFilter = 'all' | 'starred' | 'unread' | 'wrong' | 'hand';

function OriginalView({ session, items }: ModeViewProps<OriginalState>) {
  const completed = useCompleted();
  const starred = useStarred();
  const [filter, setFilter] = useState<OriginalFilter>('all');
  const [query, setQuery] = useState('');
  const checklist = getChecklist(session.skillId);
  const wrong = useMemo(() => getWrongItemIds(session.skillId), [session.skillId]);
  const branches = new Map(getBranchScenarios(session.skillId).map((b) => [b.branchGroup, b.label]));
  const done = items.filter((i) => completed.has(i.id)).length;
  const inRange = new Set(items.map((i) => i.id));
  const sections = getSectionOptions(session.skillId)
    .map((o) => ({ ...o, first: items.find((i) => o.itemIds.includes(i.id)) }))
    .filter((o): o is typeof o & { first: ChecklistItem } => !!o.first && o.itemIds.some((id) => inRange.has(id)));

  // 거르기는 보이는 항목만 줄인다. 원본 번호와 순서는 그대로다.
  const q = query.trim().replace(/\s+/g, '');
  const visible = items.filter((i) => {
    if (filter === 'starred' && !starred.has(i.id)) return false;
    if (filter === 'unread' && completed.has(i.id)) return false;
    if (filter === 'wrong' && !wrong.has(i.id)) return false;
    if (filter === 'hand' && !handHygieneKindOf(i)) return false;
    if (q && !i.originalText.replace(/\s+/g, '').includes(q) && i.number !== query.trim()) return false;
    return true;
  });
  const { gapsBefore } = continuity(checklist, visible);
  const gaps = new Set(gapsBefore);
  const count = (f: OriginalFilter) =>
    items.filter((i) =>
      f === 'starred'
        ? starred.has(i.id)
        : f === 'unread'
          ? !completed.has(i.id)
          : f === 'wrong'
            ? wrong.has(i.id)
            : f === 'hand'
              ? !!handHygieneKindOf(i)
              : true,
    ).length;
  const source = items[0]?.source.page;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 space-y-3 rounded-lg border border-line bg-surface px-3 py-3 md:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-sm text-muted">
            {source !== undefined && (
              <>
                자료 p.{source}
                {items.at(-1)?.source.page !== source && `~${items.at(-1)?.source.page}`} ·{' '}
              </>
            )}
            학습 완료 {done} / {items.length}
          </div>
          <FontSizeControl />
        </div>
        <div
          className="h-1.5 overflow-hidden rounded bg-brand-50"
          role="progressbar"
          aria-label="학습 완료 진행률"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={done}
        >
          <div className="h-full bg-brand-600" style={{ width: `${items.length === 0 ? 0 : Math.round((done / items.length) * 100)}%` }} />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-surface px-2.5 focus-within:border-brand-600">
            <Search size={15} className="shrink-0 text-muted" aria-hidden />
            <span className="sr-only">원문 검색</span>
            <input
              type="search"
              className="min-h-10 w-full bg-transparent text-sm outline-none"
              placeholder="원문 검색 또는 번호"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {sections.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <span className="shrink-0 text-muted">구간 이동</span>
              <select
                className="field min-h-10 py-1 text-sm"
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  // 거르기를 풀고 그 구간 첫 항목으로 이동한다
                  setFilter('all');
                  setQuery('');
                  requestAnimationFrame(() => document.getElementById(`orig-${id}`)?.scrollIntoView({ block: 'start' }));
                }}
              >
                <option value="" disabled>
                  선택
                </option>
                {sections.map((o) => (
                  <option key={o.key} value={o.first.id}>
                    {o.label} ({o.first.number}~)
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <FilterChips
          label="보기 거르기"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '전체', count: items.length },
            { value: 'starred', label: '별표만', count: count('starred') },
            { value: 'unread', label: '미학습만', count: count('unread') },
            { value: 'wrong', label: '이전 오답만', count: count('wrong') },
            { value: 'hand', label: '손위생', count: count('hand') },
          ]}
        />
        {(filter !== 'all' || q) && <p className="text-xs text-muted">거른 보기입니다. 번호는 원본 그대로이며, 사이에 빠진 항목은 점선으로 표시합니다.</p>}
      </div>

      {visible.length === 0 ? (
        <EmptyState title="조건에 맞는 항목이 없습니다">
          {filter === 'wrong'
            ? '이 실습에서 최근 틀린 항목 기록이 없습니다.'
            : filter === 'starred'
              ? '별표한 항목이 없습니다.'
              : '검색어나 거르기를 바꿔 보세요.'}
        </EmptyState>
      ) : (
        <ol className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {visible.map((item, k) => {
            const sub = getItemSubconcepts(item.id);
            const isDone = completed.has(item.id);
            return (
              <Fragment key={item.id}>
                {gaps.has(k) && (
                  <li aria-hidden className="bg-canvas px-3 py-0.5">
                    <GapSeparator />
                  </li>
                )}
                <li id={`orig-${item.id}`} className={`scroll-mt-20 px-3 py-3 md:px-4 ${isDone ? 'bg-brand-50/50' : ''}`}>
                  <div className="flex items-start gap-3">
                    <NumberTag item={item} />
                    <div className="min-w-0 flex-1">
                      {(item.branchGroup || item.condition || item.type === 'emr_record') && (
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          {item.branchGroup && <Badge tone="brand">분기: {branches.get(item.branchGroup) ?? item.branchGroup}</Badge>}
                          {item.condition && <Badge tone="warn">조건: {item.condition}</Badge>}
                          {item.type === 'emr_record' && <Badge>EMR 기록 행</Badge>}
                        </div>
                      )}
                      <OriginalText text={item.originalText} />
                      <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                        <SourceTag item={item} />
                        {wrong.has(item.id) && <span className="text-danger-700">최근 오답</span>}
                      </div>
                      {sub && (
                        <p className="mt-1 text-xs text-muted">
                          세부 구분(학습용): {sub.subconcepts.map((x) => `${x.marker} ${x.label}`).join(' · ')} — 평가 항목은 1개
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-center gap-0.5">
                      <StarButton itemId={item.id} />
                      <label className="flex min-h-9 cursor-pointer flex-col items-center text-[11px] text-muted">
                        <input
                          type="checkbox"
                          aria-label={`${item.number}번 학습 완료 표시`}
                          className="h-5 w-5 accent-brand-900"
                          checked={isDone}
                          onChange={() => toggleCompleted(item.id)}
                        />
                        완료
                      </label>
                    </div>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export const originalMode: ModeDefinition<OriginalState> = {
  mode: 'original',
  defaultOptions: () => ({}),
  init: () => ({}),
  finalize: () => null,
  View: OriginalView,
  allowPartialSubmit: true,
};
