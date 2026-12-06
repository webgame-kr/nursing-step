import { Syringe } from 'lucide-react';
import { hrefOf } from '../../app/useHashRoute';
import { PageHeader } from '../../components/common/states';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { findActiveSession } from '../../storage/sessions';
import { getSkillProgress } from '../../storage/study-results';
import { useCompleted } from '../settings/useSettings';
import { getAllSkillInfo } from './skill-info';
import { SkillCard } from './SkillCard';

export function SkillListPage() {
  useStorageRevision();
  const completed = useCompleted();
  const skills = getAllSkillInfo();
  return (
    <div>
      <PageHeader
        title="실습 학습"
        description="실습을 고르면 원문 익히기 → 순서 → 세부사항 → 실전 대비 → 기록·수기 → 종합시험 순서로 학습할 수 있습니다."
        actions={
          <a className="btn" href={hrefOf({ page: 'sites' })}>
            <Syringe size={16} aria-hidden /> 주사부위 정리
          </a>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {skills.map((s) => (
          <SkillCard
            key={s.id}
            info={s}
            progress={getSkillProgress(s.id, completed)}
            activeSessionId={findActiveSession(s.id, undefined, 'checklist')?.id ?? null}
          />
        ))}
      </div>
    </div>
  );
}
