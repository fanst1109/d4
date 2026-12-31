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
Main Stat (Dex/Str/Int/Wil) — main_stat              — flat — cộng, rồi × (1 + % Main Stat) (§3)
Main Stat %                 — main_stat_pct          — %    — cộng ("+N% All Stats", "+N% <Main Stat>", vd Hellfire Torch +20% All Stats)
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
Armor                       — total_armor            — flat — cộng, rồi × (1 + % Total Armor) (§5)
Total Armor %               — armor_pct              — %    — cộng (paragon "+1.5% Total Armor", charm…)
All Resistance              — total_res              — %    — cộng (cap mặc định 70%, tối đa 85%)
Maximum Life                — max_life               — flat — cộng, rồi × (1 + % Maximum Life) (§5)
Maximum Life %              — life_pct               — %    — cộng (paragon "2% Maximum Life", affix, charm…)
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

# Tổng Main Stat (như game: attribute Dexterity_Total…; Strength / Intelligence / Willpower cũng tính như vậy):
main_stat = (Base + Σ "+N <Main Stat>" + Σ "+N All Stats") × (1 + Σ "+N% <Main Stat>" + Σ "+N% All Stats")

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
# Skill ghi "Attack Speed increases damage done rather than number of …" (Dance of Knives): % damage × tốc độ đánh cuối
#   (datamine: 0.52 × Table(34, rank) × PowerFinalizedAttackSpeed; maxroll PowerFinalizedAttackSpeed = attacks/s × (1 + min(1, AS bonus)))
#   skill_pct_hit = skill_pct(rank) * actual_aps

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
# Mỗi stack: +15% damage [+] (datamine Overpower_Power: 0.15 + Overpower_Damage_Bonus_Per_Stack), mỗi stack kéo dài 4 giây.
# Tối đa 4 stack cơ bản (có thể nâng lên tối đa 16 stack nhờ Aspect/Talisman).
# Các dòng "+X% damage per Overpower stack" cộng thêm vào 15% gốc, tất cả vào additive_bucket_multiplier:
overpower_add_bonus = overpower_stacks * (0.15 + sum(per_stack_add_list))
# Planner luôn tính 4 stack.
# Vd 4 stack, không có dòng nào khác: +60% [+]; thêm temper +4.5% mỗi stack: 4 × 19.5% = +78% [+]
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
# Torment: mặc định Torment XII (torment_level = 12).
# Datamine (GameBalance/DifficultyTiers): Torment N ứng với 1 bậc độ khó (chuỗi "Conquer The Pit Tier X"),
# mỗi bậc có hệ số flPlayerIdealArmorModifier / flPlayerIdealResistanceModifier (m):
#   Torment  :  I    II   III  IV   V    VI   VII  VIII IX   X    XI   XII
#   Bậc      :  10   15   20   25   30   40   50   60   70   80   90   100
#   m (Armor = Resistance): 0.20 0.25 0.30 0.40 0.50 0.60 0.70 0.80 0.90 1.00 1.25 1.50
# Season 16 (3.3): Torment KHÔNG còn trừ Armor / kháng của nhân vật (bỏ từ Season 11; data 3.3 không còn
# dòng "-X Armor / -Y% Resistance" ở DifficultyLevels). m chỉ là "Ideal Armor / Resistance" mà damage quái
# được chỉnh theo, không trừ vào chỉ số của nhân vật.
torment_level = 12
torment_armor_penalty = 0
torment_res_penalty   = 0

# Giảm sát thương từ Armor / kháng (Season 16, datamine GameBalance/LevelScaling ở Level 70 — data meta.defense):
#   flArmorDamageReductionScalar = 0.9, nArmorDampingFactor = 5100
#   flResistanceDamageReductionScalar = 0.9, nResistanceDampingFactor = 1020
# (maxroll dùng gần đúng 4500 × level/60 = 5250 và 900 × level/60 = 1050; theo datamine là 5100 / 1020)
# Tổng Armor / Life / kháng như maxroll (attribute Armor_Total, Default_HP_Max_Total, Resistance_Total):
#   total_armor = (Σ Armor + 2 × Strength) × (1 + Σ % Total Armor)
#   max_life    = (Base Life + Σ Maximum Life) × (1 + Σ % Maximum Life)
#   kháng hệ X  = Round((Σ kháng X + Σ kháng mọi hệ + 0.4 × Intelligence) × (1 + Σ % kháng X + Σ % kháng mọi hệ))
#   (2 và 0.4 = Core_Stat_Minor_Benefit_Scalar_Strength / _Intelligence của maxroll)
effective_armor = max(0, total_armor - torment_armor_penalty)
dr_armor = 0.9 * (1 - 1 / (1 + effective_armor / 5100))   # giảm sát thương vật lý, tiệm cận 90%

# Kháng từng hệ (Fire / Cold / Lightning / Poison / Shadow / Physical), giá trị là số kháng (không phải %):
effective_res = max(0, total_res - torment_res_penalty)
dr_res = 0.9 * (1 - 1 / (1 + effective_res / 1020))      # giảm sát thương hệ đó, tiệm cận 90%

# Tổng giảm sát thương (Total Damage Reduction) & Máu hiệu dụng (EHP):
total_dr = 1 - ((1 - dr_armor) * prod(1 - dr_sources_list))
effective_hp = max_life / (1 - total_dr)
```

---

## 6. Cách các nguồn đóng góp stat

### 6.1 Gear affix & Vị trí nhân hệ số

```text
- Greater Affix (GA): +25% giá trị gốc của dòng affix đó.
- Masterwork (Quality 0–25): +1% giá trị gốc mỗi điểm, Quality 25 = +25%.
- Masterwork upgrade (nút ◆): +50% giá trị gốc, cần Quality 25, mỗi món chỉ 1 dòng.
- Ba phần trên cộng với nhau, không nhân: giá trị = gốc × (1 + 0.25 nếu GA + quality / 100 + 0.50 nếu upgrade).
  Vd Dex gốc 121: Quality 25 → 151 · thêm GA → ×1.50 = 182 (làm tròn) · thêm upgrade → ×2.00 = 242.
- Vũ khí 2-Hand (2H): nhân 2.0x (200%) giá trị của Aspect gắn lên nó.
- Dây chuyền (Amulet): nhân 1.5x (150%) giá trị của Aspect gắn lên nó.
- Nhẫn / Găng / Vũ khí 1-Hand / Giáp: giữ nguyên 1.0x (100%) giá trị Aspect.
- Transfiguration: dòng "N%[x] <hệ> Damage" (vd 7.5%[x] Poison Damage) nhân độc lập vào independent_multiplier (Multiplicative).
  Chỉ dòng "xN% All Damage Multiplier" mới cộng vào gear_elem_mult_list (rổ Gear [x]).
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

### 6.3b Invocation Rune (runeword)

```text
- Chỉ tính khi món có đủ runeword: 1 Ritual (condition) + 1 Invocation (effect). Cùng 1 rune ở 2 món không cộng dồn.
- Số theo maxroll, lấy MAX (đủ stack), bật mặc định, tắt được ở Calculations:
  Ohm (War Cry)          → misc_mult_list +7.5%   (Multiplicative_Damage_Percent_All_From_Skills)
  Qax (Resource→Damage)  → misc_mult_list +100%   (tối đa, tiêu hết Primary Resource)
  Vex                    → +3 rank mọi skill       (Overflow: tối đa 3)
  Gar                    → crit_chance +10%       (2% × 5 stack)
  Xal                    → life_pct +20%
  Lac                    → dr_sources_list +40%
  Mot (Dark Shroud)      → 5 shadow: +40% kháng mọi hệ, +20% DR
  Qua / Ner / Kel        → Movement Speed (chỉ hiển thị)
- Chưa tính: Yom (Petrify: crit damage [x] riêng cho đòn Crit) — FORMULA chưa có rổ.
```

### 6.4 Paragon (node + glyph)

```text
- Node thường / Magic / Rare (+% Damage): cộng vào dmg_add_list (rổ Additive [+]).
- Legendary Node ([x]% Damage): mỗi nút nhân độc lập vào paragon_mult_list.
- Glyph: phần cộng chỉ số chính/phụ trong bán kính cộng vào dmg_add_list; hiệu ứng mở khóa phụ ([x]% Damage) nhân độc lập vào glyph_mult_list.
- Glyph luôn tính ở level tối đa 150 (bán kính 5). Glyph có dòng "Grants +X% bonus to all Rare / Magic nodes within range":
  node đúng độ hiếm trong bán kính có mọi chỉ số × (1 + X) (Rare: X = 0.001 × (250 + 25 × 149) = 3.975).
- Node Rare: dòng chính được cộng THÊM 1 lần nữa (Bonus) khi tổng stat yêu cầu ≥ reqBase + reqPerBoard × thứ tự board
  (board đầu = 0). Bonus cũng được glyph khuếch đại.
```

### 6.4b Talisman (Seal / Charm)

```text
- Dòng ×Damage của Seal ("N%[x] Damage", "N%[x] <Tag> Skill Damage"…) là multiplicative: mỗi dòng nhân độc lập vào charm_mult_list.
- Dòng "+N% Damage" (không [x]) của Seal vẫn cộng vào dmg_add_list.
- Bonus Set Charm (2 / 3 / 5 món): mỗi hiệu ứng [x] là 1 nguồn trong charm_mult_list. Nếu bonus bậc cao ghi
  "an additional N%[x]" cho CÙNG hiệu ứng của bậc thấp thì CỘNG vào hệ số đó, không nhân riêng.
  Vd Legacy of the Sightless: 2 món "breaking Stealth grants 60%[x]" + 5 món "Breaking Stealth now grants an additional 250%[x]"
  → × (1 + 0.60 + 2.50) = ×4.10 (không phải 1.60 × 3.50 = ×5.60). Để ý từ "additional".
```

### 6.4d Imbuement potency

```text
- Dòng "potency của Imbuement tăng N%[x]" (Spellbound Steel 5 món 200%[x], glyph Efficacy 20%[x], Aspect of Corruption 60%[x],
  Etna's Lost Dagger 78%[x], Assassin's Stride 78%[x] — chỉ Shadow Imbuement) nhân riêng; temper "N% Imbuement Potency" cộng chung:
  imbue_potency = (1 + Σ temper) × Π (1 + x_i), nhân vào sát thương do Imbuement gây ra
  (Poison Imbuement: 100% Base damage thành Poisoning over 6s; Shadow Imbuement: infection hết hạn gây 60% damage / stack).
- Potency của vụ nổ riêng (Aspect of Unstable Imbuements, Cowl of the Nameless) không tính vào imbue_potency.
- Imbuement áp lên skill khi skill Imbueable (Basic Skill cũng được nếu có Etna's Lost Dagger "Basic Skills are now Imbueable") và:
  Imbuement đó trên bar, hoặc Spellbound Steel 2 món (Shadow Imbued mặc định), hoặc Spellbound Steel 5 món (áp MỌI Imbuement,
  mọi Upgrade của Imbuement miễn phí). Điều kiện "While Inner Sight is active" luôn tính đủ.
  Khi skill đang Imbued: damage type = hệ của Imbuement; điều kiện "Imbued Skills" bật tự động.
- Upgrade tính vào potency: Toxic Touch "40%[x] increased Potency" và "5%[x] mỗi lần, up to 50%[x]" (luôn tính 50%[x])
  → Poison Imbuement + Spellbound 5 món: potency = 3 × 1.4 × 1.5 = 6.3.
- Dòng 2 vế "Potency … by 78%[x] and Non-Physical damage by 78%[x]" (Etna): vế 1 vào imbue_potency, vế 2 là [x] riêng cho damage Non-Physical.
- Set charm ghi "Imbued Skills deal 60% increased damage" (không có [+] / [x], Spellbound Steel 2 món) → [x] nhân riêng (rổ Set Charm),
  chỉ cho đòn của skill đang Imbued (vd Flurry).
- Sát thương theo thời gian do Imbuement gây ra (Poison Imbuement, Shadow infection) là damage của Imbuement, không phải của skill:
  KHÔNG nhận các dòng "Imbued Skills deal …"; damage type = hệ của Imbuement đó (Poison / Shadow).
```

### 6.4c Hiệu ứng cộng dồn stack

```text
- Item / aspect / charm có hiệu ứng cộng dồn ("stacking up to N times", "for each stack … up to N"): luôn tính ở số stack tối đa.
  Mô tả không ghi số tối đa thì lấy theo cơ chế game (maxroll): Ferocity tối đa 4 stack (Scoundrel's Kiss 19.5% × 4 = 78%[x]).
- "Enemies damaged by your A, B, C, or D Skills take N%[x] increased damage each" (Tricks of the Trade): mỗi loại skill là 1 debuff riêng
  → N%[x] mỗi loại, nhân riêng; tính đủ cho loại có skill trên bar (đủ 4 loại: 1.2⁴ = ×2.07).
  giá trị = giá trị mỗi stack × N (cộng trong cùng nguồn), vd Crown of Lucion: 9.75%[x] × 6 = 58.5%[x].
- Mọi chỉ số khác trong cùng câu cũng × N, vd Crown of Lucion: Resource Cost +30% × 6 = +180%.
- Resource cost của skill: cost = base_cost × (1 + Σ resource_cost_increase) × (1 − Σ resource_cost_reduction)
  (resource_cost_reduction: các dòng "X% Resource Cost Reduction" cộng chung).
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
  dr_armor               = 0.9 * (1 - 1 / (1 + 1000 / 5100)) = 0.1475   (effective_armor = 1500 - 500)
  total_dr               = 1 - (0.8525 * 0.80 * 0.85) = 0.4203
  effective_hp           = 20000 / 0.5797 = 34,502.26
```