# FUFLEX FE Downloader

Chrome Extension (Manifest V3) hỗ trợ tải toàn bộ ảnh đề thi trên `https://www.fuflex.site/exams/*/images*` và xuất nhanh thành file **ZIP** hoặc **PDF** rõ nét.

## Tính năng chính

- **Tự động nhận diện trang đề thi:** Chỉ kích hoạt khi URL khớp `https://www.fuflex.site/exams/*/images*`.
- **Tự động xử lý Lazy-Load:**
  - Tự động kiểm tra và chuyển sang chế độ **Cuộn dọc** (hoặc nhắc người dùng chuyển nếu trang chưa ở chế độ cuộn dọc).
  - Tự động cuộn mượt từ đầu đến cuối trang để kích hoạt tải toàn bộ ảnh đề thi (`img[alt^="Câu hỏi"]`) cho đến khi `complete && naturalWidth > 0`.
- **Tự động lấy tên đề thi:** Trích xuất mã/tên đề (ví dụ `CEA201_FA26_FE_443202`) từ thẻ `h3`/header hoặc URL để đặt tên file xuất ra.
- **Vượt lỗi CORS an toàn:** Tải ảnh qua Service Worker (`scripts/background.js`) với `host_permissions` chuẩn Manifest V3.
- **Hai chế độ xuất file offline (không dùng CDN):**
  - **Tải file ZIP:** Gộp ảnh đặt tên `Cau_01.png`, `Cau_02.png`... vào `[Ten_De_Thi].zip` bằng `JSZip` nhúng local.
  - **Xuất PDF:** Gộp toàn bộ ảnh rõ nét, tự căn chỉnh tỷ lệ trang theo từng ảnh vào `[Ten_De_Thi].pdf` bằng `jsPDF` nhúng local.
- **Giao diện Dark Mode:** Đồng bộ tone xanh tối của FUFLEX kèm thanh tiến trình real-time.

## Hướng dẫn cài đặt (Load unpacked)

1. Tải hoặc clone thư mục dự án `fuflex-fe-downloader` về máy.
2. Mở trình duyệt Google Chrome (hoặc Edge/Brave/CocCoc) và truy cập:
   ```text
   chrome://extensions
   ```
3. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.
4. Nhấn nút **Load unpacked** (Tải tiện ích đã giải nén).
5. Chọn thư mục `fuflex-fe-downloader` (thư mục có chứa file `manifest.json`).
6. Ghim (Pin) **FUFLEX FE Downloader** lên thanh công cụ Chrome để tiện sử dụng.

## Hướng dẫn sử dụng

1. Truy cập trang xem ảnh đề thi trên FUFLEX có đường dẫn dạng:
   `https://www.fuflex.site/exams/<MA_DE_THI>/images`
2. Nhấn vào biểu tượng **FUFLEX FE Downloader** trên thanh công cụ trình duyệt.
3. Extension sẽ tự động chuyển sang chế độ **Cuộn dọc** (nếu cần), cuộn mượt toàn trang để nạp đủ ảnh và hiển thị tên đề cùng số lượng ảnh tìm thấy (ví dụ `Tìm thấy 50/50 ảnh`).
   - Nếu cần quét lại, bấm nút **Quét lại**.
4. Chọn định dạng muốn xuất:
   - **Tải file ZIP:** Tải về `[Ten_De_Thi].zip` chứa `Cau_01.png`, `Cau_02.png`...
   - **Xuất PDF:** Tải về `[Ten_De_Thi].pdf` gồm toàn bộ các trang đề thi rõ nét.
5. Theo dõi thanh tiến trình (`Đang quét ảnh...` → `Đang tải 24/50...` → `Đang đóng gói...` → `Hoàn tất!`) và nhận file trong thư mục Downloads mặc định.

## Cấu trúc thư mục

```text
fuflex-fe-downloader/
├── manifest.json
├── icons/
│   ├── icon.svg
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── libs/
│   ├── jszip.min.js
│   └── jspdf.umd.min.js
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── scripts/
│   ├── background.js
│   └── content.js
├── .gitignore
└── README.md
```
