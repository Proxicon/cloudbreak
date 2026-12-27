import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const folder = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(folder, '..', 'dist');
const identity = crypto.createHash('sha256').update(root.toLowerCase()).digest('hex');
const token = crypto.randomBytes(32).toString('hex');
// Allow an isolated smoke run alongside an installed copy. Keep each
// instance's stop token in its own state file.
const port = Number(process.env.CLOUDBREAK_QA_PORT || 4173);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port');
const host = '127.0.0.1:' + port;
const state = path.join(folder, port === 4173 ? 'server-state.json' : 'server-state-' + port + '.json');
const mime = {'.wav':'audio/wav','.ogg':'audio/ogg','.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.jpeg':'image/jpeg', '.svg':'image/svg+xml', '.woff2':'font/woff2'};
const server = http.createServer((req,res) => {
  res.setHeader('Cache-Control','no-cache');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.headers.host !== host) { res.writeHead(403).end(); return; }
  if (req.url === '/__cloudbreak/health') { res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({app:'cloudbreak-works',identity,pid:process.pid})); return; }
  if (req.url === '/__cloudbreak/stop') {
    if(req.method !== 'POST' || req.headers['x-cloudbreak-token'] !== token) { res.writeHead(403).end(); return; }
    res.end('Stopped'); server.close(); server.closeIdleConnections(); return;
  }
  if(req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end();return; }
  let requested, url;
  try { url = new URL(req.url,'http://'+host); requested = decodeURIComponent(url.pathname); if (requested.includes('\0')) throw new Error('Invalid path'); } catch {res.writeHead(400).end();return;}
  // Bookmarks and worker URLs from the previous companion installation.
  if (['/gelatin','/gelatin/','/gelatin/index.html'].includes(requested)) {
    res.writeHead(302, { Location: '/index.html' + url.search }).end(); return;
  }
  if (requested.startsWith('/gelatin/')) requested = requested.slice('/gelatin'.length);
  const target = path.resolve(root, '.' + (requested === '/' ? '/index.html' : requested));
  if (!target.startsWith(root + path.sep)) { res.writeHead(403).end();return; }
  fs.stat(target,(error,stat) => {
    if(error || !stat.isFile()) {res.writeHead(404).end('File not found');return;}
    res.setHeader('Content-Type',mime[path.extname(target)] || 'application/octet-stream');
    res.setHeader('Content-Length',stat.size);
    if(req.method === 'HEAD') res.end(); else fs.createReadStream(target).on('error',()=>res.destroy()).pipe(res);
  });
});
server.on('error',error=>{console.error(error.message);process.exitCode=1;});
server.on('close',()=>{try{if(JSON.parse(fs.readFileSync(state,'utf8')).pid===process.pid)fs.unlinkSync(state);}catch{} });
server.listen(port,'127.0.0.1',()=>{fs.writeFileSync(state,JSON.stringify({pid:process.pid,identity,token})); console.log('Cloudbreak ready on http://'+host+'/');});
