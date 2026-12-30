# Nhật ký giao việc

## 1. Lời giao đã dùng

| Lần | Lời giao (chép nguyên văn) | Agent trả về gì | Bạn kiểm thế nào |
|---|---|---|---|
| 1 | "Đọc dự án đặt phòng trong thư mục này (server/, src/, tests/, AGENTS.md). Review như người sắp bàn giao: liệt kê lỗi thật và chỗ khó đọc, mỗi phát hiện ghi mức nghiêm trọng và cách tôi tái hiện được. Đừng sửa gì, chỉ báo cáo." | 8 phát hiện: JSON hỏng làm chết tiến trình, `roomId` lạ làm chết tiến trình, ngày không có thật, giờ sai dạng, không giới hạn kích thước, nghi ngờ đua đặt trùng giờ, nghi ngờ phụ thuộc múi giờ, `hasStarted` với giờ hỏng | Tự viết script dựng lại từng phát hiện trên cơ sở dữ liệu tạm (`ss13/_scripts/probe.mjs`, `probe2.mjs`): 5 phát hiện tái hiện được, 2 nghi vấn không tái hiện, 1 phát hiện suy ra từ phát hiện 4 |
| 2 | "Viết test cho phát hiện 1 (thân JSON hỏng làm chết máy chủ) theo đúng lỗi đã tái hiện: gửi thân hỏng ở POST và PATCH, sau đó gọi /api/health. Chưa sửa mã." | `tests/review-crash.test.js` 3 ca + mở thêm `raw()` trong `tests/support/app-server.js` để gửi được thân hỏng | `node --test tests/review-crash.test.js` → 3 đỏ, lý do là fetch failed vì máy chủ chết, không phải lỗi cú pháp |
| 3 | "Sửa để 3 test vừa viết xanh, không đổi hành vi các đường khác." | Thêm `readJsonBody`, đổi `JSON.parse` ở hai đường, thêm lưới bắt lỗi trả `500` | `npm test` 18/18; gửi lại thân hỏng bằng script thăm dò: `400` và máy chủ sống; `roomId 999` giờ trả `500` thay vì chết |
| 4 | "Refactor `server/index.js` cho dễ đọc: tách phần đọc thân yêu cầu và phần nghiệp vụ đặt/huỷ lịch ra khỏi phần định tuyến. Không đổi hành vi, không sửa tệp test." | Tạo `server/http-body.js`, `server/bookings-service.js`; `index.js` còn phần định tuyến và tĩnh | `npm test` 18/18 trước và sau; bấm lại trình duyệt 6/6 mục: đặt lịch, huỷ một buổi, huỷ cả chuỗi, thân JSON hỏng |

## 2. Một chỗ agent làm lệch hoặc làm thiếu

- Lệch gì: ở lần giao 3, agent sửa đường huỷ lịch bằng cách gọi một hàm `readCancelBodyError()` **không tồn tại**, và để lại đoạn đọc thân cũ (`let raw = ...`) ngay trên đoạn mới, nên tệp vừa thừa vừa không chạy.
- Phát hiện bằng cách nào: chạy `node --test tests/review-crash.test.js` ngay sau khi agent báo xong — 1 ca vẫn đỏ, và `grep -n "readCancelBodyError" server/index.js` chỉ ra chỗ gọi mà không có định nghĩa.
- Đã xử lý và kiểm lại ra sao: yêu cầu agent làm lại theo hướng khác — `readJsonBody` trả ba dạng rõ ràng (`{empty}`, `{error}`, `{value}`) để đường huỷ tự quyết định "thân rỗng là không gửi scope", bỏ hẳn hàm không tồn tại. Kiểm lại: 3/3 ca xanh, `npm test` 18/18, và xem `git diff` của lần sửa chỉ đụng `server/index.js`.
