import { BookOpen, ChevronRight, Columns3, EyeOff, FileText, PenLine, PlayCircle, RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { Badge } from '../../components/common/Badge';
import { PageHeader } from '../../components/common/states';
import { Notice, Pct, Segmented } from '../../components/common/ui';
import { emrSourceRef, getEMRFields, getEMRScenarios, getEMRSkillIds, getEMRSource, isScenarioGradable, REVIEW_STATUS_LABELS } from '../../engine/emr';
import { DEFAULT_GRADING_MODE, GRADING_MODE_INFO, getGradingModes } from '../../engine/grading';
import { MODE_INFO, type StudyResult, type TimerSetting } from '../../engine/learning';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { findActiveSession } from '../../storage/sessions';
import { listResults } from '../../storage/study-results';
import { formatDate } from '../records/format';
import { EmrReference } from './EmrReference';
import { startEmrSession } from './start-emr';

/** 최근 EMR 결과에서 빠뜨린 기록 요소(오답 복습 안내용) */
function missedFields(r: StudyResult | undefined): string[] {
  if (!r) return [];
  return r.rows
    .filter((x) => x.judgedBy === 'auto' && (x.errorTypes ?? []).length > 0 && !(x.errorTypes ?? []).includes('review_uncertain'))
    .map((x) => x.number);
}

function TimerPicker({ value, onChange }: { value: TimerSetting; onChange: (t: TimerSetting) => void }) {
  return (
    <div className="space-y-2">
      <Segmented
        name="시간 제한"
        value={value.kind === 'custom' ? 'custom' : 'none'}
        onChange={(v) =>
          onChange(
            v === 'none'
              ? { kind: 'none', minutes: null, onExpire: value.onExpire }
              : { kind: 'custom', minutes: value.minutes ?? 10, onExpire: value.onExpire },
          )
        }
        options={[
          { value: 'none', label: '시간 제한 없음' },
          { value: 'custom', label: '직접 설정' },
        ]}
      />
      {value.kind === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={120}
              inputMode="numeric"
              className="field w-20"
              value={value.minutes ?? 10}
              onChange={(e) => onChange({ ...value, minutes: Math.max(1, Math.min(120, Number(e.target.value) || 1)) })}
              aria-label="연습 시간(분)"
            />
            분
          </label>
          <Segmented
            name="시간이 끝나면"
            value={value.onExpire}
            onChange={(v) => onChange({ ...value, onExpire: v })}
            options={[
              { value: 'auto_submit', label: '자동 제출' },
              { value: 'lock', label: '입력 잠금' },
            ]}
          />
        </div>
      )}
      <p className="text-xs text-muted">EMR 작성의 공식 제한 시간은 자료에 없습니다. 직접 정한 시간은 연습용입니다.</p>
    </div>
  );
}

function GradingPicker({ value, onChange }: { value: GradingMode; onChange: (m: GradingMode) => void }) {
  return (
    <div>
      <Segmented
        name="채점 엄격도"
        value={value}
        onChange={onChange}
        options={getGradingModes().map((m) => ({ value: m, label: GRADING_MODE_INFO[m].label }))}
      />
      <p className="mt-1 text-xs text-muted">{GRADING_MODE_INFO[value].description}</p>
    </div>
  );
}

function SkillList() {
  const active = findActiveSession(undefined, undefined, 'emr');
  return (
    <div>
      <PageHeader
        title="EMR 기록"
        description="원문으로 기록 항목을 익히고 → 가린 채 떠올리고 → 빈 기록란 하나에 직접 씁니다. 점수는 웹 학습용 연습 점수입니다."
      />
      {active && (
        <a
          href={hrefOf({ page: 'session', sessionId: active.id })}
          className="mb-4 flex items-center gap-3 rounded-lg border border-brand-600 bg-brand-50 px-4 py-3 text-sm hover:bg-brand-100"
        >
          <PlayCircle size={20} className="text-brand-700" aria-hidden />
          <span className="flex-1">
            <b className="text-brand-900">이어서 하기</b> — {getEMRSource(active.skillId).skillName} · {MODE_INFO[active.mode].label} ·{' '}
            {formatDate(active.updatedAt)}
          </span>
          <ChevronRight size={18} aria-hidden />
        </a>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {getEMRSkillIds().map((sid) => {
          const src = getEMRSource(sid);
          const fields = getEMRFields(sid);
          const scenarios = getEMRScenarios(sid);
          const last = listResults(sid, 'emr')[0];
          return (
            <li key={sid}>
              <a href={hrefOf({ page: 'emr', skillId: sid })} className="block h-full rounded-lg border border-line bg-surface p-4 hover:border-brand-600">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-brand-900">{src.skillName}</span>
                  <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
                </div>
                <div className="mt-1 text-sm text-muted">
                  기록 요소 {fields.length}개 · 조건부 {fields.filter((f) => f.conditional).length}개 · {emrSourceRef(sid)}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {scenarios.length === 0 ? (
                    <Badge>사례 없음 · 항목 암기만</Badge>
                  ) : (
                    scenarios.map((s) => (
                      <Badge key={s.scenarioId} tone={isScenarioGradable(s) ? 'warn' : 'danger'}>
                        사례: {s.reviewStatus === 'needs_review' ? '자료 확인 필요' : '검토 전 연습용'}
                      </Badge>
                    ))
                  )}
                </div>
                {last && (
                  <div className="mt-2 text-xs text-muted">
                    최근 {MODE_INFO[last.mode].label} · 기록 정확도 <Pct value={last.summary.actionAccuracy} /> · {formatDate(last.finishedAt)}
                  </div>
                )}
              </a>
            </li>
          );
        })}
      </ul>
      <a
        href={hrefOf({ page: 'emrCompare' })}
        className="mt-4 flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm hover:border-brand-600"
      >
        <Columns3 size={18} className="text-brand-700" aria-hidden />
        <span className="flex-1">
          <b className="text-brand-900">실습별 EMR 비교</b> — 공통 항목·특수 항목·조건부 항목·확인 필요 표현
        </span>
        <ChevronRight size={18} aria-hidden />
      </a>
    </div>
  );
}

/** 학습 단계 한 줄(번호·제목·목적·시작) */
function Step({ no, icon, title, purpose, children }: { no: string; icon: ReactNode; title: string; purpose: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start">
      <span className="w-8 shrink-0 text-sm font-semibold tabular-nums text-brand-600" aria-hidden>
        {no}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
          <span className="text-brand-700" aria-hidden>
            {icon}
          </span>
          {title}
        </h3>
        <p className="text-sm text-muted">{purpose}</p>
        {children}
      </div>
    </li>
  );
}

function SkillEmr({ skillId }: { skillId: string }) {
  useStorageRevision();
  const [gradingMode, setGradingMode] = useState<GradingMode>(DEFAULT_GRADING_MODE);
  const [timer, setTimer] = useState<TimerSetting>({ kind: 'none', minutes: null, onExpire: 'auto_submit' });
  const scenarios = getEMRScenarios(skillId);
  const [scenarioId, setScenarioId] = useState<string>(scenarios.find(isScenarioGradable)?.scenarioId ?? scenarios[0]?.scenarioId ?? '');
  if (!getEMRSkillIds().includes(skillId)) {
    return (
      <div className="space-y-3">
        <PageHeader title="EMR 정의를 찾을 수 없습니다" crumbs={[{ label: 'EMR', href: hrefOf({ page: 'emr' }) }, { label: skillId }]} />
        <Notice tone="warn">
          "{skillId}" 실습의 EMR 정의가 없습니다.{' '}
          <a className="underline" href={hrefOf({ page: 'emr' })}>
            EMR 목록으로
          </a>
        </Notice>
      </div>
    );
  }
  const src = getEMRSource(skillId);
  const active = findActiveSession(skillId, undefined, 'emr');
  const results = listResults(skillId, 'emr');
  const lastAuto = results.find((r) => r.mode === 'emr_recall' || r.mode === 'emr_case');
  const missed = missedFields(lastAuto);
  const chosen = scenarios.find((s) => s.scenarioId === scenarioId);
  const settingsSummary = `${GRADING_MODE_INFO[gradingMode].label} · ${timer.kind === 'custom' ? `${timer.minutes}분` : '시간 제한 없음'}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${src.skillName} EMR`}
        crumbs={[{ label: 'EMR', href: hrefOf({ page: 'emr' }) }, { label: src.skillName }]}
        description={
          <>
            {emrSourceRef(skillId)} · 체크리스트 {src.checklistNumber}번 행 ·{' '}
            <a className="text-brand-700 underline" href={hrefOf({ page: 'emrCompare' })}>
              다른 실습과 비교
            </a>
          </>
        }
      />

      {active && (
        <a
          href={hrefOf({ page: 'session', sessionId: active.id })}
          className="flex items-center gap-3 rounded-lg border border-brand-600 bg-brand-50 px-4 py-3 text-sm hover:bg-brand-100"
        >
          <PlayCircle size={20} className="text-brand-700" aria-hidden />
          <span className="flex-1">
            <b className="text-brand-900">이어서 하기</b> — {MODE_INFO[active.mode].label} · {formatDate(active.updatedAt)}
          </span>
          <ChevronRight size={18} aria-hidden />
        </a>
      )}

      <section aria-labelledby="emr-steps" className="rounded-lg border border-line bg-surface">
        <h2 id="emr-steps" className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">
          학습 순서
        </h2>
        <ol className="divide-y divide-line">
          <Step no="01" icon={<BookOpen size={16} />} title="EMR 원문 학습" purpose="기록 항목 원문을 그대로 읽습니다. 조건부 항목과 출처를 함께 봅니다.">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => startEmrSession({ skillId, mode: 'emr_reference' })}>
                원문 학습 시작
              </button>
            </div>
          </Step>
          <Step
            no="02"
            icon={<EyeOff size={16} />}
            title="기록 항목 가리기 암기"
            purpose="항목과 개수를 가린 채 떠올린 뒤 공개하고, 기억한 항목·못한 항목을 스스로 표시합니다. 기억 못한 항목만 다시 할 수 있습니다."
          >
            <button type="button" className="btn btn-primary" onClick={() => startEmrSession({ skillId, mode: 'emr_cover' })}>
              가리기 암기 시작
            </button>
          </Step>
          <Step
            no="03"
            icon={<PenLine size={16} />}
            title="무힌트 기록 항목 쓰기"
            purpose="빈 입력란 하나에 기록 항목을 모두 씁니다. 항목 이름·개수·힌트 없이, 제출한 뒤에만 채점 결과를 봅니다."
          >
            <button type="button" className="btn btn-primary" onClick={() => startEmrSession({ skillId, mode: 'emr_recall', gradingMode, timer })}>
              시험 시작
            </button>
          </Step>
          <Step
            no="04"
            icon={<FileText size={16} />}
            title="사례 기반 EMR 작성"
            purpose="가상 사례(처방지·경과)를 보고 빈 Nursing Note 하나에 실제 기록을 씁니다. 항목 이름만 쓰면 기록한 것으로 보지 않습니다."
          >
            {scenarios.length === 0 ? (
              <Notice tone="warn">이 실습에는 사례 자료가 없어 사례 기반 시험을 할 수 없습니다. 원문 학습과 기록 항목 암기는 그대로 쓸 수 있습니다.</Notice>
            ) : (
              <div className="space-y-2">
                <div role="radiogroup" aria-label="사례 선택" className="space-y-1.5">
                  {scenarios.map((s) => (
                    <label
                      key={s.scenarioId}
                      className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${s.scenarioId === scenarioId ? 'border-brand-600 bg-brand-50' : 'border-line bg-surface'}`}
                    >
                      <input
                        type="radio"
                        name="emr-scenario"
                        className="mt-1"
                        checked={s.scenarioId === scenarioId}
                        onChange={() => setScenarioId(s.scenarioId)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="font-medium text-ink">{s.title}</span>{' '}
                        <Badge tone={isScenarioGradable(s) ? 'warn' : 'danger'}>{REVIEW_STATUS_LABELS[s.reviewStatus]}</Badge>
                      </span>
                    </label>
                  ))}
                </div>
                {chosen && !isScenarioGradable(chosen) && (
                  <Notice tone="warn">이 사례는 자료 확인 전이라 자동 채점하지 않습니다. 작성 연습 후 참고 기록과 직접 비교하세요.</Notice>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!chosen}
                  onClick={() => startEmrSession({ skillId, mode: 'emr_case', gradingMode, timer, scenarioId })}
                >
                  사례 시험 시작
                </button>
              </div>
            )}
          </Step>
          {missed.length > 0 && (
            <Step
              no="↻"
              icon={<RotateCcw size={16} />}
              title="EMR 오답 복습"
              purpose={
                <>
                  최근 {lastAuto ? MODE_INFO[lastAuto.mode].label : ''}에서 틀린 기록 요소: {missed.join(', ')}. 빠뜨린 요소 하나만 묻지 않고, 이 실습의 EMR
                  기록 항목 전체를 다시 무힌트로 떠올립니다.
                </>
              }
            >
              <button type="button" className="btn btn-primary" onClick={() => startEmrSession({ skillId, mode: 'emr_recall', gradingMode })}>
                전체 항목 다시 쓰기
              </button>
            </Step>
          )}
        </ol>
        <details className="border-t border-line px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-ink">
            세부 설정 <span className="font-normal text-muted">— 03·04 시험에 적용 · {settingsSummary}</span>
          </summary>
          <div className="mt-3 space-y-4">
            <GradingPicker value={gradingMode} onChange={setGradingMode} />
            <TimerPicker value={timer} onChange={setTimer} />
          </div>
        </details>
      </section>

      <details className="rounded-lg border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink">EMR 원문 바로 보기</summary>
        <div className="border-t border-line p-4">
          <EmrReference skillId={skillId} />
        </div>
      </details>

      {results.length > 0 && (
        <section>
          <h2 className="mb-2 text-base font-semibold text-brand-900">최근 EMR 결과</h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {results.slice(0, 5).map((r) => (
              <li key={r.id}>
                <a
                  href={hrefOf({ page: 'result', resultId: r.id })}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm hover:bg-brand-50"
                >
                  <span className="font-medium">{MODE_INFO[r.mode].label}</span>
                  <span className="text-muted">
                    {r.mode === 'emr_cover' ? (
                      '자기평가'
                    ) : (
                      <>
                        기록 정확도 <Pct value={r.summary.actionAccuracy} />
                      </>
                    )}
                  </span>
                  <span className="ml-auto text-xs text-muted">{formatDate(r.finishedAt)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function EmrHomePage({ skillId }: { skillId?: string }) {
  useStorageRevision();
  return skillId ? <SkillEmr skillId={skillId} /> : <SkillList />;
}
