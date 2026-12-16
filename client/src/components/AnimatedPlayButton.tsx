import React from 'react';

interface AnimatedPlayButtonProps {
  isPlaying: boolean;
  onToggle: () => void;
  title?: string;
  disabled?: boolean;
}

/**
 * Semantic Play/Pause toggle button using native <button aria-pressed>.
 */
export const AnimatedPlayButton: React.FC<AnimatedPlayButtonProps> = ({
  isPlaying,
  onToggle,
  title,
  disabled = false,
}) => {
  const accessibleLabel = title || (isPlaying ? 'Pausar (Espaço)' : 'Reproduzir (Espaço)');

  return (
    <button
      type="button"
      className="play-toggle-btn"
      data-play-toggle="true"
      data-playing={isPlaying ? 'true' : 'false'}
      aria-pressed={isPlaying}
      aria-label={accessibleLabel}
      title={accessibleLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <span className="play-toggle-knob" aria-hidden="true">
        <span className="play-toggle-glyph" />
      </span>
    </button>
  );
};
