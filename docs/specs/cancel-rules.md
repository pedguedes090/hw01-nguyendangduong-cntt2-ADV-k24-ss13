# Đặc tả: huỷ lịch đã đặt có quy tắc từ chối (`cancel-rules`)

## 1. Vì sao làm tính năng này

Bản 0.1 đã có nút `Hủy lịch` và API `PATCH /api/bookings/<id>/cancel`, nhưng huỷ được **mọi** lịch: huỷ được một cuộc họp đã bắt đầu (dữ liệu thành vô nghĩa vì buổi họp đã diễn ra), và bấm huỷ hai lần vẫn trả `200` như thể vừa huỷ xong (người dùng không biết lần thứ hai không có tác dụng). Đây là việc "đổi ý" đụng vào dữ liệu đang có, nên cần quy tắc từ chối rõ ràng ở **máy chủ**.

App mẫu đã có sẵn tính năng huỷ lịch, nên bài này chọn **việc cùng kiểu**: thêm hai quy tắc từ chối cho việc huỷ (và áp dụng cho cả huỷ theo chuỗi lặp).

## 2. User story

Là người đặt phòng, mình muốn hệ thống từ chối khi mình huỷ một lịch đã bắt đầu hoặc đã huỷ rồi, để sổ lịch phản ánh đúng chuyện đã xảy ra và mình biết vì sao thao tác không có tác dụng.

## 3. Tiêu chí nghiệm thu

Kiểm bằng HTTP trên máy chủ thật (dữ liệu tạm) và bằng mắt trên web. "Hôm qua", "ngày mai" là so với lúc chạy.

1. **Đường đúng — huỷ lịch chưa bắt đầu.** Đặt `Phòng Sen` (id 1) ngày mai, `09:00–10:00`. `PATCH /api/bookings/<id>/cancel` với `{"scope": "single"}` → `200`, `status` là `cancelled`; `GET /api/bookings` vẫn có dòng đó với `status = "cancelled"`.
2. **Từ chối — lịch đã bắt đầu.** Đặt `Phòng Sen` ngày hôm qua `09:00–10:00`. `PATCH /api/bookings/<id>/cancel` → `409`, `error` đúng câu `Lịch đã bắt đầu, không huỷ được`; đọc lại `GET /api/bookings` thấy lịch vẫn `status = "booked"`.
3. **Từ chối — lịch đã huỷ rồi.** Đặt `Phòng Trúc` (id 2) ngày mai `14:00–15:00`, huỷ lần đầu → `200`. Huỷ lần hai cùng lịch → `409`, `error` đúng câu `Lịch này đã huỷ trước đó`; dòng vẫn `cancelled`, không bị nhân đôi.
4. **Ranh giới — lịch bắt đầu trong tương lai gần vẫn huỷ được.** Đặt `Phòng Mai` (id 3) bắt đầu sau lúc chạy khoảng 5 phút (`endTime` sau `startTime` 1 giờ) → `PATCH` huỷ → `200` (chưa bắt đầu thì chưa bị chặn).
5. **Từ chối theo chuỗi — buổi đang chọn đã bắt đầu.** Có chuỗi 3 tuần bắt đầu từ hôm qua (ba buổi: hôm qua, +7 ngày, +14 ngày). `PATCH .../cancel` với `{"scope": "following"}` trên buổi hôm qua → `409` câu `Lịch đã bắt đầu, không huỷ được`; cả ba buổi vẫn `booked`.
6. **Đường đúng theo chuỗi — chỉ huỷ các buổi chưa bắt đầu.** Cùng chuỗi trên, huỷ `following` từ buổi **tuần thứ hai** (chưa bắt đầu) → `200`, `cancelledIds` gồm các buổi từ tuần 2 trở đi đang `booked`; buổi tuần 1 (đã bắt đầu) vẫn `booked`.
7. **Không mất dữ liệu từ bản 0.1.** Sau khi huỷ, số dòng trong `GET /api/bookings` không giảm; mọi dòng huỷ đều còn và đọc được (`status = "cancelled"`), không có thao tác nào xoá dòng.
8. **Giao diện.** Trên `Lịch của tôi`: thẻ `Đã huỷ` không có nút `Hủy lịch`; thẻ của buổi đã bắt đầu cũng không có nút `Hủy lịch` và ghi chú `Đã bắt đầu`. Nếu vẫn gọi huỷ bằng tay, máy chủ trả `409` và giao diện hiện đúng câu lỗi màu đỏ.

## 4. Không làm

- Không xoá dòng lịch, không dọn dữ liệu: huỷ chỉ đổi `status`.
- Không thêm đăng nhập hay phân quyền; `owner` vẫn là chuỗi tên gửi từ form.
- Không cho sửa giờ / đổi phòng / khôi phục lịch đã huỷ.
- Không đổi câu lỗi và mã lỗi của các đường đang có (đặt lịch trùng giờ, thiếu thông tin, không tìm thấy lịch).
- Không đổi dạng dữ liệu trong CSDL (không thêm cột, không migration phá dữ liệu 0.1).

## 5. Ranh giới thời gian — cách hiểu

"Một lịch đã bắt đầu" = `date` + `start_time` của lịch **≤ thời điểm hiện tại** của máy chủ. Lịch có `date` hôm nay và `start_time` sau lúc chạy thì **chưa** bắt đầu; lịch hôm qua thì **đã** bắt đầu. Dấu `≤` (không phải `<`) để lịch vừa đúng phút bắt đầu cũng bị chặn — đúng lúc cuộc họp bắt đầu thì không huỷ được nữa. Phép so dùng giờ máy chủ, cách hiểu này ghi ở đây để test và code cùng một nghĩa.
