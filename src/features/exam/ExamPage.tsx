import { ClipboardCheck, Play, Timer } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { Badge } from '../../components/common/Badge';
import { Panel } from '../../components/common/Panel';
import { PageHeader } from '../../components/common/states';
import { ConfirmDialog, Notice, Segmented } from '../../components/common/ui';
import {
  CHECKLIST_METHOD_LABELS,
  defaultsForLevel,
  EXAM_LEVEL_LABELS,
  EXAM_PART_LABELS,
  EXAM_TYPE_LABELS,
  partsForType,
  type ChecklistMethod,
  type EmrMethod,
  type ExamConfig,
  type ExamLevel,
  type ExamPartKind,
  type ExamType,
  type WrittenScope,
} from '../../engine/exam';
import { GRADING_MODE_INFO, getGradingModes } from '../../engine/grading';
import { MODE_INFO, type StudyMode } from '../../engine/learning';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getAllSkills, getAllWrittenTopics } from '../../repositories/database-repository';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { findOpenExam, listExams } from '../../storage/exams';
import { abandonMockExam, startMockExam } from '../mock-exam/exam-controller';
import { emrCaseAvailability, writtenAvailableCount } from '../mock-exam/phase-sources';
import { formatDate } from '../records/format';

/** 기본으로 보이는 시험 유형 */
const TYPES: ExamType[] = ['full', 'checklist_emr', 'emr_written', 'custom'];
/** 여러 실습을 쓰는 유형(작게 따로) */
const MULTI_TYPES: ExamType[] = ['random', 'multi'];
const LEVELS: ExamLevel[] = ['basic', 'advanced', 'exam'];
const WRITTEN_SCOPE_LABELS: Record<WrittenScope, string> = {
  related: '선택 실습 관련 주제',
  related_common: '관련 주제 + 투약 공통',
  all: '전체 수기(국소투약 포함)',
};

const SINGLE_TESTS: Array<{ mode: StudyMode; note: string }> = [
  { mode: 'full_write', note: '힌트 없이 전체 수행 순서를 씁니다.' },
  {
    mode: 'next_choice',
    note: '실전 난이도: 섞인 행동 보드에서 순서대로 고릅니다.',
  },
  { mode: 'assemble', note: '실전 난이도: 정답 표시 없이 카드를 놓습니다.' },
  {
    mode: 'step_write',
    note: '실전 난이도: 단계 목록을 직접 쓰고 제출 뒤 채점합니다.',
  },
];

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold text-muted">{label}</div>
      {children}
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

function NumberInput({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <label className="inline-flex items-center gap-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={240}
        className="field w-20"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Math.max(1, Math.min(240, Number(e.target.value))))}
      />
      <span className="text-muted">분</span>
    </label>
  );
}

/** 난이도가 실제로 쓰는 방식(기본값). 세부 설정에서 바꿀 수 있다 */
function levelHint(l: ExamLevel): string {
  const d = defaultsForLevel(l);
  const emr = d.emrMethod === 'case' ? '사례 기반 EMR' : 'EMR 기록 항목 쓰기';
  return `${EXAM_LEVEL_LABELS[l]}: 체크리스트 ${CHECKLIST_METHOD_LABELS[d.checklistMethod]} + ${emr} + 수기 자유서술 · 이전 단계 수정 ${d.allowRevisit ? '허용' : '안 됨'} · 모든 단계 끝난 뒤 채점`;
}

/**
 * 모의시험: 종합 실전시험 설정·이어하기·지난 시험, 실습별 단독 실전 테스트, 실제 술기 평가 바로가기.
 */
export function ExamPage() {
  useStorageRevision();
  const skills = getAllSkills();
  const open = findOpenExam();
  const past = listExams()
    .filter((e) => e.status === 'graded' || e.status === 'abandoned')
    .slice(0, 10);

  const [type, setType] = useState<ExamType>('full');
  const [level, setLevel] = useState<ExamLevel>('exam');
  const d0 = defaultsForLevel('exam');
  const [skillIds, setSkillIds] = useState<string[]>([skills[0]?.id ?? 'oral']);
  const [customParts, setCustomParts] = useState<ExamPartKind[]>(['checklist', 'emr', 'written']);
  const [checklistMethod, setChecklistMethod] = useState<ChecklistMethod>(d0.checklistMethod);
  const [emrMethod, setEmrMethod] = useState<EmrMethod>(d0.emrMethod);
  const [writtenScope, setWrittenScope] = useState<WrittenScope>(d0.writtenScope);
  const [writtenCount, setWrittenCount] = useState(5);
  const [gradingMode, setGradingMode] = useState<GradingMode>('strict_semantic');
  const [timerKind, setTimerKind] = useState<ExamConfig['timer']['kind']>('none');
  const [totalMin, setTotalMin] = useState<number | null>(30);
  const [partMin, setPartMin] = useState<Partial<Record<ExamPartKind, number | null>>>({});
  const [onExpire, setOnExpire] = useState<'auto_submit' | 'lock'>('auto_submit');
  const [allowRevisit, setAllowRevisit] = useState(d0.allowRevisit);
  const [dialog, setDialog] = useState<'abandon' | 'replace' | null>(null);

  const parts = type === 'custom' ? customParts : partsForType(type);
  const multi = type === 'multi' || type === 'random';
  const chooseLevel = (l: ExamLevel) => {
    setLevel(l);
    const d = defaultsForLevel(l);
    setChecklistMethod(d.checklistMethod);
    setEmrMethod(d.emrMethod);
    setWrittenScope(d.writtenScope);
    setAllowRevisit(d.allowRevisit);
  };
  const toggleSkill = (id: string) => {
    if (!multi) return setSkillIds([id]);
    setSkillIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  const effectiveSkills = type === 'random' && skillIds.length === 0 ? skills.map((s) => s.id) : skillIds;

  // 시작 전 평가 범위 안내
  const notices: string[] = [];
  const blockers: string[] = [];
  if (effectiveSkills.length === 0) blockers.push('실습을 하나 이상 고르세요.');
  if (parts.length === 0) blockers.push('시험 단계를 하나 이상 고르세요.');
  if (parts.includes('emr') && emrMethod === 'case') {
    const unavailable = effectiveSkills.filter((s) => !emrCaseAvailability(s).available);
    if (unavailable.length > 0) {
      const names = unavailable.map((s) => skills.find((x) => x.id === s)?.name ?? s).join(', ');
      blockers.push(
        `사례 기반 EMR을 쓸 수 없는 실습: ${names} (${emrCaseAvailability(unavailable[0]!).reason}). EMR 방식을 "기록 항목 쓰기"로 바꾸거나 실습을 바꾸세요. 자동으로 바꾸지 않습니다.`,
      );
    }
  }
  if (parts.includes('written')) {
    const avail = writtenAvailableCount({
      skillIds: effectiveSkills,
      writtenScope,
    });
    if (avail === 0) blockers.push('고른 범위에 낼 수 있는 수기 문항이 없습니다.');
    else if (writtenCount > avail) notices.push(`수기 문항은 ${avail}개만 낼 수 있습니다(요청 ${writtenCount}개). 같은 문제를 반복해 채우지 않습니다.`);
    const held = getAllWrittenTopics().filter((t) => t.gradingStatus === 'hold_for_clinical_review');
    if (held.length > 0 && (writtenScope === 'all' || effectiveSkills.includes('transfusion'))) {
      notices.push(`임상 안전 검토 보류 주제 ${held.length}개(수혈반응)는 출제하지 않습니다. 원문은 수기 시험 화면에서 볼 수 있습니다.`);
    }
  }
  notices.push('채점 규칙은 교수 검토 전 초안(draft)입니다. 점수는 웹 학습용 연습 점수이며 학교 공식 점수가 아닙니다.');
  if (type === 'random') notices.push('무작위 실습은 시작할 때 고른 후보 중 하나로 정해지고, 시작 전에는 알려 주지 않습니다.');

  const timer: ExamConfig['timer'] = {
    kind: timerKind,
    totalMinutes: timerKind === 'total' ? totalMin : null,
    partMinutes:
      timerKind === 'per_part'
        ? (Object.fromEntries(Object.entries(partMin).filter(([, v]) => v !== null && v !== undefined)) as Partial<Record<ExamPartKind, number>>)
        : {},
    onExpire,
  };

  const start = () => {
    const config: ExamConfig = {
      examType: type,
      skillIds: effectiveSkills,
      level,
      parts,
      checklistMethod,
      emrMethod,
      writtenScope,
      writtenCount,
      gradingMode,
      timer,
      allowRevisit,
    };
    startMockExam(config, notices);
  };

  const advancedSummary = [
    parts.includes('checklist') ? CHECKLIST_METHOD_LABELS[checklistMethod] : null,
    parts.includes('emr') ? (emrMethod === 'case' ? '사례 EMR' : 'EMR 기록 항목 쓰기') : null,
    parts.includes('written') ? `수기 ${writtenCount}문항` : null,
    timerKind === 'none' ? '자유 시간' : timerKind === 'total' ? `전체 ${totalMin ?? '—'}분` : '단계별 시간',
    allowRevisit ? '이전 단계 수정 허용' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const sourceTimes = effectiveSkills
    .map((id) => skills.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => !!s)
    .map((s) => `${s.name} ${s.durationMinutes === null ? '자료에 없음' : `${s.durationMinutes}분`}`);

  return (
    <div className="space-y-5">
      <PageHeader title="모의시험" description="체크리스트 → EMR → 수기를 한 시험으로 잇습니다. 최종 제출 전까지 정답·점수를 보여 주지 않습니다." />

      {open && (
        <Panel title="진행 중인 시험">
          <p className="text-sm">
            <b>{EXAM_TYPE_LABELS[open.config.examType]}</b> · {open.config.skillIds.map((s) => skills.find((x) => x.id === s)?.name ?? s).join(', ')} · 시작{' '}
            {formatDate(open.startedAt)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a className="btn btn-primary" href={hrefOf({ page: 'mock', examId: open.examId })}>
              <Play size={15} aria-hidden /> 이어서 하기
            </a>
            <button type="button" className="btn" onClick={() => setDialog('abandon')}>
              기존 시험 종료
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">새 시험을 시작하려면 먼저 기존 시험을 종료하세요. 종료해도 쓴 답은 지우지 않습니다(채점하지 않음).</p>
        </Panel>
      )}

      <Panel title="종합 실전시험 설정">
        <div className="space-y-4">
          <Field label="시험 유형">
            <Segmented
              name="시험 유형"
              value={type}
              onChange={(v) => {
                setType(v);
                if (v !== 'multi' && v !== 'random') setSkillIds((c) => (c.slice(0, 1).length ? c.slice(0, 1) : [skills[0]!.id]));
              }}
              options={TYPES.map((t) => ({
                value: t,
                label: EXAM_TYPE_LABELS[t],
              }))}
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <span>여러 실습:</span>
              {MULTI_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={type === t}
                  onClick={() => setType(t)}
                  className={`min-h-8 rounded-md border px-2.5 ${type === t ? 'border-brand-900 bg-brand-900 font-semibold text-white' : 'border-line bg-surface text-ink hover:border-brand-600'}`}
                >
                  {type === t && <span aria-hidden>✓ </span>}
                  {EXAM_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </Field>
          <Field
            label={type === 'random' ? '무작위 후보 실습(안 고르면 전체)' : multi ? '실습(여러 개)' : '실습'}
            hint={sourceTimes.length > 0 ? `자료의 술기 제한 시간: ${sourceTimes.join(' · ')} (EMR·수기 포함 여부는 확인되지 않음)` : undefined}
          >
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="실습">
              {skills.map((s) => {
                const on = skillIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleSkill(s.id)}
                    className={`min-h-9 rounded-md border px-3 py-1.5 text-sm ${on ? 'border-brand-900 bg-brand-900 font-semibold text-white' : 'border-line bg-white'}`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="난이도" hint={levelHint(level)}>
            <Segmented
              name="난이도"
              value={level}
              onChange={chooseLevel}
              options={LEVELS.map((l) => ({
                value: l,
                label: EXAM_LEVEL_LABELS[l],
              }))}
            />
          </Field>
          {type === 'custom' && (
            <Field label="시험 단계">
              <div className="flex flex-wrap gap-3 text-sm">
                {(['checklist', 'emr', 'written'] as ExamPartKind[]).map((p) => (
                  <label key={p} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={customParts.includes(p)}
                      onChange={() =>
                        setCustomParts((c) =>
                          c.includes(p)
                            ? c.filter((x) => x !== p)
                            : [...c, p].sort((a, b) => ['checklist', 'emr', 'written'].indexOf(a) - ['checklist', 'emr', 'written'].indexOf(b)),
                        )
                      }
                    />
                    {EXAM_PART_LABELS[p]}
                  </label>
                ))}
              </div>
            </Field>
          )}
          <details className="rounded-md border border-line">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-ink">
              세부 설정 <span className="ml-2 font-normal text-muted">{advancedSummary}</span>
            </summary>
            <div className="space-y-4 border-t border-line p-3">
              {parts.includes('checklist') && (
                <Field label="체크리스트 시험 방식">
                  <Segmented
                    name="체크리스트 시험 방식"
                    value={checklistMethod}
                    onChange={setChecklistMethod}
                    options={(Object.keys(CHECKLIST_METHOD_LABELS) as ChecklistMethod[]).map((m) => ({ value: m, label: CHECKLIST_METHOD_LABELS[m] }))}
                  />
                </Field>
              )}
              {parts.includes('emr') && (
                <Field label="EMR 시험 방식" hint="둘 다 빈 입력란 하나. 기록 항목 이름·개수는 보이지 않습니다.">
                  <Segmented
                    name="EMR 시험 방식"
                    value={emrMethod}
                    onChange={setEmrMethod}
                    options={[
                      { value: 'recall', label: '기록 항목 쓰기' },
                      { value: 'case', label: '사례 기반 기록' },
                    ]}
                  />
                </Field>
              )}
              {parts.includes('written') && (
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="수기 범위">
                    <Segmented
                      name="수기 범위"
                      value={writtenScope}
                      onChange={setWrittenScope}
                      options={(Object.keys(WRITTEN_SCOPE_LABELS) as WrittenScope[]).map((w) => ({ value: w, label: WRITTEN_SCOPE_LABELS[w] }))}
                    />
                  </Field>
                  <Field label="수기 문항 수" hint={`낼 수 있는 문항 ${writtenAvailableCount({ skillIds: effectiveSkills, writtenScope })}개`}>
                    <input
                      type="number"
                      aria-label="수기 문항 수"
                      min={1}
                      max={40}
                      className="field w-24"
                      value={writtenCount}
                      onChange={(e) => setWrittenCount(Math.max(1, Math.min(40, Number(e.target.value) || 1)))}
                    />
                  </Field>
                </div>
              )}
              <Field label="채점 엄격도" hint={GRADING_MODE_INFO[gradingMode].description}>
                <Segmented
                  name="채점 엄격도"
                  value={gradingMode}
                  onChange={setGradingMode}
                  options={getGradingModes().map((m) => ({
                    value: m,
                    label: GRADING_MODE_INFO[m].label,
                  }))}
                />
              </Field>
              <Field label="시간 제한(연습용)">
                <div className="space-y-2">
                  <Segmented
                    name="시간 제한"
                    value={timerKind}
                    onChange={setTimerKind}
                    options={[
                      { value: 'none', label: '자유 시간' },
                      { value: 'total', label: '전체 시간' },
                      { value: 'per_part', label: '단계별 시간' },
                    ]}
                  />
                  {timerKind === 'total' && <NumberInput label="전체" value={totalMin} onChange={setTotalMin} />}
                  {timerKind === 'per_part' && (
                    <div className="flex flex-wrap gap-3">
                      {parts.map((p) => (
                        <NumberInput key={p} label={EXAM_PART_LABELS[p]} value={partMin[p] ?? null} onChange={(v) => setPartMin((m) => ({ ...m, [p]: v }))} />
                      ))}
                    </div>
                  )}
                  {timerKind !== 'none' && (
                    <Segmented
                      name="시간 종료 시"
                      value={onExpire}
                      onChange={setOnExpire}
                      options={[
                        {
                          value: 'auto_submit',
                          label: '자동 제출(단계 시간은 다음 단계로)',
                        },
                        { value: 'lock', label: '입력 잠금' },
                      ]}
                    />
                  )}
                </div>
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={allowRevisit} onChange={(e) => setAllowRevisit(e.target.checked)} />
                확정한 이전 단계로 돌아가 고치기 허용(연습용. 실전 기본은 허용 안 함)
              </label>
            </div>
          </details>
          <p className="text-xs text-muted">시험을 시작하면 난이도·채점 기준을 바꿀 수 없습니다. 적용한 데이터 버전과 채점 규칙 버전을 시험에 저장합니다.</p>

          {blockers.length > 0 && <Notice tone="warn">{blockers.join(' ')}</Notice>}
          <Notice>
            <ul className="list-disc space-y-0.5 pl-4">
              {notices.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Notice>
          <button type="button" className="btn btn-primary" disabled={blockers.length > 0} onClick={() => (open ? setDialog('replace') : start())}>
            <Play size={15} aria-hidden /> 시험 시작
          </button>
        </div>
      </Panel>

      {past.length > 0 && (
        <Panel title="지난 종합시험">
          <ul className="space-y-1.5 text-sm">
            {past.map((e) => (
              <li key={e.examId} className="flex flex-wrap items-center gap-2">
                <span>{formatDate(e.startedAt)}</span>
                <b className="font-medium">{EXAM_TYPE_LABELS[e.config.examType]}</b>
                <span className="text-muted">{e.config.skillIds.map((s) => skills.find((x) => x.id === s)?.name ?? s).join(', ')}</span>
                {e.status === 'graded' ? (
                  <a className="text-brand-700 underline" href={hrefOf({ page: 'mockResult', examId: e.examId })}>
                    결과
                  </a>
                ) : (
                  <Badge>종료(채점 안 함)</Badge>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Panel title="실습별 단독 실전 테스트">
          <ul className="space-y-1 text-sm">
            {skills.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="w-32 shrink-0 font-medium">{s.name}</span>
                {SINGLE_TESTS.map((m) => (
                  <a
                    key={m.mode}
                    title={m.note}
                    href={hrefOf({
                      page: 'learn',
                      skillId: s.id,
                      mode: m.mode,
                    })}
                    className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                  >
                    <Timer size={13} aria-hidden /> {MODE_INFO[m.mode].letter}
                  </a>
                ))}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">{SINGLE_TESTS.map((m) => `${MODE_INFO[m.mode].letter} ${MODE_INFO[m.mode].label}`).join(' · ')}</p>
        </Panel>
        <Panel title="실제 술기 자가·동료 평가">
          <p className="text-sm text-muted">실습실에서 직접 수행한 술기를 체크리스트로 평가합니다. 수기 시험과 별개이고, 자동 채점과 따로 저장합니다.</p>
          <a className="btn mt-3" href={hrefOf({ page: 'peer' })}>
            <ClipboardCheck size={15} aria-hidden /> 평가 화면
          </a>
        </Panel>
      </div>

      <ConfirmDialog
        open={dialog === 'abandon'}
        title="진행 중인 시험을 종료할까요?"
        confirmLabel="시험 종료"
        danger
        onConfirm={() => {
          if (open) abandonMockExam(open.examId);
          setDialog(null);
        }}
        onCancel={() => setDialog(null)}
      >
        채점하지 않고 끝냅니다. 쓴 답은 지우지 않지만 이어서 할 수 없습니다.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'replace'}
        title="기존 시험을 종료하고 새로 시작할까요?"
        confirmLabel="종료하고 시작"
        danger
        onConfirm={() => {
          if (open) abandonMockExam(open.examId);
          setDialog(null);
          start();
        }}
        onCancel={() => setDialog(null)}
      >
        진행 중인 시험은 채점하지 않고 종료됩니다(답은 지우지 않음).
      </ConfirmDialog>
    </div>
  );
}
