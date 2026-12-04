import type { ZodError } from 'zod';

/** 검증 실패 한 건. 어느 파일의 어느 항목인지 사람이 바로 찾을 수 있게 남긴다. */
export interface ValidationIssue {
  file: string;
  /** 항목 ID가 있으면 ID, 없으면 JSON 경로 */
  target: string;
  message: string;
}

export function formatIssue(issue: ValidationIssue): string {
  return `[${issue.file}] ${issue.target}: ${issue.message}`;
}

/** Zod 오류를 파일·경로가 붙은 문장으로 바꾼다. 경로에 checklist 번호가 있으면 함께 보여준다. */
export function zodToIssues(file: string, error: ZodError, data?: unknown): ValidationIssue[] {
  return error.issues.map((i) => ({ file, target: describePath(i.path, data), message: i.message }));
}

export function formatZodIssues(file: string, error: ZodError, data?: unknown): string[] {
  return zodToIssues(file, error, data).map(formatIssue);
}

function describePath(path: Array<string | number>, data: unknown): string {
  const pointer = path.length ? `/${path.join('/')}` : '(root)';
  // 경로 중간에 id가 있는 객체가 있으면 그 id를 앞에 붙인다(예: oral:3-1 /checklist/2/originalText)
  let node: unknown = data;
  let lastId: string | null = null;
  for (const key of path) {
    if (node && typeof node === 'object') node = (node as Record<string | number, unknown>)[key];
    else break;
    if (node && typeof node === 'object' && 'id' in node && typeof (node as { id: unknown }).id === 'string') {
      lastId = (node as { id: string }).id;
    }
  }
  return lastId ? `${lastId} (${pointer})` : pointer;
}
