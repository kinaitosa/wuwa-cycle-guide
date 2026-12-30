import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { COMBAT_STATS_BY_NAME } from '../data';
import {
  createEmptyEchoOcrStats,
  mergeEchoOcrStats,
  parseEchoOcrLines,
} from '../engine/echoOcrParser';
import { useAppStore } from '../store/useAppStore';
import type { EchoOcrStats } from '../types/domain';

interface EchoOcrPanelProps {
  resonatorName: string;
}

export function hasSavedEchoOcr(echoOcr?: EchoOcrStats): boolean {
  if (!echoOcr) return false;
  return (
    echoOcr.atk > 0 ||
    echoOcr.hp > 0 ||
    echoOcr.def > 0 ||
    echoOcr.erPct > 0 ||
    echoOcr.critRatePct > 0 ||
    echoOcr.critDmgPct > 0 ||
    echoOcr.elementDmgPct > 0 ||
    echoOcr.basicDmgPct > 0 ||
    echoOcr.heavyDmgPct > 0 ||
    echoOcr.skillDmgPct > 0 ||
    echoOcr.libDmgPct > 0 ||
    echoOcr.echoDmgPct > 0
  );
}

export function EchoOcrPanel({ resonatorName }: EchoOcrPanelProps) {
  const { specs, setResonatorSpec } = useAppStore();
  const targetSpec = specs[resonatorName];
  const echoOcr: EchoOcrStats = targetSpec?.echoOcr ?? createEmptyEchoOcrStats();
  const hasStats = hasSavedEchoOcr(targetSpec?.echoOcr);

  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrMessage, setOcrMessage] = useState<string>('');
  const [rawOcrText, setRawOcrText] = useState<string>('');
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string | null>(null);
  const [syncDetectedEcho, setSyncDetectedEcho] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset transient OCR toast/preview when switching resonator
  useEffect(() => {
    setOcrMessage('');
    setRawOcrText('');
    setShowRawOcr(false);
    setOcrPreviewUrl(null);
  }, [resonatorName]);

  const updateEchoOcr = (patch: Partial<EchoOcrStats>) => {
    setResonatorSpec(resonatorName, {
      echoOcr: {
        ...echoOcr,
        ...patch,
      },
    });
  };

  const runOcrOnDataUrl = async (dataUrl: string) => {
    setOcrPreviewUrl(dataUrl);
    if (!window.wuwaOverlay?.ocrImageDataUrl) {
      setOcrMessage(
        '브라우저 미리보기 모드에서는 Windows 내장 OCR이 비활성화됩니다. 데스크톱 앱(Electron)에서 실행해 주세요.',
      );
      return;
    }
    setOcrLoading(true);
    setOcrMessage(`${resonatorName} 에코 스탯을 Windows 한국어 OCR로 읽는 중...`);
    try {
      const res = await window.wuwaOverlay.ocrImageDataUrl(dataUrl);
      if (!res.ok) {
        setOcrMessage(`OCR 실패: ${res.error ?? '알 수 없는 오류'}`);
        return;
      }
      if (!res.lines || res.lines.length === 0) {
        setOcrMessage(
          '이미지에서 텍스트를 찾지 못했습니다. 인게임 [에코] 탭의 스탯 영역이 선명하게 보이도록 캡처해 주세요.',
        );
        return;
      }

      const parsed = parseEchoOcrLines(res.lines);
      setRawOcrText(parsed.rawText);

      // 최신 스토어 상태를 기준으로 누적 병합 (중복되지 않은 기존 항목은 유지)
      const latestSpec = useAppStore.getState().specs[resonatorName];
      const latestEchoOcr = latestSpec?.echoOcr ?? createEmptyEchoOcrStats();
      const merged = mergeEchoOcrStats(latestEchoOcr, parsed);

      const specPatch: Parameters<typeof setResonatorSpec>[1] = { echoOcr: merged };
      if (syncDetectedEcho && parsed.stats.detectedEchoSet) {
        specPatch.echoSet = parsed.stats.detectedEchoSet;
      }
      if (syncDetectedEcho && parsed.stats.detectedMainEcho) {
        specPatch.mainEcho = parsed.stats.detectedMainEcho;
      }
      // setResonatorSpec 내부에서 무기·에코세트·메인에코·에코 스탯 기반으로 erPercent를 자동 합산 갱신
      setResonatorSpec(resonatorName, specPatch);

      const matchedSet = new Set(parsed.matchedFields);
      const summaryParts = [
        matchedSet.has('atk') ? `공 ${merged.atk}` : null,
        matchedSet.has('hp') ? `HP ${merged.hp}` : null,
        matchedSet.has('def') ? `방 ${merged.def}` : null,
        matchedSet.has('erPct') ? `공효 ${merged.erPct}%` : null,
        matchedSet.has('critRatePct') ? `크확 ${merged.critRatePct}%` : null,
        matchedSet.has('critDmgPct') ? `크피 ${merged.critDmgPct}%` : null,
        matchedSet.has('elementDmgPct') ? `속성 ${merged.elementDmgPct}%` : null,
        matchedSet.has('basicDmgPct') ? `일반 ${merged.basicDmgPct}%` : null,
        matchedSet.has('heavyDmgPct') ? `강공 ${merged.heavyDmgPct}%` : null,
        matchedSet.has('skillDmgPct') ? `스킬 ${merged.skillDmgPct}%` : null,
        matchedSet.has('libDmgPct') ? `해방 ${merged.libDmgPct}%` : null,
        matchedSet.has('echoDmgPct') ? `에코 ${merged.echoDmgPct}%` : null,
        matchedSet.has('detectedEchoSet') && parsed.stats.detectedEchoSet
          ? `세트: ${parsed.stats.detectedEchoSet}`
          : null,
        matchedSet.has('detectedMainEcho') && parsed.stats.detectedMainEcho
          ? `메인: ${parsed.stats.detectedMainEcho}`
          : null,
      ].filter(Boolean);

      setOcrMessage(
        summaryParts.length > 0
          ? `[${resonatorName}] 누적 반영 완료 (${summaryParts.join(' · ')}) · 기존 비겹침 항목 유지`
          : '텍스트를 읽었으나 에코 스탯 항목을 찾지 못했습니다. 아래 [OCR 원문 보기]를 확인해 주세요.',
      );
    } catch (err) {
      setOcrMessage(
        `OCR 오류: ${err instanceof Error ? err.message : '실행 중 문제가 발생했습니다.'}`,
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setOcrMessage('이미지 파일(PNG, JPG, WEBP)만 인식할 수 있습니다.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        runOcrOnDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const latestFileHandlerRef = useRef(handleImageFile);
  latestFileHandlerRef.current = handleImageFile;

  // Ctrl+V clipboard image paste listener for the currently selected resonator
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            latestFileHandlerRef.current(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleImageFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleImageFile(file);
  };

  const handleFillSampleEndgameEcho = () => {
    const profile = COMBAT_STATS_BY_NAME[resonatorName];
    const isHpScaler = profile?.primaryScalingStat === 'HP';
    const isDefScaler = profile?.primaryScalingStat === '방어력';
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
    setOcrMessage(
      `[${resonatorName}] 종결 평균 샘플 에코 스탯을 채웠습니다. 본인 캡처를 Ctrl+V로 덮어쓸 수 있습니다.`,
    );
  };

  return (
    <div className="pt-4 border-t border-slate-800 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
          <ClipboardPaste className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          에코 스탯 OCR ({resonatorName})
          <span
            className={`font-display text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${
              hasStats
                ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/45'
                : 'bg-slate-900 text-slate-400 border-slate-700'
            }`}
          >
            {hasStats ? '입력됨' : '미입력'}
          </span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleFillSampleEndgameEcho}
            className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-amber-200 border border-slate-700 cursor-pointer transition-colors duration-150"
            title="종결급 에코 평균 수치로 빠르게 채워봅니다"
          >
            샘플
          </button>
          <button
            type="button"
            onClick={() => {
              updateEchoOcr(createEmptyEchoOcrStats());
              setOcrMessage('');
              setRawOcrText('');
            }}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[10px] bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer transition-colors duration-150"
            title="이 공명자의 에코 합산 스탯을 초기화합니다"
          >
            <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
            초기화
          </button>
        </div>
      </div>

      {/* Paste / Drop Zone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className="p-2.5 rounded-xl border-2 border-dashed border-slate-700 hover:border-sky-400/70 bg-slate-950/65 cursor-pointer transition-colors duration-150 text-center space-y-1"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        {ocrLoading ? (
          <div className="flex items-center justify-center gap-2 py-1 text-xs text-sky-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            Windows 내장 한국어 OCR 분석 중...
          </div>
        ) : (
          <>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-200">
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              [{resonatorName}] 인게임 에코 탭 캡처 후{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 font-display text-[10px]">
                Ctrl+V
              </kbd>
            </div>
            <p className="text-[10px] text-slate-400">
              기본 에코 탭 + ••• 상세 창을 연속 붙여넣기하면 비겹침 항목이 누적 병합됩니다
            </p>
          </>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px]">
        <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={syncDetectedEcho}
            onChange={(e) => setSyncDetectedEcho(e.target.checked)}
            className="accent-sky-400"
          />
          인식된 에코 세트·메인 에코 자동 반영 (공효는 상시 자동 합산)
        </label>
        {ocrPreviewUrl && (
          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300 shrink-0">
            <ImageIcon className="w-3 h-3" aria-hidden="true" />
            로드됨
          </span>
        )}
      </div>

      {ocrMessage && (
        <div className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-sky-200 leading-snug space-y-1.5">
          <div>{ocrMessage}</div>
          {rawOcrText && (
            <div>
              <button
                type="button"
                aria-expanded={showRawOcr}
                onClick={() => setShowRawOcr((v) => !v)}
                className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-sky-200 cursor-pointer"
              >
                {showRawOcr ? (
                  <ChevronUp className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                )}
                OCR 인식 원문 {showRawOcr ? '접기' : '보기'}
              </button>
              {showRawOcr && (
                <pre className="mt-1 p-2 rounded bg-slate-950/90 border border-slate-800 text-[10px] text-slate-300 whitespace-pre-wrap max-h-28 overflow-y-auto font-mono">
                  {rawOcrText}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {/* Editable 6 Core Echo Stats */}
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
          <div key={k} className="space-y-0.5">
            <label className="block text-[10px] text-slate-400">{lbl}</label>
            <div className="relative">
              <input
                type="number"
                step={unit === '%' ? 0.1 : 1}
                value={Number(echoOcr[k] ?? 0)}
                onChange={(e) =>
                  updateEchoOcr({ [k]: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-2 py-1 pr-5 rounded-lg font-display text-xs bg-slate-950/80 border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-400"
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

      {/* 3-Cost Element Bonus + Skill Type Substat Bonuses */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold text-slate-300">
            에코 속성 피증 (3코)
          </span>
          <div className="flex items-center gap-1">
            {[0, 30, 60].map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={echoOcr.elementDmgPct === v}
                onClick={() => updateEchoOcr({ elementDmgPct: v })}
                className={`px-2 py-0.5 rounded text-[10px] font-display border cursor-pointer transition-colors duration-150 ${
                  echoOcr.elementDmgPct === v
                    ? 'bg-sky-500/22 border-sky-400 text-sky-200 font-bold'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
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
                className="w-full px-1.5 py-1 rounded font-display text-[11px] bg-slate-950/80 border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
