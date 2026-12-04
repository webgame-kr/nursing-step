import { domainOf, type StudyResult, type StudySession } from '../engine/learning/types';
import { attemptsFromResult } from '../engine/mastery/classify';
import { rebuildItems } from '../engine/mastery/mastery';
import type { AttemptEntry, ManualJudgment } from '../engine/mastery/types';
import { getStorageEpoch, readJSON, writeJSONQuiet } from './local-store';
import { getMasterySettings } from './mastery-settings';

/**
 * 저장 형식 마이그레이션. 저장 키 버전(STORAGE_VERSION, 봉투 v)은 그대로 두고,
 * 같은 버전 안에서 필드를 보태는 변경은 meta.schemaRevision으로 한 번씩 적용한다.
 * 기존 기록을 지우지 않는다. 실패하면 그대로 두고 다음에 다시 시도한다.
 *
 * rev 1: STEP 3 결과·세션에 domain(checklist) 채우기
 * rev 2: 이미 저장된 결과를 시도 기록·오답노트에 넣기(STEP 3 기록도 오답노트에 나타나게)
 * 그 밖에 매번(저장소당 1회): 결과는 있는데 시도 기록이 없는 결과(저장 공간 부족으로 반영 실패 등)를 다시 넣는다.
 */

export const SCHEMA_REVISION = 2;
const META = 'meta';

interface Meta {
  schemaRevision: number;
  migratedAt: string | null;
}

let doneEpoch = -1;
let running = false;

export function getSchemaRevision(): number {
  return readJSON<Meta>(META, { schemaRevision: 0, migratedAt: null }).schemaRevision;
}

/** 결과 목록에서 시도 기록이 없는 결과를 넣는다(이미 있는 시도는 건너뜀). 바뀌었으면 true */
export function backfillAttempts(results: readonly StudyResult[], attempts: AttemptEntry[]): { attempts: AttemptEntry[]; changed: boolean } {
  const known = new Set(attempts.map((a) => a.id));
  const have = new Set(attempts.map((a) => a.resultId));
  const add: AttemptEntry[] = [];
  for (const r of results) {
    if (have.has(r.id) || r.rows.length === 0) continue;
    for (const a of attemptsFromResult(r)) if (!known.has(a.id)) add.push(a);
  }
  return { attempts: add.length ? [...attempts, ...add] : attempts, changed: add.length > 0 };
}

export function ensureMigrated(): void {
  if (running || doneEpoch === getStorageEpoch()) return;
  running = true;
  try {
    const meta = readJSON<Meta>(META, { schemaRevision: 0, migratedAt: null });
    const results = readJSON<StudyResult[]>('results', []);
    if (meta.schemaRevision < 1) {
      if (results.some((r) => !r.domain)) writeJSONQuiet('results', results.map((r) => (r.domain ? r : { ...r, domain: domainOf(r) })));
      const sessions = readJSON<Record<string, StudySession>>('sessions', {});
      if (Object.values(sessions).some((s) => !s.domain)) {
        writeJSONQuiet('sessions', Object.fromEntries(Object.entries(sessions).map(([k, s]) => [k, s.domain ? s : { ...s, domain: domainOf(s) }])));
      }
    }
    const { attempts, changed } = backfillAttempts(readJSON<StudyResult[]>('results', []), readJSON<AttemptEntry[]>('attempts', []));
    if (changed || meta.schemaRevision < 2) {
      writeJSONQuiet('attempts', attempts);
      writeJSONQuiet('review.items', rebuildItems(attempts, getMasterySettings(), readJSON<ManualJudgment[]>('review.judgments', [])));
    }
    if (meta.schemaRevision < SCHEMA_REVISION) writeJSONQuiet(META, { schemaRevision: SCHEMA_REVISION, migratedAt: new Date().toISOString() });
    doneEpoch = getStorageEpoch();
  } catch {
    // 저장 공간 부족 등: 기록은 그대로 두고 다음에 다시 시도(local-store가 오류를 남긴다)
  } finally {
    running = false;
  }
}

/** 테스트용: 다음 읽기에서 다시 실행 */
export function resetMigrationMemo(): void {
  doneEpoch = -1;
}
