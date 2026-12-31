export type ElementType = '기류' | '용융' | '응결' | '전도' | '인멸' | '회절';
export type WeaponType = '직검' | '대검' | '권총' | '권갑' | '증폭기';
export type InvestmentTier = 'ijalki' | 'minimal_investment' | 'upcoming_4_0_p2';

export interface SkillSummary {
  name: string;
  desc: string;
}

export interface ChainNode {
  chain: number;
  name: string;
  effect: string;
  tags: string[];
}

export interface IjalkiEntry {
  position: string;
  weaponType: string;
  recommendedWeapons: string;
  recommendedEcho: string;
  targetCrit: string;
  targetMainStat: string;
  erTarget: string;
  ultEnergy: string;
  notes: string;
}

export interface BuildGuideEntry {
  sourceLabel: string;
  position: string;
  recommendedWeapons: string;
  recommendedEcho: string;
  recommendedMainEcho?: string;
  erTarget?: string;
  notes?: string;
}

export interface Resonator {
  name: string;
  sourceFile: string;
  rarity: number;
  element: ElementType;
  weaponType: WeaponType;
  ijalki: IjalkiEntry | null;
  namuwikiGuide?: BuildGuideEntry | null;
  investmentTier: InvestmentTier;
  investmentNote?: string;
  ultEnergy: number | null;
  encoreId?: number;
  iconUrl?: string;
  introSkill: SkillSummary | null;
  outroSkill: SkillSummary | null;
  tuneBreakSkill: SkillSummary | null;
  chains: ChainNode[];
  skillMetrics?: Record<string, Record<string, string>>;
  hasOperationGuide: boolean;
}

export interface Weapon {
  name: string;
  rarity: number;
  weaponType: WeaponType;
  source: string;
  lv90Atk: number;
  substatType: string;
  substatValue: string;
  skillName: string | null;
  skillDesc: string;
  cycleTags: string[];
  encoreId?: number;
  iconUrl?: string;
}

export interface EchoSet {
  version: string;
  name: string;
  pieces: number[];
  effects: Record<string, string>;
  iconUrl?: string;
  sampleEchoes?: Array<{ id: number; name: string; iconUrl?: string }>;
}

export interface PartyMemberDetail {
  name: string;
  element: ElementType;
  rarity: number;
  weaponType: WeaponType;
  roles: string[];
  investmentTier: InvestmentTier;
  erTarget: string;
  ultEnergy: number | null;
}

export interface PartyPreset {
  id: string;
  name: string;
  archetype: string;
  members: string[];
  memberDetails: PartyMemberDetail[];
  alternatives: string[];
  summary: string;
  sources: string[];
}

export interface RotationStep {
  slot: 1 | 2 | 3;
  resonator: string;
  actions: string[];
  estimatedSec: number;
  note: string;
}

export interface PartyRotation {
  id: string;
  partyId: string | null;
  name: string;
  archetype: string;
  members: string[];
  durationSource: string;
  openingNote: string;
  memo?: string;
  openingSteps?: RotationStep[];
  loopSteps: RotationStep[];
  warnings: string[];
  isCustom?: boolean;
}

export interface SupportModule {
  id: string;
  resonator: string;
  variant: string;
  actions: string[];
  estimatedSec: number;
  durationSource: string;
  note: string;
}

export interface SpecRule {
  id: string;
  target: string;
  condition: string;
  effectType: string;
  value?: number;
  baseValue?: number;
  minValue?: number;
  recommended?: number;
  maxCap?: number;
  moduleId?: string;
  message: string;
}

export interface CharacterComboSnippet {
  comboLines: string[];
  summary: string;
}

export interface RotationsDatabase {
  version: string;
  generatedAt: string;
  durationNote: string;
  specRules: SpecRule[];
  supportModules: SupportModule[];
  partyRotations: PartyRotation[];
  characterCombos: Record<string, CharacterComboSnippet>;
}

export interface EchoOcrStats {
  hp: number;
  atk: number;
  def: number;
  erPct: number;
  critRatePct: number;
  critDmgPct: number;
  elementDmgPct: number;
  basicDmgPct: number;
  heavyDmgPct: number;
  skillDmgPct: number;
  libDmgPct: number;
  echoDmgPct: number;
  detectedMainEcho?: string;
  detectedEchoSet?: string;
  capturedAt?: string;
}

export interface CombatSkillEntry {
  id: string;
  name: string;
  skillName: string;
  skillCategory: string;
  damageType: string;
  scalingStat: '공격력' | 'HP' | '방어력';
  lv10Expr: string;
  lv10TotalPct: number;
}

export interface CombatStatProfile {
  name: string;
  encoreId: number;
  element: ElementType;
  weaponType: WeaponType;
  primaryScalingStat: '공격력' | 'HP' | '방어력';
  dealerStyle: 'nuke' | 'sustained' | 'support';
  baseStatsByLevel: Record<string, { hp: number; atk: number; def: number }>;
  inherentBonuses: {
    atkPct: number;
    hpPct: number;
    defPct: number;
    critRate: number;
    critDmg: number;
    elementDmgPct: number;
    healBonus: number;
  };
  skills: CombatSkillEntry[];
}

export interface UserResonatorSpec {
  owned: boolean;
  favorite: boolean;
  level: number;
  sequence: number; // 0 ~ 6
  weaponName: string;
  weaponRank: number; // 1 ~ 5
  erPercent: number; // 100 ~ 320
  echoSet: string;
  mainEcho: string;
  echoOcr?: EchoOcrStats;
}

export type OverlayLayout = 'slots-321' | 'horizontal-bar' | 'mini-line';
export type PhaseDisplayMode = 'toggle' | 'both';
export type CyclePhase = 'opening' | 'loop';
export type ProgressMode = 'static' | 'manual' | 'timer';
export type ActionDisplayMode = 'keybind' | 'korean' | 'both';
export type InputDeviceMode = 'keyboard' | 'xbox' | 'dualsense' | 'switch';

export type KeyHistoryTone =
  | 'slot'
  | 'skill'
  | 'liberation'
  | 'echo'
  | 'tuneBreak'
  | 'basic'
  | 'other';

export interface KeyHistoryItem {
  id: number;
  code: string;
  label: string;
  kind: 'press' | 'hold';
  count: number;
  tone: KeyHistoryTone;
  timestamp: number;
}

export interface InGameKeyBindings {
  skill: string;      // 공명 스킬 (기본 E)
  liberation: string; // 공명 해방 (기본 R)
  echo: string;       // 에코 스킬 (기본 Q)
  tuneBreak: string;  // 조화도 파괴 (선택 키, 비어있으면 '조화파괴')
}

export interface GamepadKeyBindings {
  basic: string;      // 일반 공격 / 강공 (기본 X)
  skill: string;      // 공명 스킬 (기본 Y)
  liberation: string; // 공명 해방 (기본 RT)
  echo: string;       // 에코 스킬 (기본 LB+X)
  tuneBreak: string;  // 조화도 파괴 (기본 B)
  jump: string;       // 점프 (기본 A)
  dodge: string;      // 회피 (기본 RB)
  slot1: string;      // 슬롯 1 교대 (기본 ↑)
  slot2: string;      // 슬롯 2 교대 (기본 →)
  slot3: string;      // 슬롯 3 교대 (기본 ↓)
}

export interface OverlayDisplayToggles {
  showNotes: boolean;
  showSpecBadges: boolean;
  showTimer: boolean;
  showNames: boolean;
  showHeader: boolean;
}

export interface OverlayHotkeys {
  togglePhase: string;
  toggleVisible: string;
  toggleLock: string;
  toggleActionTracker: string;
  nextStep: string;
  prevStep: string;
  toggleTimer: string;
  resetCycle: string;
}

export interface OverlaySettings {
  layout: OverlayLayout;
  phaseDisplayMode: PhaseDisplayMode;
  activePhase: CyclePhase;
  progressMode: ProgressMode;
  actionTrackerEnabled?: boolean;
  keyHistoryEnabled?: boolean;
  inputMode?: InputDeviceMode;
  actionDisplayMode: ActionDisplayMode;
  keyBindings: InGameKeyBindings;
  gamepadBindings?: GamepadKeyBindings;
  dualsenseBindings?: GamepadKeyBindings;
  switchBindings?: GamepadKeyBindings;
  opacity: number;
  hudOpacity?: number;
  scale: number;
  width: number;
  height: number;
  locked: boolean;
  visible: boolean;
  enableSingleKeyPhaseHotkey: boolean;
  displayToggles: OverlayDisplayToggles;
  hotkeys: OverlayHotkeys;
}

export interface SpecBadge {
  tone: 'ok' | 'warn' | 'danger' | 'info' | 'boost';
  label: string;
  detail: string;
}

export interface EvaluatedMemberSpec {
  resonatorName: string;
  erStatus: 'ok' | 'warn' | 'exempt' | 'minimal' | 'flexible';
  effectiveErTarget: number | null;
  erDeficit: number;
  badges: SpecBadge[];
  useVerinaFastModule: boolean;
  needsBatteryStep: boolean;
}

export interface ResolvedRotationStep extends RotationStep {
  actions: string[];
  originalActions: string[];
  evaluation: EvaluatedMemberSpec;
  batteryInserted: boolean;
  shortcutApplied?: string;
  isStarter?: boolean;
}

export interface ResolvedRotation {
  id: string;
  name: string;
  archetype: string;
  members: string[];
  openingNote: string;
  memo?: string;
  hasDistinctOpening: boolean;
  starterStep?: ResolvedRotationStep;
  openingSteps: ResolvedRotationStep[];
  loopSteps: ResolvedRotationStep[];
  warnings: string[];
  memberEvaluations: Record<string, EvaluatedMemberSpec>;
}

export interface RecommendedPartyItem {
  party: PartyPreset;
  ownedCount: number;
  missingMembers: string[];
  ownedAlternatives: string[];
  rotationId: string | null;
}
