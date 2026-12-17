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
    return s[x + nx * (y + ny * z)] === (l.segmento ?? 0)
  })
}
const permitidas = new Set(['n', 'mm', 'segmento', 'centro', 'malla', 'sin_confirmar', 'automatica', 'posible_diana', 'antes_mm', 'pet'])
for (const [que, ok] of [
  ['los datos son los de un TC real y conocido', tc.fecha === (tc.cortes ? '2026-12-01' : '2026-09-08')],
  ['solo claves previstas', Object.keys(tc).filter((k) => k !== 'cortes' && k !== 'antes' && k !== 'pet').sort().join() === 'fecha,lesiones,mallas' && tc.lesiones.every((l: object) => Object.keys(l).every((k) => permitidas.has(k)))],
  ['una posible diana, y solo una', tc.lesiones.filter((l: { posible_diana?: boolean }) => l.posible_diana).length === 1],
  ['los cortes miden lo que dicen', !tc.cortes || readFileSync(T + 'cortes.bin').length === tc.cortes.forma.reduce((a: number, b: number) => a * b, 1)],
  ['el mapa de segmentos va en la misma rejilla y casa con cada lesión', !tc.cortes?.segmentos || casanSegmentos()],
] as [string, boolean][]) { total++; if (!ok) { fallos++; console.log(`  ❌ /higado: ${que}`) } }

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
