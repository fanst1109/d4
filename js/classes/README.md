# Mỗi class 1 file

`js/calc.js` chỉ giữ công thức chung, thứ đổi theo version game nằm ở `js/rules/`. Thứ gì chỉ 1 class có thì nằm ở `js/classes/<class>.js`, công thức ghi ở `data/formula/FORMULA-<class>.md` (không ghi vào `FORMULA.md`).

| Trường | Ý nghĩa |
|---|---|
| `name`, `ready` | Tên hiển thị; `ready: true` thì class hiện trong ô chọn Class |
| `mainStat`, `mainStatRate`, `baseStats` | FORMULA §2, §3 |
| `resource` | Tài nguyên chính (Energy, Mana…) |
| `resourceExtra(env)` | Nguồn Maximum <resource> riêng của class: `[[tên, giá trị, là %?]]`. Hiệu ứng theo lượng resource dùng `env.maxResource` |
| `baseCooldown` | Cooldown gốc của skill mà mô tả trong data không ghi |
| `tags` | Tag skill riêng của class |
| `slots` | Bố cục trang bị (cột trái / phải) |
| `pickWeapons(sk, ws)` | Vũ khí nào tính damage cho skill. Không có thì dùng mọi vũ khí |
| `breakpoints` | Mốc Attack Speed từng skill: `base` (khung hình gốc) + `table` (bảng đo của maxroll, nếu có). Rogue khai báo trong `rogue.js`, 7 class còn lại ở `breakpoints.js` |
| `slotLabel`, `weaponSlots`, `weaponRows` | Tên ô riêng, các ô vũ khí, dòng Base Weapon Damage ở Stats |
| `arsenals(sk, ws)`, `arsenalWeapons`, `arsenalName` | Class có nhiều bộ vũ khí (Barbarian): bộ nào skill dùng được; `calc.js` tự lấy bộ mạnh nhất hoặc bộ user chọn (`v.calc.arsenal`) |
| `parts(env)`, `partType`, `fromHit` | Từng đòn của skill `{ hit, more: [{ label, pct, sec, type, burst, part }] }`; mỗi phần có bộ nguồn riêng. Không có thì `calc.js` tự đọc mô tả |
| `fx(name, html, bucket)`, `glyphCond`, `line` | Nguồn của aspect / unique / node / glyph / set / nhánh skill và dòng item riêng của class. Trả `null` thì `calc.js` tự đọc |
| `sources(env)`, `berserkFrom`, `ancients` | Nguồn riêng: Berserking, Weapon Expertise, buff của skill trên bar |
| `cond(c, env)`, `condLabel(c)` | Điều kiện riêng và chữ hiện ra |
| `dtype`, `extraTags`, `freeMods`, `cost`, `cooldownOf` | Đổi hệ, thêm tag, nhánh miễn phí, cost / cooldown theo nhánh |
| `dropTags` | Tag bị thay khi nhánh "becomes a … Skill": `{ skill: { nhánh: [tag] } }` hoặc hàm `(skill, mod)` |
| `grantedSkills`, `grantedAll` | Skill không có trên cây, có khi chọn cơ chế class (Soul Shard của Warlock) |
| `imbue` | Chỉ Rogue: skill Imbuement áp lên skill chính |

## Khung chung `kit.js`

Sáu class Sorcerer, Druid, Necromancer, Spiritborn, Paladin, Warlock khai báo bằng bảng qua `P.kit.define({ … })`, kit sinh ra các hàm ở bảng trên:

- `FX`: `'tên aspect / unique / node:… / glyph:… / set:…:N / mech:… / <skill>:<nhánh>': (n) => [[giá trị, điều kiện, rổ, nhãn]]`, `n[i]` = số thứ i trong mô tả.
- `PARTS`: từng đòn của skill. `TYPES`: hệ sát thương. `LINES`, `GLYPH`: dòng item và câu của glyph. `COND`, `COND_LABEL`: điều kiện riêng.
- `FREE`: nhánh miễn phí do đồ cho (hàm điều kiện không được gọi `e.mod()`, sẽ lặp vô hạn). `COSTS`, `itemCost`: cost mà mô tả nhánh không ghi / do đồ đổi.

Cơ chế chọn dưới Talisman (Enchantment, Spirit Boon, Book of the Dead, Spirit Hall, Oath, Soul Shard, Specialization) nằm ở `js/mechanic.js`, data ở `data.mechanic`, lưu trong `variant.mechanic`.

## Thêm class

1. Sinh data: `go run tools/build-data.go -class <class>`, rồi `go run tools/fetch-icons.go -class <class>`. Class dùng ô vũ khí khác Rogue thì khai báo trong `classWeapons` của `build-data.go` trước (vd Barbarian: `Bludgeoning`, `Slashing`, `Weapon1`, `Weapon2`).
2. Điền `tags`, `slots`, `pickWeapons` trong `js/classes/<class>.js`, rồi đặt `ready: true` và bỏ class khỏi `PENDING` trong `js/loader.js`.
3. Thêm mẫu số vào `tests/classes.js` (chạy trong `tests/validate.js`).
