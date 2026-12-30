import resonatorsRaw from './resonators.json';
import weaponsRaw from './weapons.json';
import echoSetsRaw from './echo_sets.json';
import partiesRaw from './parties.json';
import rotationsRaw from './rotations.json';
import combatStatsRaw from './combat_stats.json';
import type {
  CombatStatProfile,
  EchoSet,
  ElementType,
  PartyPreset,
  Resonator,
  RotationsDatabase,
  Weapon,
  WeaponType,
} from '../types/domain';

/** 1.0 → 4.0 실제 출시 순서 (숫자가 클수록 최신 공명자) */
const RELEASE_CHRONOLOGICAL: string[] = [
  '양양',
  '치샤',
  '벨리나',
  '방랑자·회절',
  '산화',
  '도기',
  '설지',
  '앙코',
  '단근',
  '알토',
  '기염',
  '모르테피',
  '카카루',
  '음림',
  '능양',
  '연무',
  '방랑자·인멸',
  '감심',
  '금희',
  '장리',
  '절지',
  '상리요',
  '유호',
  '파수인',
  '루미',
  '카멜리아',
  '카를로타',
  '로코코',
  '페비',
  '브렌트',
  '방랑자·기류',
  '칸타렐라',
  '젠니',
  '샤콘',
  '카르티시아',
  '루파',
  '플로로',
  '아우구스타',
  '유노',
  '갈브레나',
  '구원',
  '복링',
  '치사',
  '린네',
  '모니에',
  '루크·헤르센',
  '에이메스',
  '시그리카',
  '데니아',
  '레베카',
  '루실라',
  '루시',
  '히유키',
  '방랑자·전도',
  '양양·현령',
  '수수',
  '청초',
  '여우의 별자리',
  '경연',
  '쇄명',
  '릴리',
  '루시엘',
  '안나',
];

export const RELEASE_ORDER_BY_NAME: Record<string, number> = Object.fromEntries(
  RELEASE_CHRONOLOGICAL.map((name, idx) => [name, idx + 1]),
);

export function getResonatorReleaseOrder(name: string): number {
  return RELEASE_ORDER_BY_NAME[name] ?? 0;
}

export function getPartyReleaseScore(members: string[]): { maxOrder: number; avgOrder: number } {
  if (members.length === 0) return { maxOrder: 0, avgOrder: 0 };
  const orders = members.map(getResonatorReleaseOrder);
  const maxOrder = Math.max(...orders);
  const avgOrder = orders.reduce((sum, v) => sum + v, 0) / orders.length;
  return { maxOrder, avgOrder };
}

export const RESONATORS: Resonator[] = [...(resonatorsRaw as unknown as Resonator[])].sort(
  (a, b) => getResonatorReleaseOrder(b.name) - getResonatorReleaseOrder(a.name),
);
export const WEAPONS: Weapon[] = weaponsRaw as unknown as Weapon[];
export const ECHO_SETS: EchoSet[] = echoSetsRaw as unknown as EchoSet[];
export const PARTIES: PartyPreset[] = partiesRaw as unknown as PartyPreset[];
export const ROTATIONS_DB: RotationsDatabase = rotationsRaw as unknown as RotationsDatabase;
export const COMBAT_STATS_BY_NAME: Record<string, CombatStatProfile> =
  combatStatsRaw as unknown as Record<string, CombatStatProfile>;

export const RESONATOR_BY_NAME: Record<string, Resonator> = Object.fromEntries(
  RESONATORS.map((r) => [r.name, r]),
);

export const WEAPON_BY_NAME: Record<string, Weapon> = Object.fromEntries(
  WEAPONS.map((w) => [w.name, w]),
);

export const WEAPONS_BY_TYPE: Record<WeaponType, Weapon[]> = {
  직검: WEAPONS.filter((w) => w.weaponType === '직검'),
  대검: WEAPONS.filter((w) => w.weaponType === '대검'),
  권총: WEAPONS.filter((w) => w.weaponType === '권총'),
  권갑: WEAPONS.filter((w) => w.weaponType === '권갑'),
  증폭기: WEAPONS.filter((w) => w.weaponType === '증폭기'),
};

export const ELEMENT_ORDER: ElementType[] = ['기류', '용융', '응결', '전도', '인멸', '회절'];

export const ELEMENT_META: Record<
  ElementType,
  { color: string; bg: string; border: string; badge: string; en: string }
> = {
  기류: {
    color: '#34D399',
    bg: 'rgba(52, 211, 153, 0.14)',
    border: 'rgba(52, 211, 153, 0.45)',
    badge: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/40',
    en: 'Aero',
  },
  용융: {
    color: '#FB7185',
    bg: 'rgba(251, 113, 133, 0.14)',
    border: 'rgba(251, 113, 133, 0.45)',
    badge: 'text-rose-300 bg-rose-500/15 border-rose-400/40',
    en: 'Fusion',
  },
  응결: {
    color: '#38BDF8',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.45)',
    badge: 'text-sky-300 bg-sky-500/15 border-sky-400/40',
    en: 'Glacio',
  },
  전도: {
    color: '#A78BFA',
    bg: 'rgba(167, 139, 250, 0.14)',
    border: 'rgba(167, 139, 250, 0.45)',
    badge: 'text-violet-300 bg-violet-500/15 border-violet-400/40',
    en: 'Electro',
  },
  인멸: {
    color: '#E879F9',
    bg: 'rgba(232, 121, 249, 0.14)',
    border: 'rgba(232, 121, 249, 0.45)',
    badge: 'text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-400/40',
    en: 'Havoc',
  },
  회절: {
    color: '#FACC15',
    bg: 'rgba(250, 204, 21, 0.14)',
    border: 'rgba(250, 204, 21, 0.45)',
    badge: 'text-amber-300 bg-amber-500/15 border-amber-400/40',
    en: 'Spectro',
  },
};

/** 에코 세트별 대표/추천 메인 에코 (이잘키표 및 echo_sets.json 확인 기준) */
export const RECOMMENDED_MAIN_ECHO_BY_SET: Record<string, string> = {
  '찬란한 광휘': '돌아갈 곳이 없는 오류',
  '떠오르는 구름': '음험한 백로',
  '빛을 쫓는 별의 고리': '리액터 허스크',
  '긴 여정을 떠나는 별': '시길룸',
  '욕망의 핏빛 가시관': '폴레모스',
  '영광이 깃든 바람': '플뢰르 드 리스',
  '불타는 깃털을 펼친 사냥꾼의 그림자': '코로사우루스',
  '소리 없이 내려앉은 기도의 눈': '글로모스',
  '마음을 엮은 꿈의 그림자': '보이드 모스',
  '내려앉은 깃털의 노래': '봉정계유',
  '꿈으로 세상을 비추는 마음': '절식백',
  '추억에 붉게 물든 꽃': '해형살',
  '악을 씻어내는 마음': '하늘의 기관 인형·겁살',
  '황천길을 밝히는 등불': '만와뢰·잔해',
  '흐르는 금빛 속 진리의 답': '트윈 노바·블레이드',
  '뒤틀린 피안의 꿈': '악몽 · 헤카테',
  '영광의 칼날로 만들어진 왕관': '거짓의 신왕',
  '만물의 숨결에 비롯된 울림': '공명의 메아리 · 펜리코',
  '운명을 붕괴시키는 현': '공명의 메아리 · 명식 · 레비아탄',
  '꿈을 깨뜨리는 망령의 악몽': '공명의 메아리 · 악몽 아담 · 스매셔',
  '빛을 삼키는 해': '무망자',
  '빛나는 별': '애곡하는 아익스',
  '스쳐가는 바람': '폭주의 고릴라',
  '울려퍼지는 뇌음': '천둥의 비늘',
  '야밤의 서리': '반디의 군세',
  '솟구치는 용암': '악몽 · 지옥불 기사',
  '하늘의 합주곡': '구름 바다 요정',
  '어둠의 장막': '페이 이그니스',
  '끝없는 하늘': '라 과디어',
};

export const SPECIAL_MAIN_ECHOES = [
  '없음 / 일반',
  '돌아갈 곳이 없는 오류',
  '타종 거북이',
  '리액터 허스크',
  '시길룸',
  '폴레모스',
  '플뢰르 드 리스',
  '코로사우루스',
  '글로모스',
  '보이드 모스',
  '봉정계유',
  '절식백',
  '해형살',
  '하늘의 기관 인형·겁살',
  '만와뢰·잔해',
  '트윈 노바·블레이드',
  '음험한 백로',
  '탄식의 고룡',
  '헤카테',
  '악몽 · 헤카테',
  '거짓의 신왕',
  '공명의 메아리 · 펜리코',
  '공명의 메아리 · 명식 · 레비아탄',
  '공명의 메아리 · 악몽 아담 · 스매셔',
  '무망자',
  '악몽 · 크라운리스',
  '애곡하는 아익스',
  '폭주의 고릴라',
  '악몽 · 폭주의 고릴라',
  '천둥의 비늘',
  '악몽 · 천둥의 비늘',
  '악몽 · 뇌운의 비늘',
  '반디의 군세',
  '악몽 · 지옥불 기사',
  '구름 바다 요정',
  '페이 이그니스',
  '라 과디어',
];
