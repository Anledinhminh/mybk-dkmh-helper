# myBK ĐKMH Pro Helper v4.0 (HK262_D2 — 17 TC `IM1031`)

Script + Playwright launcher hỗ trợ đồng bộ giờ server myBK, giữ phiên CAS chống timeout, theo dõi sĩ số trực tiếp, hẹn giờ tự F5 mở khóa và đăng ký/đổi lớp tuần tự an toàn có rollback trên `https://mybk.hcmut.edu.vn/dkmh/`.

## Nâng cấp nổi bật ở v4.0
* **Shadow DOM Dynamic Island UI (3 trạng thái biến hình mượt bằng spring physics):**
  * **Island thu gọn (`Ctrl+K` / `Esc`):** Viên thuốc nhỏ gọn ở đáy màn hình hiện giờ server + đếm ngược, không che trang myBK.
  * **Dual-Pane Studio:** Hiện đầy đủ **Mã môn + Tên môn tiếng Việt**, thanh sĩ số đổi màu theo độ nóng, **Lưới TKB tuần kiểu Cron/Amie** có chế độ so sánh **Hiện tại ↔ Sau khi chạy** và **di chuột lên môn là block TKB tương ứng sáng nổi**.
  * **Live Activity "Flight Deck" + Sonner Toasts:** Khi bấm chạy, bảng tự gấp gọn thành thanh tiến độ mỏng để bạn nhìn rõ trang myBK thao tác trực tiếp phía sau; hiện thông báo gọn và nút `Dừng (Esc)` ngay tức thì.
  * Hỗ trợ chuyển **Obsidian Dark ↔ Ceramic Light**, bọc trọn trong Shadow DOM chống xung đột CSS với Bootstrap 3 của myBK, kèm **Inline Highlight (`Mục tiêu`)** trực tiếp trên dòng bảng của myBK.
* **Tạo gói lịch riêng & Chia sẻ JSON cho bạn bè:** Tạo gói mới ngay trong tab **Phiếu & Tạo mới** (tự học tên môn thật từ myBK cho mọi ngành) và **Copy / Nhập JSON** trong 1 click.
* **Lõi vận hành bền bỉ (từ v3):** Đồng bộ giờ Server myBK (`Date` header, re-sync lúc T-60s), giữ phiên CAS 4 phút/lần, đổi lớp 2 tầng + rollback xác thực tối đa 2 lượt, cửa sổ thử mở khóa 12 × 3s (36s), và chống đóng băng tab nền trong `launch.mjs`.

## Kế hoạch nạp sẵn (100% lớp `CC`, CS1)
* **Giữ nguyên:** `EE2035` (`CC03_CC07`)
* **Bước 1:** Đổi `EE2003` (`CC02_CC02` → `CC03_CC03`) để giải phóng T5 tiết 11–12
* **Bước 2:** Đăng ký mới **`IM1031` (`CC02`)** — nếu full tự động chuyển sang **`IM3001` (`CC01`)**
* **Bước 3:** Đổi `EE2039` (`CC03_CC05` → `CC02_CC03`) — nếu full tự động chuyển sang `CC02_CC04`
* **Bước 4:** Đổi `SP1033` (`CC10` → `CC01` nếu đã lấy `IM1031`, hoặc `CC02` nếu dùng `IM3001`)
* **Bước 5:** Đổi `EE2005` (`CC01_CC01` → `CC02_CC02`)

**Cơ chế an toàn:** Luôn kiểm tra lớp đích còn chỗ (`DK < Sĩ số`) **trước** khi hủy lớp cũ; nếu lớp đích đã full thì giữ nguyên lớp cũ, không làm mất chỗ.

## Cách dùng

### Cách 0 (Nhanh nhất — Clone về chạy 1 click!)
1. Cài [Node.js](https://nodejs.org/) (v18+), sau đó mở Terminal trong thư mục repo chạy 1 lần:
   ```bash
   npm install
   ```
2. Bấm đúp file **`Mo_myBK_Helper.bat`** (hoặc chạy `npm start`) — trình duyệt Chrome/Edge riêng sẽ tự mở sẵn trang ĐKMH với script đã nạp tự động (kể cả khi F5 cũng không bị mất bảng, không đụng profile Chrome cá nhân).
3. Tự đăng nhập tài khoản BK → bấm **`📂 Vào HK262_D2`** → bảng điều khiển **`⚡ myBK Pro v3`** tự nổi ở góc dưới phải và đồng bộ giờ server.
4. **Tùy chỉnh cho lịch riêng của bạn:** Bấm nút **`✏️`** ở từng bước để sửa nhóm lớp, hoặc dùng tab **`📋 Phiếu & Nhanh`** để tra cứu/đổi bất kỳ môn học nào (hoặc sửa trực tiếp mảng `BASE_PLANS` trong `mybk-dkmh-helper.user.js`).
5. **Trước 10:00:** Bấm **`🔍 Quét sĩ số`** để test thử. Tick **`⏰ Tự F5 mở khóa & chạy lúc 10:00:01`** để tự F5 mở khóa và chạy khi đến giờ G.

### Cách 1 (Tampermonkey)
1. Cài extension **Tampermonkey** trên Chrome/Edge.
2. Bấm icon Tampermonkey → **Create a new script** → xóa hết nội dung mẫu → dán toàn bộ file `mybk-dkmh-helper.user.js` → bấm **Ctrl+S** để lưu.
3. Mở `https://mybk.hcmut.edu.vn/dkmh/dangKyMonHocForm.action`, tự đăng nhập → vào đợt **HK262_D2** → **ĐĂNG KÝ/ HIỆU CHỈNH**.
4. Bảng điều khiển tự nổi ở góc dưới phải màn hình:
   * **Trước 10:00:** Bấm **`🔍 Kiểm tra chỗ`** để test thử (chỉ xem, 100% an toàn).
   * **Đúng 10:00:00:** Bấm **F5** (hoặc bấm lại vào `HK262_D2` → `ĐĂNG KÝ/ HIỆU CHỈNH` để mở khóa Phiếu đăng ký) → bấm **`🚀 Chạy đăng ký`**.

### Cách 2 (Không cần cài extension — DevTools Console)
1. Đăng nhập myBK → vào `HK262_D2` → `ĐĂNG KÝ/ HIỆU CHỈNH` (đúng 10:00 nhớ F5 vào lại trước để mở khóa phiếu).
2. Nhấn **F12** → chọn tab **Console**. *(Lần đầu dán code trên Chrome/Edge, nếu bị chặn hãy gõ `allow pasting` rồi nhấn Enter).*
3. Dán toàn bộ nội dung file `mybk-dkmh-helper.user.js` và nhấn **Enter** → bảng điều khiển hiện ra ở góc dưới phải → bấm **`🚀 Chạy đăng ký`**.
