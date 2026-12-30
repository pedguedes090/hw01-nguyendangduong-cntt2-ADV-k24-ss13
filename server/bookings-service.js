// Nghiệp vụ đặt lịch và huỷ lịch, tách khỏi phần định tuyến HTTP.
// Mỗi hàm trả {status, body} để route gửi nguyên văn, nhờ vậy đọc và test được mà không cần máy chủ.
import {randomUUID} from 'node:crypto';
import {generateWeeklyDates} from '../src/date.js';

const MIN_WEEKS = 2;
const MAX_WEEKS = 12;

const isDateText = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

// Một lịch đã bắt đầu khi ngày và giờ bắt đầu đã tới, so với giờ của máy chủ.
const hasStarted = (booking, now = new Date()) => new Date(`${booking.date}T${booking.startTime}:00`) <= now;

const clashStatement = (db) => db.prepare(
  "SELECT id FROM bookings WHERE room_id = ? AND date = ? AND status = 'booked' AND start_time < ? AND end_time > ?",
);

// Câu báo lỗi đầu vào, hoặc null nếu dùng được.
const findInputError = ({roomId, owner, title, date, startTime, endTime}) => {
  if (!roomId || !owner || !title || !isDateText(date) || !startTime || !endTime || endTime <= startTime) {
    return 'Thông tin chưa hợp lệ';
  }
  return null;
};

function createSingleBooking(db, input) {
  const {roomId, date, startTime, endTime, owner, title} = input;
  const clash = clashStatement(db).get(roomId, date, endTime, startTime);
  if (clash) return {status: 409, body: {error: 'Phòng đã có người đặt trong giờ này'}};

  db.prepare(
    "INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, status) VALUES (?, ?, ?, ?, ?, ?, 'booked')",
  ).run(roomId, owner, title, date, startTime, endTime);
  return {status: 201, body: {ok: true}};
}

function createWeeklySeries(db, input) {
  const {roomId, date, startTime, endTime, owner, title, weeks, skipConflicts} = input;
  if (!Number.isInteger(weeks) || weeks < MIN_WEEKS || weeks > MAX_WEEKS) {
    return {status: 400, body: {error: `Số tuần lặp phải là số nguyên từ ${MIN_WEEKS} đến ${MAX_WEEKS}`}};
  }

  const clash = clashStatement(db);
  const conflictDates = [];
  const availableDates = [];
  for (const candidateDate of generateWeeklyDates(date, weeks)) {
    if (clash.get(roomId, candidateDate, endTime, startTime)) conflictDates.push(candidateDate);
    else availableDates.push(candidateDate);
  }

  if (availableDates.length === 0) {
    return {status: 409, body: {error: 'Tất cả các tuần được chọn đều đã có lịch đặt'}};
  }
  if (conflictDates.length > 0 && !skipConflicts) {
    return {status: 409, body: {error: 'Một số tuần đã có lịch đặt', partialConflict: true, conflictDates, availableDates}};
  }

  const seriesId = randomUUID();
  const insert = db.prepare(
    "INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, status, series_id) VALUES (?, ?, ?, ?, ?, ?, 'booked', ?)",
  );
  db.exec('BEGIN');
  try {
    for (const availableDate of availableDates) {
      insert.run(roomId, owner, title, availableDate, startTime, endTime, seriesId);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  return {status: 201, body: {ok: true, createdCount: availableDates.length, seriesId, dates: availableDates}};
}

export function createBooking(db, input) {
  const inputError = findInputError(input);
  if (inputError) return {status: 400, body: {error: inputError}};
  return input.repeatWeekly ? createWeeklySeries(db, {...input, skipConflicts: input.skipConflicts}) : createSingleBooking(db, input);
}

// Huỷ một lịch. "following": huỷ luôn các buổi còn lại của chuỗi tính từ buổi đang chọn.
// Huỷ chỉ đổi status, không xoá dòng dữ liệu.
export function cancelBooking(db, bookingId, scope) {
  const existing = db
    .prepare('SELECT id, status, series_id AS seriesId, date, start_time AS startTime FROM bookings WHERE id = ?')
    .get(bookingId);

  if (!existing) return {status: 404, body: {error: 'Không tìm thấy lịch đặt'}};
  if (existing.status !== 'booked') return {status: 409, body: {error: 'Lịch này đã huỷ trước đó'}};
  if (hasStarted(existing)) return {status: 409, body: {error: 'Lịch đã bắt đầu, không huỷ được'}};

  const cancelOne = db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?");
  const cancelFollowing = db.prepare(
    "UPDATE bookings SET status = 'cancelled' WHERE series_id = ? AND date >= ? AND status = 'booked'",
  );
  const followingIds = db.prepare(
    "SELECT id FROM bookings WHERE series_id = ? AND date >= ? AND status = 'booked' ORDER BY date ASC, id ASC",
  );

  let cancelledIds = [];
  if (scope === 'following' && existing.seriesId) {
    cancelledIds = followingIds.all(existing.seriesId, existing.date).map((row) => row.id);
    if (cancelledIds.length > 0) cancelFollowing.run(existing.seriesId, existing.date);
  } else {
    cancelOne.run(bookingId);
    cancelledIds = [bookingId];
  }

  return {status: 200, body: {ok: true, id: bookingId, status: 'cancelled', cancelledIds}};
}
