/**
 * 원문(resonators.json / parties.json)에서 확인된 이중모드 공명자 모드 판별기.
 * 확인되지 않은 공명자는 추측하지 않고 null을 반환한다.
 */
export function getResonatorModeLabel(
  resonatorName: string,
  archetype?: string,
  slot?: 1 | 2 | 3,
): string | null {
  const arch = (archetype ?? '').trim();

  switch (resonatorName) {
    case '에이메스':
      if (arch.includes('불꽃')) return '불꽃';
      if (arch.includes('조화')) return '파동';
      return null;

    case '데니아':
      if (arch.includes('불꽃')) return '불꽃';
      if (arch.includes('밀집') || arch.includes('조화')) return '밀집';
      return null;

    case '안나':
      if (arch.includes('조화 파동') || arch === '조화도') return '파동';
      if (arch.includes('일반') || arch.includes('조화 유지')) return '유지';
      return null;

    case '루실라':
      if (arch.includes('서리')) return '서리';
      if (arch.includes('에코')) return '에코';
      return null;

    case '여우의 별자리':
      if (arch.includes('합일')) return '합일';
      if (arch.includes('전자')) return '전자';
      return null;

    case '린네':
      if (arch.includes('조화 파동') || arch === '조화도') return '파동';
      if (arch.includes('밀집')) return '밀집';
      return null;

    case '페비':
      if (arch.includes('광학')) return slot === 1 ? '사죄' : '고해';
      return null;

    default:
      return null;
  }
}

export function formatResonatorWithMode(
  resonatorName: string,
  archetype?: string,
  slot?: 1 | 2 | 3,
): string {
  const mode = getResonatorModeLabel(resonatorName, archetype, slot);
  return mode ? `${resonatorName} (${mode})` : resonatorName;
}
