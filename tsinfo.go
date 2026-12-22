package main

import (
	"bytes"
	"math"
)

// Lectura mínima de MPEG-TS: qué pistas lleva un canal (PAT/PMT), reloj (PCR) y filtrado de pistas.
// Con esto el servidor sabe desde el primer instante si el aparato podrá reproducir el canal o hay que convertir algo,
// en vez de descubrirlo a base de intentos fallidos en el reproductor.

const tsPkt = 188

type tsInfo struct {
	pmtPID, pcrPID int
	vPID, aPID     int
	vc, ac         string // h264, hevc, mpeg2 | aac, latm, ac3, eac3, mp2 ("" si no hay)
	audios         int
	tables         []byte // paquetes PAT y PMT originales, para empezar con ellos cualquier emisión
	pmt            []byte // sección PMT solo con el vídeo y el audio elegidos (nil si no cabe en un paquete)
}

func pktPID(p []byte) int { return int(p[1]&0x1f)<<8 | int(p[2]) }

func pktPayload(p []byte) []byte {
	i := 4
	if p[3]&0x20 != 0 {
		i += 1 + int(p[4])
	}
	if p[3]&0x10 == 0 || i >= tsPkt {
		return nil
	}
	return p[i:tsPkt]
}

// tsSection reúne la primera sección completa con ese table_id que haya en el PID.
func tsSection(b []byte, pid int, table byte) []byte {
	var sec []byte
	on := false
	for ; len(b) >= tsPkt; b = b[tsPkt:] {
		if b[0] != 0x47 {
			return nil
		}
		if pktPID(b) != pid {
			continue
		}
		pl := pktPayload(b[:tsPkt])
		if len(pl) == 0 {
			continue
		}
		if b[1]&0x40 != 0 {
			o := 1 + int(pl[0])
			if o >= len(pl) || pl[o] != table {
				on = false
				continue
			}
			sec, on = append([]byte(nil), pl[o:]...), true
		} else if on {
			sec = append(sec, pl...)
		}
		if on && len(sec) >= 3 {
			if n := 3 + (int(sec[1]&0x0f)<<8 | int(sec[2])); len(sec) >= n {
				return sec[:n]
			}
		}
	}
	return nil
}

func hasDesc(d []byte, tag byte) []byte {
	for len(d) >= 2 && len(d) >= 2+int(d[1]) {
		if d[0] == tag {
			return d[2 : 2+int(d[1])]
		}
		d = d[2+int(d[1]):]
	}
	return nil
}

// probeTS devuelve las pistas del primer programa, o nil si aún no han llegado las tablas.
func probeTS(b []byte) *tsInfo {
	pat := tsSection(b, 0, 0x00)
	if len(pat) < 12 {
		return nil
	}
	in := &tsInfo{pmtPID: -1, vPID: -1, aPID: -1}
	for e := pat[8 : len(pat)-4]; len(e) >= 4; e = e[4:] {
		if e[0] != 0 || e[1] != 0 {
			in.pmtPID = int(e[2]&0x1f)<<8 | int(e[3])
			break
		}
	}
	if in.pmtPID < 0 {
		return nil
	}
	s := tsSection(b, in.pmtPID, 0x02)
	if len(s) < 16 {
		return nil
	}
	in.pcrPID = int(s[8]&0x1f)<<8 | int(s[9])
	i, end := 12+(int(s[10]&0x0f)<<8|int(s[11])), len(s)-4
	var vEnt, aEnt []byte
	best := 0
	for i+5 <= end {
		n := 5 + (int(s[i+3]&0x0f)<<8 | int(s[i+4]))
		if i+n > end {
			break
		}
		ent, d := s[i:i+n], s[i+5:i+n]
		typ, pid := s[i], int(s[i+1]&0x1f)<<8|int(s[i+2])
		i += n
		vc, ac := "", ""
		switch typ {
		case 0x01, 0x02:
			vc = "mpeg2"
		case 0x1b:
			vc = "h264"
		case 0x24:
			vc = "hevc"
		case 0x03, 0x04:
			ac = "mp2"
		case 0x0f:
			ac = "aac"
		case 0x11:
			ac = "latm"
		case 0x81:
			ac = "ac3"
		case 0x87:
			ac = "eac3"
		case 0x06: // datos privados: en DVB el audio Dolby va aquí con su descriptor
			if hasDesc(d, 0x7a) != nil {
				ac = "eac3"
			} else if hasDesc(d, 0x6a) != nil {
				ac = "ac3"
			}
		}
		if vc != "" && in.vPID < 0 {
			in.vPID, in.vc, vEnt = pid, vc, ent
		}
		if ac != "" {
			in.audios++
			sc := 1
			if l := hasDesc(d, 0x0a); len(l) >= 4 {
				if string(l[:3]) == "spa" {
					sc = 2 // castellano por defecto
				}
				if l[3] == 3 {
					sc = -1 // audiodescripción
				}
			}
			if in.aPID < 0 || sc > best {
				in.aPID, in.ac, aEnt, best = pid, ac, ent, sc
			}
		}
	}
	in.tables = append(secPkts(0, pat), secPkts(in.pmtPID, s)...)
	// PMT reducida a las dos pistas elegidas
	p := append([]byte(nil), s[:12]...)
	p[10], p[11] = 0xf0, 0
	p = append(append(p, vEnt...), aEnt...)
	if n := len(p) - 3 + 4; len(p)+4 <= tsPkt-5 {
		p[1], p[2] = 0xb0|byte(n>>8), byte(n)
		c := crcMPEG(p)
		in.pmt = append(p, byte(c>>24), byte(c>>16), byte(c>>8), byte(c))
	}
	return in
}

// secPkts empaqueta una sección en paquetes TS.
func secPkts(pid int, sec []byte) []byte {
	var out []byte
	b := append([]byte{0}, sec...)
	for i := byte(0); len(b) > 0; i++ {
		h := byte(pid >> 8)
		if i == 0 {
			h |= 0x40
		}
		n := min(len(b), tsPkt-4)
		out = append(append(out, 0x47, h, byte(pid), 0x10|i&0x0f), b[:n]...)
		out = append(out, bytes.Repeat([]byte{0xff}, tsPkt-4-n)...)
		b = b[n:]
	}
	return out
}

func crcMPEG(b []byte) uint32 {
	c := uint32(0xffffffff)
	for _, x := range b {
		c ^= uint32(x) << 24
		for k := 0; k < 8; k++ {
			if c&0x80000000 != 0 {
				c = c<<1 ^ 0x04c11db7
			} else {
				c <<= 1
			}
		}
	}
	return c
}

// only deja solo el vídeo y el audio elegidos: sin subtítulos, teletexto ni otros audios, ffmpeg reconoce el canal en
// décimas en vez de esperar a pistas de las que casi nunca llegan datos. b debe ir en múltiplos de 188 bytes.
func (in *tsInfo) only(b []byte) []byte {
	if in == nil || in.pmt == nil || in.vPID < 0 {
		return b
	}
	out := make([]byte, 0, len(b))
	for ; len(b) >= tsPkt; b = b[tsPkt:] {
		p := b[:tsPkt]
		switch pid := pktPID(p); {
		case p[0] != 0x47, pid == 0, pid == in.vPID, pid == in.aPID, pid == in.pcrPID:
			out = append(out, p...)
		case pid == in.pmtPID && p[1]&0x40 != 0:
			n := len(out)
			out = append(out, p[0], p[1], p[2], 0x10|p[3]&0x0f, 0)
			out = append(out, in.pmt...)
			out = append(out, bytes.Repeat([]byte{0xff}, n+tsPkt-len(out))...)
		}
	}
	return out
}

// pktPCR: reloj del paquete en segundos (-1 si no lleva).
func pktPCR(p []byte) float64 {
	if p[0] != 0x47 || p[3]&0x20 == 0 || p[4] < 7 || p[5]&0x10 == 0 {
		return -1
	}
	v := uint64(p[6])<<25 | uint64(p[7])<<17 | uint64(p[8])<<9 | uint64(p[9])<<1 | uint64(p[10])>>7
	return float64(v) / 90000
}

// lastPCR: último reloj que aparece en el trozo (-1 si no hay).
func lastPCR(b []byte) float64 {
	for i := len(b)/tsPkt - 1; i >= 0; i-- {
		if t := pktPCR(b[i*tsPkt : (i+1)*tsPkt]); t >= 0 {
			return t
		}
	}
	return -1
}

// splicer une la emisión tras una reconexión. El proveedor suele repetir los últimos segundos: si reaparece lo último que se
// repartió, se sigue exactamente desde ahí y no se nota nada. Si no (hay un hueco), se espera al siguiente fotograma clave:
// seguir a mitad de imagen hace que algunos navegadores den el vídeo por roto.
type splicer struct {
	tail  []byte
	clock float64
	info  *tsInfo
	pend  []byte
	from  int // hasta dónde se ha buscado ya
	how   string
}

const (
	spliceTail = 8 * tsPkt
	spliceMax  = 24 << 20
	spliceKey  = "desde el siguiente fotograma clave"
)

// feed acumula lo recibido y devuelve lo que hay que repartir, o nil si aún no se sabe por dónde seguir.
func (s *splicer) feed(b []byte) []byte {
	s.pend = append(s.pend, b...)
	if len(s.tail) == spliceTail {
		if i := bytes.Index(s.pend[s.from:], s.tail); i >= 0 {
			if i += s.from + spliceTail; i < len(s.pend) {
				s.how = "sin pérdida"
				return s.pend[i:]
			}
			return nil
		}
		s.from = max(0, len(s.pend)-spliceTail+1)
	}
	first, last := -1.0, lastPCR(s.pend)
	for i := 0; i+tsPkt <= len(s.pend) && first < 0; i += tsPkt {
		first = pktPCR(s.pend[i : i+tsPkt])
	}
	if first < 0 {
		if len(s.pend) > spliceMax {
			s.how = "sin reloj"
			return s.pend
		}
		return nil
	}
	restarted := math.Abs(first-s.clock) > 120 // otro reloj: la emisión se ha reiniciado
	if !restarted && last < s.clock+1 {
		return nil // todavía es material ya repartido
	}
	t := first
	for i := 0; i+tsPkt <= len(s.pend); i += tsPkt {
		p := s.pend[i : i+tsPkt]
		if c := pktPCR(p); c >= 0 {
			t = c
		}
		if (restarted || t > s.clock) && s.info.keyStart(p) {
			s.how = spliceKey
			return s.pend[i:]
		}
	}
	if last-math.Max(s.clock, first) > 6 || len(s.pend) > spliceMax || restarted && last-first > 6 {
		s.how = "sin fotograma clave reconocible"
		return s.pend
	}
	return nil
}

// keyStart: el paquete inicia una imagen desde la que se puede empezar a decodificar.
func (in *tsInfo) keyStart(p []byte) bool {
	if in == nil || in.vPID < 0 || pktPID(p) != in.vPID || p[1]&0x40 == 0 {
		return false
	}
	if p[3]&0x20 != 0 && p[4] > 0 && p[5]&0x40 != 0 {
		return true
	}
	for b := pktPayload(p); ; {
		i := bytes.Index(b, []byte{0, 0, 1})
		if i < 0 || i+3 >= len(b) {
			return false
		}
		n := b[i+3]
		switch in.vc {
		case "h264":
			if n&0x9f == 7 { // SPS
				return true
			}
		case "hevc":
			if n>>1 == 32 || n>>1 == 33 { // VPS, SPS
				return true
			}
		case "mpeg2":
			if n == 0xb3 { // cabecera de secuencia
				return true
			}
		}
		b = b[i+3:]
	}
}

// lastStart: posición del último paquete que empieza una imagen de ese PID (-1 si no hay).
func lastStart(b []byte, pid int) int {
	for i := len(b)/tsPkt - 1; i >= 0; i-- {
		if p := b[i*tsPkt:]; p[1]&0x40 != 0 && pktPID(p) == pid {
			return i * tsPkt
		}
	}
	return -1
}

// starter hace que una emisión empiece en un punto limpio: descarta todo hasta un fotograma clave y, después, las imágenes que se
// ven antes que él (dependen de otras que no se tienen: algunos navegadores dan por roto el vídeo al encontrarlas).
type starter struct {
	in     *tsInfo
	done   bool
	key    float64 // instante del fotograma clave (-1: aún no ha llegado)
	n, sz  int
	inDrop bool
	cc     int // número del último paquete de vídeo quitado (-1: no hay salto que avisar)
}

func newStarter(in *tsInfo) *starter {
	return &starter{in: in, key: -1, cc: -1, done: in == nil || in.vPID < 0}
}

// pesPTS: instante de la imagen que empieza en el paquete (-1 si no lo lleva).
func pesPTS(p []byte) float64 {
	b := pktPayload(p)
	if len(b) < 14 || b[0] != 0 || b[1] != 0 || b[2] != 1 || b[7]&0x80 == 0 {
		return -1
	}
	v := uint64(b[9]>>1&7)<<30 | uint64(b[10])<<22 | uint64(b[11]>>1)<<15 | uint64(b[12])<<7 | uint64(b[13]>>1)
	return float64(v) / 90000
}

func (s *starter) feed(b []byte) []byte {
	if s.done {
		return b
	}
	out := make([]byte, 0, len(b))
	for i := 0; i+tsPkt <= len(b); i += tsPkt {
		p := b[i : i+tsPkt]
		pid := pktPID(p)
		if s.key < 0 {
			if s.sz += tsPkt; s.sz > 12<<20 { // canal sin fotogramas clave reconocibles: se envía tal cual
				s.done = true
				return append(append(out, s.in.tables...), b[i:]...)
			}
			if !s.in.keyStart(p) {
				continue
			}
			out = append(out, s.in.tables...) // sin ellas delante, el reproductor desecharía este fotograma
			if s.key = pesPTS(p); s.key < 0 {
				s.done = true
				return append(out, b[i:]...)
			}
		} else if pid == s.in.vPID && p[1]&0x40 != 0 {
			t := pesPTS(p)
			s.inDrop = t >= 0 && t < s.key && s.key-t < 2
			if s.cc >= 0 && !s.inDrop {
				// el salto de numeración es a propósito: sin este aviso ffmpeg daría por dañado (y tiraría) el fotograma clave
				out = append(out, 0x47, byte(pid>>8), byte(pid), 0x20|byte(s.cc), tsPkt-5, 0x80)
				out = append(out, bytes.Repeat([]byte{0xff}, tsPkt-6)...)
				s.cc = -1
			}
			if s.n++; s.n > 16 && !s.inDrop {
				s.done = true
				return append(out, b[i:]...)
			}
		}
		if s.inDrop && pid == s.in.vPID {
			s.cc = int(p[3] & 0x0f)
			continue
		}
		out = append(out, p...)
	}
	return out
}
