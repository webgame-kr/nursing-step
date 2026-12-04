import { conditionDefinitions } from '../../engine/grading';
import type { ScenarioConditions } from '../../engine/learning';
import { Segmented } from '../../components/common/ui';

/**
 * 채점 상황 조건. 고른 항목과 관련된 조건만 보인다. 정하지 않으면 "모름"(원문 전체 기준 채점).
 * 배타 묶음(알약/물약, 근육주사 부위)은 하나만 고른다. 시험에서 어느 분기를 수행할지는 정하지 않는다(사용자가 연습 상황을 고름).
 */
export function relevantConditions(itemIds: readonly string[], branchOnly = false) {
  const ids = new Set(itemIds);
  // 전체 자유서술(H) 시작 화면은 분기 선택(배타 묶음)만 보인다. 다른 조건 이름은 원문 내용의 힌트가 될 수 있다.
  return [...conditionDefinitions.values()].filter((c) => c.sourceItemIds.some((id) => ids.has(id)) && (!branchOnly || !!c.exclusiveGroup));
}

export function ConditionPicker({
  itemIds,
  value,
  onChange,
  branchOnly = false,
}: {
  itemIds: readonly string[];
  value: ScenarioConditions;
  onChange: (v: ScenarioConditions) => void;
  branchOnly?: boolean;
}) {
  const defs = relevantConditions(itemIds, branchOnly);
  if (defs.length === 0) return null;
  const groups = new Map<string, typeof defs>();
  const singles: typeof defs = [];
  for (const d of defs) {
    if (d.exclusiveGroup) groups.set(d.exclusiveGroup, [...(groups.get(d.exclusiveGroup) ?? []), d]);
    else singles.push(d);
  }
  const setGroup = (members: typeof defs, chosen: string) => {
    const next = { ...value };
    for (const m of members) delete next[m.key];
    if (chosen !== '') for (const m of members) next[m.key] = m.key === chosen;
    onChange(next);
  };
  const setSingle = (key: string, v: string) => {
    const next = { ...value };
    if (v === '') delete next[key];
    else next[key] = v === 'yes';
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {[...groups.entries()].map(([g, members]) => {
        const chosen = members.find((m) => value[m.key] === true)?.key ?? '';
        return (
          <div key={g}>
            <Segmented
              name={`상황 ${g}`}
              value={chosen}
              onChange={(v) => setGroup(members, v)}
              options={[{ value: '', label: '정하지 않음' }, ...members.map((m) => ({ value: m.key, label: m.label, title: m.description }))]}
            />
          </div>
        );
      })}
      {singles.map((d) => (
        <div key={d.key}>
          <div className="mb-1 text-xs text-muted">{d.label}</div>
          <Segmented
            name={d.label}
            value={value[d.key] === undefined ? '' : value[d.key] ? 'yes' : 'no'}
            onChange={(v) => setSingle(d.key, v)}
            options={[
              { value: '', label: '모름' },
              { value: 'yes', label: '예' },
              { value: 'no', label: '아니오' },
            ]}
          />
        </div>
      ))}
      <p className="text-xs text-muted">
        정하지 않으면 원문 전체(모든 분기·조건 설명)를 기준으로 채점합니다. 시험에서 어느 분기를 수행할지는 학교 지시를 따르세요.
      </p>
    </div>
  );
}
