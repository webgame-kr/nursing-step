import type { ExamSession } from '../engine/exam/types';
import { readJSON, writeJSON } from './local-store';

/**
 * 종합 실전시험 저장(STEP 6). 단계 답은 일반 세션 저장소(sessions)에 examId와 함께 있다.
 * 끝난 시험은 지우지 않는다(결과 화면·기록용). 진행 중 시험은 이어서 하거나 종료할 수 있다.
 */
const KEY = 'exams';

type ExamMap = Record<string, ExamSession>;

export function listExams(): ExamSession[] {
  return Object.values(readJSON<ExamMap>(KEY, {})).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function getExam(examId: string): ExamSession | undefined {
  return readJSON<ExamMap>(KEY, {})[examId];
}

export function saveExam(exam: ExamSession): void {
  const map = readJSON<ExamMap>(KEY, {});
  const prev = map[exam.examId];
  // 채점이 끝난 시험을 진행 중 상태로 되돌리지 않는다(중복 제출·결과 덮어쓰기 방지)
  if (prev && (prev.status === 'graded' || prev.status === 'abandoned') && exam.status === 'in_progress') return;
  map[exam.examId] = exam;
  writeJSON(KEY, map);
}

/** 진행 중인 시험(가장 최근) */
export function findOpenExam(): ExamSession | undefined {
  return listExams().find((e) => e.status === 'in_progress' || e.status === 'submitted');
}

/** 이 시험이 아직 끝나지 않았는가(끝나기 전에는 단계 결과·정답을 보이지 않는다) */
export function isExamOpen(examId: string | null | undefined): boolean {
  if (!examId) return false;
  const e = getExam(examId);
  return !!e && e.status !== 'graded' && e.status !== 'abandoned';
}
