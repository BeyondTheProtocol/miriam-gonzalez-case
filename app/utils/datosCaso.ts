/**
 * datosCaso — tipos y ayudas del panel clínico público /datos.
 *
 * El dato llega YA validado desde Polaris (`tools/caso_publico.py` → app/data/caso.json):
 * cada cifra con su fuente y su sello, y las fechas de la cronología con su precisión.
 * Aquí solo se dibuja: ninguna cifra se calcula ni se redondea más allá de lo que se dice.
 */

export type Lang = 'es' | 'en'
export type Texto = string | { es: string; en?: string }

export interface Punto {
  f: string // fecha ISO
  v: number
  lo: number | null
  hi: number | null
  ref_de: 'informe' | 'banda'
  fuera: 'alto' | 'bajo' | 'fuera' | null
  /** «<15»: el laboratorio solo dice que está por debajo (o encima) de ese límite; `v` es el límite */
  cmp?: '<' | '>'
  /** el informe imprime un rango por fase del ciclo; este es el de esa fase (MD Anderson: folicular) */
  ref_fase?: Texto
}
export interface Analito {
  key: string
  nombre: string
  unidad: string
  ref: { low: number; high: number } | null
  puntos: Punto[]
}
export interface Evento {
  id: string
  fecha_texto: string
  desde: string
  hasta: string
  precision: 'dia' | 'mes' | 'anio'
  etiqueta: string
  clase: string | null
  dibujar: boolean
  destacado: boolean
  titulo: { es: string; en?: string }
  enlace?: string | null
}

export const txtCaso = (v: Texto | null | undefined, lang: Lang): string => {
  if (v == null) return ''
  if (typeof v === 'string') return v
  return (lang === 'en' ? v.en : undefined) ?? v.es
}

/** Desde cuándo cuentan las cifras de analíticas del panel («N valores de M extracciones desde
 *  diciembre de 2023»). Una sola ventana para todo el panel: antes Cielo contaba desde aquí y Dias desde
 *  el diagnóstico, y las dos cifras se leían como si fueran la misma (18-oct-2026). */
export const DESDE_ANALITICAS = '2023-12-01'

/** Día → milisegundos UTC (sin zona: una fecha clínica no tiene hora). */
export const msFecha = (iso: string): number => {
  const [a, m, d] = iso.split('-').map(Number)
  return Date.UTC(a, (m || 1) - 1, d || 1)
}

/** Fecha ISO parcial de fuente.json («2024», «2024-02», «2024-02-15») → [desde, hasta]. */
export const rangoParcial = (iso: string | null | undefined): [number, number] | null => {
  if (!iso) return null
  const p = String(iso).split('-').map(Number)
  if (p.length === 1) return [Date.UTC(p[0], 0, 1), Date.UTC(p[0], 11, 31)]
  if (p.length === 2) return [Date.UTC(p[0], p[1] - 1, 1), Date.UTC(p[0], p[1], 0)]
  const x = Date.UTC(p[0], p[1] - 1, p[2])
  return [x, x]
}

const MESES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MESES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const fechaCorta = (iso: string, lang: Lang): string => {
  const [a, m, d] = iso.split('-').map(Number)
  const mes = (lang === 'en' ? MESES_EN : MESES_ES)[(m || 1) - 1]
  if (!d) return lang === 'en' ? `${mes} ${a}` : `${mes} ${a}`
  return lang === 'en' ? `${mes} ${d}, ${a}` : `${d} ${mes} ${a}`
}
export const mesCorto = (mes0: number, lang: Lang) => (lang === 'en' ? MESES_EN : MESES_ES)[mes0]

/** Una línea de `lineas` de caso.json tal como la usa «Tratamiento» (no se tipa todo el JSON). */
export interface LineaCaso {
  id: string
  tratamiento: Texto
  inicio: string
  fin?: string | null
  sello?: string
}

/** Lo que enseña «Tratamiento» hoy. `enCurso` distingue una línea sistémica activa (`valor` es su id: «4L») de los
 *  casos «sin línea sistémica» (`valor` es la frase). */
export interface TratamientoHoy {
  valor: string
  detalle: string
  fecha: string
  sello?: string
  notaSello?: string
  enCurso: boolean
}

/**
 * «Tratamiento» de hoy, UNA sola vez para toda la web: la cifra de /datos (sección «Hoy») y la línea «Ahora» de la home
 * salen de aquí, así que no pueden contar dos cosas distintas (rediseño F5, 23-oct-2026; antes vivía dentro de datos.vue).
 * `hoyMs` es la fecha de `generado` de caso.json, no la del reloj: el HTML prerenderizado no caduca a medianoche.
 *
 * Con una línea sistémica en curso: su id, su tratamiento (hasta el primer « (») y «desde <inicio>». Sin ella: «sin línea
 * sistémica» (no «sin tratamiento»: la supresión ovárica sigue; lo vio comite-medico), con el plan futuro aparte.
 */
export function tratamientoHoy(lineas: readonly LineaCaso[], hoyMs: number, lang: Lang): TratamientoHoy {
  const L = (es: string, en: string) => (lang === 'en' ? en : es)
  const corto = (v: Texto) => txtCaso(v, lang).split(' (')[0]!
  const sistemicas = lineas.filter((l) => /^\d+L$/i.test(l.id))
  const actual = sistemicas.find((l) => { const i = rangoParcial(l.inicio); const f = l.fin ? rangoParcial(l.fin) : null; return i && i[0] <= hoyMs && (!f || f[1] >= hoyMs) })
  if (actual) {
    return { valor: actual.id, detalle: corto(actual.tratamiento), fecha: L(`desde ${fechaCorta(actual.inicio, 'es')}`, `since ${fechaCorta(actual.inicio, 'en')}`), sello: actual.sello, enCurso: true }
  }
  const proxima = sistemicas.find((l) => { const i = rangoParcial(l.inicio); return i && i[0] > hoyMs })
  const ultimaTerminada = [...sistemicas].filter((l) => l.fin && rangoParcial(l.fin)![1] < hoyMs).pop()
  const fondo = lineas.some((l) => l.id === 'LHRHa' && !l.fin) ? L('Goserelina en curso. ', 'Goserelin ongoing. ') : ''
  // solo el mes de una cita futura (seguridad): «previsto en oct 2026», no «el»
  const prep = proxima && /^\d{4}-\d{2}$/.test(proxima.inicio) ? 'en' : 'el'
  const prox = proxima ? L(`Próximo: ${corto(proxima.tratamiento)}, previsto ${prep} ${fechaCorta(proxima.inicio, 'es')}.`, `Next: ${corto(proxima.tratamiento)}, planned for ${fechaCorta(proxima.inicio, 'en')}.`) : ''
  return {
    valor: L('Sin línea sistémica', 'No systemic line'),
    detalle: fondo + prox,
    fecha: ultimaTerminada ? L(`desde ${fechaCorta(ultimaTerminada.fin!, 'es')} (fin de la ${ultimaTerminada.id})`, `since ${fechaCorta(ultimaTerminada.fin!, 'en')} (end of ${ultimaTerminada.id})`) : '',
    // el hecho (fin de la línea) lleva su sello; el plan futuro va aparte, marcado como «lo dice Miriam»
    sello: ultimaTerminada?.sello,
    notaSello: proxima?.sello,
    enCurso: false,
  }
}

/** Número con coma decimal en español; sin inventar decimales. */
export const numCaso = (v: number, lang: Lang, dec?: number): string => {
  const s = dec == null ? String(v) : v.toFixed(dec)
  return lang === 'es' ? s.replace('.', ',') : s
}

/** El valor como lo escribe el informe: con su «<» si el laboratorio solo da un límite. */
export const valCaso = (p: Pick<Punto, 'v' | 'cmp'>, lang: Lang): string => `${p.cmp ?? ''}${numCaso(p.v, lang)}`

/** Veces el límite superior normal del informe de ESE punto (null si no hay LSN). */
export const xlsn = (p: Punto): number | null => (p.hi && p.hi > 0 ? p.v / p.hi : null)

/** Formatea ×LSN con 2 decimales en [1,00..1,09] (evita redondear AST 1,03× a «1× ▲») y 1 decimal fuera. */
export const fmtLsn = (v: number, lang: Lang): string => {
  if (v >= 1.0 && v < 1.095) return numCaso(Math.round(v * 100) / 100, lang, 2)
  return numCaso(Math.round(v * 10) / 10, lang, 1)
}

export const buscarAnalito = (grupos: Record<string, { analitos: Analito[] }>, key: string) => {
  for (const g of Object.values(grupos)) {
    const a = g.analitos.find((x) => x.key === key)
    if (a) return a
  }
  return null
}

/** Coordenada redondeada a centésimas: Node y el navegador no dan el mismo último decimal en
 *  log10, y esa diferencia rompía la hidratación del SVG (atributos distintos servidor/cliente). */
export const rc = (v: number) => Math.round(v * 100) / 100

/** Escala logarítmica acotada (×LSN). */
export const logEscala = (min: number, max: number, y0: number, y1: number) => {
  const l0 = Math.log10(min)
  const l1 = Math.log10(max)
  return (v: number) => rc(y0 + ((Math.log10(Math.min(Math.max(v, min), max)) - l0) / (l1 - l0)) * (y1 - y0))
}
export const linEscala = (d0: number, d1: number, r0: number, r1: number) => (v: number) =>
  rc(r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0))

/** Marcadores por forma (la regla del sitio: el color nunca es la única señal). */
export type Forma = 'circulo' | 'cuadrado' | 'triangulo' | 'rombo' | 'aspa' | 'estrella' | 'banderin'
export const pathForma = (forma: Forma, x0: number, y0: number, r0: number): string =>
  _pathForma(forma, rc(x0), rc(y0), rc(r0)).replace(/-?\d+\.\d{3,}/g, (m) => String(rc(Number(m))))
const _pathForma = (forma: Forma, x: number, y: number, r: number): string => {
  switch (forma) {
    case 'cuadrado':
      return `M${x - r},${y - r}h${2 * r}v${2 * r}h${-2 * r}Z`
    case 'triangulo':
      return `M${x},${y - r * 1.15}L${x + r * 1.1},${y + r * 0.8}L${x - r * 1.1},${y + r * 0.8}Z`
    case 'rombo':
      return `M${x},${y - r * 1.3}L${x + r * 1.1},${y}L${x},${y + r * 1.3}L${x - r * 1.1},${y}Z`
    case 'aspa':
      return `M${x - r},${y - r}L${x + r},${y + r}M${x + r},${y - r}L${x - r},${y + r}`
    case 'banderin': // progresión: raya con banderín (rima con la raya de progresión de los gráficos).
      // ▲▼ quedan para «fuera de rango»; el octágono se probó y a 9-11 px se leía como un círculo.
      return `M${x - 0.8},${y - r * 1.4}h1.6v${r * 2.8}h-1.6Z` +
        `M${x + 0.8},${y - r * 1.4}L${x + r * 1.6},${y - r * 0.85}L${x + 0.8},${y - r * 0.3}Z`
    case 'estrella': {
      let d = ''
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.5 : r * 1.25
        const a = (Math.PI / 5) * i - Math.PI / 2
        d += `${i ? 'L' : 'M'}${rc(x + rr * Math.cos(a))},${rc(y + rr * Math.sin(a))}`
      }
      return d + 'Z'
    }
    default:
      return `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`
  }
}

/** Ventana de tiempo compartida por la línea de tiempo y todos los minis de /datos. */
export type Ventana = 'anio' | 'dx' | 'todo'
export const DIA_MS = 86400000
export const rangoVentana = (v: Ventana, hoyMs: number): [number, number] => {
  const fin = hoyMs + 20 * DIA_MS
  if (v === 'anio') return [hoyMs - 365 * DIA_MS, fin]
  if (v === 'dx') return [Date.UTC(2023, 9, 1), fin]
  return [Date.UTC(2021, 5, 1), fin]
}

/** Marcas de contexto que se repiten en cada mini: progresiones (líneas) y líneas sistémicas (bandas). */
/** Márgenes horizontales COMPARTIDOS por LineaTiempo y MiniSerie: misma fecha, misma x. EJE_IZQ era 34 px hasta el lote 2 (T3): la marca «0.25×» en mono a 13 px mide unos 39 px y se cortaba. */
export const EJE_IZQ = 46
export const EJE_DER = 6

export interface Contexto { progresiones: number[]; bandas: { ini: number; fin: number; id: string }[] }

/** Qué cambió entre dos analíticas: solo las pruebas que tienen valor en las DOS fechas. */
export interface Cambio {
  a: Analito
  antes: Punto
  ahora: Punto
  /** ahora / antes, en la unidad del informe (null si el anterior es 0: no hay proporción) */
  razon: number | null
  /** veces el límite superior de SU propio informe, antes y ahora (null si alguno no trae límite) */
  lsn: [number, number] | null
}
/** Las dos fechas más recientes con analítica (la anterior y la última), o null si no hay dos. */
export const dosUltimas = (grupos: Record<string, { analitos: Analito[] }>): [string, string] | null => {
  const fs = new Set<string>()
  for (const g of Object.values(grupos)) for (const a of g.analitos) for (const p of a.puntos) fs.add(p.f)
  const o = [...fs].sort()
  return o.length >= 2 ? [o[o.length - 2]!, o[o.length - 1]!] : null
}
/** Ordenadas por el tamaño del cambio en proporción (|log ahora/antes|), de mayor a menor. Un
 *  valor no positivo no tiene proporción: va al final, sin inventar un porcentaje. */
export const cambiosEntre = (grupos: Record<string, { analitos: Analito[] }>, fA: string, fB: string): Cambio[] => {
  const r: Cambio[] = []
  for (const g of Object.values(grupos)) for (const a of g.analitos) {
    const antes = a.puntos.find((p) => p.f === fA)
    const ahora = a.puntos.find((p) => p.f === fB)
    if (!antes || !ahora || !Number.isFinite(antes.v) || !Number.isFinite(ahora.v)) continue
    if (antes.cmp || ahora.cmp) continue // «<15» no es un número: no hay proporción que calcular
    const razon = antes.v > 0 && ahora.v > 0 ? ahora.v / antes.v : null
    const l0 = xlsn(antes), l1 = xlsn(ahora)
    r.push({ a, antes, ahora, razon, lsn: l0 != null && l1 != null ? [l0, l1] : null })
  }
  const peso = (c: Cambio) => (c.razon == null ? -1 : Math.abs(Math.log(c.razon)))
  return r.sort((x, y) => peso(y) - peso(x))
}

/** Separa cambios clínicamente prioritarios (fuera de rango antes o ahora, o cruce de umbral) de
 *  variaciones intra-rango (como PCR 0,13 → 0,27 mg/dL), conservando el orden por |log(razon)|. */
export const cambiosPriorizados = (cambios: readonly Cambio[]): { relevantes: Cambio[]; enRango: Cambio[] } => {
  const relevantes: Cambio[] = []
  const enRango: Cambio[] = []
  for (const c of cambios) {
    const fuera = !!c.antes.fuera || !!c.ahora.fuera
    if (fuera) relevantes.push(c)
    else enRango.push(c)
  }
  return { relevantes, enRango }
}

/** Valor de cambio de referencia (RCV): cuánto puede variar un marcador entre dos análisis solo por
 *  el método del laboratorio y la variación biológica (95 %). Consenso SEQC/SEOM 2021, cotejado en el
 *  texto completo (PMC8192375) el 25-sep-2026: CA 15-3 19–34 %, CEA 30–40 %. Es un LÍMITE estadístico al
 *  95 % (no clínico); el consenso avisa de que si otra enfermedad de base eleva el marcador, la variación
 *  puede ser mayor («Some patients may have a base disease associated with a higher concentration and CVi»). NO es el
 *  criterio de progresión bioquímica del consenso, que no se pinta. */
export interface Rcv { min: number; max: number }
export const RCV: Record<string, Rcv> = { ca153: { min: 19, max: 34 }, cea: { min: 30, max: 40 } }
export const RCV_FUENTE = { es: 'consenso SEQC/SEOM 2021', en: 'SEQC/SEOM 2021 consensus', doi: '10.1007/s12094-020-02529-x' }
/** El RCV solo compara resultados del mismo método: se exige que los dos informes traigan el MISMO
 *  rango impreso (aproximación de «mismo laboratorio y método»; fail-closed si no). */
export const rcvComparable = (a: Punto, b: Punto) =>
  a.ref_de === 'informe' && b.ref_de === 'informe' && a.hi != null && a.hi === b.hi && (a.lo ?? 0) === (b.lo ?? 0)

/** Unidad para MOSTRAR: el informe escribe «x10³/µL» con la letra x; se muestra el signo «×» (y el lector
 *  de pantalla dice «por», no «equis»). Un solo sitio para toda la página. */
export const unidadTxt = (u: string) => u.replace(/^x(?=\d)/, '×')
