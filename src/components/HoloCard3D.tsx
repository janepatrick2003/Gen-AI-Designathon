import React from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from 'motion/react';

interface HoloCard3DProps {
  children: React.ReactNode;
  className?: string;
  active?: boolean;
  intensity?: 'subtle' | 'normal' | 'strong';
}

const TILT_ANGLES = {
  subtle: { x: 1.6, y: 2.0, lift: -3 },
  normal: { x: 4.5, y: 5.5, lift: -5 },
  strong: { x: 6.5, y: 8.0, lift: -7 },
} as const;

export const HoloCard3D: React.FC<HoloCard3DProps> = ({
  children,
  className = '',
  active = false,
  intensity = 'normal',
}) => {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const lightX = useMotionValue(50);
  const lightY = useMotionValue(20);

  const limits = TILT_ANGLES[intensity];

  const rotateX = useSpring(useTransform(y, [-0.5, 0.5], [limits.x, -limits.x]), {
    stiffness: 240,
    damping: 26,
  });
  const rotateY = useSpring(useTransform(x, [-0.5, 0.5], [-limits.y, limits.y]), {
    stiffness: 240,
    damping: 26,
  });

  const sheenBackground = useMotionTemplate`radial-gradient(480px circle at ${lightX}% ${lightY}%, rgba(20, 203, 222, 0.16), transparent 65%)`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    x.set(relX - 0.5);
    y.set(relY - 0.5);
    lightX.set(Math.round(relX * 100));
    lightY.set(Math.round(relY * 100));
  };

  const handleMouseLeave = () => {
    x.set(0);
    y.set(0);
    lightX.set(50);
    lightY.set(20);
  };

  return (
    <div style={{ perspective: 1300 }}>
      <motion.div
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        whileHover={{ y: limits.lift }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        style={{ rotateX, rotateY }}
        className={`holo-frame-3d rounded-xl transition-colors ${
          active ? 'ring-1 ring-[#14CBDE]/85 border-[#1D86FF]/75' : ''
        } ${className}`}
      >
        {/* Subtle cursor-tracked 3D specular rim light */}
        <motion.div
          aria-hidden="true"
          style={{ background: sheenBackground }}
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-80"
        />
        <div className="relative z-10 h-full">{children}</div>
      </motion.div>
    </div>
  );
};
