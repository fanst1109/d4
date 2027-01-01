# Công thức riêng của Rogue

> Bổ sung cho `FORMULA.md` (công thức chung). Ở đây chỉ ghi cơ chế mà chỉ Rogue có.
> Bạn sửa file này → Claude cập nhật code (`js/classes/rogue.js`, `js/calc.js`) theo.

---

## R1. Vũ khí dùng cho skill

```text
- Skill Marksman (Heartseeker…): Bow / Crossbow 2H.
- Skill còn lại (Cutthroat, Agility: Dance of Knives, Flurry…): TỔNG 2 vũ khí 1H (Dual-Wield, FORMULA §4 bước 1).
```

## R2. Imbuement

```text
- Dòng "potency của Imbuement tăng N%[x]" (Spellbound Steel 5 món 200%[x], glyph Efficacy 20%[x], Aspect of Corruption 60%[x],
  Etna's Lost Dagger 78%[x], Assassin's Stride 78%[x] — chỉ Shadow Imbuement) nhân riêng; temper "N% Imbuement Potency" cộng chung:
  imbue_potency = (1 + Σ temper) × Π (1 + x_i), nhân vào sát thương do Imbuement gây ra
  (Poison Imbuement: 100% Base damage thành Poisoning over 6s; Shadow Imbuement: infection hết hạn gây 60% damage / stack).
- Potency của vụ nổ riêng (Aspect of Unstable Imbuements, Cowl of the Nameless) không tính vào imbue_potency.
- Imbuement áp lên skill khi skill Imbueable (Basic Skill cũng được nếu có Etna's Lost Dagger "Basic Skills are now Imbueable") và:
  Imbuement đó trên bar, hoặc Spellbound Steel 2 món (Shadow Imbued mặc định), hoặc Spellbound Steel 5 món (áp MỌI Imbuement,
  mọi NHÁNH PHỤ của Imbuement miễn phí; 3 Upgrade chính vẫn phải tự chọn). Điều kiện "While Inner Sight is active" luôn tính đủ.
  Khi skill đang Imbued: damage type = hệ của Imbuement; điều kiện "Imbued Skills" bật tự động.
- Upgrade tính vào potency: Toxic Touch "40%[x] increased Potency" và "5%[x] mỗi lần, up to 50%[x]" (luôn tính 50%[x])
  → Poison Imbuement + Spellbound 5 món + đã chọn Toxic Touch: potency = 3 × 1.4 × 1.5 = 6.3 (không chọn: 3).
- Dòng 2 vế "Potency … by 78%[x] and Non-Physical damage by 78%[x]" (Etna): vế 1 vào imbue_potency, vế 2 là [x] riêng cho damage Non-Physical.
- Set charm ghi "Imbued Skills deal 60% increased damage" (không có [+] / [x], Spellbound Steel 2 món) → [x] nhân riêng (rổ Set Charm),
  chỉ cho đòn của skill đang Imbued (vd Flurry).
- Sát thương do Imbuement gây ra (Poisoning của Poison Imbuement, vụ nổ infection của Shadow Imbuement) là damage của Imbuement,
  không phải của skill: KHÔNG nhận các dòng "Imbued Skills deal …"; damage type = hệ của Imbuement đó (Poison / Shadow).
- Phần đó chỉ lấy BASE damage của skill ra đòn: KHÔNG nhận bonus riêng của skill (Upgrade của skill vd Sleight of Hand 75%[x],
  "to Crowd Controlled or Weakened" 20%[x]; Combo Points; dòng "<tên skill> deals …" / "Core / Cutthroat… Skills deal …" / "+N% Cutthroat Damage").
  Vẫn nhận dòng "Imbuement Skills …", dòng theo hệ (Poison / Shadow / Non-Physical) và dòng damage chung.
- Poison Imbuement là Damage Over Time (nhận mọi dòng Damage Over Time). Vụ nổ infection của Shadow Imbuement là sát thương TRỰC TIẾP,
  không phải Overtime: KHÔNG nhận dòng Damage Over Time (cả [+] lẫn [x]). Vụ nổ này Crit được (Poisoning thì không).
- Có Poison Imbuement cùng lúc (vd Spellbound 5 món): KHÔNG tính vụ nổ infection của Shadow (chỉ nổ khi infection hết hạn, khoảng 0.01% tổng).
  Chỉ dùng Shadow Imbuement thì vẫn tính.
- Endemic (Upgrade của Shadow Imbuement): quái bị infection nhận 40% damage (theo rank) mỗi giây tới khi infection hết (6 giây)
  → 40% × 6 × potency, là Damage Over Time hệ Shadow (nhận mọi dòng Damage Over Time và Shadow, không Crit).
```

## R3. Shadow Clone

```text
- Có Aspect of Imitated Imbuement ("Shadow Clones and Shades also mimic the Imbuements"): Shadow Clone và skill Shade nhận Imbuement
  dù không Imbueable, cách tính như R2.
- Không có bộ cho clone thường trực: Shadow Clone trên bar vẫn tính như clone bản chuẩn (lúc clone đang tồn tại), trừ khi học nhánh Sentry (bắn tên riêng).
- Clone thường trực (Legacy of the Sightless 5 món "Gain a permanent Shadow Clone"): là clone bản chuẩn, KHÔNG phải nhánh Sentry,
  bắt chước skill mạnh nhất của nhân vật trên bar:
  tag của đòn    = tag skill được bắt chước + tag của Shadow Clone theo nhánh đã học:
                     mặc định Ultimate + Cutthroat · Awakening thêm Shade · Sentry bỏ Cutthroat, thêm Marksman + Trap (user chốt, datamine)
                   điều kiện "trừ Basic / Core" (Versatility) xét theo clone = Ultimate, dù skill bị bắt chước là Core → có áp (user chốt)
                   → bonus "Cutthroat Skill Damage", "Shade Skills deal …", "Shadow Clone deals …" áp cho clone (user chốt)
  clone_hit      = N% × hit của nhân vật, tính với các tag trên   (N theo rank Shadow Clone: "deals N% of your damage")
  clone_dot      = N% × DoT của chính skill đó
  clone_imbue_ot = Overtime của Imbuement tính từ 100% damage nhân vật (không × N%) × bonus theo TAG CỦA CLONE
                   (Cutthroat, Shade khi học Awakening, Marksman + Trap khi học Sentry…): set Blurring Blade, seal, glyph Eclipse… (user chốt;
                   maxroll: tick độc của clone mang tag Cutthroat). KHÔNG nhận bonus theo tag của skill bị bắt chước,
                   và độc do chính nhân vật gây ra vẫn không nhận các bonus này. Không có Imitated Imbuement thì = 0
```

Bảng tag dùng chung (code: `tagView` trong `js/calc.js`, nơi duy nhất xét tag; test kiểm từng ô):

| Phần sát thương | Tag để nhận bonus | Tag để bị loại ("Non-Basic and Non-Core") |
|---|---|---|
| Đòn của nhân vật | tag của skill | tag của skill |
| Độc Imbuement của nhân vật | Imbuement | Imbuement |
| Đòn của Shadow Clone | tag của skill gốc + tag của clone | tag của clone |
| Độc Imbuement của Shadow Clone | Imbuement + tag của clone | Imbuement + tag của clone |

Barrage: tính 1 mũi tên trúng mỗi mục tiêu (user chốt), không tự nhân theo số mũi tên.

Nhánh "becomes a Marksman / Cutthroat Skill" ĐỔI tag (bỏ tag cũ): Shadow Clone Sentry, Dance of Knives Star Shards (Cutthroat → Marksman),
Puncture Three of a Kind (Marksman → Cutthroat). "is also a … Skill" chỉ thêm tag. Datamine: removeTags.

## R4. Paragon riêng của Rogue

```text
No Witnesses: 30% × tổng các dòng Ultimate Damage của build, tối đa 60%[x]; bar có Ultimate thì mọi skill đều nhận (datamine maxroll)
- "Enemies damaged by your A, B, C, or D Skills take N%[x] increased damage each" (Tricks of the Trade): mỗi loại skill là 1 debuff riêng
  → N%[x] mỗi loại, nhân riêng; tính đủ cho loại có skill trên bar (đủ 4 loại: 1.2⁴ = ×2.07).
- Glyph Bane "Poisoning damage effects have a 20% chance to deal double": trung bình = 0.8 × 1 + 0.2 × 2 = ×1.20, nhân riêng trong glyph_mult_list,
  chỉ cho Poisoning (DoT hệ Poison). Lần nào trúng thì lần đó ×2.
- Glyph Tracker "Poisoning damage effects last 40%[x] longer": sát thương mỗi giây giữ nguyên, thời gian × 1.40 (6 giây → 8.4 giây)
  → tổng sát thương mỗi lần gây độc ×1.40, nhân riêng trong glyph_mult_list, chỉ cho Poisoning.
- Glyph Efficacy: "Imbuement Skill effects have 20%[x] increased potency" → ×1.20 trong imbue_potency (R2), cho mọi Imbuement;
  "Non-Physical damage 15.4%[x]" → nhân riêng trong glyph_mult_list; "+N% bonus to all Rare nodes" → khuếch đại node Rare trong bán kính.
- Các dòng Additional Bonus ở trên chỉ có tác dụng khi đủ stat yêu cầu trong bán kính glyph.
```

## R5. Attack Speed

- **Fist of the Iron Rose:** Marksman +15% và Cutthroat +15%, tính đủ cả hai = **+30% Attack Speed, nhóm 1** (`as_bucket_1_list`).
- **Ferocity:** mỗi stack **+5% Attack Speed, nhóm 1**, tối đa 4 stack (+20%); Ferocious Aspect cộng thêm stack theo ô đồ (FORMULA.md §6.2a): ô thường +6 → 10 stack (+50%), Amulet +9 → 13 (+65%), vũ khí 2 tay +12 → 16 (+80%). Tự bật khi build có nguồn cho Ferocity, luôn tính max stack.
- **Cast Speed (nhóm 2):** nhánh Cast Speed của Flurry / Barrage +20%, Invigorating Strike tối đa +20%, Rain of Arrows / Breakneck Quiver +50% (chỉ cho chính skill đó); Way of the Blurring Blade 5 món +40%; glyph sau khi dùng Shade Skill +20%.
- **Legacy of the Sightless 3 món:** mọi nhánh phụ của Concealment miễn phí → có Ferocity khi Concealment trên bar. Spellbound Steel 5 món: nhánh phụ Shadow Imbuement cũng cho Ferocity.

## R6. Specialization

Chọn 1 trong 3 ở ô Specialization dưới Talisman (chưa chọn thì không tính). Số lấy từ mô tả trong game và hàm tính của maxroll.

```text
- Combo Points: Core Skill tiêu đủ 3 điểm → nhân riêng (passive_mult_list), chỉ cho skill đó:
    Penetrating Shot, Twisting Blades, Dance of Knives  90%[x]
    Flurry, Smoke Grenade (nhánh Shade Grenade)         75%[x]
    Barrage                                             60%[x]
    Rapid Fire                                          40%[x]
- Preparation: 15% Damage Reduction.
- Inner Sight (tính lúc đang bật): +25% Critical Strike Chance và 25%[x] Critical Strike Damage (nhân riêng, chỉ đòn Crit).
  Phần giảm 100% Energy Cost trong 4 giây không trừ vào Energy Cost hiển thị.
```
