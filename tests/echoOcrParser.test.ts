import { describe, expect, it } from 'vitest';
import {
  createEmptyEchoOcrStats,
  mergeEchoOcrStats,
  parseEchoOcrLines,
} from '../src/engine/echoOcrParser';

describe('에코 탭 Windows OCR 스탯 파서 검증', () => {
  it('실제 인게임 에코 탭 OCR 출력(좌/우 컬럼 분리)에서 모든 수치·메인 에코·에코 세트를 정확히 추출한다', () => {
    // 실제 사용자 에코 스크린샷에서 Windows.Media.Ocr이 반환한 원문 그대로 테스트
    const sampleLines = [
      'HP',
      'X 공격력',
      '방어력',
      '(㉧ 공명 효율',
      '수 크리티컬',
      ':수: 크리티컬 피해',
      '에코어빌리티',
      '6283',
      '447',
      '1587',
      '98.4%',
      '33.6%',
      '13.8%',
      '리액터 허스크로 변신한후, 적에게 용융',
      '피해를 입인다.',
      '화음이멕트',
      '빛을쫓는별의고리 ㉧ (2/2)',
      '빛을쫓는별의고리 ㉧ (5/5)',
    ].map((text) => ({ text }));

    const result = parseEchoOcrLines(sampleLines);
    expect(result.stats.hp).toBe(6283);
    expect(result.stats.atk).toBe(447);
    expect(result.stats.def).toBe(1587);
    expect(result.stats.erPct).toBe(98.4);
    expect(result.stats.critRatePct).toBe(33.6);
    expect(result.stats.critDmgPct).toBe(13.8);
    expect(result.stats.detectedMainEcho).toBe('리액터 허스크');
    expect(result.stats.detectedEchoSet).toBe('빛을 쫓는 별의 고리');
  });

  it('상세 펼침(•••) 속성 피해 보너스 및 스킬 유형 피해 보너스도 함께 인식한다', () => {
    const expanded = [
      { text: '공격력', x: 80, y: 40 },
      { text: '720', x: 420, y: 41 },
      { text: '크리티컬', x: 80, y: 80 },
      { text: '42.5%', x: 420, y: 80 },
      { text: '크리티컬 피해', x: 80, y: 120 },
      { text: '96.4%', x: 420, y: 121 },
      { text: '용융 피해 보너스', x: 80, y: 160 },
      { text: '60.0%', x: 420, y: 160 },
      { text: '공명 해방 피해 보너스', x: 80, y: 200 },
      { text: '28.5%', x: 420, y: 201 },
      { text: '역광 속 눈부신 서약 (5/5)', x: 80, y: 260 },
    ];
    const result = parseEchoOcrLines(expanded);
    expect(result.stats.atk).toBe(720);
    expect(result.stats.critRatePct).toBe(42.5);
    expect(result.stats.critDmgPct).toBe(96.4);
    expect(result.stats.elementDmgPct).toBe(60);
    expect(result.stats.libDmgPct).toBe(28.5);
    expect(result.stats.detectedEchoSet).toBe('역광 속 눈부신 서약');
  });

  it('아이콘 때문에 공격력·크리티컬 라벨이 누락되거나 좌측 사이드바 오인식 숫자가 섞여도 6행 그리드로 정확히 복원한다', () => {
    // 실제 전체 에코 화면(uploaded_media_1) 패턴 + 공격력 라벨 누락 동시 시뮬레이션
    const noisyFullScreen = [
      { text: '6 에코', x: 81, y: 68 },
      { text: '6', x: 75, y: 571 }, // 좌측 사이드바 아이콘 오인식 노이즈
      { text: 'HP', x: 321, y: 219 },
      // 공격력 라벨(y=265)이 교차 검 아이콘 때문에 OCR에서 완전히 누락된 상황!
      { text: '방어력', x: 321, y: 313 },
      { text: '(㉧ 공명 효율', x: 281, y: 360 },
      // 크리티컬 라벨(y=408)이 별 아이콘 때문에 OCR에서 완전히 누락된 상황!
      { text: ':수: 크리티컬 피해', x: 280, y: 456 },
      { text: '에코어빌리티', x: 271, y: 581 },
      { text: '6283', x: 654, y: 219 },
      { text: '1084', x: 671, y: 267 },
      { text: '1587', x: 659, y: 315 },
      { text: '98.4%', x: 633, y: 363 },
      { text: '33.6%', x: 632, y: 411 },
      { text: '13.8%', x: 638, y: 459 },
      { text: '캐릭터의 공격력 15% 상승', x: 311, y: 1063 }, // 하단 세트 설명 문구가 atk를 덮어쓰면 안 됨
    ];

    const result = parseEchoOcrLines(noisyFullScreen);
    expect(result.stats.hp).toBe(6283);
    expect(result.stats.atk).toBe(1084);
    expect(result.stats.def).toBe(1587);
    expect(result.stats.erPct).toBe(98.4);
    expect(result.stats.critRatePct).toBe(33.6);
    expect(result.stats.critDmgPct).toBe(13.8);
  });

  it('공격력 오인식(공격럭/공격녁) 및 고해상도 4K 큰 줄간격(Δy=72px)에서도 정확히 추출한다', () => {
    const highRes = [
      { text: 'HP', x: 400, y: 300 },
      { text: 'X 공격럭', x: 360, y: 372 },
      { text: '방어력', x: 400, y: 444 },
      { text: '공명 효율', x: 360, y: 516 },
      { text: '크리티컬', x: 360, y: 588 },
      { text: '크리티컬 피해', x: 360, y: 660 },
      { text: '4820', x: 960, y: 302 },
      { text: '1 125', x: 980, y: 376 },
      { text: '210', x: 990, y: 446 },
      { text: '24.8%', x: 940, y: 518 },
      { text: '39.2%', x: 940, y: 590 },
      { text: '104.6%', x: 930, y: 662 },
    ];
    const result = parseEchoOcrLines(highRes);
    expect(result.stats.atk).toBe(1125);
    expect(result.stats.hp).toBe(4820);
    expect(result.stats.critRatePct).toBe(39.2);
    expect(result.stats.critDmgPct).toBe(104.6);
  });

  it('기본 에코 탭 + ••• 상세 피해 보너스 2장을 연속 입력할 때 비겹침 항목을 초기화하지 않고 누적 병합한다', () => {
    // 실제 사용자 에이메스 캡처 1 (공격력이 "누구 고겨려"로 오인식된 실측 원문)
    const img1 = [
      { text: 'HP', x: 104, y: 43 },
      { text: '누구 고겨려', x: 64, y: 89 },
      { text: '방어력', x: 104, y: 137 },
      { text: '(㉧ 공명 효율', x: 64, y: 184 },
      { text: '수 크리티컬', x: 65, y: 233 },
      { text: '크리티컬 피해', x: 103, y: 281 },
      { text: '에코어빌리티', x: 54, y: 405 },
      { text: '7108', x: 440, y: 43 },
      { text: '1304', x: 437, y: 91 },
      { text: '136', x: 457, y: 139 },
      { text: '30.0%', x: 409, y: 187 },
      { text: '41.1%', x: 425, y: 235 },
      { text: '127.4%', x: 406, y: 283 },
      { text: '| 시길룸을소환한후, 적에게 용융 피해를', x: 28, y: 453 },
      { text: '긴여정을떠나는별 @ (5/5)', x: 102, y: 807 },
    ];
    // 실제 사용자 에이메스 캡처 2 (••• 상세 피해 보너스 실측 원문)
    const img2 = [
      { text: '寸尸公', x: 46, y: 272 },
      { text: '호', x: 47, y: 393 },
      { text: '길 피해 보너스', x: 233, y: 43 },
      { text: '일반 공격 피해 보너스', x: 136, y: 163 },
      { text: '피해 보너스', x: 233, y: 283 },
      { text: '공명 해방 피해 보너스', x: 135, y: 403 },
      { text: '10.9%', x: 1438, y: 45 },
      { text: '0.0%', x: 1448, y: 165 },
      { text: '0.0%', x: 1448, y: 285 },
      { text: '18.7%', x: 1445, y: 405 },
    ];

    const p1 = parseEchoOcrLines(img1);
    const afterImg1 = mergeEchoOcrStats(createEmptyEchoOcrStats(), p1);
    expect(afterImg1.hp).toBe(7108);
    expect(afterImg1.atk).toBe(1304);
    expect(afterImg1.def).toBe(136);
    expect(afterImg1.erPct).toBe(30);
    expect(afterImg1.critRatePct).toBe(41.1);
    expect(afterImg1.critDmgPct).toBe(127.4);
    expect(afterImg1.detectedEchoSet).toBe('긴 여정을 떠나는 별');
    expect(afterImg1.detectedMainEcho).toBe('시길룸');

    const p2 = parseEchoOcrLines(img2);
    const afterImg2 = mergeEchoOcrStats(afterImg1, p2);
    // 1번 이미지 스탯이 그대로 유지되어야 함!
    expect(afterImg2.hp).toBe(7108);
    expect(afterImg2.atk).toBe(1304);
    expect(afterImg2.def).toBe(136);
    expect(afterImg2.erPct).toBe(30);
    expect(afterImg2.critRatePct).toBe(41.1);
    expect(afterImg2.critDmgPct).toBe(127.4);
    expect(afterImg2.detectedEchoSet).toBe('긴 여정을 떠나는 별');
    expect(afterImg2.detectedMainEcho).toBe('시길룸');
    // 2번 이미지 스탯이 정확히 누적 병합되어야 함!
    expect(afterImg2.skillDmgPct).toBe(10.9);
    expect(afterImg2.basicDmgPct).toBe(0);
    expect(afterImg2.heavyDmgPct).toBe(0);
    expect(afterImg2.libDmgPct).toBe(18.7);

    // 반대로 2번 먼저 넣고 1번을 나중에 넣어도 동일하게 모두 보존되어야 함!
    const reverse1 = mergeEchoOcrStats(createEmptyEchoOcrStats(), p2);
    const reverse2 = mergeEchoOcrStats(reverse1, p1);
    expect(reverse2.atk).toBe(1304);
    expect(reverse2.skillDmgPct).toBe(10.9);
    expect(reverse2.libDmgPct).toBe(18.7);
  });
});
