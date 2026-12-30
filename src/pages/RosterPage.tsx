import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  ELEMENT_META,
  ELEMENT_ORDER,
  getResonatorReleaseOrder,
  RESONATORS,
  RESONATOR_BY_NAME,
  SPECIAL_MAIN_ECHOES,
  WEAPONS_BY_TYPE,
  WEAPON_BY_NAME,
} from '../data';
import { EchoOcrPanel, hasSavedEchoOcr } from '../components/EchoOcrPanel';
import { EchoSetSelect } from '../components/EchoSetSelect';
import { RichText } from '../components/RichText';
import { evaluateMemberSpec } from '../engine/cycleEngine';
import { computeSpecErBreakdown } from '../engine/damageCalculator';
import { useAppStore } from '../store/useAppStore';
import { ResonatorAvatar } from '../components/ResonatorAvatar';
import type { ElementType, InvestmentTier } from '../types/domain';

interface RosterPageProps {
  selectedResonatorName?: string;
  onSelectResonatorName?: (name: string) => void;
}

export function RosterPage({
  selectedResonatorName,
  onSelectResonatorName,
}: RosterPageProps = {}) {
  const { specs, setResonatorSpec, toggleOwned, selectAllOwned, clearAllOwned } = useAppStore();
  const [internalSelectedName, setInternalSelectedName] = useState<string>('안나');
  const selectedName = selectedResonatorName ?? internalSelectedName;
  const setSelectedName = (name: string) => {
    setInternalSelectedName(name);
    onSelectResonatorName?.(name);
  };
  const [search, setSearch] = useState('');
  const [elementFilter, setElementFilter] = useState<ElementType | 'ALL'>('ALL');
  const [ownedFilter, setOwnedFilter] = useState<'ALL' | 'OWNED' | 'UNOWNED'>('ALL');
  const [tierFilter, setTierFilter] = useState<InvestmentTier | 'ALL'>('ALL');
  const [sortMode, setSortMode] = useState<'latest' | 'owned' | 'element'>('latest');
  const [showChains, setShowChains] = useState(false);

  const ownedCount = useMemo(
    () => Object.values(specs).filter((s) => s.owned).length,
    [specs],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = RESONATORS.filter((r) => {
      if (elementFilter !== 'ALL' && r.element !== elementFilter) return false;
      const sp = specs[r.name];
      if (ownedFilter === 'OWNED' && !sp?.owned) return false;
      if (ownedFilter === 'UNOWNED' && sp?.owned) return false;
      if (tierFilter !== 'ALL' && r.investmentTier !== tierFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.weaponType.includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'owned') {
        const ao = specs[a.name]?.owned ? 1 : 0;
        const bo = specs[b.name]?.owned ? 1 : 0;
        if (bo !== ao) return bo - ao;
        return getResonatorReleaseOrder(b.name) - getResonatorReleaseOrder(a.name);
      }
      if (sortMode === 'element') {
        const ae = ELEMENT_ORDER.indexOf(a.element);
        const be = ELEMENT_ORDER.indexOf(b.element);
        if (ae !== be) return ae - be;
        return getResonatorReleaseOrder(b.name) - getResonatorReleaseOrder(a.name);
      }
      // Default: 'latest' (최신 출시순)
      return getResonatorReleaseOrder(b.name) - getResonatorReleaseOrder(a.name);
    });
  }, [search, elementFilter, ownedFilter, tierFilter, sortMode, specs]);

  const activeRes = RESONATOR_BY_NAME[selectedName] ?? RESONATORS[0];
  const activeSpec = specs[activeRes.name];
  const activeEval = useMemo(
    () => evaluateMemberSpec(activeRes, activeSpec, [activeRes.name]),
    [activeRes, activeSpec],
  );
  const availableWeapons = WEAPONS_BY_TYPE[activeRes.weaponType] ?? [];
  const selectedWeapon = activeSpec?.weaponName
    ? WEAPON_BY_NAME[activeSpec.weaponName]
    : undefined;
  const erBreakdown = useMemo(
    () => computeSpecErBreakdown(activeSpec),
    [
      activeSpec.weaponName,
      activeSpec.weaponRank,
      activeSpec.echoSet,
      activeSpec.mainEcho,
      activeSpec.echoOcr,
    ],
  );
  const isErAutoSynced = Math.abs((activeSpec.erPercent ?? 100) - erBreakdown.total) < 0.15;

  return (
    <div className="h-full flex gap-4 min-h-0">
      {/* Left: Filter + 63 Resonator Grid */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 ui-panel rounded-2xl p-4">
        {/* Top Summary & Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-slate-100">공명자 보유 현황</h2>
            <span className="font-display text-xs px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/35 whitespace-nowrap">
              보유 {ownedCount} / {RESONATORS.length}명
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="공명자 / 무기군 검색..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-950/75 border border-slate-700/85 text-slate-100 placeholder:text-slate-400/80 focus:outline-none focus:border-sky-400 w-44 transition-colors duration-150"
              />
            </div>
            <button
              type="button"
              onClick={() => selectAllOwned()}
              disabled={ownedCount === RESONATORS.length}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/45 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-colors duration-150"
              title={`전체 공명자(${RESONATORS.length}명)를 모두 보유 상태로 선택합니다`}
            >
              <CheckCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              전체 선택
            </button>
            <button
              type="button"
              onClick={clearAllOwned}
              disabled={ownedCount === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-slate-800/85 hover:bg-slate-700/90 text-slate-200 border border-slate-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-colors duration-150"
              title="보유 체크를 모두 해제합니다"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              보유 초기화
            </button>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pb-3 mb-3 border-b border-slate-800/85">
          <button
            type="button"
            aria-pressed={elementFilter === 'ALL'}
            onClick={() => setElementFilter('ALL')}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
              elementFilter === 'ALL'
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
                : 'bg-slate-900/75 text-slate-300 border-slate-700/75 hover:text-slate-100 hover:border-slate-500'
            }`}
          >
            전체 속성
          </button>
          {ELEMENT_ORDER.map((el) => {
            const meta = ELEMENT_META[el];
            const active = elementFilter === el;
            return (
              <button
                key={el}
                type="button"
                aria-pressed={active}
                onClick={() => setElementFilter(el)}
                className="px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap border cursor-pointer transition-colors duration-150"
                style={{
                  color: active ? meta.color : '#cbd5e1',
                  backgroundColor: active ? meta.bg : 'rgba(15, 23, 42, 0.72)',
                  borderColor: active ? meta.border : 'rgba(51, 65, 85, 0.75)',
                }}
              >
                {el}
              </button>
            );
          })}

          <div className="h-4 w-px bg-slate-700 mx-1" aria-hidden="true" />

          {(['ALL', 'OWNED', 'UNOWNED'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={ownedFilter === mode}
              onClick={() => setOwnedFilter(mode)}
              className={`px-2.5 py-1 rounded-lg text-xs whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                ownedFilter === mode
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55 font-semibold'
                  : 'bg-slate-900/75 text-slate-300 border-slate-700/75 hover:text-slate-100 hover:border-slate-500'
              }`}
            >
              {mode === 'ALL' ? '전체' : mode === 'OWNED' ? '보유만' : '미보유'}
            </button>
          ))}

          <div className="ml-auto flex items-center gap-1.5">
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as 'latest' | 'owned' | 'element')}
              className="px-2.5 py-1 rounded-lg text-xs bg-slate-900 border border-slate-700 text-sky-200 cursor-pointer focus:outline-none focus:border-sky-400"
              aria-label="공명자 정렬 기준"
            >
              <option value="latest">정렬: 최신 출시순</option>
              <option value="owned">정렬: 보유 우선</option>
              <option value="element">정렬: 속성별</option>
            </select>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as InvestmentTier | 'ALL')}
              className="px-2.5 py-1 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-200 cursor-pointer focus:outline-none focus:border-sky-400"
              aria-label="육성 기준 필터"
            >
              <option value="ALL">육성 분류 전체</option>
              <option value="ijalki">이잘키표 수록 (48)</option>
              <option value="minimal_investment">최소 육성 권장 (14)</option>
              <option value="upcoming_4_0_p2">4.0 후반 예정 (루시엘)</option>
            </select>
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 content-start">
          {filtered.map((r) => {
            const sp = specs[r.name];
            const meta = ELEMENT_META[r.element];
            const isSelected = r.name === activeRes.name;
            return (
              <div
                key={r.name}
                onClick={() => setSelectedName(r.name)}
                className={`relative rounded-xl p-2.5 border transition-colors duration-150 cursor-pointer select-none ${
                  isSelected
                    ? 'bg-sky-500/15 border-sky-400 shadow-[0_0_16px_rgba(56,189,248,0.18)]'
                    : sp?.owned
                      ? 'ui-card ui-card-interactive'
                      : 'bg-slate-900/60 border-slate-800/85 opacity-75 hover:opacity-100 hover:border-slate-600'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <ResonatorAvatar name={r.name} size="md" />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleOwned(r.name);
                    }}
                    className={`w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                      sp?.owned
                        ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-300'
                        : 'bg-slate-900/80 border-slate-700 text-slate-600 hover:text-slate-300'
                    }`}
                    title={sp?.owned ? '보유 해제' : '보유 체크'}
                    aria-label={`${r.name} 보유 전환`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-100 truncate">
                      {r.name}
                    </span>
                    <span
                      className={`font-display text-[10px] font-bold ${
                        r.rarity === 5 ? 'text-amber-300' : 'text-violet-300'
                      }`}
                    >
                      {r.rarity}★
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span style={{ color: meta.color }}>
                      {r.element} · {r.weaponType}
                    </span>
                    <span className="font-display text-slate-300">
                      S{sp?.sequence ?? 0} · {sp?.erPercent ?? 120}%
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1 flex-wrap">
                    {hasSavedEchoOcr(sp?.echoOcr) && (
                      <span
                        className="font-display text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/18 text-emerald-200 border border-emerald-400/40"
                        title={`에코 OCR 저장됨 (공 ${sp.echoOcr?.atk ?? 0} · 크확 ${sp.echoOcr?.critRatePct ?? 0}% · 크피 ${sp.echoOcr?.critDmgPct ?? 0}%)`}
                      >
                        OCR
                      </span>
                    )}
                    {r.investmentTier === 'minimal_investment' && (
                      <span className="text-[10px] text-slate-300 bg-slate-800/85 px-1.5 py-0.5 rounded">
                        최소 육성
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Spec Editor & Reference Panel */}
      <div className="w-[435px] shrink-0 flex flex-col min-h-0 ui-panel rounded-2xl p-4 overflow-y-auto">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <ResonatorAvatar name={activeRes.name} size="lg" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-100">{activeRes.name}</h3>
                <span
                  className={`font-display text-xs px-1.5 py-0.5 rounded border ${ELEMENT_META[activeRes.element].badge}`}
                >
                  {activeRes.element}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {activeRes.rarity}성 · {activeRes.weaponType} · 궁통{' '}
                <span className="font-display text-slate-200">{activeRes.ultEnergy ?? '-'}</span>
                {activeRes.ijalki
                  ? ` · ${activeRes.ijalki.position}`
                  : activeRes.namuwikiGuide
                    ? ` · ${activeRes.namuwikiGuide.position}`
                    : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setResonatorSpec(activeRes.name, { favorite: !activeSpec.favorite })
              }
              className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                activeSpec.favorite
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                  : 'bg-slate-900 border-slate-700 text-slate-500 hover:text-slate-300'
              }`}
              title="즐겨찾기"
              aria-label="즐겨찾기 전환"
            >
              <Star className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => toggleOwned(activeRes.name)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                activeSpec.owned
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {activeSpec.owned ? '보유 중' : '미보유'}
            </button>
          </div>
        </div>

        {/* Live Spec Evaluation Badges */}
        <div className="mt-3 space-y-1.5">
          {activeEval.badges.map((b, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 px-2.5 py-2 rounded-xl border text-xs ${
                b.tone === 'danger'
                  ? 'bg-red-500/15 border-red-400/50 text-red-200'
                  : b.tone === 'warn'
                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                    : b.tone === 'ok'
                      ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-200'
                      : b.tone === 'boost'
                        ? 'bg-sky-500/12 border-sky-400/40 text-sky-200'
                        : 'bg-slate-800/80 border-slate-700 text-slate-300'
              }`}
            >
              {b.tone === 'danger' || b.tone === 'warn' ? (
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              ) : b.tone === 'info' ? (
                <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              )}
              <div>
                <div className="font-semibold">{b.label}</div>
                <div className="text-[11px] opacity-85 mt-0.5">{b.detail}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Spec Inputs */}
        <div className="mt-4 space-y-4">
          {/* 1. 돌파 (0~6) */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              공명 체인 (돌파): <span className="font-display text-sky-300">{activeSpec.sequence}돌</span>
            </label>
            <div className="grid grid-cols-7 gap-1">
              {[0, 1, 2, 3, 4, 5, 6].map((seq) => (
              <button
                key={seq}
                type="button"
                aria-pressed={activeSpec.sequence === seq}
                onClick={() => setResonatorSpec(activeRes.name, { sequence: seq })}
                className={`py-1.5 rounded-lg font-display text-xs font-bold border cursor-pointer transition-colors duration-150 ${
                  activeSpec.sequence === seq
                    ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                    : 'bg-slate-900/85 border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-500'
                }`}
              >
                S{seq}
              </button>
              ))}
            </div>
          </div>

          {/* 2. 레벨 */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-300">
                레벨: <span className="font-display text-slate-100">Lv.{activeSpec.level}</span>
              </label>
              <div className="flex gap-1">
                {[50, 70, 80, 90].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setResonatorSpec(activeRes.name, { level: lv })}
                    className={`px-2 py-0.5 rounded text-[11px] font-display border cursor-pointer ${
                      activeSpec.level === lv
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {lv}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="range"
              min={1}
              max={90}
              value={activeSpec.level}
              onChange={(e) =>
                setResonatorSpec(activeRes.name, { level: Number(e.target.value) })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* 3. 공명 효율 (ER % — 무기·에코 기반 자동 합산 + 수동 보정 가능) */}
          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5 flex-wrap">
                <span>공명 효율 (ER)</span>
                <span
                  className={`font-display text-[10px] px-1.5 py-0.5 rounded border ${
                    isErAutoSynced
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                      : 'bg-amber-500/15 text-amber-200 border-amber-400/40'
                  }`}
                >
                  {isErAutoSynced ? '자동 계산' : '수동 입력'}
                </span>
                {activeRes.ijalki ? (
                  <span className="text-[11px] font-normal text-slate-400">
                    (기준: {activeRes.ijalki.erTarget})
                  </span>
                ) : activeRes.namuwikiGuide?.erTarget ? (
                  <span className="text-[11px] font-normal text-slate-400">
                    (참고: {activeRes.namuwikiGuide.erTarget})
                  </span>
                ) : null}
              </label>
              <div className="flex items-center gap-1 shrink-0">
                {!isErAutoSynced && (
                  <button
                    type="button"
                    onClick={() =>
                      setResonatorSpec(activeRes.name, { erPercent: erBreakdown.total })
                    }
                    className="px-1.5 py-1 rounded-md text-[10px] font-semibold bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/45 cursor-pointer whitespace-nowrap transition-colors duration-150"
                    title="무기·에코 세트·메인 에코·에코 스탯 합산값으로 즉시 맞춥니다"
                  >
                    자동 맞춤 ({erBreakdown.total}%)
                  </button>
                )}
                <input
                  type="number"
                  step={0.1}
                  min={100}
                  max={350}
                  value={activeSpec.erPercent}
                  onChange={(e) =>
                    setResonatorSpec(activeRes.name, {
                      erPercent: Math.max(100, Math.min(350, Number(e.target.value) || 100)),
                    })
                  }
                  className="w-16 px-2 py-1 text-right font-display text-xs rounded-lg bg-slate-900 border border-slate-700 text-sky-200 focus:outline-none focus:border-sky-400"
                />
                <span className="text-xs text-slate-400">%</span>
              </div>
            </div>
            <input
              type="range"
              min={100}
              max={310}
              step={0.5}
              value={Math.min(310, activeSpec.erPercent)}
              onChange={(e) =>
                setResonatorSpec(activeRes.name, { erPercent: Number(e.target.value) })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400 font-display">
              <span>기본 100%</span>
              {erBreakdown.weaponSubstat > 0 && (
                <span className="text-sky-300">+ 무기부옵 {erBreakdown.weaponSubstat}%</span>
              )}
              {erBreakdown.weaponPassive > 0 && (
                <span className="text-sky-300">+ 무기스킬 {erBreakdown.weaponPassive}%</span>
              )}
              {erBreakdown.echoSet2pc > 0 && (
                <span className="text-emerald-300">+ 에코2셋 {erBreakdown.echoSet2pc}%</span>
              )}
              {erBreakdown.mainEchoPassive > 0 && (
                <span className="text-emerald-300">+ 메인에코 {erBreakdown.mainEchoPassive}%</span>
              )}
              {erBreakdown.echoStats > 0 && (
                <span className="text-amber-200">+ 에코합산 {erBreakdown.echoStats}%</span>
              )}
              <span className="text-slate-200 font-semibold">= {erBreakdown.total}%</span>
            </div>
          </div>

          {/* 4. 무기 (4~5성, 3성 제외) & 재련 */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              장착 무기 ({activeRes.weaponType} · 4~5성)
            </label>
            <div className="flex gap-2">
              <select
                value={activeSpec.weaponName}
                onChange={(e) =>
                  setResonatorSpec(activeRes.name, { weaponName: e.target.value })
                }
                className="flex-1 min-w-0 px-2.5 py-2 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 cursor-pointer focus:outline-none focus:border-sky-400"
              >
                <option value="">미선택</option>
                <optgroup label="5성 무기">
                  {availableWeapons
                    .filter((w) => w.rarity === 5)
                    .map((w) => (
                      <option key={w.name} value={w.name}>
                        ★5 {w.name} ({w.substatType} {w.substatValue})
                      </option>
                    ))}
                </optgroup>
                <optgroup label="4성 무기">
                  {availableWeapons
                    .filter((w) => w.rarity === 4)
                    .map((w) => (
                      <option key={w.name} value={w.name}>
                        ★4 {w.name} ({w.substatType} {w.substatValue})
                      </option>
                    ))}
                </optgroup>
              </select>

              <select
                value={activeSpec.weaponRank}
                onChange={(e) =>
                  setResonatorSpec(activeRes.name, { weaponRank: Number(e.target.value) })
                }
                className="w-20 px-2 py-2 rounded-lg font-display text-xs bg-slate-900 border border-slate-700 text-amber-200 cursor-pointer focus:outline-none focus:border-sky-400"
                aria-label="무기 재련"
              >
                {[1, 2, 3, 4, 5].map((rk) => (
                  <option key={rk} value={rk}>
                    {rk}재련
                  </option>
                ))}
              </select>
            </div>
            {selectedWeapon && (
              <div className="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-100">
                    {selectedWeapon.name} (Lv.90 공 {selectedWeapon.lv90Atk})
                  </span>
                  <span className="text-sky-300">
                    {selectedWeapon.substatType} {selectedWeapon.substatValue}
                  </span>
                </div>
                <p className="text-slate-300/90 leading-relaxed line-clamp-3">
                  <RichText text={selectedWeapon.skillDesc} accentClass="text-sky-200" />
                </p>
              </div>
            )}
          </div>

          {/* 5. 에코 세트 & 메인 에코 (선택) */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                에코 세트 (선택)
              </label>
              <EchoSetSelect
                value={activeSpec.echoSet}
                onChange={(echoSet) =>
                  setResonatorSpec(activeRes.name, { echoSet })
                }
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                메인 에코 (선택)
              </label>
              <select
                value={activeSpec.mainEcho}
                onChange={(e) =>
                  setResonatorSpec(activeRes.name, { mainEcho: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-200 cursor-pointer"
              >
                {activeSpec.mainEcho &&
                  !SPECIAL_MAIN_ECHOES.includes(activeSpec.mainEcho) && (
                    <option value={activeSpec.mainEcho}>{activeSpec.mainEcho}</option>
                  )}
                {SPECIAL_MAIN_ECHOES.map((me) => (
                  <option key={me} value={me}>
                    {me}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 6. 공명자별 에코 스탯 OCR 개별 입력 */}
          <EchoOcrPanel resonatorName={activeRes.name} />
        </div>

        {/* Reference Box: 이잘키표 또는 나무위키 참고 기준 + 반주 + 체인 */}
        <div className="mt-5 pt-4 border-t border-slate-800 space-y-3 text-xs">
          {activeRes.ijalki ? (
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
              <div className="font-semibold text-sky-300">이잘키표 참고 기준</div>
              <div className="text-[11px] text-slate-300">
                추천 무기: {activeRes.ijalki.recommendedWeapons}
              </div>
              <div className="text-[11px] text-slate-300">
                추천 에코: {activeRes.ijalki.recommendedEcho}
              </div>
              <div className="text-[11px] text-slate-400">
                목표: 크확/크피 {activeRes.ijalki.targetCrit} · 주스탯 {activeRes.ijalki.targetMainStat}
              </div>
              {activeRes.ijalki.notes && activeRes.ijalki.notes !== '—' && (
                <div className="text-[11px] text-amber-200/90 pt-1">
                  메모: <RichText text={activeRes.ijalki.notes} accentClass="text-amber-100" />
                </div>
              )}
            </div>
          ) : activeRes.namuwikiGuide ? (
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-semibold ${
                    activeRes.investmentTier === 'upcoming_4_0_p2'
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {activeRes.namuwikiGuide.sourceLabel}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  이잘키표 미수록
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                추천 무기: {activeRes.namuwikiGuide.recommendedWeapons}
              </div>
              <div className="text-[11px] text-slate-300">
                추천 에코: {activeRes.namuwikiGuide.recommendedEcho}
              </div>
              {activeRes.namuwikiGuide.erTarget && (
                <div className="text-[11px] text-slate-400">
                  권장 공효 참고: {activeRes.namuwikiGuide.erTarget}
                </div>
              )}
              {activeRes.namuwikiGuide.notes && (
                <div className="text-[11px] text-amber-200/90 pt-1 leading-relaxed">
                  메모: <RichText text={activeRes.namuwikiGuide.notes} accentClass="text-amber-100" />
                </div>
              )}
            </div>
          ) : null}

          {activeRes.outroSkill && (
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
              <div className="font-semibold text-amber-300">
                반주 스킬 · {activeRes.outroSkill.name}
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                <RichText text={activeRes.outroSkill.desc} accentClass="text-amber-200" />
              </p>
            </div>
          )}

          <div>
            <button
              type="button"
              aria-expanded={showChains}
              onClick={() => setShowChains((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-700/80 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors duration-150"
            >
              <span>공명 체인 1~6돌 원문 보기</span>
              {showChains ? (
                <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </button>
            {showChains && (
              <div className="mt-2 space-y-1.5">
                {activeRes.chains.map((ch) => (
                  <div
                    key={ch.chain}
                    className={`p-2 rounded-lg border text-[11px] ${
                      activeSpec.sequence >= ch.chain
                        ? 'bg-sky-500/12 border-sky-400/40 text-slate-200'
                        : 'bg-slate-900/60 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="font-semibold text-slate-100">
                      S{ch.chain} · {ch.name}
                    </div>
                    <p className="mt-0.5 leading-relaxed">
                      <RichText text={ch.effect} accentClass="text-sky-200" />
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
