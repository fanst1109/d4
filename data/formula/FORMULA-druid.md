# Công thức riêng của Druid

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Druid có.
> Lấy từ mô tả trong game và hàm tính của maxroll (patch 3.3.0). Code: `js/classes/druid.js`.
> Quy ước: hiệu ứng cần đánh / tung skill trước thì tính đủ stack; phần chỉ có khi giết quái thì không tính; phần có tỉ lệ thì lấy trung bình.

---

## D1. Spirit Boons

| Boon | Hiệu ứng vào công thức |
|---|---|
| Deer 3 | 15% Damage Reduction với Elite |
| Deer 4 | +25% Deadly Strike Chance: trung bình 25%[x] (Deadly Strike = đòn ×2) |
| Eagle 1 | +10% Critical Strike Chance |
| Eagle 2 | 30%[x] Maximum Life |
| Eagle 3 | +20% Attack Speed |
| Eagle 4 | 20%[x] Critical Strike Damage |
| Wolf 4 | Ultimate dài thêm 35%: số nhát của Lacerate × 1.35 |
| Snake 1 | 5%[x] × số stack Overpower, cho Earth |
| Snake 2 | +15% Cast Speed, cho Storm |
| Snake 3 | 20%[x] cho Shapeshifting khi Berserking |

Boon còn lại (Dodge, Lucky Hit, hồi Spirit, Cooldown) không vào damage.

```text
Deadly Strike trung bình = chance × (2 × (1 + Deadly Strike Damage) − 1)      [x]
- Arioc's Needle: chance = 50% + boon Deer 4, Deadly Strike Damage 65% (gộp 1 dòng, boon không tính lần 2).
```

## D2. Dạng: Human / Werebear / Werewolf

```text
Dạng của skill = tag của skill; nhánh "… becomes a Werebear / Werewolf Skill" đổi hẳn dạng (bỏ dạng cũ).
  Grizzly Rage + Ifeh's Dire Totem: Werewolf        Wolves nhánh B: thêm Werewolf
  Debilitating Roar + Dark Howl (unique / aspect): thêm Werewolf
- "Werebear / Werewolf / Human Skill Damage":  skill thuộc dạng đó.
- "while in … form":                           dạng lúc tung skill = dạng của skill. Skill Versatile giữ dạng đang có:
                                               mọi dạng của skill trên bar (không có skill dạng nào → Human).
- "while in … form and for N seconds after":   bar có skill dạng đó → tính cho mọi skill.
- "shapeshifting into a different form":       bar có từ 2 dạng trở lên.
- Grizzly Rage nhánh C: skill Earth / Storm không phải Shapeshifting được tính là đang ở Werebear (có Ifeh's Dire Totem: Werewolf).
- Có skill Earth = bar có skill Earth, hoặc đeo rune Que (tung Earthen Bulwark): bật Fossilize / Petrify của Song of the Old Mountain, The Basilisk.
  Rune Yom (tung Petrify) cũng làm quái bị Petrify.
```

Bonus có sẵn của dạng (Shapeshifting), × (1 + 80%) khi có Shifter's Aspect; Aspect of the Shapeshifter giữ bonus của mọi dạng trên bar:

| Dạng | Bonus |
|---|---|
| Werewolf | +20% Attack Speed (và +15% Movement Speed) |
| Werebear | 15% Damage Reduction, 20% Maximum Life |
| Human | hồi Spirit và Cooldown, không vào damage |

## D3. Berserking

```text
berserking = 1 + 0.25 + Fury of the Wilds 10%      (1 hệ số, nhân riêng)
- Tự bật khi build có nguồn cho Berserking: Grizzly Rage, nhánh skill trên bar, aspect, unique, charm. Không có thì tick tay.
- Dòng "while Berserking" chỉ tính khi Berserking bật.
```

## D4. Các đòn của skill

```text
Tổng = đòn chính + Σ đòn phụ + Σ độc, mỗi đòn trúng 1 lần (như bảng của maxroll).
  đòn_i = Weapon Damage × %_i × Main Stat × rổ_i          (% theo rank skill)
- Poisoning = Poison Damage Over Time (nhận dòng DoT, không Crit). Rabies nhánh C: sát thương TRỰC TIẾP.
- Dancing Bolt = Lightning, Tectonic Spike = Physical. Dòng riêng của 2 thứ này chỉ vào đúng đòn đó.
- Đổi hệ: Claw B, Shred A, Ravens B, Wolves + Storm's Companion → Lightning.
  Aspect of the Rabid Beast: đòn trực tiếp của skill Shapeshifting → Poison.
```

| Skill | Cách tính |
|---|---|
| Hurricane | tổng 6 giây trong mô tả; nhánh A: 30%[x] × số giây |
| Lacerate | % mỗi nhát × số nhát; số nhát = (10 + 5 + 7 theo nhánh) × 1.35 nếu có boon Wolf 4 |
| Lacerate "Damage Bonus to Target" | 5% × (số nhát − 1) / 2 (trung bình các nhát) |
| Landslide | tính 1 pillar (FORMULA §7.1c); số pillar (3, nhánh +2, +1, thêm tối đa 2 theo Overpower); nhánh B: trung bình 120%, 90%, 60%… |
| Lightning Storm nhánh B | 50%[x] × số tia tối đa |
| Storm Strike | nhánh C: các lần nảy trúng cùng 1 mục tiêu, 150%[x]; nhánh A: tính lần nảy cuối |
| Shred | đủ 3 đòn combo; Waxing Gibbous: thêm 0.33 + 0.33² + 0.33³ + 0.33⁴ |
| Cataclysm | 1 tia sét + 1 Twister (nhánh A gấp đôi, thêm Dancing Bolt trung bình 20% × 3 tia) |
| Pulverize nhánh B | Tectonic Spike thay cho đòn thường |
| Rabies "Enhanced" | 1000%[x] (cuối thời gian bệnh), chỉ cho phần Poisoning |

## D5. Buff của skill (khi skill trên bar)

| Skill | Buff |
|---|---|
| Grizzly Rage | đủ stack 150%[x] (nhánh B 200%[x]), +20% Armor (+15% nhánh phụ), Berserking; nhánh C 35%[x] cho Earth, Storm |
| Grizzly Rage + Ifeh's Dire Totem | 162.5%[x] Critical Strike Damage, 162.5%[x] Poisoning; Spirit Cost Reduction thay cho Armor |
| Petrify | [x] Critical Strike Damage theo rank (rank 1: 15.4%), nhánh Human +10% |
| Debilitating Roar | 25% Damage Reduction (nhánh Werebear +5%), Upgrade3 20% Maximum Life; nhánh A tất cả × 1.5 |
| Wolves Upgrade4 | +20% Attack Speed (nhánh A gấp đôi) |

## D6. Companion

```text
Số con: Wolves 2 (+1, nhánh A +2) · Ravens 1 (+2, nhánh A +2) · Poison Creeper 1 (+1)
  mỗi loại +1 từ: Aspect of the Stampede, Accord of the Wilds, Nafain's Bestiary 5 món
- Passive = % × số con (Ravens nhánh A đánh nhanh gấp đôi: × 2). Active của Wolves × số con; Ravens, Poison Creeper không nhân.
- Shepherd's Aspect, "Damage Reduction per Companion": × tổng số con của skill trên bar + Bear của Nafain's Bestiary.
- "Summon Damage" tính cho Companion.
```

## D7. Hiệu ứng phụ thuộc chỉ số khác

```text
Maximum Spirit  = (100 + Σ Maximum Spirit / Resource + 100 nếu boon Deer 2) × (1 + Σ %)
Maximum Resolve = 8 + 2 (Aspect of Glynn's Anvil) + Σ dòng Resolve
- Storm Shepherd's Call 5 món:   2.5% × Maximum Spirit, tối đa 500%          [x], cho Storm
- Storm Shepherd's Call 2 món:   Double Cast 20% + Triple Cast 5% → trung bình 30%  [x], cho Storm
- Might of the Den Mother 2 món: 4% × 20 stack                              [x]
- Might of the Ursine:           11.7% × Maximum Resolve                    [x], ở dạng Werebear
- Mark of the Old Wolf: đòn trực tiếp Werewolf + 50% × Damage Over Time, tối đa 50% [x];
                        Poisoning Werewolf + (Attack Speed + Critical Strike Chance), tối đa 50% [x]
- Fractured Runestone:           65%[x], từ 4 stack Overpower 130%[x] Critical Strike Damage, cho Earth
- Dirge of Airidah:              gấp đôi với quái Vulnerable / bị khống chế, cho Storm
- Thundergod's Blessing, Fists of Fate: giá trị trung bình
```

Nhánh miễn phí: Greatstaff of the Crone (Claw A, B, C), Greenwalker's Oath (Poison Creeper A), Khamsin Steppewalkers (Earthen Bulwark B), Nafain's Bestiary 5 món (Upgrade1–4 của Companion).
