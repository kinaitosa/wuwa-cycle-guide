import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FileText,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { RESONATORS, ROTATIONS_DB } from '../data';
import { synthesizeCustomRotation } from '../engine/cycleEngine';
import {
  buildSafeCycleFilename,
  deriveMembersFromSteps,
  parseCycleFromJson,
  serializeCycleToJson,
} from '../engine/cycleIo';
import { useAppStore } from '../store/useAppStore';
import type { CyclePhase, PartyRotation, RotationStep } from '../types/domain';

const QUICK_TOKENS = [
  '변주',
  '교대',
  '평3',
  '강공',
  'E',
  '강E',
  'R',
  'Q',
  '점프',
  '회피',
  '조화파괴',
  '반주→1',
  '반주→2',
  '반주→3',
  '퀵스왑→1',
  '퀵스왑→2',
  '퀵스왑→3',
];

function parseActionsInput(raw: string): string[] {
  const protectedText = raw
    .replace(/(반주|퀵스왑|교대)\s*→\s*([^\s,→>]+)/g, '$1__OUTRO_ARROW__$2')
    .replace(/(반주|퀵스왑|교대)\s*→(?=\s*$|\s*,)/g, '$1__OUTRO_ARROW__');
  return protectedText
    .split(/[→,>]+/)
    .map((t) => t.trim().replace(/__OUTRO_ARROW__/g, '→'))
    .filter(Boolean);
}

export function EditorPage() {
  const {
    specs,
    customRotations,
    customPartyMembers,
    selectedRotationId,
    selectRotation,
    upsertCustomRotation,
    deleteCustomRotation,
  } = useAppStore();

  const [listFilter, setListFilter] = useState<'ALL' | 'OWNED'>('ALL');

  const allRotations = useMemo(
    () => [...customRotations, ...ROTATIONS_DB.partyRotations],
    [customRotations],
  );

  const visibleRotations = useMemo(() => {
    if (listFilter === 'ALL') return allRotations;
    return allRotations.filter((rot) => rot.members.every((m) => specs[m]?.owned));
  }, [allRotations, listFilter, specs]);

  const selectedSource = useMemo(
    () =>
      allRotations.find((r) => r.id === selectedRotationId) ??
      ROTATIONS_DB.partyRotations[0],
    [allRotations, selectedRotationId],
  );

  const [draft, setDraft] = useState<PartyRotation>(() => cloneForEdit(selectedSource));
  const [editPhase, setEditPhase] = useState<CyclePhase>('loop');
  const [savedToast, setSavedToast] = useState<string>('');

  const hasSeparateOpening = Boolean(draft.openingSteps && draft.openingSteps.length > 0);

  useEffect(() => {
    setDraft(cloneForEdit(selectedSource));
    setEditPhase('loop');
  }, [selectedSource.id]);

  function cloneForEdit(src: PartyRotation): PartyRotation {
    return {
      ...src,
      memo: src.memo ?? '',
      members: [...src.members],
      warnings: [...src.warnings],
      openingSteps:
        src.openingSteps && src.openingSteps.length > 0
          ? src.openingSteps.map((s) => ({ ...s, actions: [...s.actions] }))
          : undefined,
      loopSteps: src.loopSteps.map((s) => ({ ...s, actions: [...s.actions] })),
    };
  }

  const handleToggleSeparateOpening = () => {
    if (hasSeparateOpening) {
      setDraft((prev) => ({ ...prev, openingSteps: undefined }));
      setEditPhase('loop');
    } else {
      setDraft((prev) => ({
        ...prev,
        openingSteps: prev.loopSteps.map((s, idx) => ({
          ...s,
          actions: s.actions.map((a, ai) =>
            idx === 0 && ai === 0 && a.startsWith('변주') ? '교대(예열)' : a,
          ),
        })),
      }));
      setEditPhase('opening');
    }
  };

  const handleLoadRotation = (rot: PartyRotation) => {
    selectRotation(rot.id);
    setDraft(cloneForEdit(rot));
    setSavedToast('');
  };

  const handleCreateNew = () => {
    const synth = synthesizeCustomRotation(customPartyMembers);
    const fresh: PartyRotation = {
      ...synth,
      id: `custom_${Date.now()}`,
      name: `${customPartyMembers.join(' + ')} (새 커스텀)`,
      archetype: '커스텀',
      durationSource: 'user_custom',
      openingNote: '커스텀 사이클입니다.',
      memo: '',
      isCustom: true,
    };
    setDraft(cloneForEdit(fresh));
    setSavedToast('');
  };

  const activeList = editPhase === 'opening' ? draft.openingSteps ?? [] : draft.loopSteps;

  const mutatePhaseSteps = (updater: (list: RotationStep[]) => RotationStep[]) => {
    setDraft((prev) => {
      const targetKey = editPhase === 'opening' ? 'openingSteps' : 'loopSteps';
      const curList = [...(prev[targetKey] ?? [])];
      const nextList = updater(curList);
      const loopForMembers = targetKey === 'loopSteps' ? nextList : prev.loopSteps;
      const members = deriveMembersFromSteps(
        loopForMembers.length > 0 ? loopForMembers : nextList,
        prev.members,
      );
      return {
        ...prev,
        [targetKey]: nextList,
        members: members.length > 0 ? members : prev.members,
      };
    });
  };

  const updateStep = (idx: number, patch: Partial<RotationStep>) => {
    mutatePhaseSteps((list) => {
      list[idx] = { ...list[idx], ...patch };
      return list;
    });
  };

  const addQuickswapStep = (slot: 1 | 2 | 3) => {
    mutatePhaseSteps((list) => {
      // 같은 슬롯 번호에 이미 배정된 공명자를 우선 재사용 (퀵스왑 편의)
      const existingForSlot =
        list.find((s) => s.slot === slot)?.resonator ??
        draft.loopSteps.find((s) => s.slot === slot)?.resonator ??
        customPartyMembers[slot - 1] ??
        RESONATORS[0].name;
      const newStep: RotationStep = {
        slot,
        resonator: existingForSlot,
        actions: ['교대', 'E', '퀵스왑'],
        estimatedSec: 2.0,
        note: '',
      };
      return [...list, newStep];
    });
  };

  const duplicateStep = (idx: number) => {
    mutatePhaseSteps((list) => {
      const target = list[idx];
      if (!target) return list;
      const copy: RotationStep = { ...target, actions: [...target.actions] };
      list.splice(idx + 1, 0, copy);
      return list;
    });
  };

  const moveStep = (idx: number, delta: -1 | 1) => {
    mutatePhaseSteps((list) => {
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= list.length) return list;
      const [item] = list.splice(idx, 1);
      list.splice(nextIdx, 0, item);
      return list;
    });
  };

  const removeStep = (idx: number) => {
    mutatePhaseSteps((list) => {
      if (list.length <= 1) return list;
      list.splice(idx, 1);
      return list;
    });
  };

  const appendToken = (idx: number, token: string) => {
    const cur = activeList[idx];
    if (!cur) return;
    updateStep(idx, { actions: [...cur.actions, token] });
  };

  const handleSave = () => {
    const id = draft.isCustom ? draft.id : `custom_${Date.now()}`;
    const toSave: PartyRotation = {
      ...draft,
      id,
      isCustom: true,
      name: draft.isCustom ? draft.name : `${draft.name} (수정본)`,
    };
    upsertCustomRotation(toSave);
    setDraft(toSave);
    setSavedToast('커스텀 사이클이 저장되고 현재 활성 사이클로 선택되었습니다.');
  };

  const handleExportCycle = async () => {
    const jsonText = serializeCycleToJson(draft);
    const filename = buildSafeCycleFilename(draft.name);
    if (window.wuwaOverlay?.saveCycleDialog) {
      const res = await window.wuwaOverlay.saveCycleDialog(jsonText, filename);
      if (res.saved) {
        setSavedToast(`사이클 내보내기 완료: ${res.filePath}`);
      }
      return;
    }
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setSavedToast(`사이클 JSON 파일을 다운로드했습니다: ${filename}`);
  };

  const handleImportCycle = async () => {
    const applyImported = (text: string, sourceLabel: string) => {
      const parsed = parseCycleFromJson(text);
      if (!parsed.ok) {
        setSavedToast(`불러오기 실패: ${parsed.error}`);
        return;
      }
      upsertCustomRotation(parsed.cycle);
      setDraft(cloneForEdit(parsed.cycle));
      setSavedToast(
        `사이클 불러오기 완료(${sourceLabel}): "${parsed.cycle.name}" (${parsed.cycle.loopSteps.length}스텝)`,
      );
    };

    if (window.wuwaOverlay?.openCycleDialog) {
      const res = await window.wuwaOverlay.openCycleDialog();
      if (!res) return;
      applyImported(res.text, res.name);
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      applyImported(text, file.name);
    };
    input.click();
  };

  return (
    <div className="h-full flex gap-4 min-h-0">
      {/* Left: Rotation List */}
      <div className="w-72 shrink-0 flex flex-col ui-panel rounded-2xl p-3.5 min-h-0">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-bold text-slate-100">
            사이클 목록 ({visibleRotations.length})
          </h2>
          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/50 cursor-pointer transition-colors duration-150"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            신규
          </button>
        </div>

        <div className="flex items-center gap-1 mb-2.5">
          {(
            [
              ['OWNED', '보유 3/3만'],
              ['ALL', '전체'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              aria-pressed={listFilter === k}
              onClick={() => setListFilter(k)}
              className={`flex-1 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors duration-150 ${
                listFilter === k
                  ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/50 font-semibold'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-slate-100 hover:border-slate-500'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {visibleRotations.map((rot) => {
            const ownedCnt = rot.members.filter((m) => specs[m]?.owned).length;
            return (
              <div
                key={rot.id}
                onClick={() => handleLoadRotation(rot)}
                className={`p-2.5 rounded-xl border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                  draft.id === rot.id
                    ? 'bg-sky-500/18 border-sky-400'
                    : 'bg-slate-900/70 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {rot.name}
                    </span>
                    {rot.memo?.trim() && (
                      <span
                        className="inline-flex items-center px-1 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/35 shrink-0"
                        title="전체 사이클 메모가 작성되어 있습니다"
                      >
                        <FileText className="w-2.5 h-2.5" aria-hidden="true" />
                      </span>
                    )}
                    <span
                      className={`font-display text-[9px] px-1 py-0.5 rounded shrink-0 ${
                        ownedCnt === rot.members.length
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {ownedCnt}/{rot.members.length}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                    {rot.members.join(' · ')}
                  </div>
                </div>
                {rot.isCustom && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteCustomRotation(rot.id);
                    }}
                    className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-300 cursor-pointer shrink-0"
                    title="커스텀 사이클 삭제"
                    aria-label="삭제"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Editor Form */}
      <div className="flex-1 min-w-0 ui-panel rounded-2xl p-4 overflow-y-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-100">
                커스텀 사이클 편집기
              </h2>
              {activeList.length > 3 && (
                <span className="text-[10px] font-display font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/50">
                  퀵스왑 {activeList.length}스텝
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              기본 3-2-1부터 4스텝 이상 퀵스왑까지 슬롯을 자유롭게 추가·순서 변경하고 JSON으로 내보내기/불러오기할 수 있습니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleImportCycle}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors"
              title="JSON 파일에서 공유·백업된 사이클을 불러옵니다"
            >
              <Upload className="w-3.5 h-3.5" />
              불러오기
            </button>
            <button
              type="button"
              onClick={handleExportCycle}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors"
              title="현재 편집 중인 사이클만 단독 JSON 파일로 내보냅니다"
            >
              <Download className="w-3.5 h-3.5" />
              내보내기
            </button>
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  id: `custom_${Date.now()}`,
                  isCustom: true,
                  name: `${prev.name} 복사본`,
                }))
              }
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              복제
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              저장 및 오버레이 적용
            </button>
          </div>
        </div>

        {savedToast && (
          <div className="px-3 py-2 rounded-xl bg-emerald-500/18 border border-emerald-400/50 text-xs text-emerald-200">
            {savedToast}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              사이클 이름
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              아키타입 태그
            </label>
            <input
              type="text"
              value={draft.archetype}
              onChange={(e) => setDraft({ ...draft, archetype: e.target.value })}
              className="w-full px-3 py-2 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        {/* Whole-cycle Memo (separate from per-step note) */}
        <div className="p-3 rounded-xl bg-slate-900/65 border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="custom-cycle-memo"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200"
            >
              <FileText className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
              전체 사이클 메모
            </label>
            <span className="text-[10px] text-slate-400">
              스텝별 참고 메모와 별도 · 파티 & 사이클 화면 및 JSON 내보내기에 함께 저장
            </span>
          </div>
          <textarea
            id="custom-cycle-memo"
            rows={3}
            value={draft.memo ?? ''}
            onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
            placeholder="예: 오프닝 퀵스왑 타이밍, 공명효율 전제(예: 모니에 240%+), 보스 패턴 대응 팁 등 전체 사이클 운영 설명을 자유롭게 기록하세요."
            className="w-full px-3 py-2 rounded-lg text-xs bg-slate-950/90 border border-slate-700/85 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 resize-y leading-relaxed"
          />
        </div>

        {/* Phase Tabs + Quickswap Slot Add Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {hasSeparateOpening ? (
              <>
                <button
                  type="button"
                  onClick={() => setEditPhase('opening')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    editPhase === 'opening'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  오프닝 (1사이클) · {(draft.openingSteps ?? []).length}스텝
                </button>
                <button
                  type="button"
                  onClick={() => setEditPhase('loop')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    editPhase === 'loop'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  루프 (2사이클+) · {draft.loopSteps.length}스텝
                </button>
                <button
                  type="button"
                  onClick={handleToggleSeparateOpening}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-200 border border-slate-700 cursor-pointer transition-colors"
                  title="별도 오프닝을 제거하고 단일 사이클로 통합합니다"
                >
                  별도 오프닝 제거
                </button>
              </>
            ) : (
              <>
                <span className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-sky-500/20 border border-sky-400 text-sky-200">
                  단일 사이클 · {draft.loopSteps.length}스텝
                </span>
                <button
                  type="button"
                  onClick={handleToggleSeparateOpening}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-400/45 cursor-pointer transition-colors"
                  title="오프닝(1사이클)이 루프와 크게 다를 때만 별도 오프닝을 추가합니다"
                >
                  <Plus className="w-3 h-3" />
                  별도 오프닝 추가
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 mr-0.5">퀵스왑 슬롯 추가:</span>
            {([3, 2, 1] as const).map((slotNum) => (
              <button
                key={slotNum}
                type="button"
                onClick={() => addQuickswapStep(slotNum)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/45 cursor-pointer transition-colors"
                title={`현재 페이즈 맨 아래에 슬롯 ${slotNum} 스텝을 추가합니다`}
              >
                <Plus className="w-3 h-3" />
                슬롯 {slotNum} 추가
              </button>
            ))}
          </div>
        </div>

        {/* Step Rows */}
        <div className="space-y-3">
          {activeList.map((step, idx) => (
            <div
              key={`${editPhase}-${idx}`}
              className="p-3.5 rounded-xl bg-slate-900/75 border border-slate-800 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                <div className="flex items-center gap-2">
                  <span className="font-display text-[11px] font-bold px-2 py-0.5 rounded bg-sky-500/18 text-sky-200 border border-sky-400/40">
                    STEP {idx + 1}
                  </span>
                  <span className="text-xs font-semibold text-slate-300">
                    슬롯 {step.slot} · {step.resonator}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveStep(idx, -1)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-300 cursor-pointer disabled:cursor-not-allowed"
                    title="위로 이동"
                    aria-label="스텝 위로 이동"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === activeList.length - 1}
                    onClick={() => moveStep(idx, 1)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-300 cursor-pointer disabled:cursor-not-allowed"
                    title="아래로 이동"
                    aria-label="스텝 아래로 이동"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateStep(idx)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    title="이 스텝 바로 아래에 복제"
                    aria-label="스텝 복제"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeList.length <= 1}
                    onClick={() => removeStep(idx)}
                    className="p-1 rounded bg-slate-800 hover:bg-rose-500/25 disabled:opacity-35 text-slate-300 hover:text-rose-200 cursor-pointer disabled:cursor-not-allowed"
                    title="이 스텝 삭제"
                    aria-label="스텝 삭제"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-400 mb-1">슬롯</label>
                  <select
                    value={step.slot}
                    onChange={(e) =>
                      updateStep(idx, { slot: Number(e.target.value) as 1 | 2 | 3 })
                    }
                    className="w-full px-2 py-1.5 rounded-lg font-display text-xs bg-slate-950 border border-slate-700 text-amber-200"
                  >
                    <option value={3}>슬롯 3</option>
                    <option value={2}>슬롯 2</option>
                    <option value={1}>슬롯 1</option>
                  </select>
                </div>

                <div className="col-span-4">
                  <label className="block text-[10px] text-slate-400 mb-1">공명자</label>
                  <select
                    value={step.resonator}
                    onChange={(e) => updateStep(idx, { resonator: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-950 border border-slate-700 text-slate-100"
                  >
                    {RESONATORS.map((r) => (
                      <option key={r.name} value={r.name}>
                        {r.name} ({r.element})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-400 mb-1">예상 초(s)</label>
                  <input
                    type="number"
                    step={0.5}
                    min={1}
                    max={30}
                    value={step.estimatedSec}
                    onChange={(e) =>
                      updateStep(idx, {
                        estimatedSec: Math.max(1, Number(e.target.value) || 4),
                      })
                    }
                    className="w-full px-2 py-1.5 rounded-lg font-display text-xs bg-slate-950 border border-slate-700 text-sky-200"
                  />
                </div>

                <div className="col-span-4">
                  <label className="block text-[10px] text-slate-400 mb-1">
                    참고 메모 (옵션 ON 시 표시)
                  </label>
                  <input
                    type="text"
                    value={step.note}
                    onChange={(e) => updateStep(idx, { note: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-950 border border-slate-700 text-slate-200"
                    placeholder="선택 1줄 팁"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  액션키 배치 (쉼표 `,` 또는 `→`로 구분 · 반주/교대 대상은{' '}
                  <span className="text-amber-300 font-semibold">반주→1 / 반주→2 / 반주→3</span> 또는 캐릭터명으로 지정)
                </label>
                <input
                  type="text"
                  value={step.actions.join(' → ')}
                  onChange={(e) => {
                    updateStep(idx, { actions: parseActionsInput(e.target.value) });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-950 border border-slate-700 text-sky-100 focus:outline-none focus:border-sky-400"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {QUICK_TOKENS.map((tk) => (
                    <button
                      key={tk}
                      type="button"
                      onClick={() => appendToken(idx, tk)}
                      className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer transition-colors ${
                        tk.startsWith('반주→') || tk.startsWith('퀵스왑→')
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/45'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                      }`}
                    >
                      + {tk}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
