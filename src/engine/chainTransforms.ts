import type { CyclePhase, SpecBadge } from '../types/domain';

export interface ChainStepTransformResult {
  actions: string[];
  estimatedSec: number;
  note: string;
  shortcutApplied?: string;
}

/**
 * 원문(나무위키 공명 체인 / 이잘키표)에서 검증된 공명 체인별 운용·사이클 배지를 반환한다.
 */
export function getChainSpecBadges(
  resonatorName: string,
  sequence: number,
): SpecBadge[] {
  const badges: SpecBadge[] = [];
  if (sequence <= 0) return badges;

  switch (resonatorName) {
    case '파수인':
      if (sequence >= 1) {
        badges.push({
          tone: 'boost',
          label: 'S1 영역 +10초·미소멸',
          detail: '별의 영역 범위 +150%, 지속시간 +10초, 변주 [통찰] 발동 후 영역 유지',
        });
      }
      if (sequence >= 3) {
        badges.push({
          tone: 'boost',
          label: 'S3 해방 협주 +20pt (단축)',
          detail: '공명 해방 발동 시 협주 에너지 20pt 추가 회복(25초 쿨) → 평타 수급 생략',
        });
      }
      break;

    case '모니에':
      if (sequence >= 1) {
        badges.push({
          tone: 'boost',
          label: 'S1 간섭 표기 +150%',
          detail: '광역 관측 경직저항 + 간섭 표기 지속시간 150% 연장 (명함 8초 딜 압축 완화)',
        });
      }
      if (sequence >= 3) {
        badges.push({
          tone: 'boost',
          label: 'S3 E 협주+25·에너지 즉만충',
          detail: 'E(분산 배열) 시 협주 +25pt & 상대 운동 에너지 100pt 즉시 충전(25초 쿨)',
        });
      }
      break;

    case '카를로타':
      if (sequence >= 1) {
        badges.push({
          tone: 'boost',
          label: 'S1 영민 즉만충 (마무리 EE 생략)',
          detail: '변주→EE만으로 영민 120pt가 가득 차 마무리 EE(30pt 확보) 단계를 생략 가능',
        });
      }
      break;

    case '에이메스':
      if (sequence >= 1) {
        badges.push({
          tone: 'boost',
          label: 'S1 진입 평꾹→평2 단축',
          detail: '1돌 활성화 시 변주 이후 평2→E→평3 대신 평꾹→평2→R1로 1차 해방 진입 단축',
        });
      }
      break;

    case '로코코':
      if (sequence >= 1) {
        badges.push({
          tone: 'boost',
          label: 'S1 E 상상력+200 (평4 생략)',
          detail: '1돌 시 E만으로 상상력 200pt가 차 평4 수급 단계를 생략하고 낙공×3 직행 가능',
        });
      }
      break;

    case '수수':
      if (sequence >= 1) {
        badges.push({
          tone: 'boost',
          label: 'S1 불꽃/이상 공증 해금',
          detail: '자체 불꽃 소모가 없는 메인딜(에이메스 불꽃 등)도 공격력 버프 적용 가능',
        });
      }
      if (sequence >= 3) {
        badges.push({
          tone: 'boost',
          label: 'S3 E→평4 협주+20·수급 단축',
          detail: 'E 후 평4 발동 시 협주 +20pt 및 꽃향기의 편지 +350pt 즉시 회복(25초 쿨)',
        });
      }
      break;

    case '릴리':
      if (sequence >= 2) {
        badges.push({
          tone: 'boost',
          label: 'S2 합일 크리/크피 버프',
          detail: '요람의 레퀴엠 중 파티 변주 시 꿈내음 스택당 크확 +2%·크피 +6% 추가',
        });
      }
      if (sequence >= 3) {
        badges.push({
          tone: 'boost',
          label: 'S3 게이지+170·해방 협주+10',
          detail: '전투 진입/변주 시 게이지 +170pt 추가, 해방 시 협주 +10pt 회복 → 예열 생략',
        });
      }
      break;

    case '플로로':
      if (sequence >= 1) {
        badges.push({
          tone: 'boost',
          label: 'S1 오프닝 평타 단축',
          detail: '첫 사이클(오프닝) 평타 3~4타 생략 및 강화 평/스킬 배율 상승',
        });
      }
      break;

    case '카멜리아':
      if (sequence >= 6) {
        badges.push({
          tone: 'boost',
          label: 'S6 시들지 않는 꽃 추가',
          detail: '일순의 꽃 발동 후 15초 내 협주 만충 시 강화 스킬 [시들지 않는 꽃] 1회 추가',
        });
      }
      break;

    case '젠니':
      if (sequence >= 6) {
        badges.push({
          tone: 'boost',
          label: 'S6 불빛 +70pt 연장·공효 완화',
          detail: '화염 형태 중 불빛 70pt 이하 시 즉시 70pt 회복 → 해방 콤보 연장 및 공효 완화',
        });
      }
      break;

    case '금희':
      if (sequence >= 2) {
        badges.push({
          tone: 'boost',
          label: 'S2 비전투 봄의 빛 50pt',
          detail: '비전투 4초 초과 시 봄의 빛 50pt 즉시 충전 → 오프닝 예열 단축',
        });
      }
      break;

    case '린네':
      if (sequence >= 2) {
        badges.push({
          tone: 'boost',
          label: 'S2 비전투 스펙트럼 120pt',
          detail: '비전투 2초 초과 시 스펙트럼 120pt 즉시 충전 → 오프닝 평/E 예열 생략',
        });
      }
      break;

    case '시그리카':
      if (sequence >= 2) {
        badges.push({
          tone: 'boost',
          label: 'S2 비전투 집중 즉획득',
          detail: '비전투 4초 초과 시 집중 즉시 획득 → 오프닝 진입 단축',
        });
      }
      break;
  }

  return badges;
}

/**
 * 공명 체인(돌파)에 따라 실제 오버레이 액션키 배치·예상 시간·메모를 자동 변환한다.
 */
export function applyChainStepTransform(params: {
  resonatorName: string;
  sequence: number;
  phase: CyclePhase;
  actions: string[];
  estimatedSec: number;
  note: string;
}): ChainStepTransformResult {
  const { resonatorName, sequence, phase, note } = params;
  let actions = [...params.actions];
  let estimatedSec = params.estimatedSec;
  let nextNote = note;
  let shortcutApplied: string | undefined;

  if (sequence <= 0) {
    return { actions, estimatedSec, note: nextNote };
  }

  // 1) 카를로타 S1: 변주→EE만으로 영민 120pt 즉만충 → 마무리 EE(영민 30pt 확보) 및 구 평타 수급 생략
  if (resonatorName === '카를로타' && sequence >= 1) {
    const filtered = actions.filter(
      (a) =>
        !a.includes('평/강공') &&
        !a.includes('회로 만충') &&
        !a.includes('영민 30pt'),
    );
    if (filtered.length !== actions.length) {
      actions = filtered.map((a) => (a === 'EE' ? 'EE(S1 즉만충)' : a));
      estimatedSec = Math.max(4, Number((estimatedSec - 1.5).toFixed(1)));
      nextNote = `[S1 압축] 변주→EE만으로 영민 120pt 만충(마무리 EE 생략) · ${nextNote}`;
      shortcutApplied = '카를로타 S1 (마무리 EE 생략)';
    }
  }

  // 1-2) 에이메스 S1: 변주 후 평2→E→평3 대신 평꾹→평2→R1로 진입 단축
  if (resonatorName === '에이메스' && sequence >= 1) {
    const r1Idx = actions.indexOf('R1');
    if (r1Idx >= 3 && actions[1] === '평2' && actions[2] === 'E') {
      actions = [
        actions[0],
        '평꾹(S1 단축)',
        '평2',
        ...actions.slice(r1Idx),
      ];
      estimatedSec = Math.max(6, Number((estimatedSec - 1.5).toFixed(1)));
      nextNote = `[S1 단축] 변주→평꾹→평2→R1로 1차 해방 진입 압축 · ${nextNote}`;
      shortcutApplied = '에이메스 S1 (진입 평꾹→평2 단축)';
    }
  }

  // 1-3) 로코코 S1: E 시 상상력 +200pt → 평4 생략
  if (resonatorName === '로코코' && sequence >= 1) {
    const withoutP4 = actions.filter((a) => a !== '평4');
    if (withoutP4.length !== actions.length) {
      actions = withoutP4.map((a) => (a === 'E' ? 'E(S1 상상력+200)' : a));
      estimatedSec = Math.max(3.5, Number((estimatedSec - 1.2).toFixed(1)));
      nextNote = `[S1 단축] E 상상력+200으로 평4 생략 · ${nextNote}`;
      shortcutApplied = '로코코 S1 (평4 생략)';
    }
  }

  // 2) 파수인 S3: 해방 시 협주 +20pt 추가 → 평4 수급 생략
  if (resonatorName === '파수인' && sequence >= 3) {
    const withoutNormal = actions.filter((a) => a !== '평4');
    actions = withoutNormal.map((a) => (a === 'R' ? 'R(S3 협주+20)' : a));
    estimatedSec = Math.max(2.5, Number((estimatedSec - 1.5).toFixed(1)));
    nextNote = `[S3 고속] 해방 협주+20pt로 평타 수급 단축 · ${nextNote}`;
    shortcutApplied = '파수인 S3 (평4 생략 · 고속 교대)';
  }

  // 3) 모니에 S3: E 발동 시 협주+25 & 상대 운동 에너지 100pt 즉만충
  if (resonatorName === '모니에' && sequence >= 3) {
    actions = actions.map((a) => (a === 'E' ? 'E(S3 협주+25·만충)' : a));
    estimatedSec = Math.max(2.5, Number((estimatedSec - 1.0).toFixed(1)));
    nextNote = `[S3 고속] E 즉시 협주+25·에너지 만충 · ${nextNote}`;
    shortcutApplied = '모니에 S3 (E 에너지 즉만충)';
  }

  // 4) 수수 S3: E→평4 시 협주+20 & 게이지+350 회복
  if (resonatorName === '수수' && sequence >= 3) {
    actions = actions.map((a) =>
      a === '평/회로' || a === '평4' ? '평4(S3 협주+20)' : a,
    );
    estimatedSec = Math.max(3.0, Number((estimatedSec - 1.0).toFixed(1)));
    nextNote = `[S3 단축] E→평4 협주+20·게이지+350 즉시 회복 · ${nextNote}`;
    shortcutApplied = '수수 S3 (E→평4 고속 수급)';
  }

  // 5) 릴리 S3: 전투 진입/변주 게이지 +170pt & 해방 협주 +10pt → 평/E 예열 생략
  if (resonatorName === '릴리' && sequence >= 3) {
    actions = actions
      .filter((a) => a !== '평/E')
      .map((a) => (a.startsWith('R(') || a === 'R' ? 'R(S3 협주+10)' : a));
    estimatedSec = Math.max(2.5, Number((estimatedSec - 1.2).toFixed(1)));
    nextNote = `[S3 단축] 변주/진입 게이지+170(평/E 생략) · 해방 협주+10 · ${nextNote}`;
    shortcutApplied = '릴리 S3 (평/E 예열 생략)';
  }

  // 6) 플로로 S1 (오프닝 전용): 첫 사이클 평타 3~4타 생략
  if (resonatorName === '플로로' && sequence >= 1 && phase === 'opening') {
    const pruned = actions.filter((a) => a !== '평(1)' && a !== '평(2)');
    if (pruned.length !== actions.length) {
      actions = pruned.map((a) =>
        a === 'E(3)E(4)' ? 'E(3)E(4)(S1 단축)' : a,
      );
      estimatedSec = Math.max(5.0, Number((estimatedSec - 2.0).toFixed(1)));
      nextNote = `[S1 오프닝 단축] 첫 사이클 평타 3~4타 생략 · ${nextNote}`;
      shortcutApplied = '플로로 S1 (오프닝 평타 단축)';
    }
  }

  // 7) 카멜리아 S6: 일순의 꽃 이후 추가 강화 스킬 [시들지 않는 꽃] 1회 추가
  if (resonatorName === '카멜리아' && sequence >= 6) {
    if (!actions.some((a) => a.includes('시들지 않는 꽃'))) {
      const outroIdx = actions.findIndex((a) => a.startsWith('반주'));
      const insertAt = outroIdx >= 0 ? outroIdx : actions.length;
      actions.splice(insertAt, 0, '강E(S6 시들지 않는 꽃)');
      estimatedSec = Number((estimatedSec + 1.5).toFixed(1));
      nextNote = `[S6 확장] 일순의 꽃 후 시들지 않는 꽃 추가 발동 · ${nextNote}`;
      shortcutApplied = '카멜리아 S6 (시들지 않는 꽃 추가)';
    }
  }

  // 8) 젠니 S6: 화염 형태 중 불빛 +70pt 즉시 회복 → 해방 콤보 연장
  if (resonatorName === '젠니' && sequence >= 6) {
    const hasZaniCombo = actions.some((a) => a.includes('평 연타'));
    if (hasZaniCombo) {
      actions = actions.map((a) =>
        a.includes('평 연타') ? '평 연타(S6 불빛+70 연장)' : a,
      );
    } else {
      const outroIdx = actions.findIndex((a) => a.startsWith('반주'));
      const insertAt = outroIdx >= 0 ? outroIdx : actions.length;
      actions.splice(insertAt, 0, '강공 추가(S6 불빛+70)');
    }
    estimatedSec = Number((estimatedSec + 2.0).toFixed(1));
    nextNote = `[S6 연장] 불빛 70pt 추가 회복으로 해방 콤보 연장(공효 완화) · ${nextNote}`;
    shortcutApplied = '젠니 S6 (불빛+70 콤보 연장)';
  }

  // 9) 오프닝(1사이클) 비전투 게이지 즉만충 S2 군: 린네 / 금희 / 시그리카
  if (phase === 'opening' && sequence >= 2) {
    if (resonatorName === '린네') {
      const hasWarmup = actions.some((a) => a.includes('스펙트럼 120'));
      if (hasWarmup) {
        actions = actions.filter((a) => !a.includes('스펙트럼 120'));
        actions = actions.map((a) =>
          a.includes('평꾹') ? '평꾹(S2 스펙트럼 만충)' : a,
        );
        estimatedSec = Math.max(3.5, Number((estimatedSec - 1.5).toFixed(1)));
        nextNote = `[S2 오프닝 단축] 비전투 스펙트럼 120pt 즉만충(평/E 생략) · ${nextNote}`;
        shortcutApplied = '린네 S2 (오프닝 스펙트럼 즉만충)';
      }
    } else if (resonatorName === '금희') {
      if (actions.some((a) => a.includes('평4 연계'))) {
        actions = actions.map((a) =>
          a.includes('평4 연계') ? '평2(S2 봄의 빛 50pt)' : a,
        );
        estimatedSec = Math.max(5.0, Number((estimatedSec - 1.5).toFixed(1)));
        nextNote = `[S2 오프닝 단축] 비전투 봄의 빛 50pt 충전 · ${nextNote}`;
        shortcutApplied = '금희 S2 (오프닝 예열 단축)';
      }
    } else if (resonatorName === '시그리카') {
      actions = actions.map((a, idx) =>
        idx === 1 && a === 'E' ? 'E(S2 집중 만충)' : a,
      );
      estimatedSec = Math.max(6.0, Number((estimatedSec - 1.0).toFixed(1)));
      nextNote = `[S2 오프닝 단축] 비전투 집중 즉획득 · ${nextNote}`;
      shortcutApplied = '시그리카 S2 (오프닝 집중 즉획득)';
    }
  }

  return {
    actions,
    estimatedSec,
    note: nextNote,
    shortcutApplied,
  };
}
