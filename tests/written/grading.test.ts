import { baseQuestionOf, classifyWrittenErrors, getWrittenQuestion, gradeWrittenQuestion, writtenRow } from '../../src/engine/written';
import { getWrittenTopicById } from '../../src/repositories/database-repository';

/**
 * 수기 채점 연결(STEP 2 gradeWrittenAnswer). 기대값은 자료집 원문(74~77쪽)을 보고 정했다.
 * 시나리오 C(서술형 부분 정답) · D(계산형) · E(국소투약) 포함.
 */

const q = (topicId: string) => baseQuestionOf(topicId)!;
const grade = (topicId: string, answer: string, mode: 'concept' | 'strict_semantic' | 'near_verbatim' = 'strict_semantic') =>
  gradeWrittenQuestion(q(topicId), answer, mode);

describe('나열형', () => {
  it('원문 순서와 달라도 모두 쓰면 정답(순서 무관)', () => {
    expect(grade('oral-contra', '구강투여 거절, 구강수술 및 외상, 오심 및 구토, 소화기 장애, 금식, 무의식, 연하곤란').status).toBe('correct');
  });
  it('같은 개념을 여러 번 써도 한 번만 센다(부족한 항목은 그대로 누락)', () => {
    const r = grade('iv-complications', '정맥염, 정맥염, 정맥염, 침윤');
    expect(r.status).toBe('partial');
    expect(r.matchedConcepts.map((c) => c.id).sort()).toEqual(['infiltration', 'phlebitis']);
    expect(r.missingConcepts.length).toBe(3);
  });
  it('일부만 쓰면 부분 정답 + 나열 항목 누락으로 분류', () => {
    const r = grade('im-contra', '피부의 찰과상, 혈액응고 장애가 있는 대상자');
    expect(r.status).toBe('partial');
    expect(classifyWrittenErrors(q('im-contra'), r)).toContain('w_list_missing');
  });
});

describe('시나리오 C: 근육주사 부위(서술형) 일부만', () => {
  it('부위 이름만 쓰고 기준점·자세를 빼면 부분 정답이고 빠진 개념이 구분된다', () => {
    const r = grade('im-sites', '배둔부위, 측둔부위, 외측광근');
    expect(r.status).toBe('partial');
    const missing = r.missingConcepts.map((c) => c.id);
    expect(missing).toEqual(expect.arrayContaining(['dg-landmark', 'vg-landmark', 'vl-landmark']));
    expect(r.matchedConcepts.map((c) => c.id)).toEqual(expect.arrayContaining(['dg-site', 'vg-site', 'vl-site']));
  });
  it('원문 전체를 쓰면 정답', () => {
    expect(grade('im-sites', getWrittenTopicById('im-sites')!.originalText).status).toBe('correct');
  });
});

describe('이유 설명·비교형', () => {
  it('직장좌약: 체위만 쓰고 이유를 빼면 완전 정답이 아니며 이유 누락으로 분류', () => {
    const r = grade('rectal', '우측 다리를 굴곡시키고 좌측위를 취한다');
    expect(r.status).not.toBe('correct');
    expect(r.missingConcepts.map((c) => c.id)).toContain('sigmoid-reason');
    expect(classifyWrittenErrors(q('rectal'), r)).toContain('w_reason_missing');
  });
  it('귀약: 성인·영아 방향을 바꿔 쓰면 핵심 단어가 다 있어도 정답이 아니고 비교 대상 오류', () => {
    const r = grade('ear', '성인은 이개를 후하방으로, 영아는 후상방으로 잡아당긴다');
    expect(r.status).not.toBe('correct');
    expect(classifyWrittenErrors(q('ear'), r)).toContain('w_comparison');
  });
  it('귀약: 원문대로면 정답', () => {
    expect(grade('ear', '성인은 이개를 후상방으로 영아는 후하방으로 잡아당긴다').status).toBe('correct');
  });
});

describe('수치·단위', () => {
  it('공복 혈당 70~110 mg/dL 정답, 다른 범위는 오답 + 수치 오류', () => {
    expect(grade('fasting-glucose', '70~110 mg/dL').status).toBe('correct');
    const r = grade('fasting-glucose', '80~120 mg/dL');
    expect(r.status).toBe('incorrect');
    expect(classifyWrittenErrors(q('fasting-glucose'), r)).toContain('w_numeric');
  });
});

describe('시나리오 D: 계산형(iv-rate)', () => {
  it('자료집 예시: 공식 + 33.3gtt/min 정답', () => {
    const r = grade('iv-rate', '분당 방울수 = 전체주입량 × 방울수/cc ÷ 전체 주입시간(분)\n800 × 20 ÷ 480 = 33.3gtt/min');
    expect(r.status).toBe('correct');
  });
  it('변형 문제(1000mL·8시간·20gtt/mL): 공식과 41.7gtt/min 정답', () => {
    const v1 = getWrittenQuestion('wq:iv-rate:v1')!;
    const r = gradeWrittenQuestion(v1, '분당 방울수 = 전체주입량 × 방울계수 ÷ 전체 주입시간(분)\n1000 × 20 ÷ 480 = 41.7gtt/min', 'strict_semantic');
    expect(r.status).toBe('correct');
  });
  it('시간을 분으로 바꾸지 않은 답(1000×20÷8=2500)은 오답이고 단위 변환 오류로 분류', () => {
    const v1 = getWrittenQuestion('wq:iv-rate:v1')!;
    const r = gradeWrittenQuestion(v1, '분당 방울수 = 전체주입량 × 방울계수 ÷ 전체 주입시간\n1000 × 20 ÷ 8 = 2500gtt/min', 'strict_semantic');
    expect(r.status).toBe('incorrect');
    expect(classifyWrittenErrors(v1, r)).toContain('w_unit_conversion');
  });
  it('방울계수가 다른 변형(500mL·4시간·15gtt/mL)은 그 문제의 방울계수로 채점한다', () => {
    const v2 = getWrittenQuestion('wq:iv-rate:v2')!;
    expect(v2.calculation!.dropFactor).toBe(15);
    const ok = gradeWrittenQuestion(v2, '분당 방울수 = 전체주입량 × 방울계수 ÷ 전체 주입시간(분)\n500 × 15 ÷ 240 = 31.25gtt/min', 'strict_semantic');
    expect(ok.status).toBe('correct');
    // 20gtt/mL로 고정해 계산하면 오답
    const wrong = gradeWrittenQuestion(v2, '500 × 20 ÷ 240 = 41.7gtt/min', 'strict_semantic');
    expect(wrong.status).toBe('incorrect');
  });
  it('최종값만 묻는 문제는 계산 과정이 없어도 감점하지 않는다', () => {
    const v4 = getWrittenQuestion('wq:iv-rate:v4')!;
    expect(v4.calculation!.finalOnly).toBe(true);
    expect(gradeWrittenQuestion(v4, '40gtt/min', 'strict_semantic').status).toBe('correct');
    expect(gradeWrittenQuestion(v4, '50gtt/min', 'strict_semantic').status).toBe('incorrect');
  });
  it('공식 없이 값만 쓰면(공식을 묻는 문제) 부분 정답 + 공식 누락', () => {
    const r = grade('iv-rate', '33.3gtt/min');
    expect(r.status).toBe('partial');
    expect(classifyWrittenErrors(q('iv-rate'), r)).toContain('w_formula');
  });
});

describe('시나리오 E: 국소투약 채점', () => {
  it('안약 이유 두 가지를 모두 쓰면 정답, 하나만 쓰면 부분', () => {
    expect(grade('eye', getWrittenTopicById('eye')!.originalText).status).toBe('correct');
    expect(grade('eye', '위를 바라보면 눈을 덜 깜빡거리고 각막이 상안검에 의해 보호된다').status).toBe('partial');
  });
  it('질 좌약·피부 분말도 원문대로면 정답', () => {
    for (const t of ['vaginal', 'powder']) expect(grade(t, getWrittenTopicById(t)!.originalText).status).toBe('correct');
  });
});

describe('결과 행', () => {
  it('itemId는 w:<topic>, questionId·출처·원문이 붙고 번호 대신 주제명', () => {
    const qq = q('id-sites');
    const g = gradeWrittenQuestion(qq, '전박의 내측', 'strict_semantic');
    const row = writtenRow('k', qq, g);
    expect(row).toMatchObject({ itemId: 'w:id-sites', questionId: 'wq:id-sites', sourceRef: '자료집 p.75', number: '피내주사 부위', judgedBy: 'auto' });
    expect(row.originalText).toBe(getWrittenTopicById('id-sites')!.originalText);
    expect(row.status).toBe('partial');
    expect(row.errorTypes).toContain('w_list_missing');
  });
  it('빈 답은 미응답(오류 분류 없음)', () => {
    const row = writtenRow('k', q('stopcock'), gradeWrittenQuestion(q('stopcock'), '  ', 'strict_semantic'));
    expect(row.status).toBe('unanswered');
    expect(row.errorTypes).toEqual([]);
  });
});
