// build-data.go — sinh data/<class>.js cho D4 Planner từ datamine DiabloTools/d4data.
//
// Chạy từ thư mục gốc repo:
//
//	go run tools/build-data.go                      # mặc định: -class rogue -src .cache/d4data
//	go run tools/build-data.go -class rogue -src /path/to/d4data
//
// Nếu -src chưa tồn tại, script tự clone sparse (chỉ tải các file cần) từ
// https://github.com/DiabloTools/d4data. File nào thiếu trong lúc chạy sẽ được
// `git sparse-checkout add` tự động.
//
// Quy ước: mọi giá trị có khoảng → lấy MAX. Xem tools/DATA-SCHEMA.md.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"html"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
)

// ---------------------------------------------------------------------------
// Cấu hình class
// ---------------------------------------------------------------------------

type classCfg struct {
	id          string // rogue
	name        string // Rogue
	idx         int    // index trong mảng fUsableByClass / fAllowedForPlayerClass
	skillKit    string // tên file SkillKit
	powerPrefix string // tiền tố file Power của class
	boardPrefix string // tiền tố ParagonBoard
	stlPrefix   string // tiền tố StringList Power_
}

var classes = map[string]classCfg{
	"sorcerer":    {"sorcerer", "Sorcerer", 0, "Sorcerer", "Sorcerer_", "Paragon_Sorc_", "Power_Sorcerer_"},
	"druid":       {"druid", "Druid", 1, "Druid", "Druid_", "Paragon_Druid_", "Power_Druid_"},
	"barbarian":   {"barbarian", "Barbarian", 2, "Barbarian", "Barbarian_", "Paragon_Barb_", "Power_Barbarian_"},
	"rogue":       {"rogue", "Rogue", 3, "Rogue", "Rogue_", "Paragon_Rogue_", "Power_Rogue_"},
	"necromancer": {"necromancer", "Necromancer", 4, "Necromancer", "Necromancer_", "Paragon_Necro_", "Power_Necromancer_"},
	"spiritborn":  {"spiritborn", "Spiritborn", 5, "Spiritborn", "Spiritborn_", "Paragon_Spirit_", "Power_Spiritborn_"},
	"paladin":     {"paladin", "Paladin", 6, "Paladin_NEW", "Paladin_", "Paragon_Paladin_", "Power_Paladin_"},
	"warlock":     {"warlock", "Warlock", 7, "Warlock", "Warlock_", "Paragon_Warlock_", "Power_Warlock_"},
}

// Hằng số "power budget" của paragon/glyph được định nghĩa trong code game,
// KHÔNG có trong datamine. Mặc định NaN → hiển thị "?". Khi biết giá trị thật,
// điền vào đây rồi chạy lại script.
var builtinConst = map[string]float64{
	"ParagonPowerBudgetMultiplierNodeMagicOffensive":      math.NaN(),
	"ParagonPowerBudgetMultiplierNodeMagicDefensive":      math.NaN(),
	"ParagonPowerBudgetMultiplierNodeRareMinorOffensive":  math.NaN(),
	"ParagonPowerBudgetMultiplierNodeRareMinorDefensive":  math.NaN(),
	"ParagonPowerBudgetMultiplierNodeRareMajorOffensive":  math.NaN(),
	"ParagonPowerBudgetMultiplierNodeRareMajorDefensive":  math.NaN(),
	"ParagonPowerBudgetMultiplierGlyphStatBonusRare":      math.NaN(),
	"ParagonPowerBudgetMultiplierGlyphThresholdBonusRare": math.NaN(),
	"ParagonPowerBudgetMultiplierNodeLegendary":           math.NaN(),
	// Giả định: greater/ancestral/sacred scalar = 1 (giá trị gốc, chưa nhân).
	"AncestralAffixScalarOffense": 1,
	"AncestralAffixScalarDefense": 1,
	"SacredAffixScalarOffense":    1,
	"SacredAffixScalarDefense":    1,
	"GetTotalAffixBonus":          1,
	// Tốc độ đánh cuối của skill (maxroll: Attacks_Per_Second_Total × (1 + min(1, AS bonus) + …)).
	// Mô tả skill hiện số ở tốc độ 1.0 (vd Dance of Knives "each knife dealing 52% damage");
	// calc.js nhân thêm tốc độ đánh thật cho skill ghi "Attack Speed increases damage done".
	"PowerFinalizedAttackSpeed": 1,
}

// glyph tối đa level 150 (maxroll glyphMaxLevel) → mọi giá trị glyph lấy ở 150
const glyphMaxLevel = 150

// level nhân vật tối đa (planner luôn tính ở level 70)
const charLevel = 70

// "20% of your Maximum Life (?)": số máu tuyệt đối phụ thuộc đồ, tooltip không có gì để hiện → bỏ ngoặc
var reUnkLife = regexp.MustCompile(`\s*(?:<span class="c-[a-z]+">)?\((?:<span class="c-[a-z]+">)?<span class="c-unk">\?</span>(?:</span>)?\)(?:</span>)?`)

// Weapon Expertise (Barbarian) rank tối đa
const expertiseMaxRank = 10

// nParam của attribute Resource_*: loại resource (maxroll uiStrings.resourceType), không phải hệ damage
var resourceTypes = map[int]string{0: "Mana", 1: "Fury", 3: "Energy", 5: "Spirit", 6: "Essence", 7: "Vigor", 9: "Faith", 10: "Wrath", 11: "Dominance"}

var damageTypes = []string{"Physical", "Fire", "Lightning", "Cold", "Poison", "Shadow", "Holy"}

// Item label (arAllowedItemLabels / arItemLabels) → slot planner.
var labelSlots = map[int][]string{
	0:  {"Weapon1", "Weapon2", "Ranged", "Offhand"},
	1:  {"Weapon1", "Weapon2"},
	2:  {"Weapon1", "Weapon2"},
	3:  {"Weapon1", "Weapon2"},
	6:  {"Weapon1", "Weapon2", "Offhand"},
	8:  {"Weapon1", "Weapon2"},
	9:  {"Ranged"},
	10: {"Ranged"},
	11: {"Ranged"},
	12: {"Weapon1"},
	13: {"Weapon1"},
	14: {"Helm", "Chest", "Gloves", "Pants", "Boots"},
	15: {"Offhand"},
	16: {"Helm"},
	17: {"Chest"},
	18: {"Amulet", "Ring1", "Ring2"},
	19: {"Ring1", "Ring2"},
	23: {"Offhand"},
	26: {"Amulet"},
	28: {"Gloves"},
	29: {"Boots"},
	30: {"Pants"},
}

// Label của từng loại item có thể đặt vào slot (itemTypes của game, Rogue).
var slotItemLabels = map[string][][]int{
	"Helm":    {{16, 14, 54}},
	"Chest":   {{17, 14, 54}},
	"Gloves":  {{28, 14, 54}},
	"Pants":   {{30, 14, 54}},
	"Boots":   {{29, 14, 54}},
	"Amulet":  {{26, 18, 54}},
	"Ring1":   {{19, 18, 54}},
	"Ring2":   {{19, 18, 54}},
	"Weapon1": {{6, 8, 4, 0, 54}, {2, 8, 0, 54, 5}}, // Dagger, Sword
	"Weapon2": {{6, 8, 4, 0, 54}, {2, 8, 0, 54, 5}},
	"Ranged":  {{10, 9, 0, 54}, {11, 9, 0, 54}}, // Bow, Crossbow 2H
	"Offhand": {{6, 8, 4, 0, 54}},
}

// Label của từng loại vũ khí Rogue (itemType hiển thị) — để lọc affix theo LOẠI vũ khí, không chỉ theo slot
// (vd "+Weapon Damage" của Dagger là bản VeryFast, khác bản Fast của Sword / Bow).
var weaponTypeLabels = map[string][]int{
	"Dagger":   {6, 8, 4, 0, 54},
	"Sword":    {2, 8, 0, 54, 5},
	"Bow":      {10, 9, 0, 54},
	"Crossbow": {11, 9, 0, 54},
}
var weaponTypeOrder = []string{"Dagger", "Sword", "Bow", "Crossbow"}

// Loại vũ khí roll được affix; nil nếu không giới hạn (mọi loại, hoặc không phải affix vũ khí).
func weaponTypesFor(labels []int, every bool) []string {
	var out []string
	for _, t := range weaponTypeOrder {
		set := weaponTypeLabels[t]
		match := every
		for _, l := range labels {
			in := false
			for _, x := range set {
				if x == l {
					in = true
				}
			}
			if every && !in {
				match = false
				break
			}
			if !every && in {
				match = true
				break
			}
		}
		if len(labels) > 0 && match {
			out = append(out, t)
		}
	}
	if len(out) == 0 || len(out) == len(weaponTypeOrder) {
		return nil
	}
	return out
}

// Slot hợp lệ cho affix theo luật maxroll (Dd): flags & 64 → item phải có ĐỦ mọi label, ngược lại chỉ cần 1.
func slotsByItemType(labels []int, every bool) []string {
	has := func(set []int, l int) bool {
		for _, x := range set {
			if x == l {
				return true
			}
		}
		return false
	}
	var out []string
	for _, sl := range slotOrder {
		ok := false
		for _, set := range slotItemLabels[sl] {
			match := every
			for _, l := range labels {
				if every && !has(set, l) {
					match = false
					break
				}
				if !every && has(set, l) {
					match = true
					break
				}
			}
			if len(labels) > 0 && match {
				ok = true
			}
		}
		if ok {
			out = append(out, sl)
		}
	}
	return out
}

var slotOrder = []string{"Helm", "Chest", "Gloves", "Pants", "Boots", "Amulet", "Ring1", "Ring2", "Weapon1", "Weapon2", "Ranged", "Offhand"}

// Ô vũ khí riêng của class; class không có ở đây dùng bảng mặc định (Rogue).
type weaponCfg struct {
	slots      []string            // thứ tự ô vũ khí
	labelSlots map[int][]string    // nhãn vũ khí → ô
	types      []string            // loại vũ khí dùng được
	typeLabels map[string][]int    // arItemLabels của ItemType
	typeSlots  map[string][]string // loại → ô
}

// Barbarian: 2H Bludgeoning, 2H Slashing, hai vũ khí 1H (bodySlots 8 / 9 / 11 / 12 của game)
var classWeapons = map[string]weaponCfg{
	"barbarian": {
		slots: []string{"Bludgeoning", "Slashing", "Weapon1", "Weapon2"},
		labelSlots: map[int][]string{
			0:  {"Bludgeoning", "Slashing", "Weapon1", "Weapon2"},
			1:  {"Slashing", "Weapon1", "Weapon2"},    // Axe
			2:  {"Slashing", "Weapon1", "Weapon2"},    // Sword
			3:  {"Bludgeoning", "Weapon1", "Weapon2"}, // Mace
			4:  {"Slashing"},
			5:  {"Slashing", "Weapon1", "Weapon2"},
			7:  {"Slashing"}, // Polearm
			8:  {"Weapon1", "Weapon2"},
			9:  {"Bludgeoning", "Slashing"},
			72: {"Weapon1", "Weapon2"}, // Flail
		},
		types: []string{"Mace2H", "Sword2H", "Axe2H", "Polearm", "Sword", "Axe", "Mace", "Flail"},
		typeLabels: map[string][]int{
			"Mace2H": {3, 9, 0, 54}, "Sword2H": {2, 9, 0, 54, 5}, "Axe2H": {1, 9, 0, 54, 5}, "Polearm": {7, 9, 4, 0, 54, 5},
			"Sword": {2, 8, 0, 54, 5}, "Axe": {1, 8, 0, 54, 5}, "Mace": {3, 8, 0, 54}, "Flail": {72, 8, 0, 54},
		},
		typeSlots: map[string][]string{
			"Mace2H": {"Bludgeoning"}, "Sword2H": {"Slashing"}, "Axe2H": {"Slashing"}, "Polearm": {"Slashing"},
			"Sword": {"Weapon1", "Weapon2"}, "Axe": {"Weapon1", "Weapon2"}, "Mace": {"Weapon1", "Weapon2"}, "Flail": {"Weapon1", "Weapon2"},
		},
	},
}

// arItemLabels của từng loại vũ khí / tay trái (itemTypes của game)
var itemLabelsOf = map[string][]int{
	"Sword": {2, 8, 0, 54, 5}, "Axe": {1, 8, 0, 54, 5}, "Mace": {3, 8, 0, 54}, "Flail": {72, 8, 0, 54}, "Dagger": {6, 8, 4, 0, 54},
	"Wand": {12, 8, 0, 54}, "Scythe": {46, 8, 0, 54},
	"Sword2H": {2, 9, 0, 54, 5}, "Axe2H": {1, 9, 0, 54, 5}, "Mace2H": {3, 9, 0, 54}, "Polearm": {7, 9, 4, 0, 54, 5}, "Staff": {13, 9, 0, 54},
	"Scythe2H": {46, 9, 0, 54}, "Glaive": {61, 9, 4, 0, 54, 5}, "Quarterstaff": {62, 9, 4, 0, 54, 5},
	"Focus": {31, 23, 0, 54, 8}, "Totem": {47, 23, 0, 54, 8, 76}, "Shield": {15, 14, 54, 23, 8},
}

// Class có Mainhand + Offhand: loại vũ khí theo fUsableByClass của ItemType
func init() {
	for cls, c := range map[string][2][]string{
		"sorcerer":    {{"Staff", "Wand", "Dagger", "Sword", "Mace"}, {"Focus"}},
		"druid":       {{"Staff", "Axe2H", "Mace2H", "Polearm", "Axe", "Mace", "Sword", "Dagger", "Flail"}, {"Totem"}},
		"necromancer": {{"Scythe2H", "Sword2H", "Axe2H", "Mace2H", "Scythe", "Sword", "Dagger", "Wand", "Axe", "Mace", "Flail"}, {"Focus", "Shield"}},
		"spiritborn":  {{"Quarterstaff", "Glaive", "Polearm"}, nil},
		"paladin":     {{"Sword2H", "Axe2H", "Mace2H", "Sword", "Axe", "Mace", "Flail"}, {"Shield"}},
		"warlock":     {{"Sword2H", "Axe2H", "Mace2H", "Dagger", "Sword", "Axe", "Mace", "Flail"}, {"Focus"}},
	} {
		w := weaponCfg{slots: []string{"Weapon1"}, labelSlots: map[int][]string{}, typeLabels: map[string][]int{}, typeSlots: map[string][]string{}}
		if len(c[1]) > 0 {
			w.slots = append(w.slots, "Offhand")
		}
		for i, slot := range w.slots {
			for _, t := range c[i] {
				w.types = append(w.types, t)
				w.typeLabels[t], w.typeSlots[t] = itemLabelsOf[t], []string{slot}
				for _, l := range itemLabelsOf[t] {
					if l != 54 && l != 14 && !slices.Contains(w.labelSlots[l], slot) {
						w.labelSlots[l] = append(w.labelSlots[l], slot)
					}
				}
			}
		}
		classWeapons[cls] = w
	}
}

var weaponSlots = []string{"Weapon1", "Weapon2", "Ranged", "Offhand"}

// useClassWeapons: thay các bảng ô / nhãn vũ khí mặc định bằng bảng của class
func useClassWeapons(cls string) {
	c, ok := classWeapons[cls]
	if !ok {
		return
	}
	isWeapon := map[string]bool{}
	for _, s := range weaponSlots {
		isWeapon[s] = true
		delete(slotItemLabels, s)
	}
	for l, slots := range labelSlots {
		if isWeapon[slots[0]] {
			delete(labelSlots, l)
		}
	}
	for l, slots := range c.labelSlots {
		labelSlots[l] = slots
	}
	var order []string
	for _, s := range slotOrder {
		if !isWeapon[s] {
			order = append(order, s)
		}
	}
	slotOrder = append(order, c.slots...)
	for t, slots := range itemTypeSlots {
		if isWeapon[slots[0]] {
			delete(itemTypeSlots, t)
		}
	}
	for _, t := range c.types {
		itemTypeSlots[t] = c.typeSlots[t]
		for _, s := range c.typeSlots[t] {
			slotItemLabels[s] = append(slotItemLabels[s], c.typeLabels[t])
		}
	}
	for raw, t := range itemTypeName { // ItemType riêng của game (StaffDruid…) → cùng ô với loại hiển thị
		if slots, ok := c.typeSlots[t]; ok && raw != "DaggerOffHand" {
			itemTypeSlots[raw] = slots
		}
	}
	weaponSlots, weaponTypeOrder, weaponTypeLabels = c.slots, c.types, c.typeLabels
	horadricLabelSlots[14] = []string{"Helm", "Chest", "Gloves", "Pants", "Boots"}
	horadricLabelSlots[0], horadricLabelSlots[8] = c.slots, c.labelSlots[8]
}

// ItemType → (itemType hiển thị, slots)
var itemTypeSlots = map[string][]string{
	"Helm":          {"Helm"},
	"ChestArmor":    {"Chest"},
	"Gloves":        {"Gloves"},
	"Legs":          {"Pants"},
	"Boots":         {"Boots"},
	"Amulet":        {"Amulet"},
	"Ring":          {"Ring1", "Ring2"},
	"Dagger":        {"Weapon1", "Weapon2"},
	"Sword":         {"Weapon1", "Weapon2"},
	"Axe":           {"Weapon1", "Weapon2"},
	"Mace":          {"Weapon1", "Weapon2"},
	"Wand":          {"Weapon1"},
	"Bow":           {"Ranged"},
	"Crossbow":      {"Ranged"},
	"Crossbow2H":    {"Ranged"},
	"Sword2H":       {"Weapon1"},
	"Axe2H":         {"Weapon1"},
	"Mace2H":        {"Weapon1"},
	"Polearm":       {"Weapon1"},
	"Staff":         {"Weapon1"},
	"Shield":        {"Offhand"},
	"Focus":         {"Offhand"},
	"DaggerOffHand": {"Offhand"},
}

var itemTypeName = map[string]string{
	"ChestArmor": "Chest", "Legs": "Pants", "Crossbow2H": "Crossbow", "DaggerOffHand": "Dagger",
	"StaffDruid": "Staff", "StaffSorcerer": "Staff", "Mace2HDruid": "Mace2H", "OffHandTotem": "Totem", "FocusBookOffHand": "Focus", "ShieldHTH": "Shield",
}

// ---------------------------------------------------------------------------
// Loader
// ---------------------------------------------------------------------------

type M = map[string]any

type Loader struct {
	src       string
	autoFetch bool
	cache     map[string]M
	missing   map[string]bool
	tree      map[string]bool // mọi file có trong repo (git ls-tree), nil = chưa nạp
	fetched   int
}

func (l *Loader) inTree(rel string) bool {
	if l.tree == nil {
		l.tree = map[string]bool{}
		out, err := exec.Command("git", "-C", l.src, "ls-tree", "-r", "--name-only", "HEAD", "json/base/meta", "json/enUS_Text/meta/StringList").Output()
		if err == nil {
			for _, line := range strings.Split(string(out), "\n") {
				if line != "" {
					l.tree[line] = true
				}
			}
		}
	}
	return l.tree["json/"+rel]
}

// TreeList: như List nhưng đọc danh sách file trong repo (kể cả file chưa checkout).
func (l *Loader) TreeList(rel, prefix, suffix string) []string {
	l.inTree("")
	var out []string
	dir := "json/" + rel + "/"
	for f := range l.tree {
		if !strings.HasPrefix(f, dir) {
			continue
		}
		n := strings.TrimPrefix(f, dir)
		if !strings.Contains(n, "/") && strings.HasPrefix(n, prefix) && strings.HasSuffix(n, suffix) {
			out = append(out, strings.TrimSuffix(n, suffix))
		}
	}
	sort.Strings(out)
	return out
}

func (l *Loader) path(rel string) string { return filepath.Join(l.src, "json", rel) }

func (l *Loader) fetch(rel string) bool {
	if !l.autoFetch {
		return false
	}
	if _, err := os.Stat(filepath.Join(l.src, ".git")); err != nil {
		return false
	}
	if !l.inTree(rel) {
		return false
	}
	l.fetched++
	pat := "/json/" + rel
	cmd := exec.Command("git", "-C", l.src, "sparse-checkout", "add", pat)
	cmd.Stderr = nil
	if err := cmd.Run(); err != nil {
		return false
	}
	_, err := os.Stat(l.path(rel))
	return err == nil
}

func (l *Loader) Load(rel string) M {
	if m, ok := l.cache[rel]; ok {
		return m
	}
	if l.missing[rel] {
		return nil
	}
	b, err := os.ReadFile(l.path(rel))
	if err != nil {
		if !l.fetch(rel) {
			l.missing[rel] = true
			return nil
		}
		b, err = os.ReadFile(l.path(rel))
		if err != nil {
			l.missing[rel] = true
			return nil
		}
	}
	var m M
	if err := json.Unmarshal(b, &m); err != nil {
		fmt.Fprintf(os.Stderr, "WARN parse %s: %v\n", rel, err)
		l.missing[rel] = true
		return nil
	}
	l.cache[rel] = m
	return m
}

// List trả về tên file (không đuôi suffix) trong thư mục rel khớp prefix.
func (l *Loader) List(rel, prefix, suffix string) []string {
	ents, err := os.ReadDir(l.path(rel))
	if err != nil {
		return nil
	}
	var out []string
	for _, e := range ents {
		n := e.Name()
		if strings.HasPrefix(n, prefix) && strings.HasSuffix(n, suffix) {
			out = append(out, strings.TrimSuffix(n, suffix))
		}
	}
	sort.Strings(out)
	return out
}

func (l *Loader) STL(name string) map[string]string {
	m := l.Load("enUS_Text/meta/StringList/" + name + ".stl.json")
	out := map[string]string{}
	if m == nil {
		return out
	}
	for _, e := range arr(m["arStrings"]) {
		o := obj(e)
		out[str(o["szLabel"])] = str(o["szText"])
	}
	return out
}

// --- JSON helpers ---

func obj(v any) M {
	m, _ := v.(M)
	return m
}
func arr(v any) []any {
	a, _ := v.([]any)
	return a
}
func str(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	}
	return ""
}
func num(v any) float64 {
	switch t := v.(type) {
	case float64:
		return t
	case string:
		f, _ := strconv.ParseFloat(t, 64)
		return f
	case bool:
		if t {
			return 1
		}
	}
	return 0
}
func formula(v any) string { return strings.TrimSpace(str(obj(v)["value"])) }
func snoName(v any) string { return str(obj(v)["name"]) }
func ints(v any) []int {
	var out []int
	for _, x := range arr(v) {
		out = append(out, int(num(x)))
	}
	return out
}

func h1(s string) uint32 {
	var h uint32
	for _, c := range strings.ToLower(s) {
		h = h*33 + uint32(c)
	}
	return h
}

// ---------------------------------------------------------------------------
// Expression evaluator
// ---------------------------------------------------------------------------

type Env interface {
	// Var trả về (giá trị, đã-resolve). ok=false → NaN.
	Var(name string) (float64, bool)
	// Fn: hàm đặc thù env (vd CurrentLegendaryRank). ok=false → dùng hàm chung.
	Fn(name string, args []float64) (float64, bool)
	// Str: biến chuỗi (VALUE1...). ok=false nếu không có.
	Str(name string) (string, bool)
	// Special: {payload:X}, {buffduration:X}
	Special(kind, arg string) (string, bool)
}

type tok struct {
	k string // num, id, op
	s string
	v float64
}

func lex(s string) ([]tok, error) {
	var out []tok
	i := 0
	isIDStart := func(c byte) bool { return c == '_' || c == '#' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') }
	isID := func(c byte) bool { return isIDStart(c) || (c >= '0' && c <= '9') }
	for i < len(s) {
		c := s[i]
		switch {
		case c == ' ' || c == '\t' || c == '\n' || c == '\r':
			i++
		case (c >= '0' && c <= '9') || (c == '.' && i+1 < len(s) && s[i+1] >= '0' && s[i+1] <= '9'):
			j := i
			for j < len(s) && ((s[j] >= '0' && s[j] <= '9') || s[j] == '.') {
				j++
			}
			if j < len(s) && (s[j] == 'e' || s[j] == 'E') {
				k := j + 1
				if k < len(s) && (s[k] == '-' || s[k] == '+') {
					k++
				}
				if k < len(s) && s[k] >= '0' && s[k] <= '9' {
					j = k
					for j < len(s) && s[j] >= '0' && s[j] <= '9' {
						j++
					}
				}
			}
			// hậu tố f (1.0f)
			v, err := strconv.ParseFloat(s[i:j], 64)
			if err != nil {
				return nil, err
			}
			if j < len(s) && (s[j] == 'f' || s[j] == 'F') {
				j++
			}
			out = append(out, tok{"num", s[i:j], v})
			i = j
		case isIDStart(c) || c == '"':
			j := i
			for j < len(s) {
				if s[j] == '"' {
					k := strings.IndexByte(s[j+1:], '"')
					if k < 0 {
						return nil, fmt.Errorf("unterminated quote")
					}
					j = j + 1 + k + 1
				} else if isID(s[j]) {
					j++
				} else if s[j] == '.' && j+1 < len(s) && (isIDStart(s[j+1]) || s[j+1] == '"' || (s[j+1] >= '0' && s[j+1] <= '9')) {
					j++
				} else {
					break
				}
			}
			out = append(out, tok{"id", s[i:j], 0})
			i = j
		default:
			two := ""
			if i+1 < len(s) {
				two = s[i : i+2]
			}
			switch two {
			case "<=", ">=", "==", "!=", "&&", "||":
				out = append(out, tok{"op", two, 0})
				i += 2
				continue
			}
			if strings.ContainsRune("+-*/%<>()?:,!", rune(c)) {
				out = append(out, tok{"op", string(c), 0})
				i++
				continue
			}
			return nil, fmt.Errorf("bad char %q in %q", c, s)
		}
	}
	return out, nil
}

type parser struct {
	t   []tok
	p   int
	env Env
	st  *Stats
}

func (p *parser) peek() tok {
	if p.p < len(p.t) {
		return p.t[p.p]
	}
	return tok{k: "eof"}
}
func (p *parser) isOp(s string) bool { t := p.peek(); return t.k == "op" && t.s == s }
func (p *parser) next() tok          { t := p.peek(); p.p++; return t }

func b2f(b bool) float64 {
	if b {
		return 1
	}
	return 0
}

func (p *parser) ternary() float64 { return p.or() }

// cond: "a ? b : c" gắn CHẶT hơn mọi phép hai ngôi, đúng như công thức đã biên dịch của game
// ("5 - Mod.Upgrade2 ? SF_30 : 0" = 5 − (Mod ? SF_30 : 0); "Mod ? 7 : 3 * SF_21" = (Mod ? 7 : 3) × SF_21).
func (p *parser) cond() float64 {
	c := p.unary()
	for p.isOp("?") {
		p.next()
		a := p.ternary()
		if !p.isOp(":") {
			panic("expected :")
		}
		p.next()
		b := p.unary()
		switch {
		case math.IsNaN(c):
			if a != b {
				a = math.NaN()
			}
			c = a
		case c != 0:
			c = a
		default:
			c = b
		}
	}
	return c
}
func (p *parser) or() float64 {
	v := p.and()
	for p.isOp("||") {
		p.next()
		w := p.and()
		v = b2f(v != 0 || w != 0)
	}
	return v
}
func (p *parser) and() float64 {
	v := p.eq()
	for p.isOp("&&") {
		p.next()
		w := p.eq()
		v = b2f(v != 0 && w != 0)
	}
	return v
}
func (p *parser) eq() float64 {
	v := p.rel()
	for p.isOp("==") || p.isOp("!=") {
		op := p.next().s
		w := p.rel()
		if math.IsNaN(v) || math.IsNaN(w) {
			v = math.NaN()
		} else if op == "==" {
			v = b2f(v == w)
		} else {
			v = b2f(v != w)
		}
	}
	return v
}
func (p *parser) rel() float64 {
	v := p.add()
	for p.isOp("<") || p.isOp(">") || p.isOp("<=") || p.isOp(">=") {
		op := p.next().s
		w := p.add()
		if math.IsNaN(v) || math.IsNaN(w) {
			v = math.NaN()
			continue
		}
		switch op {
		case "<":
			v = b2f(v < w)
		case ">":
			v = b2f(v > w)
		case "<=":
			v = b2f(v <= w)
		case ">=":
			v = b2f(v >= w)
		}
	}
	return v
}
func (p *parser) add() float64 {
	v := p.mul()
	for p.isOp("+") || p.isOp("-") {
		op := p.next().s
		w := p.mul()
		if op == "+" {
			v += w
		} else {
			v -= w
		}
	}
	return v
}
func (p *parser) mul() float64 {
	v := p.cond()
	for p.isOp("*") || p.isOp("/") || p.isOp("%") {
		op := p.next().s
		w := p.cond()
		switch op {
		case "*":
			// 0 * NaN = 0 (vd Mod.UpgradeA * SF_13 khi mod tắt)
			if v == 0 || w == 0 {
				v = 0
			} else {
				v *= w
			}
		case "/":
			if w == 0 {
				v = 0
			} else {
				v /= w
			}
		case "%":
			v = math.Mod(v, w)
		}
	}
	return v
}
func (p *parser) unary() float64 {
	if p.isOp("-") {
		p.next()
		return -p.unary()
	}
	if p.isOp("+") {
		p.next()
		return p.unary()
	}
	if p.isOp("!") {
		p.next()
		v := p.unary()
		if math.IsNaN(v) {
			return v
		}
		return b2f(v == 0)
	}
	return p.primary()
}
func (p *parser) primary() float64 {
	t := p.next()
	switch t.k {
	case "num":
		return t.v
	case "op":
		if t.s == "(" {
			v := p.ternary()
			if p.isOp(")") {
				p.next()
			}
			return v
		}
		panic("unexpected " + t.s)
	case "id":
		if p.isOp("(") {
			p.next()
			var args []float64
			var raw []string
			for !p.isOp(")") && p.peek().k != "eof" {
				start := p.p
				args = append(args, p.ternary())
				var sb []string
				for _, tt := range p.t[start:p.p] {
					sb = append(sb, tt.s)
				}
				raw = append(raw, strings.Join(sb, ""))
				if p.isOp(",") {
					p.next()
				}
			}
			p.next()
			return p.call(t.s, args, raw)
		}
		return p.ident(t.s)
	}
	panic("unexpected eof")
}

var reAttrLike = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)+(#.*)?$`)

func (p *parser) ident(name string) float64 {
	if name == "NaN" {
		return math.NaN()
	}
	if v, ok := p.env.Var(name); ok {
		return v
	}
	if v, ok := builtinConst[name]; ok {
		return v
	}
	if m := rePowerTag.FindStringSubmatch(name); m != nil {
		i, _ := strconv.Atoi(m[2])
		return p.st.b.powerEnv(m[1]).sf(i)
	}
	if m := reAffixStatic.FindStringSubmatch(strings.ReplaceAll(name, "Static_Value", "Static Value")); m != nil && m[1] != "" {
		i, _ := strconv.Atoi(m[2])
		return p.st.b.affixStatic(m[1], i)
	}
	if strings.HasPrefix(name, "SF.") {
		return p.st.b.stringFormula(name[3:], p.env)
	}
	if strings.HasPrefix(name, "Owner.") {
		if strings.Contains(name, "Weapon_Damage") { // tính theo % sát thương vũ khí: Min = 1, Delta = 0 (text hiện "N%")
			return b2f(strings.Contains(name, "Min"))
		}
		p.st.assumed0++
		return 0
	}
	if strings.HasPrefix(name, "SNO.") {
		return 0
	}
	if name == "Level" {
		return charLevel
	}
	if name == "Paragon_Level" {
		return 300 // tối đa
	}
	if strings.HasPrefix(name, "Mod.") || name == "ADVANCED_TOOLTIP" {
		return 0
	}
	if strings.HasPrefix(name, "Weapon_Expertise_Level") { // Barbarian: luôn tính Expertise rank tối đa (như mặc định của maxroll)
		return expertiseMaxRank
	}
	// Unique luôn render ở bậc Mythic (giá trị max, user chốt 2026-12-30)
	if name == "SF.IsMythic" {
		return 1
	}
	// Thuộc tính nhân vật (Attack_Speed_Bonus, ..._Per_Power#...) → 0 (chưa có gear).
	if reAttrLike.MatchString(name) && !strings.HasPrefix(name, "SF_") && !strings.HasPrefix(name, "Affix_Value") {
		p.st.assumed0++
		return 0
	}
	p.st.unknownIdents[name]++
	return math.NaN()
}

func (p *parser) call(name string, a []float64, raw []string) float64 {
	if v, ok := p.env.Fn(name, a); ok {
		return v
	}
	arg := func(i int) float64 {
		if i < len(a) {
			return a[i]
		}
		return math.NaN()
	}
	last := func() float64 {
		if len(a) == 0 {
			return math.NaN()
		}
		return a[len(a)-1]
	}
	switch {
	case strings.EqualFold(name, "FloatRangeWithIntervalUniqueAffixPityBonus"):
		return last()
	}
	switch strings.ToLower(name) {
	case "min", "max", "pin", "clamp", "floor", "ceil", "round", "pow", "abs":
		name = map[string]string{"min": "Min", "max": "Max", "pin": "Pin", "clamp": "Clamp", "floor": "Floor", "ceil": "Ceil", "round": "Round", "pow": "Pow", "abs": "Abs"}[strings.ToLower(name)]
	}
	switch name {
	case "Min":
		return math.Min(arg(0), arg(1))
	case "Max":
		return math.Max(arg(0), arg(1))
	case "Pin", "Clamp":
		return math.Max(arg(1), math.Min(arg(2), arg(0)))
	case "Floor":
		return math.Floor(arg(0))
	case "Ceil":
		return math.Ceil(arg(0))
	case "Round", "ROUND":
		return math.Round(arg(0))
	case "Pow":
		return math.Pow(arg(0), arg(1))
	case "Abs":
		return math.Abs(arg(0))
	case "RandomInt", "RandomFloat", "FloatRandomRangeWithInterval", "FloatRangeWithInterval",
		"FloatRandomRangeWithIntervalUniqueAffixPityBonus":
		if p.st.lowRoll { // số nhỏ nhất: RandomX(min, max) · …WithInterval(bước, min, max)
			if strings.HasPrefix(name, "Random") {
				return arg(0)
			}
			return arg(1)
		}
		return last() // MAX
	case "SharedRandomFloat":
		if p.st.lowRoll {
			return 0
		}
		return 1
	case "GetCollectiblePowerEquippedSlotIndex": // không gắn = -1 (như maxroll)
		return -1
	case "ParagonNodeIsPurchased", "GetBonusMaxChargesForPower", "SkillRank": // chưa có paragon / đồ / talent khác
		return 0
	case "ParagonGetGlyphLevel":
		return glyphMaxLevel
	case "TableHealthToFlat": // như maxroll: x × flHPScalar[level] × 50
		return math.Floor(arg(0) * p.st.b.healthToFlat(arg(1)))
	case "ToPlayerDmgNum":
		return math.Floor(arg(0) * p.st.b.healthToFlat(charLevel))
	case "Table":
		return p.st.b.table(int(arg(0)), arg(1))
	}
	if v, ok := builtinConst[name]; ok {
		if math.IsNaN(v) {
			p.st.unknownFns[name]++
		}
		return v
	}
	if strings.HasPrefix(name, "Is") || strings.HasPrefix(name, "Has") || strings.Contains(name, "Has") || strings.Contains(name, "IsEquipped") ||
		strings.HasSuffix(name, "Enabled") || strings.HasSuffix(name, "Active") {
		return 0
	}
	p.st.unknownFns[name]++
	return math.NaN()
}

// {payload:X}, {PAYLOAD:X}, {dot:X}, {buffDuration:X}… (game viết hoa / thường lẫn lộn)
var reStaticTypo = regexp.MustCompile(`Affix\.((?:[A-Za-z0-9_]+\.)?)"?Static[ _]?Value[ _]*(\d+) *"?`)

var reSpecialTag = regexp.MustCompile(`(?i)^(payload|dot|buffduration|fortified):`)

func (s *Stats) eval(expr string, env Env) (v float64) {
	expr = strings.ReplaceAll(strings.TrimSpace(expr), "? :", "?") // lỗi gõ trong data game (Ravens: "SF_35 ? : SF_37 : 6")
	expr = reSwapTernary.ReplaceAllString(expr, "$1 ? $2 : $3")    // Command Ae'grom: "SF_25 : 0 ? SF_1"
	expr = strings.ReplaceAll(expr, "+{}", "")                     // "({SF_0}+{})*100"
	// Affix.Static_Value_0, Affix."Static Value  1", Affix."Static Value 3*100" → Affix."Static Value N"
	if fixed := reStaticTypo.ReplaceAllString(expr, `Affix.${1}"Static Value ${2}"`); fixed != expr {
		if expr = fixed; strings.Count(expr, `"`)%2 == 1 {
			i := strings.LastIndex(expr, `"`)
			expr = expr[:i] + expr[i+1:]
		}
	}
	if expr == "" {
		return math.NaN()
	}
	// {X} trong biểu thức → giá trị
	expr = reBrace.ReplaceAllStringFunc(expr, func(m string) string {
		name := strings.TrimSpace(m[1 : len(m)-1])
		if strings.Contains(name, ":") { // "[{buffduration:X}|1|]"
			if kv := strings.SplitN(name, ":", 2); reSpecialTag.MatchString(name) && !strings.EqualFold(kv[0], "fortified") {
				if out, ok := env.Special(strings.ToLower(kv[0]), kv[1]); ok {
					if v, err := strconv.ParseFloat(strings.Trim(reTag.ReplaceAllString(out, ""), "%"), 64); err == nil {
						return "(" + strconv.FormatFloat(v, 'g', -1, 64) + ")"
					}
				}
			}
			return "NaN"
		}
		var x float64
		if xv, ok := env.Var(name); ok {
			x = xv
		} else {
			x = s.eval(name, env)
		}
		if math.IsNaN(x) {
			return "NaN"
		}
		return "(" + strconv.FormatFloat(x, 'g', -1, 64) + ")"
	})
	// dung thứ lỗi typo trong data game: ngoặc thừa, thiếu dấu "
	expr = strings.NewReplacer("{", "", "}", "", "[", "", "]", "").Replace(expr)
	if strings.Count(expr, `"`)%2 == 1 {
		expr += `"`
	}
	toks, err := lex(expr)
	if err != nil {
		s.perr(expr)
		return math.NaN()
	}
	defer func() {
		if r := recover(); r != nil {
			s.perr(expr)
			v = math.NaN()
		}
	}()
	p := &parser{t: toks, env: env, st: s}
	v = p.ternary()
	// ":" thừa ở cuối là typo trong data game (Cooldown Iron Maelstrom "A ? 0 : B : C ? 0 : B") → bỏ phần sau
	if p.peek().k != "eof" && !p.isOp(":") {
		s.perr(expr)
		return math.NaN()
	}
	return v
}

var reBrace = regexp.MustCompile(`\{[^{}]+\}`)

// ---------------------------------------------------------------------------
// Template renderer
// ---------------------------------------------------------------------------

type Stats struct {
	b             *Builder
	unresolved    int
	assumed0      int
	parseErr      int
	unknownIdents map[string]int
	unknownFns    map[string]int
	perrSamples   []string
	curTpl        string
	// raw: số bị làm tròn khi hiển thị thì kèm giá trị gốc <span class="rv" data-v="9.75">9.8</span>
	// (aspect / unique: JS nhân stack với giá trị gốc, FORMULA §6.4c)
	raw bool
	// whole: số % không ghi số chữ số lẻ ("|%x|") hiện số nguyên như game / maxroll (Emberfury 21.67 → 22%)
	whole bool
	// lowRoll: dòng random lấy giá trị nhỏ nhất thay vì MAX (khoảng min – max của affix)
	lowRoll bool
}

func (s *Stats) perr(expr string) {
	s.parseErr++
	if len(s.perrSamples) < 25 {
		t := s.curTpl
		if len(t) > 160 {
			t = t[:160]
		}
		s.perrSamples = append(s.perrSamples, expr+"   <<TPL "+t)
	}
}

const unk = `<span class="c-unk">?</span>`

func fmtNum(v float64, dec int) string {
	if dec < 0 {
		dec = 2
	}
	if dec == 0 { // 32.5 → 33 (FormatFloat làm tròn về số chẵn: 32)
		v = math.Copysign(math.Floor(math.Abs(v)+0.5), v)
	}
	s := strconv.FormatFloat(v, 'f', dec, 64)
	if strings.Contains(s, ".") {
		s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
	}
	if s == "-0" {
		s = "0"
	}
	return s
}

// fmtSpec: "%", "1%", "%x", "+%", "x%", "~", "1", ...
func (s *Stats) formatVal(v float64, spec string) string {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		s.unresolved++
		return unk
	}
	dec := -1
	plus, pct, mult := false, false, false
	for _, c := range spec {
		switch {
		case c >= '0' && c <= '9':
			dec = int(c - '0')
		case c == '%':
			pct = true
		case c == 'x' || c == 'X':
			mult = true
		case c == '+':
			plus = true
		}
	}
	if dec < 0 {
		dec = 1
		if !pct {
			dec = 2
		} else if s.whole {
			dec = 0
		}
	}
	out := fmtNum(v, dec)
	if s.raw {
		// bỏ qua sai số float (69.9985 → 70): chỉ ghi khi lệch ≥ 0.01
		if r, err := strconv.ParseFloat(out, 64); err == nil && math.Abs(v-r) >= 0.01 {
			full := fmtNum(v, 4)
			out = `<span class="rv" data-v="` + full + `">` + out + `</span>`
		}
	}
	if plus && v > 0 {
		out = "+" + out
	}
	if pct {
		out += "%"
	}
	if mult {
		out += "[x]"
	}
	return out
}

var spanClass = map[string]string{
	"c_number": "c-number", "c_important": "c-important", "c_random": "c-random",
	"c_label": "c-label", "c_resource": "c-resource", "c_white": "c-white", "c_gray": "c-label",
	"c_legendary": "c-legendary", "c_unique": "c-unique", "c_bonus": "c-number", "c_mythic": "c-mythic", "c_set": "c-set",
}

func (s *Stats) render(tpl string, env Env) string {
	prevTpl := s.curTpl
	s.curTpl = tpl
	defer func() { s.curTpl = prevTpl }()
	var b strings.Builder
	type frame struct{ cond, inElse, parentOn bool }
	var stack []frame
	on := func() bool {
		if len(stack) == 0 {
			return true
		}
		f := stack[len(stack)-1]
		return f.parentOn && (f.cond != f.inElse)
	}
	openSpans := 0
	emit := func(x string) {
		if on() {
			b.WriteString(x)
		}
	}
	i := 0
	for i < len(tpl) {
		c := tpl[i]
		switch c {
		case '{':
			j := strings.IndexByte(tpl[i:], '}')
			if j < 0 {
				emit(html.EscapeString(tpl[i:]))
				i = len(tpl)
				continue
			}
			tag := tpl[i+1 : i+j]
			i += j + 1
			switch {
			case strings.HasPrefix(tag, "if:"):
				cond := false
				if on() {
					if tag == "if:SF.IsMythic" {
						cond = true // unique luôn ở bậc Mythic
					} else {
						v := s.eval(tag[3:], env)
						cond = !math.IsNaN(v) && v != 0
					}
				}
				stack = append(stack, frame{cond: cond, parentOn: on()})
			case tag == "else":
				if len(stack) > 0 {
					stack[len(stack)-1].inElse = true
				}
			case tag == "/if":
				if len(stack) > 0 {
					stack = stack[:len(stack)-1]
				}
			case tag == "/c" || strings.HasPrefix(tag, "/c:") || strings.HasPrefix(tag, "/c_"):
				if on() && openSpans > 0 {
					b.WriteString("</span>")
					openSpans--
				}
			case strings.HasPrefix(tag, "c_") || strings.HasPrefix(tag, "c:"):
				if on() {
					cls := spanClass[tag]
					if cls == "" {
						cls = "c-other"
					}
					b.WriteString(`<span class="` + cls + `">`)
					openSpans++
				}
			case tag == "u" || tag == "/u" || tag == "b" || tag == "/b" || tag == "i" || tag == "/i":
				emit("<" + tag + ">")
			case strings.HasPrefix(tag, "icon:"):
				ic := strings.SplitN(tag[5:], ",", 2)[0]
				switch ic {
				case "bullet":
					emit("• ")
				case "arrow":
					emit("→ ")
				}
			case reSpecialTag.MatchString(tag):
				if on() {
					kv := strings.SplitN(tag, ":", 2)
					kv[0] = strings.ToLower(kv[0])
					if out, ok := env.Special(kv[0], kv[1]); ok {
						b.WriteString(out)
					} else {
						s.unresolved++
						b.WriteString(unk)
					}
				}
			default:
				if !on() {
					continue
				}
				if sv, ok := env.Str(tag); ok {
					b.WriteString(html.EscapeString(sv))
					continue
				}
				name := strings.TrimSuffix(tag, "%")
				v := math.NaN()
				if vv, ok := env.Var(name); ok {
					v = vv
				} else {
					v = s.eval(name, env)
				}
				spec := ""
				if strings.HasSuffix(tag, "%") {
					spec = "%"
					v *= 100
				}
				b.WriteString(s.formatVal(v, spec))
			}
		case '[':
			j := strings.IndexByte(tpl[i:], ']')
			if j < 0 {
				emit(html.EscapeString(tpl[i:]))
				i = len(tpl)
				continue
			}
			inner := tpl[i+1 : i+j]
			if strings.Contains(inner, "{c_") { // "[" thừa trong text game (Bash "[{c_number}[{SF_2}]th")
				i++
				continue
			}
			i += j + 1
			if !on() {
				continue
			}
			parts := strings.Split(inner, "|")
			spec, k := "", 1.0
			if len(parts) > 2 && strings.TrimSpace(parts[2]) == "*100" { // "[Affix_Value_1|%x|*100]": giá trị là tỉ lệ, hiện ra phần trăm
				k = 100
				parts[2] = ""
			}
			if len(parts) > 1 {
				spec = strings.Join(parts[1:], "") // "|1||%x|" = 1 chữ số thập phân + %x
			}
			if strings.Contains(inner, "Owner.Weapon_Damage") {
				spec, k = "%", 100
			}
			v := s.eval(strings.ReplaceAll(strings.TrimSuffix(strings.TrimSpace(parts[0]), "%"), "? :", "?"), env) * k // "[50%|%x|]"
			b.WriteString(s.formatVal(v, spec))
		case '\n':
			emit("<br>")
			i++
		case '\r':
			i++
		default:
			// copy run of plain text
			j := i
			for j < len(tpl) && tpl[j] != '{' && tpl[j] != '[' && tpl[j] != '\n' && tpl[j] != '\r' {
				j++
			}
			emit(html.EscapeString(tpl[i:j]))
			i = j
		}
	}
	for ; openSpans > 0; openSpans-- {
		b.WriteString("</span>")
	}
	out := strings.TrimSpace(reUnkLife.ReplaceAllString(b.String(), ""))
	for strings.HasPrefix(out, "<br>") {
		out = strings.TrimSpace(strings.TrimPrefix(out, "<br>"))
	}
	for strings.HasSuffix(out, "<br>") {
		out = strings.TrimSpace(strings.TrimSuffix(out, "<br>"))
	}
	return fixPlural(out)
}

// ---------------------------------------------------------------------------
// Envs
// ---------------------------------------------------------------------------

type baseEnv struct{}

func (baseEnv) Var(string) (float64, bool)            { return 0, false }
func (baseEnv) Fn(string, []float64) (float64, bool)  { return 0, false }
func (baseEnv) Str(string) (string, bool)             { return "", false }
func (baseEnv) Special(string, string) (string, bool) { return "", false }

// PowerEnv: SF_n của một Power.
type PowerEnv struct {
	baseEnv
	b     *Builder
	name  string
	p     M
	sfs   []string
	memo  map[int]float64
	busy  map[int]bool
	mods  map[string]bool
	level float64
	next  Env // fallback (vd AffixEnv)
	// > 0: SkillRank(…) trả về giá trị này (power cơ chế class phụ thuộc rank skill gốc)
	skillRank float64
}

func (b *Builder) powerEnv(name string) *PowerEnv {
	if e, ok := b.powerEnvs[name]; ok {
		return e
	}
	p := b.L.Load("base/meta/Power/" + name + ".pow.json")
	e := &PowerEnv{b: b, name: name, p: p, memo: map[int]float64{}, busy: map[int]bool{}, mods: map[string]bool{}, level: 1}
	if p != nil {
		for _, f := range arr(p["ptScriptFormulas"]) {
			e.sfs = append(e.sfs, formula(obj(f)["tFormula"]))
		}
	}
	b.powerEnvs[name] = e
	return e
}

func (e *PowerEnv) withMods(mods ...string) *PowerEnv {
	n := &PowerEnv{b: e.b, name: e.name, p: e.p, sfs: e.sfs, memo: map[int]float64{}, busy: map[int]bool{}, mods: map[string]bool{}, level: e.level, next: e.next}
	for _, m := range mods {
		n.mods[m] = true
	}
	return n
}

// atLevel: bản sao env (giữ mod đang bật) ở rank skill l
func (e *PowerEnv) atLevel(l float64) *PowerEnv {
	n := e.withMods()
	for k, v := range e.mods {
		n.mods[k] = v
	}
	n.level = l
	return n
}

func (e *PowerEnv) sf(i int) float64 {
	if v, ok := e.memo[i]; ok {
		return v
	}
	if i < 0 || i >= len(e.sfs) || e.busy[i] {
		return math.NaN()
	}
	e.busy[i] = true
	v := e.b.st.eval(e.sfs[i], e)
	e.busy[i] = false
	e.memo[i] = v
	return v
}

var reSwapTernary = regexp.MustCompile(`^(\w+) : (\w+) \? (\w+)$`)
var reSF = regexp.MustCompile(`^(?:SF_|Script Formula )(\d+)$`)
var rePowerTag = regexp.MustCompile(`^PowerTag\.([A-Za-z0-9_]+)\."Script Formula (\d+)"$`)
var reAffixStatic = regexp.MustCompile(`^Affix\.(?:([A-Za-z0-9_]+)\.)?"Static[ _]Value[ _](\d+)"$`)

func (e *PowerEnv) Var(name string) (float64, bool) {
	if m := reSF.FindStringSubmatch(name); m != nil {
		i, _ := strconv.Atoi(m[1])
		return e.sf(i), true
	}
	switch name {
	case "sLevel", "slevel":
		return e.level, true
	case "ADVANCED_TOOLTIP":
		return 0, true
	}
	if strings.HasPrefix(name, "Mod.") {
		return b2f(e.mods[name[4:]]), true
	}
	if m := rePowerTag.FindStringSubmatch(name); m != nil {
		i, _ := strconv.Atoi(m[2])
		if m[1] == e.name {
			return e.sf(i), true
		}
		return e.b.powerEnv(m[1]).sf(i), true
	}
	if m := reAffixStatic.FindStringSubmatch(name); m != nil && m[1] != "" {
		i, _ := strconv.Atoi(m[2])
		return e.b.affixStatic(m[1], i), true
	}
	if e.p != nil {
		switch name {
		case "Resource Cost":
			for _, rc := range arr(e.p["arResourceCosts"]) {
				v := e.b.st.eval(formula(obj(rc)["tInitialCost"]), e)
				if v == 0 { // skill giữ phím (Whirlwind, Dance of Knives) trừ theo từng nhịp → ghi mức tối thiểu cần có để tung
					if mn := e.b.st.eval(formula(obj(rc)["tMinRequired"]), e); mn > 0 {
						v = mn
					}
				}
				return v, true
			}
			return 0, true
		case "Cooldown Time":
			return e.b.st.eval(formula(e.p["tCooldownTime"]), e), true
		case "Combat Effect Chance":
			return e.b.st.eval(formula(e.p["tCombatEffectChance"]), e), true
		case "Max Charges":
			return e.b.st.eval(formula(e.p["tMaxCharges"]), e), true
		case "Recharge Time", "Charge Recharge Time":
			return e.b.st.eval(formula(e.p["tRechargeTime"]), e), true
		}
	}
	if e.next != nil {
		return e.next.Var(name)
	}
	if reOtherAffix.MatchString(name) { // skill cộng thêm theo unique / aspect khác: không mặc → 0
		return 0, true
	}
	return 0, false
}

var reOtherAffix = regexp.MustCompile(`^Affix_Value_\d+#`)

func (e *PowerEnv) Fn(name string, a []float64) (float64, bool) {
	if name == "SkillRank" && e.skillRank > 0 {
		return e.skillRank, true
	}
	if e.next != nil {
		return e.next.Fn(name, a)
	}
	return 0, false
}

func (e *PowerEnv) Special(kind, arg string) (string, bool) {
	if e.p == nil {
		return "", false
	}
	h := h1(arg)
	switch kind {
	case "payload", "dot", "fortified":
		field := "tDamage"
		if kind == "fortified" {
			field = "tFortifiedHealth"
		}
		for _, pl := range arr(e.p["arPayloads"]) {
			o := obj(pl)
			if uint32(num(o["dwID"])) == h {
				v := e.b.st.eval(formula(obj(o[field])["tHitpointScalar"]), e)
				return e.b.st.formatVal(v*100, "%"), true
			}
		}
		if kind != "dot" {
			break
		}
		for _, bf := range arr(e.p["arBuffs"]) { // DoT của buff: sát thương mỗi giây × thời gian (như maxroll)
			o := obj(bf)
			if uint32(num(o["dwID"])) == h && num(o["bDealsDOT"]) != 0 {
				dps := e.b.st.eval(formula(obj(obj(o["tDOT"])["tDamage"])["tHitpointScalar"]), e)
				if num(o["bInfinite"]) != 0 { // không hết hạn (Blizzard): công thức đã là tổng cả đợt
					return e.b.st.formatVal(dps*100, "%"), true
				}
				return e.b.st.formatVal(dps*e.b.st.eval(formula(o["tDuration"]), e)*100, "%"), true
			}
		}
	case "buffduration":
		for _, bf := range arr(e.p["arBuffs"]) {
			o := obj(bf)
			if uint32(num(o["dwID"])) == h {
				v := e.b.st.eval(formula(o["tDuration"]), e)
				return e.b.st.formatVal(v, ""), true
			}
		}
	}
	return "", false
}

// AffixEnv: Affix_Value_N + Static Value; fallback snoPassivePower.
type AffixEnv struct {
	baseEnv
	b     *Builder
	a     M
	rank  float64
	ip    float64
	power *PowerEnv
	// bonus Mythic (Item_Affix_Bonus_Per_Magic_Type của S14_Mythic_UniquePotency = 0.3): nhân vào
	// Affix_Value không có bIgnoreAffixBonuses (vd Crown of Lucion 7.5% → 9.8%, như maxroll)
	mythic float64
}

func (b *Builder) affixEnv(a M) *AffixEnv {
	e := &AffixEnv{b: b, a: a}
	// như maxroll oo(): rank tối đa = max 3 phần tử đầu của arMaxLegendaryRanks (phần sau là bậc
	// không dùng cho aspect thường, vd Debilitating Toxins [6,6,11,16] → 11 → 30% chứ không phải 35%)
	for i, r := range ints(a["arMaxLegendaryRanks"]) {
		if i < 3 && float64(r) > e.rank {
			e.rank = float64(r)
		}
	}
	if pp := snoName(a["snoPassivePower"]); pp != "" {
		pe := b.powerEnv(pp).withMods()
		pe.next = e
		e.power = pe
	}
	return e
}

var reAffixValue = regexp.MustCompile(`^Affix_Value_(\d+)$`)

func (e *AffixEnv) Var(name string) (float64, bool) {
	if m := reAffixValue.FindStringSubmatch(name); m != nil {
		i, _ := strconv.Atoi(m[1])
		attrs := arr(e.a["ptItemAffixAttributes"])
		val := func(at any) float64 {
			v := e.b.attrSpecValue(obj(obj(at)["tAttribute"]), e)
			if e.mythic > 0 && num(obj(at)["bIgnoreAffixBonuses"]) == 0 {
				v *= 1 + e.mythic
			}
			return v
		}
		for _, at := range attrs {
			if str(obj(obj(at)["tAttribute"])["__eAttribute_name__"]) == name {
				return val(at), true
			}
		}
		if i-1 < len(attrs) {
			return val(attrs[i-1]), true
		}
		return math.NaN(), true
	}
	if m := reAffixStatic.FindStringSubmatch(name); m != nil {
		i, _ := strconv.Atoi(m[2])
		if m[1] != "" {
			return e.b.affixStatic(m[1], i), true
		}
		sv := arr(e.a["arStaticValues"])
		if i < len(sv) {
			return num(sv[i]), true
		}
		return math.NaN(), true
	}
	if e.power != nil && (reSF.MatchString(name) || strings.HasPrefix(name, "Mod.") || name == "sLevel") {
		return e.power.Var(name)
	}
	// Mô tả dùng thẳng tên attribute của affix (vd seal: "[Hitpoints_Max_Percent_Bonus*100|%|]",
	// "[Multiplicative_Damage_Percent_Bonus_Per_Skill_Tag(1780419200)*100|%x|]")
	attr, param := strings.TrimSpace(name), ""
	if i := strings.Index(attr, "#"); i > 0 { // "Attr#Skill_Cutthroat": param dạng tên → khớp theo tên attribute
		attr = attr[:i]
	} else if i := strings.Index(attr, "("); i > 0 && strings.HasSuffix(attr, ")") {
		attr, param = attr[:i], attr[i+1:len(attr)-1]
	}
	for _, at := range arr(e.a["ptItemAffixAttributes"]) {
		t := obj(obj(at)["tAttribute"])
		if str(t["__eAttribute_name__"]) != attr {
			continue
		}
		if param != "" {
			if pv, err := strconv.ParseFloat(param, 64); err == nil && int64(pv) != int64(num(t["nParam"])) && int32(int64(pv)) != int32(int64(num(t["nParam"]))) {
				continue
			}
		}
		v := e.b.attrSpecValue(t, e)
		if e.mythic > 0 && num(obj(at)["bIgnoreAffixBonuses"]) == 0 {
			v *= 1 + e.mythic
		}
		return v, true
	}
	return 0, false
}

func (e *AffixEnv) Fn(name string, a []float64) (float64, bool) {
	switch name {
	case "CurrentLegendaryRank":
		return e.rank, true
	case "IPower":
		return e.ip, true
	}
	return 0, false
}

func (e *AffixEnv) Special(kind, arg string) (string, bool) {
	if e.power != nil {
		return e.power.Special(kind, arg)
	}
	return "", false
}

// ValEnv: biến cố định (VALUE, VALUE1, GlyphAffixScalar, IPower...)
type ValEnv struct {
	baseEnv
	nums map[string]float64
	strs map[string]string
	ip   float64
	next Env
}

func (e *ValEnv) Var(name string) (float64, bool) {
	if v, ok := e.nums[name]; ok {
		return v, true
	}
	for k, v := range e.nums {
		if strings.EqualFold(k, name) {
			return v, true
		}
	}
	if e.next != nil {
		return e.next.Var(name)
	}
	return 0, false
}
func (e *ValEnv) Str(name string) (string, bool) {
	if v, ok := e.strs[name]; ok {
		return v, true
	}
	return "", false
}
func (e *ValEnv) Fn(name string, a []float64) (float64, bool) {
	if name == "IPower" {
		return e.ip, true
	}
	if e.next != nil {
		return e.next.Fn(name, a)
	}
	return 0, false
}
func (e *ValEnv) Special(kind, arg string) (string, bool) {
	if e.next != nil {
		return e.next.Special(kind, arg)
	}
	return "", false
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

type Builder struct {
	L          *Loader
	cls        classCfg
	st         *Stats
	powerEnvs  map[string]*PowerEnv
	attrForms  map[string][]M // AttributeFormulas: name → ranges
	tables     [][]float64
	attrDesc   map[string]string
	hpScalar   map[int]float64   // LevelScaling: level → flHPScalar
	lvPower    map[int]float64   // LevelScaling: level → nBaseItemPower + nItemPowerDelta
	skillTags  map[uint32]string // hash → tag name
	tagNames   map[string]string // tag name → display
	powerBySno map[int]string
	affixCache map[string]M
	strForms   map[string]string
}

func (b *Builder) stringFormula(name string, env Env) float64 {
	if b.strForms == nil {
		b.strForms = map[string]string{}
		if g := b.L.Load("base/meta/GameBalance/StringFormulas.gam.json"); g != nil {
			for _, d := range arr(g["ptData"]) {
				for _, e := range arr(obj(d)["tEntries"]) {
					o := obj(e)
					b.strForms[str(obj(o["tHeader"])["szName"])] = formula(o["tStringFormula"])
				}
			}
		}
	}
	f, ok := b.strForms[name]
	if !ok {
		b.st.unknownIdents["SF."+name]++
		return math.NaN()
	}
	return b.st.eval(f, env)
}

func (b *Builder) table(i int, x float64) float64 {
	if i < 0 || i >= len(b.tables) || math.IsNaN(x) {
		return math.NaN()
	}
	t := b.tables[i]
	k := int(x)
	if k < 0 {
		k = 0
	}
	if k >= len(t) {
		k = len(t) - 1
	}
	return t[k]
}

func (b *Builder) affix(name string) M {
	if a, ok := b.affixCache[name]; ok {
		return a
	}
	a := b.L.Load("base/meta/Affix/" + name + ".aff.json")
	b.affixCache[name] = a
	return a
}

func (b *Builder) affixStatic(name string, i int) float64 {
	a := b.affix(name)
	if a == nil {
		return math.NaN()
	}
	sv := arr(a["arStaticValues"])
	if i < len(sv) {
		return num(sv[i])
	}
	return math.NaN()
}

// Attribute "flat" được game nhân theo bảng LevelScaling (maxroll: ux + TableHealthToFlat).
var flatScaledAttrs = map[string]bool{
	"Affix_Flat_Value_1": true, "Affix_Flat_Value_2": true, "Thorns_Flat": true, "Flat_Hitpoints_On_Kill": true,
	"Flat_Hitpoints_On_Hit": true, "Flat_Damage_Shield_On_Kill": true, "Flat_Block_Amount": true, "Flat_Hitpoints_Granted": true,
	"Flat_Hitpoints_Max_Bonus": true, "No_Damage_Taken_Flat_Hitpoints_Regen_Per_Second": true,
	"OOC_Flat_Hitpoints_Regen_Per_Second": true, "Flat_Heal_Absorb": true, "Proc_Flat_Hitpoints_On_Hit": true,
}

// TableHealthToFlat: hpScalar(level) × 50, level làm tròn; không có trong bảng → 1 × 50.
func (b *Builder) healthToFlat(level float64) float64 {
	hp := 1.0
	if v, ok := b.hpScalar[int(math.Round(level))]; ok {
		hp = v
	}
	return hp * 50
}

// attrSpecValue: giá trị MAX của một AttributeSpecifier.
func (b *Builder) attrSpecValue(t M, env Env) float64 {
	v := b.attrSpecRaw(t, env)
	if flatScaledAttrs[str(t["__eAttribute_name__"])] {
		lv := 0.0
		if f := formula(t["szFlatAttribLevelFormula"]); f != "" {
			lv = b.st.eval(f, &ValEnv{ip: maxItemPower, next: env})
		}
		v = math.Floor(v * b.healthToFlat(lv)) // giá trị flat là số nguyên
	}
	return v
}

func (b *Builder) attrSpecRaw(t M, env Env) float64 {
	if g := obj(t["gbidFormula"]); g != nil && str(g["name"]) != "" {
		if rs, ok := b.attrForms[str(g["name"])]; ok && len(rs) > 0 {
			r := rs[len(rs)-1] // range item power cao nhất
			// tính tại item power max (900, như maxroll mặc định), không phải đầu khoảng
			ip := math.Max(num(r["nItemPowerRangeStart"]), maxItemPower)
			ve := &ValEnv{ip: ip, next: env}
			return b.st.eval(formula(r["tFormula"]), ve)
		}
	}
	f := formula(t["szAttributeFormula"])
	if f == "" {
		return math.NaN()
	}
	return b.st.eval(f, env)
}

// Enum crowd control (nParam của *_Vs_CC_Target, On_Hit_CC_Proc_Chance), suy từ tên affix.
// Item power cao nhất của item trong bản game (maxroll: "900 Item Power")
const maxItemPower = 900

var reValueTok = regexp.MustCompile(`(?i)\{value\d?\}`)

var ccTarget = map[int]string{5: "Weakened", 0: "Slowed", 1: "Immobilized", 2: "Stunned", 7: "Dazed", 9: "Chilled", 10: "Frozen", 11: "Knocked Down", 13: "Feared"}
var dotTarget = map[int]string{0: "Bleeding", 1: "Burning", 4: "Poisoned"}
var shapeForm = map[int]string{0: "Human", 1: "Werebear", 2: "Werewolf"}
var ccVerb = map[int]string{5: "Weaken", 0: "Slow", 1: "Immobilize", 2: "Stun", 7: "Daze", 9: "Chill", 10: "Freeze", 11: "Knock Down", 13: "Fear"}

// Tham số không tra được trong datamine (GBID nội bộ) → đặt tay.
var paramOverride = map[string]string{
	"Per_Weapon_Requirement#955621":     "Dual-Wielded Weapons",
	"Per_Weapon_Requirement#955629":     "Ranged Weapons",
	"Per_Weapon_Requirement#955625":     "Two-Handed Slashing Weapons",
	"Per_Weapon_Requirement#955626":     "Two-Handed Bludgeoning Weapons",
	"MaxStacks#1843183":                 "Resolve",
	"Cooldown_Reduction_Percent#337031": "Evade",
}

func (b *Builder) paramName(attr string, param int) string {
	if param == -1 {
		return ""
	}
	for k, v := range paramOverride {
		if i := strings.Index(k, "#"); strings.HasSuffix(attr, k[:i]) && k[i+1:] == strconv.Itoa(param) {
			return v
		}
	}
	if strings.HasSuffix(attr, "_Vs_CC_Target") {
		if n, ok := ccTarget[param]; ok {
			return n
		}
	}
	if attr == "On_Hit_CC_Proc_Chance" {
		if n, ok := ccVerb[param]; ok {
			return n
		}
	}
	// DoT theo hệ: "Damage to Bleeding / Burning / Poisoned Enemies" (Shadow có template "Corrupted" riêng)
	if strings.HasSuffix(attr, "_Against_Dot_Type") {
		if n, ok := dotTarget[param]; ok {
			return n
		}
	}
	if strings.HasSuffix(attr, "_Per_Shapeshift_Form") {
		if n, ok := shapeForm[param]; ok {
			return n + " form"
		}
	}
	if strings.Contains(attr, "Damage_Type") || strings.Contains(attr, "Resistance") && param >= 0 && param < len(damageTypes) {
		if param >= 0 && param < len(damageTypes) {
			return damageTypes[param]
		}
	}
	if strings.HasPrefix(attr, "Resource_") {
		if n, ok := resourceTypes[param]; ok {
			return n
		}
	}
	if t, ok := b.skillTags[uint32(int32(param))]; ok {
		if d, ok := b.tagNames[t]; ok {
			return d
		}
		return strings.TrimPrefix(strings.TrimPrefix(t, "Skill_Primary_"), "Skill_")
	}
	if p, ok := b.powerBySno[param]; ok {
		if n := b.L.STL("Power_" + p)["name"]; n != "" {
			return n
		}
		return p
	}
	if param >= 0 && param < len(damageTypes) {
		return damageTypes[param]
	}
	return "?"
}

// attrText: render 1 thuộc tính bằng AttributeDescriptions.
func (b *Builder) attrText(attr string, param int, value float64) string {
	pn := b.paramName(attr, param)
	tpl, ok := "", false
	if pn != "" {
		// key dạng Attr#ParamInternal không biết tên nội bộ → thử theo tên hiển thị không khoảng trắng
		tpl, ok = b.attrDesc[strings.ToLower(attr+"#"+strings.ReplaceAll(pn, " ", ""))]
	}
	if p := b.powerBySno[param]; !ok && p != "" {
		tpl, ok = b.attrDesc[strings.ToLower(attr+"#"+p)] // Attr#<tên power>, vd "… while Berserking"
	}
	if !ok {
		tpl, ok = b.attrDesc[strings.ToLower(attr)]
	}
	if !ok {
		return html.EscapeString(strings.ReplaceAll(attr, "_", " ")) + ": " + b.st.formatVal(value, "")
	}
	tpl = reValueTok.ReplaceAllStringFunc(tpl, strings.ToUpper) // vài template viết {vALUE}
	env := &ValEnv{nums: map[string]float64{"VALUE": value, "VALUE2": value}, strs: map[string]string{"VALUE1": pn}}
	if pn == "" {
		// vài template dùng {VALUE1} cho chính giá trị (vd. Cooldown Reduction, All Skills)
		env = &ValEnv{nums: map[string]float64{"VALUE": value, "VALUE1": value, "VALUE2": value}}
	}
	return fixPlural(b.st.render(tpl, env))
}

func newBuilder(L *Loader, cls classCfg) *Builder {
	b := &Builder{L: L, cls: cls, powerEnvs: map[string]*PowerEnv{}, attrForms: map[string][]M{},
		attrDesc: map[string]string{}, skillTags: map[uint32]string{}, tagNames: map[string]string{},
		powerBySno: map[int]string{}, affixCache: map[string]M{}}
	b.st = &Stats{b: b, unknownIdents: map[string]int{}, unknownFns: map[string]int{}}

	b.hpScalar = map[int]float64{}
	b.lvPower = map[int]float64{}
	if ls := L.Load("base/meta/GameBalance/LevelScaling.gam.json"); ls != nil {
		expected := 0
		for _, d := range arr(ls["ptData"]) {
			for _, e := range arr(obj(d)["tEntries"]) {
				o := obj(e)
				lv := int(num(o["nLevel"]))
				b.hpScalar[lv] = num(o["flHPScalar"])
				b.lvPower[lv] = num(o["nBaseItemPower"]) + num(o["nItemPowerDelta"])
				// ExpectedLevelForIPower(900): level nhỏ nhất có nLootItemPower >= 900
				if num(o["nLootItemPower"]) >= maxItemPower && (expected == 0 || lv < expected) {
					expected = lv
				}
			}
		}
		builtinConst["ExpectedLevelForIPower"] = float64(expected)
	} else {
		die("thiếu LevelScaling.gam.json")
	}
	if af := L.Load("base/meta/GameBalance/AttributeFormulas.gam.json"); af != nil {
		for _, d := range arr(af["ptData"]) {
			for _, e := range arr(obj(d)["tEntries"]) {
				o := obj(e)
				var rs []M
				for _, r := range arr(o["arRanges"]) {
					rs = append(rs, obj(r))
				}
				sort.SliceStable(rs, func(i, j int) bool { return num(rs[i]["nItemPowerRangeStart"]) < num(rs[j]["nItemPowerRangeStart"]) })
				b.attrForms[str(obj(o["tHeader"])["szName"])] = rs
			}
		}
	} else {
		die("thiếu AttributeFormulas.gam.json")
	}
	if pt := L.Load("base/meta/GameBalance/PowerFormulaTables.gam.json"); pt != nil {
		for _, d := range arr(pt["ptData"]) {
			for _, e := range arr(obj(d)["tEntries"]) {
				var vs []float64
				for _, x := range arr(obj(e)["flValue"]) {
					vs = append(vs, num(x))
				}
				b.tables = append(b.tables, vs)
			}
		}
	}
	b.attrDesc = map[string]string{}
	for k, v := range L.STL("AttributeDescriptions") {
		// key trong StringList lệch hoa/thường với tên attribute (On_Hit vs on_Hit) → tra bằng chữ thường
		b.attrDesc[strings.ToLower(k)] = v
	}
	if stg := L.Load("base/meta/GameBalance/SkillTags.gam.json"); stg != nil {
		for _, d := range arr(stg["ptData"]) {
			for _, e := range arr(obj(d)["tEntries"]) {
				h := obj(obj(e)["tHeader"])
				b.skillTags[uint32(num(h["szNameGBIDHash"]))] = str(h["szName"])
			}
		}
	}
	for k, v := range L.STL("SkillTags") {
		if strings.HasSuffix(k, "_TagName") {
			b.tagNames[strings.TrimSuffix(k, "_TagName")] = v
		}
	}
	for _, n := range L.List("base/meta/Power", cls.powerPrefix, ".pow.json") {
		if p := L.Load("base/meta/Power/" + n + ".pow.json"); p != nil {
			b.powerBySno[int(num(p["__snoID__"]))] = n
		}
	}
	for _, x := range []string{"X1_", "X2_"} { // skill thêm ở bản mở rộng (vd X1_Barbarian_WeaponThrow)
		for _, n := range L.TreeList("base/meta/Power", x+cls.powerPrefix, ".pow.json") {
			if p := L.Load("base/meta/Power/" + n + ".pow.json"); p != nil {
				b.powerBySno[int(num(p["__snoID__"]))] = n
			}
		}
	}
	return b
}

// ---------------------------------------------------------------------------
// Output types
// ---------------------------------------------------------------------------

type Out struct {
	Meta      Meta               `json:"meta"`
	Skills    map[string]*Skill  `json:"skills"`
	SkillTree SkillTree          `json:"skillTree"`
	Paragon   Paragon            `json:"paragon"`
	Aspects   map[string]*Aspect `json:"aspects"`
	Uniques   map[string]*Unique `json:"uniques"`
	Affixes   map[string]*Affix  `json:"affixes"`
	Expertise []*Expertise       `json:"expertise,omitempty"` // Weapon Expertise (Barbarian)
	Mechanic  *Mechanic          `json:"mechanic,omitempty"`  // cơ chế riêng của class (Specialization, Oath, Spirit Hall…)
	Bases     map[string]*Base   `json:"bases"`
	Gems      map[string]*Gem    `json:"gems"`
	Runes     map[string]*Rune   `json:"runes"`
	// sát thương gốc theo loại vũ khí ở item power 900 (như maxroll): min = round((base-delta)·(1+quality/100)), max = min + 2·delta
	WeaponTypes map[string]*Weapon `json:"weaponTypes"`
	// nhóm tempering (Offensive/Defensive/…) → icon header
	TemperGroups map[string]*TemperGroup `json:"temperGroups"`
	// Talisman: Horadric Seal (ô giữa, quyết định số ô charm) + Charm (set / unique / mythic) + bonus set
	Seals     map[string]*Seal     `json:"seals"`
	Charms    map[string]*Charm    `json:"charms"`
	CharmSets map[string]*CharmSet `json:"charmSets"`
	// Torment I..N: map sang DifficultyTier (theo chuỗi WTn_Unlock "Conquer ... Tier N") → hệ số Ideal Armor / Resistance
	Torment []TormentTier `json:"torment,omitempty"`
}

// 1 bậc Torment: Tier = bậc Pit/DifficultyTier tương ứng; Armor / Res = flPlayerIdealArmorModifier / flPlayerIdealResistanceModifier.
type TormentTier struct {
	Level  int     `json:"level"`
	Name   string  `json:"name"`
	Tier   int     `json:"tier"`
	Armor  float64 `json:"armor"`
	Res    float64 `json:"res"`
	HP     float64 `json:"hp"`
	Damage float64 `json:"damage"`
}

// Horadric Seal: Slots = Talisman_Charm_Slot_Count_Base. Lines = dòng cố định, Desc = power mythic.
type Seal struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Rarity string  `json:"rarity"` // rare | legendary | mythic
	Slots  int     `json:"slots"`
	Lines  []ULine `json:"lines"`
	Desc   string  `json:"desc,omitempty"`
	Flavor string  `json:"flavor,omitempty"`
	Icon   *uint32 `json:"icon,omitempty"`
}

// Charm: set (thuộc 1 bộ 5 món) | unique (power của unique cũ) | mythic. Dòng random chọn từ affix kind "charm".
type Charm struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Rarity string  `json:"rarity"` // set | unique | mythic
	Set    string  `json:"set,omitempty"`
	Lines  []ULine `json:"lines"`
	Desc   string  `json:"desc,omitempty"`
	Flavor string  `json:"flavor,omitempty"`
	Icon   *uint32 `json:"icon,omitempty"`
}

type CharmSet struct {
	ID      string     `json:"id"`
	Name    string     `json:"name"`
	Members []string   `json:"members"`
	Bonuses []SetBonus `json:"bonuses"`
}

type SetBonus struct {
	N    int    `json:"n"`
	Text string `json:"text"`
}

type Meta struct {
	GameVersion    string    `json:"gameVersion"`
	Season         int       `json:"season,omitempty"`
	GeneratedAt    string    `json:"generatedAt"`
	ClassID        string    `json:"classId"`
	ClassName      string    `json:"className"`
	SkillRankBonus []float64 `json:"skillRankBonus"` // Table 34: hệ số damage theo rank skill (index = rank)
	Defense        *Defense  `json:"defense,omitempty"`
	Notes          []string  `json:"notes"`
}

// Defense: hằng số giảm sát thương ở level tối đa (GameBalance/LevelScaling):
// DR = scalar × (1 − 1 / (1 + giá trị / damping))
type Defense struct {
	Level        int     `json:"level"`
	ArmorScalar  float64 `json:"armorScalar"`
	ArmorDamping float64 `json:"armorDamping"`
	ResScalar    float64 `json:"resScalar"`
	ResDamping   float64 `json:"resDamping"`
}

func (b *Builder) buildDefense(out *Out, level int) {
	g := b.L.Load("base/meta/GameBalance/LevelScaling.gam.json")
	if g == nil || len(arr(g["ptData"])) == 0 {
		return
	}
	for _, e := range arr(obj(arr(g["ptData"])[0])["tEntries"]) {
		o := obj(e)
		if int(num(o["nLevel"])) != level {
			continue
		}
		r := func(x float64) float64 { return math.Round(x*1e4) / 1e4 }
		out.Meta.Defense = &Defense{Level: level, ArmorScalar: r(num(o["flArmorDamageReductionScalar"])), ArmorDamping: num(o["nArmorDampingFactor"]),
			ResScalar: r(num(o["flResistanceDamageReductionScalar"])), ResDamping: num(o["nResistanceDampingFactor"])}
	}
}

type Mod struct {
	Key   string   `json:"key"`
	Name  string   `json:"name"`
	Desc  string   `json:"desc"`
	Icon  *uint32  `json:"icon,omitempty"`  // icon riêng (maxroll mods[].icons[0]); mod có frame đang bật thì icon skill đổi theo
	Frame *uint32  `json:"frame,omitempty"` // khung riêng của Upgrade A/B/C (maxroll mods[].border)
	Rk    RankVals `json:"rk,omitempty"`
	Luck  float64  `json:"luck,omitempty"` // Lucky Hit Chance (%) của skill khi học nhánh này, chỉ ghi khi khác gốc
	hash  uint32   // arMods[].szName = maxroll mods[].id
}

// RankVals: số thứ i (đếm trong phần text, bỏ thẻ HTML) của desc → giá trị ở rank 1..rankValsMax
// (chỉ ghi số có đổi theo rank). JS thay số thứ i bằng giá trị ở rank hiện tại (như tooltip maxroll).
type RankVals map[string][]float64

const rankValsMax = 80

var reTag = regexp.MustCompile(`<[^>]*>`)
var reNum = regexp.MustCompile(`\d+(?:\.\d+)?`)

func descNums(html string) []float64 {
	var out []float64
	for _, part := range reTag.Split(html, -1) {
		for _, t := range reNum.FindAllString(part, -1) {
			f, _ := strconv.ParseFloat(t, 64)
			out = append(out, f)
		}
	}
	return out
}

// rankVals: render tpl ở rank 1..rankValsMax; số nào đổi thì ghi lại cả dãy
func (b *Builder) rankVals(tpl string, env *PowerEnv) RankVals {
	base := descNums(b.st.render(tpl, env))
	cols := make([][]float64, len(base))
	for l := 1; l <= rankValsMax; l++ {
		n := descNums(b.st.render(tpl, env.atLevel(float64(l))))
		if len(n) != len(base) {
			return nil
		}
		for i, v := range n {
			cols[i] = append(cols[i], math.Round(v*100)/100)
		}
	}
	out := RankVals{}
	for i, c := range cols {
		for _, v := range c {
			if v != c[0] {
				out[strconv.Itoa(i)] = c
				break
			}
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

type Skill struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Desc      string   `json:"desc"`
	Category  string   `json:"category"`
	Tags      []string `json:"tags"`
	IsPassive bool     `json:"isPassive"`
	MaxRank   int      `json:"maxRank"`
	Icon      *uint32  `json:"icon"`
	Mods      []Mod    `json:"mods"`
	Rk        RankVals `json:"rk,omitempty"`
	Luck      float64  `json:"luck,omitempty"` // Lucky Hit Chance gốc (%), từ tCombatEffectChance
}

type TreeNode struct {
	ID             int     `json:"id"`
	X              float64 `json:"x"`
	Y              float64 `json:"y"`
	Kind           string  `json:"kind"`
	Reward         *string `json:"reward"`
	Power          *string `json:"power"`
	Mod            *string `json:"mod"`
	MaxRank        int     `json:"maxRank"`
	ReqLevel       int     `json:"reqLevel"`
	ExclusiveGroup int     `json:"exclusiveGroup"`
	NoCost         bool    `json:"noCost,omitempty"` // học không tốn điểm (dạng Werewolf / Werebear… của Druid)
	Links          []int   `json:"links"`
}

type SkillTree struct {
	Nodes       []TreeNode `json:"nodes"`
	Connections [][2]int   `json:"connections"`
	// Góc bo của đường nối (arCustomPathPositions), cùng thứ tự với Connections; [] = đường thẳng
	Paths [][][2]float64 `json:"paths"`
	// Nhánh root theo thứ tự requiredLevel (như maxroll skillTreeTags): tên + icon
	Roots   []TreeRoot         `json:"roots"`
	Bounds  map[string]float64 `json:"bounds"`
	Talents []string           `json:"talents"` // passive (eType 2) — không nằm trên cây trong bản game này
}

// Item label → slot gear (Horadric Aspect): 14 = giáp, 0 = mọi vũ khí, 8 = vũ khí 1H
var horadricLabelSlots = map[int][]string{
	14: {"Helm", "Chest", "Gloves", "Pants", "Boots", "Offhand"},
	0:  {"Weapon1", "Weapon2", "Ranged"},
	8:  {"Weapon1", "Weapon2"},
}

var reSetCond = regexp.MustCompile(`X2_Talisman_Set_([A-Za-z]+_\d+)_Equipped`)

// tên 6 nhánh của cây skill theo thứ tự level
var skillRoots = map[string][]string{
	"rogue":       {"Basic", "Core", "Agility", "Subterfuge", "Imbuements", "Ultimate"},
	"barbarian":   {"Basic", "Core", "Defensive", "Brawling", "Weapon Mastery", "Ultimate"},
	"sorcerer":    {"Basic", "Core", "Defensive", "Conjuration", "Mastery", "Ultimate"},
	"druid":       {"Basic", "Core", "Defensive", "Companion", "Wrath", "Ultimate"},
	"necromancer": {"Basic", "Core", "Corpse", "Macabre", "Curse", "Ultimate"},
	"spiritborn":  {"Basic", "Core", "Focus", "Defensive", "Potency", "Ultimate"},
	"paladin":     {"Basic", "Core", "Aura", "Valor", "Justice", "Ultimate"},
	"warlock":     {"Basic", "Core", "Defensive", "Archfiend", "Sigil", "Ultimate"},
}

// Expertise: Weapon Expertise của 1 loại vũ khí ở rank tối đa
type Expertise struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	ItemType string  `json:"itemType"`
	Desc     string  `json:"desc"`
	Icon     *uint32 `json:"icon"`
}

// loại vũ khí → file power, theo thứ tự của maxroll
var expertisePowers = map[string][][2]string{
	"barbarian": {{"Axe", "1HAxe"}, {"Mace", "1HMace"}, {"Sword", "1HSword"}, {"Axe2H", "2HAxe"}, {"Mace2H", "2HMace"}, {"Polearm", "2HPolearm"}, {"Sword2H", "2HSword"}},
}

func (b *Builder) buildExpertise(out *Out) {
	for _, x := range expertisePowers[b.cls.id] {
		id := "Barbarian_WeaponExpertise_" + x[1]
		env := b.powerEnv(id)
		stl := b.L.STL("Power_" + id)
		if env.p == nil || stl["name"] == "" {
			continue
		}
		out.Expertise = append(out.Expertise, &Expertise{ID: id, Name: stl["name"], ItemType: x[0], Desc: b.st.render(stl["desc"], env), Icon: iconPtr(env.p["hIconNormal"])})
	}
}

// Mechanic: khối cơ chế riêng của class dưới Talisman (như maxroll: RogueBar, DruidBar…)
type Mechanic struct {
	Kind   string       `json:"kind"`
	Title  string       `json:"title"`
	Groups []*MechGroup `json:"groups"`
}

// MechGroup: 1 hàng / 1 lựa chọn cha (Spirit của Druid, minion của Necromancer, Shard của Warlock…)
type MechGroup struct {
	ID    string       `json:"id,omitempty"`
	Name  string       `json:"name,omitempty"`
	Desc  string       `json:"desc,omitempty"`
	Icon  *uint32      `json:"icon,omitempty"`
	Items []*MechPower `json:"items,omitempty"`
	Types []*MechGroup `json:"types,omitempty"` // chỉ Necromancer: loại minion
}

type MechPower struct {
	ID    string  `json:"id"`
	Name  string  `json:"name"`
	Desc  string  `json:"desc"`
	Icon  *uint32 `json:"icon,omitempty"`
	Skill string  `json:"skill,omitempty"` // skill gốc (Enchantment)
}

func (b *Builder) mechPower(id, name string) *MechPower {
	base := b.powerEnv(id)
	stl := b.L.STL("Power_" + id)
	if base.p == nil || stl["desc"] == "" {
		die("thiếu power " + id)
	}
	env := base.withMods()
	env.skillRank = 1
	if name == "" {
		name = stl["name"]
	}
	return &MechPower{ID: id, Name: name, Desc: b.st.render(stl["desc"], env), Icon: iconPtr(env.p["hIconNormal"])}
}

func u32(v uint32) *uint32 { return &v }

// Tên + mô tả loại minion (Book of the Dead) nằm trong text UI, không có trong Power
var necroMinions = []struct {
	id, name string
	icon     uint32
	types    [][3]string // tiền tố power, tên, mô tả
	icons    []uint32
}{
	{"Necromancer_SkeletonWarrior", "Skeletal Warriors", 547330735, [][3]string{
		{"Skirmisher", "Skirmishers", "Skirmishers slice up enemies, dealing high damage to a single target.\n\n{c_important}Skeleton Warrior{/c} is also a {c_important}Bone{/c} Skill."},
		{"Defender", "Defenders", "Defenders are durable protectors, dealing less damage but retaining strong survivability.\n\n{c_important}Skeleton Warrior{/c} is also a {c_important}Blood{/c} Skill."},
		{"Reaper", "Reapers", "Reapers wield a powerful cleaving scythe and have a wind-up attack that deals heavy damage every {c_number}10{/c} seconds.\n\n{c_important}Skeleton Warrior{/c} is also a {c_important}Darkness{/c} Skill."},
	}, []uint32{2701541273, 2740676666, 2779812059}},
	{"Necromancer_SkeletonMage", "Skeletal Mages", 886052643, [][3]string{
		{"Shadow", "Shadow", "Shadow Mages wield power from the beyond, firing bursting shadow bolts.\n\n{c_important}Skeleton Mage{/c} is also a {c_important}Darkness{/c} Skill."},
		{"Cold", "Cold", "Cold Mages attacks will chill enemies, eventually freezing them in their tracks.\n\n{c_important}Skeleton Mage{/c} is also a {c_important}Darkness{/c} Skill."},
		{"Sacrifice", "Bone", "Bone Mages use their own bodies as piercing projectiles, dealing heavy damage at the cost of their own Life.\n\n{c_important}Skeleton Mage{/c} is also a {c_important}Bone{/c} Skill."},
	}, []uint32{3170958797, 3210094190, 3249229583}},
	{"Necromancer_Golem", "Golems", 0, [][3]string{
		{"Bone", "Bone", "Bone Golem taunts enemies, forcing them to attack it and retaliating with deadly Thorns.\n\n{c_important}Golem{/c} is also a {c_important}Bone{/c} Skill."},
		{"Blood", "Blood", "Blood Golem drains Life from nearby enemies, healing and bolstering itself.\n\n{c_important}Golem{/c} is also a {c_important}Blood{/c} Skill."},
		{"Iron", "Iron", "Iron Golem wields immense weight and power, Stunning and controlling enemies.\n\n{c_important}Golem{/c} is also a {c_important}Darkness{/c} Skill."},
	}, []uint32{3807981415, 3847116808, 3886252201}},
}

func (b *Builder) buildMechanic(out *Out) {
	add := func(m *Mechanic, g *MechGroup, ids ...string) {
		for _, id := range ids {
			g.Items = append(g.Items, b.mechPower(id, ""))
		}
		m.Groups = append(m.Groups, g)
	}
	switch b.cls.id {
	case "rogue":
		m := &Mechanic{Kind: "specialization", Title: "Specialization"}
		add(m, &MechGroup{}, "Rogue_Talent_Mechanic_T1_N3", "Rogue_Talent_Mechanic_T1_N2", "Rogue_Talent_Mechanic_T1_N1")
		out.Mechanic = m
	case "sorcerer":
		m, g := &Mechanic{Kind: "enchantments", Title: "Enchantments"}, &MechGroup{}
		for id, sk := range out.Skills {
			if sk.IsPassive {
				continue
			}
			for _, e := range []string{strings.Replace(id, "Sorcerer_", "Sorcerer_Enchantment_", 1), id + "_Enchantment"} {
				for _, f := range b.L.TreeList("base/meta/Power", "", ".pow.json") { // hoa / thường lẫn lộn (FireBolt → Firebolt)
					if strings.EqualFold(f, e) && b.L.STL("Power_" + f)["desc"] != "" && f != id {
						p := b.mechPower(f, sk.Name+" Enchantment")
						p.Icon, p.Skill = sk.Icon, id
						g.Items = append(g.Items, p)
					}
				}
			}
		}
		sort.Slice(g.Items, func(i, j int) bool { return g.Items[i].ID < g.Items[j].ID })
		m.Groups = append(m.Groups, g)
		out.Mechanic = m
	case "druid":
		m := &Mechanic{Kind: "boons", Title: "Spirit Boons"}
		for _, a := range []string{"Deer", "Eagle", "Wolf", "Snake"} {
			p := "Druid_Passive_" + a + "_0"
			add(m, &MechGroup{ID: a, Name: a}, p+"1", p+"2", p+"3", p+"4")
		}
		out.Mechanic = m
	case "necromancer":
		m := &Mechanic{Kind: "minions", Title: "Book of the Dead"}
		for _, x := range necroMinions {
			g := &MechGroup{ID: x.id, Name: x.name}
			if x.icon != 0 {
				g.Icon = u32(x.icon)
			} else if sk := out.Skills[x.id]; sk != nil {
				g.Icon = sk.Icon
			}
			for i, t := range x.types {
				p := x.id + "_" + t[0] + "_Passive_"
				g.Types = append(g.Types, &MechGroup{ID: t[0], Name: t[1], Desc: b.st.render(t[2], b.powerEnv(x.id)), Icon: u32(x.icons[i]), Items: []*MechPower{
					b.mechPower(p+"UpgradeA", "Upgrade A"), b.mechPower(p+"UpgradeB", "Upgrade B"), b.mechPower(p+"Sacrifice", "Sacrifice")}})
			}
			m.Groups = append(m.Groups, g)
		}
		out.Mechanic = m
	case "spiritborn":
		m := &Mechanic{Kind: "spirits", Title: "Spirit Hall"}
		for _, x := range []struct {
			id, name, suf string
			icon          uint32
		}{{"jaguar", "Jaguar", "", 2032617212}, {"eagle", "Eagle", "_alternate", 576266656}, {"gorilla", "Gorilla", "", 3632943212}, {"centipede", "Centipede", "", 4251441363}} {
			g := &MechGroup{ID: x.name, Name: x.name, Icon: u32(x.icon)}
			for _, k := range []string{"_sun_passive", "_moon_passive"} {
				p := b.mechPower("spiritborn_"+x.id+k+x.suf, x.name)
				p.Icon = g.Icon
				g.Items = append(g.Items, p)
			}
			m.Groups = append(m.Groups, g)
		}
		out.Mechanic = m
	case "paladin":
		m, g := &Mechanic{Kind: "oath", Title: "Oath"}, &MechGroup{}
		for _, x := range [][2]string{{"Zealot", "Zealot"}, {"Juggernaut", "Juggernaut"}, {"Judgement", "Judicator"}, {"Angel", "Disciple"}} {
			g.Items = append(g.Items, b.mechPower("Paladin_Oath_"+x[0], x[1]))
		}
		m.Groups = append(m.Groups, g)
		out.Mechanic = m
	case "warlock":
		m := &Mechanic{Kind: "shards", Title: "Soul Shards"}
		for _, x := range []string{"Legion", "Vanguard", "Mastermind", "Ritualist"} {
			id := "Warlock_ClassMechanic_" + x
			p := b.mechPower(id, "")
			add(m, &MechGroup{ID: id, Name: p.Name, Desc: p.Desc, Icon: p.Icon}, id+"_A", id+"_B", id+"_C")
		}
		out.Mechanic = m
	}
}

type TreeRoot struct {
	Tag  string `json:"tag"`
	Name string `json:"name"`
	Icon uint32 `json:"icon"`
}

type Board struct {
	ID    string    `json:"id"`
	Name  string    `json:"name"`
	Width int       `json:"width"`
	Cells []*string `json:"cells"`
}

type PStat struct {
	Attr  string   `json:"attr"`
	Value *float64 `json:"value"`
	Text  string   `json:"text"`
}

type PBonus struct {
	Text        string  `json:"text"`
	Req         string  `json:"req"`
	ReqText     string  `json:"reqText"`
	ReqAttr     string  `json:"reqAttr"`
	ReqBase     float64 `json:"reqBase"`
	ReqPerBoard float64 `json:"reqPerBoard"`
}

type PNode struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Rarity string  `json:"rarity"`
	Stats  []PStat `json:"stats"`
	Bonus  *PBonus `json:"bonus"`
	Desc   *string `json:"desc"`
	Icon   *uint32 `json:"icon"`
	Sprite *int    `json:"sprite,omitempty"` // cột icon trong sprite paragon của maxroll (icons.paragon), x = -sprite em
}

type Glyph struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Radius   int     `json:"radius"`
	Desc     string  `json:"desc"`
	Bonus    *string `json:"bonus"`
	Req      *string `json:"req"`
	MaxLevel int     `json:"maxLevel"`
	Icon     *uint32 `json:"icon"`
	// eBonusOperation 1 (NodeAmplification): node có độ hiếm Rarity trong bán kính → chỉ số × (1 + Value)
	Amp []GlyphAmp `json:"amp,omitempty"`
}

type GlyphAmp struct {
	Rarity string  `json:"rarity"` // normal | magic | rare
	Value  float64 `json:"value"`
}

var ampRarity = map[int]string{1: "normal", 2: "magic", 3: "rare"}

type Paragon struct {
	Boards map[string]*Board `json:"boards"`
	Nodes  map[string]*PNode `json:"nodes"`
	Glyphs map[string]*Glyph `json:"glyphs"`
}

type Aspect struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Desc     string   `json:"desc"`
	Category *string  `json:"category"`
	Classes  []string `json:"classes"`
	Slots    []string `json:"slots"`
	Icon     *uint32  `json:"icon"`
}

type Unique struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	ItemType string   `json:"itemType"`
	Slots    []string `json:"slots"`
	Desc     string   `json:"desc"`
	Affixes  []string `json:"affixes"`
	// dòng affix cố định (magicType Normal): id + text, bật được Greater / Masterwork như maxroll
	Lines  []ULine `json:"lines"`
	Mythic bool    `json:"mythic"`
	Icon   *uint32 `json:"icon"`
}

type ULine struct {
	ID    string `json:"id"`
	Text  string `json:"text"`
	NoMod bool   `json:"nomod,omitempty"`
	Int   bool   `json:"int,omitempty"`
	// như Affix.GScale: dòng "+N to <skill>" nhân Greater / Quality / Masterwork rồi Round
	GScale bool `json:"gscale,omitempty"`
}

type Affix struct {
	ID   string `json:"id"`
	Kind string `json:"kind"` // affix | implicit | temper | transfig
	Name string `json:"name,omitempty"`
	Text string `json:"text"` // giá trị MAX
	// affix / transfig có khoảng random: số nhỏ nhất của dòng (số đầu tiên trong text)
	Min   *float64 `json:"min,omitempty"`
	Slots []string `json:"slots"`
	// affix vũ khí chỉ roll trên một số loại (Dagger / Sword / Bow / Crossbow); trống = không giới hạn
	Types []string `json:"types,omitempty"`
	Tags  []string `json:"tags"`
	// mọi attribute có bIgnoreAffixBonuses → không nhân Greater / Masterwork (vd +3 Skill Rank)
	NoMod bool `json:"nomod,omitempty"`
	// attribute kiểu số nguyên → sau khi nhân Greater/Masterwork thì làm tròn xuống (maxroll w8)
	Int bool `json:"int,omitempty"`
	// giá trị = Round(gốc × (1 + Greater + Masterwork)) dù có nomod (công thức gbid tự nhân bonus)
	GScale bool `json:"gscale,omitempty"`
	// kind setcount / torch: "+1 Set count to <bộ>" → id bộ charm (SetItemBonus);
	// seal "Set": bộ phải đang trang bị (arEnableCondition X2_Talisman_Set_*_Equipped)
	Set string `json:"set,omitempty"`
	// Horadric Aspect (Season 16): slot gear được roll dòng seal Set này (arAllowedItemLabels ngoài 70 = Seal)
	HSlots []string `json:"hslots,omitempty"`
	// chỉ tempering: tên recipe + nhóm
	Recipe string `json:"recipe,omitempty"`
	Group  string `json:"group,omitempty"`
}

// Base item legendary: mỗi loại item 1 base cố định (tên + hình)
type Base struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	ItemType string   `json:"itemType"`
	Slots    []string `json:"slots"`
	Icon     *uint32  `json:"icon"`
}

type Gem struct {
	ID      string            `json:"id"`
	Name    string            `json:"name"`
	Icon    *uint32           `json:"icon"`
	Effects map[string]string `json:"effects"` // weapon | armor | jewelry → text
}

// Rune (Vessel of Hatred): condition rune tạo Offering, effect rune tiêu Offering.
type Rune struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Kind     string  `json:"kind"` // condition | effect
	Desc     string  `json:"desc"`
	Offering int     `json:"offering"` // condition: Offering tạo ra · effect: Offering cần
	Rarity   int     `json:"rarity"`   // 0 magic · 1 rare · 2 legendary
	Cooldown float64 `json:"cooldown,omitempty"`
	Overflow string  `json:"overflow,omitempty"`
	Phrase   string  `json:"phrase,omitempty"` // tên runeword: prefix (condition) / suffix (effect)
	Icon     *uint32 `json:"icon"`
}

type Weapon struct {
	Base  float64 `json:"base"`
	Delta float64 `json:"delta"`
	Speed float64 `json:"speed"` // attacks per second
}

type TemperGroup struct {
	Icon *uint32 `json:"icon"`
}

func sp(s string) *string { return &s }
func iconPtr(v any) *uint32 {
	n := uint32(num(v))
	if n == 0 {
		return nil
	}
	return &n
}

// ---------------------------------------------------------------------------
// Extract: skills + tree
// ---------------------------------------------------------------------------

var modKeyCands = func() []string {
	var c []string
	for ch := 'A'; ch <= 'Z'; ch++ {
		c = append(c, "Upgrade"+string(ch))
	}
	for i := 0; i < 30; i++ {
		c = append(c, fmt.Sprintf("Side%d", i), fmt.Sprintf("Mod%d", i), fmt.Sprintf("Upgrade%d", i))
	}
	return c
}()

func modKeyFromHash(h uint32) string {
	for _, c := range modKeyCands {
		if h1(c) == h {
			return c
		}
	}
	return ""
}

var reModName = regexp.MustCompile(`Mod\.\s*([A-Za-z0-9_]+)`)

// modRealName: tên mod dùng trong công thức của power ("Mod.VariantC", "Mod.Shapeshift_Default") ứng với hash; "" = không thấy
func modRealName(text string, h uint32) string {
	for _, m := range reModName.FindAllStringSubmatch(text, -1) {
		if h1(m[1]) == h {
			return m[1]
		}
	}
	return ""
}

// powerModKey: key của mod trong data theo hash — tên quen (UpgradeA, Side1…), không thì "Mod<id>". Cùng hash có id khác nhau tuỳ power.
func (b *Builder) powerModKey(power string, h uint32) string {
	if k := modKeyFromHash(h); k != "" {
		return k
	}
	for _, m := range arr(b.L.Load("base/meta/Power/" + power + ".pow.json")["arMods"]) {
		if o := obj(m); uint32(num(o["szName"])) == h {
			return fmt.Sprintf("Mod%d", int(num(o["dwModId"])))
		}
	}
	return ""
}

func (b *Builder) tagDisplay(tag string) string {
	if d, ok := b.tagNames[tag]; ok {
		return d
	}
	return ""
}

// luck: Lucky Hit Chance (%) của skill với các nhánh đang bật trong env, làm tròn 2 số
func (e *PowerEnv) luck() float64 {
	v := e.b.st.eval(formula(e.p["tCombatEffectChance"]), e)
	if math.IsNaN(v) || v <= 0 {
		return 0
	}
	return math.Round(math.Min(v, 100)*100) / 100
}

func modLuck(base float64, me *PowerEnv) float64 {
	if v := me.luck(); base > 0 && v != base {
		return v
	}
	return 0
}

func (b *Builder) buildSkill(power string, maxRank int, isPassive bool) *Skill {
	p := b.L.Load("base/meta/Power/" + power + ".pow.json")
	stl := b.L.STL("Power_" + power)
	if p == nil || stl["name"] == "" {
		return nil
	}
	env := b.powerEnv(power)
	s := &Skill{ID: power, Name: stl["name"], IsPassive: isPassive || num(p["bIsPassive"]) == 1, MaxRank: maxRank, Icon: iconPtr(p["hIconNormal"]), Tags: []string{}, Mods: []Mod{}}
	s.Desc = b.st.render(stl["desc"], env)
	s.Rk = b.rankVals(stl["desc"], env)
	if !s.IsPassive {
		s.Luck = env.luck()
	}
	if snoName(obj(p["tPrimaryTag"])["gbidSkillTag"]) != "" {
		s.IsPassive = isPassive // Ultimate của Spiritborn: datamine ghi bIsPassive = 1 nhưng là skill thường (nằm trên cây)
	}
	if pt := snoName(obj(p["tPrimaryTag"])["gbidSkillTag"]); pt != "" {
		s.Category = b.tagDisplay(pt)
		if s.Category == "" {
			s.Category = strings.TrimPrefix(pt, "Skill_Primary_")
		}
	}
	if s.IsPassive && s.Category == "" {
		s.Category = "Passive"
	}
	seen := map[string]bool{}
	for _, t := range arr(p["arSkillTags"]) {
		tn := snoName(obj(t)["gbidSkillTag"])
		if strings.HasPrefix(tn, "Search_") || strings.HasPrefix(tn, "Skill_Primary_") {
			continue
		}
		if d := b.tagDisplay(tn); d != "" && !seen[d] {
			seen[d] = true
			s.Tags = append(s.Tags, d)
		}
	}
	// mods
	type mi struct {
		id        int
		key, real string
		hash      uint32
	}
	var mods []mi
	formulas, _ := json.Marshal(p)
	text := string(formulas) + stl["desc"]
	for _, m := range arr(p["arMods"]) {
		o := obj(m)
		h := uint32(num(o["szName"]))
		mods = append(mods, mi{int(num(o["dwModId"])), modKeyFromHash(h), modRealName(text, h), h})
	}
	sort.Slice(mods, func(i, j int) bool { return mods[i].id < mods[j].id })
	for _, m := range mods {
		nm := stl[fmt.Sprintf("Mod%d_Name", m.id)]
		ds := stl[fmt.Sprintf("Mod%d_Description", m.id)]
		if nm == "" && ds == "" {
			continue
		}
		key := m.key
		if key == "" {
			key = fmt.Sprintf("Mod%d", m.id)
		}
		me := env.withMods(key)
		if m.key == "" && m.real != "" {
			me = env.withMods(key, m.real)
		}
		s.Mods = append(s.Mods, Mod{Key: key, Name: nm, Desc: b.st.render(ds, me), Rk: b.rankVals(ds, me), Luck: modLuck(s.Luck, me), hash: m.hash})
	}
	return s
}

func (b *Builder) buildSkills(out *Out) {
	kit := b.L.Load("base/meta/SkillKit/" + b.cls.skillKit + ".skl.json")
	if kit == nil {
		die("thiếu SkillKit " + b.cls.skillKit)
	}
	rewards := map[string]M{}
	if g := b.L.Load("base/meta/GameBalance/SkillTreeRewards.gam.json"); g != nil {
		for _, d := range arr(g["ptData"]) {
			for _, e := range arr(obj(d)["tEntries"]) {
				o := obj(e)
				rewards[str(obj(o["tHeader"])["szName"])] = o
			}
		}
	}
	unlockRank := map[string]int{}
	for name, r := range rewards {
		if strings.HasPrefix(name, b.cls.powerPrefix) && int(num(r["eType"])) == 0 {
			unlockRank[snoName(r["snoPower"])] = int(num(r["dwMaxTalentRanks"]))
		}
	}

	// tree
	st := &out.SkillTree
	st.Nodes = []TreeNode{}
	st.Connections = [][2]int{}
	for _, n := range arr(kit["arNodes"]) {
		o := obj(n)
		pos := obj(o["vPosition"])
		tn := TreeNode{ID: int(num(o["dwID"])), X: num(pos["x"]), Y: num(pos["y"]), ReqLevel: int(num(o["dwNodeRequiredPlayerLevel"])),
			ExclusiveGroup: int(num(o["nExclusiveGroupId"])), NoCost: num(o["unk_962f3e1"]) > 0, Links: []int{}} // cờ chưa có tên, khớp noCost của maxroll
		for _, c := range arr(o["arConnections"]) {
			tn.Links = append(tn.Links, int(num(obj(c)["nIndexNode"])))
		}
		rn := snoName(o["gbidReward"])
		if rn == "" {
			switch int(num(o["eRootNodeType"])) {
			case 1:
				tn.Kind = "root"
			default:
				tn.Kind = "cluster"
			}
		} else {
			tn.Reward = sp(rn)
			r := rewards[rn]
			if r != nil {
				tn.MaxRank = int(num(r["dwMaxTalentRanks"]))
				if pw := snoName(r["snoPower"]); pw != "" {
					tn.Power = sp(pw)
				}
				switch int(num(r["eType"])) {
				case 0:
					tn.Kind = "skill"
				case 1:
					tn.Kind = "mod"
					tn.MaxRank = 1 // node nâng cấp chỉ 1 điểm (dwMaxTalentRanks=3 không phải số điểm cộng; maxroll cũng giới hạn 1)
					k := b.powerModKey(snoName(r["snoPower"]), uint32(num(r["szPowerMod"])))
					if k != "" {
						tn.Mod = sp(k)
					}
				case 2:
					tn.Kind = "passive"
				default:
					tn.Kind = "rank"
				}
			} else {
				tn.Kind = "skill"
			}
		}
		st.Nodes = append(st.Nodes, tn)
	}
	for _, c := range arr(kit["arConnections"]) {
		o := obj(c)
		st.Connections = append(st.Connections, [2]int{int(num(o["nIndexNodeA"])), int(num(o["nIndexNodeB"]))})
		path := [][2]float64{}
		for _, pp := range arr(o["arCustomPathPositions"]) {
			q := obj(pp)
			path = append(path, [2]float64{math.Round(num(q["x"])*1000) / 1000, math.Round(num(q["y"])*1000) / 1000})
		}
		st.Paths = append(st.Paths, path)
	}
	mn, mx := obj(kit["vNodeMinPositions"]), obj(kit["vNodeMaxPositions"])
	st.Bounds = map[string]float64{"minX": num(mn["x"]), "minY": num(mn["y"]), "maxX": num(mx["x"]), "maxY": num(mx["y"])}

	// skills: active (ActiveSkillEntries + node skill)
	powers := map[string]bool{}
	for _, e := range arr(kit["arActiveSkillEntries"]) {
		powers[snoName(obj(e)["snoPower"])] = true
	}
	for _, n := range st.Nodes {
		if n.Power != nil {
			powers[*n.Power] = true
		}
	}
	for pw := range powers {
		if s := b.buildSkill(pw, unlockRank[pw], false); s != nil {
			out.Skills[pw] = s
		}
	}
	// talents (passive)
	tal := []string{}
	for name, r := range rewards {
		if strings.HasPrefix(name, b.cls.powerPrefix) && int(num(r["eType"])) == 2 {
			pw := snoName(r["snoPower"])
			if pw == "" || powers[pw] { // Ultimate của Spiritborn có cả dòng talent nhưng nằm trên cây
				continue
			}
			if s := b.buildSkill(pw, int(num(r["dwMaxTalentRanks"])), true); s != nil {
				if strings.Contains(s.Name, "PH ") || strings.HasPrefix(s.Name, "[PH]") {
					continue
				}
				out.Skills[pw] = s
				tal = append(tal, pw)
			}
		}
	}
	sort.Strings(tal)
	st.Talents = tal
}

// ---------------------------------------------------------------------------
// Extract: paragon
// ---------------------------------------------------------------------------

var reStripNum = regexp.MustCompile(`(<[^>]+>|[+\-]?\d+(\.\d+)?%?|\[x\]|\?|^[\s+×x%]+)`)

func stripTags(s string) string {
	return strings.TrimSpace(regexp.MustCompile(`<[^>]+>`).ReplaceAllString(s, ""))
}

func deriveName(text string) string {
	t := stripTags(text)
	t = regexp.MustCompile(`[+\-]?\d+(\.\d+)?%?(\[x\])?`).ReplaceAllString(t, "")
	t = strings.ReplaceAll(t, "?", "")
	t = strings.Trim(t, " +%")
	return strings.Join(strings.Fields(t), " ")
}

func (b *Builder) nodeStat(t M, env Env) PStat {
	attr := str(t["__eAttribute_name__"])
	v := b.attrSpecValue(t, env)
	ps := PStat{Attr: attr, Text: b.attrText(attr, int(num(t["nParam"])), v)}
	if !math.IsNaN(v) && !math.IsInf(v, 0) {
		ps.Value = &v
	}
	return ps
}

var attrStatName = map[string]string{
	"Strength_Total": "Strength", "Dexterity_Total": "Dexterity", "Intelligence_Total": "Intelligence", "Willpower_Total": "Willpower",
}

func (b *Builder) threshold(sel []any) *PBonus {
	var pick M
	for _, s := range sel {
		t := b.L.Load("base/meta/ParagonThreshold/" + snoName(s) + ".pth.json")
		if t == nil {
			continue
		}
		u := ints(t["arUsableByClass"])
		if pick == nil || (b.cls.idx < len(u) && u[b.cls.idx] == 1) {
			pick = t
			if b.cls.idx < len(u) && u[b.cls.idx] == 1 {
				break
			}
		}
	}
	if pick == nil {
		return nil
	}
	ths := arr(pick["ptThresholds"])
	if len(ths) == 0 {
		return nil
	}
	th := obj(ths[0])
	attr := str(obj(th["tThresholdAttribute"])["__eAttribute_name__"])
	f := formula(th["tThresholdValueFormula"])
	v0 := b.st.eval(f, &ValEnv{nums: map[string]float64{"ParagonBoardEquipIndex": 0}})
	v1 := b.st.eval(f, &ValEnv{nums: map[string]float64{"ParagonBoardEquipIndex": 1}})
	an := attrStatName[attr]
	if an == "" {
		an = strings.TrimSuffix(strings.TrimSuffix(attr, "_Total"), "_Core")
	}
	pb := &PBonus{Req: snoName(pick["__fileName__"]), ReqAttr: an, ReqBase: v0, ReqPerBoard: v1 - v0}
	pb.Req = strings.TrimSuffix(filepath.Base(str(pick["__fileName__"])), ".pth")
	pb.ReqText = fmt.Sprintf("Requires %s %s (+%s per board index)", fmtNum(v0, 0), an, fmtNum(v1-v0, 0))
	return pb
}

func (b *Builder) buildNode(id string) *PNode {
	n := b.L.Load("base/meta/ParagonNode/" + id + ".pgn.json")
	if n == nil {
		return nil
	}
	pn := &PNode{ID: id, Stats: []PStat{}, Icon: iconPtr(n["hIcon"])}
	if pn.Icon == nil {
		pn.Icon = iconPtr(n["hIconMask"]) // node thường không có hIcon, dùng mask
	}
	switch {
	case strings.HasPrefix(id, "StartNode"):
		pn.Rarity = "start"
	case num(n["bIsGate"]) == 1:
		pn.Rarity = "gate"
	case num(n["bHasSocket"]) == 1:
		pn.Rarity = "socket"
	case strings.Contains(id, "Legendary"):
		pn.Rarity = "legendary"
	case strings.Contains(id, "Rare"):
		pn.Rarity = "rare"
	case strings.Contains(id, "Magic"):
		pn.Rarity = "magic"
	default:
		pn.Rarity = "normal"
	}
	bonusIdx := map[int]bool{}
	for _, i := range ints(n["ptBonusAttributeIndices"]) {
		bonusIdx[i] = true
	}
	env := &ValEnv{}
	var bonusTexts []string
	// ptBonusAttributeIndices: chỉ số được cộng THÊM 1 lần nữa khi đủ yêu cầu (maxroll thresholdAttributes) —
	// vẫn là dòng chính của node (vd Skillful: +10% Damage · +10 Dexterity, Bonus: thêm +10% Damage)
	for i, a := range arr(n["ptAttributes"]) {
		st := b.nodeStat(obj(a), env)
		pn.Stats = append(pn.Stats, st)
		if bonusIdx[i] {
			bonusTexts = append(bonusTexts, st.Text)
		}
	}
	if len(bonusTexts) > 0 {
		pb := b.threshold(arr(n["arThresholdSelector"]))
		if pb == nil {
			pb = &PBonus{}
		}
		pb.Text = strings.Join(bonusTexts, "<br>")
		pn.Bonus = pb
	}
	if pp := snoName(n["snoPassivePower"]); pp != "" {
		stl := b.L.STL("Power_" + pp)
		if d := stl["desc"]; d != "" {
			pn.Desc = sp(b.st.render(d, b.powerEnv(pp)))
		}
		if pn.Name == "" {
			pn.Name = stl["name"]
		}
	}
	if nm := b.L.STL("ParagonNode_" + id)["Name"]; nm != "" {
		pn.Name = nm
	}
	if pn.Name == "" {
		switch pn.Rarity {
		case "start":
			pn.Name = "Start"
		case "gate":
			pn.Name = "Board Attachment Gate"
		case "socket":
			pn.Name = "Glyph Socket"
		default:
			if len(pn.Stats) > 0 {
				pn.Name = deriveName(pn.Stats[0].Text)
			}
		}
	}
	return pn
}

func (b *Builder) glyphAffixText(gaf string, level int) (desc string, power string, req *string, amp *GlyphAmp) {
	g := b.L.Load("base/meta/ParagonGlyphAffix/" + gaf + ".gaf.json")
	if g == nil {
		return "", "", nil, nil
	}
	if pp := snoName(g["snoBonusPassivePower"]); pp != "" {
		stl := b.L.STL("Power_" + pp)
		power = b.st.render(stl["desc"], b.powerEnv(pp))
		if pb := b.threshold(arr(g["arThresholdSelector"])); pb != nil {
			r := fmt.Sprintf("Requires %s %s", fmtNum(pb.ReqBase, 0), pb.ReqAttr)
			req = &r
		}
		return "", power, req, nil
	}
	scalar := num(g["flStartingBonusScalar"]) + num(g["flAddedBonusScalarPerLevel"])*float64(level-1)
	if bf := snoName(g["gbidPowerBudgetFormula"]); bf != "" {
		if rs, ok := b.attrForms[bf]; ok && len(rs) > 0 {
			scalar *= b.st.eval(formula(rs[len(rs)-1]["tFormula"]), &ValEnv{})
		}
	}
	if int(num(g["eBonusOperation"])) == 1 { // NodeAmplification (maxroll: chỉ số node × (scalar + 1))
		if r, ok := ampRarity[int(num(g["eAffectedNodeRarity"]))]; ok {
			amp = &GlyphAmp{Rarity: r, Value: math.Round(scalar*1e6) / 1e6}
		}
	}
	// hệ số hiển thị (maxroll displayFactor): 100 = %, 500 = "mỗi 5 điểm stat"
	disp := num(g["unk_12a5abd"])
	if disp == 0 {
		disp = 100
	}
	scalar *= disp
	tpl := b.L.STL("ParagonGlyphAffix_" + gaf)["Desc"]
	if tpl == "" {
		return "", "", nil, amp
	}
	return b.st.render(tpl, &ValEnv{nums: map[string]float64{"GlyphAffixScalar": scalar}}), "", nil, amp
}

func (b *Builder) buildParagon(out *Out) {
	P := &out.Paragon
	P.Boards = map[string]*Board{}
	P.Nodes = map[string]*PNode{}
	P.Glyphs = map[string]*Glyph{}
	nodeIDs := map[string]bool{}
	for _, id := range b.L.List("base/meta/ParagonBoard", b.cls.boardPrefix, ".pbd.json") {
		bd := b.L.Load("base/meta/ParagonBoard/" + id + ".pbd.json")
		if bd == nil {
			continue
		}
		w := int(num(bd["nWidth"]))
		board := &Board{ID: id, Width: w, Name: b.L.STL("ParagonBoard_" + id)["Name"]}
		if board.Name == "" {
			board.Name = id
		}
		for _, e := range arr(bd["arEntries"]) {
			nm := snoName(e)
			if nm == "" {
				board.Cells = append(board.Cells, nil)
				continue
			}
			board.Cells = append(board.Cells, sp(nm))
			nodeIDs[nm] = true
		}
		P.Boards[id] = board
	}
	for id := range nodeIDs {
		if n := b.buildNode(id); n != nil {
			P.Nodes[id] = n
		}
	}
	// glyphs
	for _, id := range b.L.List("base/meta/ParagonGlyph", "", ".gph.json") {
		g := b.L.Load("base/meta/ParagonGlyph/" + id + ".gph.json")
		if g == nil {
			continue
		}
		u := ints(g["fUsableByClass"])
		if b.cls.idx >= len(u) || u[b.cls.idx] != 1 {
			continue
		}
		name := b.L.STL("ParagonGlyph_" + id)["Name"]
		if name == "" {
			continue
		}
		// bán kính = glyphStartingSize 3 + mỗi mốc level [25, 50] thêm 1 (maxroll) → glyph max = 5
		gl := &Glyph{ID: id, Name: name, Radius: 5, MaxLevel: glyphMaxLevel}
		for _, ic := range arr(g["arIcons"]) { // lấy icon khác 0 cuối cùng
			if p := iconPtr(ic); p != nil {
				gl.Icon = p
			}
		}
		var descs []string
		for _, a := range arr(g["arAffixes"]) {
			d, pw, req, amp := b.glyphAffixText(snoName(a), glyphMaxLevel)
			if amp != nil {
				gl.Amp = append(gl.Amp, *amp)
			}
			if d != "" {
				descs = append(descs, d)
			}
			if pw != "" {
				gl.Bonus = sp(pw)
				gl.Req = req
			}
		}
		gl.Desc = strings.Join(descs, "<br>")
		P.Glyphs[id] = gl
	}
}

// ---------------------------------------------------------------------------
// Extract: gear
// ---------------------------------------------------------------------------

func labelsToSlots(labels []int) []string {
	set := map[string]bool{}
	for _, l := range labels {
		for _, s := range labelSlots[l] {
			set[s] = true
		}
	}
	var out []string
	for _, s := range slotOrder {
		if set[s] {
			out = append(out, s)
		}
	}
	return out
}

var aspectCat = map[int]string{0: "Offensive", 1: "Defensive", 2: "Utility", 3: "Resource", 4: "Mobility"}

// rawDesc: như affixDesc nhưng số làm tròn kèm giá trị gốc (Stats.raw)
func (b *Builder) rawDesc(a M, tpl string, mythic bool) string {
	b.st.raw = true
	defer func() { b.st.raw = false }()
	if mythic {
		b.st.whole = true
		defer func() { b.st.whole = false }()
		return b.mythicDesc(a, tpl)
	}
	return b.affixDesc(a, tpl)
}

func (b *Builder) affixDesc(a M, tpl string) string {
	env := b.affixEnv(a)
	return b.st.render(tpl, env)
}

// mythicDesc: power của unique ở bậc Mythic (planner luôn hiện unique là Mythic)
func (b *Builder) mythicDesc(a M, tpl string) string {
	env := b.affixEnv(a)
	env.mythic = mythicUniqueBonus
	return b.st.render(tpl, env)
}

// Item_Affix_Bonus_Per_Magic_Type của affix S14_Mythic_UniquePotency
const mythicUniqueBonus = 0.3

// Aspect không có trong Codex (cờ 1 tắt) nhưng đồ rơi ra có: người chơi Season 16 đang mặc
var dropOnlyAspects = map[string]bool{"legendary_generic_135_x2": true}

func (b *Builder) buildAspects(out *Out) {
	type cand struct {
		asp   *Aspect
		flags int
		sno   int
	}
	byName := map[string]cand{}
	for _, id := range b.L.List("base/meta/Aspect", "", ".asp.json") {
		as := b.L.Load("base/meta/Aspect/" + id + ".asp.json")
		if as == nil {
			continue
		}
		an := snoName(as["snoAffix"])
		a := b.affix(an)
		if a == nil {
			continue
		}
		cls := ints(a["fAllowedForPlayerClass"])
		flags := int(num(a["dwFlags"]))
		if b.cls.idx >= len(cls) || cls[b.cls.idx] != 1 || flags&1 == 0 && !dropOnlyAspects[an] {
			continue
		}
		stl := b.L.STL("Affix_" + an)
		nm, ds := stl["Name"], stl["Desc"]
		if nm == "" || ds == "" || strings.Contains(nm, "DNS") || strings.Contains(nm, "PH") {
			continue
		}
		full := nm + " Aspect"
		if strings.HasPrefix(nm, "of ") {
			full = "Aspect " + nm
		}
		allCls := true
		for _, c := range cls {
			if c != 1 {
				allCls = false
			}
		}
		asp := &Aspect{ID: an, Name: full, Desc: b.rawDesc(a, ds, false), Classes: []string{}, Slots: labelsToSlots(ints(a["arAllowedItemLabels"])), Icon: iconPtr(as["hIconOverride"])}
		if !allCls {
			asp.Classes = []string{b.cls.id}
		}
		if c, ok := aspectCat[int(num(a["eCategory"]))]; ok {
			asp.Category = sp(c)
		}
		c := cand{asp, flags, int(num(as["__snoID__"]))}
		if old, ok := byName[full]; ok {
			// ưu tiên bản không có cờ 128 (bản cũ bị thay), sau đó snoID mới hơn
			oldDep, newDep := old.flags&128 != 0, flags&128 != 0
			if oldDep == newDep && old.sno > c.sno || !oldDep && newDep {
				continue
			}
		}
		byName[full] = c
	}
	for _, c := range byName {
		out.Aspects[c.asp.ID] = c.asp
	}
}

// Cặp attribute "X" + "X_Duration…" được game hiển thị bằng 1 template gộp.
var combinedDesc = map[string]string{
	"Movement_Bonus_On_Elite_Kill":  "Movement_Speed_Bonus_On_Elite_Kill",
	"On_Hit_Vulnerable_Proc_Chance": "On_Hit_Vulnerable_Proc",
}

func (b *Builder) combinedTpl(attr string) (string, bool) {
	for _, k := range []string{combinedDesc[attr], attr + "_Combined", strings.TrimSuffix(attr, "_Chance")} {
		if k == "" || k == attr {
			continue
		}
		if t, ok := b.attrDesc[strings.ToLower(k)]; ok {
			return t, true
		}
	}
	return "", false
}

func (b *Builder) affixAttrTexts(a M) []string {
	var texts []string
	env := b.affixEnv(a)
	ats := arr(a["ptItemAffixAttributes"])
	for i := 0; i < len(ats); i++ {
		t := obj(obj(ats[i])["tAttribute"])
		attr := str(t["__eAttribute_name__"])
		if strings.HasPrefix(attr, "Affix_Value") {
			continue
		}
		v := b.attrSpecValue(t, env)
		if i+1 < len(ats) {
			t2 := obj(obj(ats[i+1])["tAttribute"])
			attr2 := str(t2["__eAttribute_name__"])
			if strings.Contains(attr2, "Duration") && strings.HasPrefix(attr2, strings.TrimSuffix(attr, "_Chance")) {
				if tpl, ok := b.combinedTpl(attr); ok {
					v2 := b.attrSpecValue(t2, env)
					tpl = reValueTok.ReplaceAllStringFunc(tpl, strings.ToUpper)
					texts = append(texts, fixPlural(b.st.render(tpl, &ValEnv{nums: map[string]float64{"VALUE": v, "VALUE1": v, "VALUE2": v2}})))
					i++
					continue
				}
			}
		}
		texts = append(texts, b.attrText(attr, int(num(t["nParam"])), v))
	}
	return texts
}

// ignoresBonuses: mọi attribute của affix đều có bIgnoreAffixBonuses (maxroll: ignoreModifiers)
func ignoresBonuses(a M) bool {
	n := 0
	for _, x := range arr(a["ptItemAffixAttributes"]) {
		o := obj(x)
		if strings.HasPrefix(str(obj(o["tAttribute"])["__eAttribute_name__"]), "Affix_Value") {
			continue
		}
		if num(o["bIgnoreAffixBonuses"]) == 0 {
			return false
		}
		n++
	}
	return n > 0
}

// intAttrs: mọi attribute của affix là kiểu số nguyên (cờ "int" trong data maxroll)
func intAttrs(a M) bool {
	n := 0
	for _, x := range arr(a["ptItemAffixAttributes"]) {
		name := str(obj(obj(x)["tAttribute"])["__eAttribute_name__"])
		if strings.HasPrefix(name, "Affix_Value") {
			continue
		}
		if !attrIsInt[name] {
			return false
		}
		n++
	}
	return n > 0
}

// "|4Second:Seconds;" → số ít/nhiều theo số đứng trước
var rePlural = regexp.MustCompile(`\|4([^:;|]+):([^;|]+);`)
var reLastNum = regexp.MustCompile(`(\d+(?:\.\d+)?)[^\d]*$`)

func fixPlural(s string) string {
	s = strings.ReplaceAll(s, "\u00a0", " ")                // khoảng trắng cứng trong text game
	s = strings.ReplaceAll(s, "|4seconds;second", "second") // lỗi gõ trong text game (đều đứng sau số 1)
	s = strings.ReplaceAll(s, "|4second.:seconds.", "second.")
	for {
		loc := rePlural.FindStringSubmatchIndex(s)
		if loc == nil {
			return s
		}
		word := s[loc[4]:loc[5]]
		if m := reLastNum.FindStringSubmatch(stripTags(s[:loc[0]])); m != nil && m[1] == "1" {
			word = s[loc[2]:loc[3]]
		}
		s = s[:loc[0]] + word + s[loc[1]:]
	}
}

var badItemPrefix = []string{"Talisman", "S10_", "PTR", "PACTTEST", "OPAL_", "QST_", "COTD", "Icon_", "Mercenary"}

func (b *Builder) buildUniques(out *Out) {
	for _, id := range b.L.List("base/meta/Item", "", ".itm.json") {
		if !strings.Contains(id, "Unique") {
			continue
		}
		skip := strings.Contains(id, "_AF_") || strings.Contains(id, "Boost")
		for _, p := range badItemPrefix {
			if strings.HasPrefix(id, p) {
				skip = true
			}
		}
		if skip {
			continue
		}
		it := b.L.Load("base/meta/Item/" + id + ".itm.json")
		if it == nil {
			continue
		}
		mt := int(num(it["eMagicType"]))
		u := ints(it["fUsableByClass"])
		if (mt != 2 && mt != 4) || b.cls.idx >= len(u) || u[b.cls.idx] != 1 {
			continue
		}
		itt := snoName(it["snoItemType"])
		slots, ok := itemTypeSlots[itt]
		if !ok {
			continue
		}
		name := b.L.STL("Item_" + id)["Name"]
		forced := arr(it["arForcedAffixes"])
		if name == "" || strings.Contains(name, "[PH]") || len(forced) == 0 {
			continue
		}
		typ := itt
		if t, ok := itemTypeName[itt]; ok {
			typ = t
		}
		b.addWeaponType(out, itt, typ)
		un := &Unique{ID: id, Name: name, ItemType: typ, Slots: slots, Affixes: []string{}, Lines: []ULine{}, Mythic: mt == 4}
		un.Icon = iconPtr(it["hVendorIcon"]) // vũ khí dùng hVendorIcon
		if un.Icon == nil {
			un.Icon = iconPtr(it["unk_75d565b"])
		}
		for _, im := range arr(it["tInvImages"]) { // còn lại: ảnh inventory đầu tiên khác 0
			if m, ok := im.(map[string]any); ok && un.Icon == nil {
				un.Icon = iconPtr(m["hDefaultImage"])
			}
		}
		for _, f := range forced {
			an := snoName(f)
			a := b.affix(an)
			if a == nil {
				continue
			}
			stl := b.L.STL("Affix_" + an)
			if ds := stl["Desc"]; ds != "" && un.Desc == "" && (an == id || int(num(a["eMagicType"])) >= 2 || strings.Contains(an, "Unique")) {
				un.Desc = b.rawDesc(a, ds, true)
				continue
			}
			ts := b.affixAttrTexts(a)
			un.Affixes = append(un.Affixes, ts...)
			if len(ts) > 0 {
				un.Lines = append(un.Lines, ULine{ID: an, Text: strings.Join(ts, "<br>"), NoMod: ignoresBonuses(a), Int: intAttrs(a), GScale: bonusInFormula(a)})
			}
		}
		out.Uniques[id] = un
	}
}

// affixName: tên hiển thị của affix ("Toughened" hoặc "Determined / Of Determination").
func (b *Builder) affixName(id string) string {
	stl := b.L.STL("Affix_" + id)
	if n := stl["Name"]; n != "" {
		return n
	}
	pre, suf := stl["Name_Prefix"], stl["Name_Suffix"]
	if suf != "" {
		suf = strings.ToUpper(suf[:1]) + suf[1:]
	}
	switch {
	case pre != "" && suf != "":
		return pre + " / " + suf
	case pre != "":
		return pre
	}
	return suf
}

func (b *Builder) classAllowed(a M) bool {
	cls := ints(a["fAllowedForPlayerClass"])
	return b.cls.idx < len(cls) && cls[b.cls.idx] == 1
}

// Nhóm tempering → item label (theo GameBalance/TemperedItemLabelGroups, giống maxroll temperingGroups)
var temperGroupLabels = map[string][]int{
	"Weapons":   {0, 15},
	"Offensive": {0, 28, 26, 19, 15},
	"Defensive": {16, 17, 30, 26, 15},
	"Utility":   {16, 17, 29, 28, 26, 15, 30},
	"Mobility":  {29, 26},
	"Resource":  {19, 26},
}

var reTierN = regexp.MustCompile(`_Tier(\d)$`)

func (b *Builder) buildAffixes(out *Out) {
	byText := map[string]*Affix{}
	for _, id := range b.L.List("base/meta/Affix", "", ".aff.json") {
		lid := strings.ToLower(id)
		kind := "affix"
		switch {
		case strings.HasPrefix(id, "X2_Transfiguration_"):
			kind = "transfig"
			if strings.HasSuffix(id, "_Lesser") { // chỉ lấy max → bỏ bản Lesser
				continue
			}
		case strings.HasPrefix(id, "INHERENT_"):
			kind = "implicit"
			if strings.Contains(lid, "unique") {
				continue
			}
		}
		if kind == "affix" && (strings.Contains(lid, "talisman") || strings.Contains(lid, "unique") || strings.Contains(lid, "inherent") ||
			strings.Contains(lid, "runeword") || strings.Contains(lid, "test") || strings.Contains(lid, "iqm") ||
			strings.Contains(lid, "legendary") || strings.Contains(lid, "hellfiretorch") || strings.Contains(lid, "donotship") ||
			strings.Contains(lid, "transfiguration") || strings.HasPrefix(lid, "s11_sanctification") || strings.HasPrefix(lid, "s12_killstreak")) {
			continue
		}
		a := b.affix(id)
		if a == nil || !b.classAllowed(a) {
			continue
		}
		if kind == "transfig" && len(ints(a["arAllowedItemLabels"])) == 0 {
			continue
		}
		if kind == "affix" {
			// như maxroll (hàm Cd): bỏ affix cũ / không roll được (flags & 4, flags & 128)
			fl := int(num(a["dwFlags"]))
			if int(num(a["eMagicType"])) != 0 || num(a["bIsTemperedAffix"]) == 1 || fl&1 == 0 || fl&4 != 0 || fl&128 != 0 {
				continue
			}
		}
		b.addAffix(byText, id, a, kind, nil)
	}
	b.buildTempers(byText)
	for _, af := range byText {
		out.Affixes[af.ID] = af
	}
}

// Tempering: đọc recipe Tempering_*.rcp → nhóm, tên recipe, danh sách affix (tier cao nhất mỗi family).
func (b *Builder) buildTempers(byText map[string]*Affix) {
	type fam struct {
		id   string
		tier int
	}
	best := map[string]fam{}
	for _, id := range b.L.TreeList("base/meta/Recipe", "Tempering_", ".rcp.json") {
		t := 0
		if m := reTierN.FindStringSubmatch(id); m != nil {
			t = int(m[1][0] - '0')
		}
		base := reTierN.ReplaceAllString(id, "")
		if cur, ok := best[base]; !ok || t > cur.tier {
			best[base] = fam{id, t}
		}
	}
	for _, f := range best {
		r := b.L.Load("base/meta/Recipe/" + f.id + ".rcp.json")
		if r == nil {
			continue
		}
		name := b.L.STL("Recipe_" + f.id)["Name"]
		if name == "" || strings.Contains(name, "Legacy") || strings.Contains(name, "[PH]") {
			continue
		}
		var tr M
		for k, v := range r { // object chứa arTemperedAffixes (tên field bọc ngoài có thể đổi theo bản game)
			if o := obj(v); o != nil && o["arTemperedAffixes"] != nil {
				tr = o
				_ = k
			}
		}
		if tr == nil {
			continue
		}
		// recipe còn dùng trong bản game này cho class: usableByClass (toàn 0 = đã bị bỏ)
		if uc := ints(tr["usableByClass"]); b.cls.idx >= len(uc) || uc[b.cls.idx] != 1 {
			continue
		}
		group := str(obj(tr["gbidItemLabelGroup"])["name"])
		for _, ta := range arr(tr["arTemperedAffixes"]) {
			an := snoName(obj(ta)["snoAffix"])
			a := b.affix(an)
			if a == nil || !b.classAllowed(a) {
				continue
			}
			b.addAffix(byText, an, a, "temper", &Affix{Recipe: name, Group: group})
		}
	}
}

var reConquerTier = regexp.MustCompile(`Tier (\d+)`)

// Torment: chuỗi WT{n}_Title "Torment X" + WT{n}_Unlock "Conquer ... Tier N" → dòng N của GameBalance/DifficultyTiers.
func (b *Builder) buildTorment(out *Out) {
	g := b.L.Load("base/meta/GameBalance/DifficultyTiers.gam.json")
	if g == nil || len(arr(g["ptData"])) == 0 {
		return
	}
	byTier := map[int]M{}
	for _, e := range arr(obj(arr(g["ptData"])[0])["tEntries"]) {
		byTier[int(num(obj(e)["nTier"]))] = obj(e)
	}
	stl := b.L.STL("DifficultyLevels")
	for wt := 1; wt <= 40; wt++ {
		title := stl[fmt.Sprintf("WT%d_Title", wt)]
		if !strings.HasPrefix(title, "Torment") {
			continue
		}
		m := reConquerTier.FindStringSubmatch(stl[fmt.Sprintf("WT%d_Unlock", wt)])
		if m == nil {
			continue
		}
		t, _ := strconv.Atoi(m[1])
		e := byTier[t]
		if e == nil {
			continue
		}
		r3 := func(v float64) float64 { return math.Round(v*1000) / 1000 }
		out.Torment = append(out.Torment, TormentTier{Level: len(out.Torment) + 1, Name: title, Tier: t,
			Armor: r3(num(e["flPlayerIdealArmorModifier"])), Res: r3(num(e["flPlayerIdealResistanceModifier"])),
			HP: r3(num(e["flMonsterHPScalar"])), Damage: r3(num(e["flMonsterDamageScalar"]))})
	}
}

// affixMin: số đầu tiên của dòng khi roll thấp nhất; nil nếu dòng không có khoảng random.
var reFirstNum = regexp.MustCompile(`\d+(?:\.\d+)?`)

func (b *Builder) affixMin(a M, maxText string) *float64 {
	b.st.lowRoll = true
	low := strings.Join(b.affixAttrTexts(a), "<br>")
	b.st.lowRoll = false
	first := func(s string) float64 {
		v, err := strconv.ParseFloat(reFirstNum.FindString(strings.ReplaceAll(stripTags(s), ",", "")), 64)
		if err != nil {
			return 0
		}
		return v
	}
	lo, hi := first(low), first(maxText)
	if lo <= 0 || lo >= hi {
		return nil
	}
	return &lo
}

func (b *Builder) addAffix(byText map[string]*Affix, id string, a M, kind string, extra *Affix) {
	texts := b.affixAttrTexts(a)
	if len(texts) == 0 {
		return
	}
	text := strings.Join(texts, "<br>")
	if strings.Count(text, "c-unk") > 0 && len(texts) == 1 && !strings.ContainsAny(stripTags(text), "abcdefghijklmnopqrstuvwxyz") {
		return
	}
	key := kind + "|" + text
	slots := labelsToSlots(ints(a["arAllowedItemLabels"]))
	var types []string
	if kind == "affix" {
		every := int(num(a["dwFlags"]))&64 != 0
		slots = slotsByItemType(ints(a["arAllowedItemLabels"]), every)
		types = weaponTypesFor(ints(a["arAllowedItemLabels"]), every)
	}
	if kind == "affix" && len(slots) == 0 { // không roll được trên slot nào của Rogue (vd Weapon Damage của Glaive, DR của Shield)
		return
	}
	if kind == "temper" && len(slots) == 0 && extra != nil {
		slots = labelsToSlots(temperGroupLabels[extra.Group])
	}
	if kind == "implicit" && len(slots) == 0 { // implicit theo loại item, data không ghi label
		if strings.Contains(id, "Evade") {
			slots = []string{"Boots"}
		} else {
			slots = weaponSlots
		}
	}
	if old, ok := byText[key]; ok {
		// gộp loại vũ khí: một bên không giới hạn → không giới hạn
		if old.Types == nil || types == nil {
			old.Types = nil
		} else {
			for _, t := range types {
				if !containsStr(old.Types, t) {
					old.Types = append(old.Types, t)
				}
			}
		}
		set := map[string]bool{}
		for _, s := range old.Slots {
			set[s] = true
		}
		for _, s := range slots {
			set[s] = true
		}
		old.Slots = nil
		for _, s := range slotOrder {
			if set[s] {
				old.Slots = append(old.Slots, s)
			}
		}
		if old.Slots == nil {
			old.Slots = []string{}
		}
		return
	}
	tags := []string{}
	if strings.Contains(id, "Greater") {
		tags = append(tags, "greater")
	}
	if slots == nil {
		slots = []string{}
	}
	af := &Affix{ID: id, Kind: kind, Name: b.affixName(id), Text: text, Slots: slots, Types: types, Tags: tags, NoMod: ignoresBonuses(a), Int: intAttrs(a), GScale: bonusInFormula(a)}
	if extra != nil {
		af.Recipe, af.Group = extra.Recipe, extra.Group
	}
	if kind == "affix" || kind == "transfig" {
		af.Min = b.affixMin(a, text)
	}
	byText[key] = af
}

// Base legendary: mỗi loại item 1 base cố định → tên + hình cho ô trang bị.
var basePrefixes = []string{"Helm", "Chest", "Gloves", "Pants", "Boots", "Amulet", "Ring",
	"1HDagger", "1HSword", "1HAxe", "1HMace", "1HWand", "1HScythe", "1HFocus", "1HShield",
	"2HBow", "2HCrossbow", "2HSword", "2HAxe", "2HMace", "2HPolearm", "2HScythe",
	"2HStaff", "X2_1HFlail", "X2_1HTotem", "X2_2HGlaive", "X2_2HQuarterstaff"}

func (b *Builder) buildBases(out *Out) {
	for _, pre := range basePrefixes {
		ids := b.L.TreeList("base/meta/Item", pre+"_Legendary_Generic_", ".itm.json")
		if pre == "2HStaff" { // Staff không có bản Generic, tên file theo class
			ids = b.L.TreeList("base/meta/Item", pre+"_Legendary_"+b.cls.name+"_", ".itm.json")
		}
		for _, id := range ids {
			if strings.Contains(id, "Crafted") {
				continue
			}
			it := b.L.Load("base/meta/Item/" + id + ".itm.json")
			if it == nil {
				continue
			}
			u := ints(it["fUsableByClass"])
			if b.cls.idx >= len(u) || u[b.cls.idx] != 1 {
				break // cả loại không dùng được cho class này
			}
			itt := snoName(it["snoItemType"])
			slots, ok := itemTypeSlots[itt]
			if !ok {
				break
			}
			name := b.L.STL("Item_" + id)["Name"]
			if name == "" || strings.Contains(name, "[PH]") {
				continue
			}
			typ := itt
			if t, ok := itemTypeName[itt]; ok {
				typ = t
			}
			bs := &Base{ID: id, Name: name, ItemType: typ, Slots: slots}
			b.addWeaponType(out, itt, typ)
			if imgs := arr(it["tInvImages"]); b.cls.idx < len(imgs) {
				m := obj(imgs[b.cls.idx])
				bs.Icon = iconPtr(m["hDefaultImage"])
				if bs.Icon == nil {
					bs.Icon = iconPtr(m["hFemaleImage"])
				}
			}
			if bs.Icon == nil {
				bs.Icon = iconPtr(it["hVendorIcon"])
			}
			if bs.Icon == nil {
				bs.Icon = iconPtr(it["unk_75d565b"])
			}
			out.Bases[id] = bs
			break
		}
	}
}

// Gem: bậc cao nhất của mỗi loại, hiệu ứng theo vị trí gắn (weapon/armor/jewelry).
var gemTypes = []string{"Ruby", "Sapphire", "Emerald", "Topaz", "Amethyst", "Diamond", "Skull"}
var socketTarget = map[int]string{0: "weapon", 1: "armor", 2: "jewelry"}

func (b *Builder) buildGems(out *Out) {
	for _, g := range gemTypes {
		ids := b.L.TreeList("base/meta/Item", "Gem_"+g+"_", ".itm.json")
		if len(ids) == 0 {
			continue
		}
		id := ids[len(ids)-1] // tier cao nhất
		it := b.L.Load("base/meta/Item/" + id + ".itm.json")
		if it == nil {
			continue
		}
		name := b.L.STL("Item_" + id)["Name"]
		if name == "" {
			name = g
		}
		gem := &Gem{ID: id, Name: name, Effects: map[string]string{}, Icon: iconPtr(it["hVendorIcon"])}
		env := &ValEnv{nums: map[string]float64{}}
		for _, se := range arr(it["ptSocketedEffects"]) {
			o := obj(se)
			tgt, ok := socketTarget[int(num(o["eSocketTarget"]))]
			if !ok {
				continue
			}
			var texts []string
			for _, at := range arr(o["ptAttributes"]) {
				t := obj(at)
				v := b.attrSpecValue(t, env)
				texts = append(texts, b.attrText(str(t["__eAttribute_name__"]), int(num(t["nParam"])), v))
			}
			gem.Effects[tgt] = strings.Join(texts, "<br>")
		}
		out.Gems[id] = gem
	}
}

// addWeaponType: ItemType .itt có hệ số sát thương (unk_b2500f1 = damageScalar, unk_4811bbe = damageDelta
// theo maxroll) → sát thương gốc ở IP 900. Tốc độ = 1 + Weapon_Speed_Percent_Bonus − Reduction.
func (b *Builder) addWeaponType(out *Out, itt, typ string) {
	if out.WeaponTypes[typ] != nil {
		return
	}
	t := b.L.Load("base/meta/ItemType/" + itt + ".itt.json")
	if t == nil || num(t["unk_b2500f1"]) == 0 {
		return
	}
	u := b.itemPowerDamage(maxItemPower)
	// giữ số lẻ: game chỉ làm tròn khi hiện (Wand / Focus Q25: 1,440 – 2,015; làm tròn sớm ra 2,016)
	r4 := func(v float64) float64 { return math.Round(v*1e4) / 1e4 }
	base := u * r4(num(t["unk_b2500f1"]))
	delta := base * r4(num(t["unk_4811bbe"]))
	speed := 1.0
	for _, x := range arr(t["arInnateStatList"]) {
		o := obj(x)
		switch str(o["__eAttribute_name__"]) {
		case "Weapon_Speed_Percent_Bonus":
			speed += num(o["flBonus"])
		case "Weapon_Speed_Percent_Reduction":
			speed -= num(o["flBonus"])
		}
	}
	out.WeaponTypes[typ] = &Weapon{Base: r4(base), Delta: r4(delta), Speed: math.Round(speed*100) / 100}
}

// itemPowerDamage = maxroll j5(): nội suy flHPScalar theo item power (nBaseItemPower + nItemPowerDelta) × 50
func (b *Builder) itemPowerDamage(ip float64) float64 {
	pw := func(lv int) float64 { return b.lvPower[lv] }
	lo, hi := 0, 100 // C5: level lớn nhất có power(level-1) <= ip
	for hi-lo > 1 {
		n := (lo + hi) >> 1
		if pw(n-1) <= ip {
			lo = n
		} else {
			hi = n
		}
	}
	s, l := pw(lo-1), pw(lo)
	i, n := b.hpScalar[lo-1], b.hpScalar[lo]
	if l == s {
		return i * 50
	}
	return (i + (ip-s)/(l-s)*(n-i)) * 50
}

func (b *Builder) buildRunes(out *Out) {
	for _, kind := range []string{"Condition", "Effect"} {
		// chỉ Rune_* (thường); bỏ rune theo season (S15_Rune_*)
		for _, id := range b.L.TreeList("base/meta/Item", "Rune_"+kind+"_", ".itm.json") {
			it := b.L.Load("base/meta/Item/" + id + ".itm.json")
			if it == nil {
				continue
			}
			stl := b.L.STL("Item_" + id)
			name, desc := stl["Name"], stl["RuneDescription"]
			if name == "" || desc == "" || strings.Contains(name, "[PH]") {
				continue
			}
			env := &ValEnv{nums: map[string]float64{"s1": num(it["flDynamicRuneValue"])}}
			r := &Rune{ID: id, Name: name, Kind: strings.ToLower(kind), Desc: strings.ReplaceAll(fixPlural(b.st.render(runeTpl(desc), env)), "  ", " "),
				Offering: int(num(it["dwRunicPowerAmount"])), Rarity: int(num(it["eRuneRarity"])),
				Cooldown: num(it["flICDOverrideSeconds"]), Overflow: stl["RuneOverflowBehavior"],
				Phrase: stl["RunewordPhrasePrefix"] + stl["RunewordPhraseSuffix"]}
			out.Runes[id] = r
		}
	}
}

// RuneDescription dùng {s1} → đổi về dạng [s1] để render như các template khác
var reRuneS = regexp.MustCompile(`\{(s\d)\}`)

func runeTpl(s string) string { return reRuneS.ReplaceAllString(s, "[$1]") }

// ---------------------------------------------------------------------------
// Source checkout
// ---------------------------------------------------------------------------

func sparsePatterns(c classCfg) []string {
	return []string{
		"/buildVersion.txt",
		"/json/base/meta/SkillKit/" + c.skillKit + ".skl.json",
		"/json/base/meta/GameBalance/SkillTreeRewards.gam.json",
		"/json/base/meta/GameBalance/AttributeFormulas.gam.json",
		"/json/base/meta/GameBalance/LevelScaling.gam.json",
		"/json/base/meta/GameBalance/PowerFormulaTables.gam.json",
		"/json/base/meta/GameBalance/SkillTags.gam.json",
		"/json/base/meta/Power/" + c.powerPrefix + "*",
		"/json/base/meta/Power/Paragon*",
		"/json/base/meta/Power/legendary_*",
		"/json/base/meta/Power/Legendary_*",
		"/json/base/meta/Power/*Unique*",
		"/json/base/meta/Power/SystemsTuningGlobals*",
		"/json/base/meta/Power/S0*",
		"/json/base/meta/Power/S1*",
		"/json/base/meta/Power/x1_*",
		"/json/base/meta/Power/X1_*",
		"/json/base/meta/Power/x2_*",
		"/json/base/meta/Power/X2_*",
		"/json/base/meta/GameBalance/StringFormulas.gam.json",
		"/json/base/meta/ParagonBoard/" + c.boardPrefix + "*",
		"/json/base/meta/ParagonNode/",
		"/json/base/meta/ParagonGlyph/",
		"/json/base/meta/ParagonGlyphAffix/",
		"/json/base/meta/ParagonThreshold/",
		"/json/base/meta/Aspect/",
		"/json/base/meta/Affix/",
		"/json/base/meta/Item/*Unique*",
		"/json/enUS_Text/meta/StringList/Power_*",
		"/json/enUS_Text/meta/StringList/Affix_*",
		"/json/enUS_Text/meta/StringList/Item_*Unique*",
		"/json/enUS_Text/meta/StringList/ParagonNode_*",
		"/json/enUS_Text/meta/StringList/ParagonBoard_*",
		"/json/enUS_Text/meta/StringList/ParagonGlyph*",
		"/json/enUS_Text/meta/StringList/AttributeDescriptions.stl.json",
		"/json/enUS_Text/meta/StringList/SkillTags.stl.json",
		"/json/base/meta/Item/*_Legendary_Generic_*",
		"/json/base/meta/Item/Gem_*",
		"/json/base/meta/Item/Rune_*",
		"/json/base/meta/ItemType/",
		"/json/enUS_Text/meta/StringList/Item_Rune_*",
		"/json/base/meta/Recipe/Tempering_*",
		"/json/enUS_Text/meta/StringList/Item_*_Legendary_Generic_*",
		"/json/enUS_Text/meta/StringList/Item_Gem_*",
		"/json/enUS_Text/meta/StringList/Recipe_Tempering_*",
		// Talisman: Horadric Seal + Charm (set / unique) + bonus set
		"/json/base/meta/Item/Talisman_*",
		"/json/base/meta/SetItemBonus/",
		"/json/base/meta/Condition/X2_Talisman_Set_*",
		"/json/base/meta/Power/Talisman_*",
		"/json/base/meta/Power/*Charm*",
		"/json/enUS_Text/meta/StringList/Power_Talisman_*",
		"/json/enUS_Text/meta/StringList/Item_Talisman_*",
		"/json/enUS_Text/meta/StringList/SetItemBonus_*",
	}
}

func run(dir string, args ...string) {
	cmd := exec.Command(args[0], args[1:]...)
	cmd.Dir = dir
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		die(fmt.Sprintf("%v: %v", args, err))
	}
}

func ensureSource(src string, c classCfg) {
	if _, err := os.Stat(filepath.Join(src, "json")); err == nil {
		// clone cũ: bổ sung pattern mới (nếu có)
		cur, _ := os.ReadFile(filepath.Join(src, ".git", "info", "sparse-checkout"))
		have := map[string]bool{}
		for _, l := range strings.Split(string(cur), "\n") {
			have[strings.TrimSpace(l)] = true
		}
		var add []string
		for _, p := range sparsePatterns(c) {
			if !have[p] {
				add = append(add, p)
			}
		}
		if len(add) > 0 {
			fmt.Fprintln(os.Stderr, "Bổ sung sparse-checkout:", strings.Join(add, " "))
			run(src, append([]string{"git", "sparse-checkout", "add"}, add...)...)
		}
		return
	}
	fmt.Fprintln(os.Stderr, "Clone sparse DiabloTools/d4data →", src)
	if err := os.MkdirAll(filepath.Dir(src), 0o755); err != nil {
		die(err.Error())
	}
	run(filepath.Dir(src), "git", "clone", "--depth", "1", "--filter=blob:none", "--sparse", "--no-checkout",
		"https://github.com/DiabloTools/d4data.git", filepath.Base(src))
	run(src, append([]string{"git", "sparse-checkout", "set", "--no-cone"}, sparsePatterns(c)...)...)
	run(src, "git", "checkout")
}

func die(msg string) {
	fmt.Fprintln(os.Stderr, "ERROR:", msg)
	os.Exit(1)
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

// Một số unique không có hash icon trong datamine. Nếu có file data của maxroll
// gbidHasBonus: công thức gbid tự nhân GetTotalAffixBonus() = 1 + Greater + Masterwork rồi Round
// (vd GearAffix_SkillRankBonus của charm: Greater 3 × 1.25 = 3.75 → 4, như maxroll)
var gbidHasBonus = map[string]bool{}

// bonusInFormula: mọi attribute của affix dùng công thức gbid có GetTotalAffixBonus
func bonusInFormula(a M) bool {
	n := 0
	for _, x := range arr(a["ptItemAffixAttributes"]) {
		t := obj(obj(x)["tAttribute"])
		if strings.HasPrefix(str(t["__eAttribute_name__"]), "Affix_Value") {
			continue
		}
		if !gbidHasBonus[str(obj(t["gbidFormula"])["name"])] {
			return false
		}
		n++
	}
	return n > 0
}

// attrIsInt: attribute kiểu số nguyên (data maxroll), nạp trong loadParagonBudget
var attrIsInt = map[string]bool{}

// loadParagonBudget: hằng số ParagonPowerBudgetMultiplier*() (nằm trong code game, không có
// trong datamine). maxroll có sẵn mảng paragonBudget theo thứ tự cố định dưới đây.
func loadParagonBudget() {
	raw, err := os.ReadFile(".cache/maxroll-data.min.json")
	if err != nil {
		fmt.Fprintln(os.Stderr, "! thiếu .cache/maxroll-data.min.json (chạy tools/fetch-icons.go) → giá trị paragon/glyph hiện '?'")
		return
	}
	var d struct {
		ParagonBudget     []float64 `json:"paragonBudget"`
		AttributeFormulas map[string][]struct {
			Formula string `json:"formula"`
		} `json:"attributeFormulas"`
		Attributes map[string]struct {
			Name string `json:"name"`
			Int  bool   `json:"int"`
		} `json:"attributes"`
	}
	if json.Unmarshal(raw, &d) != nil {
		return
	}
	for _, a := range d.Attributes {
		if a.Int {
			attrIsInt[a.Name] = true
		}
	}
	for name, fs := range d.AttributeFormulas {
		for _, f := range fs {
			if strings.Contains(f.Formula, "GetTotalAffixBonus") {
				gbidHasBonus[name] = true
			}
		}
	}
	order := []string{"NodeNormal", "NodeMagicOffensive", "NodeMagicDefensive", "NodeRareMajorOffensive", "NodeRareMajorDefensive",
		"NodeRareMinorOffensive", "NodeRareMinorDefensive", "NodeLegendary", "GlyphStatBonusMagic", "GlyphStatBonusRare", "GlyphThresholdBonusRare"}
	for i, k := range order {
		if i < len(d.ParagonBudget) {
			builtinConst["ParagonPowerBudgetMultiplier"+k] = d.ParagonBudget[i]
		}
	}
}

// (.cache/maxroll-data.min.json, do tools/fetch-icons.go tải) thì lấy hash ảnh
// item từ đó. Không có file → giữ icon null (UI vẽ placeholder).
func fillIconsFromMaxroll(out *Out) {
	raw, err := os.ReadFile(".cache/maxroll-data.min.json")
	if err != nil {
		return
	}
	var mx struct {
		Items map[string]struct {
			Image uint32 `json:"image"`
		} `json:"items"`
		TemperingGroups map[string]struct {
			HeaderIcon uint32 `json:"headerIcon"`
		} `json:"temperingGroups"`
		Skills map[string]struct {
			Mods []struct {
				ID     uint32   `json:"id"`
				Icons  []uint32 `json:"icons"`
				Border uint32   `json:"border"`
			} `json:"mods"`
		} `json:"skills"`
		SkillTags map[string]struct {
			Image uint32 `json:"image"`
		} `json:"skillTags"`
		Icons struct {
			Paragon []uint32 `json:"paragon"`
		} `json:"icons"`
	}
	if json.Unmarshal(raw, &mx) != nil {
		return
	}
	// node paragon: vị trí icon trong sprite paragon.webp của maxroll (atlas.paragon[iconMask])
	{
		for _, n := range out.Paragon.Nodes {
			if n.Icon == nil {
				continue
			}
			for i, h := range mx.Icons.Paragon {
				if h == *n.Icon {
					i := i
					n.Sprite = &i
					break
				}
			}
		}
	}
	// Root của cây skill theo thứ tự level (maxroll skillTreeTags[<class>]) + icon tag
	out.SkillTree.Roots = []TreeRoot{}
	for _, t := range skillRoots[out.Meta.ClassID] {
		tag := "Skill_Primary_" + strings.ReplaceAll(t, " ", "_")
		out.SkillTree.Roots = append(out.SkillTree.Roots, TreeRoot{Tag: tag, Name: t, Icon: mx.SkillTags[tag].Image})
	}
	n := 0
	fill := func(id string, icon **uint32) {
		if *icon != nil {
			return
		}
		if it, ok := mx.Items[id]; ok && it.Image != 0 {
			img := it.Image
			*icon = &img
			n++
		}
	}
	for id, u := range out.Uniques {
		fill(id, &u.Icon)
	}
	for id, x := range out.Bases {
		fill(id, &x.Icon)
	}
	for id, x := range out.Gems {
		fill(id, &x.Icon)
	}
	for id, x := range out.Runes {
		fill(id, &x.Icon)
	}
	for id, x := range out.Seals {
		fill(id, &x.Icon)
	}
	for id, x := range out.Charms {
		fill(id, &x.Icon)
	}
	// icon + khung của mod skill: ghép theo hash tên mod (nhánh chính có thể tên UpgradeA, VariantA, FuryScaling…)
	for id, sk := range out.Skills {
		for i := range sk.Mods {
			for _, m := range mx.Skills[id].Mods {
				if m.ID != sk.Mods[i].hash {
					continue
				}
				if len(m.Icons) > 0 && m.Icons[0] != 0 && sk.Mods[i].Icon == nil {
					ic := m.Icons[0]
					sk.Mods[i].Icon = &ic
					n++
				}
				if m.Border != 0 {
					fr := m.Border
					sk.Mods[i].Frame = &fr
				}
			}
		}
	}
	for name, g := range mx.TemperingGroups {
		if g.HeaderIcon != 0 {
			ic := g.HeaderIcon
			out.TemperGroups[name] = &TemperGroup{Icon: &ic}
		}
	}
	fmt.Fprintf(os.Stderr, "icon bổ sung từ maxroll data: %d\n", n)
}

// Unique trùng tên (bản gốc + bản season S14_/S05_…/x1_) → giữ 1 bản:
// ưu tiên id không có prefix season, rồi id ngắn hơn.
func dedupeUniques(out *Out) {
	reSeason := regexp.MustCompile(`^(?i:s\d+_|x\d+_)`)
	best := map[string]string{}
	for id, u := range out.Uniques {
		key := u.Name + "|" + strings.Join(u.Slots, ",")
		cur, ok := best[key]
		if !ok {
			best[key] = id
			continue
		}
		score := func(x string) int {
			n := len(x)
			if reSeason.MatchString(x) {
				n += 1000
			}
			return n
		}
		if score(id) < score(cur) || (score(id) == score(cur) && id < cur) {
			best[key] = id
		}
	}
	keep := map[string]bool{}
	for _, id := range best {
		keep[id] = true
	}
	removed := 0
	for id := range out.Uniques {
		if !keep[id] {
			delete(out.Uniques, id)
			removed++
		}
	}
	fmt.Fprintf(os.Stderr, "unique trùng tên đã bỏ: %d\n", removed)
}

func main() {
	src := flag.String("src", ".cache/d4data", "đường dẫn clone DiabloTools/d4data")
	clsID := flag.String("class", "rogue", "class: "+strings.Join(func() []string {
		var k []string
		for x := range classes {
			k = append(k, x)
		}
		sort.Strings(k)
		return k
	}(), ", "))
	outDir := flag.String("out", "data", "thư mục output (file ghi vào <out>/<gameVersion>/<class>.js, kèm <out>/versions.js)")
	season := flag.Int("season", 0, "số season của bản data (0 = đoán theo gameVersion, xem seasonOf)")
	noFetch := flag.Bool("no-fetch", false, "không tự sparse-checkout file thiếu")
	flag.Parse()

	cls, ok := classes[*clsID]
	if !ok {
		die("class không hỗ trợ: " + *clsID)
	}
	useClassWeapons(cls.id)
	ensureSource(*src, cls)
	L := &Loader{src: *src, autoFetch: !*noFetch, cache: map[string]M{}, missing: map[string]bool{}}
	b := newBuilder(L, cls)
	loadParagonBudget()

	ver, _ := os.ReadFile(filepath.Join(*src, "buildVersion.txt"))
	out := &Out{
		Meta: Meta{GameVersion: strings.TrimSpace(string(ver)), Season: seasonFor(strings.TrimSpace(string(ver)), *season), GeneratedAt: time.Now().Format("2006-01-02"), ClassID: cls.id, ClassName: cls.name,
			Notes: []string{
				"Mọi giá trị khoảng lấy MAX (aspect: rank legendary max; affix: item power cao nhất; glyph: level 100).",
				"Mô tả skill render ở rank 1; nhân meta.skillRankBonus[rank] để ra damage theo rank.",
				"ParagonPowerBudgetMultiplier*() không có trong datamine → lấy từ paragonBudget trong data 3.3 của maxroll (.cache/maxroll-data.min.json).",
			}},
		Skills: map[string]*Skill{}, Aspects: map[string]*Aspect{}, Uniques: map[string]*Unique{}, Affixes: map[string]*Affix{},
		Bases: map[string]*Base{}, Gems: map[string]*Gem{}, Runes: map[string]*Rune{}, WeaponTypes: map[string]*Weapon{}, TemperGroups: map[string]*TemperGroup{},
		Seals: map[string]*Seal{}, Charms: map[string]*Charm{}, CharmSets: map[string]*CharmSet{},
	}
	if len(b.tables) > 34 {
		out.Meta.SkillRankBonus = b.tables[34]
	}

	count := func(label string, f func()) int {
		before := b.st.unresolved
		f()
		return b.st.unresolved - before
	}
	uSk := count("skills", func() { b.buildSkills(out) })
	uPa := count("paragon", func() { b.buildParagon(out) })
	uAs := count("aspects", func() { b.buildAspects(out) })
	uUn := count("uniques", func() { b.buildUniques(out) })
	uAf := count("affixes", func() { b.buildAffixes(out) })
	b.buildExpertise(out)
	b.buildMechanic(out)
	b.buildBases(out)
	b.buildGems(out)
	b.buildRunes(out)
	b.buildTalisman(out)
	b.buildTorment(out)
	b.buildDefense(out, 70) // level tối đa của nhân vật
	fillIconsFromMaxroll(out)
	dedupeUniques(out)

	js, err := json.Marshal(out)
	js = []byte(strings.ReplaceAll(string(js), "\u00a0", " "))
	if err != nil {
		die(err.Error())
	}
	if out.Meta.GameVersion == "" {
		die("thiếu buildVersion.txt trong " + *src + " → không biết version data")
	}
	verDir := filepath.Join(*outDir, out.Meta.GameVersion)
	if err := os.MkdirAll(verDir, 0o755); err != nil {
		die(err.Error())
	}
	file := filepath.Join(verDir, cls.id+".js")
	content := "// Auto-generated by tools/build-data.go từ DiabloTools/d4data " + out.Meta.GameVersion + " — KHÔNG sửa tay.\n" +
		"window.D4DATA=window.D4DATA||{};window.D4DATA." + cls.id + "=" + string(js) + ";\n"
	if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
		die(err.Error())
	}

	writeVersionInfo(verDir, out.Meta)
	writeVersionsJS(*outDir)

	nTal := len(out.SkillTree.Talents)
	fmt.Printf("== %s → %s (%d KB)\n", cls.name, file, len(content)/1024)
	fmt.Printf("skills: %d (active %d, talents %d)  | ? %d\n", len(out.Skills), len(out.Skills)-nTal, nTal, uSk)
	fmt.Printf("tree nodes: %d, connections: %d\n", len(out.SkillTree.Nodes), len(out.SkillTree.Connections))
	fmt.Printf("paragon boards: %d, nodes: %d, glyphs: %d  | ? %d\n", len(out.Paragon.Boards), len(out.Paragon.Nodes), len(out.Paragon.Glyphs), uPa)
	fmt.Printf("aspects: %d | ? %d\n", len(out.Aspects), uAs)
	fmt.Printf("uniques: %d | ? %d\n", len(out.Uniques), uUn)
	kinds := map[string]int{}
	for _, a := range out.Affixes {
		kinds[a.Kind]++
	}
	fmt.Printf("affixes: %d %v | ? %d\n", len(out.Affixes), kinds, uAf)
	fmt.Printf("bases: %d, gems: %d\n", len(out.Bases), len(out.Gems))
	fmt.Printf("unresolved '?' total: %d, attrs assumed 0: %d, parse errors: %d\n", b.st.unresolved, b.st.assumed0, b.st.parseErr)
	top := func(m map[string]int, label string) {
		type kv struct {
			k string
			v int
		}
		var xs []kv
		for k, v := range m {
			xs = append(xs, kv{k, v})
		}
		sort.Slice(xs, func(i, j int) bool { return xs[i].v > xs[j].v })
		if len(xs) > 12 {
			xs = xs[:12]
		}
		if len(xs) > 0 {
			fmt.Printf("%s:", label)
			for _, x := range xs {
				fmt.Printf(" %s(%d)", x.k, x.v)
			}
			fmt.Println()
		}
	}
	top(b.st.unknownFns, "unknown fns")
	top(b.st.unknownIdents, "unknown idents")
	for _, e := range b.st.perrSamples {
		fmt.Println("parse err:", e)
	}
	fmt.Println("files auto-fetched:", L.fetched)
}

// ---------- Talisman ----------

// itemLines: dòng affix cố định (arForcedAffixes) của 1 item → lines + power (affix có Desc).
func (b *Builder) itemLines(it M) ([]ULine, string) {
	lines := []ULine{}
	desc := ""
	for _, f := range arr(it["arForcedAffixes"]) {
		an := snoName(f)
		a := b.affix(an)
		if a == nil {
			continue
		}
		if ds := b.L.STL("Affix_" + an)["Desc"]; ds != "" {
			tx := b.mythicDesc
			if desc == "" { // power: như unique, số làm tròn kèm giá trị gốc
				tx = func(a M, ds string) string { return b.rawDesc(a, ds, true) }
			}
			if t := tx(a, ds); t != "" {
				if desc == "" {
					desc = t
				} else {
					lines = append(lines, ULine{ID: an, Text: t, NoMod: true})
				}
				continue
			}
		}
		if ts := b.affixAttrTexts(a); len(ts) > 0 {
			lines = append(lines, ULine{ID: an, Text: strings.Join(ts, "<br>"), NoMod: ignoresBonuses(a), Int: intAttrs(a), GScale: bonusInFormula(a)})
		}
	}
	return lines, desc
}

func (b *Builder) usable(it M) bool {
	u := ints(it["fUsableByClass"])
	return b.cls.idx < len(u) && u[b.cls.idx] == 1
}

func (b *Builder) buildTalisman(out *Out) {
	// Seal: Rare (4 ô), Legendary (5 ô), Mythic Unique (6 ô + power). Bỏ bản quest / vendor / gambling.
	for _, id := range b.L.TreeList("base/meta/Item", "Talisman_Seal_", ".itm.json") {
		if strings.Contains(id, "QST") || strings.Contains(id, "Vendor") || strings.Contains(id, "First") || id == "Talisman_Seal_MythicUnique" {
			continue
		}
		it := b.L.Load("base/meta/Item/" + id + ".itm.json")
		if it == nil || !b.usable(it) {
			continue
		}
		slots := 0
		for _, at := range arr(it["ptAttributes"]) {
			if str(obj(at)["__eAttribute_name__"]) == "Talisman_Charm_Slot_Count_Base" {
				slots = int(b.attrSpecValue(obj(at), nil))
			}
		}
		if slots == 0 {
			continue
		}
		stl := b.L.STL("Item_" + id)
		rar := map[int]string{1: "legendary", 4: "mythic"}[int(num(it["eMagicType"]))] // chỉ max: bỏ seal Magic / Rare
		if rar == "" || stl["Name"] == "" {
			continue
		}
		lines, desc := b.itemLines(it)
		out.Seals[id] = &Seal{ID: id, Name: stl["Name"], Rarity: rar, Slots: slots, Lines: lines, Desc: desc, Flavor: stl["Flavor"]}
	}
	// Bộ set: SetItemBonus/Talisman_* → tên + bonus (2) (3) (5)
	setBySno := map[int]string{}
	for _, id := range b.L.TreeList("base/meta/SetItemBonus", "Talisman_", ".set.json") {
		st := b.L.Load("base/meta/SetItemBonus/" + id + ".set.json")
		if st == nil {
			continue
		}
		setBySno[int(num(st["__snoID__"]))] = id
		cs := &CharmSet{ID: id, Name: b.L.STL("SetItemBonus_" + id)["Name"], Members: []string{}, Bonuses: []SetBonus{}}
		for _, t := range arr(st["ptTiers"]) {
			an := snoName(obj(t)["snoAffix"])
			a := b.affix(an)
			ds := b.L.STL("Affix_" + an)["Desc"]
			if a == nil || ds == "" {
				continue
			}
			cs.Bonuses = append(cs.Bonuses, SetBonus{N: int(num(obj(t)["nRequired"])), Text: b.affixDesc(a, ds)})
		}
		if cs.Name != "" && len(cs.Bonuses) > 0 {
			out.CharmSets[id] = cs
		}
	}
	// Charm: set + unique / mythic (Talisman_Charm_Unique_* = power unique cũ dạng charm) + Hellfire Torch, Annihilus
	ids := append(b.L.TreeList("base/meta/Item", "Talisman_Charm_", ".itm.json"), b.L.TreeList("base/meta/Item", "S15_Charm_Unique_", ".itm.json")...)
	for _, id := range ids {
		it := b.L.Load("base/meta/Item/" + id + ".itm.json")
		if it == nil || !b.usable(it) {
			continue
		}
		stl := b.L.STL("Item_" + id)
		name := stl["Name"]
		if name == "" || strings.Contains(name, "[PH]") {
			continue
		}
		ch := &Charm{ID: id, Name: name, Flavor: stl["Flavor"]}
		switch mt := int(num(it["eMagicType"])); {
		case mt == 3:
			ch.Rarity = "set"
			ch.Set = snoName(it["snoSetItemBonus"])
			cs := out.CharmSets[ch.Set]
			if cs == nil {
				continue
			}
			cs.Members = append(cs.Members, id)
		case mt == 2:
			ch.Rarity = "unique"
		case mt == 4:
			ch.Rarity = "mythic"
		default:
			continue
		}
		ch.Lines, ch.Desc = b.itemLines(it)
		if ch.Rarity != "set" && ch.Desc == "" && len(ch.Lines) == 0 {
			continue
		}
		out.Charms[id] = ch
	}
	for id, cs := range out.CharmSets {
		if len(cs.Members) == 0 {
			delete(out.CharmSets, id)
		}
	}
	// "+1 Set count to <bộ>" (Season 16): bản _IQM roll trên Amulet / Ring (label 26, 19) → kind "setcount";
	// bản thường là dòng của charm Hellfire Torch (kèm +1 Unique Charm) → kind "torch"
	for _, id := range b.L.List("base/meta/Affix", "HellfireTorch_", ".aff.json") {
		a := b.affix(id)
		if a == nil || !b.classAllowed(a) {
			continue
		}
		set := ""
		for _, x := range arr(a["ptItemAffixAttributes"]) {
			t := obj(obj(x)["tAttribute"])
			if str(t["__eAttribute_name__"]) == "Set_Item_Count" {
				set = setBySno[int(num(t["nParam"]))]
			}
		}
		ds := b.L.STL("Affix_" + id)["Desc"]
		if set == "" || ds == "" {
			continue
		}
		af := &Affix{ID: id, Kind: "torch", Name: out.CharmSets[set].Name, Text: b.affixDesc(a, ds), Slots: []string{"Charm"}, Tags: []string{}, NoMod: true, Set: set}
		if strings.HasSuffix(id, "_IQM") {
			af.Kind, af.Slots = "setcount", []string{"Amulet", "Ring1", "Ring2"}
		}
		out.Affixes[id] = af
	}
	// Pool dòng random: charm (label 71) và seal (label 70)
	byText := map[string]*Affix{}
	for _, id := range b.L.List("base/meta/Affix", "Talisman_", ".aff.json") {
		kind, slot := "", ""
		switch {
		case strings.HasPrefix(id, "Talisman_Charm_") && !strings.HasPrefix(id, "Talisman_Charm_Affix_") && !strings.HasSuffix(id, "_MagicOnly"):
			kind, slot = "charm", "Charm"
		case strings.HasPrefix(id, "Talisman_SealAffix_Normal_") || strings.HasPrefix(id, "Talisman_SealAffix_Set_") || strings.HasPrefix(id, "Talisman_SealAffix_Legendary_"):
			kind, slot = "seal", "Seal"
		default:
			continue
		}
		if strings.Contains(id, "GURTEST") || strings.Contains(id, "PreTorment") || strings.Contains(id, "QST") {
			continue
		}
		a := b.affix(id)
		if a == nil || !b.classAllowed(a) {
			continue
		}
		text := ""
		if ds := b.L.STL("Affix_" + id)["Desc"]; ds != "" {
			text = b.affixDesc(a, ds)
		}
		if text == "" {
			text = strings.Join(b.affixAttrTexts(a), "<br>")
		}
		if text == "" || strings.Contains(text, "c-unk") {
			continue
		}
		key := kind + "|" + text
		if byText[key] != nil {
			continue
		}
		af := &Affix{ID: id, Kind: kind, Name: b.affixName(id), Text: text, Slots: []string{slot}, Tags: []string{}, NoMod: ignoresBonuses(a), Int: intAttrs(a), GScale: bonusInFormula(a)}
		if strings.HasPrefix(id, "Talisman_SealAffix_Set_") {
			// bộ yêu cầu: Condition/X2_Talisman_Set_Rogue_05_Equipped.cnd → Talisman_Rogue_05
			for _, c := range arr(a["arEnableCondition"]) {
				if m := reSetCond.FindStringSubmatch(str(obj(c)["__targetFileName__"])); m != nil {
					af.Set = "Talisman_" + m[1] // tên file điều kiện đánh số khác tên bộ: lấy id bộ ghi bên trong
					cnd := b.L.Load("base/meta/Condition/X2_Talisman_Set_" + m[1] + "_Equipped.cnd.json")
					for _, rt := range arr(cnd["ptRootCondition"]) {
						for _, sc := range arr(obj(rt)["arConditions"]) {
							if s := setBySno[int(num(obj(sc)["nParam"]))]; s != "" {
								af.Set = s
							}
						}
					}
				}
			}
			seen := map[string]bool{}
			for _, l := range arr(a["arAllowedItemLabels"]) {
				for _, sl := range horadricLabelSlots[int(num(l))] {
					if !seen[sl] {
						seen[sl] = true
						af.HSlots = append(af.HSlots, sl)
					}
				}
			}
		}
		byText[key] = af
		out.Affixes[id] = af
	}
}

func containsStr(xs []string, s string) bool {
	for _, x := range xs {
		if x == s {
			return true
		}
	}
	return false
}

// ======================================================================
// Data theo version: data/<gameVersion>/<class>.js + version.json, data/versions.js liệt kê mọi bản
// ======================================================================

// seasonOf: version game (major.minor) → số season. Thêm dòng khi lên season mới (hoặc chạy với -season N).
var seasonOf = map[string]int{"3.3": 16, "3.4": 17}

func seasonFor(ver string, flagSeason int) int {
	if flagSeason > 0 {
		return flagSeason
	}
	p := strings.SplitN(ver, ".", 3)
	if len(p) >= 2 {
		return seasonOf[p[0]+"."+p[1]]
	}
	return 0
}

type VersionInfo struct {
	ID          string   `json:"id"`
	Season      int      `json:"season,omitempty"`
	GeneratedAt string   `json:"generatedAt"`
	Classes     []string `json:"classes"`
	Mercenaries bool     `json:"mercenaries,omitempty"` // có mercenaries.js (tools/build-mercs.go)
}

// writeVersionInfo: ghi <dir>/version.json, danh sách class = các file <class>.js có trong thư mục
func writeVersionInfo(dir string, m Meta) {
	vi := VersionInfo{ID: m.GameVersion, Season: m.Season, GeneratedAt: m.GeneratedAt}
	files, _ := filepath.Glob(filepath.Join(dir, "*.js"))
	for _, f := range files {
		if filepath.Base(f) == "mercenaries.js" {
			vi.Mercenaries = true
			continue
		}
		vi.Classes = append(vi.Classes, strings.TrimSuffix(filepath.Base(f), ".js"))
	}
	sort.Strings(vi.Classes)
	js, _ := json.MarshalIndent(vi, "", "  ")
	if err := os.WriteFile(filepath.Join(dir, "version.json"), append(js, '\n'), 0o644); err != nil {
		die(err.Error())
	}
}

// verLess: so version dạng a.b.c.d theo số
func verLess(a, b string) bool {
	pa, pb := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(pa) && i < len(pb); i++ {
		x, _ := strconv.Atoi(pa[i])
		y, _ := strconv.Atoi(pb[i])
		if x != y {
			return x < y
		}
	}
	return len(pa) < len(pb)
}

// writeVersionsJS: quét <out>/*/version.json → <out>/versions.js (mới nhất đứng đầu, mặc định = mới nhất)
func writeVersionsJS(outDir string) {
	var list []VersionInfo
	files, _ := filepath.Glob(filepath.Join(outDir, "*", "version.json"))
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var vi VersionInfo
		if json.Unmarshal(raw, &vi) == nil && vi.ID != "" {
			list = append(list, vi)
		}
	}
	sort.Slice(list, func(i, j int) bool { return verLess(list[j].ID, list[i].ID) })
	def := ""
	if len(list) > 0 {
		def = list[0].ID
	}
	js, _ := json.Marshal(map[string]any{"default": def, "list": list})
	content := "// Auto-generated by tools/build-data.go — danh sách data theo version game (js/loader.js đọc). KHÔNG sửa tay.\n" +
		"window.D4VERSIONS=" + string(js) + ";\n"
	if err := os.WriteFile(filepath.Join(outDir, "versions.js"), []byte(content), 0o644); err != nil {
		die(err.Error())
	}
}
