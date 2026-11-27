// Serverless (Vercel): respuesta para un archivo de /assets que no existe en
// este deploy (por ejemplo, una pestaña abierta antes de un deploy que pide un
// chunk viejo).
//
// Sin esta ruta, el catch-all de la SPA devolvía app.html con 200, y como
// /assets/* se sirve como inmutable (headers de vercel.json), el navegador
// podía guardar ESE HTML durante un año bajo el nombre del chunk. Si después se
// volvía a ese deploy (rollback), el chunk quedaba roto para ese visitante.
//
// Acá: 404 y no-store. El Cache-Control de una función tiene prioridad sobre el
// de vercel.json (docs de Vercel, "Cache-Control headers"), así que el 404
// nunca queda guardado aunque la regla de /assets también aplique.
//
// Ruta: vercel.json reescribe /assets/:path* → /api/asset-faltante. Los
// rewrites corren sólo si el archivo no existe: los assets reales no pasan
// por acá.

export default function handler(_req: any, res: any) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).send('Not found\n');
}
