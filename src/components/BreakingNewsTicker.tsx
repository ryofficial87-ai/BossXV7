import {Megaphone} from 'lucide-react';
import {useEffect, useRef} from 'react';

const BREAKING_NEWS_ITEMS = [
  'Selamat datang di BossX Master Access Validator!',
  'Terima kasih karena sudah menjadi bagian dari komunitas BossX — bersama membangun ekosistem validasi terdesentralisasi yang kuat, aman, dan berkelanjutan.',
  'Pantau update harga pasar real-time langsung di Dashboard dan jaga aktivasi node harian tepat waktu setelah auto-stop pukul 06:00:00.',
] as const;

const SCROLL_SPEED_PX_PER_SEC = 38;

export function BreakingNewsTicker() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const firstHalfRef = useRef<HTMLDivElement | null>(null);
  const offsetRef = useRef(0);
  const pausedRef = useRef(false);
  const loopWidthRef = useRef(0);

  useEffect(() => {
    const updateWidth = () => {
      if (firstHalfRef.current) {
        loopWidthRef.current = firstHalfRef.current.getBoundingClientRect().width;
      }
    };

    updateWidth();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && firstHalfRef.current) {
      observer = new ResizeObserver(updateWidth);
      observer.observe(firstHalfRef.current);
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!pausedRef.current && trackRef.current) {
        if (loopWidthRef.current <= 0 && firstHalfRef.current) {
          loopWidthRef.current =
            firstHalfRef.current.getBoundingClientRect().width;
        }

        const loopWidth = loopWidthRef.current;
        if (loopWidth > 0) {
          offsetRef.current =
            (offsetRef.current + dt * SCROLL_SPEED_PX_PER_SEC) % loopWidth;
          trackRef.current.style.transform = `translate3d(${-offsetRef.current}px, 0, 0)`;
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, []);

  const renderNewsSet = (keyPrefix: string, ariaHidden?: boolean) => (
    <div
      ref={keyPrefix === 'primary' ? firstHalfRef : undefined}
      aria-hidden={ariaHidden}
      className="flex shrink-0 items-center"
    >
      {BREAKING_NEWS_ITEMS.map((text, index) => (
        <div key={`${keyPrefix}-${index}`} className="flex shrink-0 items-center">
          <span className="whitespace-nowrap pr-10 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
            {text}
          </span>
          <span
            aria-hidden="true"
            className="pr-10 text-slate-400 dark:text-slate-500"
          >
            ·
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <section
      aria-label="Breaking News"
      className="bossx-surface-gold flex items-center gap-3.5 rounded-2xl px-4 py-3 sm:px-5"
    >
      <div className="flex shrink-0 items-center gap-2">
        <Megaphone
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-[#9A7426] dark:text-[#E8C76A]"
          strokeWidth={2}
        />
        <span className="font-display text-xs font-bold uppercase tracking-[0.08em] text-[#9A7426] dark:text-[#E8C76A] whitespace-nowrap">
          Breaking News
        </span>
      </div>

      <span
        aria-hidden="true"
        className="h-4 w-px shrink-0 bg-[#C9A24D]/30 dark:bg-[#E2BC5E]/25"
      />

      <div
        className="bossx-marquee-mask relative min-w-0 flex-1 overflow-hidden"
        onMouseEnter={() => {
          pausedRef.current = true;
        }}
        onMouseLeave={() => {
          pausedRef.current = false;
        }}
      >
        <div
          ref={trackRef}
          className="flex w-max items-center will-change-transform"
        >
          {renderNewsSet('primary', false)}
          {renderNewsSet('clone', true)}
        </div>
      </div>
    </section>
  );
}
