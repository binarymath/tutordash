import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const ALLOWED_LOCAL_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

const ALLOWED_TARGET_HOSTS = [
  'docs.google.com',
  'sheets.googleapis.com',
  'drive.google.com',
  'googleusercontent.com',
];

const isAllowedTargetHost = (hostname) => {
  const lower = String(hostname || '').toLowerCase();
  return ALLOWED_TARGET_HOSTS.some(
    (host) => lower === host || lower.endsWith('.' + host)
  );
};

const readJsonBody = (req) =>
  new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 65536) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });

// Plugin que emula o /api/proxy da Vercel em desenvolvimento local.
// Em produção (Vercel), este plugin é ignorado e a função serverless real toma controle.
function localProxyPlugin() {
  return {
    name: 'local-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', async (req, res) => {
        const origin = req.headers?.origin || '';

        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Vary', 'Origin');

        if (origin) {
          if (!ALLOWED_LOCAL_ORIGINS.has(origin)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Origem não autorizada.' }));
            return;
          }
          res.setHeader('Access-Control-Allow-Origin', origin);
        }
        res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        let targetUrl = '';
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          targetUrl = typeof body?.url === 'string' ? body.url.trim() : '';
        } else if (req.method === 'GET') {
          const urlParam = new URL(req.url, 'http://localhost').searchParams.get('url');
          if (urlParam) {
            try {
              targetUrl = decodeURIComponent(urlParam).trim();
            } catch {
              targetUrl = '';
            }
          }
        } else {
          res.writeHead(405, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Método não permitido.' }));
          return;
        }

        if (!targetUrl) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Parâmetro url ausente.' }));
          return;
        }

        try {
          const parsed = new URL(targetUrl);
          if (parsed.protocol !== 'https:' || !isAllowedTargetHost(parsed.hostname)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Domínio de destino não autorizado para processamento.' }));
            return;
          }

          const upstream = await fetch(parsed.toString(), {
            redirect: 'follow',
            credentials: 'omit',
            headers: {
              'User-Agent': 'TutorDash-Bot/1.0',
              'Accept': 'text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            },
          });

          if (upstream.status === 302 || upstream.status === 401 || upstream.status === 403) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
              code: 'PRIVATE_SHEET',
            }));
            return;
          }

          const contentType = upstream.headers.get('content-type') || '';
          const finalUrl = upstream.url || '';
          if (finalUrl) {
            const finalParsed = new URL(finalUrl);
            if (finalParsed.hostname === 'accounts.google.com' || finalParsed.hostname.endsWith('.accounts.google.com')) {
              res.writeHead(403, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({
                error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
                code: 'PRIVATE_SHEET',
              }));
              return;
            }
            if (finalParsed.protocol !== 'https:' || !isAllowedTargetHost(finalParsed.hostname)) {
              res.writeHead(403, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Redirecionamento para domínio não autorizado.' }));
              return;
            }
          }

          if (contentType.toLowerCase().includes('text/html')) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
              code: 'PRIVATE_SHEET',
            }));
            return;
          }

          if (!upstream.ok) {
            res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `O servidor de destino respondeu com ${upstream.status}` }));
            return;
          }

          if (contentType) res.setHeader('Content-Type', contentType);
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

          const buffer = await upstream.arrayBuffer();
          res.writeHead(200);
          res.end(Buffer.from(buffer));
        } catch (err) {
          console.error('[local-api-proxy] Erro:', err?.name || 'Error');
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Erro interno no proxy local' }));
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localProxyPlugin()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/utils/**', 'src/services/**', 'src/components/**'],
      exclude: ['src/test/**'],
    },
  },
});
