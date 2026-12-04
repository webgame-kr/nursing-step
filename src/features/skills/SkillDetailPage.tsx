import { ChevronRight, PlayCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { Badge } from '../../components/common/Badge';
import { EmptyState, PageHeader } from '../../components/common/states';
import { Pct } from '../../components/common/ui';
import { getEMRScenarios, isScenarioGradable } from '../../engine/emr';
import { DIFFICULTY_LABELS, MODE_INFO, type StudyMode } from '../../engine/learning';
import { candidatesFor } from '../../engine/written';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { findActiveSession } from '../../storage/sessions';
import { getSkillProgress, getWrongItemIds, listResults } from '../../storage/study-results';
import { formatDate } from '../records/format';
import { useCompleted, useStarred } from '../settings/useSettings';
import { getSkillInfo } from './skill-info';

/**
 * 실습 단원 화면. 학습 방식을 목적별 6단계로 묶어 보인다(01 원문 → 06 종합시험).
 * 각 학습은 기본값으로 바로 시작하고, 세부 설정은 시작 화면에서 펼친다.
 */

interface Step {
  no: string;
  title: string;
  purpose: string;
  modes?: StudyMode[];
  extra?: ReactNode;
}

function ModeLink({ skillId, mode }: { skillId: string; mode: StudyMode }) {
  const mi = MODE_INFO[mode];
  return (
    <li>
      <a href={hrefOf({ page: 'learn', skillId, mode })} className="flex min-h-12 items-center gap-3 px-3 py-2.5 hover:bg-brand-50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{mi.label}</span>
          <span className="block text-xs text-muted">{mi.description}</span>
        </span>
        <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
      </a>
    </li>
  );
}

function PlainLink({ href, title, desc, badge }: { href: string; title: string; desc: string; badge?: ReactNode }) {
  return (
    <li>
      <a href={href} className="flex min-h-12 items-center gap-3 px-3 py-2.5 hover:bg-brand-50">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink">
            {title}
            {badge}
          </span>
          <span className="block text-xs text-muted">{desc}</span>
        </span>
        <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
      </a>
    </li>
  );
}

export function SkillDetailPage({ skillId }: { skillId: string }) {
  useStorageRevision();
  const completed = useCompleted();
  const starred = useStarred();
  const info = getSkillInfo(skillId);
  if (!info) {
    return (
      <EmptyState
        title="실습을 찾을 수 없습니다"
        action={
          <a className="btn btn-sm" href={hrefOf({ page: 'learn' })}>
            실습 목록
          </a>
        }
      >
        주소의 실습 ID "{skillId}"가 자료에 없습니다.
      </EmptyState>
    );
  }
  const progress = getSkillProgress(skillId, completed);
  const active = findActiveSession(skillId, undefined, 'checklist');
  const results = listResults(skillId, 'checklist').slice(0, 5);
  const starCount = [...starred].filter((id) => id.startsWith(`${skillId}:`)).length;
  const wrongCount = getWrongItemIds(skillId).size;
  const scenarios = getEMRScenarios(skillId);
  const gradableCases = scenarios.filter(isScenarioGradable).length;
  const written = candidatesFor({ kind: 'skill', skillId });

  const steps: Step[] = [
    { no: '01', title: '원문 익히기', purpose: '학교 체크리스트 원문을 그대로 읽고, 가린 채 떠올려 봅니다.', modes: ['original', 'cover'] },
    {
      no: '02',
      title: '순서 익히기',
      purpose: '다음 행동 고르기, 전체 순서 조립, 빠진 행동 찾기로 수행 순서를 익힙니다.',
      modes: ['next_choice', 'assemble', 'missing'],
    },
    {
      no: '03',
      title: '세부사항 암기',
      purpose: '수치·단위·조건 같은 세부사항을 빈칸으로 외웁니다.',
      modes: ['blank'],
      extra: (
        <p className="px-3 pb-3 text-xs text-muted">
          선택 항목 집중: 학습 시작 화면의 <b>세부 설정 → 범위</b>에서 "별표 항목"(지금 {starCount}개)이나 "이전에 틀린 항목"(지금 {wrongCount}개)을 고르면 그
          항목만 학습합니다.
        </p>
      ),
    },
    { no: '04', title: '실전 대비', purpose: '힌트 없이 한 단계씩, 또는 전체 수행 순서를 직접 씁니다.', modes: ['step_write', 'full_write'] },
    {
      no: '05',
      title: '기록 및 수기',
      purpose: 'EMR에 기록할 항목을 힌트 없이 쓰고, 자료집 기반 수기 문제를 풉니다.',
      extra: (
        <ul className="divide-y divide-line">
          <PlainLink href={hrefOf({ page: 'emr', skillId })} title="EMR 기록 항목 시험" desc="이 실습의 EMR 기록 항목 참고·가리기·무힌트 회상" />
          <PlainLink
            href={hrefOf({ page: 'emr', skillId })}
            title="EMR 사례 작성"
            desc={
              scenarios.length === 0
                ? '이 실습의 사례 자료가 없습니다.'
                : gradableCases > 0
                  ? `가상 연습 사례 ${gradableCases}개로 간호기록을 씁니다(교수 검토 전 연습 사례).`
                  : '사례가 임상 검토 대기라 자동 채점하지 않습니다.'
            }
            badge={scenarios.length > 0 && gradableCases === 0 ? <Badge tone="warn">검토 대기</Badge> : undefined}
          />
          <PlainLink
            href={hrefOf({ page: 'writtenExam' })}
            title="관련 수기 시험"
            desc={
              written.usable.length > 0
                ? `이 실습 관련 수기 주제의 문제 ${written.usable.length}개(자료집 기반 연습 문제)`
                : '이 실습과 연결된 자동 출제 수기 문제가 없습니다.'
            }
            badge={written.excluded.length > 0 ? <Badge tone="warn">보류 {written.excluded.length}</Badge> : undefined}
          />
        </ul>
      ),
    },
    {
      no: '06',
      title: '종합 실전시험',
      purpose: '체크리스트 → EMR → 수기를 이어서 보고, 최종 제출 뒤에만 결과를 봅니다.',
      extra: (
        <ul>
          <PlainLink href={hrefOf({ page: 'exam' })} title="모의시험 설정으로" desc="실습·시험 유형·난이도를 고르고 시작합니다." />
        </ul>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        crumbs={[{ label: '실습 학습', href: hrefOf({ page: 'learn' }) }, { label: info.name }]}
        title={info.name}
        description={
          <>
            자료 {info.pages} · 제한 시간 {info.durationMinutes === null ? '자료에 없음' : `${info.durationMinutes}분`} · 체크리스트 {info.rowCount}행 · 학습한
            행 {progress.touchedItemIds.size} · 별표 {starCount} · 최근 틀린 행 {wrongCount}
          </>
        }
      />

      {active && (
        <a
          href={hrefOf({ page: 'session', sessionId: active.id })}
          className="mb-5 flex items-center gap-3 rounded-lg border border-brand-600 bg-brand-50 px-4 py-3 text-sm hover:bg-brand-100"
        >
          <PlayCircle size={20} className="shrink-0 text-brand-700" aria-hidden />
          <span className="min-w-0 flex-1">
            <b className="text-brand-900">이어서 학습</b> — {MODE_INFO[active.mode].label} ({DIFFICULTY_LABELS[active.difficulty]}) · 마지막 저장{' '}
            {formatDate(active.updatedAt)}
          </span>
          <ChevronRight size={16} aria-hidden />
        </a>
      )}

      <ol className="grid gap-3 lg:grid-cols-2">
        {steps.map((s) => (
          <li key={s.no} className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-3 py-2.5">
              <h2 className="flex items-baseline gap-2 text-base font-semibold text-brand-900">
                <span className="text-sm tabular-nums text-muted">{s.no}</span>
                {s.title}
              </h2>
              <p className="mt-0.5 text-xs text-muted">{s.purpose}</p>
            </div>
            {s.modes && (
              <ul className="divide-y divide-line">
                {s.modes.map((m) => (
                  <ModeLink key={m} skillId={skillId} mode={m} />
                ))}
              </ul>
            )}
            {s.extra}
          </li>
        ))}
      </ol>

      {info.specials.length > 0 && (
        <details className="mt-4 rounded-lg border border-line bg-surface">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">이 실습의 학습 안내 ({info.specials.length})</summary>
          <ul className="space-y-2 border-t border-line px-4 py-3 text-sm">
            {info.specials.map((s) => (
              <li key={s.key}>
                <b className="text-ink">{s.title}</b> <span className="text-muted">{s.body}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <section aria-labelledby="recent-h" className="mt-4 rounded-lg border border-line bg-surface">
        <h2 id="recent-h" className="border-b border-line px-4 py-3 text-sm font-semibold">
          최근 체크리스트 결과
        </h2>
        {results.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">아직 결과가 없습니다. 01 원문 익히기부터 시작해 보세요.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {results.map((r) => (
              <li key={r.id}>
                <a href={hrefOf({ page: 'result', resultId: r.id })} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-brand-50">
                  <span className="font-medium">{MODE_INFO[r.mode].label}</span>
                  <span className="text-muted">{DIFFICULTY_LABELS[r.difficulty]}</span>
                  <span className="text-muted">{formatDate(r.finishedAt)}</span>
                  <span className="ml-auto text-muted">
                    {r.mode === 'cover' ? (
                      '자기평가'
                    ) : (
                      <>
                        행동 <Pct value={r.summary.actionAccuracy} />
                      </>
                    )}
                    {r.summary.orderAccuracy !== null && (
                      <>
                        {' '}
                        · 순서 <Pct value={r.summary.orderAccuracy} />
                      </>
                    )}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
