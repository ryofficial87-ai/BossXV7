import {Power} from 'lucide-react';
import {useEffect, useMemo, useRef} from 'react';

interface CipherWheelProps {
  isRunning: boolean;
  onToggle: () => void;
}

interface RingSpec {
  id: number;
  radius: number;
  innerEdge: number;
  outerEdge: number;
  charCount: number;
  /** Degrees per second: positive = clockwise (kanan), negative = counter-clockwise (kiri) */
  degPerSec: number;
  fontSizeClass: string;
  textColorClass: string;
  bandFillDark: string;
  bandFillLight: string;
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const ALL_ALPHANUM = `${UPPER}${LOWER}${DIGITS}`;

const RING_SPECS: RingSpec[] = [
  {
    id: 1,
    radius: 138.75,
    innerEdge: 132.5,
    outerEdge: 145,
    charCount: 44,
    degPerSec: 3.5,
    fontSizeClass: 'text-[7.5px]',
    textColorClass: 'fill-slate-700 dark:fill-slate-200/90',
    bandFillDark: 'rgba(17, 25, 42, 0.92)',
    bandFillLight: 'rgba(241, 245, 249, 0.92)',
  },
  {
    id: 2,
    radius: 126.25,
    innerEdge: 120,
    outerEdge: 132.5,
    charCount: 40,
    degPerSec: -4.5,
    fontSizeClass: 'text-[7.5px]',
    textColorClass: 'fill-slate-700 dark:fill-slate-200/85',
    bandFillDark: 'rgba(12, 18, 32, 0.96)',
    bandFillLight: 'rgba(226, 232, 240, 0.85)',
  },
  {
    id: 3,
    radius: 113.75,
    innerEdge: 107.5,
    outerEdge: 120,
    charCount: 36,
    degPerSec: 5.5,
    fontSizeClass: 'text-[7px]',
    textColorClass: 'fill-slate-700 dark:fill-slate-200/85',
    bandFillDark: 'rgba(18, 27, 45, 0.92)',
    bandFillLight: 'rgba(241, 245, 249, 0.92)',
  },
  {
    id: 4,
    radius: 101.25,
    innerEdge: 95,
    outerEdge: 107.5,
    charCount: 32,
    degPerSec: -6.5,
    fontSizeClass: 'text-[7px]',
    textColorClass: 'fill-slate-800 dark:fill-slate-300/85',
    bandFillDark: 'rgba(11, 17, 30, 0.96)',
    bandFillLight: 'rgba(226, 232, 240, 0.85)',
  },
  {
    id: 5,
    radius: 88.75,
    innerEdge: 82.5,
    outerEdge: 95,
    charCount: 28,
    degPerSec: 7.5,
    fontSizeClass: 'text-[6.5px]',
    textColorClass: 'fill-slate-800 dark:fill-slate-300/80',
    bandFillDark: 'rgba(18, 27, 45, 0.92)',
    bandFillLight: 'rgba(241, 245, 249, 0.92)',
  },
  {
    id: 6,
    radius: 76.25,
    innerEdge: 70,
    outerEdge: 82.5,
    charCount: 24,
    degPerSec: -8.5,
    fontSizeClass: 'text-[6.5px]',
    textColorClass: 'fill-slate-800 dark:fill-slate-300/80',
    bandFillDark: 'rgba(11, 17, 30, 0.96)',
    bandFillLight: 'rgba(226, 232, 240, 0.85)',
  },
  {
    id: 7,
    radius: 63.75,
    innerEdge: 57.5,
    outerEdge: 70,
    charCount: 20,
    degPerSec: 9.5,
    fontSizeClass: 'text-[6px]',
    textColorClass: 'fill-slate-800 dark:fill-slate-300/80',
    bandFillDark: 'rgba(17, 25, 42, 0.95)',
    bandFillLight: 'rgba(241, 245, 249, 0.95)',
  },
  {
    id: 8,
    radius: 51.25,
    innerEdge: 45,
    outerEdge: 57.5,
    charCount: 16,
    degPerSec: -10.5,
    fontSizeClass: 'text-[6px]',
    textColorClass: 'fill-slate-800 dark:fill-slate-300/80',
    bandFillDark: 'rgba(11, 17, 30, 0.96)',
    bandFillLight: 'rgba(226, 232, 240, 0.85)',
  },
  {
    id: 9,
    radius: 38.75,
    innerEdge: 32.5,
    outerEdge: 45,
    charCount: 12,
    degPerSec: 11.5,
    fontSizeClass: 'text-[5.5px]',
    textColorClass: 'fill-slate-800 dark:fill-slate-300/80',
    bandFillDark: 'rgba(17, 25, 42, 0.95)',
    bandFillLight: 'rgba(241, 245, 249, 0.95)',
  },
];

const FLASH_THRESHOLD_DEG = 6.5;

function pickRandomChar(pool: string): string {
  return pool[Math.floor(Math.random() * pool.length)];
}

function generateRandomRingChars(count: number): string[] {
  const chars: string[] = [
    pickRandomChar(UPPER),
    pickRandomChar(LOWER),
    pickRandomChar(DIGITS),
  ];

  while (chars.length < count) {
    chars.push(pickRandomChar(ALL_ALPHANUM));
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars;
}

export function CipherWheel({isRunning, onToggle}: CipherWheelProps) {
  const center = 160;
  const ringRefs = useRef<(HTMLDivElement | null)[]>([]);
  const charRefs = useRef<(SVGTextElement | null)[][]>(
    RING_SPECS.map((spec) => Array.from({length: spec.charCount}, () => null))
  );
  const litStateRef = useRef<boolean[][]>(
    RING_SPECS.map((spec) => Array.from({length: spec.charCount}, () => false))
  );
  const sparkRefs = useRef<(SVGGElement | null)[]>([]);
  const anglesRef = useRef<number[]>(RING_SPECS.map(() => 0));

  const rings = useMemo(
    () =>
      RING_SPECS.map((spec) => ({
        ...spec,
        chars: generateRandomRingChars(spec.charCount),
      })),
    []
  );

  useEffect(() => {
    const clearAllFlashes = () => {
      for (let i = 0; i < RING_SPECS.length; i += 1) {
        const sparkEl = sparkRefs.current[i];
        if (sparkEl) {
          sparkEl.style.opacity = '0';
        }
        for (let j = 0; j < RING_SPECS[i].charCount; j += 1) {
          if (litStateRef.current[i][j]) {
            const textEl = charRefs.current[i][j];
            if (textEl) {
              textEl.style.fill = '';
              textEl.style.filter = '';
              textEl.style.fontWeight = '';
            }
            litStateRef.current[i][j] = false;
          }
        }
      }
    };

    if (!isRunning) {
      clearAllFlashes();
      return;
    }

    let frameId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      const isDark = document.documentElement.classList.contains('dark');

      for (let i = 0; i < RING_SPECS.length; i += 1) {
        const spec = RING_SPECS[i];
        anglesRef.current[i] =
          (anglesRef.current[i] + spec.degPerSec * dt) % 360;
        const ringAngle = anglesRef.current[i];

        const el = ringRefs.current[i];
        if (el) {
          el.style.transform = `rotate(${ringAngle.toFixed(3)}deg)`;
        }

        let ringPeakIntensity = 0;

        for (let j = 0; j < spec.charCount; j += 1) {
          const baseOffsetDeg = (j / spec.charCount) * 360;
          let raw = (baseOffsetDeg + ringAngle) % 360;
          if (raw < 0) raw += 360;
          // Target 6 o'clock position (180 degrees clockwise from 12 o'clock)
          const diff = raw - 180;
          const absDiff = Math.abs(diff);

          const textEl = charRefs.current[i][j];
          if (!textEl) continue;

          if (absDiff < FLASH_THRESHOLD_DEG) {
            const normalized = 1 - absDiff / FLASH_THRESHOLD_DEG;
            const intensity = Math.pow(normalized, 1.35);
            if (intensity > ringPeakIntensity) {
              ringPeakIntensity = intensity;
            }

            textEl.style.fill = isDark
              ? `rgba(224, 249, 255, ${(0.55 + intensity * 0.45).toFixed(2)})`
              : `rgba(2, 132, 199, ${(0.65 + intensity * 0.35).toFixed(2)})`;
            textEl.style.filter = isDark
              ? `drop-shadow(0 0 ${(2 + intensity * 6).toFixed(1)}px rgba(34, 211, 238, ${(0.45 + intensity * 0.55).toFixed(2)}))`
              : `drop-shadow(0 0 ${(1.5 + intensity * 4.5).toFixed(1)}px rgba(14, 165, 233, ${(0.35 + intensity * 0.55).toFixed(2)}))`;
            textEl.style.fontWeight = intensity > 0.35 ? '700' : '';
            litStateRef.current[i][j] = true;
          } else if (litStateRef.current[i][j]) {
            textEl.style.fill = '';
            textEl.style.filter = '';
            textEl.style.fontWeight = '';
            litStateRef.current[i][j] = false;
          }
        }

        const sparkEl = sparkRefs.current[i];
        if (sparkEl) {
          sparkEl.style.opacity = ringPeakIntensity > 0.05 ? ringPeakIntensity.toFixed(2) : '0';
          sparkEl.style.transform = `scale(${(0.75 + ringPeakIntensity * 0.55).toFixed(2)})`;
        }
      }

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frameId);
      clearAllFlashes();
    };
  }, [isRunning]);

  return (
    <div className="relative flex items-center justify-center py-4 select-none">
      {/* Physical Machined Metallic Outer Bezel Housing */}
      <div className="relative aspect-square w-[min(304px,calc(100vw-4.5rem))] rounded-full p-[6px] sm:h-[324px] sm:w-[324px] bg-gradient-to-br from-slate-200 via-slate-300 to-slate-400 shadow-[0_18px_40px_-14px_rgba(15,23,42,0.35),inset_0_1px_2px_rgba(255,255,255,0.85)] dark:from-[#26324B] dark:via-[#12192A] dark:to-[#060911] dark:shadow-[0_22px_50px_-12px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.12)]">
        {/* Recessed Dial Well */}
        <div className="relative h-full w-full overflow-hidden rounded-full border border-slate-400/50 bg-slate-100 shadow-[inset_0_6px_18px_rgba(15,23,42,0.22)] dark:border-white/[0.08] dark:bg-[#070B14] dark:shadow-[inset_0_8px_24px_rgba(0,0,0,0.9)]">
          {/* Static Base Bezel Calibration Ticks & Ambient Core */}
          <svg
            viewBox="0 0 320 320"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="dialAmbientDepth" cx="50%" cy="50%" r="50%">
                <stop
                  offset="0%"
                  stopColor={isRunning ? '#06B6D4' : '#C9A24D'}
                  stopOpacity={isRunning ? '0.24' : '0.08'}
                />
                <stop offset="55%" stopColor="#070B14" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="bezelRingRim" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
                <stop offset="50%" stopColor="rgba(255,255,255,0.03)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.45)" />
              </linearGradient>
            </defs>

            {/* Outer calibrated degree bezel */}
            <circle
              cx={center}
              cy={center}
              r="152"
              fill="none"
              stroke="url(#bezelRingRim)"
              strokeWidth="8"
            />

            {/* 60 Precision Bezel Micro-Ticks */}
            {Array.from({length: 60}).map((_, i) => {
              const angleRad = ((i * 6 - 90) * Math.PI) / 180;
              const isMajor = i % 5 === 0;
              const rOuter = 155.5;
              const rInner = isMajor ? 148 : 151;
              return (
                <line
                  key={i}
                  x1={center + Math.cos(angleRad) * rInner}
                  y1={center + Math.sin(angleRad) * rInner}
                  x2={center + Math.cos(angleRad) * rOuter}
                  y2={center + Math.sin(angleRad) * rOuter}
                  className={
                    isMajor
                      ? 'stroke-[#9A7426]/70 dark:stroke-[#E2BC5E]/60'
                      : 'stroke-slate-400/50 dark:stroke-white/[0.15]'
                  }
                  strokeWidth={isMajor ? '1.1' : '0.7'}
                />
              );
            })}

            <circle cx={center} cy={center} r="145" fill="url(#dialAmbientDepth)" />
          </svg>

          {/* 9 Independent Physical Concentric Rotating Ring Tracks */}
          {rings.map((ring, ringIdx) => {
            const count = ring.chars.length;
            const bandThickness = ring.outerEdge - ring.innerEdge;
            const midRadius = (ring.outerEdge + ring.innerEdge) / 2;

            return (
              <div
                key={ring.id}
                ref={(el) => {
                  ringRefs.current[ringIdx] = el;
                }}
                className="pointer-events-none absolute inset-0 h-full w-full will-change-transform"
                style={{
                  transform: `rotate(${anglesRef.current[ringIdx]}deg)`,
                }}
              >
                <svg viewBox="0 0 320 320" aria-hidden="true" className="h-full w-full">
                  {/* Recessed Ring Metallic Track Band */}
                  <circle
                    cx={center}
                    cy={center}
                    r={midRadius}
                    fill="none"
                    className="hidden dark:block"
                    stroke={ring.bandFillDark}
                    strokeWidth={bandThickness - 0.5}
                  />
                  <circle
                    cx={center}
                    cy={center}
                    r={midRadius}
                    fill="none"
                    className="block dark:hidden"
                    stroke={ring.bandFillLight}
                    strokeWidth={bandThickness - 0.5}
                  />

                  {/* Machined Chamfered Groove Border */}
                  <circle
                    cx={center}
                    cy={center}
                    r={ring.outerEdge}
                    fill="none"
                    className="stroke-slate-300/90 dark:stroke-white/[0.1]"
                    strokeWidth="0.9"
                  />
                  <circle
                    cx={center}
                    cy={center}
                    r={ring.innerEdge}
                    fill="none"
                    className="stroke-slate-400/40 dark:stroke-black/70"
                    strokeWidth="1"
                  />

                  {ring.chars.map((char, idx) => {
                    const angleDeg = (idx / count) * 360 - 90;
                    const angleRad = (angleDeg * Math.PI) / 180;
                    const x = center + Math.cos(angleRad) * ring.radius;
                    const y = center + Math.sin(angleRad) * ring.radius;

                    // Subtle micro-notch separating characters
                    const notchAngleRad = (((idx + 0.5) / count) * 360 - 90) * (Math.PI / 180);
                    const n1x = center + Math.cos(notchAngleRad) * (ring.outerEdge - 2.2);
                    const n1y = center + Math.sin(notchAngleRad) * (ring.outerEdge - 2.2);
                    const n2x = center + Math.cos(notchAngleRad) * (ring.outerEdge - 0.4);
                    const n2y = center + Math.sin(notchAngleRad) * (ring.outerEdge - 0.4);

                    return (
                      <g key={`${ring.id}-${idx}`}>
                        <line
                          x1={n1x}
                          y1={n1y}
                          x2={n2x}
                          y2={n2y}
                          className="stroke-slate-400/50 dark:stroke-white/[0.15]"
                          strokeWidth="0.65"
                        />
                        <text
                          ref={(el) => {
                            charRefs.current[ringIdx][idx] = el;
                          }}
                          x={x}
                          y={y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          transform={`rotate(${angleDeg + 90}, ${x}, ${y})`}
                          className={`tabular-nums ${ring.fontSizeClass} font-semibold ${ring.textColorClass}`}
                        >
                          {char}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            );
          })}

          {/* Precision 6 o'clock Alignment Reticle, Contact Sparks & Sapphire Sheen */}
          <svg
            viewBox="0 0 320 320"
            className="pointer-events-none absolute inset-0 z-10 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="sapphireSheen" x1="15%" y1="10%" x2="85%" y2="90%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.14)" />
                <stop offset="38%" stopColor="rgba(255,255,255,0.03)" />
                <stop offset="52%" stopColor="rgba(255,255,255,0)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0.04)" />
              </linearGradient>
              <linearGradient id="reticleWindow" x1="0%" y1="100%" x2="0%" y2="0%">
                <stop
                  offset="0%"
                  stopColor={isRunning ? '#22D3EE' : '#E2BC5E'}
                  stopOpacity="0.18"
                />
                <stop
                  offset="100%"
                  stopColor={isRunning ? '#22D3EE' : '#E2BC5E'}
                  stopOpacity="0.05"
                />
              </linearGradient>
              <radialGradient id="contactSparkGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <stop offset="40%" stopColor="#22D3EE" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Translucent Vertical Code-Reader Reticle Window at 6 o'clock */}
            <rect
              x={center - 8}
              y={192}
              width="16"
              height="114"
              rx="4"
              fill="url(#reticleWindow)"
              stroke={isRunning ? 'rgba(34,211,238,0.55)' : 'rgba(226,188,94,0.45)'}
              strokeWidth="0.9"
            />

            {/* Precision Gold / Cyan Bottom Calibration Pointer */}
            <polygon
              points={`${center - 4},314 ${center + 4},314 ${center},306`}
              fill={isRunning ? '#22D3EE' : '#E2BC5E'}
            />
            <line
              x1={center}
              y1={193}
              x2={center}
              y2={306}
              stroke={isRunning ? 'rgba(34,211,238,0.55)' : 'rgba(226,188,94,0.4)'}
              strokeWidth="0.85"
              strokeDasharray="2 2"
            />

            {/* Per-Ring Optical Contact Flash Sparks at 6 o'clock intersection */}
            {RING_SPECS.map((spec, idx) => {
              const yPos = center + spec.radius;
              return (
                <g
                  key={spec.id}
                  ref={(el) => {
                    sparkRefs.current[idx] = el;
                  }}
                  style={{
                    opacity: 0,
                    transformOrigin: `${center}px ${yPos}px`,
                  }}
                >
                  <circle cx={center} cy={yPos} r="7.5" fill="url(#contactSparkGlow)" />
                  <line
                    x1={center - 6.5}
                    y1={yPos}
                    x2={center + 6.5}
                    y2={yPos}
                    stroke="#E0F9FF"
                    strokeWidth="0.9"
                    strokeOpacity="0.85"
                  />
                </g>
              );
            })}

            {/* Anti-reflective sapphire crystal glass reflection */}
            <circle cx={center} cy={center} r="154" fill="url(#sapphireSheen)" />
          </svg>

        {/* Recessed Central Machined Collar + Tactile Power Core Button */}
        <div className="absolute top-1/2 left-1/2 z-20 flex h-[66px] w-[66px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-slate-300/80 bg-gradient-to-b from-slate-200 to-slate-300 shadow-[0_4px_14px_rgba(15,23,42,0.28),inset_0_1px_2px_rgba(255,255,255,0.85)] dark:border-white/[0.12] dark:from-[#1B2438] dark:to-[#080C15] dark:shadow-[0_6px_18px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.12)]">
          <button
            type="button"
            onClick={onToggle}
            aria-pressed={isRunning}
            title={
              isRunning
                ? 'Validasi berjalan (Auto-stop jam 06:00:00)'
                : 'Klik untuk menyalakan Power ON'
            }
            aria-label={
              isRunning
                ? 'Validasi sedang berjalan dan berhenti otomatis pukul 06:00:00'
                : 'Jalankan Validasi Running'
            }
            className={`flex h-[52px] w-[52px] items-center justify-center rounded-full border transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE] ${
              isRunning
                ? 'cursor-default border-[#22D3EE]/80 bg-gradient-to-b from-[#0E2439] to-[#06101B] text-[#22D3EE] shadow-[0_0_20px_rgba(34,211,238,0.45),inset_0_1px_2px_rgba(34,211,238,0.35)]'
                : 'cursor-pointer border-slate-300/90 bg-gradient-to-b from-white to-slate-100 text-slate-600 shadow-[0_2px_6px_rgba(15,23,42,0.15),inset_0_1px_1px_rgba(255,255,255,0.9)] hover:border-[#C9A24D] hover:text-[#9A7426] active:scale-[0.96] dark:border-white/[0.14] dark:from-[#1E293B] dark:to-[#0B101B] dark:text-slate-400 dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)] dark:hover:border-[#E2BC5E]/60 dark:hover:text-[#E8C76A]'
            }`}
          >
            <Power className="h-5 w-5" strokeWidth={2.2} />
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}
