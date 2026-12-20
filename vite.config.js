import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Plugin que emula o /api/proxy da Vercel em desenvolvimento local.
// Em produção (Vercel), este plugin é ignorado e a função serverless real toma controlo.
function localProxyPlugin() {
  return {
    name: 'local-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', async (req, res) => {
        // Headers CORS — enviados sempre, tal como na função Vercel
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Cache-Control');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const urlParam = new URL(req.url, 'http://localhost').searchParams.get('url');
        if (!urlParam) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Missing url parameter' }));
          return;
        }

        try {
          const targetUrl = decodeURIComponent(urlParam);

          // Proteção de Segurança e Privacidade (LGPD / SSRF):
          const parsed = new URL(targetUrl);
          const allowedHosts = [
            'docs.google.com',
            'sheets.googleapis.com',
            'drive.google.com',
            'googleusercontent.com'
          ];
          const isAllowed = allowedHosts.some(host => parsed.hostname === host || parsed.hostname.endsWith('.' + host));
          if (!isAllowed) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Domínio de destino não autorizado para processamento.' }));
            return;
          }

          // Usa o fetch global do Node 18+ (disponível no Vite 4+)
          const upstream = await fetch(targetUrl, {
            redirect: 'follow',
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; TutorDash-Proxy/1.0)',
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

          if (!upstream.ok) {
            res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `O servidor de destino respondeu com ${upstream.status}` }));
            return;
          }

          const contentType = upstream.headers.get('content-type') || '';
          const finalUrl = upstream.url || '';
          if (finalUrl.includes('accounts.google.com') || contentType.toLowerCase().includes('text/html')) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
              code: 'PRIVATE_SHEET',
            }));
            return;
          }

          if (contentType) res.setHeader('Content-Type', contentType);
          res.setHeader('Cache-Control', 'no-store');

          const buffer = await upstream.arrayBuffer();
          res.writeHead(200);
          res.end(Buffer.from(buffer));
        } catch (err) {
          console.error('[local-api-proxy] Erro:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Erro interno no proxy local', details: err.message }));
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

