import { ChevronRight } from 'lucide-react';
import { hrefOf } from '../../app/useHashRoute';
import type { SkillProgress } from '../../storage/study-results';
import type { SkillInfo } from './skill-info';

/**
 * 실습 카드: 실습명·제한 시간·체크리스트 행 수·학습 상태·시작 버튼만 보인다.
 * 기록이 없으면 "학습 기록 없음"(가짜 수치 없음). 진행 중 세션이 있으면 "이어서 학습"으로 바로 간다.
 */
export function SkillCard({ info, progress, activeSessionId }: { info: SkillInfo; progress: SkillProgress; activeSessionId?: string | null }) {
  const touched = progress.touchedItemIds.size;
  const pct = info.rowCount === 0 ? 0 : touched / info.rowCount;
  const status = activeSessionId ? '진행 중인 학습 있음' : touched === 0 ? '학습 기록 없음' : `학습한 행 ${touched} / ${info.rowCount}`;
  return (
    <div className="flex flex-col rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-base font-semibold leading-snug text-brand-900">
          <a href={hrefOf({ page: 'learn', skillId: info.id })} className="hover:underline">
            {info.name}
          </a>
        </h3>
      </div>
      <p className="mt-1 text-sm text-muted">
        {info.durationMinutes === null ? '제한 시간 자료에 없음' : `제한 시간 ${info.durationMinutes}분`} · {info.rowCount}행
      </p>
      <div className="mt-3">
        <div className="text-xs text-muted">{status}</div>
        <div
          className="mt-1 h-1.5 overflow-hidden rounded bg-brand-50"
          role="progressbar"
          aria-label={`${info.name} 학습한 행`}
          aria-valuemin={0}
          aria-valuemax={info.rowCount}
          aria-valuenow={touched}
        >
          <div className="h-full bg-brand-600" style={{ width: `${Math.round(pct * 100)}%` }} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {activeSessionId ? (
          <a className="btn btn-primary btn-sm" href={hrefOf({ page: 'session', sessionId: activeSessionId })}>
            이어서 학습
          </a>
        ) : (
          <a className="btn btn-primary btn-sm" href={hrefOf({ page: 'learn', skillId: info.id })}>
            {touched === 0 ? '학습 시작' : '학습 계속'}
          </a>
        )}
        <a className="btn btn-sm btn-ghost" href={hrefOf({ page: 'learn', skillId: info.id })} aria-label={`${info.name} 학습 방식 보기`}>
          학습 방식 <ChevronRight size={14} aria-hidden />
        </a>
      </div>
    </div>
  );
}
