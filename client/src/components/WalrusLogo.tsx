import React from 'react';

interface Props {
  size?: number;
  className?: string;
}

export const WalrusLogo: React.FC<Props> = ({ size = 36, className = '' }) => {
  return (
    <div
      className={`relative rounded-full flex items-center justify-center shrink-0 walrus-logo-base ${className}`}
      style={{
        width: size,
        height: size,
      }}
      aria-hidden="true"
    >
      <div className="absolute inset-0 rounded-full walrus-conic-ring pointer-events-none" />
      <div className="absolute inset-[2px] rounded-full walrus-cavity overflow-hidden flex items-center justify-center">
        <div className="absolute w-[140%] h-[140%] walrus-blob-layer-1" />
        <div className="absolute w-[120%] h-[120%] walrus-blob-layer-2" />
        <div className="absolute w-[80%] h-[80%] rounded-full walrus-core-pulse blur-[1px]" />
        <div className="absolute top-1 left-2 w-3.5 h-1.5 bg-white/50 rounded-full -rotate-45 blur-[0.5px] pointer-events-none" />
      </div>
      <div className="absolute inset-0 rounded-full walrus-orb-rim pointer-events-none z-10" />
    </div>
  );
};
