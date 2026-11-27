# Tính Pin Lưu Trữ và Demo 3D

Ứng dụng Node.js phục vụ hai công cụ của Mai Sơn Solar.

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
| Quản trị | `http://127.0.0.1:3001/admin` |

Trong admin, **Tính Pin Lưu Trữ** chứa bố cục, thông số, biểu giá và hồ sơ báo giá. **Demo 3D** chứa công tắc bật hoặc tắt trang mô phỏng. Mô phỏng sử dụng các thiết bị mẫu tích hợp sẵn.

Dữ liệu cấu hình, tài khoản và hồ sơ báo giá được lưu trong thư mục `data/`.
