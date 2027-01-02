# Công thức tính toán — D4 Planner

> File này là **nguồn chuẩn duy nhất** cho mọi phép tính trong planner.
> Bạn sửa file này → Claude cập nhật code (`js/calc.js`) theo đúng nội dung ở đây.
>
> File này chỉ ghi công thức **chung cho mọi class**. Cơ chế riêng của class nào nằm ở file của class đó:
> - Rogue: [`FORMULA-rogue.md`](FORMULA-rogue.md) (chọn vũ khí, Imbuement, Shadow Clone, Tricks of the Trade, glyph Bane).
> - Barbarian: [`FORMULA-barbarian.md`](FORMULA-barbarian.md) (bộ vũ khí, Weapon Expertise, Berserking, từng đòn của skill).
> - Sorcerer: [`FORMULA-sorcerer.md`](FORMULA-sorcerer.md) (Enchantment, đổi nguyên tố, Crackling Energy).
> - Druid: [`FORMULA-druid.md`](FORMULA-druid.md) (dạng Werebear / Werewolf, Spirit Boon, Companion).
> - Necromancer: [`FORMULA-necromancer.md`](FORMULA-necromancer.md) (Book of the Dead, Minion, đổi loại skill).
> - Spiritborn: [`FORMULA-spiritborn.md`](FORMULA-spiritborn.md) (Spirit Hall, Ferocity, Resolve).
> - Paladin: [`FORMULA-paladin.md`](FORMULA-paladin.md) (Oath, Judgement, Fervor, Shield).
> - Warlock: [`FORMULA-warlock.md`](FORMULA-warlock.md) (Soul Shard, Demonform, Volatility, Hex, Dominance).
>
> Quy ước viết:
> - Mỗi công thức một khối `text` riêng, đặt tên biến bằng tiếng Anh, không dấu, `snake_case`.
> - Ghi rõ **nguồn** của từng biến (gear affix / aspect / gem / paragon / glyph / skill passive / base theo level...).
> - Cộng dồn (additive) hay nhân (multiplicative) → ghi rõ.
> - Cuối file có mục **Ví dụ kiểm tra**: input cụ thể → output mong đợi. Claude dùng để viết test.

## Tra nhanh luật chung

| Luật | Mục |
|---|---|
| Aspect: vũ khí 2-Hand +100%, Amulet +50% | §6.2a |
| Hiệu ứng cộng dồn: luôn tính đủ stack | §6.4c |
| Cooldown Reduction: nhiều nguồn nhân lũy tiến, không cộng | §6.4c |
| Damage Reduction: luôn lấy mức tối đa, không lấy trung bình | §5 |
| Maximum resource (Melted Heart of Selig = +100%) | §6.4d |
| Thứ tự các dòng Multiplicative | §7.1 |
| Aspect / unique / set tạo ra đòn riêng → nhóm "Đòn thêm" | §7.1b |
| Skill bắn nhiều viên: còn đòn chính → tính đủ số viên; không có đòn chính → tính 1 viên | §7.1c |
| Icon skill đổi theo Upgrade | §7.2 |
| Điều kiện (Fortified, Berserking, Bleeding…) tự tìm trong build, không hỏi | §6.5b |

---

## 0. Thông tin chung

- Phiên bản game / season áp dụng: `Diablo 4 Season 16 (Patch 3.3.0 - Lord of Hatred)`
- Level nhân vật mặc định: `70` (Paragon tối đa `346` điểm, user chốt)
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
Attack Speed (Bucket 1)     — as_bucket_1_list       — %    — cộng (cap 100%)
Cast Speed (Bucket 2)       — as_bucket_2_list       — %    — cộng (cap 100%)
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
# (maxroll 3.3.0: damageScalar × 0.1%; khớp file game PlayerClass → arCoreStatBenefit.flContributionScalar, đã đối chiếu cả 8 class ở bản 3.3.1)
# Là Skill Damage (sát thương kỹ năng), chữ trong game: "Increases Skill Damage by …"; nhân riêng, không cộng vào Additive.
# Mức cũ hay gặp trong hướng dẫn cũ: 9 điểm = +1% (1.1% mỗi 10 điểm), không còn đúng.
# - Barbarian (Strength): +0.08% / điểm (12.5 điểm = +1%) -> rate = 0.0008
# - Rogue (Dexterity): +0.125% / điểm (8 điểm = +1%) -> rate = 0.00125
# - Spiritborn (Dexterity), Sorcerer (Intelligence), Necromancer (Intelligence), Druid (Willpower), Warlock (Willpower), Paladin (Strength): +0.1625% / điểm (6.15 điểm = +1%) -> rate = 0.001625

# Tổng Main Stat (như game: attribute Dexterity_Total…; Strength / Intelligence / Willpower cũng tính như vậy):
main_stat = (Base + Σ "+N <Main Stat>" + Σ "+N All Stats") × (1 + Σ "+N% <Main Stat>" + Σ "+N% All Stats")

main_stat_rate = {"barbarian": 0.0008, "rogue": 0.00125}.get(class, 0.001625)
main_stat_multiplier = 1 + (main_stat * main_stat_rate)

# Bonus phụ trợ từ chỉ số phụ (theo Class):
# - Critical Strike Chance: +0.0025% mỗi điểm (0.000025), chỉ số tuỳ class (datamine critAttribute):
#     Intelligence: Rogue, Paladin · Strength: Spiritborn, Warlock · Dexterity: Sorcerer, Druid, Barbarian, Necromancer
#     vd Rogue 527 Intelligence → +1.32% Critical Strike Chance
# - Strength tăng Armor, Intelligence tăng All Resistance, Willpower tăng Healing, Dexterity tăng Dodge (mọi class).
```

---

## 4. Công thức damage

```text
# Bước 1: Trung bình sát thương vũ khí trực tiếp dùng để tung chiêu (bỏ qua chỉ số DPS hiển thị)
# Vũ khí nào được dùng cho skill: tùy class, xem file công thức của class. Dual-Wield lấy TỔNG 2 vũ khí 1H:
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

# Rule của app, xét theo CẢ BUILD:
#   Build DoT  : skill mạnh nhất trên bar có Overtime > sát thương trực tiếp (đã Crit) → KHÔNG đòn nào tính Crit
#   Build khác : mọi sát thương trực tiếp (Hit, đòn phụ, vụ nổ) LUÔN tính là Crit, kể cả khi Crit Chance < 100%
# Tick / bỏ tick dòng Critical Strike ở Damage Modifiers để tự chọn (áp cho cả Calculations và so sánh).
# Damage Over Time (Overtime) không bao giờ Crit, không nhận dòng Critical Strike Damage.
# Sát thương cuối = Hit + Đòn phụ + Overtime

# Trung bình Crit theo tỷ lệ (Expected Crit Factor):
effective_crit_chance = min(crit_chance, 1.0)
expected_crit_factor = 1 + (effective_crit_chance * 0.50)
```

### 4.2 Vulnerable / Overpower / Stagger

```text
# Vulnerable mặc định luôn bật. Bỏ tick dòng Vulnerable ở Damage Modifiers = quái không Vulnerable: mất ×1.2 và mọi dòng cần quái Vulnerable (áp cho cả Calculations).
# Vulnerable:
base_vuln_factor = 1.20 (khi quái dính trạng thái Vulnerable)

# Overpower Stacking (Lord of Hatred):
# Mỗi stack: +15% damage [+] (datamine Overpower_Power: 0.15 + Overpower_Damage_Bonus_Per_Stack), mỗi stack kéo dài 4 giây.
# Gốc của game: tối đa 4 stack. Số stack tính = 4 + Σ nguồn tăng mức tối đa trong build, trần 16:
overpower_stacks = min(16, 4 + sum(max_overpower_bonus))
#   Mọi class: Tidal Aspect (1–3, Amulet: 3 × 1.5 = 4.5 → 4, game ghi Floor) · seal Bone Breaker +4
#   Rogue: seal Legacy of the Sightless +3 · Gladiator's Triumph +4
#   Necromancer: Red Blessing +2 · Blood Wave "overfills" +2     Sorcerer: Inferno "overfills" +2
#   Warlock: Valloch +2 tối đa, +1 "overfill"
#   Skill phải ở trên bar và đã học nhánh. "Grants N stacks" chỉ nạp cho đầy, không tăng mức tối đa.
# Các dòng "+X% damage per Overpower stack" cộng thêm vào 15% gốc, tất cả vào additive_bucket_multiplier:
overpower_add_bonus = overpower_stacks * (0.15 + sum(per_stack_add_list))
# Planner luôn tính lúc đủ stack (user chốt).
# Vd 4 stack, không có dòng nào khác: +60% [+]; thêm temper +4.5% mỗi stack: 4 × 19.5% = +78% [+]
# Các dòng "[x]Y% damage per Overpower stack" nhân độc lập theo tổng stack:
overpower_mult_factor = prod(1 + (overpower_stacks * y_i))

# Boss Stagger:
# Boss miễn nhiễm khống chế (Knockdown, Stun, Freeze, Daze...) khi chưa đầy thanh Stagger.
# Khi Boss bị Stagger (thanh vàng đầy): mặc định thỏa mãn TẤT CẢ điều kiện khống chế cùng lúc.
# 1 lần Stagger = 5 giây (hằng số STAGGER_SECONDS trong calc.js).
```

### 4.3 Attack Speed & Expected DPS

```text
# Diablo 4 chia Attack Speed thành 2 rổ (Bucket 1 & Bucket 2), mỗi rổ tối đa +100% (1.0):
# - Bucket 1: mọi dòng ghi "Attack Speed" (gear, Elixir, Paragon, Ferocity, Accelerating, Moonrise, Asheara's Khanjar, Fist of the Iron Rose, Mercenary...)
# - Bucket 2: mọi dòng ghi "Cast Speed" (nhánh Cast Speed của skill, Way of the Blurring Blade 5 món...)
total_attack_speed_bonus = min(sum(as_bucket_1_list), 1.0) + min(sum(as_bucket_2_list), 1.0)

# Tốc độ đánh thực tế (Hits per second):
actual_aps = weapon_base_aps * (1 + total_attack_speed_bonus)

# Mốc Attack Speed (breakpoint), mọi class: game chạy 60 khung / giây nên 1 lần tung là số khung nguyên.
#   Có bảng đo của maxroll thì dùng bảng; chưa có thì ước tính: số khung = 1 + ceil((khung gốc - 1) / (Weapon Speed * (1 + Attack Speed)))
#   Khung gốc = arInterruptFrames[1] * 60 / flFrameRate của animation trong datamine. Chỉ hiện tốc độ tung, không nhân vào Hit.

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
dr_armor = 0.9 * (1 - 1 / (1 + effective_armor / 5100))   # giảm MỌI loại sát thương (từ Season 11, không chỉ vật lý), tiệm cận 90%

# Kháng từng hệ (Fire / Cold / Lightning / Poison / Shadow / Physical), giá trị là số kháng (không phải %):
effective_res = max(0, total_res - torment_res_penalty)
dr_res = 0.9 * (1 - 1 / (1 + effective_res / 1020))      # giảm sát thương hệ đó, tiệm cận 90%

# Tổng giảm sát thương (Total Damage Reduction) & Máu hiệu dụng (EHP):
total_dr = 1 - ((1 - dr_armor) * prod(1 - dr_sources_list))
effective_hp = max_life / (1 - total_dr)

# total_dr là phần giảm chung, chưa gồm kháng. Bị đánh bằng hệ X thì nhân thêm kháng hệ X:
total_dr_X = 1 - (1 - total_dr) * (1 - dr_res_X)

# Mỗi nguồn Damage Reduction luôn lấy mức TỐI ĐA khi đang có hiệu lực, không lấy trung bình theo thời gian:
#   giảm dần ("decays over its duration", vd Challenging Shout — Bawl 20%): lấy lúc đầu
#   "up to N%", "up to N enemies / times", "for each…": lấy mức trần (Iron Blood Aspect 29.5%)
#   "doubled while…": lấy mức gấp đôi (Cheat's Aspect 20% → 40%)
```

---

## 6. Cách các nguồn đóng góp stat

### 6.1 Gear affix & Vị trí nhân hệ số

```text
- Greater Affix (GA): +25% giá trị gốc của dòng affix đó.
- Masterwork (Quality 0–25): +1% giá trị gốc mỗi điểm, Quality 25 = +25%.
- Masterwork upgrade (nút ◆): +50% giá trị gốc, cần Quality 25, mỗi món chỉ 1 dòng (Modifier, Tempering hoặc Transfiguration). Dòng Transfiguration không có Greater; "+15 Item Quality" không nâng được (như maxroll).
- Ba phần trên cộng với nhau, không nhân: giá trị = gốc × (1 + 0.25 nếu GA + quality / 100 + 0.50 nếu upgrade).
  Vd Dex gốc 121: Quality 25 → 151 · thêm GA → ×1.50 = 182 (làm tròn) · thêm upgrade → ×2.00 = 242.
- Hiện số như game (AttributeDescriptions): "xN% … Multiplier", "+N% Damage / <hệ> / Critical Strike / Vulnerable Damage / Damage Over Time / Movement Speed"
  không có số lẻ, dòng % khác 1 số lẻ. Chỉ là cách hiện: phép tính dùng số gốc. Vd All Damage 10% × 1.25 = 12.5% → hiện "x13%", tính 12.5%.
- Aspect trên vũ khí 2-Hand +100%, trên Amulet +50%: xem §6.2a.
- Transfiguration: dòng "N%[x] <hệ> Damage" (gốc 4–5%, Quality 25 = 6.3%, thêm ◆ = 8.8%) nhân độc lập vào independent_multiplier (Multiplicative).
  Chỉ dòng "xN% All Damage Multiplier" mới cộng vào gear_elem_mult_list (rổ Gear [x]).
- Dòng +Weapon Damage trên vũ khí: cộng thẳng vào weapon_min và weapon_max (không bị pha loãng bởi rổ khác, nhưng chỉ có tác dụng trên vũ khí trực tiếp dùng để thi triển kỹ năng).
```

### 6.2a Aspect: 2-Hand +100%, Amulet +50%

```text
Chung cho MỌI aspect, MỌI class:
  giá trị = gốc × (1 + bonus ô)

  Vũ khí 2-Hand (2H)                 bonus ô = +100%  (×2.0)
  Dây chuyền (Amulet)                bonus ô = +50%   (×1.5)
  Nhẫn / Găng / Vũ khí 1-Hand / Giáp bonus ô = +0%    (×1.0)

- Áp cho mọi số random của aspect, có dấu % hay không (% damage, số stack tối đa, +Maximum resource, số giây…).
- Số cố định trong mô tả và chu kỳ "every N seconds" giữ nguyên. Số đếm (stack, charge, rank) sau khi nhân làm tròn xuống; riêng Resolve của Aspect of Dominance làm tròn lên (game ghi Floor / Ceil).
- Vd Ferocious Aspect (Maximum Ferocity +6): ô thường +6 → 10 stack · Amulet +9 → 13 · 2H +12 → 16.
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

### 6.4c Hiệu ứng cộng dồn stack

```text
- Item / aspect / charm có hiệu ứng cộng dồn ("stacking up to N times", "for each stack … up to N"): luôn tính ở số stack tối đa.
  Mô tả không ghi số tối đa thì lấy theo cơ chế game (maxroll): Ferocity tối đa 4 stack (Scoundrel's Kiss 19.5% × 4 = 78%[x]).
  Ngoại lệ Signet of Pelghain: 1 stack mỗi giây quái bị Frozen (tối đa 100), tính theo boss bị Stagger 2 lần = 10 giây: 19.5% × 10 = 195%[x].
  giá trị = giá trị mỗi stack × N (cộng trong cùng nguồn), vd Crown of Lucion: 9.75%[x] × 6 = 58.5%[x].
- "This bonus increases to N%[x] against Healthy / Injured / Crowd Controlled enemies", "is doubled against Bosses": vẫn 1 dòng,
  đủ điều kiện thì lấy mức cao.
- Chỉ áp cho đòn được nhắc tên: "Your Arrow Storms deal…", "Stun Grenades deal…", "Summon damage" không nhân vào skill khác.
- "[x] increased Critical Strike Damage" chỉ nhân đòn Crit. "less damage to you", "more Chill", "more Fury" không phải damage gây ra.
- "Lucky Hit / tỉ lệ P% deal N%[x]": tính trung bình P × N.
- Mọi chỉ số khác trong cùng câu cũng × N, vd Crown of Lucion: Resource Cost +30% × 6 = +180%.
- Cooldown của skill: cooldown = (gốc − Σ số giây giảm của Upgrade) × Π(1 − từng dòng Cooldown Reduction), tối thiểu 25%.
  Mọi dòng (chung, riêng skill, theo tag) đều nhân lũy tiến, vd 14% + 14% = 1 − 0.86 × 0.86 = 26.04% (không phải 28%).
- Resource cost của skill: cost = base_cost × (1 + Σ resource_cost_increase) × (1 − Σ resource_cost_reduction)
  (resource_cost_reduction: các dòng "X% Resource Cost Reduction" cộng chung).
```

### 6.4d Maximum resource (Energy, Fury, Mana, Spirit, Essence, Vigor, Wrath, Faith)

```text
- Maximum <resource> = (gốc + Σ "+N Maximum …") × (1 + Σ "+N% Maximum …"), chung cho mọi class.
- "Primary Resource is doubled" (Melted Heart of Selig) = +100%, cộng vào Σ %, không nhân ×2 riêng.
  Vd gốc 100, +30, +11% và Selig: 130 × (1 + 0.11 + 1.00) = 274.3.
- Hiệu ứng "per <resource> consumed / you have": tính lúc đầy (Maximum <resource>).
  Vd Beastfall Boots 0.98%[x] × 306 Energy = 299.8%[x].
- Hồi <resource> mỗi giây = (gốc + Σ N mỗi giây) × (1 + Σ % Regeneration) × (1 + Σ Resource Generation) (như maxroll Resource_Regen_Total).
  - Nguồn: dòng trên đồ / paragon + aspect, unique, glyph, bộ charm, nhánh skill (bảng `RESOURCE_FX` trong `js/rules`, `resourceFx` trong `js/classes`), lấy MAX khi build đủ điều kiện.
  - Core stat: +0.005% Resource Generation mỗi điểm. Strength: Rogue · Intelligence: Druid, Spiritborn, Warlock · Willpower: Sorcerer, Barbarian, Necromancer, Paladin.
  - "N% … Generation" của Rallying Cry, Wrath of the Berserker, Mangled Aspect, Bone Prison chỉ tăng resource sinh ra, không tăng Regeneration (theo maxroll).
- Resource Cost Reduction ở Stats = Σ nguồn đang bật cho skill đang tính (cùng số với dòng Cost ở Calculations), tối đa 100%.
```

### 6.5 Skill tree (passive)

```text
- Các nội tại (Passive) có ký hiệu [x]% trên cây kỹ năng nhân độc lập vào passive_mult_list (giá trị tăng tuyến tính theo cấp độ điểm cộng vào nội tại đó).
```

---

### 6.5b Điều kiện tự tìm trong build (mọi class)

Nguồn có điều kiện thì app tự xét, người dùng không phải tick:

- **Trạng thái** (Fortified, Barrier, Berserking, Resolve; quái Bleeding / Burning / Poisoned / Corrupted / Weakened / Feared): bật khi build có chỗ **tạo ra** trạng thái đó. Tìm trong skill trên bar + nhánh đã học, aspect, unique, charm, bonus set, cơ chế class, node Legendary, glyph. Câu chỉ **hưởng** trạng thái ("while Fortified", "to Bleeding enemies") không tính là nguồn.
- **Damage type / loại skill**: dòng "+Lightning Damage" chỉ áp cho skill Lightning. Khi xem skill khác, dòng đó tắt và ghi "không áp cho Meteor, đang tính cho Ball Lightning", không phải là thiếu điều kiện.
- **Critical Strike Chance, Damage Reduction** trong mô tả: tính luôn khi build tạo được (skill của nhánh đó phải có trên bar).
- **Bộ Set**: dòng seal / Horadric của bộ bật khi bộ đủ 2 món. Mã bộ lấy từ `Condition/X2_Talisman_Set_*_Equipped` trong datamine (mã trên dòng seal khác mã của bộ charm).
- **"Chance for X to Deal Double Damage" p%**: trung bình × (1 + p) cho skill X. **"Damage Over Time Duration" p%**: × (1 + p) cho Overtime (như maxroll).
- **Không tự bật**: hiệu ứng khi giết quái, Lucky Hit (trừ Attack Speed của One-Handed Axe Expertise), dòng "While … Charm equipped" (charm không có dòng nhóm đó để chọn). Ghi rõ lý do, tick để tính.

### 6.5c Resolve (mọi class)

```text
Có từ 1 stack Resolve: +25% Armor (cộng vào % Total Armor, KHÔNG nhân theo stack — datamine Spiritborn_Gorilla_Passive)
Stack tối đa = min(30, 8 + Σ nguồn): "Maximum Resolve … by N", "+N maximum Resolve", "Resolve Maximum Stacks", "overfill your Resolve by N"
              (aspect, unique, bonus set, dòng đồ / seal, skill trên bar + nhánh, cơ chế class)
Ferocity: cùng cách đọc, gốc 4 stack, mỗi stack +5% Attack Speed
Seal Protection thì bỏ qua mọi nguồn thêm stack
Seal Protection (đủ 4 Protection Charm): 50% Armor thay 25%, tối đa 3 stack
Glynn's Anvil: Damage Reduction = min(40%, 4% × stack) khi có Resolve
```

Tự bật khi build có nguồn cho Resolve (nhánh của skill trên bar, aspect, unique, bonus set); chưa có thì dòng "Resolve" vẫn hiện để tick tay. Paladin, Spiritborn: xem file riêng.

Hiển thị (giống Overpower, §4.2): dòng gốc ở trên, nguồn thêm stack thụt vào bên dưới, dòng nào cũng có ô tick. Bỏ tick nguồn → trừ stack của nguồn đó; bỏ tick gốc → tắt cả cụm. Ở Damage Modifiers chỉ hiện khi skill có dòng sát thương nhân theo số stack đó.

### 6.5d Nhánh đổi tag của skill (mọi class)

- "<skill> **becomes** a X Skill" / "is now a X Skill": ĐỔI tag, mất tag gốc cùng loại, lấy tag X. Cùng loại nghĩa là: nhóm skill (Basic, Core, Wrath, Macabre…; Rabies: Wrath → Core), trường phái (Cutthroat ↔ Marksman, Shock ↔ Frost ↔ Pyromancy, Abyss ↔ Hellfire…), dạng (Human / Werebear / Werewolf).
- "<skill> **is also** / is now also a X Skill": THÊM tag X, giữ tag gốc (Flurry nhánh Transporter: thêm Mobility).
- Mô tả không ghi nhưng datamine có: Boulder Dolmen's Will (Wrath → Core), Lightning Storm Hero of the Storm và Deep Freeze Glacier (hết Channeled), Claw Dash (thêm Mobility).
- Chỉ nhánh skill mới làm mất tag; aspect / unique chỉ thêm tag (như maxroll).

## 7. Chỉ số hiển thị trên bảng stats

Những con số nào cần hiện ở bảng stats, theo thứ tự:

```text
1. Final Damage = sát thương trực tiếp (luôn Crit, trừ build DoT; có Vulnerable) + Overtime (không Crit) — §4.1
2. Critical Chance
3. Expected DPS trung bình (tính theo crit_chance và actual_aps)
4. Effective Multiplier từng rổ (Main Stat, Additive, Gear Affix [x], Independent [x]) để so sánh đồ
5. Effective HP (EHP) & Total Damage Reduction (%)
```

### 7.1 Thứ tự các dòng Multiplicative

Dùng chung cho bảng Multiplicative ở Damage Modifiers và ở Calculations, mọi class. Chỉ là thứ tự hiển thị, không đổi kết quả (phép nhân).

```text
1. Season item: mọi dòng tăng sát thương riêng của season (hiện tại: Horadric)
2. Transfiguration
3. Mythic (trang bị Mythic / Unique)
4. Aspect
5. Charm - Seal: Charm, rồi bonus Set Charm, rồi Seal
6. Paragon: node Legendary
7. Glyph
8. Còn lại: Skill tree, Gem, Rune, Mercenary
```

Mỗi nhóm có 1 dòng header nhỏ ở trên (kèm tích hệ số của nhóm ở Damage Modifiers); nhóm trống thì ẩn.

Season mới: mọi nguồn tăng sát thương riêng của season đó đều xếp vào nhóm **Season item** (thêm tên nguồn vào `seasonSrc` trong `js/rules/<version>.js`). Vulnerable và Critical Strike (mặc định của game) đứng đầu.

### 7.1b Nhóm "Đòn thêm" (mọi class)

Aspect / unique / charm / bonus set tạo ra hoặc đổi một đòn riêng (Burning của Aspect of Searing Impact, echo của Deathless Visage…) không phải hệ số nhân nên không nằm trong 3 rổ. Bảng Damage Modifiers ghi ở nhóm "Đòn thêm", số là **% vũ khí** của phần đó, đặt đúng cột của đòn. Dòng ghi luôn cách ra số, vd "393.8% mỗi Meteorite × 120% × 6 = 2,835.4% vũ khí, trong 4s". Cách tìm: tháo thử từng món rồi so các đòn của skill.
Ví dụ Searing Impact: Meteorite 87.5% × 6 viên × 120% = 630% thành Burning trong 4 giây.

### 7.1c Skill bắn nhiều viên (mọi class, user chốt)

```text
- Còn đòn chính + N viên phụ → đòn chính + đủ N viên.   Vd Meteor Air Burst: 240% + 6 × 87.5%
- KHÔNG có đòn chính, chỉ có N viên / mảnh / tia giống nhau → tính 1 viên, người chơi tự nhân. Vd Barrage, Ice Shards, Spear of the Heavens
  Nhãn trong Calculations ghi "(tính 1 / N)". Bonus khác nhau theo từng viên → lấy trung bình, để × N vẫn ra đúng tổng.
- Không áp dụng (vẫn nhân số lần): đòn đánh lặp chắc chắn trúng cùng mục tiêu (Spark, Crushing Hand, Hellion Sting, The Protector, sát thương mỗi giây),
  nhiều con triệu hồi (Wolves, Ravens, Golem, Wall of Agony, Fallen Grunt).
```

### 7.2 Icon skill đổi theo Upgrade

Dùng chung cho mọi skill, mọi class (như game / maxroll).

```text
- Skill đang bật nhánh chính (Upgrade A / B / C) có icon riêng → icon skill đổi sang icon của nhánh đó.
  Nhánh do unique / set cho miễn phí cũng tính. Nhánh không có icon riêng → giữ icon gốc.
  Vd Shadow Clone + Sentry → icon xanh.
- Áp ở mọi chỗ hiện icon của skill: thanh skill, tooltip, cây Skills, Calculations, Damage Modifiers, Compare Build.
- Trên cây Skills, node của từng nhánh luôn hiện icon của chính nhánh đó.
- Nhánh phụ (Side) không đổi icon skill.
```

---

## 8. Ví dụ kiểm tra

```text
Input (Test chuẩn cho Class Rogue - Level 70, Paragon 346):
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
  main_stat_multiplier   = 1 + (4000 * 0.00125) = 6.00   (Rogue)
  additive_bucket_mult   = 1 + 5.00 = 6.00
  gear_affix_multiplier  = 1.0 * 3.0 * 7.0 * 1.55 = 32.55
  independent_multiplier = 2.80 * 2.05 * 1.55 = 8.897
  non_crit_damage        = 1570 * 1.30 * 6.00 * 1.00 * 1.20 * 6.00 * 32.55 * 8.897 * 0.20 = 5,106,377.00
  crit_damage            = 5,106,377.00 * 1.50 = 7,659,565.50
  expected_hit_damage    = 5,106,377.00 * 0.20 + 7,659,565.50 * 0.80 = 7,148,927.80
  expected_dps           = 7,148,927.80 * 1.87 = 13,368,494.99
  dr_armor               = 0.9 * (1 - 1 / (1 + 1000 / 5100)) = 0.1475   (effective_armor = 1500 - 500)
  total_dr               = 1 - (0.8525 * 0.80 * 0.85) = 0.4203
  effective_hp           = 20000 / 0.5797 = 34,502.26
```