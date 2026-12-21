// Antes de App y del cliente HTTP. Cubre también Classic aunque el comparador
// y las plantillas estén deshabilitados. Se usa la misma guarda de main, que
// ya valida el método y la ruta completa de cada RPC de lectura.
import { initDesignerFrame } from './designerFrame';
import { parentOrigins } from './previewChannel';
import { templatePreviewBlocked } from './templatePreviewGuard';
import { installWriteGuard, READ_RPCS } from './writeGuard';

if (typeof window !== 'undefined' && window.parent !== window) {
  const tipo = initDesignerFrame(parentOrigins());
  if (tipo === 'designer' ||
    (tipo === 'unknown' && new URLSearchParams(window.location.search).get('pc_preview') === '1')) {
    installWriteGuard(templatePreviewBlocked, '[diseñador LEG]');
    // Mantener la lista exacta de LEG incluso si cambia el comparador.
    const protegido = window.fetch;
    window.fetch = (input, init) => {
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      if (method.toUpperCase() === 'POST') {
        const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
        const rpc = /^\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(url.pathname);
        if (!rpc || !READ_RPCS.has(rpc[1])) {
          templatePreviewBlocked.push('POST ' + url.pathname);
          return Promise.reject(new TypeError('Diseñador: escritura bloqueada'));
        }
      }
      return protegido(input, init);
    };
  }
}
