// Tiêu chí 1, 2, 4 của docs/specs/cancel-rules.md: quy tắc "không huỷ lịch đã bắt đầu".
import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {startTestServer} from './support/app-server.js';

let app;
before(async () => { app = await startTestServer(); });
after(async () => { await app.stop(); });

const pad = (value) => String(value).padStart(2, '0');
const isoDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const hourMinute = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

// Một ngày cách hôm nay `days` ngày.
const dayOffset = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return isoDate(date);
};

// Khoảng giờ bắt đầu sau `minutes` phút; nếu vắt qua nửa đêm thì lùi sang ngày mai 09:00.
const startInMinutes = (minutes) => {
  const start = new Date(Date.now() + minutes * 60000);
  const end = new Date(start.getTime() + 60 * 60000);
  if (isoDate(start) !== isoDate(end)) {
    return {date: dayOffset(1), startTime: '09:00', endTime: '10:00'};
  }
  return {date: isoDate(start), startTime: hourMinute(start), endTime: hourMinute(end)};
};

const cancel = (id, scope = 'single') => app.api(`/api/bookings/${id}/cancel`, 'PATCH', {scope});
const findBooking = async (title) => (await app.listBookings()).find((item) => item.title === title);

test('tiêu chí 1: huỷ lịch chưa bắt đầu thì nhận, dòng vẫn còn với trạng thái cancelled', async () => {
  assert.equal((await app.book({roomId: 1, title: 'Huỷ được', date: dayOffset(1), startTime: '09:00', endTime: '10:00'})).status, 201);
  const target = await findBooking('Huỷ được');
  const response = await cancel(target.id, 'single');
  assert.equal(response.status, 200);
  const saved = await findBooking('Huỷ được');
  assert.equal(saved.id, target.id);
  assert.equal(saved.status, 'cancelled');
});

test('tiêu chí 2: huỷ lịch đã bắt đầu thì bị từ chối, lịch vẫn booked', async () => {
  assert.equal((await app.book({roomId: 1, title: 'Đã bắt đầu', date: dayOffset(-1), startTime: '09:00', endTime: '10:00'})).status, 201);
  const target = await findBooking('Đã bắt đầu');
  const response = await cancel(target.id, 'single');
  assert.equal(response.status, 409);
  assert.equal(response.body.error, 'Lịch đã bắt đầu, không huỷ được');
  const saved = await findBooking('Đã bắt đầu');
  assert.equal(saved.status, 'booked');
});

test('tiêu chí 4: lịch bắt đầu sau lúc chạy vài phút vẫn huỷ được', async () => {
  const slot = startInMinutes(5);
  assert.equal((await app.book({roomId: 3, title: 'Sắp bắt đầu', ...slot})).status, 201);
  const target = await findBooking('Sắp bắt đầu');
  const response = await cancel(target.id, 'single');
  assert.equal(response.status, 200);
  assert.equal((await findBooking('Sắp bắt đầu')).status, 'cancelled');
});

test('tiêu chí 3: huỷ lần hai thì bị từ chối, dòng vẫn cancelled và không nhân đôi', async () => {
  assert.equal((await app.book({roomId: 2, title: 'Huỷ hai lần', date: dayOffset(1), startTime: '14:00', endTime: '15:00'})).status, 201);
  const target = await findBooking('Huỷ hai lần');
  assert.equal((await cancel(target.id, 'single')).status, 200);
  const second = await cancel(target.id, 'single');
  assert.equal(second.status, 409);
  assert.equal(second.body.error, 'Lịch này đã huỷ trước đó');
  const rows = (await app.listBookings()).filter((item) => item.title === 'Huỷ hai lần');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'cancelled');
});

test('tiêu chí 7: huỷ không xoá dòng, số dòng trong sổ không giảm', async () => {
  const before = await app.listBookings();
  assert.equal((await app.book({roomId: 2, title: 'Đếm dòng', date: dayOffset(2), startTime: '08:00', endTime: '09:00'})).status, 201);
  const created = await findBooking('Đếm dòng');
  const afterCreate = await app.listBookings();
  assert.equal(afterCreate.length, before.length + 1);
  assert.equal((await cancel(created.id, 'single')).status, 200);
  const afterCancel = await app.listBookings();
  assert.equal(afterCancel.length, afterCreate.length);
  assert.ok(afterCancel.some((item) => item.id === created.id && item.status === 'cancelled'));
});

const seriesRows = async (title) => (await app.listBookings())
  .filter((item) => item.title === title)
  .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

test('tiêu chí 5: huỷ chuỗi từ buổi đã bắt đầu thì bị từ chối, cả ba buổi vẫn booked', async () => {
  const title = 'Chuỗi đã bắt đầu';
  const created = await app.book({
    roomId: 2, owner: 'Nam', title, date: dayOffset(-1), startTime: '09:00', endTime: '10:00',
    repeatWeekly: true, weeks: 3,
  });
  assert.equal(created.status, 201);
  const rows = await seriesRows(title);
  assert.equal(rows.length, 3);

  const response = await cancel(rows[0].id, 'following');
  assert.equal(response.status, 409);
  assert.equal(response.body.error, 'Lịch đã bắt đầu, không huỷ được');

  const afterRows = await seriesRows(title);
  assert.equal(afterRows.length, 3);
  assert.deepEqual(afterRows.map((item) => item.status), ['booked', 'booked', 'booked']);
});

test('tiêu chí 6: huỷ chuỗi từ buổi chưa bắt đầu chỉ huỷ từ buổi đó trở đi', async () => {
  const title = 'Chuỗi còn sau';
  const created = await app.book({
    roomId: 3, owner: 'Nam', title, date: dayOffset(-1), startTime: '09:00', endTime: '10:00',
    repeatWeekly: true, weeks: 3,
  });
  assert.equal(created.status, 201);
  const rows = await seriesRows(title);
  assert.equal(rows.length, 3);

  const response = await cancel(rows[1].id, 'following');
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.cancelledIds.slice().sort((a, b) => a - b), [rows[1].id, rows[2].id].sort((a, b) => a - b));

  const afterRows = await seriesRows(title);
  assert.deepEqual(afterRows.map((item) => item.status), ['booked', 'cancelled', 'cancelled']);
});
