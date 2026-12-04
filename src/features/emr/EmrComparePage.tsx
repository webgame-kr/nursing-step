import { useState } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { PageHeader } from '../../components/common/states';
import { Badge } from '../../components/common/Badge';
import { Notice } from '../../components/common/ui';
import { buildEMRComparison, COMPARE_CATEGORY_LABELS, COMPARE_PRESETS, getEMRSkillIds, getEMRSource, type CompareCategory } from '../../engine/emr';

const CATEGORY_TONE: Record<CompareCategory, 'brand' | 'neutral' | 'warn' | 'danger'> = {
  common: 'brand',
  specific: 'neutral',
  conditional: 'warn',
  needs_check: 'danger',
};

/**
 * 실습별 EMR 비교. EMR 정의에서 매번 만든다. 학습 화면 전용(종합 실전시험 진행 화면에서는 이 메뉴로 갈 수 없음).
 */
export function EmrComparePage() {
  const all = getEMRSkillIds();
  const [selected, setSelected] = useState<string[]>(COMPARE_PRESETS[0]!.skillIds);
  const rows = buildEMRComparison(selected);
  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : all.filter((x) => cur.includes(x) || x === id)));
  const name = (id: string) => getEMRSource(id).skillName;
  const order: CompareCategory[] = ['common', 'specific'];

  return (
    <div>
      <PageHeader
        title="실습별 EMR 비교"
        crumbs={[{ label: 'EMR', href: hrefOf({ page: 'emr' }) }, { label: '비교' }]}
        description="각 칸은 그 실습 EMR 원문의 표기 그대로입니다. 비교표는 등록된 EMR 정의에서 만듭니다."
      />

      <div className="mb-3 flex flex-wrap gap-1.5">
        {COMPARE_PRESETS.map((p) => {
          const on = p.skillIds.length === selected.length && p.skillIds.every((x) => selected.includes(x));
          return (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${on ? 'border-brand-900 bg-brand-900 text-white' : ''}`}
              aria-pressed={on}
              onClick={() => setSelected(p.skillIds)}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <fieldset className="mb-4 rounded-lg border border-line bg-surface px-3 py-2">
        <legend className="px-1 text-xs text-muted">직접 고르기</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {all.map((id) => (
            <label key={id} className="flex min-h-9 items-center gap-1.5 text-sm">
              <input type="checkbox" checked={selected.includes(id)} onChange={() => toggle(id)} />
              {name(id)}
            </label>
          ))}
        </div>
      </fieldset>

      {selected.length < 2 ? (
        <Notice>두 개 이상의 실습을 고르세요.</Notice>
      ) : (
        <>
          {/* 넓은 화면: 표 */}
          <div className="hidden overflow-x-auto rounded-lg border border-line bg-surface md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-canvas text-left">
                  <th className="px-3 py-2 font-semibold">기록 요소</th>
                  {selected.map((id) => (
                    <th key={id} className="px-3 py-2 font-semibold">
                      {name(id)}
                    </th>
                  ))}
                  <th className="px-3 py-2 font-semibold">구분</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.fieldId} className="border-b border-line align-top last:border-0">
                    <td className="px-3 py-2 font-medium">{r.label}</td>
                    {selected.map((id) => (
                      <td key={id} className="px-3 py-2">
                        {r.cells[id] ?? <span className="text-muted">— 없음</span>}
                      </td>
                    ))}
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {r.categories.map((c) => (
                          <Badge key={c} tone={CATEGORY_TONE[c]}>
                            {COMPARE_CATEGORY_LABELS[c]}
                          </Badge>
                        ))}
                      </div>
                      {r.notes.map((n, i) => (
                        <p key={i} className="mt-1 text-xs text-muted">
                          {n}
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 좁은 화면: 구분별 카드 */}
          <div className="space-y-4 md:hidden">
            {order.map((cat) => {
              const list = rows.filter((r) => r.categories.includes(cat));
              if (list.length === 0) return null;
              return (
                <section key={cat}>
                  <h2 className="mb-1.5 text-sm font-semibold text-brand-900">
                    {COMPARE_CATEGORY_LABELS[cat]} ({list.length})
                  </h2>
                  <ul className="space-y-2">
                    {list.map((r) => (
                      <li key={r.fieldId} className="rounded-lg border border-line bg-surface p-3 text-sm">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 font-medium">
                          {r.label}
                          {r.categories
                            .filter((c) => c !== cat)
                            .map((c) => (
                              <Badge key={c} tone={CATEGORY_TONE[c]}>
                                {COMPARE_CATEGORY_LABELS[c]}
                              </Badge>
                            ))}
                        </div>
                        <dl className="space-y-0.5">
                          {selected.map((id) => (
                            <div key={id} className="flex gap-2">
                              <dt className="w-24 shrink-0 text-muted">{name(id)}</dt>
                              <dd className="min-w-0 flex-1 break-words">{r.cells[id] ?? <span className="text-muted">— 없음</span>}</dd>
                            </div>
                          ))}
                        </dl>
                        {r.notes.map((n, i) => (
                          <p key={i} className="mt-1 text-xs text-muted">
                            {n}
                          </p>
                        ))}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
