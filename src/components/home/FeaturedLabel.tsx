import type { CSSProperties } from 'react';
import { useStore } from '@/context/StoreProvider';
import { accentInk, parseHex, readableFill } from '@/lib/contrast';
import type { CustomSectionFeaturedProductContent } from '@/lib/types';
import './featuredLabel.css';

/**
 * Volanta del Producto destacado ("Imperdible"). Sin efecto es el texto chico de
 * siempre; 'texto' lo pinta del color elegido (o el de acento de la tienda), sin
 * mayúsculas ni caja; los demás son un bloque de ese color que se mueve. Los tonos
 * se corrigen solos lo mínimo para que siempre se lea.
 */
export function FeaturedLabel({
  text,
  effect,
  color,
  background,
}: {
  text: string;
  effect: CustomSectionFeaturedProductContent['label_effect'];
  color: string | undefined;
  /** Fondo propio de la sección, si tiene. */
  background: string | undefined;
}) {
  const { colorAccent, colorBackground } = useStore();
  const base = color && parseHex(color) ? color : colorAccent;

  if (effect === 'texto') {
    return (
      <p
        data-efecto="texto"
        className="text-[calc(16px_*_var(--font-scale,1))] font-semibold leading-tight"
        style={{ color: accentInk(base, background || colorBackground) }}
      >
        {text}
      </p>
    );
  }

  if (effect !== 'cinta' && effect !== 'letras' && effect !== 'barrido') {
    return <p className="text-[calc(12px_*_var(--font-scale,1))] font-semibold uppercase tracking-[2px] opacity-70">{text}</p>;
  }

  const pair = readableFill(base);
  const vars = { '--fl-fondo': pair.fill, '--fl-texto': pair.text } as CSSProperties;
  // Lo que se mueve repite el texto: el lector de pantalla lee sólo esta copia.
  const leida = <span className="sr-only">{text}</span>;

  if (effect === 'cinta') {
    // Cada mitad tiene que cubrir el ancho visible para que la vuelta no se note.
    const veces = Math.max(2, Math.ceil(24 / (text.length + 3)));
    const dura = `${Math.max(6, veces * (text.length + 3) * 0.24).toFixed(1)}s`;
    return (
      <p className="fl fl-bloque fl-cinta" data-efecto="cinta" style={{ ...vars, '--fl-dura': dura } as CSSProperties}>
        {leida}
        <span className="fl-pista" aria-hidden="true">
          {Array.from({ length: veces * 2 }, (_, i) => (
            <span key={i} className="fl-vuelta">{text}</span>
          ))}
        </span>
      </p>
    );
  }

  if (effect === 'letras') {
    let i = 0;
    return (
      <p className="fl fl-bloque" data-efecto="letras" style={vars}>
        {leida}
        <span className="fl-letras" aria-hidden="true">
          {text.split(/\s+/).map((palabra, p) => (
            <span key={p} className="fl-palabra">
              {Array.from(palabra).map((letra, l) => (
                <span key={l} className="fl-letra" style={{ '--i': i++ } as CSSProperties}>
                  <span>
                    <span>{letra}</span>
                    <span>{letra}</span>
                  </span>
                </span>
              ))}
            </span>
          ))}
        </span>
      </p>
    );
  }

  return (
    <p className="fl fl-barrido" data-efecto="barrido" style={vars}>
      {text}
      <span className="fl-bloque" aria-hidden="true">{text}</span>
    </p>
  );
}
