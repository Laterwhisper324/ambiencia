import React from 'react';

interface EqualizerBarsProps {
  active: boolean;
  className?: string;
}

/**
 * Indicador monocromatico de reproducao em barras (animado via transform scaleY).
 */
export const EqualizerBars: React.FC<EqualizerBarsProps> = ({ active, className = '' }) => {
  return (
    <span
      className={`inline-flex items-end gap-[2px] h-3.5 w-3.5 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <span
        className={`w-[3px] bg-current origin-bottom ${
          active ? 'eq-bar eq-bar-1' : 'h-full scale-y-[0.3] opacity-40'
        }`}
      />
      <span
        className={`w-[3px] bg-current origin-bottom ${
          active ? 'eq-bar eq-bar-2' : 'h-full scale-y-[0.65] opacity-40'
        }`}
      />
      <span
        className={`w-[3px] bg-current origin-bottom ${
          active ? 'eq-bar eq-bar-3' : 'h-full scale-y-[0.4] opacity-40'
        }`}
      />
    </span>
  );
};
