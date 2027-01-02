# Lên season / version game mới

Code không gắn với số season. Những thứ đổi theo game nằm ở 4 chỗ:

| Chỗ | Có gì |
|---|---|
| `data/<version>/` | data sinh tự động, mỗi version 1 thư mục; build cũ vẫn mở bằng data cũ |
| `js/rules/<major.minor>.js` | hằng số (level, điểm Paragon, Crit, Vulnerable, chỉ số phụ…), rune, aspect / unique viết tay dùng chung, món không tính vào damage |
| `js/classes/<class>.js` | bảng `FX`, `PARTS`… riêng từng class |
| `data/formula/` | công thức (user sửa) |

`js/calc.js` chỉ là bộ máy tính, bình thường không phải sửa.

## Các bước

1. **Lấy datamine mới**: cập nhật `.cache/d4data` (git pull) và tải lại data maxroll vào `.cache/maxroll-data.min.json`. Xem số bản ở `.cache/d4data/buildVersion.txt`.
2. **Thêm số season** vào `seasonOf` trong `tools/build-data.go` (đã có `"3.4": 17`).
3. **Sinh data**: `go run tools/build-data.go`, `go run tools/build-mercs.go`, `go run tools/fetch-icons.go`. Bản mới thành mặc định trong `data/versions.js`, không xoá thư mục bản cũ.
4. **Bộ luật mới**: tạo `js/rules/3.4.js`, thêm thẻ script vào `index.html` ngay sau `js/rules/3.3.js`. Chỉ ghi chỗ khác bản trước:

   ```js
   window.P.defineRules('3.4', (P) => ({
     base: '3.3', season: 17,
     // maxParagon: …,
     // COMMON_FX: { 'Tên unique': (b, n) => [{ bucket: b, value: n[0], cond: null }] },
     // CLASS_FX: { rogue: { 'Tên aspect': (n) => [[n[0], 'crit']] } },   // ghi đè bảng FX của class, chỉ cho version này
   }));
   ```

   Nơi lấy Unique / Mythic (`SOURCES`): chạy `node tools/fetch-sources.js`, dán khối in ra vào file này.

   Chưa tạo file thì version mới dùng tạm bộ luật gần nhất phía dưới.
5. **Soát công thức**: `node tools/check-version.js 3.4.x.y 3.3.0.74415`. Sửa hết phần LỖI, rồi xem lần lượt các mục "Mới" và "Đổi mô tả". Hiệu ứng của class chỉ đổi con số thì không phải làm gì (số đọc từ mô tả).
6. **Hỏi user** mọi cơ chế mới không có trong `data/formula/` (không tự đoán), rồi ghi vào FORMULA.
7. **Test**: bộ test ghim số của 3.3, nên chạy cả hai: `D4_DATA=3.3.0.74415 npm test` phải qua hết như cũ; `npm test` với bản mới, chỗ nào lệch vì game đổi số thì cập nhật test.
8. Đổi `?v=` trong `index.html`, commit, push.

## Khi season kết thúc

- Cơ chế theo mùa (Horadric, Talisman…) tự ẩn nếu data mới không có.
- Rune / đồ của season cũ bị bỏ: thêm vào `removedIds` của bộ luật mới để build cũ mở lại không lỗi.
- Build đã lưu giữ `dataVersion`, mở lại thì nạp đúng data và bộ luật của season đó.
