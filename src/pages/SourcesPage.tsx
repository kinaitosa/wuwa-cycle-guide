import { useMemo } from 'react';
import {
  BookOpen,
  Database,
  ExternalLink,
  Info,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ECHO_SETS, PARTIES, RESONATORS, ROTATIONS_DB, WEAPONS } from '../data';
import { buildPartyGroups } from '../engine/partyGroups';

interface SourceEntry {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  snapshot: string;
  badge: string;
  badgeClass: string;
  coverage: string[];
}

const DATA_SOURCES: SourceEntry[] = [
  {
    id: 'ijalki',
    title: '아카라이브 명조 채널 위키 — 「이정도면 잘키웠다표」 (이잘키표)',
    subtitle: '권장 스펙 · 공명효율 기준선 · 조건부 예외 규칙 핵심 기준',
    url: 'https://arca.live/app-webview/w/wutheringwaves/%EC%9D%B4%EC%A0%95%EB%8F%84%EB%A9%B4%20%EC%9E%98%ED%82%A4%EC%9B%A0%EB%8B%A4%ED%91%9C',
    snapshot: '2026-12-28 기준 (51페이지 스냅샷)',
    badge: '스펙 기준표',
    badgeClass: 'bg-amber-500/18 text-amber-200 border-amber-400/45',
    coverage: [
      '공명자 48명의 권장 공격력/HP/방어력, 크리티컬, 공명효율 목표치 및 권장 에코 세트·메인 에코',
      '조건부 공효 예외(카를로타+절지 110%, 파수인+오류 230%, 구원·로코코 구름셋 -10%, 브렌트 250~280%, 모니에+불협화음 등)',
      '이잘키표 미등재 14명(4성 12명·감심·방랑자·전도)은 육성 재화 효율 기준에 따라 [최소 육성 권장]으로 구분',
    ],
  },
  {
    id: 'namuwiki',
    title: '나무위키 (Namuwiki) — 명조: 워더링 웨이브 공명자 · 무기 · 시스템 문서',
    subtitle: '스킬 메커니즘 · 이중모드 · 추천 파티 편성 · 콤보 운용 팁',
    url: 'https://namu.wiki/w/%EB%AA%85%EC%A1%B0:%20%EC%9B%8C%EB%8D%94%EB%A7%81%20%EC%9B%A8%EC%9D%B4%EB%B8%8C',
    snapshot: 'v4.0 「영원을 밝힐 불씨」 기준 (공명자 62종 · 무기 5종 · 시스템 2종 문서)',
    badge: '메커니즘 · 편성',
    badgeClass: 'bg-sky-500/18 text-sky-200 border-sky-400/45',
    coverage: [
      '공명자별 변주/반주/공명회로 효과 및 7명 이중모드(파동·불꽃·밀집·유지·서리·에코·합일·전자·고해·사죄) 구분',
      '4성·5성 무기 97종 스탯 및 무기 스킬 효과(3성 무기는 실전 미사용 원칙에 따라 제외)',
      '에코 세트 39종(1.X~4.X) 세트 효과, 추천 파티 편성 43종(30개 통합 그룹) 및 주요 콤보 운용 팁',
    ],
  },
  {
    id: 'encore',
    title: 'Encore.moe Database (API v2)',
    subtitle: '공명자 공식 메타데이터 · 출시 순서 · 스킬 수치 · 초상화 아이콘',
    url: 'https://encore.moe/',
    snapshot: 'v4.0 기준 동기화 (api-v2.encore.moe/api/ko)',
    badge: 'DB · 아이콘',
    badgeClass: 'bg-emerald-500/18 text-emerald-200 border-emerald-400/45',
    coverage: [
      '전체 공명자 63명(4.0 후반 예정 [루시엘] 포함) 공식 ID, 출시 순서(1.0 → 4.0) 및 로컬 WebP 초상화 번들',
      '공명 해방 에너지(궁통), 스킬 쿨타임, 협주 에너지 회복 수치 검증 및 보강',
      '오프라인 실행 시에도 즉시 표시되도록 초상화 아이콘을 앱 내부(public/icons/resonators)에 번들 포함',
    ],
  },
];

export function SourcesPage() {
  const partyGroups = useMemo(() => buildPartyGroups(PARTIES), []);

  const stats = useMemo(() => {
    const ijalkiCount = RESONATORS.filter((r) => r.investmentTier === 'ijalki').length;
    const minimalCount = RESONATORS.filter(
      (r) => r.investmentTier === 'minimal_investment',
    ).length;
    const upcomingCount = RESONATORS.length - ijalkiCount - minimalCount;
    return {
      resonators: RESONATORS.length,
      ijalkiCount,
      minimalCount,
      upcomingCount,
      weapons: WEAPONS.length,
      echoSets: ECHO_SETS.length,
      partyGroups: partyGroups.length,
      rawParties: PARTIES.length,
      presetRotations: ROTATIONS_DB.partyRotations.length,
      supportModules: ROTATIONS_DB.supportModules.length,
      specRules: ROTATIONS_DB.specRules.length,
    };
  }, [partyGroups]);

  const handleOpenExternal = (url: string) => {
    if (window.wuwaOverlay?.openExternalUrl) {
      window.wuwaOverlay.openExternalUrl(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-4">
      {/* Header & Dataset Overview */}
      <div className="ui-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-sky-400 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-100">
                데이터 출처 및 구축 기준 안내
              </h2>
              <span className="font-display text-[11px] px-2 py-0.5 rounded-full bg-amber-500/18 text-amber-200 border border-amber-400/45">
                명조 v4.0 「영원을 밝힐 불씨」
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-violet-500/18 text-violet-200 border border-violet-400/45">
                AI 제작 프로그램
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              WuWa Cycle Guide에 내장된 공명자 스펙·무기·에코·파티 편성·사이클 데이터의 출처와 검증 기준입니다.
            </p>
          </div>
          <div className="text-right text-[11px] text-slate-400 font-display">
            <div>데이터 정리 기준일: {ROTATIONS_DB.generatedAt}</div>
            <div>이잘키표 기준일: 2026-12-28</div>
          </div>
        </div>

        {/* Live Data Counts */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          {[
            {
              label: '공명자 DB',
              value: `${stats.resonators}명`,
              sub: `이잘키 ${stats.ijalkiCount} · 최소육성 ${stats.minimalCount} · 예정 ${stats.upcomingCount}`,
              accent: 'text-sky-300',
            },
            {
              label: '무기 DB (4~5성)',
              value: `${stats.weapons}종`,
              sub: '3성 무기 미포함',
              accent: 'text-amber-300',
            },
            {
              label: '에코 세트 DB',
              value: `${stats.echoSets}종`,
              sub: '1.X ~ 4.X 전 세트',
              accent: 'text-emerald-300',
            },
            {
              label: '통합 추천 파티',
              value: `${stats.partyGroups}그룹`,
              sub: `원본 추천 편성 ${stats.rawParties}종 통합`,
              accent: 'text-violet-300',
            },
            {
              label: '사이클 · 스펙 규칙',
              value: `${stats.presetRotations}프리셋`,
              sub: `서포터 모듈 ${stats.supportModules} · 규칙 ${stats.specRules}`,
              accent: 'text-rose-300',
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="p-3 rounded-xl ui-card space-y-1"
            >
              <div className="text-[11px] text-slate-300">{kpi.label}</div>
              <div className={`font-display text-lg font-bold ${kpi.accent}`}>
                {kpi.value}
              </div>
              <div className="text-[10px] text-slate-400">{kpi.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Primary Data Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {DATA_SOURCES.map((src) => (
          <div
            key={src.id}
            className="ui-panel hover:border-slate-600/80 transition-colors duration-150 rounded-2xl p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${src.badgeClass}`}
                >
                  {src.badge}
                </span>
                <span className="text-[10px] text-slate-400 font-display text-right">
                  {src.snapshot}
                </span>
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-100 leading-snug">
                  {src.title}
                </h3>
                <p className="text-[11px] text-slate-400 mt-1">{src.subtitle}</p>
              </div>

              <ul className="space-y-1.5 pt-1 border-t border-slate-800/80">
                {src.coverage.map((item, idx) => (
                  <li
                    key={idx}
                    className="text-xs text-slate-300 leading-relaxed flex items-start gap-1.5"
                  >
                    <Sparkles className="w-3 h-3 text-sky-400 shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => handleOpenExternal(src.url)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-sky-200 border border-slate-700 hover:border-sky-400/60 cursor-pointer transition-colors duration-150"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              원본 사이트 열기
            </button>
          </div>
        ))}
      </div>

      {/* Methodology & Disclaimers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="ui-panel rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Database className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            데이터 반영 원칙 및 참고사항
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
            <li className="flex items-start gap-2">
              <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-100">메카슈트 제외:</strong> 스트라이더 메카슈트는 필드 탐색 전용 시스템이므로 전투 사이클 구성에서 제외했습니다.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-100">예상 시간(초):</strong> 각 스텝의 초수(estimatedSec)는 타이머 페이스메이커용 초기 추정치이며, 인게임 실측 및 퀵스왑 숙련도에 맞게 [사이클 편집기]에서 자유롭게 수정할 수 있습니다.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-100">미확인 수치 처리:</strong> 4.0 후반 예정 공명자(루시엘) 등 공식 실측이 확정되지 않은 수치는 임의로 추정하지 않고 미확정으로 표기합니다.
              </span>
            </li>
          </ul>
        </div>

        <div className="ui-panel rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            안전성 및 저작권 고지
          </div>
          <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
            <p className="flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-violet-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-slate-100">AI 제작 프로그램 안내:</strong> 본 프로그램(WuWa Cycle Guide)은 <strong className="text-violet-200">AI(인공지능)를 활용해 설계·구현된 비영리 개인 유틸리티</strong>입니다. 내장된 사이클·대미지 계산 추정치에 게임 패치 반영 지연이나 미세 오차가 있을 수 있으므로 인게임 실측과 함께 참고용으로 활용해 주세요.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                본 프로그램은 게임 클라이언트 메모리 읽기·변조·후킹·자동 입력 매크로를 일체 사용하지 않는 순수 로컬 참조 가이드 및 Windows 투명 최상위 오버레이입니다.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                「명조: 워더링 웨이브(Wuthering Waves)」의 게임 명칭, 공명자 초상화, 스킬 용어 및 관련 지식재산권은 모두 <strong className="text-slate-100">KURO GAMES</strong>에 귀속됩니다.
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
