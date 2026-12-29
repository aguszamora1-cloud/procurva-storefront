import { sectionElementOf, SECTION_LABELS } from '@/lib/previewInspect';
import { getPreviewChannel, isSectionKey } from '@/lib/previewChannel';

export function installComparison(params: URLSearchParams) {
  const host = location.origin;
  const ch = getPreviewChannel();
  if (!ch) throw Error('Falta canal');
  let recipient = '';
  let session: { doc: string; channel: string; companyId: string; storeKey: string } | null = null;
  const send = (action: string, body: any) => {
    if (session && getPreviewChannel()?.acked)
      parent.postMessage({ type: 'pc:mirror/1', ...session, action, body }, recipient);
  };
  if (params.has('personalizar'))
    window.addEventListener('keydown', (e) => {
      if (
        !session ||
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== 'z'
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest('input,textarea,select,[contenteditable=true],[role=textbox],dialog,[role=dialog]')
      )
        return;
      e.preventDefault();
      send('history', e.shiftKey);
    });
  const pick = installPicker((panel) => send('pick', panel), params);
  ch.onHandshake((active) => {
    if (!active) {
      session = null;
      firstView?.disconnect();
      firstView = undefined;
      pick(false, '', {});
    }
  });
  window.addEventListener(
    'click',
    (event) => {
      const a = event.target instanceof Element && event.target.closest('a');
      if (
        a &&
        (a.target === '_blank' ||
          a.origin !== host ||
          a.hasAttribute('download') ||
          (a.pathname.startsWith('/checkout') && !params.has('personalizar')))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  let ignore = 0,
    route = '',
    queued = false;
  const valid = (p: string) =>
    /^\/(?:productos|categorias|carrito|checkout|(?:producto|categoria|combo)\/[\w%.~-]+)?(?:\?[^#]{0,600})?$/.test(
      p,
    ) && !p.includes('..');
  // El canal puede confirmar identidad antes de que BrowserRouter esté montado.
  // Conservar la última intención sin borrar los parámetros de arranque.
  let pendingPath = '';
  let firstView: MutationObserver | undefined;
  function navigate(p: string) {
    if (!valid(p)) return;
    if (!document.querySelector('header,main,.ga,.ms')) {
      pendingPath = p;
      if (!firstView) {
        firstView = new MutationObserver(() => {
          if (!document.querySelector('header,main,.ga,.ms')) return;
          firstView?.disconnect();
          firstView = undefined;
          navigate(pendingPath);
        });
        firstView.observe(document.body, { childList: true, subtree: true });
      }
      return;
    }
    pendingPath = p;
    if (current() === p) return;
    ignore = performance.now() + 400;
    route = p;
    history.replaceState({ idx: 0 }, '', p);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    scrollTo(0, 0);
  }
  const current = () => location.pathname + (location.search.includes('pc_preview') ? '' : location.search);
  function report() {
    const p = current();
    if (valid(p) && p !== route) {
      route = p;
      ignore = performance.now() + 400;
      send('path', p);
    }
  }
  for (const k of ['pushState', 'replaceState'] as const) {
    const original = history[k].bind(history);
    history[k] = (data: any, title: string, url?: string | URL | null) => {
      const u = new URL(url || location.href, location.href);
      if (
        u.origin !== host ||
        (u.pathname.startsWith('/checkout') && !(params.has('personalizar') && u.pathname === '/checkout')) ||
        u.pathname.startsWith('/editor')
      )
        return;
      original(data, title, url);
      queueMicrotask(report);
    };
  }
  addEventListener('popstate', report);
  const max = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);
  function marks() {
    const map = new Map<string, number>();
    for (const el of document.querySelectorAll<HTMLElement>('[data-pc-section],main section,footer,h1,h2')) {
      const rect = el.getBoundingClientRect();
      if (!rect.height) continue;
      const label =
        el.dataset.pcSection ||
        (/^(FOOTER|H1)$/.test(el.tagName) ? el.tagName : el.matches('h2') ? el.innerText.trim().toLowerCase() : '');
      if (label && !map.has(label)) map.set(label, Math.max(0, rect.top + scrollY));
    }
    return [...map].sort((a, b) => a[1] - b[1]);
  }
  addEventListener(
    'scroll',
    () => {
      if (params.has('personalizar') || queued || performance.now() < ignore) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (performance.now() < ignore) return;
        const entries = marks(),
          i = entries.filter(([, y]) => y <= scrollY + 3).length - 1;
        const [mark, y] = entries[i] || ['', 0],
          end = entries[i + 1]?.[1] ?? max();
        send('scroll', {
          mark,
          fraction: (scrollY - y) / Math.max(1, end - y),
          ratio: scrollY / Math.max(1, max()),
        });
      });
    },
    { passive: true },
  );
  return (e: MessageEvent) => {
    recipient = e.origin;
    const { doc, channel, action, body } = e.data;
    session = { doc, channel, companyId: e.data.companyId, storeKey: e.data.storeKey };
    if (action === 'designer' && params.has('personalizar')) {
      pick(body === true, e.data.marked, e.data.labels, e.data.focus);
    }
    if (action === 'path' && typeof body === 'string') navigate(body);
    if (action === 'scroll' && Number.isFinite(body?.ratio) && Number.isFinite(body.fraction)) {
      const list = marks(),
        i = list.findIndex(([key]) => key === body.mark);
      let top = body.ratio * max();
      if (i >= 0 && body.ratio > 0.01 && body.ratio < 0.99) {
        const start = list[i][1];
        top = start + body.fraction * ((list[i + 1]?.[1] ?? max()) - start);
      }
      ignore = performance.now() + 130;
      scrollTo({ top, behavior: 'instant' });
    }
  };
}

function installPicker(select: (value: string) => void, params: URLSearchParams) {
  type Target = { element: Element; id: string; name: string };
  let enabled = false,
    marked = '',
    labels: Record<string, string> = {},
    hovered: Target | undefined;
  const outline = document.createElement('div'),
    tag = document.createElement('span');
  outline.dataset.pcPicker = '';
  outline.setAttribute('aria-hidden', 'true');
  outline.style.cssText =
    'position:fixed;z-index:2147483645;pointer-events:none;box-sizing:border-box;border:2px solid #0757ff;display:none';
  tag.style.cssText =
    'position:absolute;background:#0757ff;color:white;padding:3px 8px;font:500 13px/18px system-ui;white-space:nowrap;border-radius:3px;overflow:hidden;text-overflow:ellipsis;letter-spacing:normal';
  outline.append(tag);
  function block(wrapper: Element, key: string): Target | undefined {
    const element =
      Array.from(wrapper.children).find((x) => x.getClientRects().length) ||
      wrapper.querySelector('section,article,figure,div:not([style*="display: contents"])');
    if (!element) return;
    const name = labels[key] || SECTION_LABELS[key];
    if (name) return { element, id: key, name: key === 'trust_badges' ? 'Beneficios de compra' : name };
  }
  const rules = [
    ['#outfits', 'outfits', 'Conjuntos'],
    ['section:has(input[aria-label="Tu email"])', 'newsletter', 'Suscripción'],
    ['section:has(> div > button[title] > span.bg-gradient-to-tr)', 'stories', 'Historias'],
    ['section:has(> div > button > div[class*="aspect-[9/16]"])', 'reels', 'Videos'],
    ['section:has(> div > div.gap-4 > [class*="basis-[80vw]"])', 'social_proof', 'Testimonios'],
    ['div.border-t.pt-6:has(> div > div.flex > div.ml-3)', 'purchase_flow', 'Proceso de compra'],
    ['p:has(> .lucide-truck.flex-none)', 'shipping_promise', 'Promesa de envío'],
    ['footer,.ga-foot', 'footer', 'Pie de página'],
    ['.ga-head nav,header nav,header a[href^="/categoria/"]', 'menu', 'Menú de navegación'],
    ['header,.ga-head,.ms-head', 'head', 'Encabezado'],
    ['.ms-hero,.ga-hero,.ga-campaign,.ga-cover', 'hero', 'Banner principal'],
    ['.ga-btn,button[type=submit]', 'buttons', 'Botones'],
    ['a[href^="/categoria/"]', 'categories', 'Categorías'],
    ['h1,h2,h3,.ga-heading', 'type', 'Estilo del título'],
  ];
  let pinned: Target | undefined;
  function locate(id: string): Target | undefined {
    if (pinned?.id === id && pinned.element.isConnected && pinned.element.getClientRects().length) return pinned;
    if (!isSectionKey(id)) return;
    const escaped = CSS.escape(id);
    const wrapper = document.querySelector(
      '[data-pc-section="' + escaped + '"],[data-pc-instance="' + escaped + '"]',
    );
    if (wrapper) return block(wrapper, id);
    for (const [selector, key, name] of rules) {
      if (key !== id || id === 'type' || id === 'buttons' || id === 'categories') continue;
      const element = Array.from(document.querySelectorAll(selector)).find(el => el.getClientRects().length);
      if (element) return {element, id, name};
    }
    const detail = location.pathname.startsWith('/producto/');
    if (detail || location.pathname === '/checkout') {
      const alternatives: Record<string, [string, string]> = {
        product_layout: ['h1', 'Ficha de producto'],
        checkout: ['main h1, main h2', 'Pagos y entrega'],
        product_reviews: ['section:has(.lucide-star)', 'Reseñas'],
        upsell: ['section:has(button[aria-label="Agregar"])', 'Complementarios'],
      };
      const entry = alternatives[id];
      if (entry) {
        const element = document.querySelector(entry[0]);
        if (element) return {element, id, name: entry[1]};
      }
    }
    if (id === 'menu') return locate('head');
  }
  function resolve(el: EventTarget | null): Target | undefined {
    if (!(el instanceof Element)) return;
    const legacy = el.closest('footer[data-enhanced] .pc-legal,footer[data-enhanced] .fv-sign,footer[data-enhanced] .ms-ft__priv,footer[data-enhanced]>.border-t button,footer[data-enhanced].ga-foot>div:not(.fv-mount) >button');
    if(legacy)return {element:el.closest('a,button')??legacy,id:legacy.matches('.fv-sign')?'footer:12':'footer:10',name:legacy.matches('.fv-sign')?'Marca ProCurva':'Información legal'};
    const zone = el.closest<HTMLElement>('[data-footer-zone]');
    if (zone && zone.closest('footer') && /^(?:[0-9]|1[0-2])$/.test(zone.dataset.footerZone ?? ''))
      return {element:el.closest('a,button,img,.fv-title,.fv-copy p,.fv-copy small,.fv-shop,.fv-methods span,.fv-band>div')??zone, id:'footer:'+zone.dataset.footerZone,name:['Diseño','Identidad de marca','Beneficios','Imagen y contenido','Columnas y enlaces','Datos de contacto','Redes sociales','Locales','Medios de pago','Medios de envío','Información legal','Apariencia','Marca ProCurva'][Number(zone.dataset.footerZone)]};
    const custom = el.closest<HTMLElement>('[data-pc-instance]');
    if (custom?.dataset.pcInstance) return block(custom, custom.dataset.pcInstance);
    const core = sectionElementOf(el),
      key = core?.getAttribute('data-pc-section');
    if (core && key && ['hero', 'categories', 'trust_badges'].includes(key)) return block(core, key);
    const card = el.closest('.ga-card,.ms-card,article:has(a[href^="/producto/"]),[data-product-card]');
    if (card) return { element: card, id: 'cards', name: 'Tarjetas de producto' };
    if (core && key) return block(core, key);
    const bar = el.closest('.animate-marquee')?.parentElement?.parentElement || el.closest('.ga-bar');
    if (bar) return { element: bar, id: 'head', name: 'Barra de anuncios' };
    for (const [selector, id, name] of rules) {
      const element = el.closest(selector);
      if (element) return { element, id, name };
    }
    if (location.pathname.startsWith('/producto/'))
      return { element: el, id: 'product_layout', name: 'Ficha de producto' };
    if (location.pathname === '/checkout') return { element: el, id: 'checkout', name: 'Pagos y entrega' };
  }
  let selectedFooter:Target|undefined;
  let pending = 0;
  function paint() {
    pending = 0;
    outline.style.display = 'none';
    if (!enabled) return;
    let target = hovered ?? (marked==='footer' && selectedFooter?.element.isConnected ? selectedFooter : undefined);
    if (!target?.element.isConnected) {
      target = pinned = marked ? locate(marked) : undefined;
    }
    if (!target) return;
    const r = target.element.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return;
    // El encabezado fijo puede cubrir el bloque que sigue seleccionado al hacer scroll.
    const header = document.querySelector('header,.ms-hd,.ga-head');
    const limit =
      header && !header.contains(target.element) && !['head', 'menu'].includes(target.id)
        ? Math.max(0, header.getBoundingClientRect().bottom)
        : 0;
    const visibleTop = Math.max(limit, r.top);
    if (r.bottom <= visibleTop || (!hovered && r.top < limit - 1)) return;
    if (!outline.isConnected) document.body.append(outline);
    outline.dataset.pcPicker = target.id;
    tag.textContent = target.name;
    Object.assign(outline.style, {
      display: 'block',
      left: r.left + 'px',
      top: visibleTop + 'px',
      width: r.width + 'px',
      height: r.bottom - visibleTop + 'px',
    });
    const top = visibleTop - limit >= 28 && target.id !== 'hero' ? -26 : 0;
    Object.assign(tag.style, {
      left: Math.min(Math.max(0, r.left), Math.max(0, innerWidth - 205)) - r.left + 'px',
      top: top + 'px',
      maxWidth: Math.min(290, innerWidth - Math.max(0, r.left) - 4) + 'px',
    });
  }
  function schedule() {
    if (!pending) pending = requestAnimationFrame(paint);
  }
  function reset() {
    hovered = undefined;
    schedule();
  }
  function capture(e: Event) {
    if (!enabled) return;
    if(['contextmenu','dragstart'].includes(e.type) && !(e.target instanceof Element && e.target.closest('footer[data-enhanced]')))return;
    const target = resolve(e.target);
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'click' && target) {
      selectedFooter=target.id.startsWith('footer:')?target:undefined;
      hovered = target;
      schedule();
      select(target.id);
    }
  }
  let frame = 0;
  let retry = 0;
  let flash: Animation | undefined;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(retry);
    flash?.cancel();
  }
  function reveal(id: string, attempt = 0) {
    stop();
    const target = locate(id);
    if (!target || !target.element.getBoundingClientRect().height) {
      // Page transitions can commit after the authenticated message.
      if (attempt < 5) retry = window.setTimeout(() => reveal(id, attempt + 1), 60 * (attempt + 1));
      return;
    }
    const el = target.element;
    const start = scrollY;
    const atTop = id === 'head' || id === 'menu';
    const begin = performance.now();
    const header = document.querySelector('header,.ms-hd,.ga-head');
    const inset = () => Math.min(innerHeight / 3, Math.max(0, header?.getBoundingClientRect().bottom ?? 0)) + 30;
    const initial = el.getBoundingClientRect();
    const visible = !atTop && initial.top >= inset() - 1 &&
      initial.top + Math.min(initial.height, 180) <= innerHeight;
    const tick = (now: number) => {
      if (!el.isConnected) return;
      const t = motion.matches || visible ? 1 : Math.min(1, Math.max(0, (now - begin) / 270));
      const rect = el.getBoundingClientRect();
      if (!visible) {
        const dest = atTop ? 0 : Math.min(Math.max(0, rect.top + scrollY - inset()),
          Math.max(0, document.documentElement.scrollHeight - innerHeight));
        scrollTo({top: start + (dest - start) * (1 - (1 - t) ** 3), behavior: 'instant'});
      }
      if (t < 1) frame = requestAnimationFrame(tick);
      else {
        schedule();
        if (!motion.matches) flash = el.animate([
          {outline: '2px solid rgba(7,87,255,.45)', outlineOffset: '-2px'},
          {outline: '2px solid transparent', outlineOffset: '-2px'},
        ], {duration: 480, easing: 'ease-out'});
      }
    };
    tick(begin);
  }
  if (params.has('personalizar')) {
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate'])
      window.addEventListener(type, stop, {capture: true, passive: true});
    window.addEventListener(
      'pointermove',
      (e) => {
        if (enabled) {
          hovered = resolve(e.target);
          schedule();
        }
      },
      true,
    );
    window.addEventListener('scroll', reset, true);
    window.addEventListener('resize', reset);
    document.addEventListener('pointerleave', reset);
    document.addEventListener('load', schedule, true);
    const root = document.getElementById('root');
    if (root) new MutationObserver(schedule).observe(root, { childList: true, subtree: true });
    for (const name of ['click', 'mousedown', 'pointerdown', 'submit', 'auxclick','contextmenu','dragstart'])
      window.addEventListener(name, capture, true);
  }
  return (v: boolean, key: string, names: Record<string, string>, focus?: string) => {
    if (!v || key !== marked || focus) {
      stop();
      if (key !== marked) pinned = undefined;
      if (focus || !v || hovered?.id !== key) hovered = undefined;
    }
    if(!v||key!=='footer'||focus)selectedFooter=undefined;
    enabled = v;
    labels = names || {};
    marked = typeof key === 'string' ? key : '';
    if (!enabled) outline.remove();
    if (isSectionKey(focus)) reveal(focus);
    schedule();
  };
}
