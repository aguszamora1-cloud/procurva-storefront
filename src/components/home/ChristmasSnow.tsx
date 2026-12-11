import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '@/context/StoreProvider';
import './christmasSnow.css';

const flakes = Array.from({ length: 14 }, (_, index) => {
  const duration = 9 + (index * 7 % 8);
  return {
    left: `${3 + (index * 37 % 94)}%`,
    animationDuration: `${duration}s`,
    animationDelay: `-${duration * (index * 29 % 100) / 100}s`,
    '--flake-size': `${2 + (index * 3 % 5)}px`,
    '--flake-drift': `${(index * 11 % 37) - 18}px`,
    opacity: 0.25 + (index * 13 % 39) / 100,
  } as CSSProperties;
});

function useSnowActive() {
  const { christmasSnowUntil } = useStore();
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (christmasSnowUntil == null) return;
    let timer: number;
    const check = () => {
      const current = Date.now();
      setNow(current);
      if (current < christmasSnowUntil) {
        timer = window.setTimeout(check, Math.min(christmasSnowUntil - current, 2_147_483_647));
      }
    };
    check();
    return () => window.clearTimeout(timer);
  }, [christmasSnowUntil]);

  return christmasSnowUntil === null ||
    (christmasSnowUntil !== undefined && now < christmasSnowUntil);
}

function SnowOverlay() {
  return (
    <div className="christmas-snow" aria-hidden="true">
      {flakes.map((style, index) => <span key={index} style={style} />)}
    </div>
  );
}

export function ChristmasSnow() {
  return useSnowActive() ? <SnowOverlay /> : null;
}

export function ChristmasSnowBanner({ children }: { children: ReactNode }) {
  return useSnowActive() ? (
    <div className="relative">
      {children}
      <SnowOverlay />
    </div>
  ) : children;
}
