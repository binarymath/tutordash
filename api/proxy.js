/* global process, Buffer */
const ALLOWED_TARGET_HOSTS = [
  'docs.google.com',
  'sheets.googleapis.com',
  'drive.google.com',
  'googleusercontent.com',
];

const STATIC_ALLOWED_ORIGINS = new Set([
  'https://tutordash.com.br',
  'https://www.tutordash.com.br',
  'https://tutordashdracker.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

const isAllowedTargetHost = (hostname) => {
  const lower = String(hostname || '').toLowerCase();
  return ALLOWED_TARGET_HOSTS.some(
    (host) => lower === host || lower.endsWith('.' + host)
  );
};

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (STATIC_ALLOWED_ORIGINS.has(origin)) return true;

  // Permite previews do próprio projeto na Vercel
  if (/^https:\/\/tutordash[a-z0-9-]*\.vercel\.app$/i.test(origin)) {
    return true;
  }

  if (process.env.VERCEL_URL && origin === `https://${process.env.VERCEL_URL}`) {
    return true;
  }

  const extraOrigins = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return extraOrigins.includes(origin);
};

const extractTargetUrl = (req) => {
  if (req.method === 'POST') {
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body);
        return parsed?.url || '';
      } catch {
        return '';
      }
    }
    return req.body?.url || '';
  }
  return req.query?.url || '';
};

export default async function handler(req, res) {
  const origin = req.headers?.origin || '';

  // Cabeçalhos de privacidade e não-armazenamento em cache (LGPD)
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Vary', 'Origin');

  if (origin) {
    if (!isAllowedOrigin(origin)) {
      return res.status(403).json({ error: 'Origem não autorizada.' });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Responde ao preflight do browser e encerra
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const rawUrl = extractTargetUrl(req);
  if (!rawUrl || typeof rawUrl !== 'string') {
    return res.status(400).json({ error: 'Parâmetro url ausente.' });
  }

  try {
    let targetUrl = rawUrl.trim();
    if (req.method === 'GET') {
      try {
        targetUrl = decodeURIComponent(targetUrl);
      } catch {
        return res.status(400).json({ error: 'URL inválida.' });
      }
    }

    // Proteção de Segurança e Privacidade (LGPD / SSRF):
    // Exige HTTPS e limita estritamente aos domínios do Google Workspace
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:') {
      return res.status(403).json({ error: 'Apenas conexões HTTPS são permitidas.' });
    }

    if (!isAllowedTargetHost(parsed.hostname)) {
      return res.status(403).json({ error: 'Domínio de destino não autorizado para processamento.' });
    }

    // redirect:'follow' é necessário — o Google Sheets redireciona antes de servir o arquivo
    // credentials:'omit' garante que cookies/sessão do usuário NÃO são enviados ao Google
    const response = await fetch(parsed.toString(), {
      redirect: 'follow',
      credentials: 'omit',
      headers: {
        'User-Agent': 'TutorDash-Bot/1.0',
        'Accept': 'text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });

    // Bloco de verificação: respostas de redirecionamento ou acesso negado
    if (response.status === 302 || response.status === 401 || response.status === 403) {
      return res.status(403).json({
        error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
        code: 'PRIVATE_SHEET',
      });
    }

    const contentType = response.headers.get('content-type') || '';
    const finalUrl = response.url || '';

    // Revalida o domínio final após redirecionamentos (mitigação de SSRF via redirect)
    if (finalUrl) {
      let finalParsed;
      try {
        finalParsed = new URL(finalUrl);
      } catch {
        return res.status(403).json({ error: 'Redirecionamento inválido.' });
      }

      if (finalParsed.hostname === 'accounts.google.com' || finalParsed.hostname.endsWith('.accounts.google.com')) {
        return res.status(403).json({
          error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
          code: 'PRIVATE_SHEET',
        });
      }

      if (finalParsed.protocol !== 'https:' || !isAllowedTargetHost(finalParsed.hostname)) {
        return res.status(403).json({ error: 'Redirecionamento para domínio não autorizado.' });
      }
    }

    if (contentType.toLowerCase().includes('text/html')) {
      return res.status(403).json({
        error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
        code: 'PRIVATE_SHEET',
      });
    }

    if (!response.ok) {
      return res
        .status(response.status)
        .json({ error: `O servidor de destino respondeu com ${response.status}` });
    }

    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }

    // Sem cache em CDN/Edge (LGPD): dados de estudantes nunca devem ficar retidos em servidores intermediários
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    const buffer = await response.arrayBuffer();
    return res.status(200).send(Buffer.from(buffer));
  } catch (error) {
    // Não registra URLs ou detalhes potencialmente sensíveis nos logs do servidor
    console.error('[TutorDash Proxy] Falha na requisição:', error?.name || 'Error');
    return res.status(500).json({
      error: 'Erro interno ao processar a solicitação.',
    });
  }
}
