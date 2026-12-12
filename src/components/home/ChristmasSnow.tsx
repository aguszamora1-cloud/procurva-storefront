import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '@/context/StoreProvider';
import './christmasSnow.css';

// Copos de varios tamaños, bien visibles: los primeros 24 son los que se ven en
// celular (ver christmasSnow.css). Los valores salen del índice, sin azar, para
// que el servidor y el navegador pinten lo mismo.
const flakes = Array.from({ length: 36 }, (_, index) => {
  const duration = 8 + (index * 7 % 9);
  return {
    left: `${2 + (index * 37 % 96)}%`,
    animationDuration: `${duration}s`,
    animationDelay: `-${duration * (index * 29 % 100) / 100}s`,
    '--flake-size': `${3 + (index * 5 % 7)}px`,
    '--flake-drift': `${(index * 11 % 49) - 24}px`,
    opacity: 0.65 + (index * 13 % 36) / 100,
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
