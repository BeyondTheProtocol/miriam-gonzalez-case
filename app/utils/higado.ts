/**
 * El hígado de /higado: la escena que escribe `visor3d web-estudio` (Polaris) y las cuentas de los cortes. Los centros van en
 * milímetros del cuerpo (x hacia la derecha de Miriam, y hacia delante, z hacia la cabeza) contados desde el centro del hígado.
 */
export interface LesionHigado {
  n: number
  mm: number
  segmento: number | null
  centro: [number, number, number]
  malla?: string
  /** detectada solo por el modelo; nadie la ha confirmado */
  sin_confirmar?: boolean
  /** confirmada, pero el tamaño es el que mide el modelo */
  automatica?: boolean
  posible_diana?: boolean
  /** lo que medía su pareja en el TC anterior */
  antes_mm?: number
  /** PET: la cifra, o `fondo` si no se distingue del hígado; `dudoso` si al lado hay un foco que capta más */
  pet?: { suvmax?: number; fondo?: boolean; dudoso?: boolean }
}
export interface CortesHigado { fichero: string; forma: [number, number, number]; paso_mm: [number, number, number]; origen: [number, number, number]
  /** para buscar un corte axial en el TC original: imagen = por_mm · z + en_cero */
  imagen?: { serie: number; por_mm: number; en_cero: number }
  /** mapa de segmentos del hígado (0 fuera, 1 a 8), en la misma rejilla que los grises */
  segmentos?: string }
/** Una lesión a lo largo de los TC, siempre en el hígado del último. `estado` por prueba: `medida` (un radiólogo), `auto` (contorno del
 *  programa, sin milímetros), `estimada` (estaba antes, y el programa no la vio ese día: va a medio camino) o `no`. */
export interface PistaHigado { n: number; segmento: number | null; estado: ('medida' | 'auto' | 'estimada' | 'no')[]; mm: (number | null)[]; centros: [number, number, number][] }
/** `fichero`: direcciones (float32 ×3), caras y caras de la malla de alambre (uint16 ×3), radios en centésimas de mm (uint16, por pista, prueba
 *  y dirección) y oclusión (uint8, por pista y dirección). Lo escribe evolucion.py, en la Z8. */
export interface EvolucionHigado { fichero: string; direcciones: number; caras: number; caras_alambre: number; pruebas: { fecha: string; automatica: boolean }[]; pistas: PistaHigado[] }
export interface EscenaHigado { fecha: string; mallas: Record<string, string>; lesiones: LesionHigado[]; cortes?: CortesHigado; pet?: { fecha: string }; evolucion: EvolucionHigado
  /** el TC con el que se compara el radiólogo, y cuánto ha bajado el volumen estimado desde entonces */
  antes?: { fecha: string; baja?: { volumen: number } } }

export type Plano = 'axial' | 'coronal' | 'sagital'
/* Cada plano: el eje que se recorre, el que va de izquierda a derecha y el que va de arriba abajo. Los tres se miran como los mira
   radiología: la derecha de Miriam a la izquierda de la imagen, y en el sagital, la parte de delante a la izquierda. Por eso
   columnas y filas se leen siempre del final al principio del eje. */
export const EJES: Record<Plano, { pasa: 0 | 1 | 2; col: 0 | 1 | 2; fila: 0 | 1 | 2 }> = {
  axial: { pasa: 2, col: 0, fila: 1 },
  coronal: { pasa: 1, col: 0, fila: 2 },
  sagital: { pasa: 0, col: 1, fila: 2 },
}
export const ROMANO = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'] as const

/** El vóxel (sin redondear) en el que cae un punto del cuerpo. */
export const aVoxel = (c: CortesHigado, p: readonly number[]) => p.map((v, k) => (v - c.origen[k]!) / c.paso_mm[k]!) as [number, number, number]

/** Los grises de un corte, fila a fila. */
export function corte(vol: Uint8Array, c: CortesHigado, plano: Plano, i: number) {
  const { pasa, col, fila } = EJES[plano]
  const ancho = c.forma[col], alto = c.forma[fila]
  const salto = [1, c.forma[0], c.forma[0] * c.forma[1]]
  const g = new Uint8ClampedArray(ancho * alto)
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++)
    g[y * ancho + x] = vol[i * salto[pasa]! + (ancho - 1 - x) * salto[col]! + (alto - 1 - y) * salto[fila]!]!
  return { ancho, alto, g }
}

/** Las lesiones que cruza un corte, en milímetros de la imagen: centro y radio del círculo a esa altura. */
export function cruzadas(e: EscenaHigado, plano: Plano, i: number) {
  const c = e.cortes!, { pasa, col, fila } = EJES[plano]
  return e.lesiones.flatMap((l) => {
    const v = aVoxel(c, l.centro), d = (v[pasa] - i) * c.paso_mm[pasa], r = l.mm / 2
    // medio paso de margen: una lesión menor que el paso tiene que salir al menos en su corte
    if (Math.abs(d) > Math.max(r, c.paso_mm[pasa] / 2)) return []
    return [{ l, x: (c.forma[col] - 0.5 - v[col]) * c.paso_mm[col], y: (c.forma[fila] - 0.5 - v[fila]) * c.paso_mm[fila], r: Math.max(2, Math.sqrt(Math.max(0, r * r - d * d))) }]
  })
}

/** El número de imagen del TC original que corresponde a un corte axial. Aproximado: la rejilla de la web es más gruesa. */
export const imagenDe = (c: CortesHigado, i: number) => c.imagen && Math.round(c.imagen.por_mm * (c.origen[2] + i * c.paso_mm[2]) + c.imagen.en_cero)

/** El borde de un segmento en un corte, como trazo SVG en milímetros de la imagen. */
export function bordeSegmento(seg: Uint8Array, c: CortesHigado, plano: Plano, i: number, cual: number) {
  const { ancho, alto, g } = corte(seg, c, plano, i), { col, fila } = EJES[plano], px = c.paso_mm[col], py = c.paso_mm[fila]
  const en = (x: number, y: number) => x >= 0 && y >= 0 && x < ancho && y < alto && g[y * ancho + x] === cual
  // Los lados de los píxeles, con lo de dentro siempre a la derecha, se encadenan en vueltas enteras (si no, el trazo discontinuo
  // se corta en cada píxel). La curva va por el medio de cada lado: quita los escalones y se aparta menos de un píxel.
  const sigue = new Map<number, number[]>(), W = ancho + 1
  const lado = (a: number, b: number) => { const l = sigue.get(a); if (l) l.push(b); else sigue.set(a, [b]) }
  for (let y = 0; y <= alto; y++) for (let x = 0; x <= ancho; x++) {
    const k = y * W + x, yo = en(x, y)
    if (yo !== en(x, y - 1)) { if (yo) lado(k, k + 1); else lado(k + 1, k) }
    if (yo !== en(x - 1, y)) { if (yo) lado(k + W, k); else lado(k, k + W) }
  }
  const p = (k: number) => [(k % W) * px, Math.floor(k / W) * py] as const
  const medio = (a: number, b: number) => `${(p(a)[0] + p(b)[0]) / 2} ${(p(a)[1] + p(b)[1]) / 2}`
  let d = ''
  for (const ini of sigue.keys()) while (sigue.get(ini)?.length) {
    const v = [ini]
    for (let k = sigue.get(ini)!.pop()!; k !== ini; k = sigue.get(k)!.pop()!) v.push(k)
    d += `M${medio(v[0]!, v[1]!)}`
    for (let i = 1; i <= v.length; i++) { const a = v[i % v.length]!, b = v[(i + 1) % v.length]!; d += `Q${p(a).join(' ')} ${medio(a, b)}` }
    d += 'Z'
  }
  return d
}

/* Un volumen de la rejilla de los cortes (grises o segmentos). Se pide el `.gz` y se abre aquí (gzip empieza por 1f 8b; si el servidor
   ya lo abrió por el camino, llega tal cual); si no se puede, el original. Se pide una sola vez: el 3D y los cortes comparten el mapa
   de segmentos (22-dic-2026). */
const volumenes = new Map<string, Promise<Uint8Array>>()
export function volumenDe(base: string, c: CortesHigado, fichero: string) {
  const url = base + fichero
  let v = volumenes.get(url)
  if (!v) {
    const largo = c.forma[0] * c.forma[1] * c.forma[2]
    const pide = async (u: string) => {
      const r = await fetch(u)
      if (!r.ok) throw new Error(u + ': ' + r.status)
      let b = new Uint8Array(await r.arrayBuffer())
      if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
      if (b.length !== largo) throw new Error(u + ': ' + b.length)
      return b
    }
    v = (async () => {
      if (typeof DecompressionStream !== 'undefined') try { return await pide(url + '.gz') } catch (e) { console.warn('[higado]', e) }
      return pide(url)
    })()
    // un fallo no se queda guardado: la próxima vez se vuelve a intentar
    v.catch(() => volumenes.delete(url))
    volumenes.set(url, v)
  }
  return v
}
