//go:build ignore

// fetch-icons.go — tải icon game cho planner.
//
// Chạy từ gốc repo:
//
//	go run tools/fetch-icons.go [-class rogue] [-workers 4]
//
// Các bước:
//  1. Tải file data của maxroll (.cache/maxroll-data.min.json) nếu chưa có.
//     File này chỉ dùng để bổ sung hash icon cho unique mà datamine thiếu
//     (tools/build-data.go tự đọc nếu file tồn tại → chạy lại build-data sau bước này).
//  2. Đọc data/<class>.js (và mercenaries.js nếu có), gom mọi hash icon (skill, aspect, unique, node paragon, glyph).
//  3. Tải <hash>.webp còn thiếu từ CDN vào assets/icons/ (đã có thì bỏ qua).
//  4. Ghi assets/icons/manifest.js = danh sách hash đang có, để UI chỉ tải icon có thật.
//
// Lưu ý: icon là hình của Blizzard, lấy qua CDN của maxroll. Repo public thì cân nhắc
// trước khi commit thư mục assets/icons/.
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
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	cdnIcon = "https://assets-ng.maxroll.gg/d4-tools/images/webp/%d.webp"
	// URL trần bị CDN cache bản cũ (3.2.1) → gắn query ?t=<unix> mỗi lần tải để lấy bản mới nhất
	cdnData  = "https://assets-ng.maxroll.gg/d4-tools/game/data.min.json"
	dataFile = ".cache/maxroll-data.min.json"
	iconDir  = "assets/icons"
)

var client = &http.Client{Timeout: 60 * time.Second}

func get(url string) ([]byte, int, error) {
	req, _ := http.NewRequest("GET", url, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (d4-planner icon fetch)")
	res, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer res.Body.Close()
	b, err := io.ReadAll(res.Body)
	return b, res.StatusCode, err
}

func die(msg string) { fmt.Fprintln(os.Stderr, "LỖI:", msg); os.Exit(1) }

// Gom mọi giá trị "icon": <số> trong JSON (không phụ thuộc schema)
func collect(v any, out map[uint32]bool) {
	switch t := v.(type) {
	case map[string]any:
		for k, x := range t {
			if k == "icon" || k == "frame" {
				if f, ok := x.(float64); ok && f > 0 {
					out[uint32(f)] = true
				}
			}
			collect(x, out)
		}
	case []any:
		for _, x := range t {
			collect(x, out)
		}
	}
}

func main() {
	cls := flag.String("class", "rogue", "class (đọc data/<version>/<class>.js)")
	ver := flag.String("data", "", "version data (thư mục trong data/); trống = bản mặc định trong data/versions.js")
	workers := flag.Int("workers", 4, "số request song song")
	refresh := flag.Bool("refresh-data", false, "tải lại maxroll data dù đã có")
	flag.Parse()

	// 1. maxroll data (bổ sung hash icon unique)
	if _, err := os.Stat(dataFile); err != nil || *refresh {
		fmt.Println("Tải", cdnData, "…")
		b, code, err := get(fmt.Sprintf("%s?t=%d", cdnData, time.Now().Unix()))
		if err != nil || code != 200 {
			fmt.Fprintf(os.Stderr, "Không tải được maxroll data (%v, HTTP %d) — bỏ qua bước bổ sung\n", err, code)
		} else {
			os.MkdirAll(filepath.Dir(dataFile), 0o755)
			os.WriteFile(dataFile, b, 0o644)
			fmt.Printf("  → %s (%d KB). Chạy lại `go run tools/build-data.go` để bổ sung icon unique.\n", dataFile, len(b)/1024)
		}
	}

	// 2. đọc data/<version>/<class>.js
	if *ver == "" {
		*ver = defaultDataVersion()
	}
	dataPath := filepath.Join("data", *ver, *cls+".js")
	raw, err := os.ReadFile(dataPath)
	if err != nil {
		die("không đọc được " + dataPath + " — chạy tools/build-data.go trước")
	}
	s := string(raw)
	i := strings.Index(s, "="+"{")
	if j := strings.Index(s, "."+*cls+"="); j >= 0 {
		i = j + len(*cls) + 2
	} else if i >= 0 {
		i++
	}
	js := strings.TrimRight(strings.TrimSpace(s[i:]), ";")
	var data any
	if err := json.Unmarshal([]byte(js), &data); err != nil {
		die("parse data lỗi: " + err.Error())
	}
	want := map[uint32]bool{}
	collect(data, want)
	// mercenary (tools/build-mercs.go), dùng chung cho mọi class
	if raw, err := os.ReadFile(filepath.Join("data", *ver, "mercenaries.js")); err == nil {
		var mercs any
		t := string(raw)
		if err := json.Unmarshal([]byte(strings.TrimRight(strings.TrimSpace(t[strings.Index(t, "={")+1:]), ";")), &mercs); err != nil {
			die("parse mercenaries.js lỗi: " + err.Error())
		}
		collect(mercs, want)
	}

	// 3. tải icon còn thiếu
	os.MkdirAll(iconDir, 0o755)
	var todo []uint32
	for h := range want {
		if _, err := os.Stat(filepath.Join(iconDir, fmt.Sprintf("%d.webp", h))); err != nil {
			todo = append(todo, h)
		}
	}
	sort.Slice(todo, func(a, b int) bool { return todo[a] < todo[b] })
	fmt.Printf("Icon cần: %d, đã có: %d, sẽ tải: %d\n", len(want), len(want)-len(todo), len(todo))

	var mu sync.Mutex
	var fail []string
	ch := make(chan uint32)
	var wg sync.WaitGroup
	done := 0
	for w := 0; w < *workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for h := range ch {
				b, code, err := get(fmt.Sprintf(cdnIcon, h))
				mu.Lock()
				done++
				if err != nil || code != 200 || len(b) == 0 {
					fail = append(fail, fmt.Sprintf("%d (HTTP %d %v)", h, code, err))
				} else {
					os.WriteFile(filepath.Join(iconDir, fmt.Sprintf("%d.webp", h)), b, 0o644)
				}
				if done%50 == 0 {
					fmt.Printf("  %d/%d\n", done, len(todo))
				}
				mu.Unlock()
				time.Sleep(50 * time.Millisecond) // nhẹ tay với CDN
			}
		}()
	}
	for _, h := range todo {
		ch <- h
	}
	close(ch)
	wg.Wait()
	if len(fail) > 0 {
		fmt.Printf("Không tải được %d icon: %s\n", len(fail), strings.Join(fail[:min(len(fail), 10)], ", "))
	}

	// 4. manifest = mọi file .webp đang có
	files, _ := filepath.Glob(filepath.Join(iconDir, "*.webp"))
	var have []string
	for _, f := range files {
		have = append(have, `"`+strings.TrimSuffix(filepath.Base(f), ".webp")+`"`)
	}
	sort.Strings(have)
	manifest := "/* Sinh bởi tools/fetch-icons.go — KHÔNG sửa tay.\n * Danh sách icon có trong assets/icons/ (<hash>.webp). UI chỉ tải icon có trong danh sách. */\n" +
		"window.D4ICONS = [" + strings.Join(have, ",") + "];\n"
	if err := os.WriteFile(filepath.Join(iconDir, "manifest.js"), []byte(manifest), 0o644); err != nil {
		die(err.Error())
	}
	fmt.Printf("manifest.js: %d icon\n", len(have))
}

// defaultDataVersion: "default" trong data/versions.js (do tools/build-data.go sinh)
func defaultDataVersion() string {
	raw, err := os.ReadFile(filepath.Join("data", "versions.js"))
	if err != nil {
		die("không đọc được data/versions.js — chạy tools/build-data.go trước")
	}
	m := regexp.MustCompile(`"default":"([^"]+)"`).FindStringSubmatch(string(raw))
	if m == nil {
		die("data/versions.js không có default")
	}
	return m[1]
}
