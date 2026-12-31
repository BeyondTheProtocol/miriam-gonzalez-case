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
//   · los avisos de foco son códigos conocidos y casan con sus cifras (concentrada ⇔ SUVmax > 2 × SUVpico);
//   · fase C (27-dic-2026): cada foco 3D es una fila de hueso.json (mismo número y mismas cifras), lleva forma suave o en vóxeles
//     con su volumen en 0,90-1,10 y nunca elipsoide; tiene sus dos cortes y su PET; cada fecha tiene su cuerpo PET con escala fija;
//     la página no lee ninguna cifra de una imagen (ni readPixels ni getImageData salvo la sonda de color de 1 px);
//   · evolución (28-dic-2026): las fechas son las del 3D y en orden, los grupos de equipo son los de hueso.json, cada pista
//     tiene un centro, un estado y una fila por fecha, cada fila es un foco de hueso.json de ese hueso y esa fecha, el
//     binario y los pintados casan con la malla, no lleva cifras propias, y la marca de «no comparable» casa con los grupos.
//
// Uso:  pnpm test:hueso
import { existsSync, readFileSync, statSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { BANDA_RUIDO, cambioHueso, cambiosPorHueso, filaDeFoco, focoDelInforme, HUECOS, RATIO_FORMA, informeEnFecha, INFORME, nombreHueso, parejasComparables, SIN_DIBUJO, bytesEvo, pasoVivo, tramoAnimable, PRUEBAS_TRATAMIENTO, parejasFocos, recuentoCaptacion, recuentoDensidad, sentidoDensidad, TRATAMIENTO_NUEVO, type DatosDensidad, type DatosHueso, type DatosHueso3D, type DatosHuesoEvo } from '../app/utils/hueso.ts'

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
ok(INFORME.fechas.every((f) => d.pruebas.some((p) => p.fecha === f)), 'las dos fechas del informe son pruebas medidas (el 5 oct llegó con imágenes el 29 dic)')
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
const BLANCA3 = new Set(['malla', 'focos_malla', 'pinta', 'archivo', 'tope_suv', 'hu_rango', 'prof_mm', 'sin_dato', 'tamano_mm', 'voxel_mm', 'focos', 'num', 'suvmax', 'suvpico', 'ml', 'centro', 'caras', 'toca', 'forma', 'vol_ratio', 'cortes', 'cuerpo', 'cabeza', 'hondo'])
const carasPly = (ruta: string) => { const c = readFileSync(ruta).subarray(0, 400).toString('latin1'); return /comment|obj_info/.test(c) ? -1 : Number(/element face (\d+)/.exec(c)?.[1] ?? -1) }
const verticesPly = (ruta: string) => Number(/element vertex (\d+)/.exec(readFileSync(ruta).subarray(0, 400).toString("latin1"))?.[1] ?? -1)
const mal: string[] = []
let piezas = 0, peso = 0
const formas: Record<string, number> = {}
let cabeza = 0
// PNG: los chunks de texto (tEXt, iTXt, zTXt) y EXIF no pueden ir en un corte
const pngConTexto = (ruta: string) => { const b = readFileSync(ruta); let k = 8; while (k < b.length) { const n = b.readUInt32BE(k), t = b.subarray(k + 4, k + 8).toString('latin1'); if (['tEXt', 'iTXt', 'zTXt', 'eXIf'].includes(t)) return true; k += 12 + n } return false }
ok(JSON.stringify(Object.keys(d3).sort()) === '["avisos","cuerpos","fechas","version"]' && d3.version === 2, 'el 3D (versión 2) solo trae version, fechas, cuerpos y avisos')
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
    for (const f of p.focos) {
      if (!filaDeFoco(d, fecha, { ...f, hueso: h })) mal.push(`${fecha} ${h} foco ${f.num}: no es su fila de hueso.json`)
      if (!['suave', 'voxel'].includes(f.forma) || !(f.vol_ratio >= RATIO_FORMA.min && f.vol_ratio <= RATIO_FORMA.max)) mal.push(`${fecha} ${h} foco ${f.num}: forma ${f.forma} ${f.vol_ratio}`)
      formas[f.forma] = (formas[f.forma] ?? 0) + 1
      // un foco a la altura de la cara (por encima de la base del cráneo) no lleva corte ni sitio en el cuerpo, y lo dice
      if (f.cabeza) { if (f.cortes || f.cuerpo) mal.push(`${fecha} ${h} foco ${f.num}: a la altura de la cara y con corte`); cabeza++ }
      else if (JSON.stringify(f.cortes) !== JSON.stringify([`${fecha}/cortes/${f.num}-ax.png`, `${fecha}/cortes/${f.num}-sag.png`]) || !f.cortes!.every((c) => existsSync(`public/hueso-3d/${c}`))) mal.push(`${fecha} ${h} foco ${f.num}: faltan sus cortes`)
      else for (const c of f.cortes!) { peso += statSync(`public/hueso-3d/${c}`).size; if (pngConTexto(`public/hueso-3d/${c}`)) mal.push(`${c}: el PNG lleva texto`) }
      if (!f.cabeza && (!f.cuerpo || f.cuerpo.some((x) => x < 0 || x > 1))) mal.push(`${fecha} ${h} foco ${f.num}: sin sitio en el cuerpo`)
    }
    // el hueso pintado: un SUV y una densidad por vértice de su malla, nada más
    if (!p.pinta || p.pinta.archivo !== `${fecha}/${h}.pinta.u8.gz` || !existsSync(`public/hueso-3d/${p.pinta.archivo}`)) mal.push(`${fecha} ${h}: falta su hueso pintado`)
    else {
      const n = gunzipSync(readFileSync(`public/hueso-3d/${p.pinta.archivo}`)).length
      if (n !== 2 * verticesPly(`public/hueso-3d/${p.malla}`)) mal.push(`${fecha} ${h}: el pintado no casa con su malla (${n})`)
      peso += statSync(`public/hueso-3d/${p.pinta.archivo}`).size
    }
  }
}
// el aviso del 3D se empareja con la lista por (SUVmax, SUVpico, ml): la clave tiene que ser única en cada hueso y fecha
const repes = Object.entries(d.focos).flatMap(([fe, l]) => { const k = l.filter((f) => !f.no_fiable).map((f) => `${fe}|${f.hueso}|${f.suvmax}|${f.suvpico}|${f.ml}`); return k.filter((x, i) => k.indexOf(x) !== i) })
ok(repes.length === 0, `cada foco se distingue por SUVmax, SUVpico y ml${repes.length ? `: repetidos ${repes.join(', ')}` : ''}`)
ok(mal.length === 0, `${piezas} huesos en 3D casan con la lista de focos y con sus mallas${mal.length ? `: ${mal.slice(0, 6).join(' · ')}` : ''}`)
ok(piezas > 0 && peso / piezas < 1024 * 1024, `lo de cada hueso (mallas, cortes y pintado) pesa de media ${Math.round(peso / Math.max(1, piezas) / 1024)} KB (${(peso / 1048576).toFixed(1)} MB en total)`)

ok(!JSON.stringify(d3).includes('elipsoide'), 'ningún foco sale como elipsoide')
console.log(`     formas: ${Object.entries(formas).map(([k, v]) => `${k} ${v}`).join(' · ')} · a la altura de la cara, sin corte: ${cabeza}`)

// ── el cuerpo PET de cada fecha: escala fija, su fichero y sus fotogramas; ninguna cifra medida en él ──
const pesoFecha: Record<string, number> = {}
for (const f of Object.keys(d3.fechas)) {
  const c = d3.cuerpos[f]
  if (!c) { ok(false, `${f}: sin cuerpo PET`); continue }
  const ruta = `public/hueso-3d/${c.archivo}`, giro = `public/hueso-3d/${c.giro.archivo}`
  ok(existsSync(ruta) && existsSync(giro) && !pngConTexto(giro), `${f}: cuerpo y fotogramas en disco, sin texto en el PNG`)
  ok(c.tope_suv === 10 && JSON.stringify(Object.keys(c).sort()) === '["archivo","campo_mm","dim","escala_corte","giro","tope_suv","voxel_mm"]', `${f}: el cuerpo solo lleva su escala fija (SUV ${c.tope_suv}) y su geometría`)
  if (existsSync(ruta)) {
    const n = gunzipSync(readFileSync(ruta)).length
    ok(n === c.dim[0] * c.dim[1] * c.dim[2], `${f}: el volumen tiene ${c.dim.join('×')} vóxeles`)
  }
  pesoFecha[f] = [ruta, giro].filter(existsSync).reduce((a, r) => a + statSync(r).size, 0)
    + Object.values(d3.fechas[f]!).reduce((a, p) => a + [p.malla, p.focos_malla, p.pinta?.archivo ?? '', ...p.focos.flatMap((x) => x.cortes ?? [])].filter((r) => r && existsSync(`public/hueso-3d/${r}`)).reduce((b, r) => b + statSync(`public/hueso-3d/${r}`).size, 0), 0)
}
console.log(`     peso por fecha: ${Object.entries(pesoFecha).map(([f, b]) => `${f} ${(b / 1048576).toFixed(2)} MB`).join(' · ')}`)
ok(Object.values(d3.cuerpos).every((c) => JSON.stringify(c.escala_corte) === JSON.stringify(Object.values(d3.cuerpos)[0]!.escala_corte)), 'la escala de los cortes es la misma en todas las fechas')

// ── evolución: todas las fechas superpuestas sobre el último PET, con pistas de foco y pintado por fecha ──
{
  const e: DatosHuesoEvo = JSON.parse(readFileSync('app/data/hueso-evolucion.json', 'utf-8'))
  const T = e.fechas.length, malE: string[] = []
  let pesoE = 0
  ok(e.version === 1 && JSON.stringify(Object.keys(e).sort()) === '["avisos","comparable","equipos","fechas","huesos","pinta","umbrales","version"]', 'la evolución (versión 1) solo trae sus claves')
  ok(JSON.stringify(e.fechas) === JSON.stringify([...e.fechas].sort()) && e.fechas.every((f) => f in d3.fechas), 'sus fechas van en orden y todas tienen 3D')
  ok(JSON.stringify(e.equipos) === JSON.stringify(e.fechas.map((f) => d.pruebas.find((p) => p.fecha === f)?.grupo)), 'sus grupos de equipo son los de hueso.json')
  ok(e.umbrales.length === T && e.umbrales.every((u, t) => u === Math.max(...e.umbrales.filter((_, k) => e.equipos[k] === e.equipos[t]))), 'el umbral es común dentro de cada equipo')
  ok(e.comparable.length === T - 1 && e.comparable.every((c, i) => c === (e.equipos[i] === e.equipos[i + 1])), 'un tramo es comparable solo entre fechas del mismo grupo')
  ok(!/"(ml|suvmax|suvpico)"/.test(JSON.stringify(e)), 'la evolución no publica cifras propias: las cifras salen de hueso.json')
  const conFocoAlguna = new Set(Object.values(d3.fechas).flatMap((hs) => Object.keys(hs)))
  ok(Object.keys(e.huesos).every((h) => conFocoAlguna.has(h)), 'solo huesos con foco en alguna fecha')
  for (const [h, p] of Object.entries(e.huesos)) {
    const r = (x: string) => `public/hueso-3d/evo/${x}`
    if (p.malla !== `${h}/malla.ply` || p.evo !== `${h}/evo.bin` || !existsSync(r(p.malla)) || !existsSync(r(p.evo))) { malE.push(`${h}: faltan su malla o su binario`); continue }
    if (statSync(r(p.evo)).size !== bytesEvo(p, T)) malE.push(`${h}: el binario no mide lo que dice el JSON`)
    const nv = verticesPly(r(p.malla))
    pesoE += statSync(r(p.malla)).size + statSync(r(p.evo)).size
    if (p.registro.length !== T || p.pintas.length !== T || p.ve.length !== T) malE.push(`${h}: no trae una entrada por fecha`)
    if (!p.registro[T - 1]?.valido) malE.push(`${h}: la referencia no es válida`)
    p.pintas.forEach((x, t) => {
      if (x == null) { if (p.registro[t]?.valido) malE.push(`${h} ${e.fechas[t]}: registrado y sin pintado`); return }
      if (x !== `${h}/pinta-${e.fechas[t]}.u8.gz` || !existsSync(r(x))) { malE.push(`${h}: pintado ${x}`); return }
      if (gunzipSync(readFileSync(r(x))).length !== 2 * nv) malE.push(`${h} ${e.fechas[t]}: el pintado no casa con la malla`)
      pesoE += statSync(r(x)).size
    })
    for (const [i, q] of p.pistas.entries()) {
      if (q.centros.length !== T || q.estado.length !== T || q.num.length !== T) { malE.push(`${h} pista ${i}: no trae una entrada por fecha`); continue }
      if (!q.estado.includes('medida')) malE.push(`${h} pista ${i}: no se mide en ninguna fecha`)
      q.estado.forEach((s, t) => {
        if (!['medida', 'no', 'fuera'].includes(s)) malE.push(`${h} pista ${i}: estado ${s}`)
        if (s !== 'medida' && q.num[t] != null) malE.push(`${h} pista ${i} ${e.fechas[t]}: fila sin medida`)
        if (s === 'medida' && !p.registro[t]?.valido) malE.push(`${h} pista ${i} ${e.fechas[t]}: medida en una fecha sin registro`)
        const n = q.num[t]
        if (n != null) { const f = d.focos[e.fechas[t]!]?.[n - 1]; if (!f || f.hueso !== h || f.no_fiable) malE.push(`${h} pista ${i} ${e.fechas[t]}: la fila ${n} no es un foco suyo`) }
      })
      // ningún foco se sigue de un equipo a otro: una pista solo se mide en fechas de un mismo grupo
      if (new Set(q.estado.flatMap((x, t) => (x === 'medida' ? [e.equipos[t]] : []))).size > 1) malE.push(`${h} pista ${i}: cruza de un equipo a otro`)
      if (q.centros.some((c) => c.some((x, k) => Math.abs(x) > p.tamano_mm[k]! / 2 + 15))) malE.push(`${h} pista ${i}: un centro cae lejos del hueso`)
    }
    // tramos entre equipos (29-dic-26): solo entre fechas de equipo distinto con las dos superpuestas; una pareja lleva fila
    // en los dos extremos; un foco sin pareja, en uno solo y quieto (mismo centro en los dos extremos)
    for (const [j, c] of (p.cruces ?? []).entries()) {
      const t = c.tramo, n0 = c.num[0], n1 = c.num[1]
      if (!(t >= 0 && t < T - 1) || e.comparable[t] || !tramoAnimable(e, p, t)) malE.push(`${h} cruce ${j}: tramo ${t} no es uno entre equipos con las dos fechas superpuestas`)
      if (c.centros.length !== 2 || c.num.length !== 2 || c.robusto.length !== 2) malE.push(`${h} cruce ${j}: no trae dos extremos`)
      if (c.estado === 'pareja' ? n0 == null || n1 == null : c.estado === 'sin_pareja' ? (n0 == null) === (n1 == null) || c.centros[0].some((x, k) => x !== c.centros[1][k]) : true) malE.push(`${h} cruce ${j}: estado ${c.estado} no casa con sus extremos`)
      for (const [e2, n] of [[0, n0], [1, n1]] as const) {
        if (n == null) continue
        const f = d.focos[e.fechas[t + e2]!]?.[n - 1]
        if (!f || f.hueso !== h) malE.push(`${h} cruce ${j}: la fila ${n} del ${e.fechas[t + e2]} no es un foco suyo`)
      }
    }
  }
  ok(malE.length === 0, `${Object.keys(e.huesos).length} huesos con evolución casan con hueso.json y con sus ficheros${malE.length ? `: ${malE.slice(0, 6).join(' · ')}` : ''}`)
  ok(pesoE / Math.max(1, Object.keys(e.huesos).length) < 1.5 * 1024 * 1024, `la evolución de cada hueso pesa de media ${Math.round(pesoE / Math.max(1, Object.keys(e.huesos).length) / 1024)} KB`)
}

// ── la página no lee cifras de una imagen: ni readPixels ni getImageData, salvo la sonda de color de 1 píxel ──
for (const comp of ['app/components/HuesoPet.client.vue', 'app/components/HuesoSolo.client.vue', 'app/pages/hueso.vue']) {
  const src = readFileSync(comp, 'utf-8')
  const sondas = (src.match(/getImageData\(0, 0, 1, 1\)/g) ?? []).length
  ok(!/readPixels/.test(src) && (src.match(/getImageData/g) ?? []).length === sondas, `${comp}: ninguna cifra sale de la imagen`)
}

// ── procedencia: lo que viene del 3D (pieza.focos, d3.fechas) no pinta cifras; las cifras salen de hueso.json por filaDeFoco ──
{
  const src = readFileSync('app/pages/hueso.vue', 'utf-8')
  const suyos = src.match(/<ol[^>]*hue__suyos[\s\S]*?<\/ol>/)?.[0] ?? ''
  ok(suyos !== '' && !/\bf\.(suvpico|suvmax|ml)\b/.test(suyos) && /filaDe3D\(/.test(suyos), 'lista de focos del hueso 3D: cifras de hueso.json, ninguna de hueso3d.json')
  const marcas = src.match(/const marcasPet = [\s\S]*?\n\}\)\)\)/)?.[0] ?? ''
  ok(marcas !== '' && !/\bf\.(suvpico|suvmax|ml)\b/.test(marcas) && /fila\.suvpico/.test(marcas), 'aros del PET: su título lleva la cifra de hueso.json')
}

// ── tratamiento actual (29-dic-2026): pares de antes y después, densidad en el mismo equipo, captación entre equipos ──
{
  const dD: DatosDensidad = JSON.parse(readFileSync('app/data/hueso-densidad.json', 'utf-8'))
  const BL = new Set(['version', 'fechas', 'banda_hu', 'n_huesos_banda', 'cambio_global_hu', 'n_huesos_global', 'focos', 'num', 'hueso', 'rel', 'delta_rel', 'fuera_de_campo', 'registro_no_fiable', 'avisos'])
  const malas: string[] = []
  const mira2 = (x: unknown) => { if (Array.isArray(x)) return x.forEach(mira2); if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (!BL.has(k)) malas.push(k); mira2(v) } }
  mira2(dD)
  ok(malas.length === 0, `densidad: solo claves de la lista blanca ${malas.join(', ')}`)
  ok(dD.fechas.length === 2 && dD.fechas[0]! < TRATAMIENTO_NUEVO.inicio && dD.fechas[1]! > TRATAMIENTO_NUEVO.inicio, 'densidad: una fecha antes y otra después del inicio del tratamiento')
  const par = PRUEBAS_TRATAMIENTO.find((p) => p.par === 'medido')
  ok(!!par && par.antes === dD.fechas[0] && par.despues === dD.fechas[1], 'densidad: el par medido es el de la tabla de pruebas')
  ok(dD.focos.every((f) => f.fuera_de_campo || f.registro_no_fiable || (Array.isArray(f.rel) && f.rel.every(Number.isInteger) && Number.isInteger(f.delta_rel))), 'densidad: cifras enteras')
  ok(dD.focos.every((f) => f.hueso in d.huesos), 'densidad: cada foco cae en un hueso de hueso.json')
  const ultimoPet = d.pruebas.map((p) => p.fecha).sort().at(-1)!
  ok(dD.fechas[1] === ultimoPet, 'densidad: los focos son los del último PET, el de la fecha de después')
  const r = recuentoDensidad(dD)
  ok(r.mas + r.igual + r.menos + r.sin === dD.focos.length, 'densidad: el recuento suma todos los focos')
  ok(sentidoDensidad({ num: 1, hueso: 'x', rel: [0, 50], delta_rel: 50 }, 20) === 'mas' && sentidoDensidad({ num: 1, hueso: 'x', rel: [0, 10], delta_rel: 10 }, 20) === 'igual'
     && sentidoDensidad({ num: 1, hueso: 'x', rel: [0, -50], delta_rel: -50 }, 20) === 'menos' && sentidoDensidad({ num: 1, hueso: 'x', rel: [0, 50], delta_rel: 50 }, null) === null,
     'densidad: más / parecido / menos con la banda; sin banda no se clasifica')
  const antes = d.pruebas.map((p) => p.fecha).filter((f) => f < TRATAMIENTO_NUEVO.inicio).sort().at(-1)!
  const g = (f: string) => d.pruebas.find((p) => p.fecha === f)!.grupo
  ok(g(antes) != null && g(antes) === g(ultimoPet), 'captación: el último PET de antes y el de después son del mismo equipo')
  const c = recuentoCaptacion(d, antes, ultimoPet)!
  ok(c != null, 'captación: el par es del mismo equipo')
  ok(c.huesos.every((x) => !d.huesos[x.hueso]!.no_fiable), 'captación: nunca un hueso no fiable')
  ok(c.huesos.every((x) => x.sentido !== 'nuevo' || (x.pctMax == null && x.pctPico == null)), 'captación: un hueso sin foco antes no lleva porcentaje')
  ok(c.huesos.filter((x) => x.sentido === 'igual').every((x) => cambioHueso(d, x.hueso, antes, ultimoPet)!.dentro), '«sin cambio medible» exige el máximo dentro de su banda')
  ok(c.baja + c.igual + c.sube + c.discordante + c.nuevo === c.huesos.length && c.focos.every(Number.isInteger), 'captación: el recuento cuadra')
  ok(recuentoCaptacion(d, '2026-09-08', ultimoPet) === null, 'captación: entre equipos distintos no se cuenta')
  {
    // una sola regla en la página (cabos de /hueso, 31-dic-2026): la lista «Por hueso» usa la clasificación de la sección
    const lista = cambiosPorHueso(d, antes, ultimoPet)
    ok(c.huesos.every((x) => lista[x.hueso]?.sentido === x.sentido), 'lista «Por hueso»: misma etiqueta que la sección del tratamiento')
    ok(['humerus_right', 'vertebrae_T4', 'rib_left_11'].every((h) => lista[h]?.sentido === 'nuevo' && lista[h]?.pctMax == null),
      'lista «Por hueso»: húmero dcho., D4 y costilla 11 izq. sin porcentaje (sin foco listado el 5-oct)')
    const vue = readFileSync('app/pages/hueso.vue', 'utf-8')
    ok(vue.includes('cambiosPorHueso(') && /sentido === 'nuevo'/.test(vue) && /sentido === 'discordante'/.test(vue),
      'hueso.vue: cambio() sale de cambiosPorHueso y trata «nuevo» y «discordante»')
    ok(!readFileSync('app/utils/hueso.ts', 'utf-8').includes('su basal está a nivel de fondo'), 'hueso.ts: sin la justificación falsa de «nuevo»')
    const solo = readFileSync('app/components/HuesoSolo.client.vue', 'utf-8')
    // Miriam, 31-dic-2026: «apaga los cruces entre equipos»
    const evo: DatosHuesoEvo = JSON.parse(readFileSync('app/data/hueso-evolucion.json', 'utf-8'))
    ok(Object.values(evo.huesos).every((p) => (p.cruces ?? []).length === 0), 'visor: ningún cruce entre equipos en el JSON publicado')
    ok(evo.comparable.every((c, t) => c || Object.values(evo.huesos).every((p) => !tramoAnimable(evo, p, t))), 'visor: un tramo entre equipos no se anima (salto con fundido)')
    ok(!solo.includes('muestra dónde sigue cada foco') && !vue.includes('dónde sigue cada foco') && !vue.includes('malla rayada'), 'visor: ni la página ni el visor dicen que se sigue cada foco entre equipos')
    {
      // reproduce el bucle de tic(): de cualquier fecha a cualquier otra, con pasos de 60 fps y de 10 fps,
      // nunca se queda con fracción dentro de un tramo entre equipos (si no, se ocultan los focos a mitad)
      const T = evo.fechas.length, malP: string[] = []
      for (const dt of [1 / 60, 0.1, 0.37]) for (let ini = 0; ini < T; ini++) for (let meta = 0; meta < T; meta++) {
        let vivo = ini, n = 0
        while (vivo !== meta && n++ < 10000) {
          const sube = meta > vivo, de = sube ? Math.floor(vivo) : Math.ceil(vivo) - 1
          if (!evo.comparable[de] && Number.isInteger(vivo)) vivo = sube ? de + 1 : de
          else vivo = pasoVivo(vivo, meta, dt * 0.8)
          if (!Number.isInteger(vivo) && !evo.comparable[Math.floor(vivo)]) { malP.push(`${ini}→${meta} dt ${dt}: ${vivo}`); break }
        }
        if (vivo !== meta) malP.push(`${ini}→${meta} dt ${dt}: no llega`)
      }
      ok(!malP.length, `visor: el cambiador nunca entra con fracción en un tramo entre equipos${malP.length ? ' — ' + malP.slice(0, 3).join('; ') : ''}`)
    }
    ok(vue.includes('BANDA_PICO.baja') && vue.includes('SUVpico de ${num(pico(ficha.h') && !vue.includes('cuánto cambia su SUVmax') && !vue.includes('un cambio de SUVmax entre'), 'lista: la nota, la ficha y «Cómo se lee» nombran las dos medidas que usa el rótulo')
    {
      // el test busca cadenas y no compila la página: un nombre declarado dos veces rompía el build y salía en verde (31-dic)
      const dup = (src: string) => { const n = [...src.matchAll(/^(?:const|let|function)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]!); return n.filter((x, i) => n.indexOf(x) !== i) }
      const dv = dup(vue), ds = dup(solo)
      ok(!dv.length && !ds.length, `página y visor: ningún nombre de primer nivel declarado dos veces${dv.length || ds.length ? ' — ' + [...dv, ...ds].join(', ') : ''}`)
    }
    ok(!vue.includes('para que su tamaño se compare') && !vue.includes('so that its size can be compared'), 'visor: la nota no promete que el tamaño de la zona medida se compare')
  }
  {
    const ev: DatosHuesoEvo = JSON.parse(readFileSync('app/data/hueso-evolucion.json', 'utf-8'))
    const f = parejasFocos(d, ev, antes, ultimoPet)!
    const compF = readFileSync('app/components/HuesoTratamiento.vue', 'utf-8')
    ok(f != null && f.parejas.length > 0, 'foco a foco: hay parejas entre los dos PET del mismo equipo')
    ok(f.parejas.every((x) => d.focos[antes]![x.num[0] - 1]!.hueso === x.hueso && d.focos[ultimoPet]![x.num[1] - 1]!.hueso === x.hueso), 'foco a foco: cada número es un foco de ese hueso en su fecha')
    ok(f.parejas.every((x) => !d.huesos[x.hueso]!.no_fiable), 'foco a foco: nunca un hueso no fiable')
    ok(new Set(f.parejas.map((x) => x.num.join('-'))).size === f.parejas.length, 'foco a foco: ninguna pareja repetida')
    ok(f.baja + f.baja_debil + f.igual + f.sube + f.sube_debil + f.discordante === f.parejas.length && Number.isInteger(f.soloAntes) && Number.isInteger(f.soloDespues), 'foco a foco: el recuento cuadra')
    ok(f.parejas.filter((x) => x.sentido === 'igual').every((x) => x.pctMax >= BANDA_RUIDO.baja && x.pctMax <= BANDA_RUIDO.sube), '«sin cambio medible» foco a foco exige el máximo dentro de su banda')
    ok(f.parejas.every((x) => (x.sentido !== 'sube' && x.sentido !== 'baja') || (!x.pequeno && !x.vecino && !x.partido)), 'foco a foco: «pasa QIBA o PERCIST» nunca lleva marca')
    ok(f.parejas.filter((x) => x.sentido === 'sube' || x.sentido === 'baja').every((x) => Math.abs(x.pctMax) >= 28 || Math.abs(x.pctPico) >= 30), 'foco a foco: «pasa QIBA o PERCIST» pasa un criterio de consenso')
    // verificación, 31-dic-2026: todo foco de cada fecha cae en una casilla, y un foco que se parte no sale como «claro»
    const nDespues = new Set(f.parejas.map((x) => x.num[1])).size
    ok(f.parejas.length + f.soloAntes + f.sinAlinear[0] + f.sinPista[0] === f.total[0] && nDespues + f.soloDespues + f.enHuella + f.sinAlinear[1] + f.sinPista[1] === f.total[1], `foco a foco: parejas, sin pareja y sin seguir suman todos los focos de cada fecha (${f.total.join(' y ')})`)
    const l2 = f.parejas.find((x) => x.hueso === 'vertebrae_L2')
    ok(!l2 || l2.partido, 'foco a foco: L2 (el foco de octubre se parte en diciembre) sale marcado como partido')
    ok(f.parejas.every((x) => !x.concentrada || [d.focos[antes]![x.num[0] - 1], d.focos[ultimoPet]![x.num[1] - 1]].some((y) => y?.aviso?.includes('concentrada'))), 'foco a foco: la marca de captación concentrada sale de su aviso')
    ok(f.parejas.every((x) => x.pequeno === (Math.min(...x.ml) < 1)), 'foco a foco: la marca de foco pequeño vale igual en las dos fechas')
    ok(/No valora cómo va el tratamiento\./.test(compF) && compF.indexOf('No valora cómo va el tratamiento') < compF.indexOf('class="ht__bloque"'), 'la sección lleva arriba, antes del primer bloque, el aviso de que no es una valoración')
    ok(!/(?<![.\w])(nuevos?|desaparec\w*|resuelt\w*|cambio real|significativ\w*)(?![\w:])/i.test(compF.replace(/<style[\s\S]*$/, '').replace(/\/\*\*[\s\S]*?\*\//g, '')), 'foco a foco: sin «nuevo», «desaparecido», «resuelto» ni «cambio real»')
    ok(parejasFocos(d, ev, '2026-09-08', ultimoPet) === null, 'foco a foco: entre equipos distintos no se empareja')
  }
  const comp = readFileSync('app/components/HuesoTratamiento.vue', 'utf-8')
  const texto = comp.replace(/<style[\s\S]*$/, '').replace(/\/\*\*[\s\S]*?\*\//g, '')
  ok(!/\b(respuesta|responde|progresi[oó]n|progresa|mejora|empeora|curaci[oó]n|response|progress|improv|worsen|healing)\b/i.test(texto), 'tratamiento: ningún veredicto en el texto')
  ok(/zoledr/i.test(texto) && /flare/i.test(texto), 'tratamiento: el aviso de zoledrónico y flare está al lado de la densidad')
}

if (fallos) { console.log(`\n❌ hueso: ${fallos} fallo(s)`); process.exit(1) }
console.log('\n✅ hueso en verde')
