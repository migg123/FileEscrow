## Demo từng bước trên Windows x64

### 1. Chuẩn bị lần đầu

Cài Node.js 24 LTS. Tạo hồ sơ trình duyệt Chrome hoặc Edge riêng cho lab và cài [MetaMask](https://metamask.io/download/). Mở biểu tượng mảnh ghép, ghim MetaMask, tạo ví thử nghiệm nếu chưa có. Chỉ dùng tài khoản thử nghiệm. Khóa ví Anvil được công khai, không chuyển tiền thật vào các địa chỉ này.

Trong VS Code, mở thư mục lab2.5, chọn Terminal → New Terminal. Chạy từng dòng trong PowerShell:

~~~powershell
node -v
npm.cmd ci
npm.cmd audit
npm.cmd run chain
~~~

Chờ dòng Listening on 127.0.0.1:8545. Để terminal này chạy. Cuộn lên tìm phần Private Keys. Dòng (0) là khóa Alice, dòng (1) là khóa Bob. Phần Available Accounts phía trên là địa chỉ công khai. Chỉ dán khóa vào cửa sổ nhập ví của MetaMask. Tránh chiếu phần khóa khi thuyết trình.

### 2. Chạy ứng dụng

Bấm dấu + trong khung Terminal để mở terminal 2 tại lab2.5. Chạy lần lượt:

~~~powershell
npm.cmd run deploy
npm.cmd run api
~~~

Khi thấy API http://127.0.0.1:3001, để terminal 2 chạy. Mở terminal 3, chạy:

~~~powershell
npm.cmd run web
~~~

Mở http://127.0.0.1:5173 trên trình duyệt đã cài ví. Giữ cả ba terminal chạy. Mở thêm terminal 4 để tạo tệp và điều khiển thời gian.

### 3. Chuẩn bị Alice và Bob

1. Bấm đầu cáo → bộ chọn tài khoản phía trên → thêm tài khoản hoặc ví → nhập tài khoản bằng khóa riêng (Private key). Dán khóa (0), bấm nhập, đổi tên Alice. Lặp lại với khóa (1), đặt tên Bob.
2. Chọn Alice, quay lại trang web, bấm **Kết nối MetaMask**. Chấp nhận thêm hoặc chuyển sang mạng Anvil. Nếu phải nhập thủ công, chọn thêm mạng tùy chỉnh, tên Anvil, RPC http://127.0.0.1:8545, Chain ID 31337, ký hiệu ETH, bỏ trống trình khám phá khối.
3. Kiểm tra Alice có địa chỉ bắt đầu 0xf39F và Bob bắt đầu 0x7099. Nếu giao diện vẫn hiện ví cũ, mở quản lý quyền kết nối trang trong MetaMask, cấp quyền cho tài khoản cần dùng, tải lại trang và kết nối lại. Khi đổi vai luôn kiểm tra địa chỉ trước khi xác nhận.
4. Bấm sao chép địa chỉ ví Bob. Địa chỉ mặc định là 0x70997970C51812dc3A010C7d01b50e0d17dc79C8. Chọn lại Alice.

### 4. Tạo tệp mẫu trong terminal 4

~~~powershell
$good = Join-Path $env:TEMP 'alice-demo.txt'
$bad = Join-Path $env:TEMP 'alice-sai.txt'
[IO.File]::WriteAllText($good,'Demo 123')
[IO.File]::WriteAllText($bad,'Demo 124')
$d = (Get-FileHash $good -Algorithm SHA256).Hash
$d
explorer.exe $env:TEMP
~~~

Sao chép 64 ký tự của $d. Đây là giá trị Bob biết trước. Khi cửa sổ chọn tệp xuất hiện, gõ %TEMP% vào thanh địa chỉ rồi Enter để thấy hai tệp.

### 5. Demo thành công

| Vai | Thao tác | Dấu hiệu đúng |
|---|---|---|
| Alice | Tạo đơn bán → nhập địa chỉ Bob, d, 0.1 ETH, 600 giây → Tạo đơn → xác nhận trong ví. | Ghi lại mã đơn hiển thị, ví dụ 1. |
| Bob | Đổi ví, kết nối lại → Tra cứu đơn → nhập mã → Tra cứu. Kiểm tra giá, ví và điền d vào ô SHA-256 Bob biết trước. Bấm Đặt 0.1 ETH → xác nhận. | Đang giữ tiền. Chưa có nút tải. |
| Alice | Đổi ví, kết nối, tra cứu lại cùng mã. Chọn alice-demo.txt → Nộp tệp để xác minh → ký thông điệp. | Đã thanh toán. Khoản có thể rút tăng 0.1 ETH. |
| Alice | Bấm Rút ETH và xác nhận giao dịch. | Khoản có thể rút về 0. Số dư ví tăng sau phí gas. |
| Bob | Đổi ví, kết nối, tra cứu lại → Tải tệp đã xác minh → ký thông điệp. | Trình duyệt lưu order-1.bin nếu mã đơn là 1. |

Để đối chiếu tệp, tại terminal 4 chạy lệnh dưới đây. Nếu mã đơn khác hoặc trình duyệt lưu nơi khác, sửa đường dẫn tương ứng. Kết quả mong đợi là True.

~~~powershell
(Get-FileHash "$env:USERPROFILE\Downloads\order-1.bin" -Algorithm SHA256).Hash -eq $d
~~~

### 6. Demo gian lận và hoàn tiền

Tạo đơn mới với cùng d và Bob đặt tiền như trên. Alice chọn alice-sai.txt rồi ký. Chỉ một byte khác làm API từ chối. Tra cứu lại để cho thấy tiền vẫn bị giữ. Bob chưa thể tải. Alice có thể nộp lại tệp đúng.

Tạo đơn thứ ba, thời hạn 60 giây. Sau khi Bob đặt tiền, Alice không nộp. Dừng riêng API ở terminal 2 bằng Ctrl+C. Tại terminal 4 chạy:

~~~powershell
Invoke-RestMethod http://127.0.0.1:8545 -Method Post -ContentType application/json -Body '{"jsonrpc":"2.0","id":1,"method":"evm_increaseTime","params":[61]}'
Invoke-RestMethod http://127.0.0.1:8545 -Method Post -ContentType application/json -Body '{"jsonrpc":"2.0","id":2,"method":"evm_mine","params":[]}'
~~~

Bob bấm Tra cứu lại → Hoàn tiền khi hết hạn → xác nhận. Trạng thái chuyển thành Đã hoàn tiền. Khởi động lại API bằng npm.cmd run api ở terminal 2. Hai lệnh tăng thời gian ảnh hưởng mọi đơn trên mạng demo nên thực hiện phần này cuối cùng.

### 7. Khi gặp lỗi

- Trang không mở được: kiểm tra URL ở terminal 3 và các terminal còn chạy.
- Ví báo thiếu ETH: đối chiếu mạng 31337 và địa chỉ ví nhập từ terminal 1. Bỏ qua số dư trên Ethereum Mainnet.
- Báo đã có hợp đồng: bỏ qua deploy trên phiên đang chạy và mở API. Nếu đã khởi động lại blockchain, triển khai lại trước khi bật API.
- Không có nút đúng vai: đổi ví, kết nối lại, nhập mã đơn rồi nhấn Tra cứu. Nếu chữ ký hết hạn, bấm lại thao tác và ký yêu cầu mới.
- Khi chỉ cần chứng minh các ca kiểm thử, chạy npm.cmd test trong terminal 4. Lệnh tạo mạng tách biệt ở cổng 18545 và tự dừng khi xong.

