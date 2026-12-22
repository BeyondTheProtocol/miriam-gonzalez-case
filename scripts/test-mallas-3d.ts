// Test de los visores 3D: cada malla cae DENTRO de su contenedor.
//
// Nació el 27-sep-2026: lesion01.ply (la diana s.II) se regeneró sin restar el centro del
// hígado y se publicó 24 cm por debajo de él. En el visor se veía «una diana que se va», pero
// ningún test lo miraba: el render cargaba sin errores. Aquí se compara la caja de cada pieza
// con la de su contenedor (2 mm de margen para lo que toca la cápsula o la piel), así que una
// malla exportada en otro marco (sin centrar, sin rotar a los ejes de three) falla.
//
//   hígado      → las lesiones de escena.json, dentro de higado.ply
//   mama        → tejido fibroglandular, foco y vasos, dentro de mama.ply. El tejido se recortó
//                 al plano de la pared torácica de la envoltura el 27-sep (sobresalía 22 mm).
//                 La marca automática del tumor no puede volver: ver abajo.
//   reservorio  → portal, catéter medido e interpolado y tráquea, dentro del hueso de su fecha
//
// Uso:  pnpm test:mallas-3d
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const MARGEN = 2
type Caja = { min: number[]; max: number[] }

function caja(ruta: string): Caja {
  const b = readFileSync(ruta)
  const fin = b.indexOf('end_header\n') + 'end_header\n'.length
  const cab = b.subarray(0, fin).toString('latin1')
  if (!cab.includes('binary_little_endian')) throw new Error(`${ruta}: formato PLY no esperado`)
  const nv = Number(/element vertex (\d+)/.exec(cab)![1])
  // tamaño de cada vértice desde sus propiedades: con AO horneado llevan color (uchar) detrás
  const TAM: Record<string, number> = { float: 4, float32: 4, uchar: 1, uint8: 1 }
  const paso = [...cab.split('element face')[0]!.matchAll(/property (\w+) \w+/g)].reduce((s, m) => s + TAM[m[1]!]!, 0)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) {
    const v = b.readFloatLE(fin + i * paso + k * 4)
    if (v < min[k]!) min[k] = v
    if (v > max[k]!) max[k] = v
  }
  return { min, max }
}

let fallos = 0, total = 0
function dentro(pieza: string, contenedor: string) {
  total++
  const p = caja(pieza), c = caja(contenedor)
  const ok = [0, 1, 2].every((k) => p.min[k]! >= c.min[k]! - MARGEN && p.max[k]! <= c.max[k]! + MARGEN)
  if (!ok) {
    fallos++
    console.log(`  ❌ ${pieza} cae fuera de ${contenedor}: ${p.min.map((x) => x.toFixed(1))} → ${p.max.map((x) => x.toFixed(1))}`)
  }
}

const H = 'public/lesiones/higado/'
for (const les of JSON.parse(readFileSync(H + 'escena.json', 'utf-8')).lesiones as { malla: string }[])
  dentro(H + les.malla, H + 'higado.ply')

// /higado (17-dic-2026): el TC del 8-sep-2026 sin cortes, con las mallas de /lesiones, o el del 1-dic-2026 con ellos. Además de que todo caiga dentro, lo que se publica son los datos de
// ese día (no un hígado inventado de pruebas) y solo las claves previstas: ni serie, ni imagen, ni nada que identifique el estudio.
const tc = JSON.parse(readFileSync('app/data/higado.json', 'utf-8'))
const T = tc.cortes ? 'public/higado-tc/' : H
for (const l of tc.lesiones as { n: number; mm: number; centro: number[]; malla?: string }[]) {
  if (l.malla) dentro(T + l.malla, T + 'higado.ply')
  else {
    total++
    const k = caja(T + 'higado.ply')
    if (!l.centro.every((v, i) => v >= k.min[i]! - MARGEN && v <= k.max[i]! + MARGEN)) { fallos++; console.log(`  ❌ /higado: la lesión ${l.n} cae fuera del hígado`) }
  }
}
function casanSegmentos() {
  const s = readFileSync(T + tc.cortes.segmentos), [nx, ny, nz] = tc.cortes.forma
  return s.length === nx * ny * nz && tc.lesiones.every((l: { centro: number[]; segmento?: number }) => {
    const [x, y, z] = l.centro.map((v, k) => Math.round((v - tc.cortes.origen[k]) / tc.cortes.paso_mm[k])) as [number, number, number]
    // en la frontera entre dos segmentos vale cualquiera que toque el centro (un píxel de 2 mm alrededor)
    return [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => [-1, 0, 1].some((k) => s[x + i + nx * (y + j + ny * (z + k))] === (l.segmento ?? 0))))
  })
}
const permitidas = new Set(['n', 'mm', 'segmento', 'centro', 'malla', 'sin_confirmar', 'automatica', 'posible_diana', 'antes_mm', 'pet'])
for (const [que, ok] of [
  ['los datos son los de un TC real y conocido', tc.fecha === (tc.cortes ? '2026-12-01' : '2026-09-08')],
  ['solo claves previstas', Object.keys(tc).filter((k) => k !== 'cortes' && k !== 'antes' && k !== 'pet' && k !== 'evolucion' && k !== 'dianas' && k !== 'higado_ml').sort().join() === 'fecha,lesiones,mallas' && tc.lesiones.every((l: object) => Object.keys(l).every((k) => permitidas.has(k)))],
  ['una posible diana, y solo una', tc.lesiones.filter((l: { posible_diana?: boolean }) => l.posible_diana).length === 1],
  ['los cortes miden lo que dicen', !tc.cortes || readFileSync(T + 'cortes.bin').length === tc.cortes.forma.reduce((a: number, b: number) => a * b, 1)],
  // la web pide el volumen comprimido (22-dic-2026): tiene que ser el mismo, byte a byte, que el que escribe el exportador
  ['los volúmenes comprimidos son los mismos que los originales', !tc.cortes || [tc.cortes.fichero, tc.cortes.segmentos].filter(Boolean).every((f: string) => existsSync(T + f + '.gz') && gunzipSync(readFileSync(T + f + '.gz')).equals(readFileSync(T + f)))],
  ['el mapa de segmentos va en la misma rejilla y casa con cada lesión', !tc.cortes?.segmentos || casanSegmentos()],
] as [string, boolean][]) { total++; if (!ok) { fallos++; console.log(`  ❌ /higado: ${que}`) } }

// Ninguna lesión, de ahora o de antes, asoma del hígado, y cada una se dibuja del tamaño que dice su ficha (17-dic-2026: una salía por la
// punta y la posible diana de septiembre se dibujaba a 13,5 mm midiendo 18,2). Las cajas de arriba no lo ven: aquí se mira la piel.
function ply(f: string) {
  const b = readFileSync(f), fin = b.indexOf('end_header\n') + 11, pr: [string, number, number][] = []
  let el = '', nv = 0, nf = 0, paso = 0
  for (const l of b.subarray(0, fin).toString('latin1').split('\n')) {
    const w = l.split(' ')
    if (w[0] === 'element') { el = w[1]!; if (el === 'vertex') nv = +w[2]!; else nf = +w[2]! }
    else if (w[0] === 'property' && el === 'vertex') { const t = /^u?char|^u?int8/.test(w[1]!) ? 1 : 4; pr.push([w[2]!, t, paso]); paso += t }
  }
  const de = (k: string) => pr.find((x) => x[0] === k)![2], c = fin + nv * paso
  return { v: Array.from({ length: nv }, (_, i) => ['x', 'y', 'z'].map((k) => b.readFloatLE(fin + i * paso + de(k)))),
    f: Array.from({ length: nf }, (_, i) => [0, 1, 2].map((k) => b.readInt32LE(c + i * 13 + 1 + 4 * k))) }
}
type Suelta = { mm?: number; v: number[][] }
function revisa(piel: string, grupos: [string, Suelta[]][]) {
  const hig = ply(T + piel), casillas = new Map<string, number[][]>(), LADO = 4
  for (const c of hig.f) {
    const t = c.map((i) => hig.v[i]!), [x, y] = [0, 1].map((k) => t.map((q) => q[k]!)) as [number[], number[]]
    for (let i = Math.floor(Math.min(...x) / LADO); i <= Math.floor(Math.max(...x) / LADO); i++)
      for (let j = Math.floor(Math.min(...y) / LADO); j <= Math.floor(Math.max(...y) / LADO); j++) { const k = i + ',' + j; if (!casillas.has(k)) casillas.set(k, []); casillas.get(k)!.push(c) }
  }
  const estaDentro = (p: number[]) => {            // cuántas veces cruza la piel una línea hacia arriba
    const [X, Y] = [p[0]! + 1.3e-4, p[1]! + 1.7e-4]; let n = 0
    for (const c of casillas.get(Math.floor(X / LADO) + ',' + Math.floor(Y / LADO)) ?? []) {
      const [a, b, d] = c.map((i) => hig.v[i]!) as [number[], number[], number[]]
      const q = (b[0]! - a[0]!) * (d[1]! - a[1]!) - (d[0]! - a[0]!) * (b[1]! - a[1]!)
      const u = ((X - a[0]!) * (d[1]! - a[1]!) - (d[0]! - a[0]!) * (Y - a[1]!)) / q, w = ((b[0]! - a[0]!) * (Y - a[1]!) - (X - a[0]!) * (b[1]! - a[1]!)) / q
      if (u >= 0 && w >= 0 && u + w <= 1 && a[2]! + u * (b[2]! - a[2]!) + w * (d[2]! - a[2]!) > p[2]!) n++
    }
    return n % 2 === 1
  }
  for (const [cuando, ls] of grupos) ls.forEach((l, i) => {
    total++
    const v = l.v
    const medio = [0, 1, 2].map((k) => v.reduce((a, q) => a + q[k]!, 0) / v.length)
    // medio milímetro de manga: se encoge hacia su centro y ahí no puede quedar nada fuera
    const asoman = v.filter((q) => { const d = Math.hypot(...q.map((x, k) => x - medio[k]!)); return !estaDentro(q.map((x, k) => medio[k]! + (x - medio[k]!) * Math.max(0, 1 - 0.5 / d))) }).length
    let axial = 0
    if (l.mm != null) for (const q of v) for (const r of v) if (Math.abs(q[2]! - r[2]!) < 2) axial = Math.max(axial, Math.hypot(q[0]! - r[0]!, q[1]! - r[1]!))
    if (asoman || (l.mm != null && Math.abs(axial / l.mm - 1) > 0.1)) { fallos++; console.log(`  ❌ /higado ${cuando} ${i + 1} (${l.mm} mm): ${asoman} puntos fuera del hígado${l.mm != null ? `, dibujada a ${axial.toFixed(1)} mm` : ''}`) }
  })
}
// Cada lesión, en cada prueba y a medio camino entre dos, dentro del hígado; y del tamaño de su ficha donde la midió un radiólogo.
{
  const ev = tc.evolucion, b = readFileSync(T + ev.fichero), D = ev.direcciones, K = ev.pruebas.length, N = ev.pistas.length
  const o = D * 12 + (ev.caras + ev.caras_alambre) * 6
  if (b.length !== o + N * K * D * 2 + N * D) { console.log(`  ❌ /higado: evolucion.bin mide ${b.length} bytes`); process.exit(1) }
  const u = (k: number, j: number) => b.readFloatLE((k * 3 + j) * 4), r = (i: number, t: number, k: number) => b.readUInt16LE(o + ((i * K + t) * D + k) * 2) / 100
  for (let t = 0; t <= K - 1; t += 0.5) {
    const a = Math.floor(t), z = Math.min(K - 1, a + 1), f = t - a, ls: Suelta[] = []
    ev.pistas.forEach((p: { n?: number; mm: (number | null)[]; centros: number[][] }, i: number) => {
      const v = Array.from({ length: D }, (_, k) => [0, 1, 2].map((j) => u(k, j) * (r(i, a, k) * (1 - f) + r(i, z, k) * f) + p.centros[a]![j]! * (1 - f) + p.centros[z]![j]! * f))
      if (Math.hypot(...v[0]!.map((x, j) => x - v[3]![j]!)) < 0.1) return            // en esta prueba no está
      const hoy = t === K - 1 ? tc.lesiones.find((l: { n: number }) => l.n === p.n)?.mm : undefined
      ls.push({ v, mm: hoy ?? (f ? undefined : p.mm[a]) ?? undefined })
    })
    revisa('higado.ply', [[f ? `entre ${ev.pruebas[a].fecha} y ${ev.pruebas[z].fecha}` : ev.pruebas[a].fecha, ls]])
  }
  // llevan milímetros las medidas y, desde el 20-dic-2026 (decisión de Miriam), el contorno automático: su diámetro axial mayor.
  // Lo estimado y lo que no se ve, nunca; y las de hoy están todas
  const mal = ev.pistas.some((p: { estado: string[]; mm: (number | null)[] }) => p.estado.some((e, k) => (p.mm[k] != null ? e !== 'medida' && e !== 'auto' : e === 'medida')))
  const faltan = tc.lesiones.filter((l: { n: number }) => !ev.pistas.some((p: { n?: number; estado: string[] }) => p.n === l.n && p.estado[K - 1] !== 'no'))
  if (mal || faltan.length) { fallos++; console.log(`  ❌ /higado: milímetros donde no hay medida (${mal}) o lesiones de hoy sin dibujar (${faltan.length})`) }
}

const M = 'public/lesiones/mama/'
for (const f of ['fgt.ply', 'foco.ply', 'vasos.ply']) if (existsSync(M + f)) dentro(M + f, M + 'mama.ply')

// La lesión de la mama es foco.ply, el foco de realce medido sobre la RM (31-oct-2026). La marca
// automática de antes se publicó como «tumor primario» y no coincidía con la lesión: volver a
// exportar con visor3d.py la traería de vuelta en silencio, y el render cargaría sin errores.
const lesionesMama = (JSON.parse(readFileSync(M + 'escena.json', 'utf-8')).lesiones as { malla: string }[]).map((l) => l.malla)
if (lesionesMama.join() !== 'foco.ply' || existsSync(M + 'tumor.ply')) {
  console.log(`  ❌ mama: lesiones en escena.json [${lesionesMama.join()}] y tumor.ply ${existsSync(M + 'tumor.ply') ? 'presente' : 'ausente'}; la única lesión dibujada es foco.ply`)
  process.exitCode = 1
} else console.log('  ✅ mama: la lesión dibujada es foco.ply y la marca automática no está')

const R = 'public/reservorio/'
for (const fecha of readdirSync(R).filter((d) => existsSync(R + d + '/hueso.ply')))
  for (const f of readdirSync(R + fecha).filter((f) => f.endsWith('.ply') && f !== 'hueso.ply'))
    dentro(R + fecha + '/' + f, R + fecha + '/hueso.ply')

console.log(`  ${fallos ? '❌' : '✅'} ${total - fallos} de ${total} mallas dentro de su contenedor`)
if (fallos) process.exit(1)
