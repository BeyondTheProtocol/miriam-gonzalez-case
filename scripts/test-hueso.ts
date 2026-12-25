// Test de /hueso: el dato que publica y lo que la página calcula con él.
//
// Lo que se congela:
//   · el JSON solo trae las claves de la lista blanca de `visor3d web-hueso` (ni equipo, ni serie, ni sello);
//   · el grupo es una letra o nada, nunca un nombre de equipo;
//   · un cambio solo se calcula entre dos pruebas del mismo grupo y nunca en un hueso no fiable;
//   · todo hueso con foco (menos los no fiables) tiene sitio en el esqueleto, o la página lo perdería en silencio;
//   · todo hueso tiene nombre legible en los dos idiomas.
//
// Uso:  pnpm test:hueso
import { readFileSync } from 'node:fs'
import { cambioHueso, nombreHueso, parejasComparables, SIN_DIBUJO, type DatosHueso } from '../app/utils/hueso.ts'

const d: DatosHueso = JSON.parse(readFileSync('app/data/hueso.json', 'utf-8'))
const ESQ = JSON.parse(readFileSync('app/data/esqueleto.json', 'utf-8'))
let fallos = 0
const ok = (cond: boolean, msg: string) => { console.log(`  ${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++ }

const BLANCA = new Set(['version', 'pruebas', 'huesos', 'focos', 'avisos', 'fecha', 'grupo', 'fechas', 'no_fiable', 'hueso', 'suvmax', 'suvpico', 'ml_sobre_umbral', 'ml', 'hu_media'])
const FECHA = /^\d{4}-\d{2}-\d{2}$/
const fuera: string[] = []
const mira = (x: unknown, deDato = false) => {
  if (Array.isArray(x)) return x.forEach((v) => mira(v))
  if (!x || typeof x !== 'object') return
  for (const [k, v] of Object.entries(x)) {
    if (deDato ? !(k in d.huesos) && !FECHA.test(k) : !BLANCA.has(k)) fuera.push(k)
    mira(v, !deDato && ['huesos', 'fechas', 'focos'].includes(k))
  }
}
mira(d)
ok(fuera.length === 0, `solo claves de la lista blanca${fuera.length ? `: sobran ${[...new Set(fuera)].join(', ')}` : ''}`)
ok(d.pruebas.every((p) => p.grupo === null || /^[A-Z]$/.test(p.grupo)), 'el grupo es una letra, nunca un nombre de equipo')
ok(!/siemens|philips|ge medical|biograph|discovery|vereos|guardian|canon|united imaging/i.test(JSON.stringify(d)), 'ningún fabricante ni modelo en el dato')
ok(d.pruebas.every((p) => FECHA.test(p.fecha)) && new Set(d.pruebas.map((p) => p.fecha)).size === d.pruebas.length, 'una prueba por fecha')

const parejas = parejasComparables(d)
const g = (f: string) => d.pruebas.find((p) => p.fecha === f)!.grupo
ok(parejas.every(([a, b]) => g(a) && g(a) === g(b) && a < b), `las parejas comparables son del mismo grupo (${parejas.map((p) => p.join(' → ')).join('; ') || 'ninguna'})`)
const fs = d.pruebas.map((p) => p.fecha)
const hs = Object.keys(d.huesos)
let cruzados = 0, noFiables = 0
for (const h of hs) for (const a of fs) for (const b of fs) {
  const c = cambioHueso(d, h, a, b)
  if (c && g(a) !== g(b)) cruzados++
  if (c && d.huesos[h]!.no_fiable) noFiables++
}
ok(cruzados === 0, 'ningún cambio entre pruebas de grupos distintos')
ok(noFiables === 0, 'ningún cambio en un hueso no fiable')

const conFoco = new Set(Object.values(d.focos).flat().filter((f) => !f.no_fiable).map((f) => f.hueso))
const sinSitio = Object.keys(d.huesos).filter((h) => !ESQ.huesos[h]).sort()
ok(JSON.stringify(sinSitio) === JSON.stringify([...SIN_DIBUJO].sort()), `los huesos sin sitio en el esqueleto son los declarados (${sinSitio.join(', ')})`)
ok([...conFoco].every((h) => h in d.huesos), 'todo foco nombra un hueso medido')
const sinNombre = hs.filter((h) => nombreHueso(h, 'es') === h || nombreHueso(h, 'en') === h)
ok(sinNombre.length === 0, `todo hueso tiene nombre legible${sinNombre.length ? `: faltan ${sinNombre.join(', ')}` : ''}`)
ok(new Set(hs.map((h) => nombreHueso(h, 'es'))).size === hs.length && new Set(hs.map((h) => nombreHueso(h, 'en'))).size === hs.length, 'ningún nombre repetido')

if (fallos) { console.log(`\n❌ hueso: ${fallos} fallo(s)`); process.exit(1) }
console.log('\n✅ hueso en verde')
