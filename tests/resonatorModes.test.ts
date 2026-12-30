import { describe, expect, it } from 'vitest';
import {
  formatResonatorWithMode,
  getResonatorModeLabel,
} from '../src/engine/resonatorModes';

describe('이중모드 공명자 괄호 모드 표기 검증', () => {
  it('파티 아키타입에 따라 에이메스·안나·데니아·루실라·여우의 별자리·린네·페비의 모드를 정확히 표기한다', () => {
    expect(formatResonatorWithMode('에이메스', '조화 파동', 1)).toBe('에이메스 (파동)');
    expect(formatResonatorWithMode('에이메스', '불꽃', 1)).toBe('에이메스 (불꽃)');
    expect(formatResonatorWithMode('데니아', '불꽃', 2)).toBe('데니아 (불꽃)');
    expect(formatResonatorWithMode('데니아', '조화 밀집', 2)).toBe('데니아 (밀집)');
    expect(formatResonatorWithMode('안나', '조화 파동', 2)).toBe('안나 (파동)');
    expect(formatResonatorWithMode('안나', '일반 공격', 2)).toBe('안나 (유지)');
    expect(formatResonatorWithMode('루실라', '에코', 2)).toBe('루실라 (에코)');
    expect(formatResonatorWithMode('루실라', '서리', 2)).toBe('루실라 (서리)');
    expect(formatResonatorWithMode('여우의 별자리', '합일', 1)).toBe('여우의 별자리 (합일)');
    expect(formatResonatorWithMode('여우의 별자리', '전자', 1)).toBe('여우의 별자리 (전자)');
    expect(formatResonatorWithMode('린네', '조화 파동', 2)).toBe('린네 (파동)');
    expect(formatResonatorWithMode('린네', '조화 밀집', 2)).toBe('린네 (밀집)');
    expect(formatResonatorWithMode('페비', '광학', 2)).toBe('페비 (고해)');
    expect(formatResonatorWithMode('페비', '광학', 1)).toBe('페비 (사죄)');
  });

  it('단일 모드 공명자는 괄호 없이 원명 그대로 반환한다', () => {
    expect(getResonatorModeLabel('시그리카', '에코', 1)).toBeNull();
    expect(formatResonatorWithMode('파수인', '조화 파동', 3)).toBe('파수인');
  });
});
