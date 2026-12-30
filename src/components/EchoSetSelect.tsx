import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Sparkles } from 'lucide-react';
import { ECHO_SETS } from '../data';
import { stripMarkdownBold } from './RichText';
import type { EchoSet } from '../types/domain';

interface EchoSetSelectProps {
  value: string;
  onChange: (echoSetName: string) => void;
}

function getLocalEchoSetIconSrc(echoSet: EchoSet | undefined): string | null {
  if (!echoSet?.iconUrl) return null;
  const cleanUrl = echoSet.iconUrl.split('?')[0];
  const fileName = cleanUrl.split('/').pop();
  return fileName ? `./icons/echo_sets/${fileName}` : echoSet.iconUrl;
}

function EchoSetIcon({
  echoSet,
  size = 'sm',
}: {
  echoSet: EchoSet | undefined;
  size?: 'sm' | 'md';
}) {
  const localSrc = getLocalEchoSetIconSrc(echoSet);
  const [src, setSrc] = useState<string | null>(localSrc);
  const sizeCls = size === 'md' ? 'w-5 h-5' : 'w-4 h-4';

  useEffect(() => {
    setSrc(getLocalEchoSetIconSrc(echoSet));
  }, [echoSet]);

  if (!src) {
    return (
      <span
        className={`${sizeCls} rounded bg-slate-800 border border-slate-700 inline-flex items-center justify-center shrink-0`}
      >
        <Sparkles className="w-2.5 h-2.5 text-slate-400" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={echoSet?.name ?? '에코 세트'}
      decoding="sync"
      loading="eager"
      className={`${sizeCls} rounded-full object-contain shrink-0 bg-slate-950/60`}
      onError={() => {
        if (echoSet?.iconUrl && src !== echoSet.iconUrl) {
          setSrc(echoSet.iconUrl);
        } else {
          setSrc(null);
        }
      }}
    />
  );
}

export function EchoSetSelect({ value, onChange }: EchoSetSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedSet = useMemo(
    () => ECHO_SETS.find((es) => es.name === value),
    [value],
  );

  const filteredSets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ECHO_SETS;
    return ECHO_SETS.filter(
      (es) =>
        es.name.toLowerCase().includes(q) ||
        es.version.toLowerCase().includes(q) ||
        (es.effects['2set'] ?? '').toLowerCase().includes(q) ||
        (es.effects['5set'] ?? '').toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handlePick = (name: string) => {
    onChange(name);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs bg-slate-900 border cursor-pointer transition-colors duration-150 ${
          open
            ? 'border-sky-400 text-slate-100'
            : 'border-slate-700 text-slate-200 hover:border-slate-500'
        }`}
        title={
          selectedSet
            ? `${selectedSet.name}\n2세트: ${stripMarkdownBold(selectedSet.effects['2set']) || '-'}\n5세트: ${stripMarkdownBold(selectedSet.effects['5set']) || '-'}`
            : '에코 세트 선택'
        }
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {selectedSet && <EchoSetIcon echoSet={selectedSet} />}
          <span className="truncate">{selectedSet ? selectedSet.name : '미지정'}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-sky-300' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 bottom-full mb-1.5 w-[280px] z-50 rounded-xl bg-[#0d1324] border border-slate-600/80 shadow-[0_14px_34px_rgba(0,0,0,0.7)] overflow-hidden"
        >
          <div className="p-2 border-b border-slate-800 flex items-center gap-1.5 bg-slate-950/75">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="에코 세트명 · 효과 검색..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-400/80 focus:outline-none"
            />
          </div>

          <div className="max-h-72 overflow-y-auto p-1 space-y-0.5">
            {!query.trim() && (
              <button
                type="button"
                onClick={() => handlePick('')}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                  value === ''
                    ? 'bg-sky-500/20 text-sky-100 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/80'
                }`}
              >
                <span className="pl-5">미지정</span>
                {value === '' && <Check className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
              </button>
            )}

            {filteredSets.map((es) => {
              const active = value === es.name;
              const verShort = es.version.replace(' 버전', '');
              return (
                <button
                  key={es.name}
                  type="button"
                  onClick={() => handlePick(es.name)}
                  title={`2세트: ${stripMarkdownBold(es.effects['2set']) || '-'}\n5세트: ${stripMarkdownBold(es.effects['5set']) || '-'}`}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-left cursor-pointer transition-colors ${
                    active
                      ? 'bg-sky-500/22 text-sky-100 font-semibold border border-sky-400/40'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <EchoSetIcon echoSet={es} size="md" />
                    <span className="truncate">{es.name}</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="font-display text-[9px] text-slate-400">
                      {verShort}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />}
                  </span>
                </button>
              );
            })}

            {filteredSets.length === 0 && (
              <div className="px-3 py-4 text-center text-[11px] text-slate-400">
                일치하는 에코 세트가 없습니다.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
