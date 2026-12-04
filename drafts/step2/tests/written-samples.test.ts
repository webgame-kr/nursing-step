import { effectiveWrittenGrading, getWrittenTopic } from '../src/domain/database';
import type { GradingMode } from '../src/domain/schema';
import { gradeAnswer } from '../src/grading/grade';

/** 원문을 그대로 베끼지 않은 실제 답안 형태로 규칙이 맞게 동작하는지 확인한다. */
function grade(topicId: string, answer: string, mode: GradingMode = 'strict_semantic') {
  const t = getWrittenTopic(topicId);
  return gradeAnswer(answer, effectiveWrittenGrading(t), t.originalText, mode);
}

describe('수기 규칙: 바꿔 쓴 정답은 통과', () => {
  it.each([
    ['rights6', '정확한 환자, 약물, 용량, 경로, 시간, 기록'],
    ['oral-contra', '연하 곤란, 의식이 없는 환자, NPO, 소화기 장애, 오심·구토, 구강 수술이나 외상, 투약 거부'],
    ['sc-equipment', '주사기 1-3cc, 바늘 23~27게이지 1/2~5/8 inch, 각도는 45~90°'],
    ['im-equipment', '성인: 3~10cc 주사기, 21~23G / 소아·유아: 1~5ml, 23~26G'],
    ['id-equipment', '1cc 주사기와 26-27G 바늘'],
    ['fasting-glucose', '70~110mg/dL'],
    ['id-reading', '경결 크기로 판독. 양성 1cm 이상, 의양성 0.5~0.9cm, 음성 0.5cm 미만'],
    ['id-reading-time', '알레르기 피부반응검사 15~20분 후, 결핵 반응검사 48~72시간 후'],
    ['ear', '성인은 뒤쪽 위로, 영아는 후하방으로 당긴다'],
    ['rectal', '오른쪽 다리를 구부리고 왼쪽으로 눕는다. S상 결장이 직장보다 낮아져서 잘 들어간다.'],
    ['iv-rate', '분당 방울수 = 총 주입량 × gtt/cc ÷ 주입 시간(분). 800×20÷480 = 33방울/분'],
    ['iv-complications', '정맥염, 침윤, 국소 감염, 순환 과부하, 공기 색전증'],
    ['stopcock', '정맥으로 두 가지 이상의 약물을 지속적 또는 간헐적으로 주기 위해'],
    ['vaginal', '5~10분간 바로 누워 있게 하고 엉덩이 밑에 베개를 대서 둔부를 올려준다. 약이 후원개로 흘러 들어가야 하기 때문.'],
  ])('%s', (id, answer) => {
    const r = grade(id, answer);
    expect({ concepts: r.concepts.filter((c) => !c.matched), numeric: r.numeric.filter((n) => !n.matched), contra: r.contradictionsFound }).toEqual({
      concepts: [],
      numeric: [],
      contra: [],
    });
    expect(r.passed).toBe(true);
  });
});

describe('수기 규칙: 틀린 답은 실패', () => {
  it.each([
    ['rights6', '대상자, 약물, 용량, 경로, 시간', '기록 누락'],
    ['sc-equipment', '주사기 1~3ml, 바늘 21~23G 1/2~5/8인치, 각도 45~90도', '바늘 규격 틀림'],
    ['fasting-glucose', '80~120mg/dL', '범위 틀림'],
    ['id-equipment', '주사기 1ml, 바늘 26~27mm', '단위 틀림'],
    ['ear', '성인은 후하방, 영아는 후상방', '방향 반대'],
    ['rectal', '우측위를 취하고 좌측 다리를 굴곡한다. S상 결장이 낮아지기 때문', '좌우 반대'],
    ['oral-education', '아침 약을 잊으면 점심약과 한꺼번에 복용한다. 얼음, 빨대, 헹구기, 식후, 물로 희석, 갈지 않는다', '반대 내용'],
    ['iv-rate', '800×20÷480 = 40방울/분, 총 주입량 시간 방울수', '계산 틀림'],
  ])('%s (%s)', (id, answer) => {
    expect(grade(id, answer).passed).toBe(false);
  });

  it('concept 모드도 단위 없는 숫자는 봐주지만 틀린 숫자는 봐주지 않는다', () => {
    expect(grade('fasting-glucose', '70~110', 'concept').passed).toBe(true);
    expect(grade('fasting-glucose', '70~110', 'strict_semantic').passed).toBe(false);
    expect(grade('fasting-glucose', '70~100', 'concept').passed).toBe(false);
  });
});

describe('규칙을 만들지 않은 주제', () => {
  it.each(['nasal', 'nebulizer'])('%s: 사진 잘림으로 원문 미확인 → rule_pending', (id) => {
    const t = getWrittenTopic(id);
    expect(grade(id, t.originalText).status).toBe('rule_pending');
  });
});
