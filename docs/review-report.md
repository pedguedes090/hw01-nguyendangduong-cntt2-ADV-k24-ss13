# Biên bản review

Phạm vi review: toàn bộ `server/` (định tuyến, đọc thân yêu cầu, nghiệp vụ đặt/huỷ lịch), `src/` (giao diện), `tests/`; dự án đặt phòng bản 0.2 (repo ss12).
Ngày review: 30/12/2026. Cách làm: giao review cho agent trong hội thoại mới, tự dựng lại từng phát hiện bằng script gọi thẳng API trên cơ sở dữ liệu tạm.

| # | Phát hiện | Mức agent xếp | Đã kiểm bằng cách nào | Phân loại | Quyết định và lý do |
|---|---|---|---|---|---|
| 1 | Thân yêu cầu không phải JSON hợp lệ (`{"roomId":1,`) làm **tiến trình máy chủ chết**: `JSON.parse` ném lỗi, không ai bắt. Chết ở cả `POST /api/bookings` và `PATCH /api/bookings/:id/cancel` | Nghiêm trọng | Tự gửi thân hỏng, sau đó gọi `/api/health`: máy chủ không trả lời, stderr `SyntaxError: Expected property name`; tái hiện 2 lần ở 2 đường | đã xác nhận | **Sửa ngay trong bài này.** Viết test đỏ trước (`tests/review-crash.test.js`), rồi sửa: hàm `readJsonBody` không ném lỗi, cộng lưới an toàn trả `500` cho lỗi bất ngờ để một yêu cầu hỏng không kéo cả tiến trình |
| 2 | `roomId` không có trong bảng `rooms` (ví dụ 999) làm chết tiến trình: SQLite ném `FOREIGN KEY constraint failed`, không ai bắt | Nghiêm trọng | Gửi `POST` với `roomId: 999`, gọi `/api/health` sau đó, đọc stderr | đã xác nhận | Chưa sửa ở bài này (khác lỗi 1 về nguyên nhân: thiếu kiểm dữ liệu, không phải thiếu bắt lỗi). Sau bản sửa 1 nó trả `500` và tiến trình sống; việc trả `400` đúng nghĩa để dành cho bài cổng kiểm |
| 3 | Ngày không có thật (`2027-02-30`) được nhận và lưu vào sổ | Trung bình | Gửi `POST` với `date: 2027-02-30` → `201`, đọc lại thấy dòng có `date = 2027-02-30` | đã xác nhận | Chưa sửa: sửa phải chốt lại hợp đồng dữ liệu với app (Hà đang đọc đúng dạng cũ). Đưa vào cổng kiểm của bài sau |
| 4 | Giờ sai dạng (`25:00`, `99:99`) được nhận; so sánh `endTime <= startTime` là so chuỗi nên `25:00` vẫn "lớn hơn" `09:00` | Trung bình | Gửi `POST` với `startTime: 25:00`, `endTime: 99:99` → `201` | đã xác nhận | Chưa sửa, cùng nhóm với 3 |
| 5 | Không giới hạn kích thước tiêu đề hay thân yêu cầu: tiêu đề 1 MB vẫn lưu, thân 5 MB vẫn đọc hết vào bộ nhớ | Cao | Gửi `POST` với `title` dài 1 MB → `201` | đã xác nhận | Chưa sửa, đưa vào cổng kiểm (phép "dữ liệu quá lớn bị từ chối") |
| 6 | Nghi ngờ đặt trùng giờ khi có nhiều yêu cầu song song (đọc-rồi-ghi không có khoá) | Trung bình | Bắn 4 `POST` song song cùng phòng cùng giờ: nhận `201,409,409,409`, sổ chỉ có 1 dòng | sai (nghi vấn không đúng) | Không sửa. SQLite tuần tự hoá ghi nên hiện tượng không tái hiện; ghi lại để lần sau không soi lại |
| 7 | Nghi ngờ kết quả phụ thuộc múi giờ máy chủ ở luật "lịch đã bắt đầu" | Trung bình | Chạy cùng một kịch bản (lịch bắt đầu sau 30 phút) với `TZ=UTC`, `Asia/Ho_Chi_Minh`, `Pacific/Kiritimati`, `America/Los_Angeles`: cả bốn đều huỷ được (`200`) | sai (nghi vấn không đúng) | Không sửa. Vẫn giữ phép kiểm này trong cổng phát hành vì máy chủ chạy trên máy khác có thể đổi múi giờ |
| 8 | `hasStarted` dựng `new Date("<ngày>T<giờ>:00")`: nếu giờ sai dạng thì `Date` không hợp lệ và phép so luôn sai → lịch "đã bắt đầu" bị coi là chưa bắt đầu | Trung bình | Suy ra từ lỗi 4: tạo lịch `date: hôm qua, startTime: 99:99` rồi huỷ → `200` (đáng ra phải `409`) | đúng nhưng đã biết | Không sửa riêng: sửa lỗi 4 (kiểm dạng giờ) là hết gốc |

## Kết luận sau review

- Sửa trong bài này: phát hiện 1 (lỗi chết tiến trình vì thân JSON hỏng), kèm lưới an toàn cho lỗi bất ngờ.
- Ghi lại để xử lý ở bài cổng kiểm: phát hiện 2, 3, 4, 5.
- Hai nghi vấn không tái hiện (6, 7): ghi lại để không tốn thời gian soi lại.

## Dấu vết

- Test đỏ trước khi sửa: `tests/review-crash.test.js` (3 ca), chạy `node --test tests/review-crash.test.js` → 3 đỏ vì máy chủ chết.
- Sau khi sửa: `npm test` → 18/18 xanh.
- Refactor: `server/index.js` 265 → 141 dòng, tách `server/http-body.js` và `server/bookings-service.js`; test trước và sau đều 18/18; bấm lại đường chính trên trình duyệt 6/6 mục đạt (`docs/smoke-sau-refactor.png`).
