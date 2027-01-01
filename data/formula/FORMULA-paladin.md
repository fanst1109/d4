# Công thức riêng của Paladin

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Paladin có.
> Lấy từ mô tả trong game và hàm tính của maxroll (patch 3.3.0). Code: `js/classes/paladin.js`.
> Quy ước: hiệu ứng cần đánh / tung skill trước thì tính đủ stack; phần chỉ có khi giết quái thì không tính.

---

## P1. Vũ khí và Shield

```text
- 1 vũ khí 2 tay, hoặc 1 vũ khí 1 tay + Shield. Weapon Damage chỉ lấy từ Mainhand; Shield chỉ có Armor và 20% Block Chance gốc.
- Blessed Shield, Clash, Shield Bash, Shield Charge bắt buộc có Shield: không cầm Shield thì sát thương = 0.
- 1 Strength = 0.1625% sát thương skill.
```

## P2. Oath (chọn 1)

| Oath | Hiệu ứng |
|---|---|
| Zealot | Zealot Skill Crit → echo 45% sát thương của skill, lặp theo từng stack Fervor. Đủ Fervor: 15% Damage Reduction |
| Juggernaut | Khi có từ 8 Resolve: 100%[x] cho Juggernaut Skills. Aspect of the Juggernaut's Covenant CỘNG vào hệ số này (100% → 200%) |
| Judicator | Basic Skills gắn Judgement; Core Judicator Skills kích nổ. 80%[x] mọi sát thương lên quái bị Judge. Judgement chỉ trúng 1 quái: 100%[x] |
| Disciple | Disciple Skill có Cooldown → dạng Arbiter. 100%[x] cho Disciple Skills khi ở dạng Arbiter. Wing Strikes được tính là Disciple |

```text
echo (Zealot) = 45% × Fervor × Σ đòn của skill × Critical Strike Chance     (trung bình; Critical Strike Damage nhân như đòn thường)
  Aspect of the Zealot's Covenant: 120%[x] cho echo, +1 Fervor tối đa.
```

## P3. Trạng thái

| Trạng thái | Có khi | Giá trị tính |
|---|---|---|
| Fervor | Zealot Oath + Zealot Skill trên bar, hoặc Advance nhánh A | 3 stack (+1 Zealot's Covenant) |
| Resolve | Juggernaut Oath, hoặc skill / aspect / set cho Resolve | 8 stack (+2 Glynn's Anvil, +2 Righteous Will, + dòng "Resolve Maximum Stacks"), tối đa 30 · có Resolve: +25% Armor |
| Judgement | Judicator Oath + Basic Skill trên bar, hoặc skill / nhánh ghi "Judges enemies", "applies Judgement" | nổ 80% Weapon Damage hệ Holy, không tăng theo rank |
| Arbiter | Arbiter of Justice trên bar, hoặc Disciple Oath + Disciple Skill có Cooldown | Wing Strikes 200% Weapon Damage hệ Holy, không tăng theo rank |
| Weakened | skill / nhánh / đồ gây Weaken | bật các dòng "Weakened enemies" |

```text
- Judgement, Wing Strikes, Blessed Spear (20%) là đòn riêng: không nhận bonus ghi cho skill đã tạo ra nó.
  Judgement chỉ là Judicator khi chọn Judicator Oath; Wing Strikes chỉ là Disciple khi chọn Disciple Oath.
- Nhánh "becomes a … Skill" đổi loại skill: tag mới THAY tag cũ (vd Shield Charge nhánh A là Core, không còn là Valor).
- Dòng "Damage when Spending Resolve": chỉ Juggernaut Skills, cần Juggernaut Oath và từ 8 Resolve.
```

## P4. Aura (khi skill trên bar)

```text
hiệu quả = giá trị theo rank × (1 + Σ Aura Potency × 1.15 nếu có nhánh Potency của Aura đó)
  Σ: dòng "Aura Potency" và "<tên Aura> Potency" · Cathan's Iron Conviction 2 món 40% · Sanctis of Kethamar 30% (dạng Arbiter)
     Sundered Night 117% (đứng trong Consecration)
```

| Skill | Buff |
|---|---|
| Fanaticism Aura | 5% Attack Speed và 2% Critical Strike Chance mỗi stack, 4 stack (nhánh Upgrade2: 5) · nhánh A: 6%[x] Critical Strike Damage |
| Defiance Aura | 50% Armor · nhánh A: 10%[x] khi có Resolve |
| Holy Light Aura | Passive nhân thêm (1 + Attack Speed cộng thêm) · Dawnfire thay Passive bằng 390% hệ Fire |
| Consecration | nhánh A: 7%[x], giảm 15% cost |
| Aegis | 30% Armor, 30% Block Chance |
| Clash | 30% Block Chance (Upgrade4 ×1.25) · nhánh B: thay bằng 30% Critical Strike Chance |
| Rally / Zenith / Advance | nhánh phụ +5% Critical Strike Chance |

## P5. Hiệu ứng theo chỉ số khác

```text
Block Chance = Shield 20% + dòng đồ / paragon + Clash + Aegis + Blessed Shield (Upgrade3) + Spiked Armor + Bulwark + Interdiction 3% × Resolve    (tối đa 100%)
Shield Bearer (node)        ×(1 + 110% × Block Chance)
Blessed Shield (Upgrade1)   ×(1 + 75% × Block Chance)
Redirected Force            Critical Strike Damage ×(1 + 2 × 60% × Block Chance)
Castle (node)               ×(1 + 125% × Damage Reduction từ Armor), tối đa 150%
Preacher (node)             ×(1 + 65% × Attack Speed cộng thêm) · +15% Attack Speed cho Zealot Skills
Fervent (node)              Critical Strike Damage ×(1 + 35% × Fervor) · +3% Critical Strike Chance × Fervor
Jacques' Fervor             ×(1 + 30% × Fervor)
Sentinel (glyph)            ×(1 + 1.5% × Resolve)          Feverous (glyph)   ×(1 + 5% × Fervor)
Mantle of the Grey          ×(1 + 7.8% × Resolve, tối đa 16): Juggernaut Skills, cần Juggernaut Oath và từ 8 Resolve
Fortress (Upgrade3)         ×(1 + 2% × Resolve): Juggernaut Skills   Clash (nhánh C)   ×(1 + 8% × Resolve, tối đa 16)
Judgment of Auriel          ×(1 + 2 × 0.87% × rank Arbiter of Justice) khi ở dạng Arbiter
Cathan's Iron Conviction 5  80%[x] · 0.5%[x] × tổng rank 3 Aura
Heaven's Radiant Fire       2 món 12.5%[x] × 5 · đủ 5 món THAY bằng 25%[x] × 20 = 500%[x]
Light's Epiphany 5          500%[x] cho Disciple Skills (mọi Ultimate thành Disciple), cần Arbiter of Justice trên bar
```

## P6. Các đòn của skill

Số % ở rank 1. Nhánh ghi "thay" thì bỏ đòn gốc. Nhiều đòn phụ kèm đòn chính: tính tất cả trúng 1 quái. Không có đòn chính (Blessed Hammer C, Spear of the Heavens, Holy Light Active, tia của Heaven's Fury): tính 1 (FORMULA §7.1c).

| Skill | Gốc | Nhánh |
|---|---|---|
| Advance | 105% | B 136.5% · C 230% (thay) |
| Blessed Hammer | 115% | A thêm 3 × 46% · C 3 × 67.1% (thay) |
| Blessed Shield | 216% | A kích nổ Judgement · B 270% · C 378% (thay) |
| Brandish | 75% | A 120% · B 127.5% (thay) · C thêm 52.5% |
| Clash | 115% | B 155.2% (thay) |
| Condemn | 240% | B 420% (thay) |
| Consecration | 75% mỗi giây × 6 giây | Upgrade2 ×1.35 thời gian · C 3 giây, mỗi giây +20%, nổ thêm 90% |
| Purify | không có | A Judgement · C 380% |
| Spear of the Heavens | 4 × 160% + 4 × 120% nổ | A thêm 3 × 120% mỗi giây × 12 giây · B 8 giáo · C 385.6% + 385.6% (thay) |
| Holy Bolt | 90% | A 135% · B 120% · C 315% (thay) |
| Divine Lance | 2 × 110% | A thêm 2 × 38.5% · B thêm 2 × 82.5% · C 110% + 550% (thay) |
| Zeal | 80% + 3 × 35% | A +4 đòn · C +2 đòn · Upgrade1 +2 đòn |
| Shield Bash | 205% | A 348.5% (thay) · B 451% + 307.5% quái phía sau |
| Shield Charge | 180% | A 216% · B nova 180% Holy · C 315% (thay) |
| Falling Star | 80% + 240% | A tiếp đất 4 × 105% · B tiếp đất 559.9% · C 180% + 60% (thay) |
| Holy Light Aura | Active 2 × 320% · Passive 45% mỗi nhịp | A Judgement |
| Arbiter of Justice | 600% + Wing Strikes | B Judgement · C thêm 10 Blessed Spear |
| Heaven's Fury | 60% mỗi tia + 200% mỗi giây quanh người | A 3 × 57% · B 5 × 78% · C 1260% + 105% mỗi giây (thay) · Sunbrand +3 tia |
| Zenith | 550% + 500% | B 192.5% + 500% · C 1100% + 825% (thay) |

```text
- Hệ sát thương: theo skill, riêng các nhánh sau đổi hệ (tag Damage_Override_* của datamine):
  Blessed Shield C (Shield of Retribution), Divine Lance B, Falling Star B → Physical; Advance C, Shield Charge B → Holy.
- Shield of Retribution: là Juggernaut Skill (không còn Judicator), không kích nổ Judgement.
- Retribution không tính. Đòn Thorns: Shield of Retribution · Fortress C 500% mỗi giây × 8 giây (Upgrade4 +4 giây, A × 50%) · nova của Defiance Aura C 500%. Chỉ Shield of Retribution có Crit, 2 đòn kia không Crit.
- Các đòn Thorns (ví dụ là xung của Shield of Retribution; cách nhân theo maxroll: Thorns thay chỗ Weapon Damage, còn lại như đòn của skill, có Crit):
  1 xung = Thorns × 70% (tăng theo rank) × Strength × các rổ của skill × hệ số riêng của Thorns
  Thorns = Σ "+N Thorns" (đồ, Paragon) + Spiked Armor + Lapa's Scripture × 20 stack (có Juggernaut Oath)
           + Clash A + Defiance C (skill trên bar), × 1.4 nếu có Aegis C
  Hệ số riêng: Defiance C 75%[x] × Aura Potency · Clash A 20%[x] (× 1.25 với Upgrade4) · Razorplate 30% × 325%
  Tính đủ 6 xung trong 3 giây (datamine: 0.5 giây × 6), quái đứng trong vùng suốt đường bay.
- Death or Glory (Zeal nhánh B, miễn phí với Red Sermon): coi như luôn mất Life → 70%[x] và +20% Critical Strike Chance cho Zeal.
```

## P7. Nhánh được cho miễn phí

```text
Red Sermon: Zeal nhánh B. Judgment of Auriel: cả 3 nhánh chính của Arbiter of Justice.
Cathan's Iron Conviction 3 món: mọi nhánh của Defiance, Fanaticism và Holy Light Aura.
```
