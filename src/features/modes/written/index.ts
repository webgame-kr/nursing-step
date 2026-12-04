import type { ModeDefinition } from '../types';
import { writtenBlankMode } from './BlankMode';
import { writtenCoverMode } from './CoverMode';
import { writtenReferenceMode } from './ReferenceMode';
import { writtenCalcMode, writtenWriteMode } from './WriteMode';

/**
 * STEP 5 수기 모드 정의 모음(레지스트리가 펼쳐 쓴다).
 * A 원문 학습 · B 가리기 · C 빈칸 · D~F·H 자유서술(w_write, 범위로 구분) · G 계산(w_calc)
 */
export const WRITTEN_MODE_DEFINITIONS: Record<'w_reference' | 'w_cover' | 'w_blank' | 'w_write' | 'w_calc', ModeDefinition<unknown>> = {
  w_reference: writtenReferenceMode as unknown as ModeDefinition<unknown>,
  w_cover: writtenCoverMode as unknown as ModeDefinition<unknown>,
  w_blank: writtenBlankMode as unknown as ModeDefinition<unknown>,
  w_write: writtenWriteMode as unknown as ModeDefinition<unknown>,
  w_calc: writtenCalcMode as unknown as ModeDefinition<unknown>,
};
