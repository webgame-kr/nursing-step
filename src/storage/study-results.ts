import { wrongItemIds } from '../engine/learning/result-builder';
import { domainOf, type StudyDomain, type StudyMode, type StudyResult } from '../engine/learning/types';
import { readJSON, writeJSON } from './local-store';
import { ensureMigrated } from './migrations';
import { ingestResult } from './review-items';

/**
 * 학습 결과 저장. 결과는 지우지 않고 쌓는다(첫 오답 기록 보존). 사용자가 설정에서 전체 삭제할 수만 있다.
 * 오답노트 화면 전체는 STEP 7.
 */

const KEY = 'results';

export function listResults(skillId?: string, domain?: StudyDomain): StudyResult[] {
  ensureMigrated();
  return readJSON<StudyResult[]>(KEY, [])
    .filter((r) => (!skillId || r.skillId === skillId) && (!domain || domainOf(r) === domain))
    .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}

export function getResult(id: string): StudyResult | undefined {
  return readJSON<StudyResult[]>(KEY, []).find((r) => r.id === id);
}

/**
 * 결과 저장 + 학습 시도·오답노트 반영. 같은 결과 ID는 두 번 저장·반영하지 않는다(덮어쓰기 금지).
 * 결과는 저장됐는데 오답노트 반영만 실패하면(저장 공간 부족) 다음에 읽을 때 다시 반영한다.
 */
export function saveResult(result: StudyResult): void {
  const list = readJSON<StudyResult[]>(KEY, []);
  if (list.some((r) => r.id === result.id)) return;
  list.push(result.domain ? result : { ...result, domain: domainOf(result) });
  writeJSON(KEY, list);
  try {
    ingestResult(result);
  } catch {
    // local-store가 오류를 남겨 화면에 알린다. 결과 자체는 저장됨
  }
}

/**
 * '이전 오답' 범위: 자동 채점·보기 판정 결과에서 가장 최근 판정이 틀림(오답·부분·누락·순서 오류)인 항목.
 * 검토 필요·미채점·자기평가는 넣지 않는다.
 */
export function getWrongItemIds(skillId: string): Set<string> {
  const latest = new Map<string, boolean>();
  for (const r of [...listResults(skillId, 'checklist')].reverse()) {
    const wrong = new Set(wrongItemIds(r));
    for (const row of r.rows) {
      if (row.judgedBy === 'self') continue;
      if (wrong.has(row.itemId)) latest.set(row.itemId, true);
      else if (row.status === 'correct' && !row.orderError) latest.set(row.itemId, false);
    }
  }
  return new Set([...latest].filter(([, w]) => w).map(([id]) => id));
}

export interface SkillProgress {
  /** 결과가 있는 항목(어느 모드든 한 번 이상 풀었거나 읽음 표시) */
  touchedItemIds: Set<string>;
  lastResult: StudyResult | undefined;
  lastMode: StudyMode | undefined;
  resultCount: number;
}

export function getSkillProgress(skillId: string, completed: ReadonlySet<string>): SkillProgress {
  const results = listResults(skillId, 'checklist');
  const touched = new Set<string>([...completed].filter((id) => id.startsWith(`${skillId}:`)));
  for (const r of results) for (const row of r.rows) if (row.status !== 'unanswered' || row.judgedBy === 'self') touched.add(row.itemId);
  return { touchedItemIds: touched, lastResult: results[0], lastMode: results[0]?.mode, resultCount: results.length };
}
