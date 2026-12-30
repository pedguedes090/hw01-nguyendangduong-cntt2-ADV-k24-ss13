# Plan: tính năng `cancel-rules` (bản 0.2)

**Spec:** `docs/specs/cancel-rules.md`
**Cách làm:** mỗi task hai bước tách rời — đỏ (chỉ viết test) rồi xanh (chỉ viết code). Test không được sửa sau khi commit đỏ; `git diff` của `tests/` phải trống ở bước xanh.
**Giữ dữ liệu 0.1:** không xoá dòng, không đổi cấu trúc bảng; huỷ vẫn chỉ `UPDATE ... SET status = 'cancelled'`.

---

## Task 1: Từ chối huỷ lịch đã bắt đầu (tiêu chí 1, 2, 4)

**Files:**
- Create: `tests/cancel-rules.test.js`
- Modify: `server/index.js`

**Test cần viết**
- Lịch ngày mai `09:00–10:00` → huỷ `200`, `status` thành `cancelled`, dòng vẫn còn.
- Lịch hôm qua `09:00–10:00` → huỷ `409` với `Lịch đã bắt đầu, không huỷ được`, đọc lại vẫn `booked`.
- Lịch bắt đầu sau lúc chạy 5 phút → huỷ `200` (ranh giới).

**Cách kiểm**
1. `npm test` — ca mới phải đỏ vì chưa có quy tắc (hiện trả `200`), không phải đỏ vì lỗi cú pháp.
2. Sau khi xanh: `node --test tests/cancel-rules.test.js` phải qua; `git diff HEAD~1 -- tests` rỗng.
3. Trên trình duyệt: mở `Lịch của tôi`, bấm `Hủy lịch` ở thẻ buổi đã qua (dữ liệu mẫu `14/12/2026`) → thấy câu lỗi đỏ `Lịch đã bắt đầu, không huỷ được`, thẻ vẫn `Đã đặt`.

## Task 2: Từ chối huỷ lịch đã huỷ, không xoá dòng (tiêu chí 3, 7)

**Files:**
- Modify: `tests/cancel-rules.test.js`
- Modify: `server/index.js`

**Test cần viết**
- Huỷ lần đầu `200`; huỷ lần hai `409` với `Lịch này đã huỷ trước đó`.
- Sau hai lần huỷ, `GET /api/bookings` vẫn trả đúng dòng đó một lần, `status = "cancelled"` (số dòng không giảm).

**Cách kiểm**
1. `npm test` — hai ca mới đỏ (lần hai hiện `200`, chưa có quy tắc).
2. Xanh: `npm test` toàn bộ qua; `git diff HEAD~1 -- tests` rỗng.
3. Trên trình duyệt: thẻ `Đã huỷ` không còn nút `Hủy lịch`; dùng `curl` gọi huỷ lại đúng lịch đó → `409` và câu lỗi đúng.

## Task 3: Huỷ theo chuỗi (`scope: "following"`) theo cùng quy tắc (tiêu chí 5, 6)

**Files:**
- Modify: `tests/cancel-rules.test.js`
- Modify: `server/index.js`

**Test cần viết**
- Chuỗi 3 tuần bắt đầu từ hôm qua: huỷ `following` từ buổi hôm qua → `409` `Lịch đã bắt đầu, không huỷ được`, cả ba buổi vẫn `booked`.
- Cùng chuỗi: huỷ `following` từ buổi tuần thứ hai → `200`, `cancelledIds` chỉ gồm buổi tuần 2 và tuần 3, buổi tuần 1 vẫn `booked`.

**Cách kiểm**
1. `npm test` — hai ca mới đỏ.

> Ghi nhận khi làm (duyệt lại bước đỏ): hai ca này **xanh ngay trên code 0.1** (nhánh `scope === 'following'` của bản 0.1 đã chỉ đổi các dòng `date >= buổi đang chọn` và chỉ dòng `booked`, nên buổi đã bắt đầu không bị đụng tới). Vì vậy Task 3 không sinh mã mới: giữ hai ca làm test hồi quy, bằng chứng ở `docs/evidence/red-3.txt` (15/15 xanh ngay lần chạy đầu). Đọc lại mã để chắc không bỏ sót quy tắc, và đồng thời kiểm bằng cách cố ý bỏ quy tắc ở bước 4 của đề để chắc test bắt được sai.
2. Xanh: `npm test` qua; `git diff HEAD~1 -- tests` rỗng; chạy riêng `tests/booking-basics.test.js` để chắc đường huỷ cũ không vỡ.
3. Trên trình duyệt: với thẻ có nhãn `Lặp hằng tuần`, bấm `Hủy lịch` → `Hủy các buổi còn lại`, thấy thông báo và các thẻ chưa bắt đầu chuyển `Đã huỷ`, thẻ đã qua vẫn `Đã đặt`.

## Task 4: Giao diện — ẩn nút không dùng được, hiện câu lỗi (tiêu chí 8)

**Files:**
- Modify: `src/MyBookingsView.jsx`

**Việc làm**
- Thẻ `Đã huỷ` không hiện nút `Hủy lịch`; thẻ của buổi đã bắt đầu không hiện nút và ghi chú `Đã bắt đầu`.
- Khi máy chủ trả `409`, hiện đúng `error` trả về bằng khối `.feedback.error` và tải lại danh sách.

**Cách kiểm**
1. `npm test` vẫn xanh toàn bộ (không thêm test cho giao diện; máy chủ mới là nơi từ chối).
2. Trên trình duyệt, bấm đủ bốn đường: huỷ lịch tương lai → thẻ thành `Đã huỷ`; thẻ đã huỷ không có nút; thẻ đã bắt đầu không có nút và có chú `Đã bắt đầu`; gọi huỷ bằng `curl` rồi tải lại trang thấy trạng thái đúng.
3. Lưu ảnh vào `docs/evidence/browser-*.png`.

---

## Bảng kiểm cuối (làm trước khi phát hành)

| Việc | Cách kiểm |
|---|---|
| Đỏ trước xanh | `docs/evidence/red-1..red-4.txt`, `green-1..green-4.txt` |
| Không sửa test khi xanh | `git diff <commit đỏ> <commit xanh> -- tests` rỗng |
| Test bắt được lỗi | Bỏ một quy tắc trong code, `npm test` đỏ, `git restore` |
| Dữ liệu 0.1 còn | `Lịch của tôi` vẫn thấy 3 lịch mẫu của bản 0.1; `GET /api/bookings` đếm không giảm |
| Phát hành | `npm test`, `npm run build`, `CHANGELOG.md`, `docs/deploy.md`, tag `v0.2` |
