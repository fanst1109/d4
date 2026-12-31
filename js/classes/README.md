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
| `imbue` | Chỉ Rogue: skill Imbuement áp lên skill chính |

## Thêm class

1. Sinh data: `go run tools/build-data.go -class <class>`, rồi `go run tools/fetch-icons.go -class <class>`. Class dùng ô vũ khí khác Rogue thì khai báo trong `classWeapons` của `build-data.go` trước (vd Barbarian: `Bludgeoning`, `Slashing`, `Weapon1`, `Weapon2`).
2. Điền `tags`, `slots`, `pickWeapons` trong `js/classes/<class>.js`, rồi đặt `ready: true` và bỏ class khỏi `PENDING` trong `js/loader.js`.
3. Thêm check vào `tests/validate.js`.
