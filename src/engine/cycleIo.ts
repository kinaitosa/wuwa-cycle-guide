import type { PartyRotation, RotationStep } from '../types/domain';

export interface ExportedCycleFile {
  format: 'wuwa-cycle-single-v1';
  exportedAt: string;
  cycle: PartyRotation;
}

function sanitizeStep(raw: unknown, fallbackIdx: number): RotationStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const slotNum = Number(obj.slot);
  const slot: 1 | 2 | 3 = slotNum === 1 ? 1 : slotNum === 2 ? 2 : 3;
  const resonator = typeof obj.resonator === 'string' ? obj.resonator.trim() : '';
  if (!resonator) return null;

  const actions = Array.isArray(obj.actions)
    ? obj.actions
        .map((a) => (typeof a === 'string' ? a.trim() : ''))
        .filter(Boolean)
    : [];

  const estimatedSec =
    typeof obj.estimatedSec === 'number' && Number.isFinite(obj.estimatedSec)
      ? Math.max(0.5, Math.min(60, obj.estimatedSec))
      : 4.5;

  const note = typeof obj.note === 'string' ? obj.note : '';

  return {
    slot,
    resonator,
    actions: actions.length > 0 ? actions : [`스텝 ${fallbackIdx + 1}`],
    estimatedSec,
    note,
  };
}

export function deriveMembersFromSteps(
  steps: RotationStep[],
  fallbackMembers: string[] = [],
): string[] {
  const bySlot = new Map<number, string>();
  for (const s of steps) {
    if (!bySlot.has(s.slot)) {
      bySlot.set(s.slot, s.resonator);
    }
  }
  const ordered: string[] = [];
  for (const slot of [1, 2, 3]) {
    const r = bySlot.get(slot);
    if (r && !ordered.includes(r)) ordered.push(r);
  }
  for (const s of steps) {
    if (!ordered.includes(s.resonator)) ordered.push(s.resonator);
  }
  if (ordered.length > 0) return ordered.slice(0, 3);
  return fallbackMembers.slice(0, 3);
}

export function serializeCycleToJson(cycle: PartyRotation): string {
  const payload: ExportedCycleFile = {
    format: 'wuwa-cycle-single-v1',
    exportedAt: new Date().toISOString(),
    cycle: {
      ...cycle,
      isCustom: true,
      partyId: null,
      members: deriveMembersFromSteps(cycle.loopSteps, cycle.members),
      openingNote: cycle.openingNote ?? '',
      memo: typeof cycle.memo === 'string' ? cycle.memo : '',
      openingSteps: cycle.openingSteps?.map((s) => ({
        ...s,
        actions: [...s.actions],
      })),
      loopSteps: cycle.loopSteps.map((s) => ({
        ...s,
        actions: [...s.actions],
      })),
      warnings: [...(cycle.warnings ?? [])],
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function buildSafeCycleFilename(cycleName: string): string {
  const cleaned = cycleName
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return `${cleaned || 'wuwa-cycle'}.json`;
}

export function parseCycleFromJson(
  jsonText: string,
): { ok: true; cycle: PartyRotation } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: '유효한 JSON 객체 형식이 아닙니다.' };
    }

    const root = parsed as Record<string, unknown>;
    const candidate =
      root.cycle && typeof root.cycle === 'object'
        ? (root.cycle as Record<string, unknown>)
        : root;

    if (!Array.isArray(candidate.loopSteps) || candidate.loopSteps.length === 0) {
      return {
        ok: false,
        error: '사이클 JSON에 loopSteps(루프 스텝 목록)가 없습니다.',
      };
    }

    const loopSteps = candidate.loopSteps
      .map((s, idx) => sanitizeStep(s, idx))
      .filter((s): s is RotationStep => s !== null);

    if (loopSteps.length === 0) {
      return {
        ok: false,
        error: '유효한 루프 스텝(공명자 및 액션)을 찾을 수 없습니다.',
      };
    }

    const openingSteps = Array.isArray(candidate.openingSteps)
      ? candidate.openingSteps
          .map((s, idx) => sanitizeStep(s, idx))
          .filter((s): s is RotationStep => s !== null)
      : undefined;

    const rawName =
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : '불러온 사이클';

    const rawArchetype =
      typeof candidate.archetype === 'string' && candidate.archetype.trim()
        ? candidate.archetype.trim()
        : loopSteps.length > 3
          ? '퀵스왑 커스텀'
          : '커스텀';

    const rawMembers = Array.isArray(candidate.members)
      ? candidate.members.filter((m): m is string => typeof m === 'string' && Boolean(m.trim()))
      : [];

    const warnings = Array.isArray(candidate.warnings)
      ? candidate.warnings.filter((w): w is string => typeof w === 'string' && Boolean(w.trim()))
      : [];

    const imported: PartyRotation = {
      id: `custom_import_${Date.now()}`,
      partyId: null,
      name: rawName,
      archetype: rawArchetype,
      members: deriveMembersFromSteps(loopSteps, rawMembers),
      durationSource: 'user_custom',
      openingNote:
        typeof candidate.openingNote === 'string' ? candidate.openingNote : '',
      memo: typeof candidate.memo === 'string' ? candidate.memo : '',
      openingSteps: openingSteps && openingSteps.length > 0 ? openingSteps : undefined,
      loopSteps,
      warnings,
      isCustom: true,
    };

    return { ok: true, cycle: imported };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `JSON 파싱 오류: ${err.message}` : 'JSON 파싱에 실패했습니다.',
    };
  }
}
