import { ECHO_SETS, SPECIAL_MAIN_ECHOES } from '../data';
import type { EchoOcrStats } from '../types/domain';

export interface OcrLineInput {
  text: string;
  x?: number;
  y?: number;
}

export interface EchoOcrParseResult {
  stats: EchoOcrStats;
  matchedFields: string[];
  rawText: string;
}

export function createEmptyEchoOcrStats(): EchoOcrStats {
  return {
    hp: 0,
    atk: 0,
    def: 0,
    erPct: 0,
    critRatePct: 0,
    critDmgPct: 0,
    elementDmgPct: 0,
    basicDmgPct: 0,
    heavyDmgPct: 0,
    skillDmgPct: 0,
    libDmgPct: 0,
    echoDmgPct: 0,
  };
}

type NumericStatKey =
  | 'hp'
  | 'atk'
  | 'def'
  | 'erPct'
  | 'critRatePct'
  | 'critDmgPct'
  | 'elementDmgPct'
  | 'basicDmgPct'
  | 'heavyDmgPct'
  | 'skillDmgPct'
  | 'libDmgPct'
  | 'echoDmgPct';

const CORE_STAT_ORDER: readonly NumericStatKey[] = [
  'hp',
  'atk',
  'def',
  'erPct',
  'critRatePct',
  'critDmgPct',
];

const SKILL_BONUS_ORDER: readonly NumericStatKey[] = [
  'skillDmgPct',
  'basicDmgPct',
  'heavyDmgPct',
  'libDmgPct',
];

const NUMERIC_STAT_KEYS: readonly NumericStatKey[] = [
  'hp',
  'atk',
  'def',
  'erPct',
  'critRatePct',
  'critDmgPct',
  'elementDmgPct',
  'basicDmgPct',
  'heavyDmgPct',
  'skillDmgPct',
  'libDmgPct',
  'echoDmgPct',
];

/**
 * 기존 에코 스탯 위에 새로 OCR로 인식된 항목(matchedFields)만 누적 병합한다.
 * 두 장 이상의 캡처(기본 에코 탭 + ••• 상세 피해 보너스)를 연속 입력할 때
 * 중복되지 않은 기존 항목이 0으로 초기화되지 않도록 보장한다.
 */
export function mergeEchoOcrStats(
  prev: EchoOcrStats,
  parsed: EchoOcrParseResult,
): EchoOcrStats {
  const matchedSet = new Set(parsed.matchedFields);
  const next: EchoOcrStats = { ...prev };

  for (const key of NUMERIC_STAT_KEYS) {
    if (matchedSet.has(key)) {
      next[key] = parsed.stats[key];
    }
  }
  if (matchedSet.has('detectedEchoSet') && parsed.stats.detectedEchoSet) {
    next.detectedEchoSet = parsed.stats.detectedEchoSet;
  }
  if (matchedSet.has('detectedMainEcho') && parsed.stats.detectedMainEcho) {
    next.detectedMainEcho = parsed.stats.detectedMainEcho;
  }
  next.capturedAt = parsed.stats.capturedAt ?? new Date().toISOString();
  return next;
}

function isCorePctKey(key: NumericStatKey): boolean {
  return key.endsWith('Pct');
}

function isSectionBoundaryLine(rawLine: string): boolean {
  const compact = rawLine.replace(/\s+/g, '');
  return /에코어빌리티|화음이펙트|화음이멕트|화음이팩트/.test(compact);
}

function isLikelyDescriptionSentence(rawLine: string): boolean {
  const compact = rawLine.replace(/\s+/g, '');
  if (compact.length >= 22) return true;
  return /증가|감소|회복|무시|파티|캐릭터|피해를|입힌다|입인다|장착|변신|소환|된다|한다|치료|발동|효과가/.test(
    compact,
  );
}

function detectLabelKey(rawLine: string): NumericStatKey | null {
  if (isLikelyDescriptionSentence(rawLine)) return null;
  const compact = rawLine.replace(/\s+/g, '');
  if (/크리티컬피해|크리피해|치명타피해|크리티결피해|크리티컬피애/.test(compact)) {
    return 'critDmgPct';
  }
  if (/크리티컬|크리확률|치명타|크리티결/.test(compact)) return 'critRatePct';
  if (/공명효율|공명요율|공명호율|공명휴율/.test(compact)) return 'erPct';
  if (/일반공격피해/.test(compact)) return 'basicDmgPct';
  if (/강공격피해/.test(compact)) return 'heavyDmgPct';
  if (/공명스킬피해|스킬피해보너스|^길피해보너스$/.test(compact)) return 'skillDmgPct';
  if (/공명해방피해|해방피해보너스/.test(compact)) return 'libDmgPct';
  if (/에코어빌리티피해|에코피해/.test(compact)) return 'echoDmgPct';
  if (/(용융|응결|기류|전도|인멸|회절)피해/.test(compact)) return 'elementDmgPct';
  if (/공격력|공격럭|공격녁|공격먹|공격릭|공격벽|공격랙/.test(compact)) return 'atk';
  if (/방어력|방어럭|방어녁|방어릭/.test(compact)) return 'def';
  if (/(^|[^A-Za-z])H\s*P([^A-Za-z]|$)/i.test(rawLine)) {
    return 'hp';
  }
  return null;
}

function extractStandaloneNumber(rawLine: string): { value: number; isPct: boolean } | null {
  const trimmed = rawLine.trim().replace(/[·•]+$/g, '').trim();
  const m = trimmed.match(/^[+]?(\d[\d,\s]*(?:\.\d+)?)\s*(%)?\.?$/);
  if (!m) return null;
  const cleaned = m[1].replace(/[,\s]/g, '');
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const val = Number(cleaned);
  if (!Number.isFinite(val)) return null;
  return { value: val, isPct: Boolean(m[2]) };
}

function extractTrailingNumber(rawLine: string): { value: number; isPct: boolean } | null {
  const m = rawLine.trim().match(/(\d[\d,]*(?:\.\d+)?)\s*(%)?\s*$/);
  if (!m) return null;
  const val = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(val)) return null;
  return { value: val, isPct: Boolean(m[2]) };
}

function detectEchoSet(fullCompactText: string): string | undefined {
  for (const es of ECHO_SETS) {
    const target = es.name.replace(/\s+/g, '');
    if (fullCompactText.includes(target)) {
      return es.name;
    }
  }
  return undefined;
}

function detectMainEcho(lines: OcrLineInput[]): string | undefined {
  const fullText = lines.map((l) => l.text).join('\n');
  const fullCompact = fullText.replace(/\s+/g, '');

  // 1) Check known special main echoes first
  for (const me of SPECIAL_MAIN_ECHOES) {
    if (me === '없음 / 일반') continue;
    if (fullCompact.includes(me.replace(/\s+/g, ''))) {
      return me;
    }
  }

  // 2) Parse "[에코이름]으로/로 변신한 후" or "[에코이름]을/를 소환" pattern from 에코 어빌리티 section
  const m = fullText.match(/([가-힣A-Za-z0-9·\s]{2,18}?)(?:으로|로)\s*변신한\s*후/);
  if (m && m[1]) {
    const candidate = m[1].replace(/^.*?에코\s*어빌리티\s*/, '').trim();
    if (candidate.length >= 2 && candidate.length <= 20) {
      return candidate;
    }
  }
  const m2 = fullText.match(/([가-힣A-Za-z0-9·\s]{2,18}?)(?:을|를)\s*소환/);
  if (m2 && m2[1]) {
    const candidate = m2[1].replace(/^.*?에코\s*어빌리티\s*/, '').trim();
    if (candidate.length >= 2 && candidate.length <= 20) {
      return candidate;
    }
  }
  return undefined;
}

interface ValueRow {
  value: number;
  isPct: boolean;
  x?: number;
  y?: number;
  idx: number;
  used: boolean;
}

interface LabelRow {
  key: NumericStatKey;
  x?: number;
  y?: number;
  idx: number;
}

/**
 * Find the dominant right-side stat value column when X coordinates exist
 * so stray icons on the left sidebar (e.g. "6") never pollute stat matching.
 */
function selectStatValueColumn(values: ValueRow[], minLabelX: number | null): ValueRow[] {
  const withX = values.filter((v) => typeof v.x === 'number');
  if (withX.length === 0) return values;

  const rightOfLabels =
    minLabelX !== null ? withX.filter((v) => (v.x as number) > minLabelX + 20) : withX;
  const pool = rightOfLabels.length >= 3 ? rightOfLabels : withX;

  // Group values whose X positions are within 140px of each other (right-aligned column)
  let bestCluster: ValueRow[] = pool;
  let bestScore = -1;
  for (const anchor of pool) {
    const ax = anchor.x as number;
    const cluster = pool.filter((v) => Math.abs((v.x as number) - ax) <= 140);
    // Prefer larger clusters and further right X when tied
    const score = cluster.length * 10000 + ax;
    if (score > bestScore) {
      bestScore = score;
      bestCluster = cluster;
    }
  }
  return bestCluster.sort((a, b) => (a.y ?? a.idx) - (b.y ?? b.idx));
}

function estimateRowStep(rows: Array<{ y?: number }>): number {
  const ys = rows
    .map((r) => r.y)
    .filter((y): y is number => typeof y === 'number')
    .sort((a, b) => a - b);
  const diffs: number[] = [];
  for (let i = 1; i < ys.length; i++) {
    const d = ys[i] - ys[i - 1];
    if (d >= 16 && d <= 240) diffs.push(d);
  }
  if (diffs.length === 0) return 48;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

/**
 * Windows 내장 OCR(또는 텍스트 줄 배열)에서 명조 [에코] 탭의 합산 스탯·메인 에코·에코 세트를 추출한다.
 * - 같은 줄에 라벨+숫자가 붙어있는 경우,
 * - Y 좌표가 같은 좌/우 컬럼으로 분리된 경우(WinRT OCR 기본 패턴),
 * - 아이콘 때문에 공격력/크리티컬 라벨이 누락·오인식된 경우(6행 고정 그리드 보간),
 * - 좌표 없이 순수 텍스트 줄만 있는 경우 모두 대응한다.
 */
export function parseEchoOcrLines(lines: OcrLineInput[]): EchoOcrParseResult {
  const stats = createEmptyEchoOcrStats();
  const matched = new Set<string>();
  const rawText = lines.map((l) => l.text).join('\n');

  // Determine the Y ceiling of the stat box (strictly above 에코 어빌리티 / 화음 이펙트)
  const boundaryYs = lines
    .filter((l) => isSectionBoundaryLine(l.text) && typeof l.y === 'number')
    .map((l) => l.y as number);
  const statSectionMaxY = boundaryYs.length > 0 ? Math.min(...boundaryYs) - 8 : null;

  const labelRows: LabelRow[] = [];
  const allValueRows: ValueRow[] = [];
  const matchedCoreY = new Map<number, number>(); // core index (0..5) -> matched Y
  const matchedSkillY = new Map<number, number>(); // skill bonus index (0..3) -> matched Y

  lines.forEach((line, idx) => {
    if (statSectionMaxY !== null && typeof line.y === 'number' && line.y >= statSectionMaxY) {
      return;
    }

    const key = detectLabelKey(line.text);
    const standalone = extractStandaloneNumber(line.text);
    if (key) {
      // Avoid overwriting an already-matched stat from duplicate/lower text
      if (matched.has(key)) return;

      // Check if label and value are on the SAME OCR line (e.g. "공명 효율 98.4%" or "공격력 1,080")
      const trailing = extractTrailingNumber(line.text);
      const expectedPct = isCorePctKey(key);
      if (trailing && (!expectedPct || trailing.isPct || trailing.value <= 400)) {
        if (!/\(\d+\/\d+\)/.test(line.text)) {
          stats[key] = trailing.value;
          matched.add(key);
          const coreIdx = CORE_STAT_ORDER.indexOf(key);
          if (coreIdx >= 0 && typeof line.y === 'number') {
            matchedCoreY.set(coreIdx, line.y);
          }
          const skillIdx = SKILL_BONUS_ORDER.indexOf(key);
          if (skillIdx >= 0 && typeof line.y === 'number') {
            matchedSkillY.set(skillIdx, line.y);
          }
          return;
        }
      }
      if (!labelRows.some((l) => l.key === key)) {
        labelRows.push({ key, x: line.x, y: line.y, idx });
      }
    } else if (standalone) {
      allValueRows.push({
        value: standalone.value,
        isPct: standalone.isPct,
        x: line.x,
        y: line.y,
        idx,
        used: false,
      });
    }
  });

  const labelXs = labelRows
    .map((l) => l.x)
    .filter((x): x is number => typeof x === 'number');
  const minLabelX = labelXs.length > 0 ? Math.min(...labelXs) : null;
  const valueRows = selectStatValueColumn(allValueRows, minLabelX);

  const hasCoords =
    valueRows.some((v) => typeof v.y === 'number') &&
    (labelRows.some((l) => typeof l.y === 'number') || matchedCoreY.size > 0);

  // Pass 1: Match detected labels by Y-coordinate proximity (scaled to image resolution)
  if (hasCoords) {
    const rowStep = estimateRowStep(valueRows.length >= 2 ? valueRows : labelRows);
    const maxDiff = Math.max(28, rowStep * 0.46);

    for (const lbl of labelRows) {
      if (matched.has(lbl.key) || typeof lbl.y !== 'number') continue;
      const expectedPct = isCorePctKey(lbl.key);
      let best: ValueRow | null = null;
      let bestDiff = maxDiff;
      for (const val of valueRows) {
        if (val.used || typeof val.y !== 'number') continue;
        // Enforce % type agreement for core stats so flat/pct never cross-match
        if (CORE_STAT_ORDER.includes(lbl.key) && val.isPct !== expectedPct) continue;
        const diff = Math.abs(val.y - lbl.y);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = val;
        }
      }
      if (best) {
        stats[lbl.key] = best.value;
        matched.add(lbl.key);
        best.used = true;
        const coreIdx = CORE_STAT_ORDER.indexOf(lbl.key);
        if (coreIdx >= 0 && typeof best.y === 'number') {
          matchedCoreY.set(coreIdx, best.y);
        }
        const skillIdx = SKILL_BONUS_ORDER.indexOf(lbl.key);
        if (skillIdx >= 0 && typeof best.y === 'number') {
          matchedSkillY.set(skillIdx, best.y);
        }
      }
    }

    // Pass 1.5: Reconstruct any missing core stat (e.g. 공격력 or 크리티컬 whose label was
    // dropped by Windows OCR due to the adjacent icon) from the fixed 6-row grid [HP, ATK, DEF, ER%, CR%, CD%]
    const missingCoreIndices = CORE_STAT_ORDER.map((_, idx) => idx).filter(
      (idx) => !matched.has(CORE_STAT_ORDER[idx]),
    );

    if (missingCoreIndices.length > 0 && matchedCoreY.size >= 1 && valueRows.length >= 3) {
      let stepY = estimateRowStep(valueRows);
      let y0: number | null = null;

      if (matchedCoreY.size >= 2) {
        const entries = Array.from(matchedCoreY.entries()).sort((a, b) => a[0] - b[0]);
        const slopes: number[] = [];
        for (let i = 0; i < entries.length; i++) {
          for (let j = i + 1; j < entries.length; j++) {
            const dr = entries[j][0] - entries[i][0];
            if (dr > 0) slopes.push((entries[j][1] - entries[i][1]) / dr);
          }
        }
        if (slopes.length > 0) {
          slopes.sort((a, b) => a - b);
          stepY = slopes[Math.floor(slopes.length / 2)];
        }
        const y0Candidates = entries.map(([r, y]) => y - r * stepY);
        y0 = y0Candidates.reduce((a, b) => a + b, 0) / y0Candidates.length;
      } else if (matchedCoreY.size === 1) {
        const [[r, y]] = Array.from(matchedCoreY.entries());
        y0 = y - r * stepY;
      }

      if (y0 !== null && stepY >= 16) {
        const gridTol = Math.max(20, stepY * 0.42);
        for (const r of missingCoreIndices) {
          const key = CORE_STAT_ORDER[r];
          const expectedPct = isCorePctKey(key);
          const expectedY = y0 + r * stepY;
          let best: ValueRow | null = null;
          let bestDiff = gridTol;
          for (const val of valueRows) {
            if (val.used || typeof val.y !== 'number') continue;
            if (val.isPct !== expectedPct) continue;
            const diff = Math.abs(val.y - expectedY);
            if (diff < bestDiff) {
              bestDiff = diff;
              best = val;
            }
          }
          if (best) {
            stats[key] = best.value;
            matched.add(key);
            best.used = true;
            matchedCoreY.set(r, best.y as number);
          }
        }
      }
    }

    // Pass 1.6: Reconstruct any missing ••• detail skill bonus row
    // Fixed WuWa order: [공명 스킬 피해 보너스, 일반 공격 피해 보너스, 강공격 피해 보너스, 공명 해방 피해 보너스]
    const missingSkillIndices = SKILL_BONUS_ORDER.map((_, idx) => idx).filter(
      (idx) => !matched.has(SKILL_BONUS_ORDER[idx]),
    );
    if (missingSkillIndices.length > 0 && matchedSkillY.size >= 1 && valueRows.length >= 2) {
      let stepY = estimateRowStep(valueRows);
      let y0: number | null = null;

      if (matchedSkillY.size >= 2) {
        const entries = Array.from(matchedSkillY.entries()).sort((a, b) => a[0] - b[0]);
        const slopes: number[] = [];
        for (let i = 0; i < entries.length; i++) {
          for (let j = i + 1; j < entries.length; j++) {
            const dr = entries[j][0] - entries[i][0];
            if (dr > 0) slopes.push((entries[j][1] - entries[i][1]) / dr);
          }
        }
        if (slopes.length > 0) {
          slopes.sort((a, b) => a - b);
          stepY = slopes[Math.floor(slopes.length / 2)];
        }
        const y0Candidates = entries.map(([r, y]) => y - r * stepY);
        y0 = y0Candidates.reduce((a, b) => a + b, 0) / y0Candidates.length;
      } else {
        const [[r, y]] = Array.from(matchedSkillY.entries());
        y0 = y - r * stepY;
      }

      if (y0 !== null && stepY >= 16) {
        const gridTol = Math.max(20, stepY * 0.42);
        for (const r of missingSkillIndices) {
          const key = SKILL_BONUS_ORDER[r];
          const expectedY = y0 + r * stepY;
          let best: ValueRow | null = null;
          let bestDiff = gridTol;
          for (const val of valueRows) {
            if (val.used || typeof val.y !== 'number' || !val.isPct) continue;
            const diff = Math.abs(val.y - expectedY);
            if (diff < bestDiff) {
              bestDiff = diff;
              best = val;
            }
          }
          if (best) {
            stats[key] = best.value;
            matched.add(key);
            best.used = true;
            matchedSkillY.set(r, best.y as number);
          }
        }
      }
    }
  }

  // Pass 2: Coordinate-less fallback (pure text lines without x/y)
  if (!hasCoords) {
    // 2a) If there is a clean 6-value sequence [flat, flat, flat, pct, pct, pct], map all 6 core stats directly
    // (protects against dropped labels like "X 공격력" or "수 크리티컬" even without coordinates)
    const unused = valueRows.filter((v) => !v.used);
    for (let start = 0; start + 6 <= unused.length; start++) {
      const slice = unused.slice(start, start + 6);
      const matchesCorePattern =
        !slice[0].isPct &&
        !slice[1].isPct &&
        !slice[2].isPct &&
        slice[3].isPct &&
        slice[4].isPct &&
        slice[5].isPct;
      if (matchesCorePattern) {
        CORE_STAT_ORDER.forEach((key, idx) => {
          if (!matched.has(key)) {
            stats[key] = slice[idx].value;
            matched.add(key);
            slice[idx].used = true;
          }
        });
        break;
      }
    }

    // 2b) Ordered pairing for any remaining labels & values (e.g. expanded ••• lines)
    const remainingLabels = labelRows.filter((l) => !matched.has(l.key));
    const remainingValues = valueRows.filter((v) => !v.used);
    const pairCount = Math.min(remainingLabels.length, remainingValues.length);
    for (let i = 0; i < pairCount; i++) {
      const lbl = remainingLabels[i];
      const val = remainingValues[i];
      stats[lbl.key] = val.value;
      matched.add(lbl.key);
      val.used = true;
    }
  }

  // Detect Echo Set & Main Echo from full text
  const fullCompact = rawText.replace(/\s+/g, '');
  const detectedEchoSet = detectEchoSet(fullCompact);
  if (detectedEchoSet) {
    stats.detectedEchoSet = detectedEchoSet;
    matched.add('detectedEchoSet');
  }
  const detectedMainEcho = detectMainEcho(lines);
  if (detectedMainEcho) {
    stats.detectedMainEcho = detectedMainEcho;
    matched.add('detectedMainEcho');
  }
  stats.capturedAt = new Date().toISOString();

  return {
    stats,
    matchedFields: Array.from(matched),
    rawText,
  };
}
