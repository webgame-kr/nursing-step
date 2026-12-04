/**
 * 원본 DB(data/raw/nursing_step_database.json)를 src/data/ 정규화 파일로 나눈다.
 * 실행: npm run import:data
 *
 * - 원본 파일은 읽기만 한다.
 * - 원본이 스키마를 통과하지 못하면 아무것도 쓰지 않는다.
 * - src/data/annotations/ (손으로 작성한 학습 메타데이터)는 건드리지 않는다.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildManifest, MANIFEST_PATH, RAW_PATH, splitDatabase } from '../src/data/import/split-database';
import { formatZodIssues } from '../src/data/validation/format';
import { RawDatabaseSchema } from '../src/schemas/raw-database.schema';

const root = resolve(__dirname, '..');
const rawBytes = readFileSync(resolve(root, RAW_PATH));
const parsed = RawDatabaseSchema.safeParse(JSON.parse(rawBytes.toString('utf8')));
if (!parsed.success) {
  console.error(`원본 스키마 오류 — 아무 파일도 쓰지 않았습니다.\n${formatZodIssues(RAW_PATH, parsed.error).join('\n')}`);
  process.exit(1);
}

const sha = createHash('sha256').update(rawBytes).digest('hex');
const files = splitDatabase(parsed.data);
const write = (rel: string, content: unknown) => {
  const target = resolve(root, 'src/data', rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(content, null, 2)}\n`, 'utf8');
};
for (const f of files) write(f.path, f.content);
write(MANIFEST_PATH, buildManifest(parsed.data, sha, files));

console.log(`원본 SHA-256 ${sha}`);
console.log(`정규화 파일 ${files.length}개 + manifest 작성 완료 (src/data/)`);
