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

Trong admin, **Tính Pin Lưu Trữ** chứa bố cục, thông số, biểu giá và hồ sơ báo giá. **Demo 3D** chứa công tắc bật hoặc tắt trang mô phỏng.

Trong **Demo 3D**, điền công suất và số pha của biến tần chính, cùng công suất mỗi tấm pin. Tên thiết bị có thể để trống. Tổng dung lượng lưu trữ bằng dung lượng mỗi bộ nhân với số bộ pin. Nhập 0 bộ cho hệ thống không dùng pin lưu trữ. Kích thước tấm pin được dùng để xếp tấm trên mái. Voc, Vmp, Isc và Imp có thể lưu cùng dự án để nhập vào tủ điện. Danh sách khu vực bao gồm 34 tỉnh, thành và dùng vĩ độ đại diện cho mô phỏng.

Bấm **Thông số biến tần và nhập datasheet** để lưu thông số chi tiết. Có thể nhập tay, tải PDF hoặc TXT, hoặc dán bảng thông số. Khi tài liệu có nhiều model, chọn đúng model và đối chiếu các ô tự điền trước khi lưu. PDF được đọc trên trình duyệt. Với PDF scan, dùng bản đã OCR hoặc nhập tay. Mẫu riêng được lưu trên trình duyệt và đi kèm tệp JSON của dự án sử dụng mẫu.

## Thiết Kế Tủ Điện Solar

Công cụ khảo sát một biến tần một pha hoặc ba pha với các MPPT độc lập. Có thể nhập số tấm riêng cho từng MPPT khi mỗi MPPT đi một string. Có thể bổ sung pin DC và ATS chuyển hở EVN–BACKUP/EPS cho tải ưu tiên. Sơ đồ ATS tự đổi giữa 2P (L, N) và 4P (L1, L2, L3, N). Kết quả gồm kiểm tra Voc theo nhiệt độ, giới hạn MPPT, dòng AC/DC, tiết diện theo sụt áp, bảng dự trù và bố trí ray DIN. Trong mô hình 3D, kéo thiết bị trên ray DIN đúng nhóm, xoay tủ, chỉnh điểm dẫn dây và thử chuyển tải qua I, 0, II. Bản nháp tính toán và bố trí gần nhất tự lưu trên trình duyệt. Tải DXF để mở sơ đồ nguyên lý, mặt tủ và tuyến dây đã chỉnh trong phần mềm CAD. Tải CSV để mở bảng vật tư.

Trong **Demo 3D**, đặt tên rồi bấm **Lưu dự án** để mở lại trên cùng trình duyệt, hoặc tải JSON để chuyển máy. Chọn **Thiết kế tủ cho dự án**, chọn một biến tần và áp dụng cấu hình. Tủ nhận số tấm theo từng string, công suất DC/AC từ thông số đã lưu và đồ thị PV theo giờ. Nhập các thông số datasheet còn thiếu rồi tính lại. Đổi giờ tại **Mô phỏng** để xem PV của biến tần đã chọn.

Trong **Bố trí thiết bị**, chọn linh kiện và mở **Thông số linh kiện** để nhập model, dòng, điện áp định mức và khả năng cắt. Các giới hạn đã nhập được dùng cho nhánh bảo vệ tương ứng trong mô phỏng và xuất cùng CSV. Linh kiện bổ sung vẫn có thể lưu thông số và bố trí.

Bàn thiết kế mở ở mặt đứng với ảnh minh họa linh kiện và cổng kết nối logic. Thư viện gồm linh kiện theo phương án, MCB, MCCB, RCBO, RCCB, contactor, rơ-le và thiết bị phụ. Kéo thẻ đến một vị trí trống trên mặt tủ hoặc bật **Bám ray khi thả**. Trong **Chỉnh ray DIN**, kéo tay nắm hoặc nhập X/Y để đổi vị trí ray theo milimét. Thiết bị bám ray đi cùng ray, thiết bị đặt tự do giữ nguyên tọa độ. Ở chế độ **Đi dây**, chạm ảnh để lọc tuyến của thiết bị hoặc chọn tuyến và lõi, kéo giữa hai cổng hoặc dùng nút Nối/Tháo. Có thể hoàn tác và làm lại các thay đổi trong phiên chỉnh sửa. Bản DXF và bảng vật tư có các linh kiện bổ sung đã đặt, còn mô phỏng điện dùng các tuyến trong phương án tính toán.

Trong **Đi dây tự do**, kéo giữa hai cổng hoặc chạm cổng đầu, đặt các điểm uốn và chọn cổng cuối. Có thể nối cổng trên các linh kiện bổ sung và chọn màu cho từng dây. Chọn dây đã vẽ để chèn, kéo điểm uốn hoặc xóa dây. Các tuyến này được lưu trong bản nháp, hồ sơ admin và các lớp `WIRE_*` của DXF; trạng thái mô phỏng vẫn lấy từ các tuyến của phương án tính toán.

**Tự động đi dây** xếp tuyến vuông góc, ưu tiên ít góc uốn và hạn chế đi chồng lên tuyến trước. Công cụ dùng các kết nối trong phương án và dây tự do đã chọn đầu nối. Linh kiện bổ sung cần chọn đầu nối trước. Dùng **Xem tuyến dây** để tìm cặp thiết bị, xem màu các lõi và làm nổi từng tuyến. Các tuyến tìm được lưu cùng hồ sơ và xuất DXF theo lớp màu.

Chế độ **Mô phỏng** cho bật/tắt nguồn và CB, quan sát tuyến có điện, trạng thái tải và cảnh báo hở tuyến. ATS có thao tác tay hoặc tự chuyển qua vị trí 0 theo trạng thái hai nguồn. Số đo tải dùng thông số đã khai báo và mô hình trạng thái của tủ Solar.

Giá vật tư mặc định để trống. Trong admin, mục **Thiết Kế Tủ Điện Solar** quản lý mục tiêu sụt áp, hệ số dòng PV, số vị trí DIN, tên và giá vật tư. Khi khách bấm gửi, thông số, bản tính và bố trí thiết bị, tuyến dây được lưu vào hồ sơ để kỹ thuật theo dõi, tải bản vẽ và ghi chú.

Bản vẽ ở mức sơ bộ. Kỹ sư cần kiểm tra datasheet đúng phiên bản, cáp theo điều kiện lắp, dòng ngắn mạch AC/DC, SPD, nối đất, phối hợp bảo vệ, cấu hình trung tính ATS, bảo vệ nhánh EPS và bố trí nhiệt trước khi thi công. Trang công cụ có liên kết tài liệu nguồn và datasheet dùng trong bộ số mẫu.

Dữ liệu cấu hình, tài khoản, hồ sơ báo giá và phương án khách gửi được lưu trong thư mục `data/`.
