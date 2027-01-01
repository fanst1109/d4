# Công thức riêng của Warlock

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Warlock có.
> Lấy từ mô tả trong game và hàm tính của maxroll (patch 3.3.0). Code: `js/classes/warlock.js`.
> Quy ước: hiệu ứng cần đánh / tung skill trước thì tính đủ stack; phần chỉ có khi giết quái thì không tính; tỉ lệ % kích thì lấy trung bình.

---

## W1. Vũ khí, tài nguyên, tag

```text
- Main Stat = Willpower. 1 vũ khí 1 tay + Focus, hoặc 1 vũ khí 2 tay (Sword / Axe / Mace).
- Wrath: 100. Dominance: 30.
  Maximum Wrath     = (100 + Σ Maximum Wrath + 40 × Potency nếu chọn Ritualist) × (1 + Σ %)
  Maximum Dominance = (30 + Σ Maximum Dominance + 40 nếu Aspect of Authority, × bonus ô đồ §6.2a) × (1 + Σ %)
  Σ % gồm 50% của Metamorphosis nhánh A; Wrath thêm 100% của Melted Heart of Selig (FORMULA.md §6.4d).
- Nhánh đổi tag thì BỎ tag cũ (Abyss ↔ Hellfire, Lesser ↔ Greater Demon…): nguồn theo tag tính theo tag sau khi đổi.
- Skill có tag Summon: 4 Command, Tortured Wretch, Wall of Agony, Bombardment, Rampage, Infernal Breath, Profane Sentinel,
  Terror Swarm, Sigil of Summons, Command Fallen, Fiend of Abaddon.
```

## W2. Trạng thái

Tự bật khi build có nguồn, tắt / bật tay ở Calculations.

| Trạng thái | Hiệu ứng | Nguồn |
|---|---|---|
| Demonform | +30%[+] Demonology, +20% Maximum Life. Dòng "Demonform Damage Bonus" chỉ cho skill Demonology | Metamorphosis, Command Abodian, nhánh Demonform của skill Archfiend, Hellion Sting C |
| Volatility | +50%[+] Hellfire. Dòng "Volatility Damage Bonus", "empowered by Volatility" chỉ cho skill Hellfire | Sigil of Chaos, Hellbrand Signet, Hell Fracture (Upgrade1), nhánh Demonform của Rampage, Infernal Breath (Upgrade2), Metamorphosis B, Ritualist, Aspect of Lava |
| Shadowform | Bật các dòng "while in Shadowform" (mọi damage) | Nether Step, Sigil of Subversion, Molten Bomb C, Metamorphosis C, Command Laalish |
| Hex | hệ số [x] cho skill Abyss (dưới đây) | Doom, Sigil of Subversion, Mastermind Fragment B, Ritualist |

```text
hex = 1 + (0.15 + Σ Hex Damage Bonus) × số stack × phần máu quái đã mất
  số stack = 3 (4 với Ritualist Fragment A)
  phần máu đã mất = 20% khi quái Healthy · 65% khi không Healthy cũng không Injured · 100% khi Injured
Shadowform tối đa = min(14, 6 + 6 (Aspect of Deeper Shadows, × bonus ô đồ §6.2a) + 4 (Unfathomable Fragment; 8 với Rictus of Terror))
```

## W3. Soul Shard (1 Shard + 1 Fragment)

Potency = 1 + 133.38% nếu có The Hemat Stone (chỉ Command Valloch, Ritualist Shard và Fragment).

| Shard | Shard | A | B | C |
|---|---|---|---|---|
| Legion | Lesser Demon +25% Cast Speed | Ae'grom cleave 90%[x]; Command làm nổ Lesser Demon | 20%[x] Demonology | Lesser Demon +5% tỉ lệ Eviscerate |
| Vanguard | Trong Demonform, skill Archfiend gọi thêm quỷ (1 đòn phụ) | Abodian +50% Cast Speed, 6 Brimstone khi xuống | 30%[x] skill Hellfire + Demonology trong Demonform | 25% sát thương Hellfire đã gây ra, trong 2 giây |
| Mastermind | 30%[x] Abyss trong Shadowform | 20%[x] Abyss không Recast | 35%[x] Abyss Summon với quái Hex; Recast −20% cost | 2.5%[x] × Maximum Dominance cho Abyss Greater Demon Summon |
| Ritualist | 3.5%[x] × Overpower × Potency cho Occult | 25% × Potency sát thương Occult Abyss đã gây ra | 10%[x] × Potency × 3 stack cho Hellfire; Occult Hellfire luôn có Volatility | 25%[x] × Potency Occult Hellfire với quái Hex; Occult Abyss + Volatility nổ thêm 50% × Potency |

Đòn phụ của Vanguard: Rampage 128%, Infernal Breath 30%, Tyrant's Grasp 2 × 100%, Profane Sentinel 230%, tăng theo rank của skill.

## W4. Các đòn của skill

```text
Tổng = đòn chính + Σ đòn phụ + Σ Damage Over Time, mỗi đòn trúng 1 lần (đòn có số lần cố định thì nhân số lần).
Molten Bomb C, Hell Fracture B, Bombardment, Dread Claws không có đòn chính → tính 1 viên / vuốt (FORMULA §7.1c).
- Eviscerate = Bleeding (Physical Damage Over Time) 12 giây × tỉ lệ kích.
  Rampage "Elite Hit Chance": 100% với Elite · Hellion Sting "Eviscerate": tỉ lệ × 1.4.
  Aspect of Mutilation: + (1 − tỉ lệ) × 30% Bleeding đó, trong 3 giây.
- Brimstone luôn là Fire. Aspect of Lava: + 340% Brimstone trong 5 giây (Damage Over Time).
- Dread Claws A: 8 vuốt chia 4 lượt, lượt sau hơn lượt trước 30%. Tính 1 vuốt trung bình: % × (1 + 1.3 + 1.6 + 1.9) / 4.
- Hellion Sting C: đòn thứ 4 là Cleave → 3/4 đòn thường + 1/4 Cleave.
- Hell Fracture: 1 lần nổ + 2 lần nổ lại (Upgrade4: 3 lần).
- Apocalypse nhánh A: 666%[x] cho vụ nổ cuối khi Channel đủ · nhánh B: Annihilation 200 stack × 15%[x].
- Infernal Breath B: vụ nổ 20%[x] × 10 lần trúng.
```

## W5. Hiệu ứng phụ thuộc chỉ số khác

```text
- Seed of Horazon:       0.69% × Maximum Wrath              [x], Demonology
- Dirge of Odium:        0.65% × Maximum Wrath              [x], Basic
- Dynamism:              2% × Maximum Dominance             [x], Demonology trong Demonform · ngoài Demonform: 85%[x] Summon
- Wall of Agony:         2% × Maximum Dominance             [x] (Upgrade3)
- Night Terror:          10.4% × 2 (Stealth) × Shadowform   [x], Abyss
- Moloch's Beating Flame: 17.33% × số skill Hellfire trên bar (tối đa 4)  [x], Hellfire có Volatility
- Aspect of Heresy:      14% × số skill Occult trên bar (tối đa 4)        [x]
- Aspect of Scorching Heat / Fathomless Dark: 85% × Damage Reduction từ Fire / Shadow Resistance  [x], Hellfire / Abyss
- Brutal Aspect:         185% × min(100%, Attack Speed)     [x]
- Aspect of Calamity:    Crit Chance +20% × stack Hex
- Metamorphosis A:       5% × số quỷ triệu hồi (theo skill trên bar, tối đa 15)  [x]
- Metamorphosis Upgrade1: 1% × (Maximum Life thêm / 1499)   [x], Greater Demon
- Fulcrum of Mefis:      2 món 200%[x] · 5 món 2% × 100 stack [x] Demonology
- Flesh of Abaddon:      2 món 2% × 100 stack [x], ×2.5 khi đủ 5 món · 5 món 66%[x] Volatility
- Rite of the Nameless:  2 món 200%[x] · 5 món 200%[x] (gấp đôi khi Power Within: mặc định tắt)
```

Nhánh miễn phí: Metamorphosis (nhánh A hoặc không nhánh: skill Archfiend chưa chọn nhánh chính thành bản Demonform), Scourge of Duriel (Umbral Chains B), Elegy (Blazing Scream A), Thrice-Woven Nightmare (Terror Swarm B), Kabraxis' Will (Wall of Agony A), Sire of Sin (Infernal Breath B), Hellbrand Signet (Sigil of Chaos A), Infernal Homunculus (Upgrade2 của skill Archfiend), Hand of Apotheosis (mọi nhánh phụ của Metamorphosis).
