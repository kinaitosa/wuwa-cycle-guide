import { memo, useState } from 'react';
import { ELEMENT_META, RESONATOR_BY_NAME } from '../data';

interface ResonatorAvatarProps {
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ResonatorAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
};

export const ResonatorAvatar = memo(function ResonatorAvatar({
  name,
  size = 'md',
  className = '',
}: ResonatorAvatarProps) {
  const [srcStage, setSrcStage] = useState<0 | 1 | 2>(0);
  const res = RESONATOR_BY_NAME[name];
  const meta = res ? ELEMENT_META[res.element] : null;
  const localSrc = res?.encoreId ? `./icons/resonators/${res.encoreId}.webp` : undefined;
  const remoteSrc = res?.iconUrl;
  const activeSrc =
    srcStage === 0 ? (localSrc ?? remoteSrc) : srcStage === 1 ? remoteSrc : undefined;

  return (
    <div
      className={`relative shrink-0 rounded-lg overflow-hidden border flex items-center justify-center font-bold select-none ${SIZE_CLASSES[size]} ${className}`}
      style={{
        backgroundColor: meta?.bg ?? 'rgba(30,41,59,0.8)',
        borderColor: meta?.border ?? 'rgba(148,163,184,0.35)',
        color: meta?.color ?? '#e2e8f0',
      }}
      title={name}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={name}
          decoding="async"
          onError={() => setSrcStage((s) => (s === 0 && localSrc && remoteSrc ? 1 : 2))}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{name.slice(0, 2)}</span>
      )}
    </div>
  );
});
