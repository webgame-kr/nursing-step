import { useState } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { Panel } from '../../components/common/Panel';
import { PageHeader } from '../../components/common/states';
import { ConfirmDialog, Segmented } from '../../components/common/ui';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { clearAll, isPersistent, listAppKeys, STORAGE_VERSION } from '../../storage/local-store';
import { listSessions } from '../../storage/sessions';
import { FONT_SIZES, UI_SCALES, updateSettings } from '../../storage/settings';
import { listResults } from '../../storage/study-results';
import { BackupPanel } from './BackupPanel';
import { MasterySettingsPanel } from './MasterySettingsPanel';
import { StorageNotice } from './StorageNotice';
import { useCompleted, useSettings, useStarred } from './useSettings';

export function SettingsPage() {
  useStorageRevision();
  const { fontSize, uiScale } = useSettings();
  const starred = useStarred();
  const completed = useCompleted();
  const [confirm, setConfirm] = useState(false);
  const [cleared, setCleared] = useState(false);
  const results = listResults().length;
  const sessions = listSessions().length;

  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="설정" description="글자 크기·숙련도 기준·백업·저장된 데이터를 관리합니다. 학습 기록은 이 브라우저에만 저장됩니다." />
      <Panel title="화면 글자 크기">
        <Segmented
          name="화면 글자 크기"
          value={String(uiScale)}
          onChange={(v) => updateSettings({ uiScale: Number(v) })}
          options={UI_SCALES.map((o) => ({ value: String(o.value), label: o.label }))}
        />
        <p className="mt-2 text-sm text-muted">메뉴·버튼·설명 등 화면 전체 글자가 함께 커집니다. 브라우저 확대(Ctrl + +)도 쓸 수 있습니다.</p>
      </Panel>
      <Panel title="체크리스트 원문 글자 크기">
        <Segmented
          name="글자 크기"
          value={String(fontSize)}
          onChange={(v) => updateSettings({ fontSize: Number(v) })}
          options={FONT_SIZES.map((n) => ({ value: String(n), label: `${n}px` }))}
        />
        <p className="original-text mt-3 rounded-md border border-line p-3" style={{ fontSize }}>
          원문 글자는 이 크기로 보입니다.
        </p>
      </Panel>

      <MasterySettingsPanel />
      <BackupPanel />

      <Panel title="저장된 학습 데이터">
        <StorageNotice />
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted">결과</dt>
            <dd className="tabular-nums">{results}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">세션</dt>
            <dd className="tabular-nums">{sessions}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">별표</dt>
            <dd className="tabular-nums">{starred.size}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">완료 표시</dt>
            <dd className="tabular-nums">{completed.size}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-muted">
          저장 형식 버전 {STORAGE_VERSION} · {isPersistent() ? '브라우저 저장소 사용 중' : '브라우저 저장소를 쓸 수 없음(메모리에만 저장)'} · 저장 키{' '}
          {listAppKeys().length}개
        </p>
        <button type="button" className="btn mt-3 border-danger-700 text-danger-700" onClick={() => setConfirm(true)}>
          전체 기록 초기화
        </button>
        {cleared && <p className="mt-2 text-sm text-brand-700">지웠습니다.</p>}
      </Panel>

      <Panel title="개발자 메뉴">
        <p className="text-sm text-muted">
          데이터 확인 화면과 채점 콘솔은{' '}
          <a className="text-brand-700 underline" href={hrefOf({ page: 'dev' })}>
            개발자 메뉴
          </a>
          에 있습니다. 정답과 채점 규칙이 보이므로 학습 중에는 열지 마세요.
        </p>
      </Panel>

      <ConfirmDialog
        open={confirm}
        danger
        title="학습 데이터를 모두 지울까요?"
        confirmLabel="모두 지우기"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          clearAll();
          setConfirm(false);
          setCleared(true);
        }}
      >
        이 브라우저에 저장된 결과 {results}개, 세션 {sessions}개, 별표 {starred.size}개, 완료 표시 {completed.size}개와 오답노트·시도 기록·종합시험·실제 술기
        평가·설정을 지웁니다. 되돌릴 수 없으니 먼저 기록을 내보내 두세요. 학교 자료(원문)는 지워지지 않습니다.
      </ConfirmDialog>
    </div>
  );
}
