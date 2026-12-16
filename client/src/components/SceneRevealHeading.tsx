import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface SceneRevealHeadingProps {
  text: string;
  className?: string;
}

/**
 * Transicao de titulo de cena usando tecnica blur-mask de Emil Kowalski (2px blur + ease-out).
 */
export const SceneRevealHeading: React.FC<SceneRevealHeadingProps> = ({
  text,
  className = '',
}) => {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return <h1 className={className}>{text}</h1>;
  }

  return (
    <div className="relative overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.h1
          key={text}
          initial={{ opacity: 0, filter: 'blur(3px)', y: 6 }}
          animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
          exit={{ opacity: 0, filter: 'blur(3px)', y: -6 }}
          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          className={className}
        >
          {text}
        </motion.h1>
      </AnimatePresence>
    </div>
  );
};
