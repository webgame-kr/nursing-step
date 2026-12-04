import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Panel } from '../../components/common/Panel';
import { ConfirmDialog, Notice, Segmented } from '../../components/common/ui';
import { WRITTEN_SCOPE_ID } from '../../engine/learning';
import { getAllSkills } from '../../repositories/database-repository';
import { analyzeImport, applyImport, backupFileName, exportLearningData, resetScope, type ImportAnalysis } from '../../storage/backup';
import { toast } from '../../components/common/toast';

/**
 * 학습 기록 백업·복구·실습별 초기화. 이 브라우저에만 저장되며 다른 기기와 자동으로 맞춰지지 않는다.
 * 가져오기는 먼저 검사하고 요약을 보여 준 뒤 병합/교체를 확인받는다. 잘못된 파일은 기존 기록을 건드리지 않는다.
 */
export function BackupPanel() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmImport, setConfirmImport] = useState(false);
  const [scope, setScope] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);

  const download = () => {
    const data = exportLearningData();
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg({
      tone: 'info',
      text: `내보냈습니다(결과 ${data.data.results?.length ?? 0}개). 파일에는 학습 기록과 원문 일부(결과의 원문 행)가 들어 있으니 공개 장소에 올리지 마세요.`,
    });
  };

  const onFile = async (f: File | undefined) => {
    setMsg(null);
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) {
      setAnalysis({ ok: false, error: '파일이 너무 큽니다(20MB 초과). 기존 기록은 그대로입니다.' });
      return;
    }
    setAnalysis(analyzeImport(await f.text()));
  };

  const scopeLabel = scope === WRITTEN_SCOPE_ID ? '수기 시험 전체' : (getAllSkills().find((s) => s.id === scope)?.name ?? '');

  return (
    <Panel title="학습 기록 백업·복구">
      <Notice>기록은 이 브라우저에만 저장됩니다. 다른 기기와 자동으로 맞춰지지 않으니, 기기를 옮길 때는 내보낸 파일을 가져오세요.</Notice>
      {msg && (
        <div className="mt-3">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={download}>
          <Download size={15} aria-hidden /> 전체 기록 JSON 내보내기
        </button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
          <Upload size={15} aria-hidden /> 기록 가져오기
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="가져올 백업 파일"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {analysis && !analysis.ok && (
        <div className="mt-3">
          <Notice tone="warn">{analysis.error}</Notice>
        </div>
      )}
      {analysis?.ok && (
        <div className="mt-3 rounded-md border border-line p-3 text-sm">
          <div className="font-semibold text-brand-900">가져올 내용 확인</div>
          <ul className="mt-1 space-y-0.5 text-muted">
            <li>내보낸 시각: {analysis.summary.exportedAt}</li>
            <li>
              결과 {analysis.summary.results.incoming}개 (이미 있음 {analysis.summary.results.duplicate} · 새 결과 {analysis.summary.results.fresh})
            </li>
            <li>
              세션 {analysis.summary.sessions.incoming}개 (이미 있음 {analysis.summary.sessions.duplicate}) · 시도 기록 {analysis.summary.attempts.incoming}개
              (이미 있음 {analysis.summary.attempts.duplicate})
            </li>
            <li>
              별표 {analysis.summary.starred} · 완료 표시 {analysis.summary.completed} · 사용자 판정 {analysis.summary.judgments} · 종합시험{' '}
              {analysis.summary.exams} · 실제 술기 평가 {analysis.summary.peerEvals}
            </li>
          </ul>
          <div className="mt-2">
            <Segmented
              name="가져오기 방식"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'merge', label: '병합(기존 기록 유지)' },
                { value: 'replace', label: '교체(기존 기록 지움)' },
              ]}
            />
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-primary" onClick={() => setConfirmImport(true)}>
              가져오기
            </button>
            <button type="button" className="btn" onClick={() => setAnalysis(null)}>
              취소
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 border-t border-line pt-4">
        <div className="mb-2 text-sm font-semibold text-ink">실습별 기록 초기화</div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-0.5 text-xs text-muted">
            대상
            <select className="field py-1.5 text-sm" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">고르세요</option>
              {getAllSkills().map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value={WRITTEN_SCOPE_ID}>수기 시험 전체</option>
            </select>
          </label>
          <button type="button" className="btn border-danger-700 text-danger-700" disabled={!scope} onClick={() => setConfirmReset(true)}>
            이 기록만 지우기
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">
          결과·세션·시도 기록·판정·별표·완료 표시·실제 술기 평가를 지웁니다. 여러 실습을 묶은 종합 실전시험 기록은 남깁니다.
        </p>
      </div>

      <ConfirmDialog
        open={confirmImport}
        danger={mode === 'replace'}
        title={mode === 'replace' ? '기존 기록을 백업 내용으로 바꿀까요?' : '백업을 병합할까요?'}
        confirmLabel={mode === 'replace' ? '교체' : '병합'}
        onCancel={() => setConfirmImport(false)}
        onConfirm={() => {
          setConfirmImport(false);
          if (!analysis?.ok) return;
          const err = applyImport(analysis.backup, mode);
          setMsg(
            err
              ? { tone: 'warn', text: `가져오지 못했습니다. 기존 기록은 가져오기 전 상태로 되돌렸습니다. (${err})` }
              : { tone: 'info', text: mode === 'replace' ? '백업 내용으로 바꿨습니다.' : '병합했습니다. 같은 ID의 기록은 기존 것을 남겼습니다.' },
          );
          if (!err) toast(mode === 'replace' ? '백업 내용으로 바꿨습니다' : '백업을 병합했습니다');
          if (!err) setAnalysis(null);
        }}
      >
        {mode === 'replace'
          ? '이 브라우저의 학습 기록(결과·세션·시도·별표·완료·판정·설정·종합시험·실제 술기 평가)을 지우고 백업 내용으로 바꿉니다. 되돌릴 수 없으니 먼저 지금 기록을 내보내 두세요.'
          : '기존 기록은 지우지 않고 새 기록만 더합니다. 같은 ID의 결과·시도는 기존 것을 남깁니다.'}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmReset}
        danger
        title={`${scopeLabel} 기록을 지울까요?`}
        confirmLabel="지우기"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          const err = resetScope(scope);
          setMsg(err ? { tone: 'warn', text: `지우지 못했습니다. 기록은 그대로입니다. (${err})` } : { tone: 'info', text: `${scopeLabel} 기록을 지웠습니다.` });
        }}
      >
        {scopeLabel}의 학습 기록을 지웁니다. 되돌릴 수 없습니다. 학교 자료(원문)는 지워지지 않습니다.
      </ConfirmDialog>
    </Panel>
  );
}
