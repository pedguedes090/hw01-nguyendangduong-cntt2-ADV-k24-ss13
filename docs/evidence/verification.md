# Bảng kiểm bản 0.2

Link chạy: chưa có bản công khai — máy không có tài khoản hosting nào (không có Render/Railway/VPS, `ngrok` chưa có authtoken). Theo mục "Nếu không có bản trên mạng" của đề: quay bản chạy bằng `npm start` ở `docs/evidence/demo-npm-start.webm` (đặt lịch mới, mở `Lịch của tôi`, thấy dữ liệu 0.1 còn đó, huỷ một lịch tương lai). Ảnh cuối video: `docs/evidence/browser-5-demo.png`.
Commit gắn tag v0.2: xem `git rev-list -n1 v0.2` (tag annotated đặt ở chính commit chứa tệp này).

## Đỏ rồi xanh

| Task | Test trượt lúc đỏ (tên, lý do) | Kết quả lúc xanh | `git diff` tệp test trống? |
|---|---|---|---|
| 1 | `tiêu chí 2: huỷ lịch đã bắt đầu thì bị từ chối` — `assert.equal(200, 409)` vì route huỷ chưa có luật | 11/11 qua (`green-1.txt`) | Có (0 dòng) |
| 2 | `tiêu chí 3: huỷ lần hai thì bị từ chối` — `assert.equal(200, 409)` vì lần hai vẫn trả `200` | 13/13 qua (`green-2.txt`) | Có (0 dòng) |
| 3 | Không có đỏ: hai ca tiêu chí 5, 6 xanh ngay trên code 0.1 (`red-3.txt`) — nhánh `scope: "following"` của 0.1 vốn chỉ đổi các dòng `booked` có `date >= buổi đang chọn`, nên buổi đã bắt đầu không bị đụng. Giữ làm test hồi quy | 15/15 qua | Có (0 dòng) |
| 4 | Không có test mới (đề không đòi test giao diện); kiểm bằng mắt: 16/16 mục đạt (`browser-check.txt`) | `npm test` 15/15, `npm run build` qua | Không đổi tệp test |

## Thử bỏ quy tắc

| Quy tắc tạm bỏ | Test nào trượt | Đã khôi phục? |
|---|---|---|
| Không huỷ lịch đã bắt đầu (xoá `if (hasStarted(existing)) …`) | tiêu chí 2, tiêu chí 5 | Có — `git checkout -- server/index.js`, `npm test` 15/15 |
| Không huỷ lịch đã huỷ (xoá `if (existing.status !== 'booked') …`) | tiêu chí 3 | Có — như trên |

## Thử trên trình duyệt

| Tiêu chí | Ở máy (`http://127.0.0.1:5191`, `npm start`) | Trên mạng |
|---|---|---|
| 1 — huỷ lịch chưa bắt đầu | Đạt: thẻ chuyển `Đã hủy`, không còn nút (`browser-2-single-cancel.png`) | Không có bản công khai (xem đầu tệp) |
| 2 — lịch đã bắt đầu | Đạt: thẻ 14/12 và 15/12 của bản 0.1 ghi `Đã bắt đầu`, không có nút `Hủy lịch` (`browser-1-started.png`) | — |
| 3 — huỷ lịch đã huỷ | Đạt: bấm lại sau khi danh sách đã cũ, hiện đúng câu `Lịch này đã huỷ trước đó`, danh sách tải lại đúng trạng thái (`browser-4-server-reject.png`) | — |
| 4 — sắp bắt đầu vẫn huỷ được | Đạt (kiểm bằng test `tiêu chí 4`, không bấm được bằng mắt vì 5 phút quá ngắn) | — |
| 5, 6 — huỷ theo chuỗi | Đạt: chuỗi 3 buổi, buổi 1 giữ `Đã đặt`, buổi 2–3 thành `Đã hủy` (`browser-3-following.png`) | — |
| 7 — không mất dòng | Đạt: số thẻ chỉ tăng, không thẻ nào biến mất sau khi huỷ | — |
| 8 — giao diện | Đạt: không nút ở thẻ `Đã hủy`/`Đã bắt đầu`, câu lỗi hiện đỏ | — |

## Dữ liệu từ bản 0.1

`server/data.db` tạo từ bản 0.1 vẫn mở được ở 0.2: `Họp nhóm tuần` (14/12/2026) và `Demo cho khách` (15/12/2026) vẫn hiện trong `Lịch của tôi` với đủ tiêu đề, phòng, giờ; cấu trúc bảng không đổi (không thêm cột), lịch cũ huỷ được nếu chưa bắt đầu.

## Cách quay lại bản 0.1

```bash
git checkout v0.1
npm ci
npm run build
npm start
```

Dữ liệu tạo ở 0.2 vẫn đọc được ở 0.1 vì cấu trúc bảng không đổi; luật từ chối của 0.2 chỉ là mã, không phải cột dữ liệu.
