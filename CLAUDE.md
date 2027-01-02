# CLAUDE.md

Build planner Diablo 4 (Rogue, patch 3.3.0). HTML/JS thuần, không build, deploy GitHub Pages.

## Luật bắt buộc

1. **Giao diện phải Y NHƯ maxroll** (https://maxroll.gg/d4/planner/ld12qt02).
   - Trước khi làm hay sửa một phần UI, mở trang maxroll bằng Playwright, chụp màn hình và đọc DOM / CSS / JS của họ. Sau đó dựng lại đúng cấu trúc, class, sprite và vị trí.
   - Không tự thiết kế lại. Chỉ được làm khác maxroll khi user yêu cầu.
   - Ảnh UI và font lấy từ CDN maxroll qua `tools/fetch-ui.go`, icon game qua `tools/fetch-icons.go`.
2. **Số liệu khớp game / maxroll.**
   - Data lấy từ datamine d4data 3.3.0.74415 (`tools/build-data.go`). Mọi giá trị lấy MAX, trừ khi user tự nhập số cho dòng Modifier của đồ Legendary hoặc dòng Transfiguration của mọi món, kể cả Mythic (`Line.roll`, trong khoảng `min` – MAX của affix; dòng Greater, Tempering và Modifier của Mythic luôn MAX).
   - Chỉ có đồ Legendary và Mythic, không có Rare. Unique luôn tính ở bậc Mythic (power ×1.3).
   - Paragon tối đa **346** điểm (không phải 328).
   - Đối chiếu với tooltip maxroll trước khi báo là xong.
3. **Công thức damage theo `data/formula/FORMULA.md`.**
   - Mọi file công thức nằm trong `data/formula/`, không để ở thư mục gốc.
   - `FORMULA.md` là nguồn chính, user tự viết. Khi file đổi thì cập nhật `js/calc.js` theo.
   - `FORMULA.md` chỉ ghi công thức chung cho mọi class. Cơ chế riêng của 1 class ghi ở `data/formula/FORMULA-<class>.md` (vd `FORMULA-rogue.md`).
   - Luật chung user đã chốt (aspect 2H / Amulet, thứ tự Multiplicative, icon skill theo Upgrade…) có bảng "Tra nhanh luật chung" ở đầu `FORMULA.md`. Chốt thêm luật mới thì ghi vào đó.
   - Mục có `TODO:` thì hỏi user, không tự đoán.
   - Thấy FORMULA lệch với game / maxroll thì báo user, không tự sửa.
4. **Validate bằng Playwright và có ảnh.**
   - Chạy `D4_URL=<url local> npm test` (tests/validate.js). Ảnh lưu ở `.cache/screenshots/`. Cho nhanh: chạy song song 3 phần `D4_PART=main`, `D4_PART=ui-update`, `D4_PART=cloud` (không đặt = chạy hết), cả 3 phải PASS.
   - Chức năng mới phải có check trong test. Báo kết quả kèm ảnh.
5. **Không lộ thông tin công ty / máy.**
   - Không ghi đường dẫn local, URL local cụ thể, email hay tên công ty vào file được commit.
   - Trước khi commit, chạy `git grep` để kiểm tra.
   - `update.txt` (ghi chú của user) và `update.md` (đề xuất của Claude) là file riêng, không đưa vào git.
6. **Git:** luôn làm việc trên `main` và push thẳng lên `main`.
   - Không tạo branch mới, không mở pull request.
   - Làm xong và test qua thì tự commit rồi push, không cần hỏi lại.
   - Trước khi làm: `git pull --ff-only origin main`. Không force-push.

## Cấu trúc

- `index.html`: tải `css/*.css`, `data/versions.js` + `js/loader.js` (nạp `data/<version>/<class>.js`), `js/*.js`. Có tham số `?v=` để phá cache: đổi số này mỗi khi sửa JS / CSS.
- Data theo version: `go run tools/build-data.go` ghi `data/<gameVersion>/rogue.js` + `version.json` và sinh lại `data/versions.js` (bản mới nhất là mặc định). Season mới: thêm dòng `seasonOf` trong build-data (hoặc `-season N`). Build lưu `dataVersion`; mở build của version khác thì tự nạp đúng data. Code không kiểm tra số season: cơ chế theo mùa (Horadric, Talisman…) bật theo việc data có hay không. Các bước lên version: `tools/UPGRADE.md`.
- `data/formula/`: `FORMULA.md` (chung) + `FORMULA-<class>.md` (riêng từng class). User sửa, không sinh tự động.
- `js/`:
  - `state.js`: build trong localStorage và link share.
  - `app.js`: layout, các tab Equipment / Skills / Paragon / Mercenary, mục Stats.
  - `gear.js`: paperdoll, khối Runes, dialog item, tooltip.
  - `talisman.js`: seal + charm.
  - `skilltree.js`: cây skill theo DOM của maxroll (`.d4t-TreeGraph`).
  - `paragon.js`: board, glyph, gắn / xoay board.
  - `mercenary.js`: Mercenary như maxroll (Hired + cây 4 điểm, Reinforcement + skill + điều kiện gọi); bảng `FX` = buff cho nhân vật vào `calc.js`. Data: `go run tools/build-mercs.go` (từ data maxroll) rồi `fetch-icons.go`.
  - `classes/<class>.js`: phần riêng từng class (base stat, main stat, resource, tag, slot, chọn vũ khí, Imbuement). Cách thêm class: `js/classes/README.md`. Không viết cơ chế riêng của 1 class vào `calc.js`.
  - `classes/kit.js`: khung bảng (FX, PARTS, điều kiện…) cho các class khai báo bằng `P.kit.define`.
  - `mechanic.js`: cơ chế riêng dưới Talisman như maxroll (Specialization, Enchantments, Spirit Boons, Book of the Dead, Spirit Hall, Oath, Soul Shards), lưu ở `variant.mechanic`.
  - `goto.js`: nút ↗ cuối dòng Damage Modifiers và Calculations, đi tới gốc của bonus (theo `key` của nguồn).
  - `storage.js`: lưu build trong trình duyệt, link share, Export / Import. Mở lại trang / quay lại tab: lấy bản mới nhất trên server; bản sửa dở cất vào draft. `cloud.js`: danh sách build chung, không cần mã, qua API riêng `server/d4-api` (PHP + MySQL; mật khẩu DB chỉ nằm trên server). Test luôn dùng máy chủ giả `tests/cloud.js`, không ghi vào server thật.
  - `stats.js` (tiếp): section Damage Reduction Modifiers dưới cùng (`drSection`): tổng Damage Reduction, Stack Resolve (chỉ nằm ở đây, không ở Damage Modifiers / Calculations), Armor, từng nguồn, kháng từng hệ.
  - `note.js`: section Ghi chú trên Calculations, mặc định đóng; chữ lưu ở `variant.note` (đi theo build). Chỉ ghi combo, skill nào gây trạng thái gì, stack nào cần cho món nào; không ghi số sát thương.
  - `compare.js`: tab Compare Build, so 2 build chọn trong Danh sách build (cùng class) hoặc từ file JSON; đọc số bằng chính các hàm của trang, chạy trên bản sao (`within`).
  - `util.js`: helper chung; phần cảm ứng (`P.isTouch`, `P.sheet` = bảng node dưới đáy, `P.pinch` = zoom 2 ngón). Bố cục điện thoại ở cuối `css/app.css`.
  - `rules/<major.minor>.js`: mọi thứ đổi theo version game và dùng chung mọi class (hằng số, rune, aspect / unique viết tay, `NOTES` = món không tính vào damage kèm lý do, `SOURCES` = nơi lấy Unique / Mythic, lấy lại bằng `node tools/fetch-sources.js`). Bản mới ghi `base` và chỉ ghi chỗ khác. Không viết hằng số theo version vào `calc.js`.
  - `calc.js`: bộ máy tính chung theo FORMULA.md.
  - `stats.js`: card Stats ở sidebar như maxroll (hover hiện nguồn); section Calculations dưới card Equipment (toàn bộ phần tính damage của từng skill, bật tắt nguồn); section Damage Modifiers ngay dưới Calculations (bảng Multiplier → Additive → Multiplicative với cột Hit / từng phần Overtime, checkbox từng nguồn; chỉ hiện thông số, không hiện damage); `P.dmgNow` / `P.dmgDiff` / `P.whatIfTip` / chip % sát thương sau mỗi lần sửa, báo theo từng rổ (Weapon, Skill point, Dex, Multiplier, Additive, Multiplicative, Vulnerable, Potency…) của skill đang tính.
- `css/app.css` là CSS chung. `css/skilltree.css` là CSS cây skill chép từ maxroll.
- Font: tooltip kiểu game (`.gtip`) viết tiếng Việt bằng DiabloSerif; chữ Việt còn thiếu nằm ở `assets/fonts/DiabloSerif*-vi.woff2`, sinh bằng `python tools/build-vi-font.py`.
- `tools/`: các script Go sinh data và tải asset (chạy `gofmt` trước khi xong). `tools/DATA-SCHEMA.md` mô tả cấu trúc data. `node tools/check-version.js [mới] [cũ]` soát công thức viết tay với data (chạy trong test).
- Lấy build top Tower: `node tools/tower-build.js list <class> [skill]` xem bảng xếp hạng (helltides.com), rồi `get <class> <run id> <build mẫu.json> <file ra.json>` ra file Import được. Nguồn không có rank skill, lính đánh thuê, Technique: rank chia theo thứ tự ưu tiên trong script, phần còn lại lấy từ build mẫu. Mới kiểm với Barbarian. Tên build: `<Skill> <Class> - Top 1 Tower <tier> (<người chơi>)`.
- `.cache/` (không commit): datamine, data và JS maxroll, ảnh chụp test.

## Khi user bảo "update"

- Đọc cả `update.txt` (việc user giao) và `update.md` (đề xuất của Claude, mục nào user đánh dấu `[x]` thì làm).
- Làm xong thì cập nhật `update.md`: bỏ mục đã xong, thêm đề xuất mới. Không sửa `update.txt`.

## Giao tiếp

User viết tiếng Việt, xưng "tao" và gọi Claude là "mày". Claude luôn xưng "tôi" và gọi user là "bạn".
