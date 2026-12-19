import http from 'node:http';

// Supabase JS expects /auth/v1, while standalone GoTrue serves routes at /.
http.createServer((req, res) => {
  if (req.url === '/confirmation') {
    res.setHeader('Content-Type', 'text/html');
    return res.end('<p>Kode verifikasi Nibie Cloud lokal: <strong>{{ .Token }}</strong></p>');
  }
  if (!req.url.startsWith('/auth/v1/') ||
      (req.headers.origin && req.headers.origin !== 'http://127.0.0.1:3100')) {
    return res.writeHead(403).end();
  }
  const cors = {
    'access-control-allow-origin': 'http://127.0.0.1:3100',
    'access-control-allow-methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
    'access-control-expose-headers': 'x-supabase-api-version',
  };
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  const upstream = http.request({
    hostname: 'auth', port: 9999, method: req.method,
    path: req.url.slice('/auth/v1'.length), headers: { ...req.headers, host: 'auth:9999' },
  }, response => {
    res.writeHead(response.statusCode, { ...response.headers, ...cors });
    response.pipe(res);
  });
  upstream.on('error', () => res.writeHead(502).end());
  req.pipe(upstream);
}).listen(8000);
