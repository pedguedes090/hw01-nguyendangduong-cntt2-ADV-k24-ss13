import {existsSync, readFileSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {db} from './db.js';
import {readJsonBody} from './http-body.js';
import {cancelBooking, createBooking} from './bookings-service.js';

const distDir = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const port = Number(process.env.PORT) || 5191;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const send = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
};

const sendStatic = (response, filePath, headOnly) => {
  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = readFileSync(filePath);
  response.writeHead(200, {
    'content-type': contentType,
    'content-length': content.length,
  });
  response.end(headOnly ? undefined : content);
};

const serveFrontend = (request, response, pathname) => {
  const headOnly = request.method === 'HEAD';
  const cleanPath = decodeURIComponent(pathname).replace(/^\/+/, '');
  const targetPath = resolve(distDir, cleanPath || 'index.html');

  if (targetPath !== distDir && !targetPath.startsWith(`${distDir}${sep}`)) {
    response.writeHead(403, {'content-type': 'text/plain; charset=utf-8'});
    return response.end('Forbidden');
  }

  if (existsSync(targetPath) && statSync(targetPath).isFile()) {
    return sendStatic(response, targetPath, headOnly);
  }

  if (!extname(pathname)) {
    const indexPath = join(distDir, 'index.html');
    if (existsSync(indexPath)) {
      return sendStatic(response, indexPath, headOnly);
    }
  }

  response.writeHead(404, {'content-type': 'text/plain; charset=utf-8'});
  return response.end('Not found');
};

const handleRequest = async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (request.method === 'GET' && url.pathname === '/api/health') {
    return send(response, 200, {ok: true});
  }
  if (request.method === 'GET' && url.pathname === '/api/rooms') {
    const date = url.searchParams.get('date');
    const rooms = db.prepare('SELECT * FROM rooms ORDER BY id').all();
    if (!date) return send(response, 200, rooms);

    const slotStmt = db.prepare(
      "SELECT start_time AS startTime, end_time AS endTime FROM bookings WHERE room_id = ? AND date = ? AND status = 'booked' ORDER BY start_time ASC",
    );
    const enriched = rooms.map((room) => ({...room, bookedSlots: slotStmt.all(room.id, date)}));
    return send(response, 200, enriched);
  }

  if (request.method === 'GET' && url.pathname === '/api/bookings') {
    const owner = url.searchParams.get('owner');
    const baseQuery = `
      SELECT b.id, b.room_id AS roomId, r.name AS roomName, b.owner, b.title, b.date,
             b.start_time AS startTime, b.end_time AS endTime, b.status, b.series_id AS seriesId
      FROM bookings b
      JOIN rooms r ON r.id = b.room_id
    `;
    const rows = owner
      ? db.prepare(`${baseQuery} WHERE b.owner = ? ORDER BY b.date ASC, b.start_time ASC, b.id ASC`).all(owner)
      : db.prepare(`${baseQuery} ORDER BY b.date ASC, b.start_time ASC, b.id ASC`).all();
    return send(response, 200, rows);
  }

  if (request.method === 'POST' && url.pathname === '/api/bookings') {
    const parsedBody = await readJsonBody(request);
    if (parsedBody.empty) return send(response, 400, {error: 'Thân yêu cầu phải là JSON hợp lệ'});
    if (parsedBody.error) return send(response, 400, {error: parsedBody.error});

    const result = createBooking(db, parsedBody.value);
    return send(response, result.status, result.body);
  }

  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if ((request.method === 'PATCH' || request.method === 'POST') && cancelMatch) {
    const parsedBody = await readJsonBody(request);
    if (parsedBody.error) return send(response, 400, {error: parsedBody.error});

    const scope = parsedBody.value?.scope === 'following' ? 'following' : 'single';
    const result = cancelBooking(db, Number(cancelMatch[1]), scope);
    return send(response, result.status, result.body);
  }

  if (url.pathname.startsWith('/api/')) {
    return send(response, 404, {error: 'Không tìm thấy'});
  }
  if (request.method === 'GET' || request.method === 'HEAD') {
    try {
      return serveFrontend(request, response, url.pathname);
    } catch {
      response.writeHead(400, {'content-type': 'text/plain; charset=utf-8'});
      return response.end('Bad request');
    }
  }
  return send(response, 404, {error: 'Không tìm thấy'});
};

// Lỗi bất ngờ trong một yêu cầu chỉ làm hỏng yêu cầu đó: trả 500 và giữ tiến trình sống.
createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error('Lỗi khi xử lý yêu cầu:', error);
    if (response.headersSent) return response.end();
    return send(response, 500, {error: 'Máy chủ gặp lỗi, vui lòng thử lại'});
  });
}).listen(port, () => console.log(`App listening on port ${port}`));
