import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ClipboardPaste,
  Flame,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import { COMBAT_STATS_BY_NAME, PARTIES, RESONATORS } from '../data';
import { buildPartyGroups, resolveActiveAppRotation } from '../engine/partyGroups';
import {
  calculateResonatorDamage,
  diagnoseObservedDamage,
} from '../engine/damageCalculator';
import { createEmptyEchoOcrStats } from '../engine/echoOcrParser';
import { hasSavedEchoOcr } from '../components/EchoOcrPanel';
import { ResonatorAvatar } from '../components/ResonatorAvatar';
import { useAppStore } from '../store/useAppStore';
import type { EchoOcrStats } from '../types/domain';

interface DamageCalcPageProps {
  onGoToResonatorSpec?: (resonatorName: string) => void;
}

function formatNum(n: number): string {
  return Math.round(n).toLocaleString('ko-KR');
}

export function DamageCalcPage({ onGoToResonatorSpec }: DamageCalcPageProps = {}) {
  const {
    specs,
    customRotations,
    selectedRotationId,
    activeGroupId,
    groupSlotOverrides,
    customPartyMembers,
    setResonatorSpec,
  } = useAppStore();

  const partyGroups = useMemo(() => buildPartyGroups(PARTIES), []);
  const activeRotation = useMemo(
    () =>
      resolveActiveAppRotation({
        groups: partyGroups,
        activeGroupId,
        groupSlotOverrides,
        selectedRotationId,
        customRotations,
        customPartyMembers,
        specs,
      }),
    [
      partyGroups,
      activeGroupId,
      groupSlotOverrides,
      selectedRotationId,
      customRotations,
      customPartyMembers,
      specs,
    ],
  );

  const [targetName, setTargetName] = useState<string>(
    activeRotation.members[0] ?? RESONATORS[0].name,
  );
  const [enemyLevel, setEnemyLevel] = useState<number>(90);
  const [enemyResPct, setEnemyResPct] = useState<number>(10);
  const [includePartyBuffs, setIncludePartyBuffs] = useState<boolean>(true);
  const [customCycleSec, setCustomCycleSec] = useState<number | null>(null);

  const [selectedSkillId, setSelectedSkillId] = useState<string>('');
  const [observedInput, setObservedInput] = useState<string>('');

  // When active party changes, keep target synced if previous target isn't selected explicitly
  useEffect(() => {
    if (activeRotation.members[0] && !COMBAT_STATS_BY_NAME[targetName]) {
      setTargetName(activeRotation.members[0]);
    }
  }, [activeRotation.members, targetName]);

  const targetSpec = specs[targetName];
  const echoOcr: EchoOcrStats = targetSpec?.echoOcr ?? createEmptyEchoOcrStats();
  const hasEchoStats = hasSavedEchoOcr(targetSpec?.echoOcr);

  const autoCycleSec = useMemo(() => {
    const sum = activeRotation.loopSteps.reduce((acc, s) => acc + (s.estimatedSec || 5), 0);
    return Math.max(10, Number(sum.toFixed(1)));
  }, [activeRotation.loopSteps]);

  const totalCycleSec = customCycleSec ?? autoCycleSec;

  const calc = useMemo(
    () =>
      calculateResonatorDamage({
        resonatorName: targetName,
        specsByName: specs,
        partyMembers: activeRotation.members,
        partyArchetype: activeRotation.archetype,
        env: {
          enemyLevel,
          enemyResPct,
          includePartyBuffs,
          cycleDurationSec: totalCycleSec,
        },
      }),
    [
      targetName,
      specs,
      activeRotation.members,
      activeRotation.archetype,
      enemyLevel,
      enemyResPct,
      includePartyBuffs,
      totalCycleSec,
    ],
  );

  // Reset selected skill for diagnosis when switching character
  useEffect(() => {
    if (calc?.signatureSkill) {
      setSelectedSkillId(calc.signatureSkill.skill.id);
      setObservedInput('');
    }
  }, [targetName, calc?.signatureSkill?.skill.id]);

  const updateEchoOcr = (patch: Partial<EchoOcrStats>) => {
    setResonatorSpec(targetName, {
      echoOcr: {
        ...echoOcr,
        ...patch,
      },
    });
  };

  const handleFillSampleEndgameEcho = () => {
    const isHpScaler = calc?.profile.primaryScalingStat === 'HP';
    const isDefScaler = calc?.profile.primaryScalingStat === '방어력';
    updateEchoOcr({
      hp: isHpScaler ? 22500 : 4800,
      atk: isHpScaler ? 380 : 1080,
      def: isDefScaler ? 1650 : 180,
      erPct: 24.0,
      critRatePct: 38.5,
      critDmgPct: 108.0,
      elementDmgPct: 60,
      basicDmgPct: 0,
      heavyDmgPct: 0,
      skillDmgPct: 0,
      libDmgPct: 20,
      echoDmgPct: 0,
    });
  };

  const diagnosedSkill = useMemo(
    () =>
      calc?.skillRows.find((r) => r.skill.id === selectedSkillId) ??
      calc?.signatureSkill ??
      null,
    [calc, selectedSkillId],
  );

  const observedVal = Number(observedInput.replace(/,/g, '').trim());
  const expectedTargetCrit = diagnosedSkill
    ? includePartyBuffs
      ? diagnosedSkill.buffedCrit
      : diagnosedSkill.soloCrit
    : 0;
  const diagnosis = useMemo(() => {
    if (!diagnosedSkill || !Number.isFinite(observedVal) || observedVal <= 0) return null;
    return diagnoseObservedDamage(
      observedVal,
      expectedTargetCrit,
      diagnosedSkill.soloCrit,
    );
  }, [diagnosedSkill, observedVal, expectedTargetCrit]);

  const activeStats = calc
    ? includePartyBuffs
      ? calc.buffedStats
      : calc.soloStats
    : null;

  return (
    <div className="h-full flex gap-4 min-h-0">
      {/* Left: Target Resonator + Saved Echo Spec Link & Quick Adjustment */}
      <div className="w-[390px] shrink-0 flex flex-col gap-3 min-h-0 overflow-y-auto pr-1">
        {/* Target Resonator Card */}
        <div className="ui-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <Calculator className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              계산 대상 공명자
            </span>
            <select
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              className="px-2 py-1 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 cursor-pointer"
            >
              {RESONATORS.map((r) => (
                <option key={r.name} value={r.name}>
                  {specs[r.name]?.owned ? '★ ' : ''}
                  {r.name} ({r.element})
                  {hasSavedEchoOcr(specs[r.name]?.echoOcr) ? ' [OCR]' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Active Party Quick Selectors */}
          <div className="grid grid-cols-3 gap-1.5">
            {activeRotation.members.map((m, idx) => {
              const active = targetName === m;
              const memberHasOcr = hasSavedEchoOcr(specs[m]?.echoOcr);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTargetName(m)}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-left cursor-pointer transition-colors duration-150 ${
                    active
                      ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                      : 'bg-slate-900/75 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <ResonatorAvatar name={m} size="xs" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-[9px] text-slate-400">
                      <span>파티 {idx + 1}번</span>
                      {memberHasOcr && (
                        <span className="text-emerald-300 font-display font-bold">OCR</span>
                      )}
                    </div>
                    <div className="text-[11px] font-bold truncate">{m}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {targetSpec && calc && (
            <div className="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 flex items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0">
                <div className="font-semibold text-slate-200 truncate">
                  Lv.{targetSpec.level} · S{targetSpec.sequence} ·{' '}
                  {targetSpec.weaponName
                    ? `${targetSpec.weaponName} R${targetSpec.weaponRank}`
                    : '무기 미선택'}
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  에코 세트: {targetSpec.echoSet || '미지정'} · 주 계수:{' '}
                  <strong className="text-sky-300">{calc.profile.primaryScalingStat}</strong>
                </div>
              </div>
              <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/18 text-amber-200 border border-amber-400/45 whitespace-nowrap">
                {calc.dealerStyleLabel}
              </span>
            </div>
          )}
        </div>

        {/* Linked Echo OCR Spec Banner + Quick Jump to RosterPage */}
        <div className="ui-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <ClipboardPaste className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              연동된 에코 스탯 ({targetName})
            </span>
            <span
              className={`font-display text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                hasEchoStats
                  ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/45'
                  : 'bg-amber-500/15 text-amber-200 border-amber-400/45'
              }`}
            >
              {hasEchoStats ? '보유·스펙 연동됨' : '에코 스탯 미입력'}
            </span>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            에코 OCR 캡처 붙여넣기는 <strong className="text-slate-200">[보유 · 스펙]</strong> 탭에서
            공명자별로 개별 입력·저장되며, 이곳에 자동 반영됩니다.
          </p>

          <div className="flex items-center gap-2">
            {onGoToResonatorSpec && (
              <button
                type="button"
                onClick={() => onGoToResonatorSpec(targetName)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-sky-500/20 hover:bg-sky-500/30 text-sky-100 border border-sky-400/55 cursor-pointer transition-colors duration-150"
              >
                {targetName} 에코 OCR 입력 · 수정
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={handleFillSampleEndgameEcho}
              className="px-2.5 py-2 rounded-xl text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-amber-200 border border-slate-700 cursor-pointer whitespace-nowrap transition-colors duration-150"
              title="종결급 에코 평균 수치로 빠르게 테스트해 봅니다"
            >
              샘플 채우기
            </button>
          </div>
        </div>

        {/* Saved Echo Stat Readout / Fine-Tune */}
        <div className="ui-panel rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-100">
              저장된 에코 합산 스탯 (미세 조정 가능)
            </span>
            <button
              type="button"
              onClick={() => updateEchoOcr(createEmptyEchoOcrStats())}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer transition-colors duration-150"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              초기화
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['atk', '공격력', ''],
                ['hp', 'HP', ''],
                ['def', '방어력', ''],
                ['critRatePct', '크리티컬', '%'],
                ['critDmgPct', '크리 피해', '%'],
                ['erPct', '공명 효율', '%'],
              ] as Array<[keyof EchoOcrStats, string, string]>
            ).map(([k, lbl, unit]) => (
              <div key={k} className="space-y-1">
                <label className="block text-[10px] text-slate-400">{lbl}</label>
                <div className="relative">
                  <input
                    type="number"
                    step={unit === '%' ? 0.1 : 1}
                    value={Number(echoOcr[k] ?? 0)}
                    onChange={(e) =>
                      updateEchoOcr({ [k]: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full px-2 py-1 pr-5 rounded-lg font-display text-xs bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                  {unit && (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">
                      {unit}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* 3-Cost Element Bonus + Skill Type Substat Bonuses (hidden inside ••• unless expanded) */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-300">
                에코 속성 피해 보너스 (3코스트)
              </span>
              <div className="flex items-center gap-1">
                {[0, 30, 60].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => updateEchoOcr({ elementDmgPct: v })}
                    className={`px-2 py-0.5 rounded text-[10px] font-display border cursor-pointer ${
                      echoOcr.elementDmgPct === v
                        ? 'bg-sky-500/22 border-sky-400 text-sky-200 font-bold'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {v}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  ['basicDmgPct', '일반%'],
                  ['heavyDmgPct', '강공%'],
                  ['skillDmgPct', '스킬%'],
                  ['libDmgPct', '해방%'],
                  ['echoDmgPct', '에코%'],
                ] as Array<[keyof EchoOcrStats, string]>
              ).map(([k, lbl]) => (
                <div key={k}>
                  <label className="block text-[9px] text-slate-400 mb-0.5">{lbl}</label>
                  <input
                    type="number"
                    step={0.5}
                    value={Number(echoOcr[k] ?? 0)}
                    onChange={(e) =>
                      updateEchoOcr({ [k]: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full px-1.5 py-1 rounded font-display text-[11px] bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                </div>
              ))}
            </div>
            <p className="text-[10px] text-slate-400">
              에코 탭의 <code className="text-slate-200">•••</code> 상세 펼침을 캡처하면 속성·스킬 피증도 자동 인식됩니다.
            </p>
          </div>
        </div>
      </div>

      {/* Right: Computed Stats + Burst/Sustained Indicators + Cycle Self-Diagnosis + Skill Table */}
      <div className="flex-1 min-w-0 flex flex-col gap-3 min-h-0 overflow-y-auto pr-1">
        {/* Enemy & Party Buff Controls */}
        <div className="ui-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">적 레벨:</span>
              {[90, 100].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  aria-pressed={enemyLevel === lv}
                  onClick={() => setEnemyLevel(lv)}
                  className={`px-2.5 py-1 rounded-lg font-display text-xs whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                    enemyLevel === lv
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200 font-bold'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Lv.{lv} {lv === 100 ? '(탑 중앙)' : ''}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">속성 내성:</span>
              {[10, 20, 40].map((res) => (
                <button
                  key={res}
                  type="button"
                  aria-pressed={enemyResPct === res}
                  onClick={() => setEnemyResPct(res)}
                  className={`px-2 py-1 rounded-lg font-display text-xs whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                    enemyResPct === res
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {res}%
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            aria-pressed={includePartyBuffs}
            onClick={() => setIncludePartyBuffs((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
              includePartyBuffs
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            현재 파티 버프 ({activeRotation.members.join('·')}){' '}
            {includePartyBuffs ? 'ON' : 'OFF'}
          </button>
        </div>

        {calc && activeStats && (
          <>
            {/* Aggregated Clean Final Stats Bar */}
            <div className="ui-panel rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-200">
                  최종 취합 스탯 (캐릭터 기초 + 고유노드 + 무기 + 에코
                  {includePartyBuffs ? ' + 파티 풀버프' : ' · 단독'})
                </span>
                <span className="text-[10px] font-display text-slate-400">
                  방어 계수 {( (includePartyBuffs ? calc.defMultiplierBuffed : calc.defMultiplierSolo) * 100 ).toFixed(1)}% · 내성 계수 {( (includePartyBuffs ? calc.resMultiplierBuffed : calc.resMultiplierSolo) * 100 ).toFixed(1)}%
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                {[
                  {
                    label:
                      calc.profile.primaryScalingStat === 'HP'
                        ? '최종 HP (주스탯)'
                        : calc.profile.primaryScalingStat === '방어력'
                          ? '최종 방어력 (주스탯)'
                          : '최종 공격력 (주스탯)',
                    val:
                      calc.profile.primaryScalingStat === 'HP'
                        ? formatNum(activeStats.finalHp)
                        : calc.profile.primaryScalingStat === '방어력'
                          ? formatNum(activeStats.finalDef)
                          : formatNum(activeStats.finalAtk),
                    accent: 'text-sky-300',
                  },
                  {
                    label: '크리티컬',
                    val: `${activeStats.critRatePct}%`,
                    accent: 'text-amber-300',
                  },
                  {
                    label: '크리티컬 피해',
                    val: `${activeStats.critDmgPct}%`,
                    accent: 'text-rose-300',
                  },
                  {
                    label: `${calc.profile.element} 피증`,
                    val: `+${activeStats.elementDmgPct}%`,
                    accent: 'text-violet-300',
                  },
                  {
                    label: '반주 부스트 합',
                    val: `+${activeStats.allDeepenPct}%`,
                    accent: 'text-emerald-300',
                  },
                  {
                    label: '계산 공명 효율',
                    val: `${activeStats.erPct}%`,
                    accent: 'text-slate-200',
                  },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800"
                  >
                    <div className="text-[10px] text-slate-400 truncate">{s.label}</div>
                    <div className={`font-display text-sm font-bold mt-0.5 ${s.accent}`}>
                      {s.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Key Indicators: Signature Nuke + 1-Cycle Total & DPS */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {/* Signature Big Hit Card */}
              {calc.signatureSkill && (
                <div className="bg-gradient-to-br from-[#141c32] to-[#1e172f] border border-rose-500/40 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-200">
                      <Flame className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                      대표 한방 지표 (Lv.10 기준)
                    </span>
                    <span className="font-display text-[11px] px-2 py-0.5 rounded bg-rose-500/18 text-rose-200 border border-rose-400/40 whitespace-nowrap">
                      계수 {calc.signatureSkill.skill.lv10TotalPct}% ·{' '}
                      {calc.signatureSkill.skill.damageType}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-50 truncate">
                    {calc.signatureSkill.skill.name}
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/90">
                      <div className="text-[10px] text-slate-400">풀버프 크리티컬</div>
                      <div className="font-display text-lg font-bold text-amber-300">
                        {formatNum(calc.signatureSkill.buffedCrit)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        단독: {formatNum(calc.signatureSkill.soloCrit)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/90">
                      <div className="text-[10px] text-slate-400">풀버프 기대값</div>
                      <div className="font-display text-lg font-bold text-sky-300">
                        {formatNum(calc.signatureSkill.buffedExpected)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        단독: {formatNum(calc.signatureSkill.soloExpected)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/90">
                      <div className="text-[10px] text-slate-400">풀버프 노크리</div>
                      <div className="font-display text-lg font-bold text-slate-100">
                        {formatNum(calc.signatureSkill.buffedNonCrit)}
                      </div>
                      <div className="text-[10px] text-emerald-300">
                        버프 효율{' '}
                        {calc.signatureSkill.soloCrit > 0
                          ? `×${(calc.signatureSkill.buffedCrit / calc.signatureSkill.soloCrit).toFixed(2)}`
                          : '-'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Sustained / 1-Cycle Total & DPS Card */}
              <div className="bg-gradient-to-br from-[#141c32] to-[#112430] border border-sky-500/40 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] rounded-2xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-200">
                    <Activity className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                    지속딜 · 1사이클 종합 지표
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-pressed={customCycleSec === null}
                      onClick={() => setCustomCycleSec(null)}
                      className={`px-2 py-0.5 rounded font-display text-[10px] border cursor-pointer whitespace-nowrap transition-colors duration-150 ${
                        customCycleSec === null
                          ? 'bg-sky-500/22 text-sky-100 border-sky-400/60 font-bold'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                      title="현재 선택된 파티 사이클의 스텝 초수 합계를 자동 반영합니다"
                    >
                      자동 {autoCycleSec}s
                    </button>
                    <button
                      type="button"
                      aria-pressed={customCycleSec === 25}
                      onClick={() => setCustomCycleSec(25)}
                      className={`px-2 py-0.5 rounded font-display text-[10px] border cursor-pointer whitespace-nowrap transition-colors duration-150 ${
                        customCycleSec === 25
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/55 font-bold'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                      title="표준 공명 해방 쿨타임 25초 기준으로 DPS를 비교합니다"
                    >
                      25초 표준
                    </button>
                    <div className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700">
                      <input
                        type="number"
                        min={10}
                        max={60}
                        step={0.5}
                        value={totalCycleSec}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 10 && v <= 60) {
                            setCustomCycleSec(v);
                          }
                        }}
                        aria-label="사이클 시간 직접 입력(초)"
                        className="w-11 bg-transparent text-right font-display text-[11px] font-bold text-sky-200 focus:outline-none"
                      />
                      <span className="font-display text-[10px] text-slate-400">s</span>
                    </div>
                  </div>
                </div>
                <div className="text-xs text-slate-300">
                  주력기 조합 기준 1사이클 총 기대 피해량 및 초당 DPS 추정치
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/90">
                    <div className="text-[10px] text-slate-400">1사이클 총 기대 딜 (풀버프)</div>
                    <div className="font-display text-lg font-bold text-emerald-300">
                      {formatNum(calc.buffedCycleTotal)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      단독 노버프: {formatNum(calc.soloCycleTotal)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/90">
                    <div className="text-[10px] text-slate-400">예상 지속 DPS (초당)</div>
                    <div className="font-display text-lg font-bold text-sky-300">
                      {formatNum(calc.buffedDps)} /s
                    </div>
                    <div className="text-[10px] text-slate-400">
                      단독 DPS: {formatNum(calc.soloDps)} /s
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* In-Game Observed Damage Self-Diagnosis */}
            <div className="ui-panel rounded-2xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
                  <Target className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  인게임 실측 숫자 비교 — 사이클 정상 여부 진단
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedSkillId}
                    onChange={(e) => setSelectedSkillId(e.target.value)}
                    className="px-2 py-1 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-200 max-w-[240px]"
                  >
                    {calc.skillRows.map((row) => (
                      <option key={row.skill.id} value={row.skill.id}>
                        {row.skill.name} ({row.skill.lv10TotalPct}%)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={observedInput}
                    onChange={(e) => setObservedInput(e.target.value)}
                    placeholder="인게임 크리 숫자 입력 (예: 210000)"
                    className="w-52 px-2.5 py-1 rounded-lg font-display text-xs bg-slate-950/75 border border-slate-700 text-amber-200 placeholder:text-slate-400/80 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
              {diagnosis ? (
                <div
                  className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                    diagnosis.status === 'optimal'
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : diagnosis.status === 'partial'
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                        : 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                  }`}
                >
                  {diagnosis.status === 'optimal' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold">{diagnosis.headline}</div>
                    <div className="text-[11px] opacity-90 mt-0.5">{diagnosis.detail}</div>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  인게임에서 뜬 크리티컬 숫자를 입력하면 예상 {includePartyBuffs ? '풀버프' : '단독'} 수치({expectedTargetCrit > 0 ? formatNum(expectedTargetCrit) : '-'}) 대비 달성률로 반주·버프 누락 여부를 판정합니다.
                </p>
              )}
            </div>

            {/* Detailed Skill Breakdown Table + Applied Buffs */}
            <div className="ui-panel rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-200">
                  {calc.resonatorName} 주요 스킬별 예상 피해량 (스킬 Lv.10 기준)
                </h3>
                <span className="text-[10px] text-slate-400">
                  출처: Encore.moe 공식 계수 · 음식/필드 버프 미포함
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2 font-semibold">스킬명</th>
                      <th className="py-1.5 px-2 font-semibold">유형</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Lv.10 계수</th>
                      <th className="py-1.5 px-2 font-semibold text-right">단독 크리</th>
                      <th className="py-1.5 px-2 font-semibold text-right">풀버프 노크리</th>
                      <th className="py-1.5 px-2 font-semibold text-right text-amber-300">
                        풀버프 크리
                      </th>
                      <th className="py-1.5 pl-2 font-semibold text-right text-sky-300">
                        풀버프 기대값
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {calc.skillRows.map((row) => (
                      <tr
                        key={row.skill.id}
                        className={row.isSignature ? 'bg-rose-500/8' : 'hover:bg-slate-900/50'}
                      >
                        <td className="py-1.5 pr-2 font-medium text-slate-100">
                          {row.isSignature && (
                            <span className="mr-1.5 text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-400/40">
                              대표
                            </span>
                          )}
                          {row.skill.name}
                        </td>
                        <td className="py-1.5 px-2 text-[11px] text-slate-400 whitespace-nowrap">
                          {row.skill.damageType}
                        </td>
                        <td
                          className="py-1.5 px-2 text-right font-display text-slate-300 whitespace-nowrap"
                          title={row.skill.lv10Expr}
                        >
                          {row.skill.lv10TotalPct}%
                        </td>
                        <td className="py-1.5 px-2 text-right font-display text-slate-400">
                          {formatNum(row.soloCrit)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-display text-slate-300">
                          {formatNum(row.buffedNonCrit)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-display font-bold text-amber-300">
                          {formatNum(row.buffedCrit)}
                        </td>
                        <td className="py-1.5 pl-2 text-right font-display font-semibold text-sky-300">
                          {formatNum(row.buffedExpected)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {activeStats.appliedBuffNotes.length > 0 && (
                <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-1.5">
                  {activeStats.appliedBuffNotes.map((n, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-slate-300"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
