// Test de /hueso: el dato que publica y lo que la página calcula con él.
//
// Lo que se congela:
//   · el JSON solo trae las claves de la lista blanca de `visor3d web-hueso` (ni equipo, ni serie, ni sello);
//   · el grupo es una letra o nada, nunca un nombre de equipo;
//   · un cambio solo se calcula entre dos pruebas del mismo grupo y nunca en un hueso no fiable;
//   · todo hueso con foco (menos los no fiables) tiene sitio en el esqueleto, o la página lo perdería en silencio;
//   · todo hueso tiene nombre legible en los dos idiomas;
//   · la banda de ruido son las cifras del estudio, se decide sin redondear y solo dentro del mismo equipo;
//   · el PET sin imagen (5 oct) sale como hueco y no como prueba medida;
//   · de las cuatro lesiones del informe, sacro, L2 y esternón son un foco medido el 1 dic y el ilíaco derecho no: la página tiene
//     que decirlo, y su máximo (13,24) no puede pasar por la lesión de referencia;
//   · los avisos de foco son códigos conocidos y casan con sus cifras (concentrada ⇔ SUVmax > 2 × SUVpico).
//
// Uso:  pnpm test:hueso
import { existsSync, readFileSync, statSync } from 'node:fs'
import { BANDA_RUIDO, cambioHueso, focoDelInforme, HUECOS, informeEnFecha, INFORME, nombreHueso, parejasComparables, SIN_DIBUJO, type DatosHueso, type DatosHueso3D } from '../app/utils/hueso.ts'

const d: DatosHueso = JSON.parse(readFileSync('app/data/hueso.json', 'utf-8'))
const ESQ = JSON.parse(readFileSync('app/data/esqueleto.json', 'utf-8'))
let fallos = 0
const ok = (cond: boolean, msg: string) => { console.log(`  ${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++ }

const BLANCA = new Set(['version', 'pruebas', 'huesos', 'focos', 'avisos', 'fecha', 'grupo', 'fechas', 'no_fiable', 'hueso', 'suvmax', 'suvpico', 'ml_sobre_umbral', 'ml', 'hu_media', 'aviso', 'hu_max'])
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

// ── banda de ruido, hueco de octubre, lesiones del informe y avisos (corrección de datos, 26-dic-2026) ──
ok(BANDA_RUIDO.baja === -16.3 && BANDA_RUIDO.sube === 19.4, 'la banda son las cifras del estudio, sin redondear (−16,3 % y +19,4 %)')
const sint = (x: number, y: number): DatosHueso => ({ version: 2, pruebas: [{ fecha: '2030-01-01', grupo: 'A' }, { fecha: '2030-02-01', grupo: 'A' }, { fecha: '2030-03-01', grupo: 'B' }],
  huesos: { sacrum: { fechas: { '2030-01-01': { suvmax: x }, '2030-02-01': { suvmax: y }, '2030-03-01': { suvmax: y } } } }, focos: {}, avisos: [] })
const cs = (x: number, y: number, a = '2030-01-01', b = '2030-02-01') => cambioHueso(sint(x, y), 'sacrum', a, b)
ok(cs(10, 11.945)?.dentro === false, '+19,45 % queda fuera de la banda (se decide sin redondear)')
ok(cs(10, 11.94)?.dentro === true, '+19,4 % queda dentro')
ok(cs(10, 8.371)?.dentro === true && cs(10, 8.369)?.dentro === false, 'el borde de bajada es −16,3 %')
ok(cs(10, 11.945)?.pct === 19.45, 'el porcentaje va a dos decimales (la página lo enseña a uno salvo en el borde)')
ok(cs(10, 30, '2030-02-01', '2030-03-01') === null, 'entre grupos distintos no hay cambio ni banda')
ok(HUECOS.every((h) => FECHA.test(h.fecha) && !d.pruebas.some((p) => p.fecha === h.fecha)), 'el PET sin imagen es un hueco, no una prueba medida')
ok(HUECOS.some((h) => h.fecha === INFORME.fechas[0]), 'la fecha de referencia del informe está en la serie como hueco')
ok(INFORME.fechas[1] === d.pruebas.map((p) => p.fecha).sort().at(-1), 'la segunda fecha del informe es el último PET medido')
const ident = INFORME.lesiones.filter((x) => focoDelInforme(d, x.hueso, x.valores[1]!)).map((x) => x.hueso).sort()
ok(JSON.stringify(ident) === JSON.stringify(['sacrum', 'sternum', 'vertebrae_L2']), `sacro, L2 y esternón son un foco medido el 1 dic (${ident.join(', ')})`)
ok(!focoDelInforme(d, 'hip_right', 4.62), 'el 4,62 del ilíaco derecho no está entre los focos medidos')
const ilMax = d.focos[INFORME.fechas[1]]!.filter((f) => f.hueso === 'hip_right').sort((a, b) => (b.suvmax ?? 0) - (a.suvmax ?? 0))[0]
ok(!!ilMax?.aviso?.includes('concentrada'), `el máximo del ilíaco derecho el 1 dic (${ilMax?.suvmax}) va con su aviso de captación concentrada`)
ok(d.pruebas.every((p) => (informeEnFecha('sacrum', p.fecha) !== null) === (p.fecha === INFORME.fechas[1])), 'las cifras del informe salen en la ficha solo el 1 dic')
const AVISOS = new Set(['fuera', 'concentrada', 'densidad_baja'])
const focosTodos = Object.values(d.focos).flat()
ok(focosTodos.every((f) => (f.aviso ?? []).every((a) => AVISOS.has(a))), 'los avisos son códigos conocidos')
// el código se decidió sin redondear: solo se mira lejos del borde
const lejos = focosTodos.filter((f) => f.suvmax != null && f.suvpico && Math.abs(f.suvmax - 2 * f.suvpico) > 0.03)
ok(lejos.every((f) => !!f.aviso?.includes('concentrada') === f.suvmax! > 2 * f.suvpico!), 'concentrada sale si y solo si el SUVmax pasa del doble del SUVpico')
ok(focosTodos.every((f) => (f.hu_max != null) === !!f.aviso?.includes('densidad_baja')), 'la densidad en el máximo solo viene con su aviso')


// ── el 3D por hueso (`visor3d web-hueso-3d`): cada hueso con foco tiene su malla, y sus focos son los de la lista ──
const d3: DatosHueso3D = JSON.parse(readFileSync('app/data/hueso3d.json', 'utf-8'))
const BLANCA3 = new Set(['malla', 'focos_malla', 'tamano_mm', 'focos', 'suvmax', 'suvpico', 'ml', 'centro', 'caras', 'toca', 'elipsoide'])
const carasPly = (ruta: string) => { const c = readFileSync(ruta).subarray(0, 400).toString('latin1'); return /comment|obj_info/.test(c) ? -1 : Number(/element face (\d+)/.exec(c)?.[1] ?? -1) }
const mal: string[] = []
let piezas = 0, peso = 0
ok(JSON.stringify(Object.keys(d3).sort()) === '["avisos","fechas","version"]', 'el 3D solo trae version, fechas y avisos')
ok(JSON.stringify(Object.keys(d3.fechas).sort()) === JSON.stringify(Object.keys(d.focos).filter((f) => d.focos[f]!.some((x) => !x.no_fiable)).sort()), 'hay 3D de cada fecha con focos')
for (const [fecha, hs3] of Object.entries(d3.fechas)) {
  const lista = d.focos[fecha]!.filter((f) => !f.no_fiable)
  if (JSON.stringify(Object.keys(hs3).sort()) !== JSON.stringify([...new Set(lista.map((f) => f.hueso))].sort())) mal.push(`${fecha}: los huesos en 3D no son los que tienen foco`)
  for (const [h, p] of Object.entries(hs3)) {
    piezas++
    const suyos = lista.filter((f) => f.hueso === h).map((f) => f.suvmax).sort((a, b) => b - a)
    if (JSON.stringify(p.focos.map((f) => f.suvmax).sort((a, b) => b - a)) !== JSON.stringify(suyos)) mal.push(`${fecha} ${h}: sus focos no son los de la lista`)
    if (p.malla !== `${fecha}/${h}.ply` || p.focos_malla !== `${fecha}/${h}.focos.ply`) mal.push(`${fecha} ${h}: ruta de malla inesperada`)
    for (const k of [...Object.keys(p), ...p.focos.flatMap((f) => Object.keys(f))]) if (!BLANCA3.has(k)) mal.push(`${fecha} ${h}: clave ${k}`)
    if (!existsSync(`public/hueso-3d/${p.malla}`) || !existsSync(`public/hueso-3d/${p.focos_malla}`)) { mal.push(`${fecha} ${h}: falta su PLY`); continue }
    peso += statSync(`public/hueso-3d/${p.malla}`).size + statSync(`public/hueso-3d/${p.focos_malla}`).size
    // los tramos de caras van seguidos y cubren el PLY de focos entero: ni un foco sin forma ni una forma sin foco
    let va = 0
    for (const f of p.focos) { if (f.caras[0] !== va || f.caras[1] < 4) mal.push(`${fecha} ${h}: tramo de caras roto`); va += f.caras[1] }
    if (va !== carasPly(`public/hueso-3d/${p.focos_malla}`) || carasPly(`public/hueso-3d/${p.malla}`) < 50) mal.push(`${fecha} ${h}: el PLY no casa con el JSON o lleva comentarios`)
    if (p.focos.some((f) => f.centro.some((c, i) => Math.abs(c) > p.tamano_mm[i]! / 2 + 3))) mal.push(`${fecha} ${h}: un foco cae fuera de su hueso`)
    if (p.focos.some((f) => (f.toca ?? []).some((t) => !(t in d.huesos)))) mal.push(`${fecha} ${h}: toca algo que no es un hueso medido`)
  }
}
// el aviso del 3D se empareja con la lista por (SUVmax, SUVpico, ml): la clave tiene que ser única en cada hueso y fecha
const repes = Object.entries(d.focos).flatMap(([fe, l]) => { const k = l.filter((f) => !f.no_fiable).map((f) => `${fe}|${f.hueso}|${f.suvmax}|${f.suvpico}|${f.ml}`); return k.filter((x, i) => k.indexOf(x) !== i) })
ok(repes.length === 0, `cada foco se distingue por SUVmax, SUVpico y ml${repes.length ? `: repetidos ${repes.join(', ')}` : ''}`)
ok(mal.length === 0, `${piezas} huesos en 3D casan con la lista de focos y con sus mallas${mal.length ? `: ${mal.slice(0, 6).join(' · ')}` : ''}`)
ok(piezas > 0 && peso / piezas < 400 * 1024, `las mallas pesan de media ${Math.round(peso / Math.max(1, piezas) / 1024)} KB por hueso (${(peso / 1048576).toFixed(1)} MB en total)`)

if (fallos) { console.log(`\n❌ hueso: ${fallos} fallo(s)`); process.exit(1) }
console.log('\n✅ hueso en verde')
