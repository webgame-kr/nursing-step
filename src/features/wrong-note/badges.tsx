import { Check, CircleHelp, Minus, ShieldAlert, X } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { ERROR_TYPE_LABELS, type ErrorType } from '../../engine/learning';
import { MASTERY_LABELS, type AttemptOutcome, type MasteryClass } from '../../engine/mastery';

/** 판정 표시: 색만으로 구분하지 않고 아이콘 + 글자 */
export function OutcomeBadge({ outcome, label }: { outcome: AttemptOutcome; label?: string }) {
  switch (outcome) {
    case 'correct':
      return (
        <Badge tone="ok">
          <Check size={12} aria-hidden /> {label ?? '정답'}
        </Badge>
      );
    case 'partial':
      return (
        <Badge tone="warn">
          <Minus size={12} aria-hidden /> {label ?? '부분'}
        </Badge>
      );
    case 'wrong':
      return (
        <Badge tone="danger">
          <X size={12} aria-hidden /> {label ?? '오답'}
        </Badge>
      );
    case 'pending':
      return (
        <Badge tone="warn">
          <CircleHelp size={12} aria-hidden /> {label ?? '판정 보류'}
        </Badge>
      );
    case 'none':
      return <Badge>{label ?? '판정 없음'}</Badge>;
  }
}

const MASTERY_TONE: Record<MasteryClass, 'neutral' | 'brand' | 'warn' | 'danger' | 'ok'> = {
  unlearned: 'neutral',
  learning: 'brand',
  weak: 'danger',
  due: 'warn',
  stable: 'brand',
  mastered: 'ok',
};

export function MasteryBadge({ cls, score }: { cls: MasteryClass; score?: number | null }) {
  return (
    <Badge tone={MASTERY_TONE[cls]} title="웹 학습용 숙련도(학교 공식 평가 아님)">
      {MASTERY_LABELS[cls]}
      {score !== undefined && score !== null && <span className="tabular-nums"> {Math.round(score)}</span>}
    </Badge>
  );
}

const HOLD: ErrorType[] = ['review_uncertain', 'rule_missing', 'clinical_hold'];

export function ErrorTypeBadges({ types, counts }: { types: ErrorType[]; counts?: Partial<Record<ErrorType, number>> }) {
  if (types.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {types.map((t) => (
        <Badge key={t} tone={HOLD.includes(t) ? 'neutral' : 'danger'}>
          {t === 'clinical_hold' && <ShieldAlert size={12} aria-hidden />}
          {ERROR_TYPE_LABELS[t]}
          {counts?.[t] && counts[t]! > 1 ? <span className="tabular-nums"> ×{counts[t]}</span> : null}
        </Badge>
      ))}
    </span>
  );
}
