# Schema data — `data/<version>/<class>.js`

File sinh tự động bởi `go run tools/build-data.go` từ datamine
[DiabloTools/d4data](https://github.com/DiabloTools/d4data). **Không sửa tay.**

Mỗi file gán vào biến toàn cục (để chạy được với `file://`, không cần fetch):

```js
window.D4DATA = window.D4DATA || {};
window.D4DATA.rogue = { ...schema bên dưới... };
```

Quy ước chung:
- Mọi giá trị có khoảng (min–max, rank aspect...) → **chỉ lấy giá trị max**.
- `desc` là **HTML đã render** từ template text của game: số đã thay vào, tag màu
  map sang `<span class="c-number|c-important|c-random|c-label|c-resource">`,
  `{u}` → `<u>`, bullet icon → `•`, xuống dòng → `<br>`. Biến không tính được → `<span class="c-unk">?</span>`.
- `id` là chuỗi ổn định (tên file trong game, không có đuôi), dùng để lưu build → **không đổi giữa các lần build data**.
- `icon`: hash icon trong game (số) hoặc `null`. UI tìm file `assets/icons/<icon>.png`, không có thì vẽ placeholder.

```js
{
  meta: {
    gameVersion: "3.3.0.74415",   // buildVersion.txt
    generatedAt: "2026-12-30",
    classId: "rogue",
    className: "Rogue"
  },

  // ---- Skill ----
  skills: {
    "Rogue_Heartseeker": {
      id, name, desc,            // desc HTML (rank 1 hoặc max rank nếu có)
      category: "Basic",         // Basic | Core | Agility | Subterfuge | Imbuement | Ultimate | Passive | KeyPassive | ...
      tags: ["Marksman", ...],   // tên skill tag hiển thị
      isPassive: false,
      maxRank: 5,                // dwMaxTalentRanks của node Unlock
      icon,
      mods: [ { key: "UpgradeA", name, desc } ]   // ModN_Name/ModN_Description
    }
  },

  // ---- Skill tree ----
  skillTree: {
    nodes: [
      {
        id: 1,                   // dwID
        x: -3891.3, y: -3877.7,  // vPosition (toạ độ game)
        kind: "skill" | "mod" | "rank" | "passive" | "cluster" | "root",
        reward: "Rogue_Unlock_Flurry", // gbidReward name
        power: "Rogue_Flurry" | null,  // snoPower
        mod: "UpgradeA" | null,        // với kind = mod
        maxRank: 15,
        reqLevel: 2,
        exclusiveGroup: -1,            // nExclusiveGroupId (chỉ chọn 1 trong nhóm)
        noCost: true,                  // chỉ có khi học không tốn điểm (dạng của skill Druid)
        links: [70, 172]               // index node liên kết (arConnections cá nhân)
      }
    ],
    connections: [ [a, b], ... ],      // index trong nodes
    bounds: { minX, minY, maxX, maxY }
  },

  // ---- Paragon ----
  paragon: {
    boards: {
      "Paragon_Rogue_00": {
        id, name,               // name từ StringList (vd "Eldritch Bounty"); board 00 = Start
        width: 21,              // nWidth
        cells: [ null | "Generic_Normal_Dex", ... ]   // width*width, đọc theo hàng
      }
    },
    nodes: {
      "Generic_Normal_Dex": {
        id, name,
        rarity: "normal" | "magic" | "rare" | "legendary" | "gate" | "start" | "socket",
        stats: [ { attr: "Dexterity_Core", value: 5, text: "+5 Dexterity" } ],   // text = HTML
        bonus: { text: "...", req: "IntelligenceSide3", reqText: "Requires ..." } | null, // rare threshold bonus
        desc: null | "HTML",    // legendary node power desc
        icon
      }
    },
    glyphs: {
      "Rogue_Glyph_xxx": {
        id, name,
        radius: 3,
        desc: "HTML",           // mô tả ở level max
        bonus: "HTML" | null,   // additional bonus (yêu cầu attr)
        req: "Requires 25 Dexterity" | null,
        maxLevel: 100
      }
    }
  },

  // ---- Gear ----
  aspects: {
    "legendary_rogue_003": {
      id, name,                 // "of Imitated Imbuement" / "Imitated Imbuement Aspect"
      desc,                     // HTML, Affix_Value_* tính ở rank max
      category: "Offensive" | "Defensive" | "Utility" | "Mobility" | "Resource" | null,
      classes: ["rogue"],      // [] = mọi class
      slots: ["Helm","Chest",...] | null
    }
  },
  uniques: {
    "Helm_Unique_Rogue_001": {
      id, name, itemType: "Helm", slots: ["Helm"],
      desc,                     // power HTML
      affixes: ["HTML", ...],   // affix cố định, giá trị max
      mythic: false
    }
  },
  affixes: {
    "<affix id>": { id, text, slots: [...], tags: [...] }   // affix gear thường, giá trị max
  }
}
```

## Thực tế khi trích xuất (bản 3.3.0) — chỗ lệch / bổ sung so với schema trên

- `meta.skillRankBonus: number[]` (**thêm**): hệ số damage theo rank skill (bảng `SkillRankBonus`, index = rank).
  `desc` của skill render ở **rank 1**; damage ở rank R = số trong desc × `skillRankBonus[R]`.
- `meta.notes: string[]` (**thêm**): ghi chú giới hạn data.
- Skill: `desc` damage hiện dạng **% weapon damage** (vd "dealing 50% damage"), không phải số tuyệt đối.
  `maxRank` của skill active = 15 (theo `dwMaxTalentRanks` của node Unlock trong game).
- Skill tree bản này **không có node passive trên cây**: node gồm `skill` (24), `mod` (168), `root` (6), `cluster` (72 node trung chuyển).
  Passive (talent) nằm ở `skillTree.talents: string[]` (**thêm**) — danh sách id trong `skills` (`isPassive: true`, `category: "Passive"`).
- Paragon `bonus` có thêm `reqAttr`, `reqBase`, `reqPerBoard`: ngưỡng = `reqBase + reqPerBoard × index board` (board thứ mấy được gắn).
- Paragon stat `value: null` khi không tính được. **Mọi node magic/rare và glyph rare dùng hàm
  `ParagonPowerBudgetMultiplier*()` — hằng số nằm trong code game, không có trong datamine → hiện `?`.**
  Khi biết giá trị: điền vào map `builtinConst` đầu `tools/build-data.go` rồi chạy lại. Node normal (+5 stat), legendary, rare minor stat (+10) có số đầy đủ.
- Glyph: giá trị tính ở level 150 (maxroll `glyphMaxLevel`); `req` từ threshold của affix power.
  Số trong `desc` nhân hệ số hiển thị `unk_12a5abd` (100 = %, 500 = "For every 5 …").
- `paragon.glyphs[].amp: [{ rarity: "normal"|"magic"|"rare", value }]` (affix `eBonusOperation` 1 = NodeAmplification):
  node đúng độ hiếm trong bán kính có mọi chỉ số × (1 + value). Vd Efficacy: rare 3.975 (= 0.001 × (250 + 25 × 149)).
- Node Rare: dòng ở `ptBonusAttributeIndices` nằm trong `stats` (dòng chính) VÀ là `bonus.text` (cộng thêm 1 lần khi đủ yêu cầu).
- `aspects[].desc`, `uniques[].desc`: số bị làm tròn khi hiển thị kèm giá trị gốc
  `<span class="rv" data-v="9.75">9.8</span>` (chỉ khi lệch ≥ 0.01). JS tính bằng giá trị gốc (`P.calc.rawVals`). Unique và charm: số % không ghi số chữ số lẻ trong text game hiện số nguyên (Emberfury 21.67 → 22%).
- Aspect `slots` suy ra từ item label; có thể chứa `Offhand` (Rogue bỏ qua). Trùng tên giữa bản cũ/mới → giữ bản mới.
- Affix: gồm affix rơi đồ thường + affix tempering (`tags: ["tempered"]`, chỉ tier cao nhất); `tags` có thể có `"greater"`.
  Affix có nhiều attribute → `text` nối bằng `<br>`.
- Unique: `desc` có thể chứa `?` khi công thức dùng weapon damage của nhân vật (`Owner.Weapon_Damage_*`).

Slot ID chuẩn dùng trong UI và build:
`Helm, Chest, Gloves, Pants, Boots, Amulet, Ring1, Ring2, Weapon1, Weapon2, Ranged, Offhand`
(Rogue dùng `Weapon1, Weapon2, Ranged`; `Offhand` không dùng).

## Bổ sung (2026-12-30)

- `icon` có ở: `skills`, `aspects` (hIconOverride), `uniques` (hVendorIcon → unk_75d565b → tInvImages; thiếu thì lấy `items[id].image` trong `.cache/maxroll-data.min.json`), `paragon.nodes` (hIcon, không có thì hIconMask), `paragon.glyphs` (arIcons khác 0 cuối cùng). File ảnh: `assets/icons/<icon>.webp`.
- Unique luôn render ở bậc **Mythic**: `{if:SF.IsMythic}` = true, tag `{c_mythic}` → `<span class="c-mythic">`. Field `mythic` vẫn giữ (true = mythic gốc của game).
- Unique trùng tên + slot (bản season `S14_`, `x1_`…) chỉ giữ 1 bản (ưu tiên id không có prefix season).

## Bổ sung (2026-12-31)

- `affixes[id]`: thêm `kind` = `affix` (modifier thường) | `implicit` (`INHERENT_*`) | `temper` (từ recipe `Tempering_*`, bậc cao nhất) | `transfig` (`X2_Transfiguration_*`). Thêm `name` (tên prefix/suffix), với temper có `recipe` (tên recipe) và `group` (Offensive / Defensive / Utility / Mobility / Resource / Weapons).
- `bases[id]`: `{ id, name, itemType, slots, icon }`. Mỗi loại item 1 base Legendary cố định (vd. `Helm_Legendary_Generic_050` Boneweave Helm), dùng làm hình cho món Legendary.
- `gems[id]`: `{ id, name, icon, effects: { weapon, armor, jewelry } }`, gem bậc cao nhất (`Gem_<Type>_09`).
- `temperGroups[group]`: `{ icon }`, icon nhóm tempering (từ maxroll `temperingGroups`).
- Template dùng `{VALUE1}` mà không có tham số → VALUE1 là giá trị số. Tên tham số CC (Dazed, Chilled…), vũ khí (Dual-Wielded / Ranged) và một số GBID nội bộ đặt tay trong `ccTarget`, `ccVerb`, `paramOverride` của build-data.go.
- Tempering chỉ lấy recipe có `temperingData.usableByClass[class] = 1` (toàn 0 = recipe đã bị bỏ trong bản game). Rogue 3.3.0: 18 recipe, khớp maxroll.
- Transfig không có `arAllowedItemLabels` thì bỏ. Base legendary 3.3.0 không có implicit (`arInherentAffixes` rỗng) nên UI không có mục Implicit; `kind: implicit` vẫn giữ trong data.
- Cặp attribute `X` + `X_Duration…` render bằng template gộp (`X_Combined`, `On_Hit_Vulnerable_Proc`…). Key AttributeDescriptions tra không phân biệt hoa thường; `|4Second:Seconds;` chọn số ít/nhiều theo số đứng trước.
- `skills[id].mods[].icon`: icon riêng của mod `Side1..4`, lấy từ maxroll (`skillTreeRewards` → `skills[power].mods[].icons[0]`). Upgrade A/B/C không có icon riêng → UI dùng icon skill gốc cắt hình thoi.
- UI pool Modifiers: trong 1 slot, các affix cùng dạng dòng (bỏ số) chỉ giữ bản giá trị lớn nhất.
- Giá trị affix tính tại **item power 900** (`maxItemPower`, như maxroll), không phải đầu khoảng item power cuối.
- Pool affix thường theo luật maxroll: bỏ `flags & 4` / `flags & 128` (affix cũ). Slot theo label của item type (`slotItemLabels`); `flags & 64` → item phải có đủ mọi label. Đối chiếu maxroll 3.3.0.74415: pool từng slot trùng khớp, 235/235 giá trị khớp.
- Node mod trong skill tree: `maxRank = 1` (maxroll: SkillMod tối đa 1 điểm). `mods[].frame` = khung riêng của Upgrade A/B/C.
- Attribute flat (Thorns_Flat, Flat_Hitpoints_On_Kill, Flat_Hitpoints_On_Hit, …, danh sách `flatScaledAttrs`) nhân `LevelScaling.flHPScalar[level] × 50` rồi làm tròn xuống; level = `szFlatAttribLevelFormula` (vd. `Min(70, ExpectedLevelForIPower())`, IP 900 → level 75). Giống maxroll `TableHealthToFlat`. Ví dụ S04_Thorns: 1 → 1526.
- `affixes[].nomod` = mọi attribute có `bIgnoreAffixBonuses` (không nhân Greater/Masterwork, vd +3 Skill Rank); `affixes[].int` = attribute số nguyên (cờ `int` trong data maxroll) → sau khi nhân làm tròn xuống.
- `uniques[].lines` = dòng affix cố định (magicType Normal) có id → editor cho bật Greater / Masterwork như maxroll.
- `runes` (Rune_*, không lấy rune theo season S15_Rune_*): name, kind condition|effect, desc ({s1} = flDynamicRuneValue), offering (dwRunicPowerAmount), phrase (tên runeword), overflow, icon (image maxroll).
- Hằng số `ParagonPowerBudgetMultiplier*()` lấy từ `paragonBudget` trong data maxroll 3.3 (thứ tự: NodeNormal, NodeMagicOffensive, NodeMagicDefensive, NodeRareMajorOffensive, NodeRareMajorDefensive, NodeRareMinorOffensive, NodeRareMinorDefensive, NodeLegendary, GlyphStatBonusMagic, GlyphStatBonusRare, GlyphThresholdBonusRare) → glyph / node paragon hết "?".
- Hệ số dòng item (js/calc.js itemLines, kiểm chứng tooltip maxroll): gốc × (2 nếu vũ khí 2 tay) × (1 + 0.25·greater + quality/100 + 0.5·upgrade). Quality 25 mở upgrade cho 1 dòng/món. Transfiguration "+X Item Quality" cộng vào quality.
- `weaponTypes` { "<itemType>": { base, delta, speed } }: sát thương gốc vũ khí ở Item Power 900, theo công thức maxroll nhưng giữ số lẻ (chỉ làm tròn khi ra min / max).
  - `u` = hpScalar nội suy tại IP 900 × 50 = 3838.94.
  - `base = round(u × ItemType.unk_b2500f1)`, `delta = round(base × ItemType.unk_4811bbe)`.
  - `speed = 1 + Weapon_Speed_Percent_Bonus − Reduction`.
  - Ở client: `min = round((base − delta) × (1 + quality/100))`, `max = min + 2·delta`.
- `paragon.glyphs[].radius` = 5: glyphStartingSize 3, cộng 1 ở mỗi mốc level 25 và 50 (maxroll), lấy giá trị max. Khoảng cách tính kiểu Manhattan.
- Unique power ở bậc Mythic: `Affix_Value` không có `bIgnoreAffixBonuses` nhân `1 + 0.3`. Số 0.3 là `Item_Affix_Bonus_Per_Magic_Type` của affix `S14_Mythic_UniquePotency`. Ví dụ Crown of Lucion 7.5% → 9.8%, khớp maxroll.
- Talisman (`Item/Talisman_*`, `SetItemBonus/Talisman_*`):
  - `seals`: { name, rarity legendary|mythic, slots (`Talisman_Charm_Slot_Count_Base`), lines, desc (power) }.
  - `charms`: { name, rarity set|unique|mythic, set, lines, desc }.
  - `charmSets`: { name, members[5], bonuses [{ n, text }] }.
  - Pool dòng random là affix kind `charm` (label 71) và `seal` (label 70).
  - `gscale`: công thức gbid có `GetTotalAffixBonus()`, nên giá trị = Round(gốc × (1 + Greater)). Ví dụ +3 Cutthroat thành +4 khi Greater.
- Affix kind `setcount` (bản `HellfireTorch_*_IQM`, roll trên Amulet / Ring) và `torch` (dòng của charm Hellfire Torch): đều là "+1 Set count to <bộ>", field `set` là id bộ charm. Charm lưu ở `c.torch`.
- Horadric Aspect (Season 16, chỉ đồ Legendary, như maxroll): gear lưu id affix ở `g.horadric` (build cũ `g.setcount` tự đổi sang).
  - Amulet / Ring: pool là affix kind `setcount` (+1 Set count).
  - Giáp / vũ khí: pool là affix seal `Talisman_SealAffix_Set_<Class>_*` có field `hslots` (slot được roll, suy từ itemLabels: 14 giáp, 0 / 8 vũ khí) và `set` (từ `arEnableCondition` `X2_Talisman_Set_<Class>_NN_Equipped`). Dòng chỉ có tác dụng khi bộ `set` có ≥ 2 món (charm + Set count); dòng seal "Set" trên Horadric Seal cũng theo điều kiện này.
- `skillTree.paths[i]`: góc bo của `connections[i]`, lấy từ `arCustomPathPositions`. Mảng rỗng nghĩa là đường thẳng.
- `skillTree.roots`: các nhánh xếp theo level (Basic, Core, Agility, Subterfuge, Imbuements, Ultimate), mỗi nhánh có icon tag lấy từ maxroll `skillTags`.

## Bổ sung (2026-12-31, tách data theo version)

- File: `data/<gameVersion>/<class>.js` + `data/<gameVersion>/version.json` (`{ id, season, generatedAt, classes }`).
  `data/versions.js`: `window.D4VERSIONS = { default, list: [version.json…] }` (mới nhất đứng đầu). `js/loader.js` đọc file này.
- `meta.season: number` (**thêm**): số season (bảng `seasonOf` trong build-data hoặc `-season N`).
- `skills[id].rk`, `skills[id].mods[].rk` (**thêm**): `{ "<i>": number[80] }`, số thứ i trong phần text của `desc`
  (bỏ thẻ HTML) → giá trị ở rank 1..80. Chỉ ghi số có đổi theo rank. JS: `P.calc.rankText(desc, rk, rank)`.
- `skills[id].luck`, `skills[id].mods[].luck` (**thêm**): Lucky Hit Chance gốc (%) từ `tCombatEffectChance`; ở mod = giá trị khi học nhánh đó, chỉ ghi khi khác gốc. JS: `P.calc.luckyHit(s, rank, res, v)`, bonus ngoài dòng chỉ số ở bảng `LUCK` (js/rules) và `luck` (js/classes).
- `affixes[id].gscale` (**thêm**, nay cả affix / temper / transfig / dòng cố định của Unique `uniques[id].lines[]`): công thức có `GetTotalAffixBonus()` →
  `Round(gốc × (1 + Greater + Quality% + Masterwork))` rồi mới × hệ số slot (vd +Skill trên Amulet Q25: Round(2 × 1.25) = 3).

## Bổ sung (2026-12-31, Torment / Amulet 2 aspect)

- `torment` (**thêm**, top-level): `[{ level, name, tier, armor, res, hp, damage }]`, Torment I..XII.
  `tier` = bậc độ khó lấy từ chuỗi `WT<n>_Unlock` ("Conquer The Pit of the Artificer Tier N") của StringList `DifficultyLevels`;
  `armor` / `res` / `hp` / `damage` = `flPlayerIdealArmorModifier` / `flPlayerIdealResistanceModifier` / `flMonsterHPScalar` /
  `flMonsterDamageScalar` của dòng đó trong `GameBalance/DifficultyTiers`. JS: `P.calc.tormentOf(ctx, data)` (FORMULA §5).
  `armor` / `res` chỉ là hệ số Ideal (chỉnh damage quái); Season 16 không trừ Armor / kháng của nhân vật.
- `meta.defense` (**thêm**): `{ level: 70, armorScalar, armorDamping, resScalar, resDamping }` từ `GameBalance/LevelScaling`
  (flArmorDamageReductionScalar, nArmorDampingFactor, flResistanceDamageReductionScalar, nResistanceDampingFactor).
  DR = scalar × (1 − 1 / (1 + giá trị / damping)). JS: `P.calc.armorDR`, `P.calc.resDR` (FORMULA §5).
- Build: gear có thêm `aspect2` = ô aspect thêm của Amulet (season ≥ 13, như maxroll `mP`: Legendary Amulet 2 aspect,
  Unique Amulet 1). JS: `P.calc.extraAspectSlot(slot, data)`, `P.calc.aspectIds(slot, g, data)`.

## `data/<version>/mercenaries.js`

Sinh bởi `go run tools/build-mercs.go` từ data maxroll (`data.min.json` + `data.enus.json`), dùng chung mọi class. `version.json` /
`versions.js` có `"mercenaries": true` thì `js/loader.js` mới nạp; version không có file → không có tab Mercenary.

`window.D4MERCS = { version, list, skills, triggers }`

- `list[]`: `{ id, name, portrait, root, skills: [6 skill], nodes, conns }`. `portrait` = vị trí trong `assets/ui/mercs.webp`, `root` = perk gốc.
  - `nodes[]`: `{ id, x, y, root?, power?, group?, passive? }`. `root` 1 = gốc, 2 = điểm nối; cùng `group` chỉ chọn 1.
  - `conns[]`: `[node1, node2, [x, y]?]` (chỉ số trong `nodes`; phần tử 3 = góc bẻ).
- `skills{}`: `{ name, icon, desc, tag?, cooldown? }`. `[N%]` trong `desc` = % sát thương vũ khí (DoT: tổng cả thời gian).
- `triggers[]`: điều kiện gọi Reinforcement `{ id, name, text, icon }`.
- Build: `variant.mercenary = { id, tree: [node id], support, supportSkills: [skill, trigger] }` (cùng dạng maxroll).
