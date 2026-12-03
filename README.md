# Yophoon X20 Toolkit (Video, Manga & PDF)

[Tiếng Việt](README.md) | [English](README.en.md) | [Русский](README.ru.md)

Công cụ Node.js kèm giao diện web gồm 3 tab hỗ trợ máy nghe nhạc **Yophoon X20**:

1. **Tab Chuyển đổi Video (MP4):** Quét thư mục video, phát hiện file không tương thích với X20, hiển thị modal liệt kê lý do chi tiết và chuyển đổi hàng loạt sang MP4 (`H.264 Main L3.1`, `yuv420p` 8-bit, `AAC Stereo`, `≤ 30fps`, `800×480` hoặc `720p`).
2. **Tab Đổi tên Ảnh / Manga (`01, 02...`):** Quét toàn bộ thư mục gốc chứa nhiều bộ truyện (ví dụ `I:\IMG\manga`), tự động phát hiện mọi thư mục truyện và thư mục chương con có ảnh đánh số `1, 2... 10`, hiển thị modal xác nhận và đổi tên hàng loạt thành `01..99`, `001..999`, `0001..9999` hoặc tới `00001..10000+` (5 chữ số) để Yophoon sắp xếp đúng thứ tự.
3. **Tab Chuyển PDF → Ảnh (`01, 02...`):** Chọn 1 file PDF hoặc cả thư mục chứa nhiều file PDF, tự động xuất từng trang thành danh sách ảnh JPG/PNG đánh số đúng thứ tự (`01.jpg`, `02.jpg`... hoặc đệm tối đa 5 chữ số tới `10000+`) và chuẩn hóa tên thư mục truyện (`Tap 1 → Tap_01`).

## Yêu cầu hệ thống

- **Node.js** >= 18
- **FFmpeg** và **FFprobe** có sẵn trong biến môi trường `PATH` (chỉ cần cho tab Video; tab đổi tên Manga & chuyển PDF → Ảnh chạy trực tiếp bằng Node.js + `mupdf`)

## Cách chạy

### Khởi chạy nhanh (tự động cài đặt môi trường)

Chạy script `start.sh` ở thư mục gốc để tự động kiểm tra/cài đặt Node.js, FFmpeg, thư viện npm và mở ứng dụng (hỗ trợ Linux, macOS, WSL, Windows Git Bash):

```bash
./start.sh
```

### Chạy thủ công

```bash
cd yophoon-x20-converter
npm install
npm start
```

Mặc định server chạy tại `http://127.0.0.1:3456` và tự động mở trình duyệt.
Để chạy không tự mở trình duyệt:

```bash
cd yophoon-x20-converter
node src/server.js --no-open
```

(Hoặc `./start.sh --no-open`)

## Chạy kiểm thử

```bash
cd yophoon-x20-converter
npm test
```
