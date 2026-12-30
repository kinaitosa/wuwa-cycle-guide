import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatBytes } from '../engine/updater';
import type {
  AppRuntimeInfo,
  UpdateCheckResult,
  UpdateProgressEvent,
} from '../types/electron';
import { RichText } from './RichText';

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
  appInfo: AppRuntimeInfo | null;
  checkResult: UpdateCheckResult | null;
  checking: boolean;
  progress: UpdateProgressEvent | null;
  downloading: boolean;
  manualSavedPath: string | null;
  applyError: string | null;
  onCheckNow: () => void;
  onDownloadAndApply: () => void;
  onLaunchDownloaded: (openFolderOnly?: boolean) => void;
  onOpenReleasePage: () => void;
  onOpenUserDataFolder: () => void;
}

function renderReleaseLines(markdown: string) {
  const lines = markdown
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l, idx, arr) => l.trim() !== '' || (idx > 0 && arr[idx - 1].trim() !== ''));

  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={idx} className="h-1.5" />;
    }
    if (trimmed.startsWith('### ')) {
      return (
        <div key={idx} className="text-xs font-bold text-sky-300 pt-2 first:pt-0">
          {trimmed.slice(4)}
        </div>
      );
    }
    if (trimmed.startsWith('## ')) {
      return (
        <div key={idx} className="text-sm font-bold text-slate-100 pt-1 first:pt-0">
          {trimmed.slice(3)}
        </div>
      );
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={idx} className="flex items-start gap-2 text-[11px] text-slate-300 leading-relaxed pl-1">
          <span className="text-sky-400 mt-0.5 shrink-0">•</span>
          <span>
            <RichText text={trimmed.slice(2)} accentClass="text-sky-200" />
          </span>
        </div>
      );
    }
    return (
      <p key={idx} className="text-[11px] text-slate-300 leading-relaxed">
        <RichText text={trimmed} accentClass="text-sky-200" />
      </p>
    );
  });
}

export function UpdateModal({
  open,
  onClose,
  appInfo,
  checkResult,
  checking,
  progress,
  downloading,
  manualSavedPath,
  applyError,
  onCheckNow,
  onDownloadAndApply,
  onLaunchDownloaded,
  onOpenReleasePage,
  onOpenUserDataFolder,
}: UpdateModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !downloading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, downloading, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const currentVersion = checkResult?.currentVersion ?? appInfo?.version ?? '0.1.1';
  const latestVersion = checkResult?.latestVersion ?? currentVersion;
  const isAvailable = checkResult?.status === 'available';
  const isUpToDate = checkResult?.status === 'up-to-date';
  const isError = checkResult?.status === 'error';
  const isPortable = checkResult?.isPortableRuntime ?? appInfo?.isPortableRuntime ?? false;
  const isElectron = Boolean(window.wuwaOverlay?.isElectron);

  const publishedDate = checkResult?.publishedAt
    ? new Date(checkResult.publishedAt).toLocaleDateString('ko-KR')
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
      onClick={() => {
        if (!downloading) onClose();
      }}
    >
      <div
        className="w-full max-w-xl ui-panel rounded-2xl border border-slate-700/80 shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/18 border border-sky-400/45 flex items-center justify-center text-sky-300">
              <ArrowUpCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="update-modal-title" className="text-sm font-bold text-slate-100">
                프로그램 업데이트 관리
              </h2>
              <p className="text-[11px] text-slate-400">
                GitHub Releases (kinaitosa/wuwa-cycle-guide) 기준
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={downloading}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition-colors"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Version Summary Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800">
              <div className="text-[11px] text-slate-400">현재 설치 버전</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-display text-base font-bold text-slate-100">
                  v{currentVersion}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  {isPortable ? '포터블 EXE' : isElectron ? '로컬/개발 실행' : '웹 미리보기'}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800">
              <div className="text-[11px] text-slate-400">GitHub 최신 릴리스</div>
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                {checking ? (
                  <span className="text-xs text-sky-300 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    확인 중...
                  </span>
                ) : isError ? (
                  <span className="text-xs font-semibold text-rose-300">조회 실패</span>
                ) : (
                  <>
                    <span
                      className={`font-display text-base font-bold ${
                        isAvailable ? 'text-emerald-300' : 'text-sky-200'
                      }`}
                    >
                      v{latestVersion}
                    </span>
                    {publishedDate && (
                      <span className="text-[10px] text-slate-400 font-display">
                        {publishedDate}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Status Banner */}
          {!checking && isAvailable && (
            <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-400/45 flex items-start gap-2.5 text-xs text-emerald-100">
              <Download className="w-4 h-4 text-emerald-300 mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-bold">
                  새 버전 v{latestVersion} 업데이트가 준비되었습니다!
                </div>
                <div className="text-[11px] text-emerald-200/85">
                  {checkResult?.assetName ? (
                    <>
                      파일: <span className="font-display">{checkResult.assetName}</span> (
                      {formatBytes(checkResult.assetSize)})
                    </>
                  ) : (
                    'GitHub 릴리스 페이지에서 최신 포터블 실행 파일을 내려받을 수 있습니다.'
                  )}
                </div>
              </div>
            </div>
          )}

          {!checking && isUpToDate && (
            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/35 flex items-center gap-2.5 text-xs text-sky-100">
              <CheckCircle2 className="w-4 h-4 text-sky-300 shrink-0" />
              <span>현재 최신 버전(v{currentVersion})을 사용 중입니다.</span>
            </div>
          )}

          {!checking && (isError || applyError) && (
            <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-400/45 flex items-start gap-2.5 text-xs text-rose-100">
              <AlertTriangle className="w-4 h-4 text-rose-300 mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold">업데이트 확인/적용 중 오류</div>
                <div className="text-[11px] text-rose-200/90 mt-0.5">
                  {applyError || checkResult?.error}
                </div>
              </div>
            </div>
          )}

          {/* Data Preservation & Backup Guarantee */}
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1.5 text-[11px] text-slate-300">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                사용자 데이터 보존 및 자동 백업 정책
              </span>
              {isElectron && (
                <button
                  type="button"
                  onClick={onOpenUserDataFolder}
                  className="text-[10px] text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <HardDrive className="w-3 h-3" />
                  데이터 폴더 열기
                </button>
              )}
            </div>
            <ul className="space-y-1 text-slate-400 pl-1">
              <li>
                • <strong className="text-slate-200">보유 공명자·스펙·에코 OCR·선호 파티·커스텀 사이클·오버레이 설정</strong>은 고정 앱 데이터 폴더(
                <span className="font-display text-slate-300">%APPDATA%\wuwa-cycle-guide</span>)에 자동 저장되어 새 버전 실행 시 그대로 이어집니다.
              </li>
              <li>
                • 업데이트 시 기존 실행 파일은 삭제하지 않고 같은 폴더의{' '}
                <span className="font-display text-emerald-300">_backup</span> 폴더로 안전하게 이동한 뒤 새 버전이 자동 실행됩니다.
              </li>
              {!isPortable && isElectron && (
                <li className="text-amber-200/90">
                  • 현재 개발/비포터블 모드로 실행 중이므로 다운로드 폴더에 최신 포터블 EXE를 저장한 뒤 바로 실행할 수 있습니다.
                </li>
              )}
            </ul>
          </div>

          {/* Download Progress */}
          {(downloading || progress) && (
            <div className="p-3 rounded-xl bg-slate-900/90 border border-sky-500/40 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-sky-200">
                  {progress?.message || '업데이트 준비 중...'}
                </span>
                <span className="font-display text-sky-300 font-bold">
                  {progress?.percent ?? 0}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-150"
                  style={{ width: `${Math.max(2, Math.min(100, progress?.percent ?? 0))}%` }}
                />
              </div>
              {progress && progress.totalBytes > 0 && (
                <div className="text-[10px] font-display text-slate-400 text-right">
                  {formatBytes(progress.downloadedBytes)} / {formatBytes(progress.totalBytes)}
                </div>
              )}
            </div>
          )}

          {/* Manual Launch Box (when non-portable download succeeded) */}
          {manualSavedPath && !downloading && (
            <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-400/45 space-y-2">
              <div className="text-xs font-semibold text-emerald-200">
                포터블 실행 파일 다운로드 완료
              </div>
              <div className="text-[11px] font-display text-slate-300 break-all">
                {manualSavedPath}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onLaunchDownloaded(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer transition-colors"
                >
                  새 버전 바로 실행 (현재 앱 종료)
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchDownloaded(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  폴더 열기
                </button>
              </div>
            </div>
          )}

          {/* Release Notes */}
          {checkResult?.releaseNotes && (
            <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-400">
                릴리스 변경 내역 ({checkResult.releaseName || `v${latestVersion}`})
              </div>
              <div className="max-h-48 overflow-y-auto pr-1 space-y-1">
                {renderReleaseLines(checkResult.releaseNotes)}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={checking || downloading}
              onClick={onCheckNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              다시 확인
            </button>
            <button
              type="button"
              onClick={onOpenReleasePage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              GitHub 릴리스
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isElectron && isAvailable && checkResult?.assetUrl && (
              <button
                type="button"
                disabled={downloading}
                onClick={onDownloadAndApply}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-50 cursor-pointer shadow-[0_0_16px_rgba(16,185,129,0.28)] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading
                  ? `업데이트 중... ${progress?.percent ?? 0}%`
                  : isPortable
                    ? `v${latestVersion} 자동 업데이트 · 재실행`
                    : `v${latestVersion} 포터블 다운로드`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
