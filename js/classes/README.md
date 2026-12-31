# Mỗi class 1 file

`js/calc.js` chỉ giữ công thức chung. Thứ gì chỉ 1 class có thì nằm ở `js/classes/<class>.js`, công thức ghi ở `data/formula/FORMULA-<class>.md` (không ghi vào `FORMULA.md`).

| Trường | Ý nghĩa |
|---|---|
| `name`, `ready` | Tên hiển thị; `ready: true` thì class hiện trong ô chọn Class |
| `mainStat`, `mainStatRate`, `baseStats` | FORMULA §2, §3 |
| `resource` | Tài nguyên chính (Energy, Mana…) |
| `baseCooldown` | Cooldown gốc của skill mà mô tả trong data không ghi |
| `tags` | Tag skill riêng của class |
| `slots` | Bố cục trang bị (cột trái / phải) |
| `pickWeapons(sk, ws)` | Vũ khí nào tính damage cho skill. Không có thì dùng mọi vũ khí |
| `breakpoints` | Mốc Attack Speed từng skill: `base` (khung hình gốc) + `table` (bảng đo của maxroll, nếu có) |
| `slotLabel`, `weaponSlots`, `weaponRows` | Tên ô riêng, các ô vũ khí, dòng Base Weapon Damage ở Stats |
| `arsenals(sk, ws)`, `arsenalWeapons`, `arsenalName` | Class có nhiều bộ vũ khí (Barbarian): bộ nào skill dùng được; `calc.js` tự lấy bộ mạnh nhất hoặc bộ user chọn (`v.calc.arsenal`) |
| `parts(env)`, `partType`, `fromHit` | Từng đòn của skill `{ hit, more: [{ label, pct, sec, type, burst, part }] }`; mỗi phần có bộ nguồn riêng. Không có thì `calc.js` tự đọc mô tả |
| `fx(name, html, bucket)`, `glyphCond`, `line` | Nguồn của aspect / unique / node / glyph / set / nhánh skill và dòng item riêng của class. Trả `null` thì `calc.js` tự đọc |
| `sources(env)`, `berserkFrom`, `maxFury`, `ancients` | Nguồn riêng: Berserking, Weapon Expertise, buff của skill trên bar |
| `cond(c, env)`, `condLabel(c)` | Điều kiện riêng và chữ hiện ra |
| `dtype`, `extraTags`, `freeMods`, `cost`, `cooldownOf` | Đổi hệ, thêm tag, nhánh miễn phí, cost / cooldown theo nhánh |
| `imbue` | Chỉ Rogue: skill Imbuement áp lên skill chính |

## Thêm class

1. Sinh data: `go run tools/build-data.go -class <class>`, rồi `go run tools/fetch-icons.go -class <class>`. Class dùng ô vũ khí khác Rogue thì khai báo trong `classWeapons` của `build-data.go` trước (vd Barbarian: `Bludgeoning`, `Slashing`, `Weapon1`, `Weapon2`).
2. Điền `tags`, `slots`, `pickWeapons` trong `js/classes/<class>.js`, rồi đặt `ready: true` và bỏ class khỏi `PENDING` trong `js/loader.js`.
3. Thêm check vào `tests/validate.js`.
