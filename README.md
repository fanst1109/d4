# D4 Planner

Planner build Diablo 4 chạy hoàn toàn trên trình duyệt: HTML/JS thuần, không có backend, không cần build step. Deploy lên GitHub Pages.

## Tính năng

- **Giao diện kiểu maxroll**: 1 trang cuộn gồm hero, thanh class, các section Equipment / Skills / Paragon / Stats, sidebar Contents / Stats / Profile.
- **Equipment**: paperdoll 11 ô (Rogue), mỗi món có 1 hình cố định theo loại item. Mỗi món là **Legendary** (base + aspect) hoặc **Mythic** (mọi unique, luôn ở bậc mythic, giá trị max). Dialog Select / Edit / Aspect tách riêng từng phần: Modifiers (4; ★ Greater +25%, ◆ Masterwork upgrade +50%; Mythic cũng sửa được), Tempering (1, luôn Greater, nhóm theo recipe), Transfiguration (1), Aspect / Unique Power, Sockets (gem hoặc Rune; condition + effect → runeword). Quality 0–25 (mặc định 25, +1%/điểm). Giá trị hiển thị = max × hệ số như maxroll 3.3 (vũ khí 2 tay ×2). Tooltip giống tooltip trong game. Thanh skill 6 ô.
- Không có trong datamine nên chưa làm: Horadric Aspect, Talisman, Runes, Specialization.
- **Skill Tree**: vẽ cây skill theo toạ độ trong game. Click trái +1 rank, click phải −1 rank. Cộng vào upgrade thì tự cộng skill chính; bỏ điểm cuối của skill thì trả lại luôn điểm upgrade. Có kiểm tra node nối nhau, nhóm chỉ được chọn 1, nhánh mở theo level. Passive (talent) ở panel bên phải.
- **Paragon**: ghép nhiều board qua gate, xoay board, gắn glyph (có hiện vùng bán kính), cộng điểm theo luật ô kề nhau.
- **Compare Build**: tải 2 file JSON (Export) để so sát thương, từng rổ nhân, chỉ số, đồ, skill, Paragon; chỉ hiện chỗ khác nhau.
- **Danh sách build**: bấm Lưu là build vào danh sách chung (chia theo class, API ở `server/d4-api`). Không cần đăng nhập: ai mở trang cũng xem, sửa và xoá được.
- **Điện thoại**: bố cục 1 cột; chạm node skill / Paragon để mở bảng cộng / bỏ điểm, 2 ngón để zoom, chạm giữ để xem tooltip.
- **Stats**: tổng stat từ mọi nguồn, chi tiết theo nguồn, và kết quả tính theo `data/formula/FORMULA.md`.
- **Variant**: mỗi build có nhiều variant (ví dụ leveling / endgame).

## Lưu build (không cần DB)

| Cách | Mô tả |
|------|-------|
| Link share | `#id=...`: build trong danh sách chung, luôn là bản lưu mới nhất. `#b=...`: link cố định, chứa cả build đã nén |
| Danh sách build | Lưu trên server chung và trong `localStorage` của trình duyệt (mất mạng vẫn lưu được). Build đang mở được tự lưu |
| Export / Import | File `.json` để backup hoặc chuyển sang máy khác |

Toàn bộ phần lưu trữ nằm trong `js/storage.js`. Sau này muốn thêm backend (Supabase...) thì chỉ cần thêm adapter ở file đó.

## Talisman

Nằm trong tab Equipment, giống maxroll: Horadric Seal ở giữa, 6 ô Charm xếp quanh.

- Seal quyết định số ô charm được mở: Legendary 5 ô, Mythic 6 ô.
- Charm gồm 3 loại: Set (bộ 5 món, bonus kích hoạt ở 2 / 3 / 5 món), Unique và Mythic. Mỗi charm có 2 dòng random.
- Power và bonus set có `[x]` được cộng vào `charm_mult_list` (FORMULA §1). Dòng "+N to … Skills" cộng vào skill rank.

## Công thức tính

Nguồn chuẩn là **`data/formula/FORMULA.md`** (Season 16 · 3.3.0), cơ chế riêng từng class ở `data/formula/FORMULA-<class>.md`. Bạn sửa file đó, Claude cập nhật `js/calc.js` theo:

- `formula(inp)`: §3–§5 nguyên văn, tên biến giống hệt file. Test bằng ví dụ §8 (`npm test`).
- `collect(v)`: §6, gom nguồn vào đúng các list:
  - dòng gear / temper / transfig, theo text: `+X% …` → `dmg_add_list`; `x…% Critical Strike / Vulnerable / Damage Over Time / All / <Element> Damage Multiplier` → 4 rổ `gear_*_mult_list`; Attack Speed → bucket 1; Dexterity → main stat; `+Weapon Damage` → min/max vũ khí.
  - aspect `[x]` → `aspect_mult_list`, nhân ×2 trên vũ khí 2 tay và ×1.5 trên Amulet.
  - unique power `[x]` → `unique_mult_list`.
  - gem `[x]` → `gear_elem_mult_list`.
  - node paragon: thường / magic / rare vào additive; node Legendary `[x]` → `paragon_mult_list`.
  - glyph: phần "mỗi 5 stat trong bán kính" (Manhattan, bán kính 5) vào additive; phần `[x]` → `glyph_mult_list`.
- `classifyLine` / `classifyPower`: đọc text để biết dòng nào vào rổ nào và đi kèm điều kiện gì (Close, Vulnerable, tên skill, tag skill, loại damage…). Điều kiện chưa rõ thì mặc định tắt; bật / tắt từng nguồn ở mục Stats.
- `weaponOf`: sát thương vũ khí = min = `(base − delta) × (1 + quality/100)`, max = min + `2 × delta`, chỉ làm tròn ở kết quả. Như trong game: Bow 3,140–4,396, Dagger / Wand / Focus 1,440–2,015 (maxroll làm tròn sớm nên ra 2,016).
- skill: `base_skill_pct` lấy từ "N% damage" trong mô tả skill (nếu đã chọn nâng cấp "deals N% damage" thì lấy số đó). `skill_rank` = điểm đã cộng + dòng "+N to …". Cả hai đều nhập đè được.

## Data game

`data/<class>.js` được sinh tự động từ datamine [DiabloTools/d4data](https://github.com/DiabloTools/d4data), chỉ lấy **giá trị max**:

```bash
go run tools/build-data.go            # tự sparse-clone d4data vào .cache/ nếu chưa có
```

Schema xem ở `tools/DATA-SCHEMA.md`. **Không sửa tay** `data/*.js`.

### Icon

```bash
go run tools/fetch-icons.go           # tải icon còn thiếu vào assets/icons/ + ghi manifest.js
```

Icon (`assets/icons/<hash>.webp`) là hình của game, tải từ CDN của maxroll theo hash icon trong data. Script cũng tải file data của maxroll vào `.cache/` để bổ sung hash icon cho những unique mà datamine không có. Sau đó chạy lại `build-data.go` rồi `fetch-icons.go`. UI chỉ tải icon có trong `manifest.js`, thiếu icon nào thì hiện placeholder chữ cái.

```bash
go run tools/fetch-ui.go              # tải khung / nền / font giao diện vào assets/ui/ và assets/fonts/
```

`fetch-ui.go` tải hình giao diện (khung tooltip, khung ô trang bị, nền cây skill, board paragon…) và font của game từ CDN của maxroll.

> Bản quyền hình icon, hình giao diện và font thuộc Blizzard. Repo public thì cân nhắc trước khi commit `assets/icons/`, `assets/ui/`, `assets/fonts/`.

## Cấu trúc

```
index.html          entry
css/app.css         giao diện
js/util.js          helper DOM, modal, tooltip, pan/zoom
js/state.js         cấu trúc build + variant
js/storage.js       link / localStorage / JSON
js/rules/           hằng số + hiệu ứng viết tay theo version game (3.3.js…)
js/calc.js          bộ máy tính (theo FORMULA.md)
js/gear.js          section Equipment (paperdoll, tooltip item, dialog sửa item)
js/skilltree.js     section Skills
js/paragon.js       section Paragon
js/stats.js         sidebar Stats / Calculations + section Damage Modifiers
js/app.js           khung trang, sidebar, khởi động
data/versions.js    danh sách version data (sinh tự động)
data/formula/       công thức: FORMULA.md (chung) + FORMULA-<class>.md (riêng từng class)
data/<version>/     data game theo version: rogue.js + version.json (sinh tự động)
js/loader.js        nạp data theo version (?data=… / bản đã chọn / mặc định)
tools/build-data.go script trích data
tools/fetch-icons.go script tải icon
tools/fetch-ui.go   script tải hình giao diện + font
tools/check-version.js soát công thức với data, so 2 version
tools/UPGRADE.md    các bước lên season / version mới
tests/validate.js   test Playwright
```

## Test

```bash
npm install     # chỉ cài playwright-core cho test
D4_URL=http://localhost:3000/ npm test   # URL trang đang chạy; ảnh chụp lưu ở .cache/screenshots/
```

## Chạy local

Mở thẳng `index.html` (chạy được với `file://`), hoặc chạy qua một web server tĩnh bất kỳ, ví dụ `npx serve .`.
