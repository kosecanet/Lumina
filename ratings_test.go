package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestMetaTitle(t *testing.T) {
	for in, want := range map[string]struct {
		t string
		y int
	}{
		"Desaparecido (2025) (ES)":           {"Desaparecido", 2025},
		"Dark - (2017)":                      {"Dark", 2017},
		"Delirio mortal (LQ) (2026)":         {"Delirio mortal", 2026},
		"Cyberpunk: Edgerunners (2022) (JP)": {"Cyberpunk: Edgerunners", 2022},
		"Doctor Climax":                      {"Doctor Climax", 0},
		"1923":                               {"1923", 0},
		"(2019)":                             {"(2019)", 2019},
	} {
		if g, y := metaTitle(in, 0); g != want.t || y != want.y {
			t.Errorf("%q → %q, %d", in, g, y)
		}
	}
	if weighted(10, 2) >= weighted(8.4, 3000) {
		t.Error("un 10 con dos votos no debe superar a un 8,4 con miles")
	}
}

func TestRateCards(t *testing.T) {
	a := &App{dir: t.TempDir()}
	cs := []Card{{T: "s", Ti: "A", R: 7.5}, {T: "s", Ti: "B", R: 10}, {T: "s", Ti: "C"}}
	if left := a.rateCards(cs); left != 0 {
		t.Fatalf("sin clave no se consulta nada: %d", left)
	}
	if !(cs[0].RW > cs[1].RW && cs[1].RW > cs[2].RW) {
		t.Fatalf("orden inesperado: %+v", cs)
	}
}

func TestRateLoop(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/search/tv" || r.URL.Query().Get("query") != "Dark" {
			_, _ = w.Write([]byte(`{"results":[]}`))
			return
		}
		_, _ = w.Write([]byte(`{"results":[{"name":"Dark Matter","vote_average":7,"vote_count":9},{"name":"Dark","vote_average":8.42,"vote_count":7000}]}`))
	}))
	defer srv.Close()
	old := tmdbBase
	tmdbBase = srv.URL
	defer func() { tmdbBase = old }()
	a := &App{dir: t.TempDir()}
	a.cfg.TMDBKey = "x"
	cs := []Card{{T: "s", Ti: "Dark - (2017)"}, {T: "s", Ti: "No existe (2020)", R: 6}}
	if left := a.rateCards(cs); left != 2 {
		t.Fatalf("pendientes: %d", left)
	}
	for i := 0; i < 60 && a.rateCards(cs) > 0; i++ {
		time.Sleep(50 * time.Millisecond)
	}
	if cs[0].R != 8.4 || cs[1].R != 6 || a.rateCards(cs) != 0 {
		t.Fatalf("notas: %+v", cs)
	}
	for i := 0; i < 60; i++ { // que termine antes de borrar la carpeta temporal
		rates.mu.Lock()
		run := rates.running
		rates.mu.Unlock()
		if !run {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	time.Sleep(50 * time.Millisecond)
}
