/**
 * cursor-proxy – Proxy para tráfego do Cursor
 *
 * Rode na máquina onde o Cursor funciona. Na outra máquina, configure
 * apenas o proxy no Cursor (http.proxy). O proxy encaminha apenas
 * conexões para domínios do Cursor; o resto do sistema não passa por aqui.
 *
 * Domínios permitidos (lista do fórum Cursor + agent/auth + telemetria):
 * - api2.cursor.sh, api3.cursor.sh, api4.cursor.sh, agent.api5.cursor.sh
 * - repo42.cursor.sh, us-*.gcpp.cursor.sh
 * - api.cursor.com, marketplace.cursorapi.com, cursor-cdn.com
 * - prod.authentication.cursor.sh, download.todesktop.com
 * - e qualquer *.cursor.sh / *.cursor.com / *.cursorapi.com
 * - *.applicationinsights.azure.com (telemetria)
 * - copilot-telemetry.githubusercontent.com (telemetria GitHub Copilot)
 * - *.events.data.microsoft.com (telemetria Microsoft)
 */

const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const net = require('net');
const http = require('http');

const PORT = Number(process.env.PORT || 3080);
const PROXY_PATH = process.env.PROXY_PATH || '/cursor-proxy';

// Domínios/hosts que o Cursor usa (whitelist). Só CONNECT para esses.
const ALLOWED_HOST_PATTERNS = [
  /\.cursor\.sh$/,
  /\.cursor\.com$/,
  /\.cursorapi\.com$/,
  /^cursor-cdn\.com$/,
  /^download\.todesktop\.com$/,
  // Telemetria/analytics do Cursor/GitHub Copilot
  /\.applicationinsights\.azure\.com$/,
  /^copilot-telemetry\.githubusercontent\.com$/,
  /\.events\.data\.microsoft\.com$/,
];

function isAllowedHost(host) {
  if (!host) return false;
  return ALLOWED_HOST_PATTERNS.some((re) => re.test(host));
}

// --- Opcional: restringir IP do cliente (Máquina B) ---
// Padrão: lista vazia → qualquer cliente na rede pode usar o proxy.
// Para ativar: descomente UMA das opções abaixo e reinicie o proxy.
//
// Opção A — IPs fixos no código:
// const ALLOWED_CLIENT_IPS = [
//   '192.168.1.20',
//   '192.168.18.50',
// ];
//
// Opção B — variável de ambiente (npm, scripts/ ou docker-compose):
// const ALLOWED_CLIENT_IPS = (process.env.ALLOWED_CLIENT_IPS || '')
//   .split(',')
//   .map((s) => s.trim())
//   .filter(Boolean);
//
const ALLOWED_CLIENT_IPS = [];

function normalizeClientIp(raw) {
  if (!raw) return '';
  return raw.replace(/^::ffff:/, '');
}

function isClientIpAllowed(ip) {
  if (ALLOWED_CLIENT_IPS.length === 0) return true;
  return ALLOWED_CLIENT_IPS.includes(normalizeClientIp(ip));
}

function rejectClientOnConnect(clientSocket, clientIp) {
  console.log(`CONNECT rejeitado (cliente não autorizado): ${clientIp || '?'}`);
  clientSocket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
  clientSocket.end();
}

const app = express();

app.use((req, res, next) => {
  if (ALLOWED_CLIENT_IPS.length > 0) {
    const clientIp = normalizeClientIp(req.socket.remoteAddress);
    if (!isClientIpAllowed(clientIp)) {
      console.log(`HTTP rejeitado (cliente não autorizado): ${clientIp || '?'}`);
      res.status(403).json({ error: 'Forbidden', message: 'Client IP not allowed' });
      return;
    }
  }
  console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

// Proxy para clientes que enviam GET com URL completa (ex.: apt com Acquire::https::Proxy)
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const rawUrl = req.url;
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('https://')) return next();
  try {
    const u = new URL(rawUrl);
    if (!isAllowedHost(u.hostname)) return next();
    const target = u.origin;
    const pathOnly = u.pathname + u.search;
    createProxyMiddleware({
      target,
      changeOrigin: true,
      secure: true,
      pathRewrite: () => pathOnly,
      onError: (err, _req, res) => {
        console.error('Proxy error (GET):', err.message);
        res.status(502).json({ error: 'Bad Gateway' });
      },
    })(req, res, next);
  } catch (_e) {
    next();
  }
});

// Proxy HTTP por path (opcional): /cursor-proxy -> api2.cursor.sh
const API_BASE = process.env.API_BASE || 'https://api2.cursor.sh';
app.use(
  PROXY_PATH,
  createProxyMiddleware({
    target: API_BASE,
    changeOrigin: true,
    secure: true,
    pathRewrite: (path) => path.replace(new RegExp(`^${PROXY_PATH}`), '') || '/',
    onProxyReq: (proxyReq, req) => {
      if (req.headers.authorization) proxyReq.setHeader('Authorization', req.headers.authorization);
    },
    onError: (err, req, res) => {
      console.error('Proxy error:', err.message);
      res.status(502).json({ error: 'Bad Gateway' });
    },
  })
);

app.get('/health', (req, res) => res.json({ status: 'ok', name: 'cursor-proxy' }));
app.get('/', (req, res) => {
  res.json({
    name: 'cursor-proxy',
    usage: `Proxy para domínios do Cursor. Na outra máquina: Cursor Settings (JSON) → "http.proxy": "http://${req.get('host')}"`,
    allowed: '*.cursor.sh, *.cursor.com, *.cursorapi.com, cursor-cdn.com, download.todesktop.com, *.applicationinsights.azure.com, copilot-telemetry.githubusercontent.com, *.events.data.microsoft.com',
  });
});

const server = http.createServer(app);

server.on('connect', (req, clientSocket, head) => {
  if (ALLOWED_CLIENT_IPS.length > 0) {
    const clientIp = normalizeClientIp(clientSocket.remoteAddress);
    if (!isClientIpAllowed(clientIp)) {
      rejectClientOnConnect(clientSocket, clientIp);
      return;
    }
  }

  // Parse host:port (suporta [IPv6]:port)
  let host, portStr;
  const url = req.url.trim();
  if (url.startsWith('[')) {
    const closeBracket = url.indexOf(']');
    if (closeBracket === -1) {
      console.log(`CONNECT rejeitado (URL inválida): ${req.url}`);
      clientSocket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      clientSocket.end();
      return;
    }
    host = url.slice(1, closeBracket);
    portStr = url.slice(closeBracket + 2).replace(/^\:/, '');
  } else {
    const firstColon = url.indexOf(':');
    host = firstColon >= 0 ? url.slice(0, firstColon) : url;
    portStr = firstColon >= 0 ? url.slice(firstColon + 1) : '';
  }
  const port = parseInt(portStr || '443', 10);

  if (port !== 443 || !isAllowedHost(host)) {
    console.log(`CONNECT rejeitado (não permitido): ${req.url}`);
    clientSocket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    clientSocket.end();
    return;
  }

  console.log(`CONNECT aceite: ${host}:${port}`);
  const serverSocket = net.connect(port, host, () => {
    // Enviar 200 antes de encaminhar; só depois ligar os pipes para evitar misturar bytes
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n', () => {
      if (head && head.length) serverSocket.write(head);
      serverSocket.pipe(clientSocket);
      clientSocket.pipe(serverSocket);
    });
  });

  serverSocket.on('error', (err) => {
    console.error('Tunnel error:', err.message);
    clientSocket.end();
  });
  clientSocket.on('error', () => serverSocket.end());
});

function startServer(preferredPort) {
  server.listen(preferredPort, '0.0.0.0', () => {
    const addr = server.address();
    const activePort = typeof addr === 'object' && addr ? addr.port : preferredPort;
    console.log(`cursor-proxy rodando em http://0.0.0.0:${activePort}`);
    console.log(`Permitido: *.cursor.sh, *.cursor.com, *.cursorapi.com, cursor-cdn.com, download.todesktop.com, *.applicationinsights.azure.com, copilot-telemetry.githubusercontent.com, *.events.data.microsoft.com (porta 443)`);
    console.log(`Na outra máquina, no Cursor: http.proxy = http://<IP_DESTA_MAQUINA>:${activePort}`);
  });
}

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`Porta ${PORT} em uso. O proxy deve permanecer fixo em ${PORT}.`);
    process.exit(1);
    return;
  }
  throw err;
});

startServer(PORT);
