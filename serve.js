// Serves justhum.com locally at http://localhost:8080 and reloads the open
// pages whenever a file in the site changes. No dependencies: `npm start`.

const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = Number(process.env.PORT) || 8080;
const ignored = /(^|[\/\\])(\.git|node_modules)([\/\\]|$)|\.DS_Store$|~$|\.sw.$/;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Added before </body> of every HTML page: reloads when the server says so,
// and after the server restarts.
const reloadScript = `<script>
(() => {
  let connected = false;
  const events = new EventSource('/__reload');
  events.onopen = () => { if (connected) location.reload(); connected = true; };
  events.onmessage = () => location.reload();
})();
</script>`;

const clients = new Set();

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/__reload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, 'Bad request');
  }

  let file = path.join(root, pathname);
  if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, 'Forbidden');

  fs.stat(file, (err, stats) => {
    if (!err && stats.isDirectory()) {
      // Pages link relative to their folder, so a folder needs its trailing slash.
      if (!pathname.endsWith('/')) {
        return send(res, 301, '', { Location: url.pathname + '/' + url.search });
      }
      file = path.join(file, 'index.html');
    }

    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });

      const type = types[path.extname(file).toLowerCase()] || 'application/octet-stream';
      if (type.startsWith('text/html')) {
        const html = data.toString('utf8');
        const at = html.toLowerCase().lastIndexOf('</body>');
        data = at === -1 ? html + reloadScript : html.slice(0, at) + reloadScript + html.slice(at);
      }
      send(res, 200, req.method === 'HEAD' ? undefined : data, { 'Content-Type': type });
    });
  });
});

let timer;
fs.watch(root, { recursive: true }, (event, name) => {
  if (!name || ignored.test(name)) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    console.log(`Changed ${name}, reloading`);
    for (const res of clients) res.write('data: reload\n\n');
  }, 100);
});

server.listen(port, 'localhost', () => {
  console.log(`Serving the website at http://localhost:${port}/ (reloads when a file changes)`);
});
