package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestWatchdogDetectaBloqueo(t *testing.T) {
	dir := t.TempDir()
	a, err := NewApp(dir, "x")
	if err != nil {
		t.Fatal(err)
	}
	oldE, oldL, oldX := wdEvery, wdLimit, wdExit
	defer func() { wdEvery, wdLimit, wdExit = oldE, oldL, oldX }()
	wdEvery, wdLimit = 20*time.Millisecond, 300*time.Millisecond
	code := make(chan int, 1)
	wdExit = func(c int) { code <- c }

	a.hub.mu.Lock() // simula un bloqueo
	defer a.hub.mu.Unlock()
	go a.watchdog()
	select {
	case c := <-code:
		if c != 2 {
			t.Fatalf("código de salida %d", c)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("el vigilante no detectó el bloqueo")
	}
	m, _ := filepath.Glob(filepath.Join(dir, "bloqueo-*.txt"))
	if len(m) != 1 {
		t.Fatalf("traza no guardada: %v", m)
	}
	b, _ := os.ReadFile(m[0])
	if !strings.Contains(string(b), "hub.mu") || !strings.Contains(string(b), "goroutine") {
		t.Fatalf("traza incompleta: %.200s", b)
	}
}
