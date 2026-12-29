// Descompresores en memoria para lo que Node no trae: BZIP2, LZMA, LZMA2, XZ y 7z.
// Escritos para IA Stack a partir de los formatos publicados. Todos cortan en `tope`
// bytes: un archivo chico no puede llenar la memoria.
import { crc32, inflateRawSync, zstdDecompressSync } from 'node:zlib';

const error = (m) => new Error(m);
const EXPANDE = 'se expande más allá del límite';

// ---- BZIP2
const PI = Buffer.from('314159265359', 'hex');
const RAIZ_PI = Buffer.from('177245385090', 'hex');

export function bunzip2(b, tope) {
  let bit = 0;
  const leer = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++, bit++) {
      if (bit >> 3 >= b.length) throw error('BZIP2 cortado');
      v = v * 2 + ((b[bit >> 3] >> (7 - (bit & 7))) & 1);
    }
    return v;
  };
  const partes = [];
  let total = 0;
  while ((bit >> 3) + 4 <= b.length && b.toString('latin1', bit >> 3, (bit >> 3) + 3) === 'BZh') {
    bit += 24;
    const maximo = (leer(8) - 48) * 100000;
    for (;;) {
      const marca = leer(48);
      if (marca === RAIZ_PI.readUIntBE(0, 6)) { leer(32); bit = Math.ceil(bit / 8) * 8; break; }
      if (marca !== PI.readUIntBE(0, 6)) throw error('BZIP2 dañado');
      const bloque = bloqueBzip2(leer, maximo, tope - total);
      total += bloque.length;
      partes.push(bloque);
    }
  }
  return Buffer.concat(partes);
}

function bloqueBzip2(leer, maximo, tope) {
  leer(32);
  if (leer(1)) throw error('BZIP2 de una versión vieja');
  const origen = leer(24);
  const grupos16 = leer(16);
  const simbolos = [];
  for (let i = 0; i < 16; i++) if ((grupos16 >> (15 - i)) & 1) { const m = leer(16); for (let j = 0; j < 16; j++) if ((m >> (15 - j)) & 1) simbolos.push(i * 16 + j); }
  const tablas = leer(3);
  const cuantos = leer(15);
  const orden = Array.from({ length: tablas }, (_, i) => i);
  const selectores = [];
  for (let i = 0; i < cuantos; i++) { let j = 0; while (leer(1)) j++; if (j >= tablas) throw error('BZIP2 dañado'); orden.unshift(...orden.splice(j, 1)); selectores.push(orden[0]); }
  selectores.push(tablas); // tabla vacía: si faltan selectores, ningún código coincide
  const alfabeto = simbolos.length + 2;
  const huffman = orden.map(() => {
    let largo = leer(5);
    const largos = Array.from({ length: alfabeto }, () => { while (leer(1)) largo += leer(1) ? -1 : 1; return largo; });
    const t = new Map();
    let codigo = 0;
    for (let n = 1; n <= 20; n++) { for (let s = 0; s < alfabeto; s++) if (largos[s] === n) t.set(n * 0x200000 + codigo++, s); codigo *= 2; }
    return t;
  });
  huffman.push(new Map());
  const tt = new Uint32Array(maximo);
  const cuenta = new Uint32Array(256);
  let n = 0;
  let corrida = 0;
  let peso = 1;
  const poner = (byte, veces) => { if (n + veces > maximo) throw error('BZIP2 dañado'); cuenta[byte] += veces; tt.fill(byte, n, n + veces); n += veces; };
  for (let i = 0; ; i++) {
    const t = huffman[selectores[Math.floor(i / 50)]];
    let largo = 0;
    let codigo = 0;
    let s;
    do { if (++largo > 20) throw error('BZIP2 dañado'); codigo = codigo * 2 + leer(1); s = t.get(largo * 0x200000 + codigo); } while (s === undefined);
    if (s < 2) { corrida += peso << s; peso *= 2; if (corrida > maximo) throw error('BZIP2 dañado'); continue; }
    if (corrida) { poner(simbolos[0], corrida); corrida = 0; peso = 1; }
    if (s === alfabeto - 1) break;
    simbolos.unshift(...simbolos.splice(s - 1, 1));
    poner(simbolos[0], 1);
  }
  if (origen >= n) throw error('BZIP2 dañado');
  let suma = 0;
  const base = cuenta.map((c) => { const x = suma; suma += c; return x; });
  for (let i = 0; i < n; i++) tt[base[tt[i] & 0xff]++] |= i << 8;
  const out = [];
  let p = tt[origen] >>> 8;
  let iguales = 0;
  let previo = -1;
  for (let i = 0; i < n; i++) {
    const byte = tt[p] & 0xff;
    p = tt[p] >>> 8;
    if (iguales === 4) { for (let k = 0; k < byte; k++) out.push(previo); iguales = 0; previo = -1; } else {
      iguales = byte === previo ? iguales + 1 : 1;
      previo = byte;
      out.push(byte);
    }
    if (out.length > tope) throw error(EXPANDE);
  }
  return Buffer.from(out);
}

// ---- LZMA
const nuevas = (n) => new Uint16Array(n).fill(1024);

class Lzma {
  constructor(tope) { this.tope = tope; this.salida = Buffer.alloc(Math.min(65536, tope)); this.n = 0; }

  propiedades(d) {
    if (d >= 225) throw error('LZMA dañado');
    this.lc = d % 9; this.lp = Math.floor(d / 9) % 5; this.pb = Math.floor(d / 45);
    this.reiniciar();
  }

  reiniciar() {
    this.estado = 0; this.rep = [0, 0, 0, 0];
    this.literal = nuevas(0x300 << (this.lc + this.lp));
    this.esPar = nuevas(192); this.esRep = nuevas(12); this.repG0 = nuevas(12); this.repG1 = nuevas(12); this.repG2 = nuevas(12); this.rep0Largo = nuevas(192);
    this.ranura = [nuevas(64), nuevas(64), nuevas(64), nuevas(64)]; this.especial = nuevas(115); this.alinear = nuevas(16);
    const largo = () => ({ eleccion: nuevas(2), bajo: nuevas(128), medio: nuevas(128), alto: nuevas(256) });
    this.largoPar = largo(); this.largoRep = largo();
  }

  entrada(b) {
    if (b.length < 5) throw error('LZMA cortado');
    this.b = b; this.p = 5; this.rango = 0xffffffff; this.codigo = b.readUInt32BE(1);
  }

  normal() {
    if (this.rango < 0x1000000) {
      if (this.p >= this.b.length) throw error('LZMA cortado');
      this.rango = (this.rango << 8) >>> 0; this.codigo = ((this.codigo << 8) | this.b[this.p++]) >>> 0;
    }
  }

  bit(t, i) {
    this.normal();
    const corte = (this.rango >>> 11) * t[i];
    if (this.codigo < corte) { this.rango = corte; t[i] += (2048 - t[i]) >> 5; return 0; }
    this.rango -= corte; this.codigo -= corte; t[i] -= t[i] >> 5;
    return 1;
  }

  directos(n) {
    let v = 0;
    for (; n; n--) { this.normal(); this.rango >>>= 1; const uno = this.codigo >= this.rango; if (uno) this.codigo -= this.rango; v = v * 2 + (uno ? 1 : 0); }
    return v;
  }

  arbol(t, bits, base = 0) { let m = 1; for (let i = 0; i < bits; i++) m = m * 2 + this.bit(t, base + m); return m - (1 << bits); }

  reves(t, bits, base = 0) { let m = 1; let v = 0; for (let i = 0; i < bits; i++) { const x = this.bit(t, base + m); m = m * 2 + x; v += x << i; } return v; }

  largo(l, pos) {
    if (!this.bit(l.eleccion, 0)) return this.arbol(l.bajo, 3, pos << 3);
    return this.bit(l.eleccion, 1) ? 16 + this.arbol(l.alto, 8) : 8 + this.arbol(l.medio, 3, pos << 3);
  }

  poner(byte) {
    if (this.n === this.salida.length) {
      if (this.n >= this.tope) throw error(EXPANDE);
      const mas = Buffer.alloc(Math.min(this.tope, this.n * 2)); this.salida.copy(mas); this.salida = mas;
    }
    this.salida[this.n++] = byte;
  }

  // Decodifica hasta `hasta` bytes de salida, o hasta la marca de fin.
  correr(hasta) {
    while (this.n < hasta) {
      const pos = this.n & ((1 << this.pb) - 1);
      const k = (this.estado << 4) + pos;
      if (!this.bit(this.esPar, k)) { this.unLiteral(); continue; }
      let largo;
      if (!this.bit(this.esRep, this.estado)) {
        largo = this.largo(this.largoPar, pos);
        const r = this.arbol(this.ranura[Math.min(largo, 3)], 6);
        let d = r;
        if (r >= 4) {
          const bits = (r >> 1) - 1;
          d = (2 | (r & 1)) * 2 ** bits;
          d += r < 14 ? this.reves(this.especial, bits, d - r) : this.directos(bits - 4) * 16 + this.reves(this.alinear, 4);
        }
        this.estado = this.estado < 7 ? 7 : 10;
        if (d === 0xffffffff) return;
        this.rep = [d, ...this.rep.slice(0, 3)];
      } else {
        if (!this.bit(this.repG0, this.estado)) {
          if (!this.bit(this.rep0Largo, k)) { this.estado = this.estado < 7 ? 9 : 11; this.copiar(1); continue; }
        } else {
          const i = !this.bit(this.repG1, this.estado) ? 1 : 2 + this.bit(this.repG2, this.estado);
          this.rep.unshift(...this.rep.splice(i, 1));
        }
        largo = this.largo(this.largoRep, pos);
        this.estado = this.estado < 7 ? 8 : 11;
      }
      this.copiar(Math.min(largo + 2, hasta - this.n));
    }
  }

  copiar(largo) {
    const d = this.rep[0] + 1;
    if (d > this.n) throw error('LZMA dañado');
    for (let i = 0; i < largo; i++) this.poner(this.salida[this.n - d]);
  }

  unLiteral() {
    const previo = this.n ? this.salida[this.n - 1] : 0;
    const base = 0x300 * (((this.n & ((1 << this.lp) - 1)) << this.lc) + (previo >> (8 - this.lc)));
    let s = 1;
    if (this.estado >= 7) {
      let par = this.salida[this.n - this.rep[0] - 1];
      while (s < 0x100) { const b = par >> 7; par = (par << 1) & 0xff; const x = this.bit(this.literal, base + ((1 + b) << 8) + s); s = s * 2 + x; if (b !== x) break; }
    }
    while (s < 0x100) s = s * 2 + this.bit(this.literal, base + s);
    this.poner(s & 0xff);
    this.estado = this.estado < 4 ? 0 : this.estado - (this.estado < 10 ? 3 : 6);
  }
}

// `largo` puede ser Infinity: entonces se espera la marca de fin.
export function lzma(b, propiedad, largo, tope) {
  if (largo !== Infinity && largo > tope) throw error(EXPANDE);
  const l = new Lzma(tope);
  l.propiedades(propiedad);
  l.entrada(b);
  l.correr(largo);
  return l.salida.subarray(0, l.n);
}

export function lzma2(b, tope) {
  const l = new Lzma(tope);
  let p = 0;
  for (;;) {
    const c = b[p];
    if (c === undefined) throw error('LZMA2 cortado');
    if (c === 0) return { datos: l.salida.subarray(0, l.n), usados: p + 1 };
    if (c < 0x80) {
      if (c > 2 || p + 3 > b.length) throw error('LZMA2 dañado');
      const n = b.readUInt16BE(p + 1) + 1;
      for (const x of b.subarray(p + 3, p + 3 + n)) l.poner(x);
      p += 3 + n;
      continue;
    }
    if (p + 6 > b.length) throw error('LZMA2 cortado');
    const sale = ((c & 0x1f) << 16) + b.readUInt16BE(p + 1) + 1;
    const entra = b.readUInt16BE(p + 3) + 1;
    const modo = (c >> 5) & 3;
    p += 5;
    if (modo >= 2) l.propiedades(b[p++]);
    else if (l.lc === undefined) throw error('LZMA2 dañado');
    else if (modo === 1) l.reiniciar();
    l.entrada(b.subarray(p, p + entra));
    l.correr(l.n + sale);
    p += entra;
  }
}

// ---- XZ
const CHEQUEO = [0, 4, 4, 4, 8, 8, 8, 16, 16, 16, 32, 32, 32, 64, 64, 64];

// Número de largo variable: siete bits por byte. Devuelve [valor, posición siguiente].
function variable(b, p) {
  let [v, k, x] = [0, 1, 0];
  do { x = b[p++]; if (x === undefined) throw error('XZ cortado'); v += (x & 127) * k; k *= 128; } while (x >= 128);
  return [v, p];
}

export function unxz(b, tope) {
  const partes = [];
  let total = 0;
  let p = 0;
  while (p + 12 <= b.length && b.readUInt32BE(p) === 0xfd377a58) {
    const chequeo = CHEQUEO[b[p + 7] & 15];
    p += 12;
    while (b[p]) {
      const fin = p + (b[p] + 1) * 4;
      const marcas = b[p + 1];
      let q = p + 2;
      const numero = () => { const [v, sigue] = variable(b, q); q = sigue; return v; };
      if (marcas & 0x40) numero();
      if (marcas & 0x80) numero();
      // Un filtro previo (BCJ, delta) cambia los bytes: el resultado no sería el real.
      if ((marcas & 3) !== 0 || numero() !== 0x21) throw error('XZ con filtros no soportados');
      const { datos, usados } = lzma2(b.subarray(fin), tope - total);
      total += datos.length;
      partes.push(datos);
      p = fin + Math.ceil(usados / 4) * 4 + chequeo;
    }
    if (p >= b.length) throw error('XZ cortado');
    const inicio = p;
    let n = 0;
    p++;
    const numero = () => { const [v, sigue] = variable(b, p); p = sigue; return v; };
    for (n = numero(); n > 0; n--) { numero(); numero(); }
    p = inicio + Math.ceil((p - inicio) / 4) * 4 + 4 + 12;
    while (p + 4 <= b.length && b.readUInt32BE(p) === 0) p += 4;
  }
  return Buffer.concat(partes);
}

export const unzstd = (b, tope) => zstdDecompressSync(b, { maxOutputLength: tope });

// ---- 7z
const METODOS = {
  '00': (b) => b,
  '030101': (b, props, n, tope) => lzma(b, props[0], n, tope),
  21: (b, _p, _n, tope) => lzma2(b, tope).datos,
  '040108': (b, _p, _n, tope) => inflateRawSync(b, { maxOutputLength: tope }),
  '040202': (b, _p, _n, tope) => bunzip2(b, tope),
  '04f71101': (b, _p, _n, tope) => unzstd(b, tope),
};

class Lector {
  constructor(b) { this.b = b; this.p = 0; }

  byte() { if (this.p >= this.b.length) throw error('7z dañado'); return this.b[this.p++]; }

  bytes(n) { if (this.p + n > this.b.length) throw error('7z dañado'); this.p += n; return this.b.subarray(this.p - n, this.p); }

  numero() {
    const primero = this.byte();
    let v = 0;
    for (let i = 0, mascara = 0x80; i < 8; i++, mascara >>= 1) {
      if (!(primero & mascara)) return v + (primero & (mascara - 1)) * 2 ** (8 * i);
      v += this.byte() * 2 ** (8 * i);
    }
    return v;
  }

  cuenta() { const n = this.numero(); if (n > 100000) throw error('7z dañado'); return n; }

  marcas(n) { const out = []; for (let i = 0, x = 0; i < n; i++) { if (i % 8 === 0) x = this.byte(); out.push(Boolean(x & (0x80 >> (i % 8)))); } return out; }

  opcionales(n) { return this.byte() ? new Array(n).fill(true) : this.marcas(n); }
}

function flujos(l) {
  const f = { inicio: 0, tamanos: [], carpetas: [], partes: null };
  for (let id = l.byte(); id !== 0; id = l.byte()) {
    if (id === 6) {
      f.inicio = l.numero();
      const n = l.cuenta();
      for (let t = l.byte(); t !== 0; t = l.byte()) {
        if (t === 9) f.tamanos = Array.from({ length: n }, () => l.numero());
        else if (t === 10) for (const hay of l.opcionales(n)) { if (hay) l.bytes(4); } else throw error('7z dañado');
      }
    } else if (id === 7) {
      l.byte();
      const n = l.cuenta();
      if (l.byte()) throw error('7z con cabecera externa');
      f.carpetas = Array.from({ length: n }, () => carpeta(l));
      for (let t = l.byte(); t !== 0; t = l.byte()) {
        if (t === 12) for (const c of f.carpetas) c.tamanos = c.coders.map(() => l.numero());
        else if (t === 10) l.opcionales(n).forEach((hay, i) => { if (hay) f.carpetas[i].crc = l.bytes(4).readUInt32LE(0); });
        else throw error('7z dañado');
      }
    } else if (id === 8) f.partes = subflujos(l, f.carpetas);
    else throw error('7z dañado');
  }
  f.partes ??= f.carpetas.map((c) => [c.tamanos.at(-1)]);
  return f;
}

function carpeta(l) {
  const coders = Array.from({ length: l.cuenta() }, () => {
    const marca = l.byte();
    const id = l.bytes(marca & 15).toString('hex');
    if (marca & 0x10) throw error('7z con filtros no soportados');
    return { id, props: marca & 0x20 ? l.bytes(l.cuenta()) : Buffer.alloc(0) };
  });
  for (let i = 1; i < coders.length; i++) { l.numero(); l.numero(); }
  return { coders };
}

function subflujos(l, carpetas) {
  let cuantos = carpetas.map(() => 1);
  let id = l.byte();
  if (id === 13) { cuantos = carpetas.map(() => l.cuenta()); id = l.byte(); }
  const partes = carpetas.map((c, i) => {
    if (!cuantos[i]) return [];
    const t = id === 9 ? Array.from({ length: cuantos[i] - 1 }, () => l.numero()) : [];
    return [...t, c.tamanos.at(-1) - t.reduce((a, b) => a + b, 0)];
  });
  if (id === 9) id = l.byte();
  if (id === 10) {
    const n = carpetas.reduce((s, c, i) => s + (cuantos[i] === 1 && c.crc !== undefined ? 0 : cuantos[i]), 0);
    for (const hay of l.opcionales(n)) if (hay) l.bytes(4);
    id = l.byte();
  }
  if (id !== 0) throw error('7z dañado');
  return partes;
}

function abrirCarpeta(b, c, desde, largo, tope) {
  const [coder] = c.coders;
  if (c.coders.some((x) => x.id === '06f10701')) throw error('cifrado con contraseña');
  if (c.coders.length !== 1 || !METODOS[coder.id]) throw error('7z con filtros no soportados');
  const datos = METODOS[coder.id](b.subarray(desde, desde + largo), coder.props, c.tamanos[0], tope);
  if (c.crc !== undefined && crc32(datos) !== c.crc) throw error('7z dañado: no coincide la suma de control');
  return datos;
}

export function leer7z(b, tope) {
  if (b.length < 32) throw error('7z dañado');
  const desde = 32 + Number(b.readBigUInt64LE(12));
  let l = new Lector(b.subarray(desde, desde + Number(b.readBigUInt64LE(20))));
  if (!l.b.length) return [];
  let tipo = l.byte();
  for (let vuelta = 0; tipo === 0x17; vuelta++) {
    if (vuelta > 3) throw error('7z dañado');
    const f = flujos(l);
    if (!f.carpetas.length) throw error('7z dañado');
    l = new Lector(abrirCarpeta(b, f.carpetas[0], 32 + f.inicio, f.tamanos[0], tope));
    tipo = l.byte();
  }
  if (tipo !== 1) throw error('7z dañado');
  let f = { inicio: 0, tamanos: [], carpetas: [], partes: [] };
  let nombres = [];
  let vacios = [];
  let directorios = [];
  let atributos = [];
  for (let id = l.byte(); id !== 0; id = l.byte()) {
    if (id === 4) f = flujos(l);
    else if (id === 5) {
      const n = l.cuenta();
      nombres = new Array(n).fill('');
      vacios = new Array(n).fill(false);
      for (let t = l.byte(); t !== 0; t = l.byte()) {
        const d = new Lector(l.bytes(l.numero()));
        if (t === 14) vacios = d.marcas(n);
        else if (t === 15) directorios = d.marcas(vacios.filter(Boolean).length);
        else if (t === 17) { d.byte(); nombres = d.b.subarray(1).toString('utf16le').split('\0').slice(0, n); } else if (t === 21) { const hay = d.opcionales(n); d.byte(); atributos = hay.map((x) => (x ? d.bytes(4).readUInt32LE(0) : 0)); }
      }
    } else throw error('7z dañado');
  }
  const contenidos = [];
  let p = 32 + f.inicio;
  let queda = tope;
  f.carpetas.forEach((c, i) => {
    let datos;
    let falla;
    try { datos = abrirCarpeta(b, c, p, f.tamanos[i], queda); queda -= datos.length; } catch (e) { falla = e.message; }
    p += f.tamanos[i];
    let q = 0;
    for (const n of f.partes[i]) { contenidos.push(falla ? { error: falla } : { bytes: datos.subarray(q, q + n) }); q += n; }
  });
  let vacio = 0;
  const out = [];
  nombres.forEach((nombre, i) => {
    // El modo de Unix viaja en los 16 bits altos: 0o12 es un enlace.
    const enlace = (atributos[i] >>> 28) === 0xa;
    if (!vacios[i]) out.push({ nombre, enlace, ...(contenidos.shift() ?? { error: '7z dañado' }) });
    else if (directorios[vacio++]) out.push({ nombre, enlace, bytes: Buffer.alloc(0) });
  });
  return out;
}
