import { Check } from 'lucide-react';
import { OriginalText, StarButton } from '../../components/checklist/ItemText';
import { Badge } from '../../components/common/Badge';
import { CONDITION_EXPLANATIONS, getEMRFields, getEMRSource } from '../../engine/emr';
import { toggleCompleted } from '../../storage/bookmarks';
import { useCompleted } from '../settings/useSettings';

/**
 * EMR 원문 학습 내용(학습 화면 전용 — 시험 화면에서 쓰지 않는다).
 * 체크리스트의 EMR 기록 행 원문을 그대로 보이고, 기록 요소는 EMR 정의 표기 그대로 나열한다.
 */
export function EmrReference({ skillId }: { skillId: string }) {
  const completed = useCompleted();
  const src = getEMRSource(skillId);
  const fields = getEMRFields(skillId);
  const conditionKeys = [...new Set(fields.map((f) => f.conditionKey).filter((k): k is string => !!k))];
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
          <Badge tone="brand">체크리스트 {src.checklistNumber}번</Badge>
          <span>{src.page === null ? '쪽 확인 필요' : `자료집 p.${src.page}`}</span>
          <span>원문 그대로</span>
        </div>
        <OriginalText text={src.originalText} />
      </div>

      <div className="rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-4 py-2.5 text-sm font-semibold text-ink">기록 요소 ({fields.length})</div>
        <ul className="divide-y divide-line">
          {fields.map((f, i) => {
            const done = completed.has(f.itemId);
            return (
              <li key={f.itemId} className="flex items-center gap-2 px-3 py-2">
                <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1 break-words text-[15px] text-ink">
                  {f.label}
                  {f.conditional && (
                    <span className="ml-1.5">
                      <Badge tone="warn">조건부</Badge>
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  className={`btn btn-sm ${done ? 'border-brand-600 text-brand-700' : ''}`}
                  aria-pressed={done}
                  onClick={() => toggleCompleted(f.itemId)}
                >
                  {done && <Check size={14} aria-hidden />} {done ? '학습함' : '학습 완료'}
                </button>
                <StarButton itemId={f.itemId} />
              </li>
            );
          })}
        </ul>
      </div>

      {conditionKeys.length > 0 && (
        <div className="rounded-lg border border-line bg-surface p-4 text-sm">
          <div className="mb-1 font-semibold text-ink">조건부 기록(학습용 설명)</div>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            {conditionKeys.map((k) => (
              <li key={k}>
                {CONDITION_EXPLANATIONS[k] ?? k} —{' '}
                {fields
                  .filter((f) => f.conditionKey === k)
                  .map((f) => f.label)
                  .join(', ')}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            기록 항목 암기 시험에서는 조건부 항목도 원문대로 모두 평가합니다. 사례 기반 시험에서는 사례에 해당할 때만 필수입니다.
          </p>
        </div>
      )}
      {skillId === 'id' && (
        <p className="text-xs text-muted">
          피내주사 원문에는 용량이 따로 없습니다(다른 주사와 맞추려고 추가하지 않음). "피부반응결과"와 "결과"는 원문 그대로 둘 다 두며, 의미 중복 여부는 확인
          필요입니다.
        </p>
      )}
      {skillId === 'transfusion' && (
        <p className="text-xs text-muted">
          수혈 체크리스트 원문은 "주입 시작시간과 주입속도"를 한데 적었고, 등록된 EMR 기록 요소는 이를 두 요소로 나눕니다(데이터 기준). 원문은 고치지
          않았습니다.
        </p>
      )}
    </div>
  );
}
