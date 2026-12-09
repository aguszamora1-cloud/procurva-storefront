import { useEffect, useMemo, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { StoreImage } from './StoreImage';
import { TAMANO_MINIATURA } from '@/lib/fotoTamanos';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';

/** Ancho de la foto principal (atributo `sizes`). */
const TAMANO_PRINCIPAL = '(min-width: 1200px) 620px, (min-width: 768px) 54vw, 100vw';
import { ImageLightbox } from './ImageLightbox';

/** Ítem de la galería: imagen o video (con poster). */
export interface GalleryItem {
  kind: 'image' | 'video';
  src: string;
  /** Poster del video (thumbnail_url). Sólo para kind==='video'. */
  poster?: string;
  /** Encuadre del video (CSS object-position). Sólo para kind==='video'. */
  objectPosition?: string;
}

interface Props {
  items: GalleryItem[];
  alt: string;
  /** Índice forzado desde afuera (ej: al elegir un color). */
  activeIndex?: number;
  /**
   * Avisa que la imagen principal ya está en pantalla (descargada, o que no hay
   * ninguna que esperar). Lo usa el gate de pintado de la ficha para no mostrar
   * la página con el hueco de la foto. Tiene que ser estable (useCallback).
   */
  onFirstImageReady?: () => void;
}

/**
 * Galería mixta (imágenes + videos). Videos: <video preload="none" poster
 * controls playsInline>, sólo se cargan al interactuar. Thumbnails: columna
 * vertical 80px a la izquierda en desktop, fila horizontal con scroll debajo en
 * mobile.
 *
 * Zoom de las imágenes:
 *  - Desktop (mouse de verdad): hover-zoom siguiendo el puntero, como siempre.
 *  - Mobile: NADA al pasar el dedo. El hover-zoom escuchaba `mousemove`, que el
 *    navegador también emite de forma sintética al tocar la pantalla, así que un
 *    toque dejaba la foto ampliada y sin salida: no hay `mouseleave` en táctil
 *    que la devuelva. Ahora el gesto se filtra por `pointerType` y el toque abre
 *    el visor a pantalla completa (ImageLightbox), donde se amplía con los dedos.
 */
export function ProductGallery({ items, alt, activeIndex, onFirstImageReady }: Props) {
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [lightbox, setLightbox] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  /** Momento del último swipe: el click que viene atrás no tiene que abrir el visor. */
  const lastSwipe = useRef(0);
  /**
   * VIS-02 F2.2: la foto que se ve al abrir la ficha. Su miniatura declara el mismo ancho que la principal, así el
   * navegador elige el MISMO archivo y no la baja dos veces (como copia chica y como copia grande). Fija desde el
   * primer render: cambiar `sizes` después movería el `srcset` de una foto ya pintada.
   *
   * VIS-02 F3.3: con la bandera prendida, la ficha puede saltar a la foto del color elegido DESPUÉS del primer render
   * (?color= del link, color de la foto principal o el panel mayorista). Si la foto inicial se fijaba en el primer
   * render, la principal terminaba siendo otra y su miniatura se bajaba aparte como copia chica (Juana, Soulver). Ahora
   * las miniaturas de fotos se montan recién cuando cargó la principal, y la foto inicial es la que está activa en ese
   * momento. La ficha sigue tapada por el gate de pintado hasta esa misma carga, así que no se ve ninguna diferencia.
   * Con la bandera apagada todo queda como antes: miniaturas desde el primer render.
   */
  const primeraFoto = useRef<string | undefined>(undefined);
  if (!VARIANTES_DE_FOTOS && primeraFoto.current === undefined) primeraFoto.current = items[activeIndex ?? 0]?.src ?? items[0]?.src ?? '';
  const [miniaturasListas, setMiniaturasListas] = useState(!VARIANTES_DE_FOTOS);
  /**
   * VIS-02 F3.3 (2): con la bandera prendida, TODAS las fotos que llegaron a ser la principal antes de montar las
   * miniaturas. La principal pudo empezar a bajar una foto (el original, si es el ancho que eligió el navegador) y
   * saltar a la del color antes de cargarla; la miniatura de esa primera foto también declara el ancho de la principal
   * y reusa ese mismo archivo en vez de pedir aparte la copia chica.
   */
  const fotosPrincipales = useRef<Set<string>>(new Set());
  const habilitarMiniaturas = (fotoActiva: string | undefined) => {
    if (miniaturasListas) return;
    primeraFoto.current = fotoActiva ?? '';
    if (fotoActiva) fotosPrincipales.current.add(fotoActiva);
    setMiniaturasListas(true);
  };
  const comoPrincipal = (src: string) =>
    VARIANTES_DE_FOTOS ? fotosPrincipales.current.has(src) : src === primeraFoto.current;

  useEffect(() => {
    if (!VARIANTES_DE_FOTOS && typeof activeIndex === 'number') setIdx(activeIndex);
  }, [activeIndex]);
  /**
   * VIS-02 F3.3 (3): con la bandera prendida, la ficha elige el color (?color=, color de la foto principal) en efectos
   * que corren después del primer render. Si la principal se montaba en ese primer render, el navegador empezaba a bajar
   * la foto 0 y la cancelaba al saltar al color (ERR_ABORTED, bytes perdidos). Ahora la principal se monta un render
   * después (los efectos de la ficha y el de acá se agrupan en ese mismo render) y el índice del color se toma durante
   * el render, no en un efecto: la primera foto que se pide ya es la del color. La ficha está tapada por el gate de
   * pintado hasta que carga la principal, así que no se ve ninguna diferencia.
   */
  const [principalMontable, setPrincipalMontable] = useState(!VARIANTES_DE_FOTOS);
  useEffect(() => {
    if (!principalMontable) setPrincipalMontable(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [indiceAplicado, setIndiceAplicado] = useState<number | undefined>(undefined);
  // En la pasada que ajusta el índice React descarta lo renderizado y repite el render: no se anota nada en ella.
  const ajustandoIndice = VARIANTES_DE_FOTOS && activeIndex !== indiceAplicado;
  if (ajustandoIndice) {
    setIndiceAplicado(activeIndex);
    if (typeof activeIndex === 'number') setIdx(activeIndex);
  }

  const hasMany = items.length > 1;
  const safeIdx = items.length > 0 ? Math.min(idx, items.length - 1) : 0;
  const active = items[safeIdx] ?? null;
  const activeIsVideo = active?.kind === 'video';
  // Mientras no hay miniaturas, cada foto que pasa por la principal queda anotada (Set: idempotente entre renders).
  if (VARIANTES_DE_FOTOS && principalMontable && !ajustandoIndice && !miniaturasListas && active && !activeIsVideo) fotosPrincipales.current.add(active.src);

  // Al cambiar de slide, pausamos el video que estaba sonando.
  useEffect(() => {
    const v = videoRef.current;
    if (v && !v.paused) v.pause();
  }, [safeIdx]);

  // Si no hay imagen que esperar (galería vacía o el primer ítem es un video),
  // destrabamos el gate de una: el <img> nunca va a disparar onLoad.
  useEffect(() => {
    if (!active || activeIsVideo) habilitarMiniaturas(undefined);
    if (!onFirstImageReady) return;
    if (!active || activeIsVideo) onFirstImageReady();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, activeIsVideo, onFirstImageReady]);

  // La principal cargó (o falló): se fija la foto inicial y se montan las miniaturas.
  const principalLista = () => {
    habilitarMiniaturas(active && !activeIsVideo ? active.src : undefined);
    onFirstImageReady?.();
  };

  const goTo = (i: number) => setIdx(Math.max(0, Math.min(i, items.length - 1)));

  // Al cambiar de foto no queda ampliada la anterior.
  useEffect(() => setZoom(null), [safeIdx]);

  // Sólo las imágenes van al visor: el índice de la galería incluye los videos,
  // así que hay que traducirlo a la posición dentro de la lista de fotos.
  const imageSrcs = useMemo(
    () => items.filter((it) => it.kind === 'image').map((it) => it.src),
    [items],
  );
  const lightboxIndex = active && !activeIsVideo ? Math.max(0, imageSrcs.indexOf(active.src)) : 0;

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // Sólo con un mouse de verdad: en táctil el hover-zoom queda trabado.
    if (e.pointerType !== 'mouse' || activeIsVideo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setZoom({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    });
  };

  const openLightbox = () => {
    if (activeIsVideo || imageSrcs.length === 0) return;
    if (Date.now() - lastSwipe.current < 600) return; // veníamos de pasar de foto
    setZoom(null);
    setLightbox(true);
  };

  // Swipe táctil (mobile) para pasar entre fotos y videos. En un video se ignora
  // el swipe que arranca sobre la barra de controles (abajo) para no chocar con
  // el play/scrubber. Sólo actuamos si el gesto es claramente horizontal.
  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (items.length < 2) { touchRef.current = null; return; }
    const t = e.touches[0];
    if (activeIsVideo) {
      const rect = e.currentTarget.getBoundingClientRect();
      if ((t.clientY - rect.top) / rect.height > 0.8) { touchRef.current = null; return; }
    }
    touchRef.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start || items.length < 2) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
    lastSwipe.current = Date.now();
    goTo(dx < 0 ? safeIdx + 1 : safeIdx - 1);
  };

  const thumb = (item: GalleryItem, i: number, sizeCls: string) => (
    <button
      key={`${item.src}-${i}`}
      type="button"
      onClick={() => setIdx(i)}
      aria-label={item.kind === 'video' ? `Video ${i + 1}` : `Imagen ${i + 1}`}
      className={`${sizeCls} relative flex-shrink-0 overflow-hidden transition-opacity ${
        i === safeIdx ? 'border-2 border-text opacity-100' : 'border border-line opacity-70 hover:opacity-100'
      }`}
    >
      {item.kind === 'video' && item.poster ? (
        <StoreImage src={item.poster} alt="" transformWidth={160} className="h-full w-full object-cover" style={{ objectPosition: item.objectPosition || '50% 50%' }} />
      ) : item.kind === 'video' ? (
        <span className="flex h-full w-full items-center justify-center bg-secondary" />
      ) : !miniaturasListas ? null : (
        <StoreImage
          src={item.src}
          alt=""
          transformWidth={160}
          width={80}
          height={96}
          sizes={comoPrincipal(item.src) ? TAMANO_PRINCIPAL : TAMANO_MINIATURA}
          proporcionCaja={comoPrincipal(item.src) ? 3 / 4 : 80 / 96}
          className="h-full w-full object-cover"
        />
      )}
      {item.kind === 'video' && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/50">
            <Play className="h-3.5 w-3.5 fill-white text-white" />
          </span>
        </span>
      )}
    </button>
  );

  return (
    <>
      <div className={hasMany ? 'md:grid md:grid-cols-[80px_1fr] md:gap-3' : ''}>
        {hasMany && (
          <div className="no-scrollbar hidden md:flex md:max-h-[600px] md:flex-col md:gap-2 md:overflow-y-auto">
            {items.map((item, i) => thumb(item, i, 'w-20 h-20'))}
          </div>
        )}

        {/* Tope de alto en escritorio vía el ANCHO (60dvh = 80dvh × 3/4): con
            max-h sólo, en pantallas bajas el recuadro dejaba de ser 3:4 y cortaba
            arriba y abajo hasta las fotos que venían en 3:4 exacto. */}
        <div
          className={`relative mx-auto aspect-[3/4] w-full overflow-hidden rounded-xl bg-secondary md:max-w-[60dvh] ${
            activeIsVideo ? '' : 'cursor-zoom-in'
          }`}
          onPointerMove={handleMove}
          onPointerLeave={() => setZoom(null)}
          onPointerCancel={() => setZoom(null)}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onClick={openLightbox}
          role={activeIsVideo ? undefined : 'button'}
          aria-label={activeIsVideo ? undefined : 'Ver la foto en grande'}
        >
          {active && activeIsVideo ? (
            <video
              ref={videoRef}
              src={active.src}
              poster={active.poster}
              controls
              playsInline
              preload="none"
              className="h-full w-full object-cover"
              style={{ objectPosition: active.objectPosition || '50% 50%' }}
            />
          ) : active && !principalMontable ? null : active ? (
            <StoreImage
              src={active.src}
              alt={alt}
              transformWidth={1000}
              sizes={TAMANO_PRINCIPAL}
              proporcionCaja={3 / 4}
              sinVariantes={!!zoom}
              loading="eager"
              onLoad={VARIANTES_DE_FOTOS ? principalLista : onFirstImageReady}
              onError={VARIANTES_DE_FOTOS ? () => habilitarMiniaturas(active.src) : undefined}
              className="h-full w-full object-cover transition-transform duration-200"
              style={zoom ? { transform: 'scale(1.6)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[calc(12px_*_var(--font-scale,1))] font-semibold uppercase tracking-[1px] text-subtle">
              Sin imagen
            </div>
          )}
        </div>
      </div>

      {hasMany && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto md:hidden">
          {items.map((item, i) => thumb(item, i, 'w-20 h-24'))}
        </div>
      )}

      {lightbox && (
        <ImageLightbox
          images={imageSrcs}
          alt={alt}
          startIndex={lightboxIndex}
          onIndexChange={(i) => {
            // Al cerrar, la galería queda en la misma foto que se estaba viendo.
            const pos = items.findIndex((it) => it.kind === 'image' && it.src === imageSrcs[i]);
            if (pos >= 0) setIdx(pos);
          }}
          onClose={() => setLightbox(false)}
        />
      )}
    </>
  );
}
