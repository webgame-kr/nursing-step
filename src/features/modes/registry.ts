import type { StudyMode } from '../../engine/learning';
import { assembleMode } from './assemble/AssembleMode';
import { blankMode } from './blank/BlankMode';
import { coverMode } from './cover/CoverMode';
import { EMR_MODE_DEFINITIONS } from './emr';
import { fullWriteMode } from './full-write/FullWriteMode';
import { missingMode } from './missing/MissingMode';
import { nextChoiceMode } from './next-choice/NextChoiceMode';
import { originalMode } from './original/OriginalMode';
import { stepWriteMode } from './step-write/StepWriteMode';
import type { ModeDefinition } from './types';
import { WRITTEN_MODE_DEFINITIONS } from './written';

// 모드마다 상태 타입이 달라 레지스트리에서는 unknown으로 다룬다(각 정의 안에서는 정확한 타입).
export const MODE_DEFINITIONS: Record<StudyMode, ModeDefinition<unknown>> = {
  original: originalMode as unknown as ModeDefinition<unknown>,
  cover: coverMode as unknown as ModeDefinition<unknown>,
  next_choice: nextChoiceMode as unknown as ModeDefinition<unknown>,
  assemble: assembleMode as unknown as ModeDefinition<unknown>,
  blank: blankMode as unknown as ModeDefinition<unknown>,
  missing: missingMode as unknown as ModeDefinition<unknown>,
  step_write: stepWriteMode as unknown as ModeDefinition<unknown>,
  full_write: fullWriteMode as unknown as ModeDefinition<unknown>,
  ...EMR_MODE_DEFINITIONS,
  ...WRITTEN_MODE_DEFINITIONS,
};
