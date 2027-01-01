/**
 * /hueso: tipos del dato que emite `visor3d web-hueso` (Polaris) y lo poco que la página calcula con él.
 * La página no decide qué se compara: dos pruebas son comparables solo si llevan el mismo `grupo` (mismo equipo).
 */
export interface MedidaHueso { suvmax?: number; suvpico?: number; ml_sobre_umbral?: number; hu_media?: number }
/** `aviso`: códigos de `visor3d foco_dudoso` (la página pone el texto); `hu_max` solo viene con `densidad_baja`. */
export type AvisoFoco = 'fuera' | 'concentrada' | 'densidad_baja'
export interface FocoHueso { hueso: string; suvmax?: number; suvpico?: number; ml?: number; hu_media?: number; no_fiable?: boolean; aviso?: AvisoFoco[]; hu_max?: number }
export interface DatosHueso {
  version: number
  pruebas: { fecha: string; grupo: string | null }[]
  huesos: Record<string, { fechas: Record<string, MedidaHueso>; no_fiable?: boolean }>
  focos: Record<string, FocoHueso[]>
  avisos: string[]
}

// Variación de la propia medida de SUVmax en un mismo escáner (metástasis óseas de mama, 9 pacientes, 38 lesiones, PMID 38536511):
// por debajo de esto un cambio no se distingue del ruido. Cifras del estudio, sin redondear. Es un mínimo y vale solo dentro del
// mismo equipo: entre equipos distintos no hay banda, hay «no comparable».
export const BANDA_RUIDO = { baja: -16.3, sube: 19.4 }

/**
 * PET que existen y cuya imagen no está en el archivo: salen en la serie como hueco, con su motivo, y no se miden.
 * El del 5 oct es con el que compara el radiólogo el del 1 dic; de él solo hay informe.
 */
// el PET del 5 oct era un hueco (solo informe) hasta el 29 dic; llegaron sus imágenes y ya es una prueba medida
export const HUECOS: { fecha: string; motivo: 'solo_informe' }[] = []

/**
 * Las cuatro lesiones óseas de referencia del informe del PET del 1 dic, que compara con el del 5 oct: SUVmax tal como los da el
 * informe, sin pasar por esta herramienta. Cotejadas contra el informe por la ventanilla clínica de Polaris (auditoría del 26 dic).
 * `hueso` es el hueso de la medida donde cae; si un foco de ese hueso tiene el mismo SUVmax el 1 dic, la lesión se identifica.
 */
export const INFORME = {
  fechas: ['2026-10-05', '2026-12-01'] as const,
  lesiones: [
    { hueso: 'sacrum', es: 'Hemisacro derecho', en: 'Right hemisacrum', valores: [14.2, 10.49] },
    { hueso: 'hip_right', es: 'Ilíaco derecho', en: 'Right hip bone', valores: [9.9, 4.62] },
    { hueso: 'sternum', es: 'Cuerpo del esternón', en: 'Body of the sternum', valores: [16, 8.99] },
    { hueso: 'vertebrae_L2', es: 'L2', en: 'L2', valores: [16, 10.99] },
  ],
}

/** La lesión del informe que cae en este hueso, solo en la fecha del informe que tiene imagen (1 dic): en otra fecha sería poner
 *  cifras de otro equipo junto a las de ese día. */
export function informeEnFecha(hueso: string, fecha: string) {
  return fecha === INFORME.fechas[1] ? INFORME.lesiones.find((x) => x.hueso === hueso) ?? null : null
}

/** El foco del 1 dic que es la lesión del informe (mismo hueso, mismo SUVmax a dos decimales), o null si no se identifica. */
export function focoDelInforme(d: DatosHueso, hueso: string, valor: number): FocoHueso | null {
  return (d.focos[INFORME.fechas[1]] ?? []).find((f) => f.hueso === hueso && !f.no_fiable && f.suvmax != null && Math.abs(f.suvmax - valor) < 0.005) ?? null
}

// Huesos medidos que el esqueleto de atlas no separa: salen en la lista y en su ficha, y no se dibujan (no se les inventa un sitio).
export const SIN_DIBUJO = ['skull', 'vertebrae_S1']

// en español el lado concuerda con el hueso: «ilíaco dcho.», «escápula dcha.»
const LADO = { es: { left: 'izq.', right: 'dcho.' }, en: { left: 'left', right: 'right' } } as const
const SUELTOS: Record<string, [string, string]> = {
  sacrum: ['Sacro', 'Sacrum'], sternum: ['Esternón', 'Sternum'], skull: ['Cráneo', 'Skull'],
}
const PARES: Record<string, [string, string, boolean]> = {
  clavicula: ['Clavícula', 'Clavicle', true], femur: ['Fémur', 'Femur', false], hip: ['Ilíaco', 'Hip bone', false],
  humerus: ['Húmero', 'Humerus', false], scapula: ['Escápula', 'Scapula', true],
}
const ladoEs = (l: string, femenino: boolean) => (l === 'left' ? 'izq.' : femenino ? 'dcha.' : 'dcho.')

/** Nombre legible de un hueso de TotalSegmentator. Uno que no conoce sale tal cual: mejor raro que inventado. */
export function nombreHueso(id: string, locale: string): string {
  const en = locale === 'en', k = en ? 1 : 0, lado = LADO[en ? 'en' : 'es']
  if (SUELTOS[id]) return SUELTOS[id][k]
  const v = /^vertebrae_([CTLS])(\d+)$/.exec(id)
  // dorsal se escribe D en los informes en español y T en inglés
  if (v) return `${!en && v[1] === 'T' ? 'D' : v[1]}${v[2]}`
  const c = /^rib_(left|right)_(\d+)$/.exec(id)
  if (c) return en ? `${lado[c[1] as 'left']} rib ${c[2]}`.replace(/^./, (x) => x.toUpperCase()) : `Costilla ${c[2]} ${ladoEs(c[1]!, true)}`
  const p = /^([a-z]+)_(left|right)$/.exec(id)
  if (p && PARES[p[1]!]) return en ? `${lado[p[2] as 'left']} ${PARES[p[1]!]![1].toLowerCase()}`.replace(/^./, (x) => x.toUpperCase()) : `${PARES[p[1]!]![0]} ${ladoEs(p[2]!, PARES[p[1]!]![2])}`
  return id
}

/** Orden anatómico de la lista completa: cráneo, columna de arriba abajo, tórax, cinturas y miembros. */
export function ordenHueso(id: string): number {
  if (id === 'skull') return 0
  const v = /^vertebrae_([CTLS])(\d+)$/.exec(id)
  if (v) return 100 + 'CTLS'.indexOf(v[1]!) * 20 + Number(v[2])
  if (id === 'sacrum') return 190
  if (id === 'sternum') return 200
  const c = /^rib_(left|right)_(\d+)$/.exec(id)
  if (c) return 210 + Number(c[2]) * 2 + (c[1] === 'left' ? 1 : 0)
  return 300 + ['clavicula', 'scapula', 'humerus', 'hip', 'femur'].findIndex((x) => id.startsWith(x)) * 2 + (id.endsWith('left') ? 1 : 0)
}

/**
 * El cambio de SUVmax entre dos pruebas DEL MISMO GRUPO, o null si no se puede decir nada: grupos distintos, hueso no
 * fiable o sin cifra en alguna de las dos. `dentro` se decide con el cambio exacto; `pct` va a dos decimales, solo para enseñarlo.
 */
export function cambioHueso(d: DatosHueso, hueso: string, de: string, a: string): { pct: number; dentro: boolean } | null {
  const g = (f: string) => d.pruebas.find((p) => p.fecha === f)?.grupo ?? null
  const h = d.huesos[hueso]
  if (!h || h.no_fiable || !g(de) || g(de) !== g(a) || de === a) return null
  const x = h.fechas[de]?.suvmax, y = h.fechas[a]?.suvmax
  if (x == null || y == null || x <= 0) return null
  const exacto = (y / x - 1) * 100
  // a dos decimales: la página lo enseña a uno, y a dos solo si a uno parecería dentro de la banda sin estarlo
  return { pct: Math.round(exacto * 100) / 100, dentro: exacto >= BANDA_RUIDO.baja && exacto <= BANDA_RUIDO.sube }
}

/** Parejas de pruebas consecutivas que comparten grupo: las únicas entre las que la página enseña un cambio. */
export function parejasComparables(d: DatosHueso): [string, string][] {
  const out: [string, string][] = []
  const fs = d.pruebas.map((p) => p.fecha).sort()
  for (let i = 1; i < fs.length; i++) {
    const a = d.pruebas.find((p) => p.fecha === fs[i - 1])!, b = d.pruebas.find((p) => p.fecha === fs[i])!
    if (a.grupo && a.grupo === b.grupo) out.push([a.fecha, b.fecha])
  }
  return out
}

/**
 * Un hueso en 3D en una fecha (`visor3d web-hueso-3d`, versión 2, fase C del 27-dic-2026): su malla y sus focos, en mm relativos al
 * centro del propio hueso. `num` es la posición del foco (desde 1) en `hueso.json` de esa fecha: las cifras se leen de ahí.
 * `forma`: «suave» si la malla conserva el volumen de la zona medida (±10 %), «voxel» si no (caras de vóxel del TC). Nunca elipsoide.
 * `pinta`: el hueso pintado (27-dic): por vértice de `malla`, primero el SUV más alto (0-`tope_suv`) y luego la densidad media del TC
 * (`hu_rango`) en sus primeros `prof_mm` hacia dentro, en uint8 y gzip; el octeto `sin_dato` (0) es «sin dato» (fuera del PET o sin muestra). `hondo`: el foco queda a más de `prof_mm` de la superficie
 * y no tiñe el hueso pintado.
 */
export type FormaFoco = 'suave' | 'voxel'
export interface PintaHueso { archivo: string; tope_suv: number; hu_rango: [number, number]; prof_mm: number; sin_dato: number }
export interface FocoHueso3D { num: number; suvmax: number; suvpico: number; ml: number; centro: [number, number, number]; caras: [number, number]; toca?: string[]; forma: FormaFoco; vol_ratio: number; cortes?: [string, string]; cuerpo?: [number, number, number]; cabeza?: boolean; hondo?: boolean }
export interface PiezaHueso3D { malla: string; focos_malla: string; pinta?: PintaHueso; tamano_mm: [number, number, number]; voxel_mm: [number, number, number]; focos: FocoHueso3D[] }
export interface CuerpoPet { archivo: string; dim: [number, number, number]; voxel_mm: [number, number, number]; tope_suv: number; escala_corte: [number, number]; campo_mm: number; giro: { archivo: string; fotogramas: number; ancho: number; alto: number; mm_px: number } }
export interface DatosHueso3D { version: number; fechas: Record<string, Record<string, PiezaHueso3D>>; cuerpos: Record<string, CuerpoPet>; avisos: string[] }
export const RATIO_FORMA = { min: 0.9, max: 1.1 } as const

/**
 * Evolución de un hueso entre fechas (`visor3d web-hueso-evolucion`, 28-dic-2026). Todas las fechas van superpuestas sobre el hueso
 * del último PET (registro rígido de su superficie; `registro[t].valido` falso = esa fecha no se superpone y no se anima). Cada
 * fecha trae su hueso pintado sobre ESA malla (`pintas[t]`, null si no se pudo). Cada pista es un foco seguido entre fechas, medido
 * con un mismo umbral en las fechas de un mismo equipo (`umbrales`, uno por fecha; ninguna pista cruza de un equipo a otro): un centro por fecha y, en `evo.bin`, un radio por dirección y fecha (uint16,
 * centésimas de mm). `num[t]` es su fila en hueso.json de esa fecha (de ahí, y solo de ahí, salen las cifras). `estado[t]`: medida,
 * no (el PET lo ve y no pasa el umbral) o fuera (esa fecha no ve el hueso o no se superpuso).
 */
export type EstadoEvo = 'medida' | 'no' | 'fuera'
/**
 * Un tramo entre equipos distintos (29-dic-2026, Miriam: «aunque sea equipo distinto yo necesito que se vea la evolución»;
 * comité médico, aprobado con matiz): cada extremo con su umbral propio; muestra DÓNDE sigue cada foco, no cuánto cambia.
 * `pareja` va de un extremo al otro; `sin_pareja` se queda quieto en su sitio (nunca aparece ni desaparece animado).
 * `robusto[e]` es falso si con el umbral ±12 % el foco no sale igual: se dibuja atenuado.
 */
export interface CruceEvo { tramo: number; centros: [[number, number, number], [number, number, number]]; estado: 'pareja' | 'sin_pareja'; num: (number | null)[]; robusto: boolean[] }
export interface PistaEvo { centros: [number, number, number][]; estado: EstadoEvo[]; num: (number | null)[] }
export interface RegistroEvo { valido: boolean; mediana_mm?: number; p90_mm?: number; giro_grados?: number }
export interface PiezaEvo { malla: string; evo: string; pintas: (string | null)[]; direcciones: number; caras: number; registro: RegistroEvo[]; ve: boolean[]; tamano_mm: [number, number, number]; pistas: PistaEvo[]; cruces?: CruceEvo[] }
export interface DatosHuesoEvo { version: number; fechas: string[]; equipos: string[]; comparable: boolean[]; umbrales: number[]; pinta: Omit<PintaHueso, 'archivo'>; huesos: Record<string, PiezaEvo>; avisos: string[] }
/** Bytes de `evo.bin`: direcciones (float32 ×3), caras de la icosfera (uint16 ×3), radios (uint16, pista × fecha × dirección) y, detrás, los de los cruces (cruce × 2 extremos × dirección). */
export const bytesEvo = (p: PiezaEvo, fechas: number) => p.direcciones * 12 + p.caras * 6 + (p.pistas.length * fechas + (p.cruces?.length ?? 0) * 2) * p.direcciones * 2
/** El tramo t → t+1 se puede recorrer poco a poco solo dentro de un mismo equipo. Entre equipos, salto con fundido y el aviso de
 *  equipo distinto, sin cruces ni seguimiento de focos (Miriam, 31-dic-2026: «apaga los cruces entre equipos»). */
/** Un paso del cambiador hacia `meta`: nunca cruza una fecha entera de golpe, así cada tramo empieza en su extremo
 *  (si no, al ir de julio a octubre se entraba con fracción en el tramo entre equipos y no se saltaba con fundido). */
export const pasoVivo = (vivo: number, meta: number, paso: number) => {
  const tope = meta > vivo ? Math.min(meta, Math.floor(vivo) + 1) : Math.max(meta, Math.ceil(vivo) - 1)
  return Math.abs(tope - vivo) <= paso ? tope : vivo + Math.sign(tope - vivo) * paso
}
export const tramoAnimable = (d: DatosHuesoEvo, _p: PiezaEvo, t: number) => !!d.comparable[t]

/** La fila de hueso.json que es este foco 3D: por su número, y solo si casan sus cifras (si no, null y el test salta). */
export function filaDeFoco(d: DatosHueso, fecha: string, f: { num: number; hueso: string; suvmax: number; suvpico: number; ml: number }): FocoHueso | null {
  const x = d.focos[fecha]?.[f.num - 1]
  return x && x.hueso === f.hueso && x.suvmax === f.suvmax && x.suvpico === f.suvpico && x.ml === f.ml && !x.no_fiable ? x : null
}

/* ── Hueso con el tratamiento nuevo (29-dic-2026, plan aprobado): qué pruebas de antes y de después se pueden comparar,
 *    la densidad de cada foco entre dos TC del mismo equipo y la captación entre equipos solo como contexto. Describe;
 *    no dice respuesta ni progresión. ── */

/** El tratamiento actual empezó el 7 oct (fuente de verdad de Polaris, verificado el 29 dic). */
export const TRATAMIENTO_NUEVO = { inicio: '2026-10-07' } as const

/** Las pruebas de hueso de antes y de después del 7 oct, y si el par se puede comparar. Verificado el 29 dic en las cabeceras
 *  DICOM por la ventanilla clínica: mismo equipo y, en el TC, mismo kVp y reconstrucción. Sin nombres de equipo. */
export const PRUEBAS_TRATAMIENTO: { id: 'tc' | 'rm' | 'pet' | 'tcpet' | 'gamma'; antes: string | null; despues: string | null; par: 'medido' | 'lectura' | 'falta_imagen' | 'no' | 'sin_pareja' }[] = [
  { id: 'tc', antes: '2026-10-02', despues: '2026-12-01', par: 'medido' },
  { id: 'rm', antes: '2026-10-02', despues: '2026-12-01', par: 'lectura' },
  { id: 'pet', antes: '2026-10-05', despues: '2026-12-01', par: 'medido' },
  { id: 'tcpet', antes: '2026-10-05', despues: '2026-12-01', par: 'no' },
  { id: 'gamma', antes: '2026-10-01', despues: null, par: 'sin_pareja' },
]

export interface FocoDensidad { num: number; hueso: string; rel?: [number, number]; delta_rel?: number; fuera_de_campo?: boolean; registro_no_fiable?: boolean }
export interface DatosDensidad {
  version: number
  fechas: [string, string]
  banda_hu: number | null
  n_huesos_banda: number
  cambio_global_hu: number | null
  n_huesos_global: number
  focos: FocoDensidad[]
  avisos: string[]
}

/** Cómo cambia un foco frente a su hueso de alrededor, entre las dos fechas del par: fuera de la banda del par, más o menos
 *  denso; dentro, igual. Sin banda o sin dato, null (no se clasifica). */
export function sentidoDensidad(f: FocoDensidad, banda: number | null): 'mas' | 'igual' | 'menos' | null {
  if (banda == null || f.fuera_de_campo || f.registro_no_fiable || f.delta_rel == null) return null
  return f.delta_rel > banda ? 'mas' : f.delta_rel < -banda ? 'menos' : 'igual'
}

export function recuentoDensidad(d: DatosDensidad) {
  const r = { mas: 0, igual: 0, menos: 0, sin: 0 }
  for (const f of d.focos) r[sentidoDensidad(f, d.banda_hu) ?? 'sin']++
  return r
}

/** Banda de repetibilidad del pico de captación en lesión ósea, mismo equipo (Muzi 2024, PMID 38536511, Tabla 2: SULpeak en cubo
 *  de ~1,5 cc, −17,5 / +21,2 %; la de SUVmax es BANDA_RUIDO). Comité médico y verificación, 29-dic: ninguna métrica sola justifica
 *  la etiqueta; si discrepan, se dice «discordante» con las dos cifras. */
export const BANDA_PICO = { baja: -17.5, sube: 21.2 } as const

export type SentidoCaptacion = 'baja' | 'igual' | 'sube' | 'discordante' | 'nuevo'

/** Captación por hueso entre dos PET del mismo equipo (el 5 oct y el 1 dic, a 60 min de la inyección los dos): huesos con algún
 *  foco en una de las dos fechas, por SUVmax y por SUVpico, cada uno con su banda. Si las dos métricas no caen en la misma
 *  categoría, «discordante». Un hueso sin foco listado en la fecha anterior no lleva porcentaje («nuevo»). Eso no quiere decir que su
 *  basal esté a nivel de fondo: el 5-oct el húmero dcho. (SUVmax 10,61) y D4 (6,72) pasaban el umbral del día en menos de 0,2 ml, el
 *  mínimo de un foco (FOCO_MIN_ML de visor3d); solo la costilla 11 izq. (2,24) estaba por debajo (cabos de /hueso, 31-dic-2026).
 *  Nunca un hueso no fiable ni entre equipos distintos. */
export function recuentoCaptacion(d: DatosHueso, de: string, a: string) {
  const r = { baja: 0, igual: 0, sube: 0, discordante: 0, nuevo: 0,
    huesos: [] as { hueso: string; max: [number, number]; pico: [number, number]; pctMax: number | null; pctPico: number | null; sentido: SentidoCaptacion }[] }
  const g = (f: string) => d.pruebas.find((p) => p.fecha === f)?.grupo ?? null
  if (!g(de) || g(de) !== g(a)) return null
  const focos = (f: string) => (d.focos[f] ?? []).filter((x) => !x.no_fiable)
  const conFoco = new Set([...focos(de), ...focos(a)].map((f) => f.hueso))
  const clase = (pct: number, b: { baja: number; sube: number }) => (pct < b.baja ? 'baja' : pct > b.sube ? 'sube' : 'igual')
  for (const h of [...conFoco].sort()) {
    const x = d.huesos[h]
    if (!x || x.no_fiable) continue
    const m0 = x.fechas[de]?.suvmax, m1 = x.fechas[a]?.suvmax, p0 = x.fechas[de]?.suvpico, p1 = x.fechas[a]?.suvpico
    if (m0 == null || m1 == null || p0 == null || p1 == null || m0 <= 0 || p0 <= 0) continue
    const base = { hueso: h, max: [m0, m1] as [number, number], pico: [p0, p1] as [number, number] }
    if (!focos(de).some((f) => f.hueso === h)) {
      r.nuevo++
      r.huesos.push({ ...base, pctMax: null, pctPico: null, sentido: 'nuevo' })
      continue
    }
    const pm = (m1 / m0 - 1) * 100, pp = (p1 / p0 - 1) * 100
    const cm = clase(pm, BANDA_RUIDO), cp = clase(pp, BANDA_PICO)
    const sentido: SentidoCaptacion = cm === cp ? cm : 'discordante'
    r[sentido]++
    r.huesos.push({ ...base, pctMax: Math.round(pm), pctPico: Math.round(pp), sentido })
  }
  const ml = (f: string) => Math.round(focos(f).reduce((s, x) => s + (x.ml ?? 0), 0))
  return { ...r, focos: [focos(de).length, focos(a).length] as [number, number], ml: [ml(de), ml(a)] as [number, number] }
}

/** La etiqueta de cada hueso en la lista «Por hueso» y en su ficha: la MISMA clasificación que la sección del tratamiento
 *  (`recuentoCaptacion`, dos medidas y sin porcentaje si no hay foco listado antes). Antes la lista miraba solo el SUVmax y daba
 *  porcentaje a todo hueso con foco en alguna fecha: el 31-dic-2026 publicaba −33,7 % en el húmero dcho. y +335 % en la costilla
 *  11 izq. mientras la sección decía «no se da porcentaje» (comité médico y verificación). */
export function cambiosPorHueso(d: DatosHueso, de: string, a: string): Record<string, { sentido: SentidoCaptacion; pctMax: number | null }> {
  const r = recuentoCaptacion(d, de, a)
  return Object.fromEntries((r?.huesos ?? []).map((x) => [x.hueso, { sentido: x.sentido, pctMax: x.pctMax }]))
}

/** Umbrales de cambio más anchos que la banda de ruido, para separar lo que pasa también un criterio de consenso (comité médico,
 *  29-dic-2026, verificados en la fuente por el comité): QIBA, SUVmax −28 / +39 % (Kinahan 2020, PMID 31909700); PERCIST, pico
 *  ±30 % y al menos 0,8 de cambio absoluto (Wahl 2009, PMID 19403881). Aquí solo separan «claro» de «poco fiable»; no valoran. */
export const UMBRAL_CONSENSO = { qiba: { baja: -28, sube: 39 }, percist: { pct: 30, abs: 0.8 } } as const

/** Un foco de menos de 1 ml no llena el centímetro cúbico del pico (12,4 mm de lado): su pico se queda corto. */
export const ML_PICO = 1

export type SentidoFoco = 'baja' | 'baja_debil' | 'igual' | 'sube' | 'sube_debil' | 'discordante'
export interface ParejaFoco { hueso: string; num: [number, number]; max: [number, number]; pico: [number, number]; ml: [number, number]; pctMax: number; pctPico: number; pequeno: boolean; vecino: boolean; partido: boolean; concentrada: boolean; sentido: SentidoFoco }

/** Radio (mm) de la esfera del mismo volumen que un foco de `ml` mililitros. */
export const radioEq = (ml: number) => Math.cbrt((3 * ml * 1000) / (4 * Math.PI))

/** Foco a foco entre dos PET del mismo equipo (29-dic-2026, Miriam: «Sí, foco a foco»): las pistas de hueso-evolucion.json que
 *  tienen foco medido en las dos fechas (el mismo sitio del hueso, con registro válido en las dos). Cada una se mira por SUVmax y
 *  SUVpico con su banda de ruido; si no coinciden, «discordante». Si las dos salen de la banda en el mismo sentido, es «claro»
 *  solo cuando además pasa un criterio de consenso (`UMBRAL_CONSENSO`) y no lleva marca: si no, «poco fiable», igual para lo que
 *  baja que para lo que sube (comité médico: marca simétrica). Marcas: `pequeno`, menos de 1 ml en alguna fecha; `vecino`, otro foco
 *  del mismo hueso en alguna de las dos fechas a menos de 15 mm, así que la pareja podría ser otra o una fusión. Los focos sin pareja
 *  se cuentan aparte: los de antes no pasan el umbral en la de después (bajo el umbral no quiere decir que no quede nada). Las cifras
 *  salen solo de hueso.json, por el número de la pista. Nunca un hueso no fiable ni entre equipos.
 *  Verificación, 31-dic-2026: un foco grande de antes puede partirse en varios después y emparejarse con un solo trozo (L2). Por
 *  eso `partido` marca la pareja si otro foco de después cae dentro de la huella del de antes (esfera de su volumen), y ese otro
 *  foco no cuenta como «sin pareja» sino como `enHuella`. Los focos que no se emparejan porque su hueso no se pudo alinear o no
 *  tienen pista se cuentan en `sinAlinear` y `sinPista`, para que todo sume el total de cada fecha. */
export function parejasFocos(d: DatosHueso, e: DatosHuesoEvo, de: string, a: string) {
  const i = e.fechas.indexOf(de), j = e.fechas.indexOf(a)
  if (i < 0 || j < 0 || e.equipos[i] !== e.equipos[j]) return null
  const fila = (f: string, n: number, h: string) => { const x = d.focos[f]?.[n - 1]; return x && x.hueso === h && !x.no_fiable ? x : null }
  const clase = (pct: number, b: { baja: number; sube: number }) => (pct < b.baja ? 'baja' : pct > b.sube ? 'sube' : 'igual')
  const dist = (u: number[], v: number[]) => Math.hypot(u[0]! - v[0]!, u[1]! - v[1]!, u[2]! - v[2]!)
  const parejas: ParejaFoco[] = []
  const soloAntes = new Set<number>(), soloDespues = new Set<number>(), conPareja = [new Set<number>(), new Set<number>()]
  const enPista = [new Set<number>(), new Set<number>()], sinAlinear = [new Set<number>(), new Set<number>()]
  const enHuella = new Set<number>()
  for (const [h, p] of Object.entries(e.huesos).sort(([x], [y]) => x.localeCompare(y))) {
    for (const q of p.pistas) for (const [k, t] of [[0, i], [1, j]] as const) if (q.estado[t] === 'medida' && q.num[t] != null) enPista[k]!.add(q.num[t]!)
    if (d.huesos[h]?.no_fiable || !p.registro[i]?.valido || !p.registro[j]?.valido) {
      for (const q of p.pistas) for (const [k, t] of [[0, i], [1, j]] as const) if (q.estado[t] === 'medida' && q.num[t] != null) sinAlinear[k]!.add(q.num[t]!)
      continue
    }
    // la huella de cada foco de antes: centro en la fecha de antes y radio de la esfera de su volumen
    const huellas = p.pistas.flatMap((o) => { const n = o.estado[i] === 'medida' ? o.num[i] : null, f = n != null ? fila(de, n, h) : null; return f && o.centros[i] ? [{ o, c: o.centros[i]!, r: radioEq(f.ml ?? 0) }] : [] })
    const dentro = (o: (typeof p.pistas)[number], q?: (typeof p.pistas)[number]) => o.estado[j] === 'medida' && !!o.centros[j] && huellas.some((u) => (!q || u.o === q) && dist(o.centros[j]!, u.c) < u.r)
    for (const q of p.pistas) {
      const n0 = q.estado[i] === 'medida' ? q.num[i] : null, n1 = q.estado[j] === 'medida' ? q.num[j] : null
      const x = n0 != null ? fila(de, n0, h) : null, y = n1 != null ? fila(a, n1, h) : null
      const m0 = x?.suvmax, p0 = x?.suvpico, m1 = y?.suvmax, p1 = y?.suvpico
      if (x && y && n0 != null && n1 != null && m0 != null && p0 != null && m1 != null && p1 != null && m0 > 0 && p0 > 0) {
        const pm = (m1 / m0 - 1) * 100, pp = (p1 / p0 - 1) * 100
        const cm = clase(pm, BANDA_RUIDO), cp = clase(pp, BANDA_PICO)
        const ml: [number, number] = [x.ml ?? 0, y.ml ?? 0]
        const pequeno = Math.min(...ml) < ML_PICO
        const vecino = p.pistas.some((o) => o !== q && [i, j].some((t) => o.estado[t] === 'medida' && o.num[t] !== q.num[t] && dist(o.centros[t]!, q.centros[t]!) < 15))
        const partido = p.pistas.some((o) => o !== q && o.num[j] !== n1 && dentro(o, q))
        const concentrada = [x, y].some((f) => !!f.aviso?.includes('concentrada'))
        let sentido: SentidoFoco = cm === cp ? cm : 'discordante'
        if (sentido === 'baja' || sentido === 'sube') {
          const s = sentido === 'sube' ? 1 : -1, U = UMBRAL_CONSENSO
          const qiba = s > 0 ? pm >= U.qiba.sube : pm <= U.qiba.baja
          const percist = s * pp >= U.percist.pct && s * (p1 - p0) >= U.percist.abs
          if (!(qiba || percist) || pequeno || vecino || partido) sentido = sentido === 'sube' ? 'sube_debil' : 'baja_debil'
        }
        parejas.push({ hueso: h, num: [n0, n1], max: [m0, m1], pico: [p0, p1], ml, pctMax: Math.round(pm), pctPico: Math.round(pp), pequeno, vecino, partido, concentrada, sentido })
        conPareja[0]!.add(n0); conPareja[1]!.add(n1)
      } else if (x && n0 != null) soloAntes.add(n0)
      else if (y && n1 != null) (dentro(q) ? enHuella : soloDespues).add(n1)
    }
  }
  // un foco del día puede tocar dos pistas (dos zonas de la superficie); si una de ellas tiene pareja, no cuenta como «solo»
  const antes = [...soloAntes].filter((n) => !conPareja[0]!.has(n))
  const huella = [...enHuella].filter((n) => !conPareja[1]!.has(n))
  const despues = [...soloDespues].filter((n) => !conPareja[1]!.has(n) && !enHuella.has(n))
  const total = (f: string) => (d.focos[f] ?? []).map((x, k) => (x.no_fiable ? null : k + 1)).filter((n): n is number => n != null)
  const fuera = (k: 0 | 1, f: string) => total(f).filter((n) => sinAlinear[k]!.has(n) && !conPareja[k]!.has(n))
  const sinP = (k: 0 | 1, f: string) => total(f).filter((n) => !enPista[k]!.has(n))
  const mlDe = (f: string, ns: number[]) => Math.round(ns.reduce((s, n) => s + (d.focos[f]![n - 1]!.ml ?? 0), 0) * 10) / 10
  const r = { baja: 0, baja_debil: 0, igual: 0, sube: 0, sube_debil: 0, discordante: 0 }
  for (const x of parejas) r[x.sentido]++
  return { ...r, parejas, umbral: e.umbrales[j] ?? null, soloAntes: antes.length, soloDespues: despues.length,
    enHuella: huella.length, mlEnHuella: mlDe(a, huella), total: [total(de).length, total(a).length] as [number, number],
    sinAlinear: [fuera(0, de).length, fuera(1, a).length] as [number, number], mlSinAlinear: [mlDe(de, fuera(0, de)), mlDe(a, fuera(1, a))] as [number, number],
    sinPista: [sinP(0, de).length, sinP(1, a).length] as [number, number],
    huesosSinSeguir: [...new Set([...fuera(0, de), ...sinP(0, de)].map((n) => d.focos[de]![n - 1]!.hueso).concat([...fuera(1, a), ...sinP(1, a)].map((n) => d.focos[a]![n - 1]!.hueso)))].sort(),
    mlSinSeguir: [mlDe(de, [...fuera(0, de), ...sinP(0, de)]), mlDe(a, [...fuera(1, a), ...sinP(1, a)])] as [number, number],
    mlSoloAntes: Math.round(antes.reduce((s, n) => s + (d.focos[de]![n - 1]!.ml ?? 0), 0) * 10) / 10,
    mlSoloDespues: Math.round(despues.reduce((s, n) => s + (d.focos[a]![n - 1]!.ml ?? 0), 0) * 10) / 10 }
}
