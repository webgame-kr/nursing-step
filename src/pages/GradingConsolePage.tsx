import { useMemo, useState, type ReactNode } from 'react';
import { Badge } from '../components/common/Badge';
import { PageTitle, Panel } from '../components/common/Panel';
import {
  conditionDefinitions,
  describeNumericRule,
  EMR_SAMPLE_NOTICE,
  getChecklistRule,
  getEMRRule,
  getEMRSampleScenarios,
  getGradingModes,
  getGradingRuleCoverage,
  getGradingRuleStatus,
  getWrittenRule,
  gradeChecklistAnswer,
  gradeEMRCase,
  gradeEMRRecall,
  gradeSkillSequence,
  gradeWrittenAnswer,
  GRADING_MODE_INFO,
  GRADING_STATUS_LABELS,
  type GradingContext,
  type GradingResult,
  type GradingStatus,
  type RuleReadiness,
  type SequenceResult,
} from '../engine/grading';
import { getAllSkills, getAllWrittenTopics, getChecklist, getChecklistItem, getWrittenTopicById } from '../repositories/database-repository';
import type { GradingMode } from '../schemas/grading-rule.schema';

/**
 * STEP 2 개발자용 채점 확인 화면.
 * 정답 원문과 채점 규칙을 그대로 보여주므로 학습 화면이 아니다(STEP 3 이후 학습 모드와 분리).
 */

type Tab = 'single' | 'sequence' | 'emr_recall' | 'emr_case' | 'written';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'single', label: '단일 문항' },
  { id: 'sequence', label: '전체 순서' },
  { id: 'emr_recall', label: 'EMR 기억' },
  { id: 'emr_case', label: 'EMR 사례' },
  { id: 'written', label: '수기 주제' },
];

const STATUS_TONE: Record<GradingStatus, 'ok' | 'brand' | 'danger' | 'warn' | 'neutral'> = {
  correct: 'ok',
  partial: 'brand',
  incorrect: 'danger',
  unanswered: 'danger',
  uncertain: 'warn',
  not_applicable: 'neutral',
  ungraded: 'neutral',
};

const READINESS_LABEL: Record<RuleReadiness, string> = {
  not_authored: '규칙 없음',
  draft: '초안',
  review_required: '검토 필요',
  clinical_hold: '임상 검토 보류',
  validated: '검증 완료',
};

type CondValue = 'unknown' | 'true' | 'false';

const skills = getAllSkills();
const topics = getAllWrittenTopics();
const modes = getGradingModes();
const conditions = [...conditionDefinitions.values()];

export function GradingConsolePage() {
  const [tab, setTab] = useState<Tab>('single');
  const [mode, setMode] = useState<GradingMode>('strict_semantic');
  const [skillId, setSkillId] = useState(skills[0]?.id ?? '');
  const [itemId, setItemId] = useState(getChecklist(skills[0]?.id ?? '')[0]?.id ?? '');
  const [topicId, setTopicId] = useState(topics[0]?.id ?? '');
  const [scenarioId, setScenarioId] = useState('');
  const [conds, setConds] = useState<Record<string, CondValue>>({});
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<GradingResult | null>(null);
  const [sequence, setSequence] = useState<SequenceResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ctx: GradingContext = useMemo(() => {
    const c: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(conds)) if (v !== 'unknown') c[k] = v === 'true';
    return Object.keys(c).length ? { scenario: { conditions: c } } : {};
  }, [conds]);

  const emrScenarios = getEMRSampleScenarios(skillId);
  const scenario = emrScenarios.find((s) => s.id === scenarioId) ?? emrScenarios[0];

  function reset() {
    setResult(null);
    setSequence(null);
    setError(null);
  }

  function changeSkill(id: string) {
    setSkillId(id);
    setItemId(getChecklist(id)[0]?.id ?? '');
    setScenarioId('');
    reset();
  }

  function grade() {
    reset();
    try {
      if (tab === 'single') setResult(gradeChecklistAnswer(itemId, answer, mode, ctx));
      else if (tab === 'sequence') setSequence(gradeSkillSequence(skillId, answer.split('\n'), mode, ctx));
      else if (tab === 'emr_recall') setResult(gradeEMRRecall(skillId, answer, mode));
      else if (tab === 'emr_case') {
        if (!scenario) throw new Error('이 실습에는 가상 EMR 사례가 없습니다.');
        setResult(gradeEMRCase(skillId, scenario, scenario.performedActions ?? [], answer, mode));
      } else setResult(gradeWrittenAnswer(topicId, answer, mode, ctx));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div>
      <PageTitle
        title="채점 테스트 콘솔"
        description="개발자용 채점 확인 화면입니다. 정답 원문과 채점 규칙이 그대로 보이므로 학습·시험 화면이 아닙니다."
      />

      <div className="mb-4 flex flex-wrap gap-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              reset();
            }}
            className={`rounded border px-3 py-1.5 text-sm ${tab === t.id ? 'border-brand-900 bg-brand-900 text-white' : 'border-line bg-white text-ink hover:bg-brand-50'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Panel title="채점 조건" className="mb-4">
        <div className="flex flex-wrap items-end gap-3 text-sm">
          {tab !== 'written' && (
            <Field label="실습">
              <select value={skillId} onChange={(e) => changeSkill(e.target.value)} className="input">
                {skills.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {tab === 'single' && (
            <Field label="체크리스트 항목">
              <select
                value={itemId}
                onChange={(e) => {
                  setItemId(e.target.value);
                  reset();
                }}
                className="input max-w-md"
              >
                {getChecklist(skillId).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.number}. {i.originalText.slice(0, 40)}
                    {i.originalText.length > 40 ? '…' : ''}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {tab === 'written' && (
            <Field label="수기 주제">
              <select
                value={topicId}
                onChange={(e) => {
                  setTopicId(e.target.value);
                  reset();
                }}
                className="input max-w-md"
              >
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {tab === 'emr_case' && (
            <Field label="가상 사례">
              <select value={scenario?.id ?? ''} onChange={(e) => setScenarioId(e.target.value)} className="input">
                {emrScenarios.length === 0 && <option value="">사례 없음</option>}
                {emrScenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="채점 방식 (시험 중 고정)">
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as GradingMode);
                reset();
              }}
              className="input"
            >
              {modes.map((m) => (
                <option key={m} value={m}>
                  {GRADING_MODE_INFO[m].label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="mt-2 text-xs text-muted">{GRADING_MODE_INFO[mode].description}</p>

        {(tab === 'single' || tab === 'sequence' || tab === 'written') && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-brand-700">시험 상황 조건 (지정하지 않으면 '모름')</summary>
            <div className="mt-2 grid gap-1 sm:grid-cols-2">
              {conditions.map((c) => (
                <label key={c.key} className="flex items-center justify-between gap-2 rounded border border-line px-2 py-1">
                  <span title={c.description}>{c.label}</span>
                  <select
                    value={conds[c.key] ?? 'unknown'}
                    onChange={(e) => {
                      setConds({ ...conds, [c.key]: e.target.value as CondValue });
                      reset();
                    }}
                    className="input py-0.5 text-xs"
                  >
                    <option value="unknown">모름</option>
                    <option value="true">해당</option>
                    <option value="false">해당 안 됨</option>
                  </select>
                </label>
              ))}
            </div>
          </details>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="기준 (원문 · 규칙)">
          {tab === 'single' && <ChecklistReference itemId={itemId} />}
          {tab === 'sequence' && <SequenceReference skillId={skillId} />}
          {(tab === 'emr_recall' || tab === 'emr_case') && <EMRReference skillId={skillId} caseDescription={tab === 'emr_case' ? scenario?.description : undefined} />}
          {tab === 'written' && <WrittenReference topicId={topicId} />}
        </Panel>

        <Panel title="답안">
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={tab === 'sequence' ? 14 : 7}
            placeholder={tab === 'sequence' ? '한 줄에 한 단계씩 입력' : '답안 입력'}
            className="w-full rounded border border-line p-2 text-sm leading-relaxed focus:border-brand-600 focus:outline-none"
          />
          <div className="mt-2 flex items-center gap-2">
            <button type="button" onClick={grade} className="rounded bg-brand-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-700">
              채점
            </button>
            <button
              type="button"
              onClick={() => {
                setAnswer('');
                reset();
              }}
              className="rounded border border-line px-3 py-1.5 text-sm text-muted hover:bg-brand-50"
            >
              지우기
            </button>
          </div>
          {error && <p className="mt-3 rounded bg-danger-50 px-3 py-2 text-sm text-danger-700">{error}</p>}
          {result && <ResultView r={result} />}
          {sequence && <SequenceView s={sequence} />}
        </Panel>
      </div>

      <CoverageTable />
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      {children}
    </label>
  );
}

function Readiness({ id }: { id: string }) {
  const s = getGradingRuleStatus(id);
  const tone = s === 'validated' ? 'ok' : s === 'not_authored' ? 'danger' : 'warn';
  return <Badge tone={tone}>{READINESS_LABEL[s]}</Badge>;
}

function RuleBodyView({ rule }: { rule: NonNullable<ReturnType<typeof getChecklistRule> | ReturnType<typeof getWrittenRule>> }) {
  return (
    <div className="mt-3 space-y-3 text-xs">
      <div className="text-muted">규칙 버전 {rule.version}</div>
      <RuleList title="핵심 개념" items={rule.requiredConcepts.map((c) => ({ key: c.id, head: c.label, critical: c.critical, sub: c.acceptedExpressions.join(' | '), extra: c.polarity === 'negative' ? '하지 않아야 함' : c.appliesWhen ? `조건 ${c.appliesWhen}` : undefined }))} />
      {rule.optionalConcepts && rule.optionalConcepts.length > 0 && (
        <RuleList title="선택 개념" items={rule.optionalConcepts.map((c) => ({ key: c.id, head: c.label, critical: false, sub: c.acceptedExpressions.join(' | ') }))} />
      )}
      {rule.numericRules.length > 0 && (
        <RuleList title="숫자·단위" items={rule.numericRules.map((n) => ({ key: n.id, head: describeNumericRule(n), critical: n.critical, sub: n.contextExpressions.join(' | ') }))} />
      )}
      {rule.contradictions.length > 0 && (
        <RuleList title="모순·오류 표현" items={rule.contradictions.map((c) => ({ key: c.id, head: c.label, critical: c.severity !== 'minor', sub: c.expressions.join(' | '), extra: c.severity }))} />
      )}
      {rule.alternativeGroups.length > 0 && (
        <RuleList title="대체 인정 묶음" items={rule.alternativeGroups.map((g) => ({ key: g.id, head: g.label, critical: g.critical, sub: g.conceptIds.join(' / ') }))} />
      )}
      {rule.reviewNotes && rule.reviewNotes.length > 0 && (
        <div>
          <div className="mb-1 font-semibold text-warn-700">검토 메모</div>
          <ul className="list-disc space-y-0.5 pl-4 text-muted">
            {rule.reviewNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RuleList({ title, items }: { title: string; items: Array<{ key: string; head: string; critical: boolean; sub: string; extra?: string }> }) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className="mb-1 font-semibold text-ink">{title}</div>
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.key} className="rounded border border-line px-2 py-1">
            <div className="flex flex-wrap items-center gap-1">
              <span className="font-medium">{i.head}</span>
              {i.critical && <Badge tone="danger">핵심</Badge>}
              {i.extra && <Badge>{i.extra}</Badge>}
            </div>
            <div className="mt-0.5 break-all font-mono text-[11px] text-muted">{i.sub}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChecklistReference({ itemId }: { itemId: string }) {
  const item = getChecklistItem(itemId);
  const rule = getChecklistRule(itemId);
  if (!item) return <p className="text-sm text-muted">항목을 고르세요.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="font-mono">{item.id}</span>
        <span>p.{item.source.page}</span>
        <Readiness id={item.id} />
      </div>
      <p className="original-text mt-2 text-sm leading-relaxed">{item.originalText}</p>
      {rule ? <RuleBodyView rule={rule} /> : <p className="mt-3 text-xs text-danger-700">채점 규칙이 없어 자동 채점하지 않습니다(미채점).</p>}
    </div>
  );
}

function SequenceReference({ skillId }: { skillId: string }) {
  return (
    <ol className="max-h-[420px] space-y-1 overflow-y-auto text-xs">
      {getChecklist(skillId).map((i) => (
        <li key={i.id} className="flex gap-2">
          <span className="w-8 shrink-0 text-right font-mono text-brand-700">{i.number}</span>
          <span className="original-text flex-1">{i.originalText}</span>
          <Readiness id={i.id} />
        </li>
      ))}
    </ol>
  );
}

function EMRReference({ skillId, caseDescription }: { skillId: string; caseDescription?: string }) {
  const rule = getEMRRule(skillId);
  return (
    <div className="text-xs">
      {caseDescription && (
        <div className="mb-3 rounded bg-warn-50 px-3 py-2 text-warn-700">
          <div>{caseDescription}</div>
          <div className="mt-1 opacity-80">{EMR_SAMPLE_NOTICE}</div>
        </div>
      )}
      {!rule ? (
        <p className="text-danger-700">EMR 채점 규칙이 없습니다.</p>
      ) : (
        <>
          <div className="mb-2 text-muted">
            규칙 버전 {rule.version} · {READINESS_LABEL[rule.status]} · 순서 무관
          </div>
          <ul className="space-y-1">
            {rule.fields.map((f) => (
              <li key={f.fieldId} className="flex flex-wrap items-center gap-1 rounded border border-line px-2 py-1">
                <span className="font-medium">{f.sourceLabel}</span>
                <Badge>{f.valueKind}</Badge>
                {f.conditionKey && <Badge tone="warn">조건 {f.conditionKey}</Badge>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function WrittenReference({ topicId }: { topicId: string }) {
  const topic = getWrittenTopicById(topicId);
  const rule = getWrittenRule(topicId);
  if (!topic) return null;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="font-mono">{topic.id}</span>
        <span>p.{topic.source.page}</span>
        <Readiness id={topic.id} />
        {rule && <Badge>{rule.questionKind}</Badge>}
      </div>
      <p className="original-text mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed">{topic.originalText}</p>
      {rule ? <RuleBodyView rule={rule} /> : <p className="mt-3 text-xs text-danger-700">채점 규칙이 없어 자동 채점하지 않습니다(미채점).</p>}
    </div>
  );
}

function StatusBadge({ s }: { s: GradingStatus }) {
  return <Badge tone={STATUS_TONE[s]}>{GRADING_STATUS_LABELS[s]}</Badge>;
}

function ResultView({ r }: { r: GradingResult }) {
  return (
    <div className="mt-4 space-y-3 border-t border-line pt-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge s={r.status} />
        <span className="tabular-nums">
          연습 점수 {r.practiceScore ?? '판정 보류'} / {r.maxPracticeScore}
        </span>
        {r.conceptCoverage !== null && <span className="text-xs text-muted">개념 충족 {Math.round(r.conceptCoverage * 100)}%</span>}
        {r.verbatimSimilarity !== null && <span className="text-xs text-muted">원문 유사도 {Math.round(r.verbatimSimilarity * 100)}%</span>}
      </div>
      <p className="text-xs text-muted">
        {r.scoreDisclaimer} · 방식 {GRADING_MODE_INFO[r.mode].label} · 규칙 {r.gradingRuleVersion ?? '없음'} ({r.ruleStatus})
      </p>

      {r.feedback.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5">
          {r.feedback.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      )}
      <ConceptLine title="맞힌 개념" tone="ok" items={r.matchedConcepts.map((c) => `${c.label}${c.matchedText ? ` ← "${c.matchedText}"` : ''}`)} />
      <ConceptLine title="빠진 개념" tone="danger" items={r.missingConcepts.map((c) => `${c.label}${c.critical ? ' (핵심)' : ''}`)} />
      <ConceptLine title="반대로 쓴 개념" tone="danger" items={r.incorrectConcepts.map((c) => c.label)} />
      <ConceptLine title="해당 없음" tone="neutral" items={r.notApplicableConcepts.map((c) => c.label)} />
      <ConceptLine title="숫자·단위 오류" tone="danger" items={r.numericErrors.map((n) => `${n.label}: ${n.outcome} (기준 ${n.expected}${n.found ? `, 답안 ${n.found}` : ''})`)} />
      <ConceptLine title="모순" tone="danger" items={r.contradictionErrors.map((c) => `${c.label} [${c.severity}${c.uncertain ? ', 불확실' : ''}] "${c.matchedText}"`)} />
      <ConceptLine title="관계 오류" tone="danger" items={r.relationshipErrors.map((x) => `${x.label}: ${x.outcome}${x.detail ? ` (${x.detail})` : ''}`)} />
      <ConceptLine title="검토 필요 사유" tone="warn" items={r.uncertainReasons} />
      <ConceptLine title="연결되지 않은 문장(감점 없음)" tone="neutral" items={r.extraStatements} />
      {r.fieldResults && (
        <ConceptLine
          title="EMR 항목별"
          tone="neutral"
          items={r.fieldResults.map((f) => `${f.label}${f.conditional ? '(조건부)' : ''}: ${f.outcome}${f.expected ? ` · 기대 ${f.expected}` : ''}${f.found ? ` · 답안 ${f.found}` : ''}`)}
        />
      )}
      {r.verbatimDiff && (
        <div className="rounded border border-line p-2 text-xs leading-relaxed">
          {r.verbatimDiff.map((d, i) => (
            <span key={i} className={d.type === 'missing' ? 'bg-danger-50 text-danger-700 line-through' : d.type === 'extra' ? 'bg-warn-50 text-warn-700' : ''}>
              {d.text}{' '}
            </span>
          ))}
        </div>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted">정규화된 답안</summary>
        <p className="mt-1 break-all font-mono">{r.normalizedAnswer}</p>
      </details>
    </div>
  );
}

function ConceptLine({ title, items, tone }: { title: string; items: string[]; tone: 'ok' | 'danger' | 'warn' | 'neutral' }) {
  if (items.length === 0) return null;
  const color = tone === 'ok' ? 'text-brand-700' : tone === 'danger' ? 'text-danger-700' : tone === 'warn' ? 'text-warn-700' : 'text-muted';
  return (
    <div>
      <div className={`text-xs font-semibold ${color}`}>{title}</div>
      <ul className="mt-0.5 space-y-0.5 text-xs">
        {items.map((t, i) => (
          <li key={i} className="break-all">
            · {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

const SEQ_LABEL = { in_order: '순서 맞음', out_of_order: '순서 다름', missing: '누락', not_applicable: '해당 없음' } as const;

function SequenceView({ s }: { s: SequenceResult }) {
  const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
  return (
    <div className="mt-4 space-y-3 border-t border-line pt-3 text-sm">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
        <span>행동 정확도 {pct(s.summary.actionAccuracy)}</span>
        <span>순서 정확도 {pct(s.summary.orderAccuracy)}</span>
        <span>
          연습 점수 {s.summary.practiceScore} / {s.summary.maxPracticeScore} (확정 {s.summary.scoredItems}행)
        </span>
        <span>
          누락 {s.summary.missing} · 순서 다름 {s.summary.outOfOrder} · 중복 {s.summary.duplicates} · 추가 {s.summary.extras} · 검토 {s.summary.reviewRequired}
        </span>
      </div>
      <p className="text-xs text-muted">{s.scoreDisclaimer}</p>
      <ol className="max-h-[480px] space-y-1 overflow-y-auto text-xs">
        {s.items.map((it) => (
          <li key={it.itemId} className="flex flex-wrap items-center gap-1 border-b border-dashed border-line py-1">
            <span className="w-8 text-right font-mono text-brand-700">{it.number}</span>
            <Badge tone={it.status === 'in_order' ? 'ok' : it.status === 'missing' ? 'danger' : it.status === 'out_of_order' ? 'warn' : 'neutral'}>{SEQ_LABEL[it.status]}</Badge>
            {it.grade && <StatusBadge s={it.grade.status} />}
            {it.segmentIndexes.length > 0 && <span className="text-muted">← 답 {it.segmentIndexes.map((i) => i + 1).join(',')}</span>}
            {it.requiresReview && <span className="text-warn-700">{it.reviewReason ?? '확인 필요'}</span>}
          </li>
        ))}
      </ol>
      {s.segments.some((g) => g.role === 'duplicate' || g.role === 'extra') && (
        <ConceptLine
          title="중복·추가 답"
          tone="neutral"
          items={s.segments.filter((g) => g.role === 'duplicate' || g.role === 'extra').map((g) => `${g.segment.index + 1}. [${g.role === 'duplicate' ? '중복' : '추가'}] ${g.segment.text}`)}
        />
      )}
    </div>
  );
}

function CoverageTable() {
  const cov = useMemo(() => getGradingRuleCoverage(), []);
  const rows = [...cov.checklist, cov.checklistTotal, cov.written];
  const title = (id: string) => (id === 'all' ? '체크리스트 합계' : id === 'written' ? '수기 주제' : skills.find((s) => s.id === id)?.name ?? id);
  return (
    <Panel title="채점 규칙 구축 현황" className="mt-4" aside={<span className="text-xs text-muted">테스트 완료 수는 npm run report:grading 결과를 기준으로 한다</span>}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead className="text-left text-muted">
            <tr>
              <th className="py-1 pr-3 font-medium">구분</th>
              <th className="pr-3 font-medium">전체</th>
              <th className="pr-3 font-medium">규칙 작성</th>
              <th className="pr-3 font-medium">초안</th>
              <th className="pr-3 font-medium">검토 필요</th>
              <th className="pr-3 font-medium">검증 완료</th>
              <th className="pr-3 font-medium">임상 보류</th>
              <th className="font-medium">미작성</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-t border-line ${r.id === 'all' ? 'font-semibold' : ''}`}>
                <td className="py-1 pr-3">{title(r.id)}</td>
                <td className="pr-3">{r.total}</td>
                <td className="pr-3">{r.authored}</td>
                <td className="pr-3">{r.draft}</td>
                <td className="pr-3">{r.reviewRequired}</td>
                <td className="pr-3">{r.validated}</td>
                <td className="pr-3">{r.clinicalHold}</td>
                <td className={r.notAuthored > 0 ? 'text-danger-700' : ''}>{r.notAuthored}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {cov.emr.map((e) => (
          <Badge key={e.skillId} tone={e.status === 'not_authored' ? 'danger' : 'warn'}>
            EMR {title(e.skillId)} · {e.fields}항목 · {READINESS_LABEL[e.status]}
          </Badge>
        ))}
      </div>
    </Panel>
  );
}
