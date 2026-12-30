# CHANGELOG

## 0.2 — 29/12/2026

Tính năng: quy tắc từ chối khi huỷ lịch (`cancel-rules`).

### Thêm
- `PATCH /api/bookings/<id>/cancel` trả `409` kèm câu `Lịch đã bắt đầu, không huỷ được` khi lịch đã tới giờ bắt đầu (`date` + `start_time` <= lúc chạy, giờ máy chủ).
- `PATCH /api/bookings/<id>/cancel` trả `409` kèm câu `Lịch này đã huỷ trước đó` khi lịch đã ở trạng thái `cancelled` (bấm huỷ hai lần không còn trả `200`).
- Hai luật trên áp cho cả huỷ một buổi (`scope: "single"`) và huỷ các buổi còn lại của chuỗi lặp (`scope: "following"`).
- `Lịch của tôi`: thẻ của buổi đã bắt đầu không còn nút `Hủy lịch` và ghi chú `Đã bắt đầu`; khi máy chủ trả `409`, câu lỗi hiện đỏ và danh sách tải lại theo trạng thái thật.

### Không đổi
- Huỷ vẫn chỉ đổi `status`, không xoá dòng; dữ liệu tạo từ bản 0.1 vẫn dùng được.
- Không đổi câu lỗi, mã lỗi của các đường đang có (đặt trùng giờ, thiếu thông tin, không tìm thấy lịch) và không đổi cấu trúc CSDL.

### Kiểm
- `npm test`: 15/15 qua (8 ca có từ 0.1 + 7 ca của tính năng).
- `npm run build`: qua.
- Bằng chứng đỏ/xanh và các lần cố ý làm hỏng luật: `docs/evidence/`.
