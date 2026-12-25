/**
 * /hueso: tipos del dato que emite `visor3d web-hueso` (Polaris) y lo poco que la página calcula con él.
 * La página no decide qué se compara: dos pruebas son comparables solo si llevan el mismo `grupo` (mismo equipo).
 */
export interface MedidaHueso { suvmax?: number; suvpico?: number; ml_sobre_umbral?: number; hu_media?: number }
export interface FocoHueso { hueso: string; suvmax?: number; suvpico?: number; ml?: number; hu_media?: number; no_fiable?: boolean }
export interface DatosHueso {
  version: number
  pruebas: { fecha: string; grupo: string | null }[]
  huesos: Record<string, { fechas: Record<string, MedidaHueso>; no_fiable?: boolean }>
  focos: Record<string, FocoHueso[]>
  avisos: string[]
}

// Variación de la propia medida de SUVmax en un mismo escáner (metástasis óseas de mama, 9 pacientes, PMID 38536511):
// por debajo de esto un cambio no se distingue del ruido. Es un mínimo: se aplica solo entre pruebas del mismo grupo.
export const BANDA_RUIDO = { baja: -17, sube: 20 }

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
 * fiable o sin cifra en alguna de las dos. `pct` va redondeado; `dentro` dice si cae en la banda de ruido.
 */
export function cambioHueso(d: DatosHueso, hueso: string, de: string, a: string): { pct: number; dentro: boolean } | null {
  const g = (f: string) => d.pruebas.find((p) => p.fecha === f)?.grupo ?? null
  const h = d.huesos[hueso]
  if (!h || h.no_fiable || !g(de) || g(de) !== g(a) || de === a) return null
  const x = h.fechas[de]?.suvmax, y = h.fechas[a]?.suvmax
  if (x == null || y == null || x <= 0) return null
  const pct = Math.round((y / x - 1) * 100)
  return { pct, dentro: pct >= BANDA_RUIDO.baja && pct <= BANDA_RUIDO.sube }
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

/** Un hueso en 3D en una fecha (`visor3d web-hueso-3d`): su malla y sus focos, en mm relativos al centro del propio hueso. */
export interface FocoHueso3D { suvmax: number; suvpico: number; ml: number; centro: [number, number, number]; caras: [number, number]; toca?: string[]; elipsoide?: boolean }
export interface PiezaHueso3D { malla: string; focos_malla: string; tamano_mm: [number, number, number]; focos: FocoHueso3D[] }
export interface DatosHueso3D { version: number; fechas: Record<string, Record<string, PiezaHueso3D>>; avisos: string[] }
