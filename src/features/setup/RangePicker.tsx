import { useMemo } from 'react';
import { Segmented } from '../../components/common/ui';
import { getBranchScenarios, getChecklist } from '../../repositories/database-repository';
import { getSectionOptions, resolveRange, type RangeContext, type RangeSpec } from '../../engine/learning';

type Kind = RangeSpec['kind'];

function preview(text: string, n = 28): string {
  const t = text.replace(/\s+/g, ' ');
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

export function RangePicker({ skillId, value, onChange, ctx }: { skillId: string; value: RangeSpec; onChange: (v: RangeSpec) => void; ctx: RangeContext }) {
  const checklist = getChecklist(skillId);
  const sections = getSectionOptions(skillId);
  const branches = getBranchScenarios(skillId);
  const starredCount = checklist.filter((i) => ctx.starred?.has(i.id)).length;
  const wrongCount = checklist.filter((i) => ctx.wrong?.has(i.id)).length;
  const sel = useMemo(() => resolveRange(skillId, value, ctx), [skillId, value, ctx]);

  const kinds: Array<{ value: Kind; label: string; disabled?: boolean }> = [
    { value: 'all', label: '전체' },
    { value: 'interval', label: '번호 구간' },
    ...(sections.length > 0 ? [{ value: 'section' as const, label: '영역' }] : []),
    ...(branches.length > 0 ? [{ value: 'branch' as const, label: '분기' }] : []),
    { value: 'manual', label: '직접 선택' },
    { value: 'starred', label: `별표 ${starredCount}`, disabled: starredCount === 0 },
    { value: 'wrong', label: `이전 오답 ${wrongCount}`, disabled: wrongCount === 0 },
    { value: 'hand_hygiene', label: '손위생' },
    { value: 'conditional', label: '조건부 항목' },
  ];

  const setKind = (k: Kind) => {
    switch (k) {
      case 'interval':
        return onChange({ kind: 'interval', fromId: checklist[0]!.id, toId: checklist[Math.min(9, checklist.length - 1)]!.id });
      case 'section':
        return onChange({ kind: 'section', key: sections[0]!.key });
      case 'branch':
        return onChange({ kind: 'branch', branchGroup: branches[0]!.branchGroup });
      case 'manual':
        return onChange({ kind: 'manual', itemIds: [] });
      default:
        return onChange({ kind: k } as RangeSpec);
    }
  };

  return (
    <div className="space-y-3">
      <Segmented name="범위" value={value.kind} options={kinds} onChange={setKind} />

      {value.kind === 'interval' && (
        <div className="grid gap-2 sm:grid-cols-2">
          {(['fromId', 'toId'] as const).map((f) => (
            <label key={f} className="text-sm">
              <span className="mb-1 block text-xs text-muted">{f === 'fromId' ? '시작' : '끝'}</span>
              <select className="field" value={value[f]} onChange={(e) => onChange({ ...value, [f]: e.target.value })}>
                {checklist.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.number}. {preview(i.originalText)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}

      {value.kind === 'section' && (
        <select className="field" aria-label="영역" value={value.key} onChange={(e) => onChange({ kind: 'section', key: e.target.value })}>
          {sections.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label} ({s.itemIds.length}행)
            </option>
          ))}
        </select>
      )}

      {value.kind === 'branch' && (
        <Segmented
          name="분기"
          value={value.branchGroup}
          onChange={(b) => onChange({ kind: 'branch', branchGroup: b })}
          options={branches.map((b) => ({ value: b.branchGroup, label: b.label }))}
        />
      )}

      {value.kind === 'manual' && (
        <div className="rounded-md border border-line">
          <div className="flex gap-2 border-b border-line px-3 py-2">
            <button type="button" className="btn btn-sm" onClick={() => onChange({ kind: 'manual', itemIds: checklist.map((i) => i.id) })}>
              모두 선택
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onChange({ kind: 'manual', itemIds: [] })}>
              모두 해제
            </button>
          </div>
          <ul className="max-h-72 overflow-y-auto">
            {checklist.map((i) => {
              const on = value.itemIds.includes(i.id);
              return (
                <li key={i.id}>
                  <label className="flex cursor-pointer items-start gap-2 px-3 py-1.5 text-sm hover:bg-brand-50">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={on}
                      onChange={() => onChange({ kind: 'manual', itemIds: on ? value.itemIds.filter((x) => x !== i.id) : [...value.itemIds, i.id] })}
                    />
                    <span className="w-9 shrink-0 font-semibold tabular-nums text-brand-900">{i.number}</span>
                    <span className="text-muted">{preview(i.originalText, 60)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="text-sm">
        <b className="text-ink">{sel.items.length}행 선택</b>
        <span className="text-muted"> · {sel.label}</span>
        {!sel.contiguous && sel.items.length > 0 && (
          <span className="ml-1 text-warn-700">· 떨어진 항목 포함(원본에서 사이 항목이 있는 곳 {sel.gapsBefore.length}군데 — 연속 순서로 보지 않습니다)</span>
        )}
      </div>
    </div>
  );
}
