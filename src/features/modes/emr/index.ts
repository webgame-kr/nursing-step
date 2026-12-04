import type { ModeDefinition } from '../types';
import { EmrCaseView, EmrCoverView, EmrRecallView, EmrReferenceView } from './EmrModes';
import {
  emrCaseCanSubmit,
  emrCaseDefaultOptions,
  emrCaseFinalize,
  emrCaseInit,
  emrCoverFinalize,
  emrCoverInit,
  emrRecallFinalize,
  emrRecallInit,
  type EmrCaseState,
  type EmrCoverState,
  type EmrRecallState,
  type EmrReferenceState,
} from './logic';

/** STEP 4 EMR 모드 정의 모음(레지스트리에 펼쳐 넣는다) */

const emrReferenceMode: ModeDefinition<EmrReferenceState> = {
  mode: 'emr_reference',
  defaultOptions: () => ({}),
  init: () => ({}),
  finalize: () => null,
  View: EmrReferenceView,
  submitLabel: '학습 마침',
  allowPartialSubmit: true,
};

const emrCoverMode: ModeDefinition<EmrCoverState> = {
  mode: 'emr_cover',
  defaultOptions: () => ({}),
  init: emrCoverInit,
  finalize: emrCoverFinalize,
  View: EmrCoverView,
  submitLabel: '결과 저장',
  allowPartialSubmit: true,
};

const emrRecallMode: ModeDefinition<EmrRecallState> = {
  mode: 'emr_recall',
  defaultOptions: () => ({}),
  init: emrRecallInit,
  finalize: emrRecallFinalize,
  View: EmrRecallView,
  allowPartialSubmit: true,
};

const emrCaseMode: ModeDefinition<EmrCaseState> = {
  mode: 'emr_case',
  defaultOptions: emrCaseDefaultOptions,
  init: emrCaseInit,
  finalize: emrCaseFinalize,
  View: EmrCaseView,
  allowPartialSubmit: true,
  canSubmit: emrCaseCanSubmit,
};

const as = <S,>(d: ModeDefinition<S>) => d as unknown as ModeDefinition<unknown>;

export const EMR_MODE_DEFINITIONS: Record<'emr_reference' | 'emr_cover' | 'emr_recall' | 'emr_case', ModeDefinition<unknown>> = {
  emr_reference: as(emrReferenceMode),
  emr_cover: as(emrCoverMode),
  emr_recall: as(emrRecallMode),
  emr_case: as(emrCaseMode),
};
