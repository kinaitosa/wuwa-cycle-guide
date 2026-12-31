import { describe, expect, it } from 'vitest';
import {
  classifyActionToken,
  DEFAULT_DUALSENSE_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_XBOX_BINDINGS,
  formatActionToken,
} from '../src/engine/actionFormatter';

describe('인게임 키바인딩 & 액션 표기 변환 검증', () => {
  const swappedQR = {
    skill: 'E',
    liberation: 'Q',
    echo: 'R',
    tuneBreak: '',
  };

  it('Q와 R을 바꿨을 때 이중 치환 없이 해방=Q, 에코=R로 정확히 변환된다', () => {
    expect(formatActionToken('R', 'keybind', swappedQR)).toBe('Q');
    expect(formatActionToken('Q', 'keybind', swappedQR)).toBe('R');
    expect(formatActionToken('R1', 'keybind', swappedQR)).toBe('Q1');
    expect(formatActionToken('R2', 'keybind', swappedQR)).toBe('Q2');
    expect(formatActionToken('R꾹', 'keybind', swappedQR)).toBe('Q꾹');
    expect(formatActionToken('Q(탄식의 고룡)', 'keybind', swappedQR)).toBe('R(탄식의 고룡)');
    expect(formatActionToken('E Q', 'keybind', swappedQR)).toBe('E R');
    expect(formatActionToken('Q·회피', 'keybind', swappedQR)).toBe('R·회피');
  });

  it('Q와 R을 바꿔도 시맨틱 컬러 분류는 원본(해방/에코)을 유지한다', () => {
    expect(classifyActionToken('R1')).toBe('liberation');
    expect(classifyActionToken('Q(탄식의 고룡)')).toBe('echo');
    expect(classifyActionToken('강E')).toBe('skill');
    expect(classifyActionToken('E/평 추가(배터리)')).toBe('battery');
  });

  it('한글 스킬명 모드(korean)에서는 해방·에코·스킬로 직관 표기된다', () => {
    expect(formatActionToken('E', 'korean', DEFAULT_KEY_BINDINGS)).toBe('스킬');
    expect(formatActionToken('강E', 'korean', DEFAULT_KEY_BINDINGS)).toBe('강화스킬');
    expect(formatActionToken('EE', 'korean', DEFAULT_KEY_BINDINGS)).toBe('스킬×2');
    expect(formatActionToken('R', 'korean', DEFAULT_KEY_BINDINGS)).toBe('해방');
    expect(formatActionToken('R1', 'korean', DEFAULT_KEY_BINDINGS)).toBe('해방1');
    expect(formatActionToken('R2', 'korean', DEFAULT_KEY_BINDINGS)).toBe('해방2');
    expect(formatActionToken('Q', 'korean', DEFAULT_KEY_BINDINGS)).toBe('에코');
    expect(formatActionToken('Q(탄식의 고룡)', 'korean', DEFAULT_KEY_BINDINGS)).toBe(
      '에코(탄식의 고룡)',
    );
    expect(formatActionToken('E Q', 'korean', DEFAULT_KEY_BINDINGS)).toBe('스킬 에코');
  });

  it('병기 모드(both)에서는 사용자 키와 스킬명을 함께 표기한다', () => {
    expect(formatActionToken('R1', 'both', swappedQR)).toBe('Q1(해방)');
    expect(formatActionToken('Q', 'both', swappedQR)).toBe('R(에코)');
    expect(formatActionToken('E', 'both', swappedQR)).toBe('E(스킬)');
  });

  it('공명 스킬 키를 F로 바꾸고 조화도 파괴 기본(F) 및 커스텀(T)이 정상 치환된다', () => {
    expect(DEFAULT_KEY_BINDINGS.tuneBreak).toBe('F');
    expect(formatActionToken('조화파괴', 'keybind', DEFAULT_KEY_BINDINGS)).toBe('F');
    expect(formatActionToken('조화파괴', 'korean', DEFAULT_KEY_BINDINGS)).toBe('조화파괴');
    expect(formatActionToken('조화파괴', 'both', DEFAULT_KEY_BINDINGS)).toBe('F(조화파괴)');

    const customSkill = { skill: 'G', liberation: 'Q', echo: 'R', tuneBreak: 'T' };
    expect(formatActionToken('강E', 'keybind', customSkill)).toBe('강G');
    expect(formatActionToken('EE', 'keybind', customSkill)).toBe('GG');
    expect(formatActionToken('E(30pt)', 'keybind', customSkill)).toBe('G(30pt)');
    expect(formatActionToken('조화파괴', 'keybind', customSkill)).toBe('T');
  });

  it('Xbox 패드 기본 프리셋에서는 X/Y/RT/LB+X/B/A/RB 버튼으로 직관 표기되고 괄호 설명은 보존된다', () => {
    expect(formatActionToken('E', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('Y');
    expect(formatActionToken('강E', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('강Y');
    expect(formatActionToken('R1', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('RT1');
    expect(formatActionToken('Q', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('LB+X');
    expect(formatActionToken('조화파괴', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('B');
    expect(formatActionToken('평3', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('X3');
    expect(formatActionToken('평꾹(자동 특수강공)', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('X꾹(자동 특수강공)');
    expect(formatActionToken('강공(광역관측)', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('X꾹(광역관측)');
    expect(formatActionToken('점프×3', 'keybind', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('A×3');
    expect(formatActionToken('Q', 'both', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('LB+X(에코)');
    expect(formatActionToken('R', 'korean', DEFAULT_KEY_BINDINGS, 'xbox', DEFAULT_XBOX_BINDINGS)).toBe('해방');
  });

  it('듀얼센스(PS) 기본 프리셋에서는 □/△/R2/L1+□/○/×/R1 및 R2(1)/R2(2)로 가독성 있게 표기된다', () => {
    expect(formatActionToken('E', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('△');
    expect(formatActionToken('강E', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('강△');
    expect(formatActionToken('R', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('R2');
    expect(formatActionToken('R1', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('R2(1)');
    expect(formatActionToken('R2', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('R2(2)');
    expect(formatActionToken('R1', 'both', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('R2(해방1)');
    expect(formatActionToken('Q', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('L1+□');
    expect(formatActionToken('조화파괴', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('○');
    expect(formatActionToken('평3', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('□3');
    expect(formatActionToken('강공(광역관측)', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('□꾹(광역관측)');
    expect(formatActionToken('점프×3', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('×(3)');
    expect(formatActionToken('회피', 'keybind', DEFAULT_KEY_BINDINGS, 'dualsense', DEFAULT_DUALSENSE_BINDINGS)).toBe('R1');
  });
});
