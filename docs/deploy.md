# Phát hành app đặt phòng (bản 0.2)

Ứng dụng là **một tiến trình Node** vừa trả API vừa trả giao diện đã build trong `dist/`, dữ liệu là một tệp SQLite. Không cần dịch vụ ngoài.

## Yêu cầu
- Node >= 22.13 (xem `engines` trong `package.json`).
- Ổ đĩa ghi được cho tệp CSDL (mặc định `server/data.db`).

## Chạy trên máy chủ
```bash
npm ci
npm run build
PORT=8080 npm start
```

Biến môi trường:

| Biến | Mặc định | Dùng để |
|---|---|---|
| `PORT` | `5191` | Cổng lắng nghe. Nhiều nền tảng tự gán biến này. |
| `DB_PATH` | `server/data.db` | Đường dẫn tệp SQLite. Đặt vào thư mục có ổ đĩa bền nếu muốn giữ dữ liệu qua lần triển khai. |

Kiểm sau khi chạy: `curl -s localhost:8080/api/health` trả `200`; mở trang chủ, bấm thử một lần huỷ lịch tương lai và một lần huỷ lịch đã bắt đầu (phải bị từ chối).

## Ví dụ theo nơi đặt
- **VPS Ubuntu:** cài Node 22, `git clone` repo, chạy 3 lệnh trên; giữ tiến trình bằng `systemd` (`ExecStart=/usr/bin/npm start`, `Environment=PORT=8080`, `WorkingDirectory=/srv/booking`) và đặt `nginx` làm reverse proxy cho tên miền.
- **Render / Railway / Fly.io:** build command `npm ci && npm run build`, start command `npm start`, gắn ổ đĩa bền (persistent disk) và trỏ `DB_PATH` vào đó, nếu không dữ liệu sẽ mất sau mỗi lần deploy.
- **Docker:** image `node:22-slim`, copy repo, `npm ci && npm run build`, `EXPOSE 8080`, `CMD ["npm","start"]`, mount volume cho `DB_PATH`.

## Sao lưu và quay lui
- Dữ liệu: sao lưu bằng cách chép `server/data.db` (hoặc tệp ở `DB_PATH`) khi tiến trình đã dừng.
- Quay lại bản 0.1: `git checkout v0.1 && npm ci && npm run build` rồi chạy lại; dữ liệu 0.2 vẫn đọc được vì cấu trúc bảng không đổi.

## Không có trong repo
- Không có khoá, mật khẩu, token, tệp `.env`.
- Không có script deploy tự động: các lệnh trên chạy tay trên máy chủ.
