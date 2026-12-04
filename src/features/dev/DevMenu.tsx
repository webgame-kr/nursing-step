import { ShieldAlert } from 'lucide-react';
import { hrefOf, type Route } from '../../app/useHashRoute';
import { GradingConsolePage } from '../../pages/GradingConsolePage';
import { OverviewPage } from '../../pages/OverviewPage';
import { ReviewPage } from '../../pages/ReviewPage';
import { SkillsPage } from '../../pages/SkillsPage';
import { WrittenPage } from '../../pages/WrittenPage';
import { getDatabaseMetadata, getValidationReport } from '../../repositories/database-repository';

// 검증은 앱을 열 때 한 번만 한다(데이터는 빌드에 포함된 정적 파일).
const report = getValidationReport();
const meta = getDatabaseMetadata();

const TABS: Array<{ route: Route; label: string }> = [
  { route: { page: 'overview' }, label: '데이터 개요' },
  { route: { page: 'skills' }, label: '체크리스트 데이터' },
  { route: { page: 'written' }, label: '수기 자료' },
  { route: { page: 'review' }, label: '검토 사항' },
  { route: { page: 'grading' }, label: '채점 콘솔' },
];

/** 개발자 메뉴: STEP 1·2의 데이터 확인 화면과 채점 콘솔. 정답·규칙이 보이므로 학습 화면과 분리한다. */
export function DevMenu({ route }: { route: Route }) {
  const page = route.page === 'dev' ? 'overview' : route.page;
  return (
    <div>
      <div className="mb-4 rounded-lg border border-line bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="font-semibold text-brand-900">개발자 메뉴</span>
          <span>DB 버전 {meta?.schemaVersion ?? '알 수 없음'}</span>
          <span className={report.ok ? 'font-semibold text-brand-700' : 'font-semibold text-danger-700'}>데이터 검증 {report.ok ? '통과' : '실패'}</span>
          <span className="flex items-center gap-1">
            <ShieldAlert size={13} aria-hidden /> 정답·채점 규칙이 보이는 개발용 화면입니다. 학습·시험 중에는 열지 마세요.
          </span>
        </div>
        <nav aria-label="개발자 메뉴" className="mt-3 flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <a
              key={t.label}
              href={hrefOf(t.route)}
              aria-current={t.route.page === page ? 'page' : undefined}
              className={`rounded-md border px-3 py-1.5 text-sm ${t.route.page === page ? 'border-brand-900 bg-brand-900 text-white' : 'border-line hover:border-brand-600'}`}
            >
              {t.label}
            </a>
          ))}
        </nav>
      </div>
      {page === 'overview' && <OverviewPage report={report} />}
      {route.page === 'skills' && <SkillsPage skillId={route.skillId} />}
      {route.page === 'written' && <WrittenPage topicId={route.topicId} />}
      {page === 'review' && <ReviewPage />}
      {page === 'grading' && <GradingConsolePage />}
    </div>
  );
}
