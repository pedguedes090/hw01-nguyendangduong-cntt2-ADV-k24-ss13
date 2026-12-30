import {randomUUID} from 'node:crypto';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateWeeklyDates} from '../src/date.js';
import {db} from './db.js';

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

// Một lịch đã bắt đầu khi ngày và giờ bắt đầu đã tới, so với giờ của máy chủ.
const hasStarted = (booking, now = new Date()) => new Date(`${booking.date}T${booking.startTime}:00`) <= now;

const send = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
};

// Đọc thân yêu cầu thành JSON. Không bao giờ ném lỗi ra ngoài:
// - thân rỗng: {empty: true}
// - JSON hỏng hoặc không phải object: {error}
const readJsonBody = async (request) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  if (!raw.trim()) return {empty: true};
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return {error: 'Thân yêu cầu phải là JSON hợp lệ'};
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {error: 'Thân yêu cầu phải là một object JSON'};
  }
  return {value};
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
    const {
      roomId,
      owner,
      title,
      date,
      startTime,
      endTime,
      repeatWeekly = false,
      weeks,
      skipConflicts = false,
    } = parsedBody.value;

    const isValidDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
    if (!roomId || !owner || !title || !isValidDate || !startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }

    const clashStmt = db.prepare(
      "SELECT id FROM bookings WHERE room_id = ? AND date = ? AND status = 'booked' AND start_time < ? AND end_time > ?",
    );

    if (!repeatWeekly) {
      const clash = clashStmt.get(roomId, date, endTime, startTime);
      if (clash) return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
      db.prepare("INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, status) VALUES (?, ?, ?, ?, ?, ?, 'booked')").run(
        roomId, owner, title, date, startTime, endTime,
      );
      return send(response, 201, {ok: true});
    }

    if (!Number.isInteger(weeks) || weeks < 2 || weeks > 12) {
      return send(response, 400, {error: 'Số tuần lặp phải là số nguyên từ 2 đến 12'});
    }

    const candidateDates = generateWeeklyDates(date, weeks);
    const conflictDates = [];
    const availableDates = [];
    for (const candidateDate of candidateDates) {
      if (clashStmt.get(roomId, candidateDate, endTime, startTime)) {
        conflictDates.push(candidateDate);
      } else {
        availableDates.push(candidateDate);
      }
    }

    if (availableDates.length === 0) {
      return send(response, 409, {error: 'Tất cả các tuần được chọn đều đã có lịch đặt'});
    }

    if (conflictDates.length > 0 && !skipConflicts) {
      return send(response, 409, {
        error: 'Một số tuần đã có lịch đặt',
        partialConflict: true,
        conflictDates,
        availableDates,
      });
    }

    const seriesId = randomUUID();
    const insertStmt = db.prepare(
      "INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, status, series_id) VALUES (?, ?, ?, ?, ?, ?, 'booked', ?)",
    );
    db.exec('BEGIN');
    try {
      for (const availableDate of availableDates) {
        insertStmt.run(roomId, owner, title, availableDate, startTime, endTime, seriesId);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    return send(response, 201, {
      ok: true,
      createdCount: availableDates.length,
      seriesId,
      dates: availableDates,
    });
  }

  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if ((request.method === 'PATCH' || request.method === 'POST') && cancelMatch) {
    const bookingId = Number(cancelMatch[1]);
    const parsedBody = await readJsonBody(request);
    if (parsedBody.error) return send(response, 400, {error: parsedBody.error});
    let scope = 'single';
    if (parsedBody.value?.scope === 'following') scope = 'following';

    const existing = db
      .prepare('SELECT id, status, series_id AS seriesId, date, start_time AS startTime FROM bookings WHERE id = ?')
      .get(bookingId);
    if (!existing) return send(response, 404, {error: 'Không tìm thấy lịch đặt'});
    if (existing.status !== 'booked') return send(response, 409, {error: 'Lịch này đã huỷ trước đó'});
    if (hasStarted(existing)) return send(response, 409, {error: 'Lịch đã bắt đầu, không huỷ được'});

    let cancelledIds = [];
    if (scope === 'following' && existing.seriesId) {
      cancelledIds = db
        .prepare("SELECT id FROM bookings WHERE series_id = ? AND date >= ? AND status = 'booked' ORDER BY date ASC, id ASC")
        .all(existing.seriesId, existing.date)
        .map((row) => row.id);
      if (cancelledIds.length > 0) {
        db.prepare("UPDATE bookings SET status = 'cancelled' WHERE series_id = ? AND date >= ? AND status = 'booked'").run(
          existing.seriesId,
          existing.date,
        );
      }
    } else {
      if (existing.status === 'booked') {
        db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(bookingId);
        cancelledIds = [bookingId];
      }
    }

    return send(response, 200, {ok: true, id: bookingId, status: 'cancelled', cancelledIds});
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
