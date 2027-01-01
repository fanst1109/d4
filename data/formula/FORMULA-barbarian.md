# Công thức riêng của Barbarian

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Barbarian có.
> Lấy từ mô tả trong game và hàm tính của maxroll (patch 3.3.0). Code: `js/classes/barbarian.js`.
> Quy ước: hiệu ứng cần đánh / tung skill trước thì tính đủ stack; phần chỉ có khi giết quái thì không tính.

---

## B1. Vũ khí dùng cho skill (Arsenal)

```text
- 4 ô vũ khí, 3 bộ: Dual Wield (Mainhand + Offhand) · Two-Handed Bludgeoning · Two-Handed Slashing.
- Mỗi đòn chỉ dùng 1 bộ. Weapon Damage = TỔNG vũ khí trong bộ (Dual Wield = 2 vũ khí 1H, FORMULA §4 bước 1).
- Skill bắt buộc loại vũ khí:
  Bash: mọi vũ khí của bộ là Mace           Hammer of the Ancients: Two-Handed Bludgeoning
  Rend, Flay, Rupture: vũ khí lưỡi (Sword / Axe / Polearm)   Double Swing, Frenzy: Dual Wield
  Upheaval: vũ khí 2 tay                    Iron Maelstrom: đòn 1 Bludgeoning, đòn 2 Slashing, đòn 3 Dual Wield
  Skill còn lại: bộ nào cũng được.
- Nhiều bộ dùng được → tự lấy bộ cho nhiều sát thương nhất, hoặc bộ user chọn ở Calculations.
- Iron Maelstrom có "Hidden Technique" / "Mastered Weapon" (nhánh B / C): chỉ đánh 1 đòn, theo bộ đang dùng.
```

## B2. Weapon Expertise (rank 10)

n = số vũ khí loại đó mà skill đang dùng. Technique: áp thêm 1 loại cho MỌI skill, tính như đang cầm (1H tính 2 vũ khí, 2H tính 1).

| Loại | Hiệu ứng |
|---|---|
| One-Handed Axe | Crit Chance +10% × n · Lucky Hit: Attack Speed +6% mỗi rìu (luôn tính, lấy mức tối đa; Technique tính 2 rìu) |
| One-Handed Mace | 10%[x] × n với quái Stunned / Boss · Lucky Hit cho Berserking |
| One-Handed Sword | Attack Speed +15% mỗi kiếm sau khi giết quái bị khống chế (mặc định tắt) |
| Two-Handed Axe | 10%[x] và Crit Chance +5% với quái Vulnerable |
| Two-Handed Mace | 15%[x] Critical Strike Damage khi Berserking |
| Polearm | 15%[x] khi Healthy |
| Two-Handed Sword | 20% sát thương TRỰC TIẾP đã gây ra → Bleeding 5 giây (không nhân lại các rổ) · 15%[x] Bleeding |

## B3. Berserking

```text
berserking = 1 + 0.25 + Σ "Berserking's damage bonus is increased by"      (1 hệ số, nhân riêng)
  Σ: Wrath of the Berserker (nhánh Berserking) +25% · Berserker's Crucible 2 món +50% · Emblem of Staalbreak +95.3%
- Tự bật khi build có nguồn cho Berserking: nhánh skill trên bar, aspect, unique, One-Handed Mace Expertise. Không có thì tick tay.
- Dòng "while Berserking" (Battle-Mad, Tuskhelm, Blood Rage, Carnage, glyph Ire, Two-Handed Mace…) chỉ tính khi Berserking bật.
```

## B4. Buff của skill (khi skill trên bar)

| Skill | Buff |
|---|---|
| War Cry | 7.5%[x] theo rank (nhánh A ×1.2), nhánh C tối đa 3%[x] |
| Wrath of the Berserker | 30%[x] theo rank, nhánh +20% Attack Speed |
| Challenging Shout | 20% Damage Reduction · nhánh C: thay bằng 20%[x] với quái Burning · nhánh Upgrade4 20%[x] |
| Rallying Cry | nhánh C: Attack Speed = % Movement Speed của skill |
| Call of the Ancients | N Ancient (3; nhánh B / C: 1; Bul-Kathos' Pride 5 món +1): +5% Attack Speed × N, 5%[x] × N, 7%[x] × N |
| Iron Skin | +10% Maximum Life (15% với Upgrade4) |
| Frenzy | +10% Cast Speed mỗi stack cho Frenzy, tối đa 5 (+5 Barrage, +2 nhánh phụ, +2 Battle Trance) |

## B5. Các đòn của skill

```text
Tổng = đòn chính + Σ đòn phụ + Σ Bleeding / Burning, mỗi đòn trúng 1 lần (như bảng của maxroll).
  đòn_i = Weapon Damage(bộ của đòn) × %_i × Main Stat × rổ_i          (% theo rank skill)
- Mỗi đòn có hệ và rổ riêng: Bleeding = Physical Damage Over Time, Burning = Fire Damage Over Time (nhận dòng DoT, không Crit).
- Earthquake, Dust Devil, Iron Shrapnel, đòn của Ancient = sát thương TRỰC TIẾP. Ba thứ đầu là Physical
  (Aspect of Incendiary Fissures: Earthquake thành Fire). Dòng "Earthquake / Dust Devil / Summon Damage" chỉ vào đúng đòn đó.
- Nhánh đổi hệ sang Fire: Whirlwind B, Charge C, Death Blow C, Ground Stomp C, Kick B, Frenzy C, Upheaval A, Hammer of the Ancients C, Rend C.
- Kéo dài Bleeding: sát thương mỗi giây giữ nguyên nên tổng tăng theo thời gian
  (Wanton Rupture × (1 + x) cho damage và × (1 + x) cho thời gian · Bloodletter's Flow 2 món · Ring of the Ravenous: Rend 5 + 10.4 giây).
- Double Swing nhánh Flurry: 1 đòn thêm, 3 đòn khi Berserking.
```

## B6. Hiệu ứng phụ thuộc chỉ số khác

```text
Maximum Fury = (100 + Σ Maximum Fury + 50 nếu Sescheron's Fury 5 món) × (1 + Σ %)
- Ramaladni's Magnum Opus:     x% × Maximum Fury                     [x]
- Kick nhánh A:                0.5% × min(Maximum Fury, 150)         [x]
- Hammer of the Ancients:      Crit +2% mỗi 20 Maximum Fury, tối đa +20%
- Aspect of Limitless Rage:    x% × 350 Fury                         [x]
- Sabre of Tsasgal:            (a% + b%) × số skill gây damage trên bar  [x]
- Chainscourged Mail:          x% × (số Brawling gây damage trên bar − 1) [x], cho Brawling
- The Open Eye of Gorgorra:    Crit Chance × x% (giá trị trung bình) [x], cho Damage Over Time
- Might of Qual-Kehk:          Cooldown Reduction × 130%             [x], cho Mighty Throw
- Aspect of Delayed Extinction: Cooldown Reduction thành [x] cho Mighty Throw, Steel Grasp
- Sescheron's Fury:            2 món 80%[x], 5 món thay thành 500%[x] (không cộng dồn thành 580%)
- Bloodletter's Flow 5 món:    200%[x] Bleeding + tỉ lệ kích Rupture × phần tăng (trung bình)
- Double Swing "20% chance to hit twice": trung bình ×1.2
```

Nhánh miễn phí: Hellhammer (Upheaval B), Overkill (mọi nhánh phụ của Death Blow), Battle Trance (Frenzy B).
