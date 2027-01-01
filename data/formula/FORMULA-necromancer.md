# Công thức riêng của Necromancer

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Necromancer có.
> Lấy từ mô tả trong game và hàm tính của maxroll (patch 3.3.0). Code: `js/classes/necromancer.js`.
> Quy ước: hiệu ứng cần đánh / tung skill trước thì tính đủ stack; phần chỉ có khi giết quái thì không tính.

---

## N1. Tag của skill (Bone / Blood / Darkness)

```text
- Dòng "Bone / Blood / Darkness / Core… Skills" tính theo tag THẬT của skill sau nhánh đã học:
  "becomes a X Skill"  → đổi tag: bỏ tag cũ, lấy tag mới        "is also a X Skill" → thêm tag, giữ tag cũ
- Đổi:  Bone Splinters, Bone Spear → Blood / Darkness   Blight, Reap → Blood       Decompose, Blood Surge → Bone
        Blood Lance, Blood Mist, Blood Wave, Hemorrhage, Bone Spirit, Bone Storm → Darkness
        Bone Prison → Darkness / Blood                  Blood Wave (nhánh 70 Essence): Ultimate → Core
- Thêm: Bone Spirit (nhánh tốn Essence) +Core           Corpse Explosion +Darkness / +Bone
        Iron Maiden +Darkness / +Blood                  Decrepify +Blood
        Skeleton Warrior +Corpse                        Golem +Macabre
        Indira's Memory: Bone Spear +Blood, Blood Wave +Bone
        Radament's Desecration 5 món: Ultimate +Macabre
- Đòn Desecrated Ground luôn là Darkness, hệ Shadow, dù skill gốc có tag nào.
```

## N2. Book of the Dead

| Nhóm | Loại (tag, hệ) | Đòn thêm từ Upgrade |
|---|---|---|
| Skeleton Warrior | Skirmisher (Bone, Physical) × 1.3 · Defender (Blood, Physical) · Reaper (Darkness, Shadow) + đòn tụ lực 150% Physical | Reaper B: 50%[x] |
| Skeleton Mage | Shadow (Darkness, Shadow) · Cold (Darkness, Cold) · Bone (Bone, Physical) | Shadow A: Corrupting 100% / 6 giây · Cold B: Blizzard 200% / 6 giây · Bone A: 2 tia × 75% |
| Golem | Bone (Bone, Physical) · Blood (Blood, Physical) + hút máu 140% · Iron (Darkness, Shadow) + Slam 200% | Bone B: gai 250% · Blood A: 5%[x] mỗi Minion khác, tối đa 50%[x] · Iron A: sóng 125% |

```text
- Đòn của Minion: part = Minion. Nhận dòng "Minion Damage" và "Summon Damage". Volatile Skeleton chỉ nhận "Summon Damage".
- % trong Book of the Dead tăng theo rank skill cùng tỉ lệ với đòn chính (riêng Slam cố định 200%).
- Damage tính cho 1 Minion đánh 1 lần. Golem nhánh Gravebloom: 3 Golem × 60%.
- Số Minion (cho hiệu ứng "mỗi Minion"):
  Warrior = 4 + 2 (Skirmisher A) + 3 (nhánh thêm Warrior) + 4 (The Undercrown) + 1 (Deathgrip)
  Mage    = 3 + 2 (nhánh thêm Mage) + 4 (The Undercrown) + 1 (The Hand of Naz)
  Golem   = 1, hoặc 3 (Gravebloom)
- Sacrifice (mô tả game): Warrior / Mage còn 50% số lượng (làm tròn xuống), Golem giảm 50%[x] damage. Bonus × (1 + Sacrificial Aspect):
```

| Sacrifice | Bonus |
|---|---|
| Skirmisher | +5% Crit Chance, +10% Attack Speed |
| Defender | +100% Resistance |
| Reaper | 40%[x] Core |
| Shadow Mage | +40 Maximum Essence, +20% Essence Regeneration |
| Cold Mage | 20% Damage Reduction |
| Bone Mage | 40%[x] khi có Overpower |
| Bone Golem | +10% Attack Speed |
| Blood Golem | +40% Maximum Life |
| Iron Golem | 15%[x] Critical Strike Damage |

## N3. Các đòn của skill

```text
Tổng = đòn chính + Σ đòn phụ + Σ Damage Over Time, mỗi đòn trúng 1 lần (như bảng của maxroll). Mảnh xương / Splinter không kèm đòn chính → tính 1 mảnh (FORMULA §7.1c).
- Corrupting = Shadow DoT, Frostbite = Cold DoT, không Crit. Kéo dài DoT: sát thương mỗi giây giữ nguyên nên tổng tăng theo thời gian.
- Blight:           đạn + Defiled Area 6 giây · nhánh Blood: vùng thành 1 vụ nổ Physical
                    Ebonpiercer: 4 tia, mỗi tia = x% × 1.5 × Defiled Area
- Blood Lance:      nhánh Blood Orb: thêm 1 lance 125% đòn chính · nhánh Shadow: Corrupting 100% mỗi giây × 3 giây
- Blood Surge:      nova + hút máu 20% · nhánh Bone: tính 1 trong 15 mảnh (10 + 5 mảnh từ quái bị hút), thay cho nova
                    nova 5%[x] mỗi quái bị hút, tối đa 50%[x] · Cruor's Embrace: 4 orb × x% nova
- Bone Storm:       tổng × (10 + giây kéo dài) / 10       (nhánh Corpse +8 giây, Osseous Gale Aspect +15 giây)
- Corpse Explosion: 1 Corpse, nhánh phụ thêm 2 Corpse · Miasma / mảnh xương (tính 1 trong 8 mảnh mỗi Corpse) thay cho vụ nổ
                    Howl from Below: vụ nổ thành đòn của Volatile Skeleton
- Iron Maiden:      1 lần khi quái gây damage + 1 lần định kỳ · nhánh Blood: 4 orb nổ
- Soulrift:         350% / 8 giây · The Unmaker: +8 giây, thêm 1 đòn x% sát thương mỗi giây
- Army of the Dead: mỗi Volatile Skeleton 1 vụ nổ
- Path of Trag'Oul: Bone Prison bắn 45 Bone Splinters, tính 1 · Will of Rathma: 1 đòn Shadow khi tung Curse
- Ring of Mendeln:  mỗi 6 đòn nổ 1 lần → cộng 1/6 vào mỗi đòn Minion · The Hand of Naz: đòn vỡ = 80% × (1 + 117%)
```

## N4. Hiệu ứng phụ thuộc chỉ số khác

```text
Maximum Essence = (100 + Σ Maximum Essence + 40 nếu Sacrifice Shadow Mage + Requiem Aspect × số Minion
                   + 10 (Bone Graft) + 20 (nhánh Bone Spirit)) × (1 + Σ %)
- Skeleton Mage Singularity:   3% × Maximum Essence               [x]
- Bone Spirit (nhánh Core):    3% × Maximum Essence               [x]
- Aspect of Bursting Bones:    x% × min(Maximum Essence, 200)     [x], cho Bone
- Gravewalker's Hand:          x% × Maximum Essence, có mức tối đa [x], cho Bone
- Henri's Perquisition:        Main Stat += x% × Dexterity
- Cult Leader:                 40% mỗi 20% Attack Speed của Minion, tối đa 5 lần [x], cho Minion
- Hulking Monstrosity:         100%[x] Golem, thêm 60%[x] mỗi nhóm Warrior / Mage đã Sacrifice
- Army of the Dead:            2% × số Minion [x] · Pile the Bodies 300%[x] (đủ stack)
- Sever:                       (10% + 1% × số Minion) là 1 hệ số [x] · 7% × Ferocity tối đa [x]
- Blood Lance (nhánh lanced):  50% × 10 quái [x], quái đầu tiên 50%[x]
- Lidless Wall:                Crit Damage × (2 + số nhóm đã Sacrifice), có mức tối đa
```

```text
Trung bình (có tỉ lệ kích):
- Aspect of Crippling Darkness, Wither: tỉ lệ × phần tăng      Fists of Fate: (min + max) / 2
- The Gloom Ward (Shadowblight mỗi 6 đòn): phần tăng / 6
Tự bật theo build:
- "Cursed": có Curse trên bar hoặc đồ tự gây Curse    - "Corrupted": có nguồn Corrupting / Frostbite
- "tiêu Corpse": có skill / nhánh / đồ dùng Corpse     - "có Minion / không có Minion": theo N2
- Word of the Blood Binder 5 món (kích hoạt 2 lần): ×2 cho Basic, Core, Ultimate hệ Blood
```

Nhánh miễn phí: Gospel of the Devotee (mọi nhánh phụ của Basic Skill), Ring of the Sacrilegious Soul (mọi nhánh phụ của Corpse Tendrils).

## Thorns

```text
Thorns = Σ "+N Thorns" (đồ, Paragon, Spiked Armor, Bone Prison Mod1 tính 1 quái, Iron Maiden Mod1) × (1 + Σ "+N% Thorns")
Iron Maiden Mod1: cộng 100% Thorns vào cả đòn khi quái đánh và đòn định kỳ (datamine SF14 = % × Weapon Damage + 100% × Thorns)
Bone Prison Mod1: 1 khúc xương vỡ = 100% Thorns
Cách nhân như Paladin (FORMULA-paladin): Thorns thay chỗ Weapon Damage, còn lại như đòn của skill, không Crit. Không tính: Thorns riêng của Skeleton Defender, Golem
```
