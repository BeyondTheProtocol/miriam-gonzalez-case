// Test de privacidad: nada publicado junta una fecha FUTURA con día y un lugar.
//
// Por qué: una cita futura con su sitio («pruebas la semana del 28-sep» junto a «VHIO»)
// dice dónde encontrar a Miriam, y hay acoso activo. El 25-sep-2026 el panel /datos estuvo
// a punto de publicarlo en la tarjeta, en el estado actual y en el caso.json descargable; lo
// paró una revisión a mano. Regla: una cita futura va como mucho con el MES («previsto en
// oct 2026»); el día se publica cuando ya ha pasado.
//
// Qué mira: los datos y textos fuente (app/data, public, i18n, content) y, si existe, lo
// generado por `nuxt generate` (.output/public), que es lo que de verdad se sirve.
// Una fecha con día, posterior a hoy, con un lugar a menos de VENTANA caracteres → fallo.
//
// Uso:  pnpm test:citas-futuras          (CITAS_HOY=2026-09-25 para fijar «hoy»)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const VENTANA = 160
const MAX_BYTES = 5 * 1024 * 1024
const EXT = /\.(json|html|md|txt|ts|vue)$/i

const MESES: Record<string, number> = {
  ene: 1, enero: 1, jan: 1, january: 1,
  feb: 2, febrero: 2, february: 2,
  mar: 3, marzo: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6, june: 6,
  jul: 7, julio: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  sep: 9, sept: 9, septiembre: 9, september: 9,
  oct: 10, octubre: 10, october: 10,
  nov: 11, noviembre: 11, november: 11,
  dic: 12, diciembre: 12, dec: 12, december: 12,
}
const M = Object.keys(MESES).sort((a, b) => b.length - a.length).join('|')

// Lugares donde se la puede encontrar. Nombres propios y genéricos de centro sanitario.
const LUGAR = new RegExp(
  [
    'VHIO', 'HUVH', "Vall d['’]Hebron", 'Vall d Hebron', 'CETIR', 'Morales Meseguer',
    'Quir[oó]n', 'hospital',
    '(?<!lectura\\s)(?<!progresi[oó]n\\s)(?<!respuesta\\s)(?<!informaci[oó]n\\s)(?<!decisi[oó]n\\s)(?<!pr[aá]ctica\\s)(?<!historia\\s)(?<!ficha\\s)(?<!evoluci[oó]n\\s)(?<!relevancia\\s)\\bcl[ií]nica\\b',
    '\\bclinic\\b', 'Barcelona', 'Murcia', 'Madrid',
  ].join('|'),
  'i',
)

type Fecha = { y: number | undefined, m: number, d: number, txt: string, idx: number }

const RANGOS: { tipo: 'cross_es' | 'cross_en' | 'dias_es' | 'dias_en', rx: RegExp }[] = [
  { tipo: 'cross_es', rx: new RegExp(`\\b(\\d{1,2})(?:\\s+de\\s+|[-\\s]+)(${M})\\.?\\s*(?:[–—-]|\\bal\\b|\\ba\\b|\\bto\\b)\\s*(\\d{1,2})(?:\\s+de\\s+|[-\\s]+)(${M})\\.?(?:\\s+de\\s+|[- ,\\s]+)(20\\d\\d)\\b`, 'gi') },
  { tipo: 'cross_en', rx: new RegExp(`\\b(${M})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:[–—-]|\\bto\\b)\\s*(${M})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)\\b`, 'gi') },
  { tipo: 'dias_es', rx: new RegExp(`\\b(\\d{1,2})\\s*(?:[–—-]|\\bal\\b|\\ba\\b|\\bto\\b)\\s*(\\d{1,2})\\s+(?:de\\s+)?(${M})\\.?(?:\\s+de\\s+|[- ,\\s]+)(20\\d\\d)\\b`, 'gi') },
  { tipo: 'dias_en', rx: new RegExp(`\\b(${M})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:[–—-]|\\bto\\b)\\s*(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)\\b`, 'gi') },
]

function enmascara(s: string, start: number, len: number): string {
  return s.slice(0, start) + ' '.repeat(len) + s.slice(start + len)
}

function fechas(texto: string): Fecha[] {
  const out: Fecha[] = []
  let work = texto
  const add = (y: number | undefined, m: number, d: number, txt: string, idx: number) => {
    if (!m || m < 1 || m > 12 || d < 1 || d > 31) return
    const dt = new Date(Date.UTC(y ?? 2024, m - 1, d))
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return
    out.push({ y, m, d, txt, idx })
  }
  // Rangos contiguos pegados a un año explícito (no heredan año de otra fecha ni de hoy).
  for (const { tipo, rx } of RANGOS) {
    for (const x of work.matchAll(rx)) {
      const idx = x.index!
      if (tipo === 'cross_es') {
        const y = +x[5]
        add(y, MESES[x[2].toLowerCase()], +x[1], x[0], idx)
        add(y, MESES[x[4].toLowerCase()], +x[3], x[0], idx)
      }
      else if (tipo === 'cross_en') {
        const y = +x[5]
        add(y, MESES[x[1].toLowerCase()], +x[2], x[0], idx)
        add(y, MESES[x[3].toLowerCase()], +x[4], x[0], idx)
      }
      else if (tipo === 'dias_es') {
        const y = +x[4], m = MESES[x[3].toLowerCase()]
        add(y, m, +x[1], x[0], idx)
        add(y, m, +x[2], x[0], idx)
      }
      else {
        const y = +x[4], m = MESES[x[1].toLowerCase()]
        add(y, m, +x[2], x[0], idx)
        add(y, m, +x[3], x[0], idx)
      }
      work = enmascara(work, idx, x[0].length)
    }
  }
  // ISO con día: 2026-10-01
  for (const x of work.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) {
    add(+x[1], +x[2], +x[3], x[0], x.index!)
    work = enmascara(work, x.index!, x[0].length)
  }
  // Numérica DD/MM/YYYY o DD-MM-YYYY
  for (const x of work.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d\d)\b/g)) {
    add(+x[3], +x[2], +x[1], x[0], x.index!)
    work = enmascara(work, x.index!, x[0].length)
  }
  // 1-oct, 1 oct 2026, 1 de octubre (de 2026), semana del 28-sep, 1st Oct 2027
  for (const x of work.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:[–—-]|\\s+de\\s+|\\s+)(${M})\\b\\.?(?:(?:[–—-]|\\s+de\\s+|,?\\s+)(20\\d\\d))?`, 'gi'))) {
    add(x[3] ? +x[3] : undefined, MESES[x[2].toLowerCase()], +x[1], x[0], x.index!)
    work = enmascara(work, x.index!, x[0].length)
  }
  // Oct 1, October 1(st), 2026
  for (const x of work.matchAll(new RegExp(`\\b(${M})\\.?\\s+(\\d{1,2})(?:[–—-]\\d{1,2})?(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d\\d))?`, 'gi'))) {
    add(x[3] ? +x[3] : undefined, MESES[x[1].toLowerCase()], +x[2], x[0], x.index!)
    work = enmascara(work, x.index!, x[0].length)
  }
  return out
}

function esFuturaOSinAnio(f: Fecha, hoy: Date): 'futura' | 'sin-anio' | null {
  if (f.y === undefined) return 'sin-anio'
  const t = Date.UTC(f.y, f.m - 1, f.d)
  const h = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate())
  return t > h ? 'futura' : null
}

function hoyMadrid(): Date {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  return new Date(`${parts}T00:00:00Z`)
}

export function hallazgos(texto: string, hoy: Date): string[] {
  const res: string[] = []
  for (const f of fechas(texto)) {
    const tipo = esFuturaOSinAnio(f, hoy)
    if (!tipo) continue
    const ini = Math.max(0, f.idx - VENTANA)
    const trozo = texto.slice(ini, f.idx + f.txt.length + VENTANA)
    const lugar = trozo.match(LUGAR)
    if (lugar) res.push(`«${f.txt}» (${tipo === 'sin-anio' ? 'sin año explícito' : 'futura'}) junto a «${lugar[0]}»: …${trozo.replace(/\s+/g, ' ').slice(0, 220)}…`)
  }
  return res
}

function* ficheros(dir: string): Generator<string> {
  if (!existsSync(dir)) return
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, n.name)
    if (n.isDirectory()) {
      if (n.name === 'node_modules' || n.name.startsWith('.git')) continue
      yield* ficheros(p)
    }
    else if (EXT.test(n.name) && statSync(p).size <= MAX_BYTES) yield p
  }
}

// ── autotest de la lógica (fecha fija, sin depender del repo) ──
let fallos = 0
const ok = (cond: boolean, msg: string) => { console.log(`  ${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++ }
const H = new Date(Date.UTC(2026, 8, 25))
ok(hallazgos('Pruebas la semana del 28-sep en el VHIO.', H).length === 1, 'detecta «28-sep» + VHIO')
ok(hallazgos('Primera dosis el 1-oct (Vall d’Hebron).', H).length === 1, 'detecta «1-oct» + Vall d’Hebron')
ok(hallazgos('{"inicio":"2026-10-01","centro":"HUVH"}', H).length === 1, 'detecta ISO futura + HUVH en JSON')
ok(hallazgos('First dose on Oct 1 at the hospital.', H).length === 1, 'detecta «Oct 1» + hospital (EN)')
ok(hallazgos('Biopsia del 18-ago en el VHIO.', H).length === 1, 'fail-closed: fecha sin año + lugar se rechaza (no asume pasado)')
ok(hallazgos('Biopsia del 18-ago-2026 en el VHIO.', H).length === 0, 'una fecha PASADA con año explícito y lugar no cuenta')
ok(hallazgos('Primera dosis prevista en oct 2026 (VHIO).', H).length === 0, 'solo el MES no cuenta')
ok(hallazgos('Revisión el 2-oct.', H).length === 0, 'fecha futura SIN lugar no cuenta')
// Rollover 2027 + rangos contiguos
const H27 = new Date(Date.UTC(2027, 0, 1))
ok(hallazgos('Pruebas del 15-ene al 18-ene-2027 en el VHIO.', H27).length === 2, 'detecta rango contiguo futuro en 2027 + VHIO')
ok(hallazgos('Pruebas del 8–9 abr 2026 en el VHIO.', H27).length === 0, 'permite rango contiguo pasado con año explícito')
ok(hallazgos('Tests on Apr 8–9, 2026 at the hospital.', H27).length === 0, 'permite rango contiguo EN pasado con año explícito')
ok(hallazgos('Cita el 15-ene (vs TC 20-dic-2026) en el VHIO.', H27).length === 1, 'no hereda año de otra fecha vecina (fail-closed)')
ok(hallazgos('Control el 01-10-2027 en el VHIO.', H27).length === 1, 'detecta fecha numérica DD-MM-YYYY futura con guiones')
ok(hallazgos('Screening from 1 to 6 October 2026 at the hospital.', H27).length === 0, 'permite rango EN «1 to 6 October 2026» pasado')
ok(hallazgos('Visit Oct 1st–3rd, 2026 at the hospital.', H27).length === 0, 'permite rango EN con ordinales pasado')
ok(hallazgos('Revisión el 31-feb-2027 en el VHIO.', H27).length === 0, 'ignora fecha inválida de calendario (31-feb-2027)')
ok(hallazgos("Del 15 de julio al 9 de septiembre de 2026, en Vall d'Hebron.", H27).length === 0, 'permite rango ES con «de 2026» pasado')
ok(hallazgos('Cita el 15-ene en la clínica.', H27).length === 1, 'sigue detectando «la clínica» con fecha sin año')
ok(hallazgos('Appointment on Oct 5 at the clinic.', H27).length === 1, 'sigue detectando «the clinic» con fecha sin año')
ok(hallazgos('lectura clínica del 5 oct', H27).length === 0, 'no confunde adjetivo «lectura clínica» con lugar')
ok(hallazgos('Clinical trials on Oct 5', H27).length === 0, 'no confunde «Clinical trials» con «clinic»')

// ── el repo ──
const hoy = process.env.CITAS_HOY ? new Date(`${process.env.CITAS_HOY}T00:00:00Z`) : hoyMadrid()
const raices = ['app/data', 'app/pages', 'app/components', 'public', 'i18n', 'content', '.output/public']
let vistos = 0
for (const r of raices) {
  for (const f of ficheros(r)) {
    vistos++
    for (const h of hallazgos(readFileSync(f, 'utf-8'), hoy)) ok(false, `${f}: ${h}`)
  }
}
ok(vistos > 0, `se revisaron ${vistos} ficheros (${raices.filter(existsSync).join(', ')})`)

console.log(fallos ? `\n❌ ${fallos} fallo(s): una cita futura con día va como mucho con el mes` : '\n✅ ninguna cita futura con día junto a un lugar')
process.exit(fallos ? 1 : 0)
