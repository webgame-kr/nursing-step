/**
 * 배포 전 빌드 결과물(dist) 검사. 실패하면 종료 코드 1(배포 중단).
 * - index.html이 있고, 자산 경로가 배포 하위 경로(VITE_BASE, 기본 /nursing-step/)로 시작하는가
 * - 원본 사진·PDF·소스맵·환경변수 파일·원본 DB 파일이 들어가지 않았는가
 * - 비밀 키 모양 문자열이 없는가
 * 주의: 정적 사이트라 체크리스트·채점 규칙(정답)은 JS 번들에 들어 있고 누구나 볼 수 있다. 공개 허락은 docs/DEPLOYMENT_GUIDE.md 참고.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = 'dist';
const BASE = process.env.VITE_BASE ?? '/nursing-step/';
const errors: string[] = [];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let files: string[] = [];
try {
  files = walk(DIST).map((f) => relative(DIST, f).replaceAll('\\', '/'));
} catch {
  console.error('dist 폴더가 없습니다. 먼저 npm run build');
  process.exit(1);
}

if (!files.includes('index.html')) errors.push('index.html 없음');

const forbidden = [/\.map$/i, /\.env/i, /\.(jpe?g|png|heic|pdf)$/i, /nursing_step_database\.json$/i, /^data\/raw\//i, /drafts\//i];
for (const f of files) for (const re of forbidden) if (re.test(f)) errors.push(`배포하면 안 되는 파일: ${f}`);

const html = files.includes('index.html') ? readFileSync(join(DIST, 'index.html'), 'utf8') : '';
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]!).filter((r) => !r.startsWith('http') && !r.startsWith('data:') && !r.startsWith('#'));
for (const r of refs) if (!r.startsWith(BASE)) errors.push(`index.html 자산 경로가 배포 경로(${BASE})로 시작하지 않음: ${r}`);
if (refs.length === 0) errors.push('index.html에 자산 참조가 없음');

const secret = /(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})/;
for (const f of files.filter((x) => /\.(js|html|css|json)$/.test(x))) {
  if (secret.test(readFileSync(join(DIST, f), 'utf8'))) errors.push(`비밀 키 모양 문자열: ${f}`);
}

const sizes = files
  .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
  .map((f) => ({ f, kb: statSync(join(DIST, f)).size / 1024 }))
  .sort((a, b) => b.kb - a.kb);
console.log(`배포 경로 ${BASE} · 파일 ${files.length}개`);
for (const s of sizes) console.log(`  ${s.kb.toFixed(1).padStart(8)} KB  ${s.f}`);

if (errors.length) {
  console.error('\n배포 대상 검사 실패:');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('배포 대상 검사 통과');
