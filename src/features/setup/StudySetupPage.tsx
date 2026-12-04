import { PlayCircle } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { EmptyState, PageHeader } from '../../components/common/states';
import { ConfirmDialog, Notice, Segmented } from '../../components/common/ui';
import { GRADING_MODE_INFO, getGradingModes } from '../../engine/grading';
import {
  DIFFICULTY_LABELS,
  MODE_INFO,
  resolveRange,
  sourceTimeLimit,
  type Difficulty,
  type RangeSpec,
  type ScenarioConditions,
  type StudyMode,
  type TimerSetting,
} from '../../engine/learning';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getChecklist, getSkillById } from '../../repositories/database-repository';
import { findActiveSession, saveSession } from '../../storage/sessions';
import { getWrongItemIds } from '../../storage/study-results';
import { MODE_DEFINITIONS } from '../modes/registry';
import type { ModeOptions } from '../modes/types';
import { formatDate } from '../records/format';
import { useStarred } from '../settings/useSettings';
import { ConditionPicker, relevantConditions } from './ConditionPicker';
import { RangePicker } from './RangePicker';
import { startStudySession } from './start';

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-line py-4 first:pt-0 last:border-0 last:pb-0">
      <div className="mb-2 text-sm font-semibold text-ink">{label}</div>
      {children}
      {hint && <div className="mt-1.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

/**
 * 학습 설정(범위·난이도·채점 모드·상황·시간·모드별 선택) → 세션 시작.
 * 전체 자유서술(H) 시작 화면은 실습명·상황·시간·채점 방식·시작 버튼만 보인다(행 수·번호·순서·키워드 비공개).
 */
export function StudySetupPage({ skillId, mode }: { skillId: string; mode: StudyMode }) {
  useStorageRevision();
  const skill = getSkillById(skillId);
  const info = MODE_INFO[mode];
  const def = MODE_DEFINITIONS[mode];
  const starred = useStarred();
  const wrong = useMemo(() => getWrongItemIds(skillId), [skillId]);
  const ctx = useMemo(() => ({ starred, wrong }), [starred, wrong]);

  const [range, setRange] = useState<RangeSpec>({ kind: 'all' });
  const [difficulty, setDifficulty] = useState<Difficulty>(info.difficulties[0]!);
  const [gradingMode, setGradingMode] = useState<GradingMode>('strict_semantic');
  const [conditions, setConditions] = useState<ScenarioConditions>({});
  const srcMinutes = sourceTimeLimit(skillId);
  const [timerKind, setTimerKind] = useState<TimerSetting['kind']>(mode === 'full_write' && srcMinutes !== null ? 'source' : 'none');
  const [customMin, setCustomMin] = useState<number>(srcMinutes ?? 10);
  const [onExpire, setOnExpire] = useState<TimerSetting['onExpire']>('auto_submit');
  const [options, setOptions] = useState<ModeOptions>(() => def.defaultOptions(info.difficulties[0]!));
  const [confirmReplace, setConfirmReplace] = useState(false);

  if (!skill) {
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

  const effectiveRange: RangeSpec = info.usesRange ? range : { kind: 'all' };
  const sel = resolveRange(skillId, effectiveRange, ctx);
  const items = info.usesRange ? sel.items : getChecklist(skillId);
  const usesTimer = mode !== 'original' && mode !== 'cover';
  const isH = mode === 'full_write';
  const active = findActiveSession(skillId, mode);
  const canStart = items.length > 0 && !(timerKind === 'custom' && !(customMin > 0));

  // 학습용 다음 행동 선택·보기형 누락 찾기는 보기 판정이라 채점 엔진을 쓰지 않는다
  const usesEngine = info.autoGraded && !(mode === 'next_choice' && difficulty !== 'exam') && !(mode === 'missing' && options.style !== 'text');

  const changeDifficulty = (d: Difficulty) => {
    setDifficulty(d);
    setOptions(def.defaultOptions(d));
  };

  const start = () => {
    if (active) {
      saveSession({ ...active, status: 'abandoned', updatedAt: new Date().toISOString() });
    }
    const keys = new Set(
      relevantConditions(
        items.map((i) => i.id),
        mode === 'full_write',
      ).map((c) => c.key),
    );
    const conds = Object.fromEntries(Object.entries(conditions).filter(([k]) => keys.has(k)));
    const timer: TimerSetting = usesTimer
      ? { kind: timerKind, minutes: timerKind === 'custom' ? customMin : null, onExpire }
      : { kind: 'none', minutes: null, onExpire };
    startStudySession({ skillId, mode, range: effectiveRange, itemIds: items.map((i) => i.id), difficulty, gradingMode, conditions: conds, timer, options });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        crumbs={[
          { label: '실습 학습', href: hrefOf({ page: 'learn' }) },
          { label: skill.name, href: hrefOf({ page: 'learn', skillId }) },
          { label: info.label },
        ]}
        title={info.label}
        description={isH ? `${skill.name} · 힌트 없이 전체 수행 순서를 씁니다.` : info.description}
      />

      {active && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-brand-600 bg-brand-50 px-4 py-3 text-sm">
          <span className="flex-1">
            진행 중인 세션이 있습니다 ({DIFFICULTY_LABELS[active.difficulty]}, 마지막 저장 {formatDate(active.updatedAt)}).
          </span>
          <a className="btn btn-primary btn-sm" href={hrefOf({ page: 'session', sessionId: active.id })}>
            <PlayCircle size={15} aria-hidden /> 이어서 하기
          </a>
        </div>
      )}

      {/* 기본값으로 바로 시작. 세부 설정은 펼쳐서 바꾼다 */}
      <section aria-label="바로 시작" className="rounded-lg border border-line bg-surface p-4">
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {info.usesRange && (
            <div className="flex gap-2">
              <dt className="text-muted">범위</dt>
              <dd className="min-w-0 font-medium">{sel.label}</dd>
            </div>
          )}
          <div className="flex gap-2">
            <dt className="text-muted">난이도</dt>
            <dd className="font-medium">{DIFFICULTY_LABELS[difficulty]}</dd>
          </div>
          {usesTimer && (
            <div className="flex gap-2">
              <dt className="text-muted">시간</dt>
              <dd className="font-medium">{timerKind === 'none' ? '제한 없음' : timerKind === 'source' ? `자료 시간 ${srcMinutes}분` : `${customMin}분`}</dd>
            </div>
          )}
          {usesEngine && (
            <div className="flex gap-2">
              <dt className="text-muted">채점</dt>
              <dd className="font-medium">{GRADING_MODE_INFO[gradingMode].label}</dd>
            </div>
          )}
        </dl>
        {difficulty === 'exam' && <p className="mt-2 text-xs text-muted">실전: 제출 전까지 정답·오답을 보여 주지 않습니다.</p>}
        {items.length === 0 && (
          <div className="mt-3">
            <Notice tone="warn">고른 범위에 항목이 없습니다. 세부 설정에서 범위를 바꾸세요.</Notice>
          </div>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-primary min-w-32" disabled={!canStart} onClick={() => (active ? setConfirmReplace(true) : start())}>
            <PlayCircle size={16} aria-hidden /> {isH ? '시험 시작' : active ? '새로 시작' : '바로 시작'}
          </button>
        </div>
      </section>

      <details className="group mt-4 rounded-lg border border-line bg-surface">
        <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-semibold">
          세부 설정
          <span className="text-xs font-normal text-muted">범위·난이도·{def.Options ? '모드·' : ''}채점·시간</span>
        </summary>
        <div className="border-t border-line p-4">
          {info.usesRange && (
            <Field label="범위">
              <RangePicker skillId={skillId} value={range} onChange={setRange} ctx={ctx} />
            </Field>
          )}

          {info.difficulties.length > 1 && (
            <Field label="난이도" hint={difficulty === 'exam' ? '실전: 제출 전까지 정답·오답을 보여 주지 않습니다.' : undefined}>
              <Segmented
                name="난이도"
                value={difficulty}
                onChange={changeDifficulty}
                options={info.difficulties.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))}
              />
            </Field>
          )}

          {def.Options && (
            <Field label={isH ? '입력 방식' : '모드 설정'}>
              <def.Options skillId={skillId} items={items} difficulty={difficulty} value={options} onChange={setOptions} />
            </Field>
          )}

          {usesEngine && (
            <Field label="채점 방식" hint={GRADING_MODE_INFO[gradingMode].description}>
              <Segmented
                name="채점 방식"
                value={gradingMode}
                onChange={setGradingMode}
                options={getGradingModes().map((m) => ({ value: m, label: GRADING_MODE_INFO[m].label }))}
              />
            </Field>
          )}

          {usesEngine &&
            relevantConditions(
              items.map((i) => i.id),
              isH,
            ).length > 0 && (
              <Field label="상황">
                <ConditionPicker itemIds={items.map((i) => i.id)} value={conditions} onChange={setConditions} branchOnly={isH} />
              </Field>
            )}

          {usesTimer && (
            <Field label="시간" hint="연습용 시간입니다. 학교 공식 시험 시간과 다를 수 있습니다.">
              <Segmented
                name="시간"
                value={timerKind}
                onChange={setTimerKind}
                options={[
                  { value: 'none', label: '시간 제한 없음' },
                  { value: 'source', label: srcMinutes === null ? '자료 시간(자료에 없음)' : `자료 시간 ${srcMinutes}분`, disabled: srcMinutes === null },
                  { value: 'custom', label: '직접 정하기' },
                ]}
              />
              {timerKind === 'custom' && (
                <label className="mt-2 flex items-center gap-2 text-sm">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    className="field w-24"
                    value={customMin}
                    onChange={(e) => setCustomMin(Number(e.target.value))}
                    aria-label="제한 시간(분)"
                  />
                  분
                </label>
              )}
              {timerKind !== 'none' && (
                <div className="mt-3">
                  <div className="mb-1 text-xs text-muted">시간이 끝나면</div>
                  <Segmented
                    name="시간 종료"
                    value={onExpire}
                    onChange={setOnExpire}
                    options={[
                      { value: 'auto_submit', label: '자동 제출' },
                      { value: 'lock', label: '입력 잠금(답은 보존)' },
                    ]}
                  />
                </div>
              )}
            </Field>
          )}
        </div>
      </details>

      <ConfirmDialog
        open={confirmReplace}
        title="새로 시작할까요?"
        confirmLabel="새로 시작"
        onCancel={() => setConfirmReplace(false)}
        onConfirm={() => {
          setConfirmReplace(false);
          start();
        }}
      >
        진행 중인 세션은 '중단'으로 저장되고 결과는 만들지 않습니다. 이미 저장된 다른 결과는 그대로 남습니다.
      </ConfirmDialog>
    </div>
  );
}
