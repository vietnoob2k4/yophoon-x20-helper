# Yophoon X20 / Benjie K8 Toolkit (Video, Manga, PDF & CBZ/CBR)

[Tiếng Việt](README.md) | [English](README.en.md) | [Русский](README.ru.md)

Công cụ Node.js kèm giao diện web hỗ trợ máy nghe nhạc **Yophoon X20** và **Benjie K8**:

1. **Tab Chuyển đổi Video (MP4):** Quét thư mục video, phát hiện file không tương thích với X20, hiển thị modal liệt kê lý do chi tiết và chuyển đổi hàng loạt sang MP4 (`H.264 Main L3.1`, `yuv420p` 8-bit, `AAC Stereo`, `≤ 30fps`, `800×480` hoặc `720p`).
2. **Tab Đổi tên Ảnh / Manga (`01, 02...`):** Quét toàn bộ thư mục gốc chứa nhiều bộ truyện (ví dụ `I:\IMG\manga`), tự động phát hiện mọi thư mục truyện và thư mục chương con có ảnh đánh số `1, 2... 10`, hiển thị modal xác nhận và đổi tên hàng loạt thành `01..99`, `001..999`, `0001..9999` hoặc tới `00001..10000+` (5 chữ số) để Yophoon sắp xếp đúng thứ tự.
3. **Tab Chuyển PDF → Ảnh (`01, 02...`):** Chọn 1 file PDF hoặc cả thư mục chứa nhiều file PDF, tự động xuất từng trang thành danh sách ảnh JPG/PNG đánh số đúng thứ tự (`01.jpg`, `02.jpg`... hoặc đệm tối đa 5 chữ số tới `10000+`) và chuẩn hóa tên thư mục truyện (`Tap 1 → Tap_01`).

4. **Tab CBZ / CBR → Ảnh:** Giải nén truyện thành ảnh đánh số, tối ưu kích thước theo dòng máy, nén JPG/PNG và tùy chọn cắt đôi trang ngang.
5. **Tab Tải IG / FB / X:** Tải ảnh và video hàng loạt từ nhiều link Instagram, Facebook hoặc X (hỗ trợ giới hạn số lượng và cookies đăng nhập từ trình duyệt / `cookies.txt`).
6. **Tab Quét Ảnh / Video trùng:** Quét cả thư mục con để tìm ảnh và video trùng lặp chính xác theo nội dung (Size → Hash 64KB đầu/cuối → SHA-256), hiển thị thumbnail + đường dẫn đầy đủ, mở thư mục chứa và chọn xóa các bản thừa.

Khi tải **Facebook**, tên thư mục người dùng được tự động bỏ dấu tiếng Việt ngay trước khi lưu, ví dụ `Nguyễn Văn An` → `Nguyen Van An`, `Đặng Thị Ánh` → `Dang Thi Anh`. Áp dụng cho cả ảnh và video; không đổi tên các thư mục đã tải trước đó.

Trong tab **Tải IG / FB / X**, bật **Chuyển ảnh và video tải về sang định dạng phù hợp với X20** để đổi ảnh sang JPG và video sang MP4 H.264/AAC, tối đa 800×480, 30fps. Video gốc được giữ, bản chuyển nằm trong `converted_x20` bên trong thư mục tải (giữ cấu trúc thư mục con và thêm số nếu trùng tên). Cần FFmpeg/FFprobe và thêm thời gian chuyển đổi. Bỏ chọn sẽ không tự chuyển video; ảnh không hỗ trợ X20 vẫn tự đổi JPG theo thiết lập hiện có.

## Chức năng ẩn (Vault — R34 / Pawchive)

Ứng dụng có một tab ẩn mặc định không hiển thị trên thanh điều hướng (và tự ẩn lại khi tải lại trang):

- **Cách bật / tắt:**
  - Nhấn tổ hợp phím **`Ctrl + Shift + H`** (hoặc **`Cmd + Shift + H`** trên macOS).
  - Hoặc bấm **5 lần liên tiếp** vào logo **`X20`** ở góc trên bên trái.
  - Hoặc truy cập trực tiếp **`http://127.0.0.1:3456/#vault`**.
- **Tính năng:** Tải hàng loạt toàn bộ trang (tag, tác giả, bài viết) từ `rule34.xxx` / `rule34.paheal.net` / `rule34.us` / `rule34video.com` và `pawchive.pw` / `pawchive.st` / `pawchive.net` / `pawchive.com` bằng `gallery-dl` & `yt-dlp` (mặc định tải toàn bộ không giới hạn, hỗ trợ lọc Ảnh / Video / Cả hai và cookies).

## Chọn dòng máy

Thanh bên trái cho phép chọn **Yophoon X20** hoặc **Benjie K8**; ứng dụng nhớ lựa chọn cho lần mở sau. Cả hai có đủ bốn tab: Video, đổi tên Manga, PDF → ảnh và CBZ/CBR → ảnh. Khi đổi máy, kết quả quét cũ được xóa; không thể đổi trong khi đang quét, đổi tên hoặc chuyển đổi.

- **X20:** giữ cấu hình MP4 H.264/AAC hiện có, đầu ra `converted_x20` hoặc hậu tố `_x20.mp4`.
- **K8:** cấu hình **thử nghiệm** AMV 160×128 (ngang) hoặc 128×160 (dọc), 15fps, ADPCM mono 22050Hz; đầu ra `converted_k8` hoặc hậu tố `_k8.amv`. Video được giữ tỷ lệ và thêm viền khi cần. Video không âm thanh được thêm luồng im lặng vì AMV yêu cầu cả hai luồng.
- **Ảnh truyện K8:** thêm mức 128×160 và 256×320 cho CBZ/CBR; PDF vẫn xuất JPG/PNG theo DPI được chọn. Đổi tên Manga dùng chung quy tắc đệm số.

Cấu hình K8 chưa được xác nhận trên máy thật. Hãy thử một đoạn ngắn với firmware của máy trước khi chuyển đổi hàng loạt hoặc dùng chế độ thay thế. Thông tin định dạng K8 tham khảo từ [mô tả sản phẩm K8](https://www.fnac.com/mp40011842/Benjie-K8-16-Go-Bluetooth-Lecteur-MP3-MP4-FM-Radio-Recorder-Lossless-video-Film/w-4); cách đóng gói AMV dựa trên [mã nguồn FFmpeg](https://github.com/FFmpeg/FFmpeg/blob/master/libavformat/amvenc.c). Đây là preset tương thích dự kiến, chưa phải chứng nhận hỗ trợ mọi biến thể K8.

### Chia video dài cho Benjie K8

Trong tab **Video** của Benjie K8, chọn **AMV** hoặc **AVI (MJPEG / PCM)** ở mục **Định dạng video Benjie K8**, sau đó bật **Chia mỗi video thành nhiều phần bằng nhau**, nhập số phần (2–1000), rồi quét và xác nhận. Ví dụ 60 phút chia 10 phần sẽ được khoảng 6 phút/phần. Mỗi video xuất vào thư mục riêng `converted_k8/Ten_video_parts/` với `01.amv`, `02.amv`… hoặc `01.avi`, `02.avi`… theo định dạng đã chọn; các thư mục con của nguồn được giữ nguyên cấu trúc. Nếu tên thư mục đã tồn tại, ứng dụng thêm số thứ tự để giữ kết quả cũ.

Chế độ này luôn giữ file gốc và áp dụng cả với AMV đã tương thích. Mỗi phần được mã hóa thành một video độc lập theo định dạng đã chọn; thời lượng có thể lệch một khung hình. Có thể hủy giữa chừng; thư mục đang làm dở của video hiện tại sẽ được dọn, các video đã hoàn tất vẫn được giữ lại. Nếu video quá ngắn so với số phần, ứng dụng báo lỗi và giữ nguồn.

## Yêu cầu hệ thống

- **Node.js** >= 18
- **FFmpeg** và **FFprobe** có sẵn trong biến môi trường `PATH` (chỉ cần cho tab Video; tab đổi tên Manga & chuyển PDF → Ảnh chạy trực tiếp bằng Node.js + `mupdf`)
- **yt-dlp** và **gallery-dl** có sẵn trong `PATH` (chỉ cần cho tab Tải IG / FB / X và tab ẩn Vault; `start.sh` sẽ tự kiểm tra và cài đặt nếu thiếu)

## Gỡ công cụ tùy chọn (Windows / Ubuntu)

Mở thư mục `uninstaller`:

- **Windows:** nhấp đúp `uninstall-windows.bat`, nhập `REMOVE` để xác nhận. Có thể xuất hiện yêu cầu quyền quản trị.
- **Ubuntu:** chạy `uninstall-ubuntu.sh` bằng tùy chọn **Run in Terminal / Chạy trong Terminal** của trình quản lý file; hoặc mở terminal tại thư mục dự án và chạy `bash uninstaller/uninstall-ubuntu.sh`. Nhập `GO` để xác nhận, mật khẩu sudo nếu được yêu cầu.

Bộ gỡ xử lý **WARP, gallery-dl, yt-dlp, rclone, FFmpeg/FFprobe**, kể cả công cụ đã có trước khi cài ứng dụng; phần mềm khác dùng chung các công cụ này cũng sẽ bị ảnh hưởng. Giữ **Node.js, npm, Python, node_modules và các thư viện web**, cấu hình/tài khoản và file đã tải. Không chạy `autoremove`, không xóa thư mục tải xuống hay thư viện Python dùng chung. Các thư viện hệ thống dùng chung có thể còn lại. Ubuntu xử lý APT, pipx, pip; Windows xử lý winget, Chocolatey, Scoop và pip ở các Python tìm thấy. Bản cài thủ công hoặc manager khác được cảnh báo để xử lý riêng, không tự xóa file tùy ý. Nếu gỡ lỗi, đọc cảnh báo và chạy lại; Windows có thể yêu cầu quyền quản trị.

Sau khi xác nhận, file `.optional-tools-disabled` được tạo ở thư mục gốc. Cả hai launcher vẫn mở giao diện web nhưng **không tự cài lại công cụ đã gỡ**; các chức năng phụ thuộc công cụ đó sẽ không dùng được. Muốn cài lại, xóa file này rồi chạy launcher như trước. File gỡ giữ nguyên mã nguồn ứng dụng.

## Cách chạy

### Windows: nhấp đúp để chạy

Giải nén **toàn bộ** thư mục dự án, rồi nhấp đúp **`start-windows.bat`**. Không cần mở CMD, nhập lệnh hoặc cài Git Bash. File này gọi PowerShell có sẵn trên Windows, kiểm tra/cài Node.js và thư viện npm, kiểm tra các công cụ FFmpeg, yt-dlp, gallery-dl, rclone, WARP rồi tự mở trình duyệt. Lần đầu cần Internet; Windows hoặc trình cài có thể yêu cầu quyền quản trị/xác nhận điều khoản.

Giữ cửa sổ launcher mở khi dùng ứng dụng; đóng cửa sổ hoặc nhấn Ctrl+C để dừng server. Nếu lỗi, cửa sổ giữ lại thông báo. Nếu Windows chưa có `winget`, cài **App Installer** từ Microsoft Store rồi nhấp đúp lại. Các công cụ tùy chọn không cài được sẽ có cảnh báo; ứng dụng vẫn mở nếu Node.js và thư viện chính sẵn sàng. Launcher không đổi execution policy hệ thống, chỉ áp dụng cho tiến trình khởi chạy hiện tại.

### Linux/macOS và Git Bash: khởi chạy nhanh (tự động cài đặt môi trường)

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

AVI cho K8 dùng MJPEG, PCM mono 22050Hz, 15fps, với khung 160×128 hoặc 128×160. Cả AVI và AMV đều cần thử trên firmware thực tế của máy.

## Tự chuẩn hóa ảnh cho X20

Khi chọn X20, ảnh tải về qua các tab tải media được kiểm tra tự động; không cần bật tùy chọn JPG. Quy tắc ứng dụng giữ JPG/JPEG, PNG, BMP và GIF; các định dạng khác được nhận diện như WebP, AVIF, TIFF, HEIC/HEIF… được giải mã và xuất JPG. Ảnh WebP/AVIF mang đuôi `.jpg` cũng được nhận diện qua chữ ký nội dung. Quy tắc này áp dụng cho CBZ/CBR kể cả khi chọn giữ nguyên ảnh; ở Manga, thay đổi sang `.jpg` xuất hiện trong kế hoạch xác nhận cùng thao tác đệm số. PDF chỉ xuất JPG/PNG nên đã nằm trong nhóm được giữ.

Không ghi đè JPG có sẵn: tải ảnh sẽ thêm hậu tố khi trùng tên; Manga giữ cơ chế báo xung đột trong kế hoạch. Nếu bộ giải mã FFmpeg/MuPDF không đọc được ảnh, ứng dụng giữ nguồn và báo lỗi thay vì báo hoàn tất. GIF/ảnh động cần chuyển JPG sẽ lấy khung đầu, vùng trong suốt được ghép nền trắng. Các tab quét trùng và đồng bộ Drive không tạo ảnh mới nên không tự sửa dữ liệu nguồn.

## Cloudflare WARP cho lượt tải

Mở **Cloudflare WARP / Proxy cho lượt tải**, nhập địa chỉ Local proxy (mặc định `http://127.0.0.1:40000`), bấm **Kiểm tra WARP**, rồi bật **Dùng WARP/proxy cho ảnh và video tải về**. Áp dụng cho các lượt tải mới qua cả hai tab tải media; cấu hình được lưu trên trình duyệt và chốt riêng cho mỗi tiến trình. Không áp dụng cho đồng bộ Google Drive hay các ứng dụng khác trên máy.

Cần cài Cloudflare WARP và bật **Local proxy** theo [hướng dẫn chính thức](https://developers.cloudflare.com/warp-client/warp-modes/). WARP Local proxy dùng cổng 40000 mặc định ([Cloudflare](https://blog.cloudflare.com/announcing-warp-for-linux-and-proxy-mode/)). Launcher `start.sh` tự kiểm tra và cài WARP nếu chưa có (Linux APT/DNF được hỗ trợ, macOS Homebrew, Windows Git Bash + winget). WSL hướng dẫn cài trên Windows host. Nếu đã có WARP thì giữ nguyên cấu hình. Với bản vừa cài, launcher đề nghị đăng ký lần đầu và thiết lập Local proxy cổng 40000 trong terminal tương tác; điều khoản WARP do chính WARP yêu cầu người dùng xác nhận, không được tự chấp nhận. Không có terminal tương tác thì hoàn tất lần đầu trong ứng dụng WARP. Nếu cài bị từ chối/thất bại, app vẫn mở và báo WARP chưa sẵn sàng. Cần `curl` trong PATH (hoặc biến `CURL_PATH`) để kiểm tra kết nối.

Trước mỗi URL, ứng dụng gọi địa chỉ cố định `https://www.cloudflare.com/cdn-cgi/trace` qua proxy đã chọn và yêu cầu `warp=on` hoặc `warp=plus`. Nếu kiểm tra thất bại, không chạy downloader. Khi tải, truyền proxy rõ ràng cho gallery-dl/yt-dlp, bỏ qua cấu hình mặc định có thể xung đột và xóa danh sách bypass `NO_PROXY` trong tiến trình con. Không có nhánh thử lại bằng kết nối trực tiếp. HTTP, HTTPS và SOCKS5H được chấp nhận; SOCKS5 thường bị từ chối để tránh phân giải DNS website ở máy cục bộ. Với SOCKS5H, gallery-dl cần hỗ trợ PySocks. Chưa hỗ trợ proxy có tên đăng nhập/mật khẩu.

WARP mã hóa đường từ máy tới Cloudflare để giúp che website đích khỏi nhà mạng/Wi-Fi. Cloudflare và website nguồn vẫn có thể biết kết nối; tên website, URL và tên thư mục trong ứng dụng không được xóa. Đây không phải chế độ ẩn danh hoặc cơ chế chặn mạng toàn hệ điều hành. Khi chưa cài/bật WARP, công tắc không thể tự tạo đường hầm.

### WARP có miễn phí không?

WARP cơ bản miễn phí; WARP+ Unlimited là gói đăng ký trả phí ([Cloudflare](https://support.cloudflarewarp.com/hc/en-us/articles/360025731113-What-is-the-difference-between-1-1-1-1-WARP-and-WARP-Unlimited)). Dùng bản cơ bản để kết nối mạng trên máy phát triển không yêu cầu mua WARP+. Đây là phần mềm mạng cho thiết bị, không phải API proxy miễn phí để phân phối lại/bán dịch vụ. Việc phát hành sản phẩm thương mại hoặc vận hành dịch vụ cho nhiều người dùng cần kiểm tra điều khoản/gói tương ứng.

### Tải Telegram: công khai và tài khoản MTProto

Kênh/bài viết có xem trước công khai vẫn tải bằng `https://t.me/ten_kenh` hoặc `https://t.me/ten_kenh/123` mà không cần đăng nhập.

Để tải nhóm/kênh dạng `#-100...` hoặc `https://t.me/c/...`:

1. Mở tab **Tải IG / FB / X / TikTok / Telegram**, mở **Đăng nhập Telegram để tải nhóm/kênh riêng tư**.
2. Tạo ứng dụng Telegram của bạn tại [my.telegram.org/apps](https://my.telegram.org/apps), lấy **API ID** và **API hash**. Đây là thông tin ứng dụng Telegram, khác với mã đăng nhập và mật khẩu 2FA. Không gửi các giá trị này qua chat.
3. Nhập API ID, API hash, số điện thoại kèm mã quốc gia (ví dụ `+84...`), bấm **Gửi mã đăng nhập**. Nhập mã Telegram gửi, sau đó mật khẩu 2FA hoặc email/mã email nếu Telegram yêu cầu.
4. Khi hiện **Đã đăng nhập**, bật **Dùng tài khoản Telegram đã đăng nhập cho lượt tải này**. Bấm **Tải danh sách nhóm/kênh**, chọn nhóm để thêm link; hoặc dán link Telegram Web `https://web.telegram.org/a/#-100...`, ID `#-100...`, hoặc link bài viết `https://t.me/c/12345/678`.
5. Chọn thư mục, loại nội dung, giới hạn số file rồi bấm **Bắt đầu tải hàng loạt**. Có thể bật chuyển đổi X20 như các lượt tải khác.

Phiên đăng nhập và API hash chỉ nằm trong bộ nhớ của tiến trình app, không lưu vào file hay trình duyệt. Đóng app cần đăng nhập lại. **Đăng xuất / hủy đăng nhập** thu hồi phiên đăng nhập hiện tại trên Telegram khi có thể và xóa phiên khỏi app; có thể kiểm tra phiên **Player Toolkit** tại Telegram → Thiết bị. Mã/2FA được xóa khỏi ô nhập sau khi gửi, không ghi log. App không tạo tài khoản mới, không tự tham gia nhóm qua link mời và không tải nội dung được đánh dấu bảo vệ.

Chỉ tải được nhóm/kênh mà tài khoản có quyền đọc lịch sử. Tải mới nhất trước; giới hạn số file áp dụng cho loại nội dung đã chọn, `Không giới hạn` duyệt lịch sử đến hết. GIF Telegram lưu dạng MP4 được xử lý như video, GIF thật giữ `.gif`; sticker TGS/Lottie và tài liệu khác không nằm trong lượt tải ảnh/video.

Kết nối MTProto dùng thư viện npm `teleproto`, launcher Windows/Ubuntu tự cài khi thiếu. Không cần `cryptg` hay một codec MTProto riêng. Khi bật WARP/proxy, phiên đăng nhập và tải file đi qua proxy đã chọn (HTTP CONNECT/HTTPS/SOCKS5); không thử lại trực tiếp nếu proxy lỗi. Nếu đổi proxy sau đăng nhập, đăng xuất rồi đăng nhập lại với thiết lập mới. Bản đầu dùng đăng nhập bằng số điện thoại; chưa có đăng nhập QR hoặc giải CAPTCHA trong app.
