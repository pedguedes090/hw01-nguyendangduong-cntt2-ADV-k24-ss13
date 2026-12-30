// Test cho lỗi đã tái hiện trong docs/review-report.md: thân yêu cầu không phải JSON hợp lệ
// làm tiến trình máy chủ chết, nên mọi yêu cầu sau đó không còn ai trả lời.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {startTestServer} from './support/app-server.js';

const alive = async (app) => {
  try {
    return (await app.api('/api/health')).status === 200;
  } catch {
    return false;
  }
};

test('phát hiện 1: POST /api/bookings với thân JSON hỏng trả 400 và máy chủ còn sống', async () => {
  const app = await startTestServer();
  try {
    const response = await app.raw('/api/bookings', 'POST', '{"roomId":1,"owner":"Nam"');
    assert.equal(response.status, 400);
    assert.equal(await alive(app), true);
  } finally {
    await app.stop();
  }
});

test('phát hiện 1: PATCH huỷ lịch với thân JSON hỏng trả 400 và máy chủ còn sống', async () => {
  const app = await startTestServer();
  try {
    assert.equal((await app.book({title: 'Huỷ với thân hỏng', date: '2099-05-04'})).status, 201);
    const target = (await app.listBookings()).find((item) => item.title === 'Huỷ với thân hỏng');
    const response = await app.raw(`/api/bookings/${target.id}/cancel`, 'PATCH', '{oops');
    assert.equal(response.status, 400);
    assert.equal(await alive(app), true);
    const saved = (await app.listBookings()).find((item) => item.id === target.id);
    assert.equal(saved.status, 'booked');
  } finally {
    await app.stop();
  }
});

test('phát hiện 1: thân rỗng vẫn trả 400 chứ không làm chết máy chủ', async () => {
  const app = await startTestServer();
  try {
    assert.equal((await app.raw('/api/bookings', 'POST', '')).status, 400);
    assert.equal(await alive(app), true);
  } finally {
    await app.stop();
  }
});
