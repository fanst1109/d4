# Công thức riêng của Spiritborn

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Spiritborn có.
> Lấy từ mô tả trong game và hàm tính của maxroll (patch 3.3.0). Code: `js/classes/spiritborn.js`.
> Quy ước: hiệu ứng cần đánh / tung skill trước thì tính đủ stack; phần chỉ có khi giết quái thì không tính. Thorns: mục "Thorns" ở cuối file.

---

## SB1. Vũ khí và Spirit Hall

```text
- 1 vũ khí 2 tay (Quarterstaff / Glaive / Polearm), không có Offhand. Mọi skill dùng vũ khí này.
- Hệ damage theo thú: Jaguar = Fire · Eagle = Lightning · Gorilla = Physical · Centipede = Poison. Nhánh C đổi sang hệ của thú khác.
- Primary Spirit Hall: MỌI skill có thêm tag của thú đó.
```

| Thú | Primary | Secondary |
|---|---|---|
| Jaguar | 3%[x] × 5 stack (Beat Strike không tính) | Ferocity tối đa +1, là nguồn Ferocity |
| Eagle | Storm Feather (không tính) | 20%[x] với quái Vulnerable · Crit Chance +5% |
| Gorilla | 150% Thorns mỗi lần đánh bằng skill Gorilla | Resolve tối đa +2 · +50% Armor |
| Centipede | đòn độc phụ (không tính) · Damage Reduction × 8 | hồi máu |

```text
Thêm tag thú cho mọi skill:
  Harmony of Ebewaka: thú của Secondary          Wumba's Embrace 5 món: Gorilla
  Wushe Nak Pa: thú của mỗi Ultimate trên bar    Bliss of the Multitude 2 món: thú của Ultimate trên bar
Thêm loại skill:
  Wushe Nak Pa: The Seeker = Focus · The Hunter = Mobility · The Devourer = Potency · The Protector = Defensive
  Rod of Kepeleke: Core Skill = Basic Skill
"per Spirit type" (Harmony 32.5%[x], Bliss 15%[x]) = N% × số thú mà skill đang tính có.
Loyalty's Mantle: chỉ khi Primary và Secondary cùng thú → bonus Secondary × 2; skill có Base Spirit là thú đó: 78%[x], cost −78%.
```

## SB2. Ferocity

```text
Attack Speed += 5% × stack
stack tối đa = 4 + Ferocious Aspect 6 + Secondary Jaguar 1 (Loyalty's Mantle: 2) + Ravager (nhánh phụ) 2 + The Hunter (nhánh A) 2
             + Rezoka's Rage 5 món 2 + dòng seal "maximum Ferocity"
- Tự bật khi build có nguồn, luôn tính đủ stack. Không có nguồn thì tick tay ở Calculations.
- Nhân theo số stack: Rezoka's Rage 5 món 25%[x] · The Hunter nhánh B 20%[x] · Rake: đòn đầu +5%, cost −2 · Aspect of Plains Power 12%[x].
- Chỉ cần có Ferocity: Peacemonger's Signet, Ring of the Midday Hunt, Great Storm Aspect.
```

## SB3. Resolve

```text
stack tối đa = 8 + Secondary Gorilla 2 (Loyalty's Mantle: 4) + Aspect of Glynn's Anvil 2 + Aspect of Tenacity 5 + The Hunter (nhánh C) 4 + dòng đồ, trần 30
Có Resolve: +25% Armor.
Glynn's Anvil: Damage Reduction 4% × stack, tối đa 40%.        Glyph Colossal: 2%[x] × stack.
Cần có Resolve: Kinetic Suppression, Potent Exchange, dòng "Damage when Spending Resolve", The Protector nhánh B (100% × 3 stack).
```

## SB4. Các đòn của skill

```text
Basic Skill: đòn thường + đòn thứ 3 (2 dòng riêng).
  Sepazontec: chỉ còn đòn thứ 3; cứ 3 lần tung có 1 lần đánh 3 nhịp → × (1 + 1 + 3) / 3 = 5/3
  Thrash nhánh A: 30% cơ hội ra thêm đòn thứ 3 → pct × 30%, riêng dòng này 20%[x]
Crushing Hand nhánh A: 12 đòn × 36%, mỗi lần thứ 3 mới có → chia 3
Quill Volley: tính 1 lông 25% (có 5, +2, +2), × 2 nếu lông bay về (FORMULA §7.1c)
Razor Wings: 160% × 2 (đi và về); nhánh A 20%[x] × 5 Spirit Storm
Rushing Claw: 160% cho 2 nhát; đủ 4 Charge thêm 1 nhát 80%; nhánh B 50%[x] × số Charge tối đa
The Hunter: nhánh B thêm 5 nhát → 200% × 12 / 7
The Protector: 140% mỗi 1.5 giây → số nhịp = thời gian / 1.5
Pestilent Swarm: Poison, sát thương trực tiếp. Aspect of Infestation thêm 80% dưới dạng Poisoning 6 giây.
Spirit Storm: Lightning, sát thương theo thời gian 2 giây. Aspect of Endless Talons thêm 120% trong 3 giây.
Aspect of Turbulence / Scorn of the Earth: Soar thêm 1 Vortex chỗ đáp, không ăn phần tăng riêng của Soar.
The Devourer nhánh A: 210% là TỔNG 6 giây (datamine: 35% mỗi giây), dù mô tả ghi "per second".
```

## SB5. Hiệu ứng tính khác mô tả ngắn

```text
Fists of Fate             trung bình (1% + 390%) / 2
Arioc's Needle            Deadly Strike Chance 50% × 65%[x]
Thundergod's Blessing     25% cơ hội × 455%[x], chỉ Lightning với quái Close
Widow's Web               Crit Chance × (260% − 1), chỉ phần Poisoning
Rod of Kepeleke           Core: cost 0, chắc chắn Crit, Critical Strike Damage 0.78%[x] × Vigor tối đa
Sunstained War-Crozier    Focus Skill có đủ nhánh phụ · Potency 45.5%[x] × 5 khi bar có Focus Skill
Convergence               min(100%, 7.5% × Σ phần tăng damage của 6 hệ)
Viscous Shield            tính Barrier = 100% Maximum Life
Aspect of Unyielding Hits Weapon Damage += min(2000, 30% × Armor của đồ)
Aspect of Fleet Wings     35%[x] × Movement Speed (100% gốc + dòng đồ, trần 200%)
Block Chance = dòng đồ / paragon / seal + Spiked Armor + Bulwark + Reactive Armor + Interdiction 3% × Resolve + Wumba's Embrace (3) 30%
             + lúc bật: Armored Hide (theo rank) + Rock Splitter Side1 15% + Payback Side4 20%    (tối đa 100%)
Aspect of Redirected Force Critical Strike Damage = 60%[x] × Block Chance × 2
"lasts N% longer" (độc)   tính là N%[x] cho phần Poisoning
```

## SB6. Chưa tính

```text
Thorns tự nổ khi bị đánh / Block / né (Bristleback, xung của Wumba's Embrace, Tormentor's, Needleflare) · Free Strike của Rock Splitter · Storm Feather · Beat Strike · Mystic Circle nổ · đòn phụ của đồ (firestorm, nova…) · Touch of Death nhánh B (nổ 150% khi swarm bị thay)
Prodigy's Tempo (+5 rank) · giảm Cooldown của Loyalty's Mantle · Craze of the Dead God: chỉ trừ 19.5%, chưa đổi sang Poisoning
```

## Thorns

```text
Thorns = Σ "+N Thorns" × (1 + Σ "+N% Thorns") × Π (1 + các dòng [x])      (datamine: Thorns_Flat_Total)
  +N : đồ, Paragon, Wumba's Embrace (2) 10,000, Spiked Armor, Lapa's Scripture × 20 stack (build có Resolve), Rock Splitter A, Scourge C (tính 1 quái)
  +N%: seal và Horadric Wumba's Embrace, The Devourer Side4 50%, Armored Hide Side2 20%, Payback C 30%, Spiney Skin 100%
  [x]: Toxic Skin Side2 20%[x], Wumba's Embrace (2) 60%[x]
1 đòn Thorns = Thorns × % của đòn × chỉ số chính × các rổ của skill (Physical) × hệ số riêng của Thorns
  cách nhân như Shield of Retribution (maxroll): Thorns thay chỗ Weapon Damage, nhưng KHÔNG Crit
  hệ số riêng: Razorplate 30% × 325% (trung bình)
```

| Đòn | % Thorns (rank 1, tăng theo rank) |
|---|---|
| Rock Splitter A | đòn thứ 3: 100% |
| Crushing Hand B | 150% |
| Scourge C | 200% × 3 lần (ngay + mỗi 0.75 giây trong 1.5 giây) |
| Armored Hide B | lúc bật 200% + Evade xuyên qua quái 300% |
| The Protector Side4 | 350% mỗi 1.5 giây, không tăng theo rank |
| Payback + Bristling Vengeance | 150%, không tăng theo rank |
| Primary Spirit Hall Gorilla | 150% mỗi lần tung skill Gorilla có đòn đánh, không tăng theo rank. Wumba's Embrace (5): × 3.5 = 525% |
| Balazan's Maxtlatl | 195% mỗi lần tung + độc 100% của đòn đó trong 3 giây × 4 (đủ stack) |

- Armored Hide B: app tính 1 lần Evade cho mỗi lần bật. Build Evade liên tục trúng nhiều lần trong lúc Armored Hide còn bật → tự nhân thêm.
- Hesha e Kesungi: bật khi The Protector ở trên bar, hoặc có Bliss of the Multitude (5) và 1 skill Gorilla trên bar (bộ này tự gọi The Protector, 5% mỗi lần tung, kéo dài 10 giây; tính lúc đang có).
