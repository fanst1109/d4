# Công thức riêng của Sorcerer

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Sorcerer có.
> Lấy từ mô tả trong game và hàm tính của maxroll (patch 3.3.0). Code: `js/classes/sorcerer.js`.
> Quy ước: hiệu ứng cần đánh / tung skill trước thì tính đủ stack; "x% tỉ lệ" tính trung bình; phần chỉ có khi giết quái thì không tính.

---

## S1. Vũ khí và nguyên tố

```text
- Vũ khí: Staff (2 tay) hoặc vũ khí 1 tay + Focus. Focus không cộng Weapon Damage. "One-Handed" (Duelist's Aspect): chỉ khi cầm 1 tay.
- Mỗi skill thuộc 1 nguyên tố: Pyromancy = Fire, Shock = Lightning, Frost = Cold.
- Nhánh C "becomes a … Skill" đổi HẲN nguyên tố và hệ: skill không còn nhận dòng của nguyên tố cũ (Familiar: nhánh B Shock, nhánh C Frost).
- Prismatic Familiar (nhánh D): thuộc cả 3 nguyên tố, vụ nổ là Fire + 3 phần Burning / Sparking / Frostbite.
- Burning = Fire Damage Over Time, Sparking = Lightning Damage Over Time, Frostbite = Cold Damage Over Time (không Crit).
- "Pyromancy / Shock / Frost Skill": xét nguyên tố của skill. "Fire / Lightning / Cold damage": xét hệ của từng đòn.
```

## S2. Enchantments (2 ô)

```text
- 22 Enchantment của 3.3.0 chỉ tự tung thêm skill, khống chế, hồi, tạo Crackling Energy hoặc nổ khi giết quái
  → không có con số damage / buff cho nhân vật, nên không vào công thức.
- Fireball Enchantment (nổ khi giết quái): không tính.
- Spark Enchantment: tính là nguồn Crackling Energy.
- Enchantment Master (node): 2 Enchantment khác nguyên tố → 60%[x] cho hệ của mỗi cái; cùng nguyên tố → 75%[x] cho hệ đó. Tự xem 2 Enchantment đang trang bị, bảng chỉ hiện 1 dòng.
  Phần "Enchantment Potency" không tính. Dòng "Enchantment Damage" cũng không tính.
```

## S3. Crackling Energy

```text
- Tối đa 12 charges. Coi như đủ khi build có nguồn: nhánh skill trên bar tạo Crackling Energy, Spark Enchantment, Galvanic Azurite.
- 1 lần xả = 80% Weapon Damage, Lightning, không theo rank skill (data maxroll). Chỉ hiện ở Charged Bolts nhánh B (sóng điện).
- Chỉ phần Crackling Energy: Abundant Energy, Joltkeeper's, Esadora's Overflowing Cameo, glyph Charged, Ceaseless Conduit (thêm 45% × 4 khi đủ charges),
  Unstable Currents nhánh B (2.5% × 12).
- Mọi đòn khi có charges: Ceaseless Conduit 45%[x], glyph Charged, Piercing Static (Crit Damage và Attack Speed × 12).
```

## S4. Các đòn của skill

```text
Tổng = đòn chính + Σ đòn phụ + Σ Damage Over Time, mỗi thứ trúng 1 lần (như bảng của maxroll); số lần cố định thì nhân. Không có đòn chính → tính 1 viên (FORMULA §7.1c).
  đòn_i = Weapon Damage × %_i × Main Stat × rổ_i          (% theo rank skill)
- Ice Spike luôn Cold, Meteorite luôn Fire, là sát thương TRỰC TIẾP, có rổ riêng.
- Aspect of Searing Impact: thêm Burning = x% của Meteorite trong 4 giây. Là DoT: nhân các rổ của Overtime, KHÔNG Crit (user chốt).
```

| Skill | Cách đếm |
|---|---|
| Arc Lash | nhánh A: quét 2 lần |
| Charged Bolts | tính 1 bolt; số bolt = 3 + 1 mỗi nhánh phụ + nhánh A (1 + số Ferocity); nhánh C: mỗi bolt nổ thêm 1 lần |
| Chain Lightning | đòn đầu + 50% × số chain còn lại (5, +1 Upgrade1, ×2 nhánh A) khi chỉ có 1 mục tiêu; nhánh B thay bằng 180%[x] |
| Spark | số lần giật = 3 + 4 (nhánh A) + 1 + 1 (nhánh phụ) + 5 (Levin Grasp, trung bình 1–9); nhánh B gộp thành 1 đòn |
| Ice Shards | tính 1 mảnh; có 5 mảnh (+1 với Upgrade3), 50%[x] với quái Frozen; nhánh B: 1 đòn, 10%[x] × số mảnh |
| Ice Shards Upgrade4 | trung bình 10% × (số mảnh − 1) / 2 |
| Hydra | tính 1 đầu; số đầu = 3 + ⌊Overpower / 2⌋ (Upgrade2); nhánh B: 1 đầu, 20%[x] × số đầu thêm |
| Frozen Orb | vụ nổ + Frostbite; nhánh A nổ lần 2; nhánh C nổ 3 lần khi có Overpower |
| Incinerate | tính ở Intensity tối đa: 100%[x], nhánh A 200%[x]; nhánh B 3 tia |
| Inferno | Burning đủ 4 stacks; nhánh A 8 giây → ×2; Upgrade4: Burning thành Fire trực tiếp (Crit được) |
| Meteor | nhánh B: 6 Meteorite thay cho Burning |
| Flame Shield nhánh B | tính 1 Meteorite (game: 4 viên mỗi giây) |
| Ice Armor nhánh B | tính 1 Ice Spike (game: 2 mỗi giây) |
| Blizzard, Firewall | tổng DoT tăng theo thời gian (sát thương mỗi giây giữ nguyên); Ice Spike của Blizzard nổ 2 lần với quái Vulnerable |
| Firewall nhánh C | Lucky Hit 25% × 100%: tính trung bình |
| Deep Freeze | 1 nhịp + vụ nổ cuối; nhánh B cả hai thành Frostbite |
| Lightning Spear | nhánh B: 2 spear; nhánh C: đòn + vụ nổ với quái Burning |

## S5. Hiệu ứng phụ thuộc chỉ số khác

```text
Maximum Mana = (100 + Σ Maximum Mana) × (1 + Σ %), Melted Heart of Selig = +100% trong Σ % (FORMULA.md §6.4d)
- Meteor Upgrade1:            2% × (Maximum Mana − 40)                       [x]
- Searing Heat:               min(70%, 10% × Critical Strike Damage Bonus)   [x], cho sát thương trực tiếp
    Bonus = 1.5 × (1 + Σ[+] Crit Damage) × (1 + Σ[x] Crit Damage) − 1
- Aspect of Ancient Flame:    x% × Cooldown của skill (giây, sau giảm)       [x], cho Pyromancy
- Lingering Aspect:           x% × số giây Mastery còn tác dụng              [x]
- Esu's Heirloom, Bucrani's Tread: Crit Chance + x% × Movement Speed (tối đa 100%)
- Henri's Perquisition:       Main Stat + x% × Dexterity
- Emberfury:                  x% × Overpower                                 [x] cho Pyromancy, Mana Cost +10% × Overpower
- Starfall Coronet:           +⌊Overpower / 2⌋ Meteor
- Orsivane:                   x% × số Defensive (4) không có trên bar        [x]
- Fractured Winterglass:      x% × số Conjuration tối đa của các skill trên bar [x], tổng tối đa 16
    Hydra 1 (nhánh B 10) · Ice Blades 3 · Lightning Spear 1 (nhánh B 2) · Familiar 6 · Conjuration Master's Aspect +1 mỗi loại
- Tal Rasha's Iridescent Loop, glyph Elementalist, Fundamental Release: x% × số nguyên tố của các skill trên bar
```

## S6. Set và nhánh miễn phí

```text
- Habacalva's Cauldron:   7%[x] × 15 Heat cho Pyromancy · 5 món: Overheat 200%[x]
- Breath of the Frozen Sea 2 món: 70% sát thương TRỰC TIẾP đã gây ra của Frost Skill → Frostbite 12 giây (không nhân lại các rổ)
- Cain's Wild Lightning:  2 món: trung bình của 1%–125% = 63%[x]
                          5 món: tối đa 750%, lấy kết quả cao hơn của 2 lần → 1% + 2/3 × 749% = 500.3%[x], THAY cho 63% (không cộng dồn)
- Tal Rasha's Threefold Way 5 món: 2 stacks
- Tiraj's Uncanny Insight 2 món: cho miễn phí mọi nhánh phụ của 4 skill Conjuration
- Nhánh miễn phí: Hail of Verglas (Ice Shards A), Shanar's Resonance (Deep Freeze C), Gift of Frost (Ice Armor A, Armor × 1.325)
```

## S7. Giá trị trung bình và giả định

```text
- Axial Conduit, Bucrani's Resolve: tung Chain Lightning thêm trung bình (thấp nhất + cao nhất) / 2 lần
- Fists of Fate: trung bình của khoảng · Thundergod's Blessing: tỉ lệ × damage · Storm Splitter's: 45%[x] và 15%[x] tự tung lại
- Splintering Energy, Lightning Spear Upgrade3: tính ở lần trúng đầu (bonus cao nhất)
- Overwhelming Currents: mô tả không ghi số stack tối đa → tính 1 stack
- Signet of Pelghain: boss bị Stagger 2 lần = 10 stack (FORMULA §6.4c)
- Hydra, Ice Blades, Lightning Spear, Familiar là Conjuration, không phải Summon: không nhận dòng "Summon Damage"
```
