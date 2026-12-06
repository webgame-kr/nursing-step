import { BookOpen, ClipboardList, PenLine } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { GapSeparator, NumberTag, OriginalText, SourceTag } from '../../components/checklist/ItemText';
import { PageHeader } from '../../components/common/states';
import {
  getChecklist,
  getChecklistItem,
  getInjectionSiteGuide,
  getSkillById,
  getWrittenTopicById,
} from '../../repositories/database-repository';
import type { ChecklistItem, InjectionSiteSkill } from '../../types';

/*
 * 실습별 주사부위 정리.
 * 보이는 글은 모두 원문(체크리스트 originalText, 수기 자료 originalText)이다. 요약 칸도 원문 행의 일부를 그대로 인용하고 행 번호를 붙인다.
 * 학습용 비교 메모만 원문이 아니며, 따로 표시한다. 시험 중에는 App의 ExamGuard가 이 화면을 막는다.
 */

const SUMMARY_LABELS = [
  ['site', '주사부위'],
  ['angle', '각도'],
  ['cleanse', '소독 범위'],
] as const;

function QuoteRef({ itemId, quote }: { itemId: string; quote: string }) {
  const item = getChecklistItem(itemId);
  return (
    <span>
      “{quote}”{' '}
      <JumpLink to={`site-${cssId(itemId)}`} className="whitespace-nowrap text-xs text-brand-600 hover:underline">
        {item ? `${item.number}번` : itemId}
      </JumpLink>
    </span>
  );
}

/** 화면 안 이동. 해시 라우팅이라 href="#id"로 주소를 바꾸면 다른 화면이 되므로 스크롤·초점만 옮긴다 */
function JumpLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={`#${to}`}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        const el = document.getElementById(to);
        if (!el) return;
        el.scrollIntoView({ block: 'start' });
        el.focus({ preventScroll: true });
      }}
    >
      {children}
    </a>
  );
}

function cssId(itemId: string) {
  return itemId.replace(/[^a-zA-Z0-9-]/g, '-');
}

function SummaryCard({ s }: { s: InjectionSiteSkill }) {
  const skill = getSkillById(s.skillId);
  return (
    <section className="rounded-lg border border-line bg-surface p-4" aria-labelledby={`sum-${s.skillId}`}>
      <h3 id={`sum-${s.skillId}`} className="font-semibold text-brand-900">
        <JumpLink to={`sec-${s.skillId}`} className="hover:underline">
          {skill?.name ?? s.skillId}
        </JumpLink>
      </h3>
      <dl className="mt-2 space-y-1.5 text-sm">
        {SUMMARY_LABELS.map(([key, label]) => (
          <div key={key} className="grid grid-cols-[4.5rem_1fr] gap-2">
            <dt className="text-muted">{label}</dt>
            <dd className="min-w-0 break-keep">
              <QuoteRef {...s.summary[key]} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ChecklistRows({ skillId, itemIds }: { skillId: string; itemIds: string[] }) {
  const order = new Map(getChecklist(skillId).map((c, i) => [c.id, i]));
  const items = itemIds
    .map((id) => getChecklistItem(id))
    .filter((c): c is ChecklistItem => !!c)
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return (
    <ol className="space-y-2">
      {items.map((item, i) => {
        const prev = items[i - 1];
        const gap = prev && (order.get(item.id) ?? 0) - (order.get(prev.id) ?? 0) > 1;
        return (
          <Fragment key={item.id}>
            {gap && (
              <li aria-hidden>
                <GapSeparator />
              </li>
            )}
            <li id={`site-${cssId(item.id)}`} tabIndex={-1} className="flex scroll-mt-20 gap-3 rounded-md border border-line bg-surface p-3">
              <NumberTag item={item} />
              <div className="min-w-0 flex-1">
                <OriginalText text={item.originalText} />
                <SourceTag item={item} />
              </div>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

function SkillSection({ s }: { s: InjectionSiteSkill }) {
  const skill = getSkillById(s.skillId);
  const topics = s.writtenTopicIds.map((id) => getWrittenTopicById(id)).filter((t) => !!t);
  return (
    <section id={`sec-${s.skillId}`} tabIndex={-1} className="scroll-mt-20 outline-none" aria-labelledby={`h-${s.skillId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
        <h2 id={`h-${s.skillId}`} className="text-lg font-semibold text-brand-900">
          {skill?.name ?? s.skillId}
        </h2>
        <a className="btn btn-ghost text-sm" href={hrefOf({ page: 'learn', skillId: s.skillId, mode: 'original' })}>
          <BookOpen size={15} aria-hidden /> 원문 전체 익히기
        </a>
      </div>
      <h3 className="mb-2 mt-3 flex items-center gap-1.5 text-sm font-semibold text-brand-600">
        <ClipboardList size={15} aria-hidden /> 체크리스트 원문 (주사부위·각도·소독 관련 행)
      </h3>
      <ChecklistRows skillId={s.skillId} itemIds={s.itemIds} />
      {topics.length > 0 && (
        <>
          <h3 className="mb-2 mt-4 flex items-center gap-1.5 text-sm font-semibold text-brand-600">
            <PenLine size={15} aria-hidden /> 수기 자료 원문 (74~77쪽)
          </h3>
          <div className="space-y-2">
            {topics.map((t) => (
              <div key={t.id} className="rounded-md border border-line bg-surface p-3">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink">{t.title}</span>
                  <a className="text-xs text-brand-600 hover:underline" href={hrefOf({ page: 'writtenExam', topicId: t.id })}>
                    이 주제로 수기 연습
                  </a>
                </div>
                <OriginalText text={t.originalText} className="whitespace-pre-line" />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function InjectionSitesPage() {
  const guide = getInjectionSiteGuide();
  const noSiteNames = guide.noSiteSkillIds.map((id) => getSkillById(id)?.name ?? id);
  return (
    <div>
      <PageHeader
        title="주사부위 정리"
        crumbs={[{ label: '실습 학습', href: hrefOf({ page: 'learn' }) }, { label: '주사부위 정리' }]}
        description="실습 체크리스트와 수기 자료(74~77쪽) 원문에서 주사부위·각도·소독 범위가 나오는 행을 모았습니다. 학교 시험 학습용이며 실제 임상 지침이 아닙니다."
      />

      <nav aria-label="실습으로 이동" className="mb-4 flex flex-wrap gap-2">
        {guide.skills.map((s) => (
          <JumpLink key={s.skillId} to={`sec-${s.skillId}`} className="rounded-full border border-line bg-surface px-3 py-1 text-sm hover:border-brand-600">
            {getSkillById(s.skillId)?.name ?? s.skillId}
          </JumpLink>
        ))}
      </nav>

      <h2 className="mb-2 text-base font-semibold text-brand-900">한눈에 보기</h2>
      <p className="mb-2 text-xs text-muted">따옴표 안은 체크리스트 원문 그대로이며, 번호를 누르면 그 행으로 갑니다.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {guide.skills.map((s) => (
          <SummaryCard key={s.skillId} s={s} />
        ))}
      </div>
      {noSiteNames.length > 0 && (
        <p className="mt-2 text-sm text-muted">{noSiteNames.join(' · ')}: 체크리스트에 주사부위를 고르는 행이 없습니다.</p>
      )}

      {guide.memos.length > 0 && (
        <aside className="mt-4 rounded-lg border border-warn-200 bg-warn-50 p-4 text-sm" aria-labelledby="site-memo">
          <h2 id="site-memo" className="font-semibold text-warn-700">
            학습용 비교 메모 <span className="font-normal">(원문 아님)</span>
          </h2>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink">
            {guide.memos.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </aside>
      )}

      <div className="mt-6 space-y-8">
        {guide.skills.map((s) => (
          <SkillSection key={s.skillId} s={s} />
        ))}
      </div>
    </div>
  );
}
