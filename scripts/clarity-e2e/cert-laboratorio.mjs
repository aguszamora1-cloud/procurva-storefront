// CLARITY-1C.4 · certificado descartable del laboratorio (lab.key + lab.crt).
//
// Lo usan las pruebas en navegador: Chromium confía en él por su huella SPKI
// (huellaCertificado en laboratorio.mjs), nunca ignorando errores. Vence a los 7
// días: se genera en cada corrida del control centralizado y no se guarda.
//
// Uso: node scripts/clarity-e2e/cert-laboratorio.mjs <dir salida>
// Necesita openssl en el PATH (viene en los runners de GitHub y en Git para Windows).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const DIR = path.resolve(process.argv[2] || 'cert-laboratorio');
fs.mkdirSync(DIR, { recursive: true });
const HOSTS = [
  'www.rosariosportwear.com', 'rosariosportwear.procurva.app', 'mayoristarosario.procurva.app',
  'indumentaria-vr.procurva.app', 'supabase.lab.test', 'www.clarity.ms', 'z.clarity.ms', 'localhost',
];
const r = spawnSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '7',
  '-keyout', path.join(DIR, 'lab.key'), '-out', path.join(DIR, 'lab.crt'),
  '-subj', '/CN=ProCurva laboratorio Clarity',
  '-addext', `subjectAltName=${HOSTS.map((h) => `DNS:${h}`).join(',')}`,
  '-addext', 'basicConstraints=critical,CA:TRUE',
], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
if (r.status !== 0) {
  console.error(r.stderr || r.error?.message || 'openssl falló');
  process.exit(1);
}
console.log(`certificado del laboratorio en ${DIR} (7 días)`);
