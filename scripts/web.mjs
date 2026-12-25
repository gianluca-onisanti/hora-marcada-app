// Abre o Hora Marcada no navegador, só para olhar as telas. Ver app.config.js.
//
// O expo-sqlite na web precisa de SharedArrayBuffer, e o navegador só o libera numa
// página servida com os cabeçalhos de isolamento abaixo. O servidor de desenvolvimento
// do Expo não os põe no HTML, então o Metro roda numa porta interna e um proxy mínimo
// na porta 8081 repassa tudo (inclusive o websocket do recarregamento) com os cabeçalhos.
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';

const PUBLIC_PORT = 8081;
const METRO_PORT = 8082;
const ISOLATION_HEADERS = {
  'cross-origin-embedder-policy': 'credentialless',
  'cross-origin-opener-policy': 'same-origin',
};

const proxy = http.createServer((req, res) => {
  const upstream = http.request(
    { host: 'localhost', port: METRO_PORT, path: req.url, method: req.method, headers: req.headers },
    (up) => {
      res.writeHead(up.statusCode ?? 502, { ...up.headers, ...ISOLATION_HEADERS });
      up.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('O Metro ainda está subindo. Recarregue em alguns segundos.');
  });
  req.pipe(upstream);
});

// Websockets (recarregamento e logs): repassa a conexão crua.
proxy.on('upgrade', (req, socket, head) => {
  const upstream = net.connect(METRO_PORT, 'localhost', () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(lines.join('\r\n') + '\r\n\r\n');
    if (head.length) upstream.write(head);
    upstream.pipe(socket).pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

proxy.listen(PUBLIC_PORT, () => {
  console.log(`\nHora Marcada na web: http://localhost:${PUBLIC_PORT}\n`);
});

// Um comando só (e não comando + argumentos) para o Node não reclamar de shell: true,
// que o Windows precisa para achar o npx.
const command = ['npx', 'expo', 'start', '--web', '--port', METRO_PORT, ...process.argv.slice(2)].join(' ');
const child = spawn(command, {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, HORA_MARCADA_WEB: '1', BROWSER: 'none' },
});
child.on('exit', (code) => {
  proxy.close();
  process.exit(code ?? 0);
});
