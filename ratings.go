package main

// Valoraciones para ordenar las bibliotecas. Con clave de TMDB se consultan en segundo plano (nota y número de votos) y se
// guardan en ratings.json. Mientras no hay dato de TMDB, en las series de la nube se usa la nota que da el proveedor.

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

type rate struct {
	V  float64 `json:"v,omitempty"` // nota media (0: TMDB no lo tiene o nadie ha votado)
	N  int     `json:"n,omitempty"` // votos
	At int64   `json:"t"`
}

type rateJob struct {
	key, kind, title string
	year             int
}

var rates struct {
	mu      sync.Mutex
	once    sync.Once
	m       map[string]rate
	queue   []rateJob
	queued  map[string]bool
	running bool
	retry   time.Time // tras varios fallos seguidos no se vuelve a intentar hasta esta hora
}

const rateDays = 30 // una nota guardada se renueva pasado este tiempo

var (
	reParYear = regexp.MustCompile(`[(\[]\s*((?:19|20)\d{2})\s*[)\]]`)
	reParTag  = regexp.MustCompile(`[(\[]\s*(?:[A-Z]{2,4}|4K|(?i:latino|castellano|vose?|multi|dual|sub))\s*[)\]]`)
)

// metaTitle quita lo que los proveedores añaden al título: «Desaparecido (2025) (ES)», «Dark - (2017)», «Delirio mortal (LQ) (2026)».
func metaTitle(s string, year int) (string, int) {
	if m := reParYear.FindStringSubmatch(s); m != nil && year == 0 {
		year = yearOf(m[1])
	}
	t := reParTag.ReplaceAllString(reParYear.ReplaceAllString(s, " "), " ")
	t = strings.Trim(strings.Join(strings.Fields(t), " "), " -–—|:")
	if t == "" {
		t = strings.TrimSpace(s)
	}
	return t, year
}

// weighted: nota para ordenar. Con pocos votos se acerca a la media general; si no, un 10 de dos personas iría el primero.
func weighted(v float64, n int) float64 {
	const m, avg = 50, 6.5
	return math.Round((v*float64(n)+m*avg)/float64(n+m)*1000) / 1000
}

// rateCards pone la nota a las tarjetas y encarga las que falten. Devuelve cuántas quedan por consultar en TMDB.
func (a *App) rateCards(cards []Card) (left int) {
	hasKey := a.tmdbKey() != ""
	now := time.Now()
	rates.mu.Lock()
	defer rates.mu.Unlock()
	a.ratesLoadLocked()
	for i := range cards {
		c := &cards[i]
		kind := "movie"
		if c.T != "m" {
			kind = "tv"
		}
		title, year := metaTitle(c.Ti, c.Y)
		key := metaKey(kind, title, year)
		r, ok := rates.m[key]
		switch {
		case r.V > 0:
			c.R, c.RW = r.V, weighted(r.V, r.N)
		case c.R >= 10: // el proveedor no dice cuántos han votado; un 10 siempre es de muy pocos: detrás de los demás
			c.RW = 0.01
		default:
			c.RW = c.R
		}
		if !hasKey || title == "" || ok && now.Unix()-r.At < rateDays*86400 {
			continue
		}
		if now.Before(rates.retry) {
			continue
		}
		if !ok {
			left++
		}
		if !rates.queued[key] {
			rates.queued[key] = true
			rates.queue = append(rates.queue, rateJob{key, kind, title, year})
		}
	}
	if len(rates.queue) > 0 && !rates.running {
		rates.running = true
		go a.rateLoop()
	}
	return left
}

func (a *App) ratesLoadLocked() {
	rates.once.Do(func() {
		rates.m, rates.queued = map[string]rate{}, map[string]bool{}
		a.load("ratings.json", &rates.m)
		if rates.m == nil {
			rates.m = map[string]rate{}
		}
	})
}

// rateLoop consulta las notas pendientes de una en una y sin prisa (unas 6 por segundo, muy por debajo del límite de TMDB).
func (a *App) rateLoop() {
	fails, done := 0, 0
	for {
		rates.mu.Lock()
		if len(rates.queue) == 0 || fails >= 5 {
			if fails >= 5 {
				log.Printf("valoraciones: TMDB no responde; se reintenta más tarde (%d pendientes)", len(rates.queue))
				rates.retry = time.Now().Add(15 * time.Minute)
				rates.queue, rates.queued = nil, map[string]bool{}
			}
			rates.running = false
			b, _ := json.Marshal(rates.m)
			rates.mu.Unlock()
			a.writeFile("ratings.json", b)
			if done > 0 {
				log.Printf("valoraciones: %d títulos consultados en TMDB", done)
			}
			return
		}
		j := rates.queue[0]
		rates.queue = rates.queue[1:]
		rates.mu.Unlock()

		v, n, err := 0.0, 0, error(nil)
		if k := a.tmdbKey(); k != "" {
			v, n, err = tmdbRate(k, j)
		} else {
			err = fmt.Errorf("sin clave")
		}
		var save []byte
		rates.mu.Lock()
		delete(rates.queued, j.key)
		if err != nil {
			fails++
		} else {
			fails = 0
			done++
			rates.m[j.key] = rate{V: v, N: n, At: time.Now().Unix()}
			if done%200 == 0 {
				save, _ = json.Marshal(rates.m)
			}
		}
		rates.mu.Unlock()
		if save != nil {
			a.writeFile("ratings.json", save)
		}
		time.Sleep(150 * time.Millisecond)
	}
}

type tmdbHit struct {
	Title  string  `json:"title"`
	Name   string  `json:"name"`
	OTitle string  `json:"original_title"`
	OName  string  `json:"original_name"`
	Vote   float64 `json:"vote_average"`
	Count  int     `json:"vote_count"`
}

// bestHit: el resultado con el mismo título; si no hay ninguno, el primero (TMDB los ordena por relevancia).
func bestHit(l []tmdbHit, title string) *tmdbHit {
	for i := range l {
		for _, t := range []string{l[i].Title, l[i].Name, l[i].OTitle, l[i].OName} {
			if t != "" && strings.EqualFold(strings.TrimSpace(t), title) {
				return &l[i]
			}
		}
	}
	if len(l) > 0 {
		return &l[0]
	}
	return nil
}

func tmdbRate(key string, j rateJob) (float64, int, error) {
	for _, y := range []int{j.year, 0} {
		q := url.Values{"query": {j.title}, "include_adult": {"false"}}
		if y > 0 {
			f := "year"
			if j.kind == "tv" {
				f = "first_air_date_year"
			}
			q.Set(f, fmt.Sprint(y))
		}
		u, h := tmdbURL(key, "/search/"+j.kind, q)
		var r struct {
			Results []tmdbHit `json:"results"`
		}
		if err := getJSON(u, h, &r); err != nil {
			return 0, 0, err
		}
		if b := bestHit(r.Results, j.title); b != nil {
			if b.Count == 0 {
				return 0, 0, nil
			}
			return math.Round(b.Vote*10) / 10, b.Count, nil
		}
		if y == 0 {
			break
		}
	}
	return 0, 0, nil
}
