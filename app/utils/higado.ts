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
}
export interface CortesHigado { fichero: string; forma: [number, number, number]; paso_mm: [number, number, number]; origen: [number, number, number] }
export interface EscenaHigado { fecha: string; mallas: Record<string, string>; lesiones: LesionHigado[]; cortes?: CortesHigado
  /** las lesiones de un TC anterior, ya llevadas a su sitio en este: con pareja, centradas en la de ahora; `desaparecida`, en un sitio estimado */
  antes?: { fecha: string; lesiones: { mm: number; centro: [number, number, number]; malla?: string; posible_diana?: boolean; desaparecida?: boolean }[] } }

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
