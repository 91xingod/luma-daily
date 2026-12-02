import React from 'react';
import {
  COLOR_HEX,
  COLOR_NAME,
  type ColorMask,
  type Direction,
  type SimulationResult,
  type Tile,
} from '../../shared/engine';

interface OpticalBoardProps {
  tiles: Tile[][];
  sim: SimulationResult;
  onTileClick?: (r: number, c: number) => void;
  hintCoord?: [number, number] | null;
  interactive?: boolean;
  compact?: boolean;
}

const DIR_ROT_DEG: Record<Direction, number> = {
  0: -90,
  1: 0,
  2: 90,
  3: 180,
};

export const OpticalBoard: React.FC<OpticalBoardProps> = ({
  tiles,
  sim,
  onTileClick,
  hintCoord = null,
  interactive = true,
  compact = false,
}) => {
  const size = tiles.length;
  const cellUnit = 100;
  const viewBoxSize = size * cellUnit;

  return (
    <div
      className={`relative mx-auto aspect-square w-full select-none rounded-2xl border border-slate-700/70 bg-[#0a1020] shadow-[0_0_50px_rgba(56,189,248,0.12)] overflow-hidden ${
        compact ? 'max-w-[230px]' : 'max-w-[330px] sm:max-w-[370px]'
      }`}
    >
      {/* Subtle radial lab glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(56,189,248,0.08) 0%, rgba(15,23,42,0) 70%)',
        }}
      />

      {/* SVG Laser Beam Layer */}
      <svg
        viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
        className="pointer-events-none absolute inset-0 h-full w-full z-10"
      >
        <defs>
          <filter id="luma-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="7" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {sim.segments.map((seg, i) => {
          const x1 = seg.c1 * cellUnit + cellUnit / 2;
          const y1 = seg.r1 * cellUnit + cellUnit / 2;
          const x2 = seg.c2 * cellUnit + cellUnit / 2;
          const y2 = seg.r2 * cellUnit + cellUnit / 2;
          const hex = COLOR_HEX[seg.color];

          return (
            <g key={`${seg.r1}-${seg.c1}-${seg.r2}-${seg.c2}-${i}`}>
              {/* Outer soft bloom */}
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={hex}
                strokeWidth={compact ? 18 : 16}
                strokeLinecap="round"
                opacity={0.28}
                filter="url(#luma-glow)"
              />
              {/* Main saturated beam */}
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={hex}
                strokeWidth={compact ? 8 : 7}
                strokeLinecap="round"
                opacity={0.95}
              />
              {/* Hot white core */}
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="#ffffff"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray="6 18"
                className="animate-photon"
                opacity={0.85}
              />
            </g>
          );
        })}
      </svg>

      {/* Interactive Tile Grid */}
      <div
        className="relative z-20 grid h-full w-full"
        style={{
          gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
        }}
      >
        {tiles.map((row, r) =>
          row.map((tile, c) => {
            const isRotatable = tile.kind === 'mirror' || tile.kind === 'splitter';
            const isHint = hintCoord !== null && hintCoord[0] === r && hintCoord[1] === c;
            const cellColor = sim.cellColors[r]?.[c] ?? (0 as ColorMask);
            const isClickable = interactive && (isRotatable || !!onTileClick);

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                disabled={!isClickable}
                onClick={() => onTileClick?.(r, c)}
                aria-label={`${tile.kind} at row ${r + 1} column ${c + 1}`}
                className={`relative flex items-center justify-center border border-slate-800/65 transition-colors duration-150 focus:outline-none ${
                  isRotatable && interactive
                    ? 'cursor-pointer hover:bg-sky-400/10 active:bg-sky-400/20'
                    : interactive && onTileClick
                      ? 'cursor-pointer hover:bg-slate-800/40'
                      : 'cursor-default'
                } ${isHint ? 'ring-2 ring-inset ring-amber-400 bg-amber-400/15 animate-pulse' : ''}`}
              >
                {/* Subtle center dot on empty cells */}
                {tile.kind === 'empty' && (
                  <span className="h-1 w-1 rounded-full bg-slate-700/60" />
                )}

                {/* Obsidian Wall */}
                {tile.kind === 'wall' && (
                  <div className="h-[74%] w-[74%] rounded-lg border border-slate-600/50 bg-gradient-to-br from-slate-700/90 to-slate-900 shadow-inner flex items-center justify-center">
                    <div className="h-[46%] w-[46%] rounded-sm border border-slate-600/40 bg-slate-800/80" />
                  </div>
                )}

                {/* Laser Emitter */}
                {tile.kind === 'emitter' && tile.color && tile.dir !== undefined && (
                  <div
                    className="relative flex h-[76%] w-[76%] items-center justify-center rounded-xl border-2 bg-slate-900/95 shadow-lg"
                    style={{
                      borderColor: COLOR_HEX[tile.color],
                      boxShadow: `0 0 14px ${COLOR_HEX[tile.color]}66`,
                      transform: `rotate(${DIR_ROT_DEG[tile.dir]}deg)`,
                    }}
                  >
                    <div
                      className="h-3 w-3 rounded-full"
                      style={{
                        backgroundColor: COLOR_HEX[tile.color],
                        boxShadow: `0 0 10px ${COLOR_HEX[tile.color]}`,
                      }}
                    />
                    {/* Directional nozzle */}
                    <div
                      className="absolute -right-1.5 h-2.5 w-2.5 rotate-45 rounded-[2px]"
                      style={{ backgroundColor: COLOR_HEX[tile.color] }}
                    />
                  </div>
                )}

                {/* Target Crystal */}
                {tile.kind === 'target' && tile.color && (
                  <TargetCrystal
                    required={tile.color}
                    received={cellColor}
                    compact={compact}
                  />
                )}

                {/* Rotatable Mirror */}
                {tile.kind === 'mirror' && (
                  <div className="relative flex h-full w-full items-center justify-center">
                    <div
                      className="h-[76%] w-[14%] rounded-full bg-gradient-to-b from-white via-sky-200 to-cyan-400 shadow-[0_0_12px_rgba(125,211,252,0.85)] transition-transform duration-200 ease-out"
                      style={{
                        transform: tile.rot === 0 ? 'rotate(45deg)' : 'rotate(-45deg)',
                      }}
                    />
                    <span className="pointer-events-none absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-sky-400/50" />
                  </div>
                )}

                {/* Rotatable Half-Mirror / Prism Splitter */}
                {tile.kind === 'splitter' && (
                  <div className="relative flex h-full w-full items-center justify-center">
                    <div
                      className="relative flex h-[76%] w-[24%] items-center justify-center rounded-full border-2 border-fuchsia-300/90 bg-fuchsia-400/20 shadow-[0_0_14px_rgba(232,121,249,0.7)] transition-transform duration-200 ease-out"
                      style={{
                        transform: tile.rot === 0 ? 'rotate(45deg)' : 'rotate(-45deg)',
                      }}
                    >
                      <div className="h-[70%] w-[2px] border-l border-dashed border-white/90" />
                    </div>
                    <span className="pointer-events-none absolute bottom-1 right-1 text-[8px] font-bold text-fuchsia-300/80">
                      ½
                    </span>
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

const TargetCrystal: React.FC<{
  required: ColorMask;
  received: ColorMask;
  compact: boolean;
}> = ({ required, received, compact }) => {
  const isLit = received === required;
  const isWrong = received !== 0 && received !== required;
  const hex = COLOR_HEX[required];

  return (
    <div
      title={
        isLit
          ? `${COLOR_NAME[required]} crystal charged!`
          : isWrong
            ? `Needs ${COLOR_NAME[required]}, receiving ${COLOR_NAME[received]}`
            : `Target: ${COLOR_NAME[required]}`
      }
      className={`relative flex h-[72%] w-[72%] items-center justify-center transition-all duration-200 ${
        isLit ? 'animate-crystal' : ''
      }`}
    >
      {/* Diamond crystal shape */}
      <div
        className="h-[78%] w-[78%] rotate-45 rounded-md border-2 transition-all duration-200 flex items-center justify-center"
        style={{
          borderColor: hex,
          backgroundColor: isLit ? `${hex}dd` : isWrong ? `${COLOR_HEX[received]}44` : `${hex}22`,
          boxShadow: isLit
            ? `0 0 22px ${hex}, inset 0 0 12px #ffffff`
            : isWrong
              ? `0 0 10px #f59e0b`
              : `0 0 8px ${hex}44`,
        }}
      >
        {!compact && isLit && (
          <span className="-rotate-45 text-xs font-black text-slate-950">✓</span>
        )}
        {!compact && isWrong && (
          <span className="-rotate-45 text-[10px] font-black text-amber-300">!</span>
        )}
      </div>
    </div>
  );
};
