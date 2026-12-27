# FileEscrow · Mua bán tệp số bằng ETH

Alice bán một tệp cho Bob trên Ethereum cục bộ. Bob biết trước SHA-256 của tệp và chỉ đặt tiền sau khi đối chiếu giá trị này. Dịch vụ xác minh tin cậy giữ tệp, kiểm tra nội dung rồi yêu cầu hợp đồng ghi có cho Alice. Bob dùng đúng ví đã ký quỹ để nhận bản đã kiểm tra.

## Chạy trên Windows

Cần Node.js 24 LTS, npm và MetaMask. Chạy các lệnh từ thư mục `lab2.5`. Trong PowerShell, dùng `npm.cmd` nếu máy chặn script `npm.ps1`. Cài thư viện một lần:

```powershell
npm.cmd ci
```

| Terminal | Lệnh | Kết quả |
|---|---|---|
| 1 | `npm.cmd run chain` | Giữ terminal mở. RPC tại `http://127.0.0.1:8545`, chain ID 31337. |
| 2 | `npm.cmd run deploy` | Chạy một lần sau khi node sẵn sàng. Biên dịch bằng solc đã cài, triển khai hợp đồng và cấp ETH thử nghiệm cho ví xác minh mới. |
| 2 | `npm.cmd run api` | Giữ terminal mở. API lắng nghe cổng 3001. |
| 3 | `npm.cmd run web` | Mở [giao diện giao dịch](http://127.0.0.1:5173). Vite chuyển tiếp `/api` đến dịch vụ. |

Trong MetaMask, nhập hai tài khoản thử nghiệm bằng khóa do Anvil in ở terminal 1. Đặt tên tài khoản số 0 là Alice, tài khoản số 1 là Bob. Chọn **Kết nối MetaMask** trên giao diện và chấp nhận mạng Anvil nếu được hỏi. Mỗi lần đổi người thao tác, chọn tài khoản tương ứng trong MetaMask, kết nối lại rồi tra cứu mã đơn. Nếu MetaMask chỉ kết nối một tài khoản với trang, cấp quyền cho cả hai trong phần quản lý kết nối.

Dừng từng tiến trình bằng Ctrl+C. Khởi động lại API trên cùng phiên chain giữ nguyên đơn và tệp. Khởi động lại Anvil sẽ tạo blockchain trống. Khi đó hãy dừng API cũ, chạy lại deploy và khởi động lại API. Bản lưu và khóa của mỗi phiên nằm riêng trong `.runtime/<địa chỉ verifier>/`. Chỉ chạy **một** API cho mỗi phiên.

## Demo với ba đơn hàng

Tạo dữ liệu thử ở ngoài thư mục web. Thực hiện trên máy đóng vai Alice và chỉ chuyển chuỗi SHA-256 cho Bob:

```powershell
$sample = Join-Path $env:TEMP 'alice-demo.txt'
[IO.File]::WriteAllText($sample, 'Du lieu demo FileEscrow')
(Get-FileHash -Algorithm SHA256 $sample).Hash
```

1. **Đơn thành công.** Alice tạo đơn với địa chỉ Bob, chuỗi băm vừa tính, giá 0.1 ETH và thời hạn 600 giây. Ghi lại mã đơn. Bob tra cứu, đối chiếu ví Alice, giá, thời hạn và nhập chuỗi băm đã biết rồi đặt ETH. Alice tra cứu lại, chọn đúng tệp và nộp. Khi giao diện xác nhận, Bob tra cứu lại, tải tệp và đối chiếu bằng `Get-FileHash`. Tệp tải về mang tên `order-<id>.bin` và giữ nguyên byte gốc. Alice bấm **Rút ETH**. Phí gas làm số dư ví thực nhận thay đổi.
2. **Đơn có tệp sai.** Tạo và đặt tiền cho đơn mới dùng cùng chuỗi băm. Alice tải một tệp khác lên. API báo SHA-256 không khớp. Tra cứu lại để thấy tiền vẫn bị giữ. Nộp đúng bản gốc trong hạn để hoàn tất.
3. **Đơn hết hạn.** Tạo đơn mới với thời hạn 30 giây rồi đặt tiền. Dừng API trước khi Alice nộp tệp. Sau thời hạn, Bob tra cứu và chọn **Hoàn tiền khi hết hạn**. Ví Bob liên hệ trực tiếp với hợp đồng. Đơn chuyển sang trạng thái đã hoàn tiền, Bob nhận lại toàn bộ tiền gốc và trả phí gas.

Anvil cục bộ khai thác khối khi có giao dịch. Nếu cần đưa thời gian blockchain tiến lên ngay khi demo, chạy hai lệnh sau trong PowerShell. Chúng chỉ dành cho mạng thử nghiệm riêng:

```powershell
Invoke-RestMethod http://127.0.0.1:8545 -Method Post -ContentType application/json -Body '{"jsonrpc":"2.0","id":1,"method":"evm_increaseTime","params":[601]}'
Invoke-RestMethod http://127.0.0.1:8545 -Method Post -ContentType application/json -Body '{"jsonrpc":"2.0","id":2,"method":"evm_mine","params":[]}'
```

## Kiểm thử

```powershell
npm.cmd test
npm.cmd run build
```

Bộ test tạo mạng Anvil riêng, triển khai hợp đồng thật, gọi HTTP vào Express và dùng SQLite trong thư mục tạm. Có thể chạy trong khi đang demo. Các ca trong `tests/system.test.ts` kiểm tra số dư ETH sau phí gas, nội dung nhị phân, quyền theo ví, chữ ký dùng lại, chữ ký hết hạn, nộp sai rồi sửa, hoàn tiền tại đúng deadline và khôi phục dịch vụ qua lần mở lại cơ sở dữ liệu. Lệnh build kiểm tra kiểu TypeScript và đóng gói giao diện.

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `contracts/FileEscrow.sol` | Điều khoản từng đơn, bốn trạng thái, quyền thanh toán và hoàn tiền. |
| `scripts/` | Biên dịch Solidity và triển khai lên node cục bộ. |
| `server/app.ts` | API ký thử thách, nộp và tải tệp, hàng đợi xác nhận giao dịch. |
| `server/store.ts` | SQLite lưu thử thách và nội dung nhị phân trong kho riêng. |
| `server/main.ts` | Ghép nối hợp đồng, ví xác minh, cơ sở dữ liệu và tiến trình khôi phục. |
| `web/src/` | Giao diện React tiếng Việt và kết nối ví. |
| `tests/` | Kịch bản tích hợp chạy tự động. |
| `docs/` | Báo cáo PDF và bản HTML có thể chỉnh sửa, in lại. |

**Phạm vi tin cậy.** Đây là lab dùng ETH thử nghiệm, mỗi tệp tối đa 16 MiB. Dịch vụ đọc được nội dung và có quyền xác nhận thanh toán. Phải tin người vận hành dịch vụ, người quản trị node và máy lưu khóa. Anvil có tài khoản mở khóa và RPC quản trị dành cho mô phỏng. Chỉ dùng trên localhost với ví thử nghiệm. Khi đóng gói bài nộp, dùng mã nguồn, package-lock, README và docs. Loại `.runtime`, `node_modules`, `web/public/deployment.json` và `web/dist` khỏi gói nộp.

