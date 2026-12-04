import { BookOpen, ChevronRight, EyeOff, PenLine } from 'lucide-react';
import { StarButton } from '../../components/checklist/ItemText';
import { Badge } from '../../components/common/Badge';
import { PageHeader } from '../../components/common/states';
import { Notice } from '../../components/common/ui';
import { hrefOf } from '../../app/useHashRoute';
import { MODE_INFO, newSeed } from '../../engine/learning';
import {
  AVAILABILITY_LABELS,
  baseQuestionOf,
  baseQuestions,
  candidatesFor,
  orderQuestions,
  questionsOfTopic,
  rangeLabel,
  WRITTEN_CATEGORIES,
  WRITTEN_KIND_LABELS,
  writtenItemId,
  type WrittenRange,
} from '../../engine/written';
import { getAllSkills, getSourceDifferences, getWrittenTopicById } from '../../repositories/database-repository';
import { useCompleted } from '../settings/useSettings';
import { WrittenTopicCard } from '../modes/written/ReferenceMode';
import { WrittenSetup, type WrittenPreset } from './WrittenSetup';
import type { WrittenCategory } from '../../types';
import { startWrittenSession } from './start-written';

/**
 * STEP 5 수기 시험 홈.
 * #/written-exam                 전체 주제(카테고리 A~H) + 설정
 * #/written-exam/<topicId>       주제 하나(원문·연습 문제·바로 시작)
 * #/written-exam/skill:<skillId>  실습별 관련 주제로 설정을 미리 맞춤
 * #/written-exam/category:<key>  카테고리로 설정을 미리 맞춤
 */
export function WrittenHomePage({ topicId }: { topicId?: string }) {
  if (topicId && !topicId.includes(':') && getWrittenTopicById(topicId)) return <TopicDetail topicId={topicId} />;
  let preset: WrittenPreset | undefined;
  if (topicId?.startsWith('skill:')) preset = { range: { kind: 'skill', skillId: topicId.slice(6) } };
  else if (topicId?.startsWith('category:') && WRITTEN_CATEGORIES.some((c) => c.key === topicId.slice(9)))
    preset = { range: { kind: 'category', category: topicId.slice(9) as WrittenCategory } };
  return <Home preset={preset} />;
}

type QuickMode = 'w_reference' | 'w_cover' | 'w_write';

/**
 * 카테고리 바로 시작(기본값). 원문 학습은 보류 주제까지 원문 그대로(보류 표시와 함께), 가리기·자유서술은 자동 출제 가능한 주제만.
 * 세부 범위·순서·문항 수·채점 방식·시간은 아래 "직접 정하기"에서 고른다.
 */
function startCategory(category: WrittenCategory, mode: QuickMode) {
  const range: WrittenRange = { kind: 'category', category };
  const { usable } = candidatesFor(range);
  const all = baseQuestions().filter((q) => q.category === category);
  const questions = orderQuestions(usable, 'source', newSeed());
  const ds = MODE_INFO[mode].difficulties;
  startWrittenSession({
    mode,
    skillId: null,
    topicIds: all.map((q) => q.topicId),
    questions,
    difficulty: ds[ds.length - 1]!,
    gradingMode: 'strict_semantic',
    timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
    rangeLabel: rangeLabel(range),
    requested: null,
    available: usable.length,
  });
}

function CategoryCard({ category, label, letter }: { category: WrittenCategory; label: string; letter: string }) {
  const qs = baseQuestions().filter((q) => q.category === category);
  const usable = candidatesFor({ kind: 'category', category }).usable;
  const held = qs.filter((q) => q.availability === 'clinical_hold').length;
  const examReady = usable.length > 0;
  return (
    <li className="flex flex-col rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="text-base font-semibold text-brand-900">
          <span className="mr-1 text-sm text-muted">{letter}</span>
          {label}
        </h3>
        <span className="text-xs text-muted">주제 {qs.length}개</span>
        {held > 0 && <Badge tone="warn">임상 검토 보류 {held}</Badge>}
      </div>
      {category === 'topical' && <p className="mt-1 text-xs text-muted">연결된 실습 체크리스트 없음 · 수기 자료 전용</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" className="btn btn-sm" onClick={() => startCategory(category, 'w_reference')}>
          <BookOpen size={14} aria-hidden /> 원문 학습
        </button>
        <button type="button" className="btn btn-sm" disabled={!examReady} onClick={() => startCategory(category, 'w_cover')}>
          <EyeOff size={14} aria-hidden /> 가리기
        </button>
        <button type="button" className="btn btn-sm btn-primary" disabled={!examReady} onClick={() => startCategory(category, 'w_write')}>
          <PenLine size={14} aria-hidden /> 자유서술 시험
        </button>
      </div>
      {!examReady && <p className="mt-2 text-xs text-warn-700">모든 주제가 보류 상태라 가리기·시험을 만들지 않습니다. 원문만 볼 수 있습니다.</p>}
      {examReady && usable.length < qs.length && <p className="mt-2 text-xs text-muted">시험은 자동 출제 가능한 {usable.length}개 주제만 냅니다.</p>}
    </li>
  );
}

function Home({ preset }: { preset?: WrittenPreset }) {
  const completed = useCompleted();
  const all = baseQuestions();
  const held = all.filter((q) => q.availability === 'clinical_hold');
  return (
    <div className="space-y-6">
      <PageHeader title="수기 시험" description="실습 자료집 뒤쪽(74~77쪽) 수기 내용을 그대로 외우고 쓰는 연습입니다. 실제 술기 동료평가와는 별개입니다." />
      <Notice>
        문제는 자료집 원문으로 만든 <b>연습 문제</b>이며 학교 기출문제가 아닙니다. 점수는 웹 학습용 연습 점수입니다. 학교 수기 시험의 공식 형식·시간은 확인되지
        않았습니다.
      </Notice>
      {held.length > 0 && (
        <Notice tone="warn">
          {held.map((q) => q.title.replace('수혈 부작용과 간호중재 — ', '')).join(', ')} {held.length}개 주제는 임상 안전 검토 보류입니다. 목록과 원문은 그대로
          두고, 자동 채점·시험 출제에서는 뺐습니다. 원문을 실제 임상 지침으로 쓰지 마세요.
        </Notice>
      )}

      <section aria-labelledby="w-cats">
        <h2 id="w-cats" className="mb-2 text-base font-semibold text-brand-900">
          카테고리별로 바로 시작
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {WRITTEN_CATEGORIES.map((c) => (
            <CategoryCard key={c.key} category={c.key} label={c.label} letter={c.letter} />
          ))}
        </ul>
      </section>

      <details open={!!preset} className="rounded-lg border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink">
          범위·방식 직접 정하기 <span className="font-normal text-muted">— 실습별·별표·이전 오답·계산 문제, 문항 수·순서·채점 방식·시간</span>
        </summary>
        <div className="border-t border-line">
          <WrittenSetup key={JSON.stringify(preset ?? null)} preset={preset} bare />
        </div>
      </details>

      <section aria-labelledby="w-topics" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="w-topics" className="text-base font-semibold text-brand-900">
            전체 주제 {all.length}개
          </h2>
          <span className="text-xs text-muted">
            학습 완료 표시 {all.filter((q) => completed.has(q.itemId)).length} / {all.length}
          </span>
        </div>
        {WRITTEN_CATEGORIES.map((c) => {
          const qs = all.filter((q) => q.category === c.key);
          if (qs.length === 0) return null;
          return (
            <details key={c.key} className="rounded-lg border border-line bg-surface">
              <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold text-ink">
                {c.letter}. {c.label} <span className="font-normal text-muted">{qs.length}개</span>
              </summary>
              <ul className="divide-y divide-line border-t border-line">
                {qs.map((q) => (
                  <li key={q.topicId} className="flex items-center gap-2 px-3 py-1.5">
                    <a
                      href={hrefOf({ page: 'writtenExam', topicId: q.topicId })}
                      className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-sm hover:text-brand-700"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{q.title}</span>
                        <span className="ml-1.5 text-xs text-muted">
                          {WRITTEN_KIND_LABELS[q.kind]} · p.{q.page}
                          {completed.has(q.itemId) && ' · 학습 완료'}
                        </span>
                      </span>
                      {q.availability !== 'gradable' && <Badge tone="warn">{AVAILABILITY_LABELS[q.availability]}</Badge>}
                      <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
                    </a>
                    <StarButton itemId={q.itemId} size={16} />
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </section>

      <section aria-labelledby="w-by-skill">
        <h2 id="w-by-skill" className="mb-1.5 text-base font-semibold text-brand-900">
          실습별 관련 주제
        </h2>
        <div className="flex flex-wrap gap-2">
          {getAllSkills().map((s) => (
            <a key={s.id} className="btn btn-sm" href={hrefOf({ page: 'writtenExam', topicId: `skill:${s.id}` })}>
              {s.name} ({all.filter((q) => q.relatedSkillIds.includes(s.id)).length})
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

function TopicDetail({ topicId }: { topicId: string }) {
  const q = baseQuestionOf(topicId)!;
  const variants = questionsOfTopic(topicId).filter((x) => x.isVariant);
  const diffs = getSourceDifferences().filter((d) => d.writtenTopicIds.includes(topicId));
  const range: WrittenRange = { kind: 'manual', topicIds: [topicId] };
  const gradable = q.availability === 'gradable';
  return (
    <div className="space-y-4">
      <PageHeader title={q.title} crumbs={[{ label: '수기 시험', href: hrefOf({ page: 'writtenExam' }) }, { label: q.title }]} />
      <WrittenTopicCard topicId={topicId} />
      {diffs.map((d) => (
        <Notice key={d.key}>
          <b>체크리스트와 기준 차이:</b> {d.summary} {d.usage}
        </Notice>
      ))}
      {variants.length > 0 && (
        <p className="text-sm text-muted">계산 연습: 자료집 예시 외에 수치를 바꾼 추가 연습 문제 {variants.length}개가 있습니다(G. 계산 문제).</p>
      )}
      {gradable ? (
        <WrittenSetup key={topicId} preset={{ mode: 'w_write', range }} />
      ) : (
        <Notice tone="warn">이 주제는 {AVAILABILITY_LABELS[q.availability]} 상태라 가리기·빈칸·시험을 만들지 않습니다. 원문만 볼 수 있습니다.</Notice>
      )}
      <p className="text-xs text-muted">ID {writtenItemId(topicId)}</p>
    </div>
  );
}
