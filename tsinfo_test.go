package main

import (
	"bytes"
	"context"
	"testing"
	"time"
)

func mkSec(pid int, sec []byte) []byte {
	c := crcMPEG(sec)
	sec = append(append([]byte(nil), sec...), byte(c>>24), byte(c>>16), byte(c>>8), byte(c))
	p := append([]byte{0x47, 0x40 | byte(pid>>8), byte(pid), 0x10, 0}, sec...)
	return append(p, bytes.Repeat([]byte{0xff}, tsPkt-len(p))...)
}

func data(pid int) []byte {
	return append([]byte{0x47, byte(pid >> 8), byte(pid), 0x10}, bytes.Repeat([]byte{1}, tsPkt-4)...)
}

func TestProbeTS(t *testing.T) {
	pat := mkSec(0, []byte{0, 0xb0, 13, 0, 1, 0xc1, 0, 0, 0, 1, 0xe1, 0x00})
	es := []byte{
		0x1b, 0xe1, 0x01, 0xf0, 0,
		0x06, 0xe1, 0x05, 0xf0, 2, 0x56, 0, // teletexto
		0x0f, 0xe1, 0x02, 0xf0, 6, 0x0a, 4, 'e', 'n', 'g', 0,
		0x06, 0xe1, 0x03, 0xf0, 9, 0x0a, 4, 's', 'p', 'a', 0, 0x6a, 1, 0, // Dolby en castellano
	}
	h := []byte{2, 0xb0, byte(9 + len(es) + 4), 0, 1, 0xc1, 0, 0, 0xe1, 0x01, 0xf0, 0}
	b := append(append(append(pat, mkSec(0x100, append(h, es...))...), data(0x105)...), data(0x101)...)
	in := probeTS(b)
	if in == nil || in.vc != "h264" || in.ac != "ac3" || in.aPID != 0x103 || in.audios != 2 || in.pmt == nil {
		t.Fatalf("pistas mal leídas: %+v", in)
	}
	f := in.only(b)
	if len(f) != 3*tsPkt {
		t.Fatalf("el filtro deja %d paquetes, se esperaban 3", len(f)/tsPkt)
	}
	if o := probeTS(f); o == nil || o.audios != 1 || o.ac != "ac3" || o.vPID != 0x101 {
		t.Fatalf("la PMT reducida no es válida: %+v", o)
	}
	s := tsSection(f, 0x100, 2)
	if crcMPEG(s) != 0 {
		t.Fatal("CRC de la PMT reducida incorrecto")
	}
	if probeTS(b[:tsPkt]) != nil {
		t.Fatal("sin PMT no debe haber resultado")
	}
}

func pcrPkt(pid int, sec float64, n byte, key bool) []byte {
	v := uint64(sec * 90000)
	fl := byte(0x10)
	h := byte(0)
	if key {
		fl |= 0x40
		h = 0x40
	}
	p := []byte{0x47, h | byte(pid>>8), byte(pid), 0x30, 7, fl, byte(v >> 25), byte(v >> 17), byte(v >> 9), byte(v >> 1), byte(v<<7) | 0x7e, 0}
	return append(p, bytes.Repeat([]byte{n}, tsPkt-len(p))...)
}

func TestSplicer(t *testing.T) {
	in := &tsInfo{vPID: 0x101, vc: "h264"}
	var s []byte // un paquete cada 0,1 s; fotograma clave cada segundo
	for i := 0; i < 200; i++ {
		s = append(s, pcrPkt(0x101, 50+float64(i)/10, byte(i), i%10 == 0)...)
	}
	at := func(i int) int { return i * tsPkt }
	// el proveedor repite desde el paquete 60; se había repartido hasta el 100
	sp := &splicer{tail: s[at(92):at(100)], clock: 59.9, info: in}
	var got []byte
	for i := 60; i < 120 && got == nil; i += 3 {
		got = sp.feed(s[at(i):at(i+3)])
	}
	if got == nil || !bytes.Equal(got[:tsPkt], s[at(100):at(101)]) {
		t.Fatal("no sigue justo donde se cortó")
	}
	// hueco: vuelve en el 123 → debe esperar al fotograma clave del 130
	sp = &splicer{tail: s[at(92):at(100)], clock: 59.9, info: in}
	got = nil
	for i := 123; i < 160 && got == nil; i += 3 {
		got = sp.feed(s[at(i):at(i+3)])
	}
	if got == nil || !bytes.Equal(got[:tsPkt], s[at(130):at(131)]) {
		t.Fatal("tras un hueco debe seguir en el siguiente fotograma clave")
	}
}

// Una emisión empieza siempre por las tablas y un fotograma clave, sin las imágenes que dependen de lo anterior.
func TestStarter(t *testing.T) {
	pat := mkSec(0, []byte{0, 0xb0, 13, 0, 1, 0xc1, 0, 0, 0, 1, 0xe1, 0x00})
	es := []byte{0x1b, 0xe1, 0x01, 0xf0, 0, 0x0f, 0xe1, 0x02, 0xf0, 0}
	h := []byte{2, 0xb0, byte(9 + len(es) + 4), 0, 1, 0xc1, 0, 0, 0xe1, 0x01, 0xf0, 0}
	in := probeTS(append(pat, mkSec(0x100, append(h, es...))...))
	pic := func(sec float64, id byte, sps bool) []byte {
		v := uint64(sec * 90000)
		nal := byte(0x41)
		if sps {
			nal = 0x67
		}
		p := []byte{0x47, 0x41, 1, 0x10, 0, 0, 1, 0xe0, 0, 0, 0x80, 0x80, 5, 0x21 | byte(v>>30)<<1, byte(v >> 22), byte(v>>15)<<1 | 1, byte(v >> 7), byte(v<<1) | 1, 0, 0, 1, nal, id}
		return append(p, bytes.Repeat([]byte{0xff}, tsPkt-len(p))...)
	}
	s := newStarter(in)
	if o := s.feed(append(pic(1, 1, false), data(0x102)...)); len(o) != 0 {
		t.Fatal("no debe salir nada antes del fotograma clave")
	}
	o := s.feed(bytes.Join([][]byte{pic(2, 2, true), pic(1.9, 3, false), data(0x101), pic(2.1, 4, false)}, nil))
	if x := probeTS(o); x == nil || x.vPID != 0x101 || x.aPID != 0x102 {
		t.Fatal("faltan las tablas al principio")
	}
	if len(o) != 5*tsPkt || o[2*tsPkt+22] != 2 || o[3*tsPkt+5] != 0x80 || o[4*tsPkt+22] != 4 {
		t.Fatalf("salida inesperada: %d paquetes", len(o)/tsPkt)
	}
}

// A la tele se le envía la conversión de la nube como mucho 30 s por delante de la reproducción, y sin perder nada.
func TestSpoolPace(t *testing.T) {
	a := &App{dir: t.TempDir()}
	var in []byte
	for i := 0; i <= 310; i++ { // 31 s, 100 KB/s
		in = append(in, pcrPkt(0x101, 5+float64(i)/10, 1, false)...)
		for k := 0; k < 55; k++ {
			in = append(in, data(0x101)...)
		}
	}
	for _, pace := range []bool{false, true} {
		var out []byte
		ctx, cancel := context.WithCancel(context.Background())
		t0 := time.Now()
		ok, _ := a.spoolSend(ctx, cancel, bytes.NewReader(in[1000:]), in[:1000], nil, func(b []byte) bool { out = append(out, b...); return true }, pace)
		cancel()
		el := time.Since(t0)
		if !ok || !bytes.Equal(out, in) {
			t.Fatalf("ritmo=%v: contenido alterado (%d de %d bytes)", pace, len(out), len(in))
		}
		if pace && (el < 700*time.Millisecond || el > 3*time.Second) || !pace && el > 600*time.Millisecond {
			t.Fatalf("ritmo=%v: tardó %v", pace, el)
		}
	}
}
