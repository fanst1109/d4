# Công thức tính toán — D4 Planner

> File này là **nguồn chuẩn duy nhất** cho mọi phép tính trong planner.
> Bạn sửa file này → Claude cập nhật code (`js/calc.js`) theo đúng nội dung ở đây.
>
> Quy ước viết:
> - Mỗi công thức một khối `text` riêng, đặt tên biến bằng tiếng Anh, không dấu, `snake_case`.
> - Ghi rõ **nguồn** của từng biến (gear affix / aspect / gem / paragon / glyph / skill passive / base theo level...).
> - Cộng dồn (additive) hay nhân (multiplicative) → ghi rõ.
> - Cuối file có mục **Ví dụ kiểm tra**: input cụ thể → output mong đợi. Claude dùng để viết test.

---

## 0. Thông tin chung

- Phiên bản game / season áp dụng: `Diablo 4 Season 16 (Patch 3.3.0 - Lord of Hatred)`
- Level nhân vật mặc định: `70` (Paragon `328`)
- World Tier / độ khó (nếu ảnh hưởng công thức): `Pit / Tower` (Quái endgame mặc định có `monster_dr = 0.80`)

---

## 1. Danh sách stat

Liệt kê mọi stat planner cần hiển thị / tính. Mỗi dòng: tên hiển thị — key — kiểu (flat / %) — cách cộng dồn.

```text
# Base & Core
Weapon Min/Max Damage       — weapon_min, weapon_max — flat — cộng (trên vũ khí trực tiếp dùng tung chiêu)
Weapon Base APS             — weapon_base_aps        — flat — cố định theo loại vũ khí
Main Stat (Dex/Str/Int/Wil) — main_stat              — flat — cộng
Skill Rank                  — skill_rank             — flat — cộng

# Rổ cộng dồn chung (Additive Bucket [+])
Additive Damage (All [+])   — dmg_add_list           — %    — cộng tất cả nguồn có dấu [+] thỏa điều kiện

# 4 Rổ Gear Affix / Gem Multipliers [x] (Cộng dồn trong nội bộ từng rổ, nhân giữa các rổ)
Gear Crit Damage [x]        — gear_crit_mult_list    — %    — cộng trong rổ, nhân với rổ khác
Gear Vulnerable Damage [x]  — gear_vuln_mult_list    — %    — cộng trong rổ, nhân với rổ khác
Gear DoT Damage [x]         — gear_dot_mult_list     — %    — cộng trong rổ, nhân với rổ khác
Gear Elemental/All [x]      — gear_elem_mult_list    — %    — cộng trong rổ (gồm All [x], Poison/Cold/Shadow/Phys [x], Gems/Horadric Gems)

# Các nguồn nhân độc lập riêng lẻ (Independent Multipliers [x])
Aspect Multiplier [x]       — aspect_mult_list       — %    — nhân từng nguồn Π (1 + x_i)
Unique Multiplier [x]       — unique_mult_list       — %    — nhân từng nguồn Π (1 + x_i)
Paragon Legendary Node [x]  — paragon_mult_list      — %    — nhân từng nguồn Π (1 + x_i)
Glyph Multiplier [x]        — glyph_mult_list        — %    — nhân từng nguồn Π (1 + x_i)
Skill Passive [x]           — passive_mult_list      — %    — nhân từng nguồn Π (1 + x_i)
Set Charm / Talisman [x]    — charm_mult_list        — %    — nhân từng nguồn Π (1 + x_i)
Misc (Merc/Ultimate/Buff)   — misc_mult_list         — %    — nhân từng nguồn Π (1 + x_i)

# Cơ chế phụ trợ & Phòng thủ
Critical Strike Chance      — crit_chance            — %    — cộng (cap 100%)
Attack Speed Bucket 1 (Gear)— as_bucket_1_list       — %    — cộng (cap 100%)
Attack Speed Bucket 2 (Buff)— as_bucket_2_list       — %    — cộng (cap 100%)
Lucky Hit Chance Bonus      — lucky_hit_bonus        — %    — cộng
Armor                       — total_armor            — flat — cộng
All Resistance              — total_res              — %    — cộng (cap mặc định 70%, tối đa 85%)
Maximum Life                — max_life               — flat — cộng
Damage Reduction Sources    — dr_sources_list        — %    — nhân nghịch đảo 1 - Π (1 - dr_i)
Monster Damage Reduction    — monster_dr             — %    — cố định 80% (0.80) với quái endgame
```

---

## 2. Stat cơ bản (base) theo class / level

```text
# Base stats mặc định ở Level 70 (trước đồ & Paragon):
base_life = 400
base_stats_by_class = {
  "rogue":       { str: 80,  dex: 110, int: 90,  wil: 80  },
  "barbarian":   { str: 110, dex: 90,  int: 80,  wil: 80  },
  "sorcerer":    { str: 80,  dex: 80,  int: 110, wil: 90  },
  "necromancer": { str: 80,  dex: 80,  int: 110, wil: 90  },
  "druid":       { str: 80,  dex: 80,  int: 90,  wil: 110 },
  "spiritborn":  { str: 80,  dex: 110, int: 80,  wil: 90  },
  "paladin":     { str: 110, dex: 80,  int: 80,  wil: 90  }
}
```

---

## 3. Main stat → bonus

```text
# Hệ số quy đổi Main Stat -> Skill Damage theo từng Class:
# - Rogue (Dexterity) & Barbarian (Strength): +0.110% / điểm (~9.09 điểm = +1%) -> rate = 0.0011
# - Spiritborn (Dexterity), Sorcerer (Intelligence), Necromancer (Intelligence), Druid (Willpower), Paladin (Strength): +0.125% / điểm (8 điểm = +1%) -> rate = 0.00125

main_stat_rate = 0.0011 if class in ["rogue", "barbarian"] else 0.00125
main_stat_multiplier = 1 + (main_stat * main_stat_rate)

# Bonus phụ trợ từ chỉ số phụ (theo Class):
# - Rogue / Spiritborn: Intelligence tăng All Resistance & Crit Chance; Strength tăng Armor; Willpower tăng Healing & Overpower.
# - Sorc / Necro / Druid / Barb / Paladin: Dexterity tăng Crit Chance & Dodge Chance.
```

---

## 4. Công thức damage

```text
# Bước 1: Trung bình sát thương vũ khí trực tiếp dùng để tung chiêu (bỏ qua chỉ số DPS hiển thị)
# Lưu ý: Với Rogue dùng kỹ năng Marksman (Heartseeker) lấy từ Bow/Crossbow 2H; dùng Cutthroat/Agility (Dance of Knives, Flurry) lấy TỔNG 2 vũ khí 1H (Dual-Wield):
#   weapon_min = min_1 + min_2, weapon_max = max_1 + max_2 (như game / maxroll); weapon_base_aps = trung bình 2 vũ khí.
weapon_avg_damage = (weapon_min + weapon_max) / 2

# Bước 2: Hệ số kỹ năng theo Skill Rank
# Rank 1 = base_skill_pct. Mỗi cấp tăng +10% của base_skill_pct (riêng mốc cấp 5, 10, 15... tăng +15% của base_skill_pct)
skill_multiplier = base_skill_pct * (1 + 0.10 * (skill_rank - 1) + 0.05 * floor(skill_rank / 5))

# Bước 3: Rổ Additive [+]
# Gộp toàn bộ dòng có dấu [+] thỏa điều kiện: +Damage, +Cold, +Poison, +Crit [+], +Vuln [+], +Close/Distant, Paragon/Glyph [+]
additive_bucket_multiplier = 1 + sum(dmg_add_list)

# Bước 4: 4 Rổ Gear Affix & Gem Multipliers [x] (Cập nhật Lord of Hatred)
# Quy tắc: Cùng loại thì CỘNG DỒN trong rổ đó, sau đó NHÂN 4 rổ với nhau
gear_crit_bucket = 1 + sum(gear_crit_mult_list)   # Chỉ tính khi đòn đánh Crit
gear_vuln_bucket = 1 + sum(gear_vuln_mult_list)   # Chỉ tính khi quái bị Vulnerable
gear_dot_bucket  = 1 + sum(gear_dot_mult_list)    # Chỉ tính cho sát thương DoT
gear_elem_bucket = 1 + sum(gear_elem_mult_list)   # Gồm All Damage [x], Elemental Damage [x], Gem & Horadric Gem [x]

gear_affix_multiplier = gear_crit_bucket * gear_vuln_bucket * gear_dot_bucket * gear_elem_bucket

# Bước 5: Tích các nguồn nhân độc lập Π (1 + mult_i)
independent_multiplier = prod(1 + aspect_mult_list)
                       * prod(1 + unique_mult_list)
                       * prod(1 + paragon_mult_list)
                       * prod(1 + glyph_mult_list)
                       * prod(1 + passive_mult_list)
                       * prod(1 + charm_mult_list)
                       * prod(1 + misc_mult_list)

# Bước 6: Tổng hợp sát thương thực tế lên quái (1 hit)
final_damage = weapon_avg_damage
             * skill_multiplier
             * main_stat_multiplier
             * base_crit_factor        # 1.50 nếu Crit (1.0 nếu không Crit hoặc là DoT thường)
             * base_vuln_factor        # 1.20 nếu quái Vulnerable (1.0 nếu không)
             * additive_bucket_multiplier
             * gear_affix_multiplier
             * independent_multiplier
             * (1 - monster_dr)        # Mặc định * 0.20 (do quái có 80% DR)
```

### 4.1 Crit

```text
# Direct Damage Crit:
base_crit_factor = 1.50 (khi nổ Crit)

# Trung bình Crit theo tỷ lệ (Expected Crit Factor):
effective_crit_chance = min(crit_chance, 1.0)
expected_crit_factor = 1 + (effective_crit_chance * 0.50)

# DoT Crit đặc biệt (vd: Glyph Bane của Rogue - 20% cơ hội nhân đôi sát thương độc):
# Tính như một nguồn trong glyph_mult_list (1.0 + 0.20 = 1.20 khi tính DPS trung bình, hoặc 2.0 khi nhảy Crit độc)
```

### 4.2 Vulnerable / Overpower / Stagger

```text
# Vulnerable:
base_vuln_factor = 1.20 (khi quái dính trạng thái Vulnerable)

# Overpower Stacking (Lord of Hatred):
# Tối đa 4 stack cơ bản (có thể nâng lên tối đa 16 stack nhờ Aspect/Talisman).
# Các dòng "+X% damage per Overpower stack" cộng vào additive_bucket_multiplier:
overpower_add_bonus = overpower_stacks * sum(per_stack_add_list)
# Các dòng "[x]Y% damage per Overpower stack" nhân độc lập theo tổng stack:
overpower_mult_factor = prod(1 + (overpower_stacks * y_i))

# Boss Stagger:
# Boss miễn nhiễm khống chế (Knockdown, Stun, Freeze, Daze...) khi chưa đầy thanh Stagger.
# Khi Boss bị Stagger (thanh vàng đầy): mặc định thỏa mãn TẤT CẢ điều kiện khống chế cùng lúc.
```

### 4.3 Attack Speed & Expected DPS

```text
# Diablo 4 chia Attack Speed thành 2 rổ (Bucket 1 & Bucket 2), mỗi rổ tối đa +100% (1.0):
# - Bucket 1 (Gear & Elixir): dòng Attack Speed trên Găng, Nhẫn, Dây chuyền, Vũ khí, Elixir...
# - Bucket 2 (Skill & Aspect): Accelerating Aspect, Aspect of Moonrise, Asheara's Khanjar, Rapid/Frenzy buffs...
total_attack_speed_bonus = min(sum(as_bucket_1_list), 1.0) + min(sum(as_bucket_2_list), 1.0)

# Tốc độ đánh thực tế (Hits per second):
actual_aps = weapon_base_aps * (1 + total_attack_speed_bonus)

# DPS trung bình (Expected DPS):
expected_hit_damage = non_crit_damage * (1 - effective_crit_chance) + crit_damage * effective_crit_chance
expected_dps = expected_hit_damage * actual_aps
```

---

## 5. Phòng thủ (defense)

```text
# Ngưỡng giảm sát thương vật lý (Armor Cap ở Level 70):
# Lưu ý: Các tầng Torment cao (T1 -> T12+) có hình phạt trừ trực tiếp Armor và All Resistance.
armor_cap = 1000
effective_armor = max(0, total_armor - torment_armor_penalty)
dr_armor = min(effective_armor / armor_cap, 1.0) * 0.85   # Giảm tối đa 85% sát thương vật lý

# Kháng nguyên tố (Resistance Cap mặc định 70%, tối đa 85% nếu có đồ tăng Max Res):
effective_res = min(max(0, total_res - torment_res_penalty), max_res_cap)

# Tổng giảm sát thương (Total Damage Reduction) & Máu hiệu dụng (EHP):
total_dr = 1 - ((1 - dr_armor) * prod(1 - dr_sources_list))
effective_hp = max_life / (1 - total_dr)
```

---

## 6. Cách các nguồn đóng góp stat

### 6.1 Gear affix & Vị trí nhân hệ số

```text
- Greater Affix (GA): nhân 1.5x giá trị base của dòng affix đó (trước Masterwork).
- Vũ khí 2-Hand (2H): nhân 2.0x (200%) giá trị của Aspect gắn lên nó.
- Dây chuyền (Amulet): nhân 1.5x (150%) giá trị của Aspect gắn lên nó.
- Nhẫn / Găng / Vũ khí 1-Hand / Giáp: giữ nguyên 1.0x (100%) giá trị Aspect.
- Dòng +Weapon Damage trên vũ khí: cộng thẳng vào weapon_min và weapon_max (không bị pha loãng bởi rổ khác, nhưng chỉ có tác dụng trên vũ khí trực tiếp dùng để thi triển kỹ năng).
```

### 6.2 Aspect / Unique

```text
- Mỗi Aspect tấn công hoặc hiệu ứng Unique mang ký hiệu [x]% đứng độc lập và nhân thẳng vào independent_multiplier.
- Trường hợp 1 Aspect có 2 điều kiện tách biệt (vd: Malice trên nhẫn: 55%[x] và thêm 20%[x] khi Knockdown) -> tính thành 2 hệ số nhân riêng: (1 + 0.55) * (1 + 0.20).
```

### 6.3 Gem & Horadric Gem

```text
- Ngọc gắn trang bị (Gems, Skulls, Horadric Gems) mang chỉ số [x]% sát thương nguyên tố hoặc All Damage đều cộng dồn trực tiếp vào rổ gear_elem_mult_list (cùng pool với dòng All Damage [x] và Elemental Damage [x] trên Gear Affix).
```

### 6.4 Paragon (node + glyph)

```text
- Node thường / Magic / Rare (+% Damage): cộng vào dmg_add_list (rổ Additive [+]).
- Legendary Node ([x]% Damage): mỗi nút nhân độc lập vào paragon_mult_list.
- Glyph: phần cộng chỉ số chính/phụ trong bán kính cộng vào dmg_add_list; hiệu ứng mở khóa phụ ([x]% Damage) nhân độc lập vào glyph_mult_list.
```

### 6.5 Skill tree (passive)

```text
- Các nội tại (Passive) có ký hiệu [x]% trên cây kỹ năng nhân độc lập vào passive_mult_list (giá trị tăng tuyến tính theo cấp độ điểm cộng vào nội tại đó).
```

---

## 7. Chỉ số hiển thị trên bảng stats

Những con số nào cần hiện ở bảng stats, theo thứ tự:

```text
1. Final Damage (1 hit - Không Crit, có Vulnerable)
2. Final Damage (1 hit - Có Crit & Vulnerable)
3. Expected DPS trung bình (tính theo crit_chance và actual_aps)
4. Effective Multiplier từng rổ (Main Stat, Additive, Gear Affix [x], Independent [x]) để so sánh đồ
5. Effective HP (EHP) & Total Damage Reduction (%)
```

---

## 8. Ví dụ kiểm tra

```text
Input (Test chuẩn cho Class Rogue - Level 70, Paragon 328):
  class = "rogue"
  weapon_min = 1256
  weapon_max = 1884
  weapon_base_aps = 1.10
  as_bucket_1_list = [0.30, 0.20]
  as_bucket_2_list = [0.20]
  base_skill_pct = 1.30
  skill_rank = 1
  main_stat = 4000
  dmg_add_list = [3.00, 2.00]
  gear_crit_mult_list = [0.0]
  gear_vuln_mult_list = [1.20, 0.80]
  gear_dot_mult_list = [3.50, 2.50]
  gear_elem_mult_list = [0.30, 0.25]
  aspect_mult_list = [1.80, 1.05, 0.55]
  crit_chance = 0.80
  is_vuln = true
  monster_dr = 0.80
  max_life = 20000
  total_armor = 1500
  torment_armor_penalty = 500
  dr_sources_list = [0.20, 0.15]

Output mong đợi:
  weapon_avg_damage      = 1570
  actual_aps             = 1.10 * (1 + 0.50 + 0.20) = 1.87
  skill_multiplier       = 1.30
  main_stat_multiplier   = 1 + (4000 * 0.0011) = 5.40
  additive_bucket_mult   = 1 + 5.00 = 6.00
  gear_affix_multiplier  = 1.0 * 3.0 * 7.0 * 1.55 = 32.55
  independent_multiplier = 2.80 * 2.05 * 1.55 = 8.897
  non_crit_damage        = 1570 * 1.30 * 5.40 * 1.00 * 1.20 * 6.00 * 32.55 * 8.897 * 0.20 = 4,595,739.30
  crit_damage            = 4,595,739.30 * 1.50 = 6,893,608.95
  expected_hit_damage    = 4,595,739.30 * 0.20 + 6,893,608.95 * 0.80 = 6,434,035.02
  expected_dps           = 6,434,035.02 * 1.87 = 12,031,645.49
  dr_armor               = 0.85
  total_dr               = 1 - (0.15 * 0.80 * 0.85) = 0.898
  effective_hp           = 20000 / 0.102 = 196,078.43
```