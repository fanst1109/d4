//go:build ignore

// build-mercs.go — sinh data/<gameVersion>/mercenaries.js (4 mercenary, skill, cây passive) từ data của maxroll.
//
// Chạy từ gốc repo:
//
//	go run tools/build-mercs.go [-refresh]
//
// Nguồn: data.min.json + data.enus.json trên CDN maxroll (lưu ở .cache/). Version lấy từ chính file đó, thư mục
// data/<version>/ phải có sẵn (chạy tools/build-data.go trước). Sau đó chạy tools/fetch-icons.go để tải icon.
// Cấu trúc file: xem tools/DATA-SCHEMA.md.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const cdn = "https://assets-ng.maxroll.gg/d4-tools/game/"

type M = map[string]any

func die(msg string) { fmt.Fprintln(os.Stderr, "LỖI:", msg); os.Exit(1) }

func load(name, cache string, refresh bool) M {
	b, err := os.ReadFile(cache)
	if err != nil || refresh {
		fmt.Println("Tải", cdn+name, "…")
		req, _ := http.NewRequest("GET", fmt.Sprintf("%s%s?t=%d", cdn, name, time.Now().Unix()), nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (d4-planner data fetch)")
		res, err := (&http.Client{Timeout: 90 * time.Second}).Do(req)
		if err != nil {
			die(err.Error())
		}
		defer res.Body.Close()
		if res.StatusCode != 200 {
			die(fmt.Sprintf("%s: HTTP %d", name, res.StatusCode))
		}
		if b, err = io.ReadAll(res.Body); err != nil {
			die(err.Error())
		}
		os.MkdirAll(filepath.Dir(cache), 0o755)
		os.WriteFile(cache, b, 0o644)
	}
	var m M
	if err := json.Unmarshal(b, &m); err != nil {
		die(cache + ": " + err.Error())
	}
	return m
}

func obj(v any) M       { m, _ := v.(M); return m }
func arr(v any) []any   { a, _ := v.([]any); return a }
func str(v any) string  { s, _ := v.(string); return s }
func num(v any) float64 { f, _ := v.(float64); return f }

// hash tên của game (payload / buff trong mô tả ghi bằng tên, trong data ghi bằng id)
func hash(s string) float64 {
	var h uint32
	for _, c := range []byte(strings.ToLower(s)) {
		h = h*33 + uint32(c)
	}
	return float64(h)
}

func trim(f float64) string {
	return strconv.FormatFloat(float64(int64(f*100+0.5))/100, 'f', -1, 64)
}

func byID(list []any, id float64) M {
	for _, x := range list {
		if num(obj(x)["id"]) == id {
			return obj(x)
		}
	}
	return nil
}

var (
	reIf    = regexp.MustCompile(`(?s)\{if:[^}]*\}(.*?)\{else\}(.*?)\{/if\}`)
	reTok   = regexp.MustCompile(`\[\{(\w+)[: ]([^}]+)\}\|([^|\]]*)\|\]`)
	reColor = regexp.MustCompile(`\{c_(\w+)\}`)
)

// mô tả → HTML: "[{payload:X}|2?|]" → "[N%]" sát thương vũ khí, "[{dot:X}]" → tổng cả thời gian, buffduration → giây
func render(name, desc string, sk M) string {
	desc = reIf.ReplaceAllString(desc, "$1")
	desc = reTok.ReplaceAllStringFunc(desc, func(t string) string {
		p := reTok.FindStringSubmatch(t)
		id := hash(p[2])
		pct := func(f float64) string { return "[" + trim(f*100) + "%]" }
		switch p[1] {
		case "cooldown":
			return trim(num(sk["cooldown"]))
		case "payload":
			if x := byID(arr(sk["payloads"]), id); x != nil {
				return pct(num(obj(x["damage"])["scalar"]))
			}
		case "dot":
			if x := byID(arr(sk["buffs"]), id); x != nil && x["dot"] != nil {
				return pct(num(obj(obj(x["dot"])["damage"])["scalar"]) * num(x["duration"]))
			}
		case "buffduration":
			if x := byID(arr(sk["buffs"]), id); x != nil {
				return trim(num(x["duration"]))
			}
		}
		fmt.Println("  chưa đọc được", t, "trong", name)
		return "?"
	})
	desc = strings.NewReplacer("{/c}", "</span>", "{u}", "", "{/u}", "", `\[`, "[", `\]`, "]", "\r\n", "<br>", "\n", "<br>").Replace(desc)
	return strings.TrimSpace(reColor.ReplaceAllString(desc, `<span class="c-$1">`))
}

func main() {
	refresh := flag.Bool("refresh", false, "tải lại data maxroll dù đã có trong .cache/")
	flag.Parse()
	d := load("data.min.json", ".cache/maxroll-data.min.json", *refresh)
	l := load("data.enus.json", ".cache/maxroll-data.enus.json", *refresh)
	ver := strings.TrimPrefix(str(d["version"]), "v")
	dir := filepath.Join("data", ver)
	if _, err := os.Stat(filepath.Join(dir, "version.json")); err != nil {
		die("maxroll đang ở version " + ver + " nhưng chưa có " + dir + " — chạy tools/build-data.go trước")
	}

	skills := M{}
	add := func(id string) {
		sk, txt := obj(obj(d["skills"])[id]), obj(obj(l["skills"])[id])
		if sk == nil || txt == nil {
			die("thiếu skill " + id)
		}
		s := M{"name": str(txt["name"]), "icon": arr(sk["icons"])[0], "desc": render(id, str(txt["desc"]), sk)}
		if t := str(sk["primaryTag"]); t != "" {
			s["tag"] = strings.ReplaceAll(strings.TrimPrefix(t, "Skill_"), "_", " ") // "Mercenary Iconic"
		}
		if c := num(sk["cooldown"]); c > 0 {
			s["cooldown"] = c
		}
		skills[id] = s
	}

	list := []M{}
	// thứ tự như maxroll; portrait = vị trí trong ảnh assets/ui/mercs.webp
	for _, m := range []struct {
		id       string
		portrait int
	}{{"MercenaryClass_ShieldBearer", 1}, {"MercenaryClass_BerserkerCrone", 3}, {"MercenaryClass_CursedChild", 0}, {"MercenaryClass_BountyHunter", 2}} {
		mc := obj(obj(d["mercenaries"])[m.id])
		tree := obj(obj(d["skillTrees"])[str(mc["tree"])])
		if mc == nil || tree == nil {
			die("thiếu mercenary " + m.id)
		}
		out := M{"id": m.id, "name": str(obj(obj(l["mercenaries"])[m.id])["name"]), "portrait": m.portrait, "root": str(tree["rootSkill"])}
		add(str(tree["rootSkill"]))
		act := []string{}
		for _, s := range arr(mc["skills"])[:6] {
			act = append(act, str(s))
			add(str(s))
		}
		out["skills"] = act
		nodes := []M{}
		for _, x := range arr(tree["nodes"]) {
			n := obj(x)
			o := M{"id": n["id"], "x": obj(n["pos"])["x"], "y": obj(n["pos"])["y"]}
			if r := num(n["root"]); r > 0 {
				o["root"] = r
			} else {
				rw := obj(obj(d["skillTreeRewards"])[str(n["rewardId"])])
				o["power"], o["group"] = str(rw["power"]), n["group"]
				if num(rw["type"]) == 2 {
					o["passive"] = true
				}
				add(str(rw["power"]))
			}
			nodes = append(nodes, o)
		}
		out["nodes"] = nodes
		conns := []any{}
		for _, x := range arr(tree["connections"]) {
			c := obj(x)
			e := []any{c["node1"], c["node2"]}
			for _, k := range arr(c["corners"]) {
				e = append(e, []any{obj(k)["x"], obj(k)["y"]})
			}
			conns = append(conns, e)
		}
		out["conns"] = conns
		list = append(list, out)
	}

	// điều kiện gọi Reinforcement ngoài skill trên bar (hằng số trong JS của maxroll)
	triggers := []M{
		{"id": "trigger_skill", "name": "Skill Cast", "text": "Cast when the player casts any skill in combat.", "icon": 3062347201},
		{"id": "trigger_injured", "name": "Injured", "text": "Cast when the player becomes Injured.", "icon": 3015758820},
		{"id": "trigger_cc", "name": "Control Impaired", "text": "Cast when the player is hit with a Control Impairing Effect.", "icon": 3760871682},
	}

	var sb strings.Builder
	enc := json.NewEncoder(&sb)
	enc.SetEscapeHTML(false)
	enc.Encode(M{"version": ver, "list": list, "skills": skills, "triggers": triggers})
	js := "// Sinh bởi tools/build-mercs.go từ data maxroll " + ver + " — KHÔNG sửa tay.\nwindow.D4MERCS=" + strings.TrimSpace(sb.String()) + ";\n"
	if err := os.WriteFile(filepath.Join(dir, "mercenaries.js"), []byte(js), 0o644); err != nil {
		die(err.Error())
	}
	flagVersion(ver, dir)
	fmt.Printf("%s: %d mercenary, %d skill, %d KB\n", filepath.Join(dir, "mercenaries.js"), len(list), len(skills), len(js)/1024)
}

// đánh dấu version này có mercenaries.js (js/loader.js đọc data/versions.js)
func flagVersion(ver, dir string) {
	mark := func(path, add string, re *regexp.Regexp) {
		b, err := os.ReadFile(path)
		if err != nil {
			die(err.Error())
		}
		out := re.ReplaceAllString(string(b), "${1}"+add+"${2}")
		if !strings.Contains(out, add) {
			die("không đánh dấu được " + path)
		}
		os.WriteFile(path, []byte(out), 0o644)
	}
	mark(filepath.Join(dir, "version.json"), ",\n  \"mercenaries\": true", regexp.MustCompile(`("classes":\s*\[[^\]]*\])(\s*\})`))
	mark(filepath.Join("data", "versions.js"), `,"mercenaries":true`, regexp.MustCompile(`("id":"`+regexp.QuoteMeta(ver)+`"[^}]*"classes":\[[^\]]*\])(\})`))
}
