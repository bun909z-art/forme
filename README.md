# Công cụ Solar Mai Sơn

Ứng dụng Node.js cho Tính Pin Lưu Trữ, Demo 3D và Thiết Kế Tủ Điện Solar.

## Chạy trên Windows

Mở PowerShell trong thư mục dự án với Node.js 18 trở lên.

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '3001'
$env:ADMIN_PASSWORD = 'mat-khau-admin-ban-tu-dat'
npm start
```

Đăng nhập bằng tài khoản `admin` và mật khẩu đặt ở lần chạy đầu tiên.

| Mục | Địa chỉ |
|---|---|
| Tính Pin Lưu Trữ | `http://127.0.0.1:3001/` hoặc `http://127.0.0.1:3001/tuvan` |
| Demo 3D | `http://127.0.0.1:3001/demo` |
| Thiết Kế Tủ Điện Solar | `http://127.0.0.1:3001/tu-dien-solar` |
| Quản trị | `http://127.0.0.1:3001/admin` |

Trong admin, **Tính Pin Lưu Trữ** chứa bố cục, thông số, biểu giá và hồ sơ báo giá. **Demo 3D** chứa công tắc bật hoặc tắt trang mô phỏng. Mô phỏng sử dụng các thiết bị mẫu tích hợp sẵn.

## Thiết Kế Tủ Điện Solar

Công cụ khảo sát một biến tần một pha hoặc ba pha với các MPPT độc lập có cùng cấu hình string. Nhánh pin DC là tùy chọn. Kết quả gồm kiểm tra Voc theo nhiệt độ, giới hạn MPPT, dòng AC/DC, tiết diện theo sụt áp, bảng dự trù và bố trí ray DIN. Tải DXF để mở sơ đồ nguyên lý và mặt tủ trong phần mềm CAD. Tải CSV để mở bảng vật tư.

Giá vật tư mặc định để trống. Trong admin, mục **Thiết Kế Tủ Điện Solar** quản lý mục tiêu sụt áp, hệ số dòng PV, số vị trí DIN, tên và giá vật tư. Khi khách bấm gửi, thông số và bản tính được lưu vào hồ sơ để kỹ thuật theo dõi, tải bản vẽ và ghi chú.

Bản vẽ ở mức sơ bộ. Kỹ sư cần kiểm tra datasheet đúng phiên bản, cáp theo điều kiện lắp, dòng ngắn mạch AC/DC, SPD, nối đất, phối hợp bảo vệ và bố trí nhiệt trước khi thi công. Trang công cụ có liên kết tài liệu nguồn và datasheet dùng trong bộ số mẫu.

Dữ liệu cấu hình, tài khoản, hồ sơ báo giá và phương án khách gửi được lưu trong thư mục `data/`.
