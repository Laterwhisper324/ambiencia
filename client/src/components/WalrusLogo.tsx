import React from 'react';

interface WalrusLogoProps {
  className?: string;
  size?: number;
}

/**
 * Emblema monocromatico em grade pixel/geometrica do Ambiencia.
 */
export const WalrusLogo: React.FC<WalrusLogoProps> = ({
  className = '',
  size = 32,
}) => {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-sharp border border-border-default bg-bg-surface shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.68)}
        height={Math.round(size * 0.68)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect x="2" y="10" width="3" height="8" fill="currentColor" />
        <rect x="7" y="6" width="3" height="12" fill="currentColor" />
        <rect x="12" y="3" width="3" height="18" fill="currentColor" />
        <rect x="17" y="7" width="3" height="11" fill="currentColor" />
      </svg>
    </span>
  );
};
