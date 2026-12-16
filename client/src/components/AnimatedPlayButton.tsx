import React from 'react';
import { Pause, Play } from 'lucide-react';

interface AnimatedPlayButtonProps {
  isPlaying: boolean;
  disabled?: boolean;
  onClick: () => void;
  size?: 'sm' | 'md' | 'lg';
  title?: string;
}

export const AnimatedPlayButton: React.FC<AnimatedPlayButtonProps> = ({
  isPlaying,
  disabled = false,
  onClick,
  size = 'md',
  title,
}) => {
  const dimensionClass =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-12 h-12' : 'w-10 h-10';
  const iconClass =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  const accessibleLabel =
    title || (isPlaying ? 'Pausar reprodução' : 'Iniciar reprodução');

  return (
    <button
      type="button"
      data-play-toggle="true"
      data-playing={isPlaying ? 'true' : 'false'}
      onClick={onClick}
      disabled={disabled}
      title={accessibleLabel}
      aria-label={accessibleLabel}
      aria-pressed={isPlaying}
      className={`play-toggle-btn ${dimensionClass}`}
    >
      {isPlaying ? (
        <Pause className={iconClass} strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Play className={`${iconClass} ml-0.5`} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
};
