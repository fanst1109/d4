//go:build ignore

// fetch-ui.go — tải asset giao diện kiểu maxroll (khung item, nền, tooltip, font Diablo).
//
// Chạy từ gốc repo:
//
//	go run tools/fetch-ui.go [-force]
//
// Ghi vào:
//   - assets/ui/     ảnh giao diện (webp)
//   - assets/fonts/  font Diablo (DiabloSerif, Exocet, OldFenris) + Source Sans 3, Oswald
//
// Một số ảnh nhỏ maxroll nhúng base64 trong CSS (bullet affix, ô socket…) → đọc CSS
// planner hiện tại của maxroll rồi tách ra file.
//
// Lưu ý: ảnh/font là tài sản của Blizzard / maxroll. Repo public thì cân nhắc trước khi commit.
package main

import (
	"encoding/base64"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const media = "https://assets-ng.maxroll.gg/d4-tools/static/media/"

// tên file đích → tên file trên CDN maxroll
var uiFiles = map[string]string{
	"class-rogue.webp":     "rogue-v2.fba73149.webp",
	"gothic-bg.webp":       "gothic-bg.69e54381.webp",
	"class-barbarian.webp": "barbarian-v2.d6390af0.webp",
	"tree-barbarian.webp":  "bg-barbarian.84d5d99b.webp",
	"spec-barbarian.webp":  "spec-barbarian.7a9e6686.webp", // khung Weapon Expertise / Technique
	// 6 class còn lại: hình nhân vật, nền cây skill, sprite cơ chế riêng
	"class-sorcerer.webp":    "sorcerer.39126c8e.webp",
	"class-druid.webp":       "druid-v2.da03569b.webp",
	"class-necromancer.webp": "necromancer-v2.93711d23.webp",
	"class-spiritborn.webp":  "spiritborn-v2.9c7d6b55.webp",
	"class-paladin.webp":     "paladin-v2.56b5c207.webp",
	"class-warlock.webp":     "warlock-v2.aafb9508.webp",
	"tree-sorcerer.webp":     "bg-sorcerer.0edde011.webp",
	"tree-druid.webp":        "bg-druid.398ff31a.webp",
	"tree-necromancer.webp":  "bg-necromancer.dbf5f90b.webp",
	"tree-spiritborn.webp":   "bg-spiritborn.e5cc383f.webp",
	"tree-paladin.webp":      "bg-paladin.068c82b8.webp",
	"tree-warlock.webp":      "bg-warlock.58c6a647.webp",
	"spec-druid.webp":        "spec-druid.0ebc360d.webp",
	"spec-warlock.webp":      "spec-warlock.c18182da.webp",
	// Talisman: hình khung + ô seal / charm
	"talismans.webp":         "talismans.7864b0c3.webp",
	"seal-slot.webp":         "seal-slot.50adcaff.webp",
	"charm-slot.webp":        "charm-slot.0d2c4b7e.webp",
	"charm-slot-filled.webp": "filled-charm-slot.49b415f2.webp",
	"charm-slot-locked.webp": "locked-charm-slot.dfe35bd9.webp",
	"slots.webp":             "slots.741dfc55.webp",
	"slot-frames.webp":       "frames.8651d974.webp",
	"tooltip-base.webp":      "tooltip-base.7a070e7e.webp",
	"tooltip-frame.webp":     "tooltip-frame.3f01d6f8.webp",
	"frame-common.webp":      "frame-common.1e27cce4.webp",
	"frame-legendary.webp":   "frame-legendary.5b23f866.webp",
	"frame-set.webp":         "frame-set.1a56f9ed.webp",
	"frame-unique.webp":      "frame-unique.a534d576.webp",
	"frame-mythic.webp":      "frame-mythic.217a5c1c.webp",
	"headers.webp":           "headers.9e4dec4c.webp",
	"skillbar.webp":          "skillbar.7596c95d.webp",
	"skills-bg.webp":         "background.0d476b3b.webp",
	"tree-rogue.webp":        "bg-rogue.7467680f.webp",
	"paragon-bg.webp":        "background.29cc59b6.webp",
	"board-bg.webp":          "board-background.824c6d84.webp",
	"paragon-tiles.webp":     "tiles.90b5ae65.webp",
	"paragon-icons.webp":     "paragon.1fd1b576.webp",
	"node-frames.webp":       "frames.df16b099.webp",
	"tree-frames.webp":       "frames.2e77453f.webp",
	"skill-frames.webp":      "skill-frames.a03cbd39.webp",
	"popup-bg.webp":          "popup-bg.ffeec3da.webp",
	"class-icons-32.webp":    "class32.89eb1642.webp",
	"merc-support.webp":      "support.ccb7a02a.webp", // ô skill Reinforcement (Mercenary)
}

var fontFiles = map[string]string{
	"DiabloSerif.ttf":        "SansSerif.7de2e008.ttf",
	"DiabloSerif-Italic.ttf": "SansSerif_Italic.4757117d.ttf",
	"DiabloSerif-Medium.ttf": "SansSerif_Medium.7cec313d.ttf",
	"DiabloOldFenris.otf":    "Serif.e5d785d1.otf",
	"Exocet.ttf":             "ExocetMedium.9705d3d9.ttf",
}

// ảnh base64 trong CSS planner: tên file → selector chứa nó
var cssEmbeds = map[string]string{
	"tt-bullets.webp":   `.d4t-GameTooltip ul li:before{`,
	"tt-socket.webp":    `.d4t-GameTooltip .d4t-socket .d4t-slot{`,
	"slot-socket.webp":  `.equipment_Slot__socket__`,
	"slot-empty.webp":   `.equipment_Slot__empty__`,
	"slot-active.webp":  `.equipment_active__`,
	"paragon-edge.webp": `.d4t-ParagonBoard .d4t-edge{`,
	"mercs.webp":        `:not(.mercenary_empty__`, // chân dung 4 mercenary
	// khung cơ chế riêng của class (Specialization, Enchantments, Book of the Dead, Spirit Hall, Oath)
	"spec-rogue.webp":           `.rogue_RogueBar__`,
	"spec-sorcerer.webp":        `.sorcerer_SorcererBar__`,
	"spec-necromancer.webp":     `.necromancer_NecromancerBar__frames__`,
	"spec-spiritborn.webp":      `.spiritborn_SpiritbornBar__slot__`,
	"spec-spiritborn-menu.webp": `.spiritborn_SpiritbornMenu__skill__`,
	"spec-paladin.webp":         `.paladin_PaladinBar__`,
}

var client = &http.Client{Timeout: 90 * time.Second}

func get(url string) ([]byte, error) {
	req, _ := http.NewRequest("GET", url, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	return io.ReadAll(res.Body)
}

func save(dir, name string, b []byte) {
	os.MkdirAll(dir, 0o755)
	if err := os.WriteFile(filepath.Join(dir, name), b, 0o644); err != nil {
		fmt.Println("  LỖI ghi", name, err)
		return
	}
	fmt.Printf("  %s/%s (%d KB)\n", dir, name, len(b)/1024)
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

func main() {
	force := flag.Bool("force", false, "tải lại dù đã có")
	flag.Parse()

	fetchSet := func(dir string, files map[string]string, base string) {
		for dst, src := range files {
			if !*force && exists(filepath.Join(dir, dst)) {
				continue
			}
			b, err := get(base + src)
			if err != nil {
				fmt.Println("  LỖI", src, err)
				continue
			}
			save(dir, dst, b)
		}
	}
	fmt.Println("Ảnh giao diện…")
	fetchSet("assets/ui", uiFiles, media)
	fmt.Println("Font Diablo…")
	fetchSet("assets/fonts", fontFiles, media)

	// Ảnh base64 trong CSS planner
	need := false
	for dst := range cssEmbeds {
		if *force || !exists(filepath.Join("assets/ui", dst)) {
			need = true
		}
	}
	if need {
		fmt.Println("Ảnh nhúng trong CSS planner…")
		page, err := get("https://maxroll.gg/d4/planner/")
		css := ""
		if err == nil {
			if m := regexp.MustCompile(`/assets/planner-[A-Za-z0-9_-]+\.css`).Find(page); m != nil {
				b, err := get("https://maxroll.gg" + string(m))
				if err == nil {
					css = string(b)
				}
			}
		}
		if css == "" {
			fmt.Println("  Không lấy được CSS planner của maxroll — bỏ qua")
		}
		reB64 := regexp.MustCompile(`data:image/webp;base64,([A-Za-z0-9+/=]+)`)
		for dst, sel := range cssEmbeds {
			// rule đầu tiên có selector này và có ảnh nhúng
			var m []string
			for i, at := 0, 0; m == nil; at = i + 1 {
				j := strings.Index(css[at:], sel)
				if j < 0 {
					break
				}
				i = at + j
				m = reB64.FindStringSubmatch(css[i : i+strings.Index(css[i:], "}")])
			}
			if m == nil {
				fmt.Println("  không có base64 trong", sel)
				continue
			}
			b, err := base64.StdEncoding.DecodeString(m[1])
			if err != nil {
				fmt.Println("  base64 lỗi", dst, err)
				continue
			}
			save("assets/ui", dst, b)
		}
	}

	// Source Sans 3 + Oswald (Google Fonts, OFL) — chỉ subset latin + vietnamese
	gf := map[string]string{
		"SourceSans3": "https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400..700&display=swap",
		"Oswald":      "https://fonts.googleapis.com/css2?family=Oswald:wght@500..700&display=swap",
	}
	for name, url := range gf {
		if !*force && exists(filepath.Join("assets/fonts", name+"-latin.woff2")) {
			continue
		}
		b, err := get(url)
		if err != nil {
			fmt.Println("  LỖI google font", name, err)
			continue
		}
		css := string(b)
		for _, sub := range []string{"vietnamese", "latin"} {
			i := strings.Index(css, "/* "+sub+" */")
			if i < 0 {
				continue
			}
			m := regexp.MustCompile(`url\((https://[^)]+\.woff2)\)`).FindStringSubmatch(css[i:])
			if m == nil {
				continue
			}
			fb, err := get(m[1])
			if err == nil {
				save("assets/fonts", name+"-"+sub+".woff2", fb)
			}
		}
	}
	fmt.Println("Xong.")
}
