import React from 'react';
import { TapeStyleId } from '../types';

interface TapeDecorationProps {
  style: TapeStyleId;
  onCycle?: () => void;
  compact?: boolean;
}

export const TapeDecoration: React.FC<TapeDecorationProps> = ({
  style,
  onCycle,
  compact = false,
}) => {
  const heightClass = compact ? 'h-6' : 'h-7';
  const widthClass = compact ? 'w-24' : 'w-28';

  if (style === 'pushpin') {
    return (
      <div
        onClick={onCycle}
        title="Click to switch tape / pin style"
        className="app-no-drag absolute -top-3 left-1/2 -translate-x-1/2 z-20 cursor-pointer group select-none"
      >
        {/* Cast shadow of the pushpin onto the paper */}
        <div className="absolute top-3.5 left-3 w-5 h-2.5 bg-black/28 rounded-full blur-[2.5px] rotate-12 pointer-events-none" />
        {/* Metallic needle hint */}
        <div className="mx-auto w-0.5 h-1.5 bg-zinc-500/80 translate-y-4" />
        {/* 3D Glossy Red Thumbtack Head */}
        <div
          className="relative w-6 h-6 rounded-full transition-transform group-hover:scale-110"
          style={{
            background:
              'radial-gradient(circle at 35% 30%, #ff7b7b 0%, #dc2626 48%, #881313 92%)',
            boxShadow:
              '0 3px 6px rgba(0,0,0,0.35), inset 0 1px 2px rgba(255,255,255,0.65), inset 0 -2px 3px rgba(60,0,0,0.5)',
          }}
        >
          <div className="absolute top-1 left-1.5 w-2 h-1 rounded-full bg-white/60 -rotate-12" />
        </div>
      </div>
    );
  }

  if (style === 'double-corner') {
    return (
      <>
        {/* Top-left angled translucent corner tape */}
        <div
          onClick={onCycle}
          title="Click to switch tape / pin style"
          className="app-no-drag tape-serrated absolute -top-2.5 -left-3.5 w-16 h-5 -rotate-[30deg] z-20 cursor-pointer transition-opacity hover:opacity-95"
          style={{
            background:
              'linear-gradient(90deg, rgba(248, 238, 208, 0.76), rgba(242, 229, 192, 0.84))',
            boxShadow: '0 1px 3px rgba(0,0,0,0.14)',
            backdropFilter: 'blur(1.5px)',
          }}
        />
        {/* Top-right angled translucent corner tape */}
        <div
          onClick={onCycle}
          title="Click to switch tape / pin style"
          className="app-no-drag tape-serrated absolute -top-2.5 -right-3.5 w-16 h-5 rotate-[28deg] z-20 cursor-pointer transition-opacity hover:opacity-95"
          style={{
            background:
              'linear-gradient(90deg, rgba(248, 238, 208, 0.76), rgba(242, 229, 192, 0.84))',
            boxShadow: '0 1px 3px rgba(0,0,0,0.14)',
            backdropFilter: 'blur(1.5px)',
          }}
        />
      </>
    );
  }

  let backgroundStyle: React.CSSProperties = {};
  let rotationClass = '-rotate-[2deg]';

  switch (style) {
    case 'scotch':
      rotationClass = 'rotate-[1.2deg]';
      backgroundStyle = {
        background:
          'linear-gradient(115deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.25) 45%, rgba(255,255,255,0.56) 52%, rgba(240,245,250,0.30) 100%)',
        borderTop: '1px solid rgba(255,255,255,0.55)',
        borderBottom: '1px solid rgba(255,255,255,0.35)',
        boxShadow: '0 1px 3px rgba(0,0,0,0.09)',
        backdropFilter: 'blur(2px)',
      };
      break;

    case 'washi-botanical':
      rotationClass = '-rotate-[1.5deg]';
      backgroundStyle = {
        backgroundColor: 'rgba(176, 205, 178, 0.84)',
        backgroundImage: `
          radial-gradient(circle at 12px 10px, rgba(235, 198, 96, 0.75) 2px, transparent 2.5px),
          radial-gradient(circle at 34px 18px, rgba(72, 118, 82, 0.45) 3px, transparent 3.5px),
          repeating-linear-gradient(45deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 4px, transparent 4px, transparent 10px)
        `,
        backgroundSize: '44px 28px, 44px 28px, 100% 100%',
        boxShadow: '0 2px 4px rgba(0,0,0,0.13)',
        backdropFilter: 'blur(1.5px)',
      };
      break;

    case 'washi-gingham':
      rotationClass = 'rotate-[1.8deg]';
      backgroundStyle = {
        backgroundColor: 'rgba(252, 218, 224, 0.85)',
        backgroundImage: `
          repeating-linear-gradient(0deg, rgba(218, 108, 132, 0.24) 0px, rgba(218, 108, 132, 0.24) 6px, transparent 6px, transparent 12px),
          repeating-linear-gradient(90deg, rgba(218, 108, 132, 0.24) 0px, rgba(218, 108, 132, 0.24) 6px, transparent 6px, transparent 12px)
        `,
        boxShadow: '0 2px 4px rgba(0,0,0,0.13)',
        backdropFilter: 'blur(1.5px)',
      };
      break;

    case 'masking':
    default:
      rotationClass = '-rotate-[2.2deg]';
      backgroundStyle = {
        background:
          'linear-gradient(92deg, rgba(247, 235, 200, 0.84) 0%, rgba(241, 226, 184, 0.90) 50%, rgba(246, 233, 195, 0.83) 100%)',
        backgroundImage: `
          repeating-linear-gradient(85deg, rgba(180, 150, 95, 0.06) 0px, rgba(180, 150, 95, 0.06) 2px, transparent 2px, transparent 5px),
          linear-gradient(92deg, rgba(247, 235, 200, 0.86) 0%, rgba(239, 223, 179, 0.90) 100%)
        `,
        boxShadow: '0 2px 4px rgba(35, 24, 8, 0.15), inset 0 1px 0 rgba(255,255,255,0.45)',
        backdropFilter: 'blur(1.5px)',
      };
      break;
  }

  return (
    <div
      onClick={onCycle}
      title="Click tape to cycle styles (Masking, Frosted, Corner, Washi, Pushpin)"
      className={`app-no-drag tape-serrated absolute -top-3.5 left-1/2 -translate-x-1/2 ${widthClass} ${heightClass} ${rotationClass} z-20 cursor-pointer transition-transform hover:scale-[1.03] active:scale-95`}
      style={backgroundStyle}
    />
  );
};
