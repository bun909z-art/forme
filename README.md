# Mã nguồn Tư vấn pin Hybrid và Demo 3D

Bản trích từ Mai Sơn Solar, gồm phần khách, phần Admin và các mô-đun web dùng chung để chạy độc lập. Mã nguồn được giữ theo đường dẫn gốc để có thể đối chiếu và tích hợp lại.

## Chạy trên Windows

Mở PowerShell trong thư mục này với Node.js 18 trở lên, rồi chạy các lệnh sau.

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '3001'
$env:ADMIN_PASSWORD = 'mat-khau-admin-ban-tu-dat'
npm start
```

Đăng nhập **Admin** bằng `admin` và mật khẩu vừa đặt khi chạy lần đầu. Máy chủ tự tạo dữ liệu mẫu và tệp tài khoản riêng cho bản trích. Dự án dùng các mô-đun có sẵn của Node.js.

| Mục | Địa chỉ |
|---|---|
| Tư vấn pin và yêu cầu báo giá | `http://127.0.0.1:3001/tuvan` |
| Thiết kế mái, bố trí tấm pin và Demo 3D | `http://127.0.0.1:3001/demo` |
| Bố cục, biểu giá, khách hàng, kho thiết bị và bật/tắt Demo | `http://127.0.0.1:3001/admin` |

## Tệp chính

| Phần | Tệp |
|---|---|
| Trang Tư vấn | `public/index.html`, `public/js/app.js`, `public/js/calculator.js`, `public/css/calculator.css` |
| Demo 3D | `public/demo.html`, `public/css/solar-demo.css`, `public/js/solar-demo.js`, `public/js/solar-model.js`, `public/js/solar-scene.js`, `public/js/solar-roof.js`, `public/js/solar-roof-planner.js` |
| Giao diện và quản lý Admin | `public/admin.html`, `public/js/admin.js`, `public/css/admin.css`, `public/css/admin-workspace.css` |
| API, lưu báo giá và cập nhật trực tiếp | `server.js`, `routes/public-api.js`, các route Admin, `lib/leads.js`, `lib/store.js`, `lib/live-updates.js`, `public/js/live-updates.js` |
| Phụ thuộc dùng chung | Điều hướng, chủ đề, logo, liên hệ, kho sản phẩm và tin tức dùng bởi các trang hoặc menu Admin hiện tại |

Trong Admin, **Bố cục & tiêu đề** và **Thông số & biểu giá** điều khiển phần Tư vấn. Hồ sơ báo giá nằm ở **Khách hàng**. Thiết bị của Demo lấy từ **Kho sản phẩm**. Công tắc Demo nằm ở **Sao lưu & bảo trì**. Các cấu hình dùng chung như **Thương hiệu** và **Chân trang** tiếp tục được áp dụng trên trang khách.

Thư mục `data/` chỉ chứa cấu hình mẫu. Thông tin tài khoản, khách hàng, tệp tải lên và thiết lập kết nối của hệ thống đang chạy được quản lý riêng. Bản trích chỉ gồm phần web.
