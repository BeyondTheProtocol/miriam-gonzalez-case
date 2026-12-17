<script setup lang="ts">
/**
 * HigadoCorte — los cortes del TC de /higado, los tres planos a la vez, con un círculo en cada lesión que cruzan (17-dic-2026). Comparte
 * con el 3D y con la lista la lesión elegida: al elegirla, los tres van a ella. Cada plano se pasa con su barra; tocar un círculo elige.
 * El axial dice el número de imagen para encontrarlo en el TC original. Si el estudio trae segmentos, dibuja el de la lesión.
 */
import { EJES, ROMANO, aVoxel, bordeSegmento, corte, cruzadas, imagenDe, type EscenaHigado, type Plano } from '~/utils/higado'

const props = defineProps<{ base: string; escena: EscenaHigado }>()
const elegido = defineModel<number | null>({ default: null })
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const id = useId()

const c = props.escena.cortes!   // la página solo lo monta si hay cortes
const PLANOS: Plano[] = ['axial', 'coronal', 'sagital']
const nombre = (p: Plano) => ({ axial: 'Axial', coronal: 'Coronal', sagital: L('Sagital', 'Sagittal') })[p]
const suya = computed(() => props.escena.lesiones.find((l) => l.n === elegido.value) ?? props.escena.lesiones.find((l) => l.posible_diana))
const en = (p: Plano) => {
  const k = EJES[p].pasa, v = suya.value ? Math.round(aVoxel(c, suya.value.centro)[k]) : c.forma[k] >> 1
  return Math.min(c.forma[k] - 1, Math.max(0, v))
}
const donde = reactive<Record<Plano, number>>({ axial: en('axial'), coronal: en('coronal'), sagital: en('sagital') })
// una lesión que ya no está en este TC no mueve los cortes
watch(elegido, (n) => { if (props.escena.lesiones.some((l) => l.n === n)) for (const p of PLANOS) donde[p] = en(p) })

const vol = shallowRef<Uint8Array | null>(null)
const seg = shallowRef<Uint8Array | null>(null)
const vistas = computed(() => PLANOS.map((p) => {
  const { pasa, col, fila } = EJES[p], i = donde[p], s = suya.value?.segmento
  return {
    p, i, n: c.forma[pasa], ancho: c.forma[col] * c.paso_mm[col], alto: c.forma[fila] * c.paso_mm[fila], marcas: cruzadas(props.escena, p, i),
    borde: seg.value && s ? bordeSegmento(seg.value, c, p, i, s) : '',
    imagen: p === 'axial' ? imagenDe(c, i) : undefined,
    lados: p === 'sagital' ? [L('Delante', 'Front'), L('Detrás', 'Back')] : [L('Derecha', 'Right'), L('Izquierda', 'Left')],
  }
}))

const lienzos = reactive<Partial<Record<Plano, HTMLCanvasElement | null>>>({})
const fallo = ref(false)
const dia = computed(() => new Date(props.escena.fecha + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }))
function pinta() {
  if (!vol.value) return
  for (const p of PLANOS) {
    const el = lienzos[p]
    if (!el) continue
    const { ancho: w, alto: h, g } = corte(vol.value, c, p, donde[p])
    el.width = w; el.height = h
    const im = new ImageData(w, h)
    for (let k = 0; k < g.length; k++) { im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = g[k]!; im.data[k * 4 + 3] = 255 }
    el.getContext('2d')!.putImageData(im, 0, 0)
  }
}
watch([vol, donde], pinta, { flush: 'post' })
async function volumen(fichero: string) {
  const r = await fetch(props.base + fichero), b = new Uint8Array(await r.arrayBuffer())
  if (!r.ok || b.length !== c.forma[0] * c.forma[1] * c.forma[2]) throw new Error(fichero + ': ' + r.status + ' ' + b.length)
  return b
}
onMounted(async () => {
  try { vol.value = await volumen(c.fichero) } catch (e) { console.error('[HigadoCorte]', e); fallo.value = true }
  if (c.segmentos) try { seg.value = await volumen(c.segmentos) } catch (e) { console.error('[HigadoCorte]', e) }
})
</script>

<template>
  <div class="hc">
    <p v-if="fallo" class="hc__fallo">{{ L('Los cortes no han podido cargarse.', 'The slices could not load.') }}</p>
    <template v-else>
      <div v-for="v in vistas" :key="v.p" class="hc__vista" :class="`hc__vista--${v.p}`">
        <p class="hc__titulo">
          <b>{{ nombre(v.p) }}<template v-if="v.p === 'axial'"> · {{ dia }}</template></b>
          <span v-if="v.imagen">{{ L(`Serie ${c.imagen!.serie}, imagen ≈ ${v.imagen}`, `Series ${c.imagen!.serie}, image ≈ ${v.imagen}`) }}</span>
        </p>
        <div class="hc__marco">
          <div class="hc__imagen" :style="{ aspectRatio: `${v.ancho} / ${v.alto}`, maxWidth: `calc(var(--hc-alto) * ${v.ancho / v.alto})` }">
            <canvas :ref="(el) => { lienzos[v.p] = el as HTMLCanvasElement | null }" role="img" :aria-label="L(`Corte ${nombre(v.p).toLowerCase()} ${v.i + 1} de ${v.n} del TC`, `${nombre(v.p)} CT slice ${v.i + 1} of ${v.n}`)" />
            <svg :viewBox="`0 0 ${v.ancho} ${v.alto}`" aria-hidden="true">
              <template v-if="v.borde"><path class="hc__segmento hc__segmento--halo" :d="v.borde" /><path class="hc__segmento" :d="v.borde" /></template>
              <g v-for="m in v.marcas" :key="m.l.n" class="hc__marca" :class="{ 'hc__marca--suya': m.l.n === suya?.n, 'hc__marca--toca': v.p === 'axial', 'hc__marca--diana': m.l.posible_diana, 'hc__marca--duda': m.l.sin_confirmar || m.l.automatica }" @click="v.p !== 'axial' || (elegido = elegido === m.l.n ? null : m.l.n)">
                <circle v-if="v.p === 'axial'" class="hc__toque" :cx="m.x" :cy="m.y" :r="Math.max(16, m.r + 4)" />
                <circle class="hc__contra" :cx="m.x" :cy="m.y" :r="m.r + 2" />
                <circle class="hc__aro" :cx="m.x" :cy="m.y" :r="m.r + 2" />
              </g>
            </svg>
            <!-- en los dos pequeños los números se pisan: solo el de la lesión que se mira -->
            <span v-for="m in v.p === 'axial' ? v.marcas : v.marcas.filter((x) => x.l.n === suya?.n)" :key="m.l.n" class="hc__n" :class="{ 'hc__n--diana': m.l.posible_diana }" aria-hidden="true" :style="{ left: `${(m.x + m.r + 4) / v.ancho * 100}%`, top: `${m.y / v.alto * 100}%` }">{{ m.l.n }}</span>
          </div>
        </div>
        <p class="hc__lados" aria-hidden="true"><span>{{ v.lados[0] }}</span><span>{{ v.lados[1] }}</span></p>
        <label :for="`${id}-${v.p}`" class="sr-only">{{ L(`Corte ${nombre(v.p).toLowerCase()}`, `${nombre(v.p)} slice`) }}</label>
        <input :id="`${id}-${v.p}`" v-model.number="donde[v.p]" type="range" min="0" :max="v.n - 1" step="1" class="hc__barra" :aria-valuetext="L(`${v.i + 1} de ${v.n}`, `${v.i + 1} of ${v.n}`)">
      </div>
      <p v-if="seg && suya?.segmento" class="hc__leyenda"><svg width="26" height="10" aria-hidden="true"><path class="hc__segmento" d="M1 5h24" /></svg>{{ L(`Segmento ${ROMANO[suya.segmento]}, aproximado`, `Segment ${ROMANO[suya.segmento]}, approximate`) }}</p>
    </template>
  </div>
</template>

<style scoped>
.hc { --hc-alto: 18rem; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-12) var(--sp-16); align-items: start; }
.hc p { margin: 0; font-size: var(--texto-xs); }
.hc__vista { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.hc__vista--axial, .hc__leyenda, .hc__fallo { grid-column: 1 / -1; }
.hc__vista:not(.hc__vista--axial) { --hc-alto: 11rem; }
.hc__titulo, .hc__lados { display: flex; justify-content: space-between; gap: var(--sp-8); }
.hc__marco { display: grid; place-items: center; min-height: 0; }
.hc__imagen { position: relative; width: 100%; }
.hc__imagen canvas, .hc__imagen svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hc__segmento { fill: none; stroke: var(--hig-segmento); stroke-width: 2; stroke-dasharray: 7 5; vector-effect: non-scaling-stroke; }
.hc__segmento--halo { stroke: var(--escena-fondo); stroke-width: 4; stroke-dasharray: none; opacity: 0.85; }
.hc__leyenda { display: flex; align-items: center; gap: var(--sp-8); }
.hc__marca--toca { cursor: pointer; }
.hc__toque { fill: transparent; }
.hc__aro { fill: none; stroke: var(--hig-lesion); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.hc__contra { fill: none; stroke: var(--escena-fondo); stroke-width: 4; vector-effect: non-scaling-stroke; }
.hc__marca--duda .hc__aro { stroke-dasharray: 4 3; }
.hc__marca--diana .hc__aro { stroke: var(--hig-diana); stroke-width: 2.2; }
.hc__marca--suya .hc__aro { stroke-width: 3; }
.hc__n { position: absolute; translate: 0 -50%; padding-inline: 2px; background: var(--escena-fondo); color: var(--hig-lesion); font: 600 var(--texto-xs) / 1.1 var(--font-body); pointer-events: none; }
.hc__n--diana { color: var(--hig-diana); }
.hc__barra { width: 100%; min-height: var(--control-min); margin: 0; accent-color: var(--escena-texto); cursor: pointer; }
.hc__barra:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
</style>
