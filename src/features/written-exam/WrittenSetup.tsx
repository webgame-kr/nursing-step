import { Play } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Notice, Segmented } from '../../components/common/ui';
import { GRADING_MODE_INFO, getGradingModes } from '../../engine/grading';
import { DIFFICULTY_LABELS, MODE_INFO, newSeed, type Difficulty, type TimerSetting } from '../../engine/learning';
import {
  baseQuestions,
  candidatesFor,
  rangeLabel,
  selectWrittenQuestions,
  WRITTEN_CATEGORIES,
  WRITTEN_ORDER_LABELS,
  writtenHistory,
  type WrittenOrder,
  type WrittenRange,
} from '../../engine/written';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getAllSkills } from '../../repositories/database-repository';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { listResults } from '../../storage/study-results';
import type { WrittenCategory } from '../../types';
import { useStarred } from '../settings/useSettings';
import { startWrittenSession, type WrittenStartInput } from './start-written';

/**
 * 수기 시험 설정. 범위·순서·문항 수·채점 방식·시간을 고른다.
 * 공식 수기 시험 시간이 확인되지 않아 "자료 시간"은 없다(자유 또는 직접 정한 연습 시간).
 */

type WMode = WrittenStartInput['mode'];
type RangeKind = WrittenRange['kind'];

const MODES: WMode[] = ['w_reference', 'w_cover', 'w_blank', 'w_write', 'w_calc'];

const RANGE_KIND_LABELS: Partial<Record<RangeKind, string>> = {
  all: '전체',
  skill: '실습별',
  category: '카테고리',
  manual: '직접 선택',
  starred: '별표',
  wrong: '이전 오답',
  descriptive: '서술형만',
};

export interface WrittenPreset {
  mode?: WMode;
  range?: WrittenRange;
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-sm font-semibold text-ink">{label}</div>
      {children}
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function WrittenSetup({ preset, bare = false }: { preset?: WrittenPreset; bare?: boolean }) {
  const rev = useStorageRevision();
  const starred = useStarred();
  const [mode, setMode] = useState<WMode>(preset?.mode ?? 'w_write');
  const [rangeKind, setRangeKind] = useState<RangeKind>(preset?.range?.kind === 'topic' ? 'manual' : (preset?.range?.kind ?? 'all'));
  const [skillId, setSkillId] = useState<string>(preset?.range?.kind === 'skill' ? preset.range.skillId : 'im');
  const [category, setCategory] = useState<WrittenCategory>(preset?.range?.kind === 'category' ? preset.range.category : 'topical');
  const [manual, setManual] = useState<string[]>(
    preset?.range?.kind === 'manual' ? preset.range.topicIds : preset?.range?.kind === 'topic' ? [preset.range.topicId] : [],
  );
  const [order, setOrder] = useState<WrittenOrder>('source');
  const [count, setCount] = useState<string>('');
  const info = MODE_INFO[mode];
  const [difficulty, setDifficulty] = useState<Difficulty>(info.difficulties[info.difficulties.length - 1]!);
  const [gradingMode, setGradingMode] = useState<GradingMode>('strict_semantic');
  const [timerKind, setTimerKind] = useState<'none' | 'custom'>('none');
  const [minutes, setMinutes] = useState('20');
  const [onExpire, setOnExpire] = useState<TimerSetting['onExpire']>('auto_submit');
  const [seed] = useState(() => newSeed());

  const history = useMemo(() => writtenHistory(listResults(undefined, 'written')), [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = { starred, wrongTopicIds: history.wrongTopicIds, weakness: history.weakness };

  const range: WrittenRange = mode === 'w_calc' ? { kind: 'calculation' } : rangeKindToRange(rangeKind, skillId, category, manual);
  const n = count.trim() === '' ? null : Math.max(1, Math.floor(Number(count)) || 1);
  const sel = selectWrittenQuestions({ range, order, count: mode === 'w_write' || mode === 'w_calc' ? n : null, seed }, ctx);
  const refTopics = useMemo(() => {
    const { usable, excluded } = candidatesFor(range, ctx);
    const ids = new Set([...usable.map((q) => q.topicId), ...excluded.map((e) => e.topicId)]);
    return baseQuestions()
      .filter((q) => ids.has(q.topicId))
      .map((q) => q.topicId);
  }, [JSON.stringify(range), starred, history]); // eslint-disable-line react-hooks/exhaustive-deps

  const autoGraded = info.autoGraded;
  const changeMode = (m: WMode) => {
    setMode(m);
    const ds = MODE_INFO[m].difficulties;
    if (!ds.includes(difficulty)) setDifficulty(ds[ds.length - 1]!);
  };
  const empty = mode === 'w_reference' ? refTopics.length === 0 : sel.questions.length === 0;
  const timerMinutes = Number(minutes);
  const timerInvalid = timerKind === 'custom' && !(timerMinutes > 0 && timerMinutes <= 600);

  const start = () => {
    startWrittenSession({
      mode,
      skillId: range.kind === 'skill' ? range.skillId : null,
      topicIds: refTopics,
      questions: sel.questions,
      difficulty,
      gradingMode,
      timer: timerKind === 'none' ? { kind: 'none', minutes: null, onExpire: 'auto_submit' } : { kind: 'custom', minutes: timerMinutes, onExpire },
      rangeLabel: rangeLabel(range),
      requested: n,
      available: sel.availableCount,
    });
  };

  return (
    <section className={`space-y-4 p-4 md:p-5 ${bare ? '' : 'rounded-lg border border-line bg-surface'}`} aria-labelledby="w-setup">
      <h2 id="w-setup" className={bare ? 'sr-only' : 'text-base font-semibold text-brand-900'}>
        학습·시험 설정
      </h2>
      <Field label="방식" hint={info.description}>
        <Segmented
          name="수기 학습 방식"
          value={mode}
          onChange={changeMode}
          options={MODES.map((m) => ({ value: m, label: `${MODE_INFO[m].letter}. ${MODE_INFO[m].label}` }))}
        />
      </Field>

      {mode !== 'w_calc' && (
        <Field label="범위">
          <Segmented
            name="수기 범위"
            value={rangeKind}
            onChange={setRangeKind}
            options={(Object.keys(RANGE_KIND_LABELS) as RangeKind[]).map((k) => ({ value: k, label: RANGE_KIND_LABELS[k]! }))}
          />
          {rangeKind === 'skill' && (
            <select className="field mt-2 max-w-xs" aria-label="실습" value={skillId} onChange={(e) => setSkillId(e.target.value)}>
              {getAllSkills().map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {rangeKind === 'category' && (
            <select className="field mt-2 max-w-xs" aria-label="카테고리" value={category} onChange={(e) => setCategory(e.target.value as WrittenCategory)}>
              {WRITTEN_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.letter}. {c.label}
                </option>
              ))}
            </select>
          )}
          {rangeKind === 'manual' && (
            <fieldset className="mt-2 grid gap-1 sm:grid-cols-2" aria-label="주제 선택">
              {baseQuestions().map((q) => (
                <label key={q.topicId} className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={manual.includes(q.topicId)}
                    onChange={(e) => setManual((m) => (e.target.checked ? [...m, q.topicId] : m.filter((x) => x !== q.topicId)))}
                  />
                  <span className="min-w-0">
                    {q.title}
                    {q.availability !== 'gradable' && <span className="text-xs text-warn-700"> (보류)</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {rangeKind === 'wrong' && history.wrongTopicIds.size === 0 && <p className="mt-1 text-xs text-muted">아직 수기 오답 기록이 없습니다.</p>}
          {rangeKind === 'starred' && <p className="mt-1 text-xs text-muted">주제 카드의 별표로 고른 주제입니다.</p>}
        </Field>
      )}

      {mode !== 'w_reference' && (
        <details className="rounded-md border border-line">
          <summary className="cursor-pointer px-3 py-2.5 text-sm font-medium text-ink">
            세부 설정{' '}
            <span className="font-normal text-muted">
              — {WRITTEN_ORDER_LABELS[order]} · {n === null ? '전부' : `${n}문항`}
              {info.difficulties.length > 1 ? ` · ${difficulty === 'exam' ? '실전' : DIFFICULTY_LABELS[difficulty]}` : ''}
              {autoGraded ? ` · ${GRADING_MODE_INFO[gradingMode].label}` : ''} · {timerKind === 'none' ? '자유 시간' : `${minutes}분`}
            </span>
          </summary>
          <div className="space-y-4 border-t border-line p-3">
            <Field label="출제 순서">
              <Segmented
                name="출제 순서"
                value={order}
                onChange={setOrder}
                options={(Object.keys(WRITTEN_ORDER_LABELS) as WrittenOrder[]).map((k) => ({ value: k, label: WRITTEN_ORDER_LABELS[k] }))}
              />
            </Field>

            {(mode === 'w_write' || mode === 'w_calc') && (
              <Field label="문항 수" hint={`이 범위에서 자동 출제 가능: ${sel.availableCount}문항. 비우면 전부. 같은 문제를 반복해 채우지 않습니다.`}>
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  className="field w-28"
                  aria-label="문항 수"
                  value={count}
                  placeholder="전부"
                  onChange={(e) => setCount(e.target.value)}
                />
                {n !== null && n > sel.availableCount && (
                  <p className="text-xs text-warn-700">
                    요청한 {n}문항 중 {sel.availableCount}문항만 낼 수 있습니다.
                  </p>
                )}
              </Field>
            )}

            {info.difficulties.length > 1 && (
              <Field
                label="난이도"
                hint={
                  difficulty === 'exam'
                    ? '실전: 제출 전까지 정답·판정을 보이지 않습니다.'
                    : '연습: 문항마다 채점을 확인할 수 있고, 결과에는 첫 채점이 남습니다.'
                }
              >
                <Segmented
                  name="난이도"
                  value={difficulty}
                  onChange={setDifficulty}
                  options={info.difficulties.map((d) => ({ value: d, label: d === 'advanced' && mode !== 'w_blank' ? '연습' : DIFFICULTY_LABELS[d] }))}
                />
              </Field>
            )}

            {autoGraded && (
              <Field label="채점 방식" hint={GRADING_MODE_INFO[gradingMode].description}>
                <Segmented
                  name="채점 방식"
                  value={gradingMode}
                  onChange={setGradingMode}
                  options={getGradingModes().map((m) => ({ value: m, label: GRADING_MODE_INFO[m].label }))}
                />
              </Field>
            )}

            <Field label="시간" hint="학교 수기 시험의 공식 제한 시간은 확인되지 않았습니다. 직접 정한 연습 시간만 씁니다.">
              <Segmented
                name="시간 제한"
                value={timerKind}
                onChange={setTimerKind}
                options={[
                  { value: 'none', label: '자유 시간' },
                  { value: 'custom', label: '연습 시간 지정' },
                ]}
              />
              {timerKind === 'custom' && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={600}
                    className="field w-24"
                    aria-label="연습 시간(분)"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                  />
                  <span className="text-sm">분 · 끝나면</span>
                  <Segmented
                    name="시간 종료 시"
                    value={onExpire}
                    onChange={setOnExpire}
                    options={[
                      { value: 'auto_submit', label: '자동 제출' },
                      { value: 'lock', label: '입력 잠금' },
                    ]}
                  />
                </div>
              )}
            </Field>
          </div>
        </details>
      )}

      {sel.excluded.length > 0 && mode !== 'w_reference' && (
        <Notice tone="warn">
          자동 출제하지 않는 주제: {sel.excluded.map((e) => e.title).join(', ')} —{' '}
          {sel.excluded[0]!.reason.includes('임상') ? '임상 안전 검토 보류' : '채점 불가'}. 원문은 A. 원문 학습에서 볼 수 있습니다.
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={empty || timerInvalid} onClick={start}>
          <Play size={15} aria-hidden /> 시작 ({mode === 'w_reference' ? `${refTopics.length}개 주제` : `${sel.questions.length}문항`})
        </button>
        {empty && <span className="text-sm text-muted">이 범위에 할 수 있는 문제가 없습니다.</span>}
        {timerInvalid && <span className="text-sm text-danger-700">연습 시간을 1~600분으로 정하세요.</span>}
      </div>
    </section>
  );
}

function rangeKindToRange(kind: RangeKind, skillId: string, category: WrittenCategory, manual: string[]): WrittenRange {
  switch (kind) {
    case 'skill':
      return { kind: 'skill', skillId };
    case 'category':
      return { kind: 'category', category };
    case 'manual':
      return { kind: 'manual', topicIds: manual };
    case 'topic':
      return { kind: 'manual', topicIds: manual };
    case 'starred':
      return { kind: 'starred' };
    case 'wrong':
      return { kind: 'wrong' };
    case 'calculation':
      return { kind: 'calculation' };
    case 'descriptive':
      return { kind: 'descriptive' };
    default:
      return { kind: 'all' };
  }
}
