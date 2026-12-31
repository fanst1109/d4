# Công thức tính toán — D4 Planner

> File này là **nguồn chuẩn duy nhất** cho mọi phép tính trong planner.
> Bạn sửa file này → Claude cập nhật code (`js/calc.js`) theo đúng nội dung ở đây.
>
> Quy ước viết:
> - Mỗi công thức một khối ```` ```text ```` riêng, đặt tên biến bằng tiếng Anh, không dấu, `snake_case`.
> - Ghi rõ **nguồn** của từng biến (gear affix / aspect / gem / paragon / glyph / skill passive / base theo level...).
> - Cộng dồn (additive) hay nhân (multiplicative) → ghi rõ.
> - Mục nào chưa chắc → đánh dấu `TODO:` để Claude hỏi lại, không tự đoán.
> - Cuối file có mục **Ví dụ kiểm tra**: input cụ thể → output mong đợi. Claude dùng để viết test.

---

## 0. Thông tin chung

- Phiên bản game / season áp dụng: Diablo 4 Season 16 (Patch 3.3.0 - Lord of Hatred)
- Level nhân vật mặc định: 70 (Paragon 328)
- World Tier / độ khó (nếu ảnh hưởng công thức): Torment 16. Pit / Tower (Quái mặc định có `monster_dr = 0.80`)

---

## 1. Danh sách stat

Liệt kê mọi stat planner cần hiển thị / tính. Mỗi dòng: tên hiển thị — key — kiểu (flat / %) — cách cộng dồn.

```text
# Ví dụ định dạng (sửa / xoá tuỳ ý):
Strength            — str            — flat — cộng
Critical Strike Chance — crit_chance — %    — cộng
Critical Strike Damage — crit_damage — %    — cộng
Vulnerable Damage   — vuln_damage    — %    — cộng
Damage (additive)   — dmg_add        — %    — cộng
Damage (x multiplier) — dmg_mult     — %    — nhân từng nguồn
Attack Speed        — attack_speed   — %    — cộng
Armor               — armor          — flat — cộng
All Resistance      — all_res        — %    — cộng
Maximum Life        — max_life       — flat — cộng
TODO: bổ sung
```

---

## 2. Stat cơ bản (base) theo class / level

```text
TODO: base stat của từng class tại level X
vd: base_life = ...
    base_str  = ...
```

---

## 3. Main stat → bonus

```text
TODO: mỗi điểm main stat cho bao nhiêu % damage / stat phụ
vd: skill_damage_bonus = main_stat * ??? %
```

---

## 4. Công thức damage

```text
TODO: công thức damage cuối cùng
vd: final_damage = weapon_damage
                 * skill_coefficient
                 * (1 + main_stat_bonus)
                 * (1 + Σ dmg_add)
                 * Π (1 + dmg_mult_i)
                 * crit_factor
                 * vuln_factor
                 * ...
```

### 4.1 Crit

```text
TODO:
```

### 4.2 Vulnerable / Overpower / khác

```text
TODO:
```

---

## 5. Phòng thủ (defense)

```text
TODO: damage reduction từ armor, resist, DR khác
vd: dr_armor = ...
    total_dr = 1 - Π (1 - dr_i)
```

---

## 6. Cách các nguồn đóng góp stat

### 6.1 Gear affix
```text
TODO: affix có cộng theo item power không? greater affix x1.5? tempering? masterwork?
```

### 6.2 Aspect / Unique
```text
TODO:
```

### 6.3 Gem
```text
TODO:
```

### 6.4 Paragon (node + glyph)
```text
TODO: glyph bonus theo bán kính, theo level glyph...
```

### 6.5 Skill tree (passive)
```text
TODO:
```

---

## 7. Chỉ số hiển thị trên bảng stats

Những con số nào cần hiện ở bảng stats, theo thứ tự:

```text
TODO: vd
- Final damage (1 hit, không crit)
- Final damage (crit)
- DPS trung bình
- Effective HP
```

---

## 8. Ví dụ kiểm tra

```text
TODO: vd
Input:
  weapon_damage = 1000
  skill_coefficient = 0.5
  main_stat = 2000
  dmg_add = [20%, 30%]
  dmg_mult = [10%, 15%]
  crit_chance = 50%, crit_damage = 100%
Output mong đợi:
  final_damage = ...
```
