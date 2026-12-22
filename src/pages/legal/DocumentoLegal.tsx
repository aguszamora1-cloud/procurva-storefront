import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { Seo } from '@/components/Seo';
import { RouteNotFound } from '@/pages/RouteNotFound';
import { bloquesDeTexto, esTipoDocumento, fechaLarga, type DocumentoLegal as Documento } from '@/lib/legal/datos';
import { pedirDocumento } from '@/lib/legal/solicitudes';

/**
 * LEG B1 / C3 · Documento legal publicado por el comercio (/legal/<tipo>).
 *
 * Sólo muestra lo que el servidor devuelve como publicado: sin documento (o con
 * el interruptor apagado) la ruta no existe. El contenido es texto plano: nunca
 * se interpreta HTML.
 */
export function DocumentoLegal() {
  const { tipo = '' } = useParams();
  const config = useStore();
  const valido = esTipoDocumento(tipo);
  // undefined = cargando · null = no hay documento publicado
  const [doc, setDoc] = useState<Documento | null | undefined>(valido ? undefined : null);

  useEffect(() => {
    if (!esTipoDocumento(tipo)) {
      setDoc(null);
      return;
    }
    let vivo = true;
    setDoc(undefined);
    void pedirDocumento(tipo).then((d) => vivo && setDoc(d));
    return () => {
      vivo = false;
    };
  }, [tipo]);

  if (doc === undefined) return <div className="min-h-[60dvh]" aria-busy="true" />;
  if (doc === null) return <RouteNotFound />;

  const bloques = bloquesDeTexto(doc.contenido);
  // Texto del canal actual. No pasa a integrar el documento versionado ni se copia a otro canal.
  const politica = (doc.tipo === 'envios' ? config.policyShipping :
    doc.tipo === 'cambios' ? config.policyReturns : '')?.trim();
  const compactar = (texto: string) => texto.replace(/\s+/g, ' ').trim();
  const mostrarPolitica = politica && !compactar(doc.contenido).includes(compactar(politica));
  const primerParrafo = bloques.find((b) => b.tipo === 'parrafo');

  return (
    <>
    <article className="mx-auto max-w-3xl px-5 py-10 md:py-14" data-pagina-legal="documento" data-legal-tipo={doc.tipo}>
      <Seo
        title={`${doc.titulo} · ${config.name}`}
        description={primerParrafo?.tipo === 'parrafo' ? primerParrafo.texto.slice(0, 160) : config.metaDescription}
        slug={config.slug}
        siteName={config.name}
      />
      <h1 className="font-heading text-[calc(28px_*_var(--font-scale,1))] font-bold leading-tight tracking-tight text-text md:text-[calc(38px_*_var(--font-scale,1))]">
        {doc.titulo}
      </h1>
      <p className="mt-3 text-[calc(13px_*_var(--font-scale,1))] text-muted" data-legal-vigencia>
        Vigente desde el {fechaLarga(doc.vigenteDesde)} · Versión {doc.version}
      </p>

      <div className="mt-8 space-y-4 text-[calc(15px_*_var(--font-scale,1))] leading-relaxed text-text">
        {bloques.map((b, i) =>
          b.tipo === 'subtitulo' ? (
            <h2 key={i} className="pt-4 font-heading text-[calc(19px_*_var(--font-scale,1))] font-semibold leading-snug text-text">
              {b.texto}
            </h2>
          ) : b.tipo === 'lista' ? (
            <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-subtle">
              {b.items.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          ) : (
            <p key={i} className="whitespace-pre-line">
              {b.texto}
            </p>
          ),
        )}
      </div>

      {doc.anteriores.length > 0 && (
        <details className="mt-12 border-t border-line pt-6" data-legal-anteriores>
          <summary className="cursor-pointer text-[calc(14px_*_var(--font-scale,1))] font-semibold text-text">Versiones anteriores</summary>
          <ul className="mt-4 space-y-2 text-[calc(13px_*_var(--font-scale,1))] text-muted">
            {doc.anteriores.map((a) => (
              <li key={a.version}>
                Versión {a.version}: vigente del {fechaLarga(a.vigenteDesde)} al {fechaLarga(a.hasta)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
    {mostrarPolitica && (
      <aside className="mx-auto max-w-3xl border-t border-line px-5 py-8 text-text" data-legal-politica-comercial>
        <h2 className="font-heading text-lg font-semibold">
          {doc.tipo === 'cambios' ? 'Cambios comerciales voluntarios' : 'Opciones de entrega de esta tienda'}
        </h2>
        <p className="mt-3 whitespace-pre-line break-words">{politica}</p>
        <p className="mt-2 text-sm text-muted">La información comercial del vendedor no limita tus derechos como consumidor.</p>
      </aside>
    )}
    </>
  );
}
