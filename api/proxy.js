/* eslint-env node */
export default async function handler(req, res) {
  // ── CORS headers — sempre enviados, inclusive no preflight OPTIONS ──
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Cache-Control');

  // Responde ao preflight do browser e encerra
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ error: 'Missing url parameter' });
  }

  try {
    const targetUrl = decodeURIComponent(url);

    // Proteção de Segurança e Privacidade (LGPD / SSRF):
    // Limita o proxy estritamente aos domínios do Google Workspace e serviços necessários
    const parsed = new URL(targetUrl);
    const allowedHosts = [
      'docs.google.com',
      'sheets.googleapis.com',
      'drive.google.com',
      'googleusercontent.com'
    ];
    const isAllowed = allowedHosts.some(host => parsed.hostname === host || parsed.hostname.endsWith('.' + host));
    if (!isAllowed) {
      return res.status(403).json({ error: 'Domínio de destino não autorizado para processamento.' });
    }

    // redirect:'follow' é obrigatório — o Google Sheets redireciona antes de servir o CSV
    // credentials:'omit' garante que cookies/sessão do utilizador NÃO são enviados ao Google
    const response = await fetch(targetUrl, {
      redirect: 'follow',
      credentials: 'omit',
      headers: {
        'User-Agent': 'TutorDash-Bot/1.0',
        'Accept': 'text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });

    // Bloco de verificação: respostas de redirecionamento ou acesso negado
    if (response.status === 302 || response.status === 401 || response.status === 403) {
      return res
        .status(403)
        .json({
          error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
          code: 'PRIVATE_SHEET',
        });
    }

    if (!response.ok) {
      return res
        .status(response.status)
        .json({ error: `O servidor de destino respondeu com ${response.status}` });
    }

    const contentType = response.headers.get('content-type') || '';
    const finalUrl = response.url || '';
    const isGoogleLoginRedirect =
      finalUrl.includes('accounts.google.com') ||
      contentType.toLowerCase().includes('text/html');

    if (isGoogleLoginRedirect) {
      return res.status(403).json({
        error: 'Planilha privada. Conecte sua conta Google no TutorDash para acessá-la sem torná-la pública.',
        code: 'PRIVATE_SHEET',
      });
    }

    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }

    // Cache de Edge: 60 s na CDN Vercel, revalidação silenciosa até 5 min.
    // URL estável (sem _t) é condição necessária — garantida pelo fetchWithFallback.
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');

    const buffer = await response.arrayBuffer();
    return res.status(200).send(Buffer.from(buffer));
  } catch (error) {
    console.error('[TutorDash Proxy] Erro:', error);
    return res.status(500).json({
      error: 'Erro interno no proxy',
      details: error.message,
    });
  }
}
