import { ClipboardList, Code2, FileText, History, Home, MoreHorizontal, NotebookPen, PenLine, Settings, Syringe, Timer, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ErrorBoundary, LoadingState, StorageErrorBanner } from '../components/common/states';
import { ToastHost } from '../components/common/toast';
import { HomePage } from '../features/dashboard/HomePage';
import { useSettings } from '../features/settings/useSettings';
import { useStorageRevision } from '../hooks/useStorageRevision';
import { listExams } from '../storage/exams';
import { DEV_PAGES, hrefOf, useHashRoute, type Route } from './useHashRoute';

/*
 * 화면은 필요할 때 내려받는다(첫 화면 크기 줄이기). 개발자 메뉴(채점 콘솔·데이터 확인)는 일반 사용자가 열 때까지 받지 않는다.
 */
const DevMenu = lazy(() => import('../features/dev/DevMenu').then((m) => ({ default: m.DevMenu })));
const EmrComparePage = lazy(() => import('../features/emr/EmrComparePage').then((m) => ({ default: m.EmrComparePage })));
const EmrHomePage = lazy(() => import('../features/emr/EmrHomePage').then((m) => ({ default: m.EmrHomePage })));
const MockExamPage = lazy(() => import('../features/mock-exam/MockExamPage').then((m) => ({ default: m.MockExamPage })));
const MockResultPage = lazy(() => import('../features/mock-exam/MockResultPage').then((m) => ({ default: m.MockResultPage })));
const PeerEvalPage = lazy(() => import('../features/peer/PeerEvalPage').then((m) => ({ default: m.PeerEvalPage })));
const WrittenHomePage = lazy(() => import('../features/written-exam/WrittenHomePage').then((m) => ({ default: m.WrittenHomePage })));
const InjectionSitesPage = lazy(() => import('../features/sites/InjectionSitesPage').then((m) => ({ default: m.InjectionSitesPage })));
const ExamPage = lazy(() => import('../features/exam/ExamPage').then((m) => ({ default: m.ExamPage })));
const RecordsPage = lazy(() => import('../features/records/RecordsPage').then((m) => ({ default: m.RecordsPage })));
const ResultPage = lazy(() => import('../features/results/ResultPage').then((m) => ({ default: m.ResultPage })));
const SessionPage = lazy(() => import('../features/session/SessionPage').then((m) => ({ default: m.SessionPage })));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const SkillDetailPage = lazy(() => import('../features/skills/SkillDetailPage').then((m) => ({ default: m.SkillDetailPage })));
const SkillListPage = lazy(() => import('../features/skills/SkillListPage').then((m) => ({ default: m.SkillListPage })));
const StudySetupPage = lazy(() => import('../features/setup/StudySetupPage').then((m) => ({ default: m.StudySetupPage })));
const WrongNotePage = lazy(() => import('../features/wrong-note/WrongNotePage').then((m) => ({ default: m.WrongNotePage })));

/** 시험 중에도 열 수 있는 화면(정답·원문·비교표·오답이 없는 화면) */
const SAFE_DURING_EXAM: ReadonlySet<Route['page']> = new Set(['home', 'exam', 'settings', 'mock', 'mockResult', 'notFound']);

function ExamGuard({ examId }: { examId: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-lg border border-line bg-surface p-5 text-sm">
      <h1 className="text-lg font-semibold text-brand-900">종합 실전시험이 진행 중입니다</h1>
      <p className="mt-2 text-muted">
        시험 중에는 정답이 보이는 화면(원문 학습·EMR·수기 자료·오답노트·결과·개발자 메뉴)을 열 수 없습니다. 시험을 제출하거나 종료한 뒤에 다시 여세요. 쓴 답은
        저장돼 있습니다.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a className="btn btn-primary" href={hrefOf({ page: 'mock', examId })}>
          시험으로 돌아가기
        </a>
        <a className="btn" href={hrefOf({ page: 'exam' })}>
          시험 종료하러 가기
        </a>
      </div>
    </div>
  );
}

function NotFound({ path }: { path: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-lg border border-line bg-surface p-5 text-sm">
      <h1 className="text-lg font-semibold text-brand-900">찾을 수 없는 화면입니다</h1>
      <p className="mt-2 text-muted">
        주소 <code className="rounded bg-canvas px-1">#/{path}</code>에 해당하는 화면이 없습니다. 주소가 바뀌었거나 잘못 입력됐을 수 있습니다. 학습 기록은 그대로입니다.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a className="btn btn-primary" href="#/">
          홈으로
        </a>
        <a className="btn" href={hrefOf({ page: 'learn' })}>
          실습 목록
        </a>
        <button type="button" className="btn" onClick={() => history.back()}>
          이전 화면
        </button>
      </div>
    </div>
  );
}

interface NavItem {
  route: Route;
  label: string;
  short: string;
  icon: ReactNode;
  match: Array<Route['page']>;
}

const NAV: NavItem[] = [
  { route: { page: 'home' }, label: '홈', short: '홈', icon: <Home size={18} aria-hidden />, match: ['home'] },
  { route: { page: 'learn' }, label: '실습 학습', short: '실습', icon: <ClipboardList size={18} aria-hidden />, match: ['learn', 'result'] },
  { route: { page: 'emr' }, label: 'EMR', short: 'EMR', icon: <FileText size={18} aria-hidden />, match: ['emr', 'emrCompare'] },
  { route: { page: 'writtenExam' }, label: '수기 시험', short: '수기', icon: <PenLine size={18} aria-hidden />, match: ['writtenExam'] },
  { route: { page: 'sites' }, label: '주사부위 정리', short: '주사부위', icon: <Syringe size={18} aria-hidden />, match: ['sites'] },
  { route: { page: 'exam' }, label: '모의시험', short: '시험', icon: <Timer size={18} aria-hidden />, match: ['exam', 'mockResult', 'peer'] },
  { route: { page: 'wrong' }, label: '오답노트', short: '오답', icon: <NotebookPen size={18} aria-hidden />, match: ['wrong'] },
  { route: { page: 'records' }, label: '학습기록', short: '기록', icon: <History size={18} aria-hidden />, match: ['records'] },
  { route: { page: 'settings' }, label: '설정', short: '설정', icon: <Settings size={18} aria-hidden />, match: ['settings'] },
];

/** 모바일 아래 탭: 주요 4개 + 더보기 */
const MOBILE_MAIN: Array<Route['page']> = ['home', 'learn', 'exam', 'wrong'];

function useApplyUiScale() {
  const { uiScale } = useSettings();
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-scale', String(uiScale));
  }, [uiScale]);
}

/** 학습·시험 집중 화면: 메뉴 없이 그 화면만 */
function Focused({ children, resetKey }: { children: ReactNode; resetKey: string }) {
  return (
    <div className="min-h-dvh-safe">
      <StorageErrorBanner />
      <ErrorBoundary resetKey={resetKey} where="focused">
        <Suspense fallback={<LoadingState />}>{children}</Suspense>
      </ErrorBoundary>
      <ToastHost />
    </div>
  );
}

function MoreSheet({ open, onClose, route }: { open: boolean; onClose: () => void; route: Route }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const items = NAV.filter((n) => !MOBILE_MAIN.includes(n.route.page));
  return (
    <dialog
      ref={ref}
      aria-label="더보기 메뉴"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="mb-0 mt-auto w-full max-w-none rounded-t-lg border border-line bg-surface p-0 text-ink backdrop:bg-black/30"
    >
      <div className="pb-safe">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="text-sm font-semibold">더보기</span>
          <button type="button" className="btn btn-icon btn-ghost" aria-label="닫기" onClick={onClose}>
            <X size={18} aria-hidden />
          </button>
        </div>
        <ul className="py-1">
          {items.map((n) => (
            <li key={n.label}>
              <a
                href={hrefOf(n.route)}
                onClick={onClose}
                aria-current={n.match.includes(route.page) ? 'page' : undefined}
                className="flex min-h-12 items-center gap-3 px-4 text-base aria-[current=page]:font-semibold aria-[current=page]:text-brand-900"
              >
                {n.icon}
                {n.label}
              </a>
            </li>
          ))}
          <li className="border-t border-line">
            <a href={hrefOf({ page: 'dev' })} onClick={onClose} className="flex min-h-12 items-center gap-3 px-4 text-sm text-muted">
              <Code2 size={16} aria-hidden /> 개발자 메뉴(정답·규칙 확인용)
            </a>
          </li>
        </ul>
      </div>
    </dialog>
  );
}

export function App() {
  const route = useHashRoute();
  useStorageRevision();
  useApplyUiScale();
  const [more, setMore] = useState(false);
  const openExam = listExams().find((e) => e.status === 'in_progress');
  const routeKey = hrefOf(route);

  // 학습·시험 세션은 집중 화면(메뉴 없음)
  if (route.page === 'session') {
    // 시험 중에는 다른 학습 세션(정답 피드백이 있는 모드)을 열지 않는다
    return (
      <Focused resetKey={routeKey}>
        {openExam ? (
          <div className="p-4 md:p-6">
            <ExamGuard examId={openExam.examId} />
          </div>
        ) : (
          <SessionPage sessionId={route.sessionId} />
        )}
      </Focused>
    );
  }
  // 종합 실전시험 진행도 집중 화면(정답이 있는 메뉴·개발자 메뉴로 가는 버튼 없음)
  if (route.page === 'mock') {
    return (
      <Focused resetKey={routeKey}>
        <MockExamPage examId={route.examId} />
      </Focused>
    );
  }

  // 진행 중인 종합시험이 있으면 정답이 보이는 화면을 막는다(주소를 직접 입력해도)
  const guarded = !!openExam && !SAFE_DURING_EXAM.has(route.page);
  const dev = DEV_PAGES.has(route.page) && !guarded;
  const mobileMoreActive = !NAV.filter((n) => MOBILE_MAIN.includes(n.route.page)).some((n) => n.match.includes(route.page));

  return (
    <div className="min-h-dvh-safe md:flex">
      <a
        href="#main"
        onClick={(e) => {
          // 해시 라우팅이라 #main으로 주소를 바꾸면 '없는 화면'이 된다 → 주소는 두고 본문으로 초점만 옮긴다
          e.preventDefault();
          const main = document.getElementById('main');
          main?.focus();
          main?.scrollIntoView();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        본문으로 건너뛰기
      </a>
      <aside className="hidden bg-brand-900 text-white md:sticky md:top-0 md:flex md:h-dvh md:w-56 md:shrink-0 md:flex-col">
        <a href="#/" className="block px-5 pb-0.5 pt-5 text-base font-bold tracking-wide">
          NURSING STEP
        </a>
        <div className="px-5 pb-4 text-xs text-white/70">기본간호학 실기시험 대비</div>
        <nav aria-label="주 메뉴" className="flex flex-col gap-0.5 px-2">
          {NAV.map((item) => {
            const active = item.match.includes(route.page);
            return (
              <a
                key={item.label}
                href={hrefOf(item.route)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm ${active ? 'bg-white/15 font-semibold' : 'text-white/85 hover:bg-white/10'}`}
              >
                {item.icon}
                <span className="flex-1">{item.label}</span>
              </a>
            );
          })}
        </nav>
        {openExam && (
          <a href={hrefOf({ page: 'mock', examId: openExam.examId })} className="mx-3 mt-4 rounded-md border border-white/30 px-3 py-2 text-xs text-white">
            <Timer size={13} className="mr-1 inline" aria-hidden />
            진행 중인 시험으로 돌아가기
          </a>
        )}
        <div className="mt-auto px-2 pb-4">
          <a
            href={hrefOf({ page: 'dev' })}
            aria-current={dev ? 'page' : undefined}
            className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs ${dev ? 'bg-white/15 font-semibold' : 'text-white/70 hover:bg-white/10'}`}
          >
            <Code2 size={15} aria-hidden /> 개발자 메뉴
          </a>
          <p className="px-3 pt-3 text-[11px] leading-snug text-white/70">학교 시험 학습용 · 실제 임상 지침 아님</p>
        </div>
      </aside>

      {/* 모바일 위 막대 */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-brand-900 px-4 py-3 text-white md:hidden">
        <a href="#/" className="text-base font-bold tracking-wide">
          NURSING STEP
        </a>
        {openExam && (
          <a href={hrefOf({ page: 'mock', examId: openExam.examId })} className="rounded border border-white/40 px-2 py-1 text-xs">
            시험으로 돌아가기
          </a>
        )}
      </header>

      <div className="min-w-0 flex-1 pb-24 md:pb-0">
        <StorageErrorBanner />
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-5 outline-none md:px-8 md:py-8">
          <ErrorBoundary resetKey={routeKey} where={route.page}>
            <Suspense fallback={<LoadingState />}>
              {guarded ? (
                <ExamGuard examId={openExam!.examId} />
              ) : (
                <>
                  {route.page === 'home' && <HomePage />}
                  {route.page === 'learn' && !route.skillId && <SkillListPage />}
                  {route.page === 'learn' && route.skillId && !route.mode && <SkillDetailPage skillId={route.skillId} />}
                  {route.page === 'learn' && route.skillId && route.mode && <StudySetupPage skillId={route.skillId} mode={route.mode} />}
                  {route.page === 'result' && <ResultPage resultId={route.resultId} />}
                  {route.page === 'emr' && <EmrHomePage skillId={route.skillId} />}
                  {route.page === 'emrCompare' && <EmrComparePage />}
                  {route.page === 'writtenExam' && <WrittenHomePage topicId={route.topicId} />}
                  {route.page === 'exam' && <ExamPage />}
                  {route.page === 'mockResult' && <MockResultPage examId={route.examId} />}
                  {route.page === 'peer' && <PeerEvalPage />}
                  {route.page === 'wrong' && <WrongNotePage />}
                  {route.page === 'records' && <RecordsPage />}
                  {route.page === 'sites' && <InjectionSitesPage />}
                  {route.page === 'settings' && <SettingsPage />}
                  {route.page === 'notFound' && <NotFound path={route.path} />}
                  {dev && <DevMenu route={route} />}
                </>
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* 모바일 아래 탭: 주요 4개 + 더보기 */}
      <nav aria-label="주 메뉴" className="pb-safe fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface md:hidden">
        {NAV.filter((n) => MOBILE_MAIN.includes(n.route.page)).map((item) => {
          const active = item.match.includes(route.page);
          return (
            <a
              key={item.label}
              href={hrefOf(item.route)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 text-xs ${active ? 'font-semibold text-brand-900' : 'text-muted'}`}
            >
              {item.icon}
              <span>{item.short}</span>
            </a>
          );
        })}
        <button
          type="button"
          onClick={() => setMore(true)}
          aria-haspopup="dialog"
          aria-current={mobileMoreActive ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${mobileMoreActive ? 'font-semibold text-brand-900' : 'text-muted'}`}
        >
          <MoreHorizontal size={18} aria-hidden />
          <span>더보기</span>
        </button>
      </nav>
      <MoreSheet open={more} onClose={() => setMore(false)} route={route} />
      <ToastHost />
    </div>
  );
}
