<script setup lang="ts">
/**
 * HigadoCorte — los cortes del TC de /higado en los tres planos, con un círculo en cada lesión que cruzan (17-dic-2026). Comparte con el
 * 3D y con la lista la lesión elegida: al elegirla, el corte va a ella. Se pasa de corte con la barra; tocar un círculo elige.
 */
import { EJES, aVoxel, corte, cruzadas, type EscenaHigado, type Plano } from '~/utils/higado'

const props = defineProps<{ base: string; escena: EscenaHigado }>()
const elegido = defineModel<number | null>({ default: null })
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const id = useId()

const c = props.escena.cortes!   // la página solo lo monta si hay cortes
const plano = ref<Plano>('axial')
const planos = computed(() => [
  { valor: 'axial', etiqueta: 'Axial' }, { valor: 'coronal', etiqueta: 'Coronal' }, { valor: 'sagital', etiqueta: L('Sagital', 'Sagittal') }])
const n = computed(() => c.forma[EJES[plano.value].pasa])
const de = (l?: { centro: readonly number[] }) => {
  const i = l ? Math.round(aVoxel(c, l.centro)[EJES[plano.value].pasa]) : n.value >> 1
  return Math.min(n.value - 1, Math.max(0, i))
}
const suya = () => props.escena.lesiones.find((l) => l.n === elegido.value) ?? props.escena.lesiones.find((l) => l.posible_diana)
const i = ref(de(suya()))
watch([plano, elegido], ([p], [antes]) => { if (elegido.value != null || p !== antes) i.value = de(suya()) })

const ancho = computed(() => c.forma[EJES[plano.value].col] * c.paso_mm[EJES[plano.value].col])
const alto = computed(() => c.forma[EJES[plano.value].fila] * c.paso_mm[EJES[plano.value].fila])
const marcas = computed(() => cruzadas(props.escena, plano.value, i.value))
const lados = computed(() => (plano.value === 'sagital' ? [L('Delante', 'Front'), L('Detrás', 'Back')] : [L('Derecha', 'Right'), L('Izquierda', 'Left')]))

const lienzo = ref<HTMLCanvasElement | null>(null)
const vol = shallowRef<Uint8Array | null>(null)
const fallo = ref(false)
function pinta() {
  const el = lienzo.value
  if (!el || !vol.value) return
  const { ancho: w, alto: h, g } = corte(vol.value, c, plano.value, i.value)
  el.width = w; el.height = h
  const im = new ImageData(w, h)
  for (let k = 0; k < g.length; k++) { im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = g[k]!; im.data[k * 4 + 3] = 255 }
  el.getContext('2d')!.putImageData(im, 0, 0)
}
watch([vol, plano, i, lienzo], pinta, { flush: 'post' })
onMounted(async () => {
  try {
    const r = await fetch(props.base + c.fichero)
    const b = new Uint8Array(await r.arrayBuffer())
    if (!r.ok || b.length !== c.forma[0] * c.forma[1] * c.forma[2]) throw new Error('cortes: ' + r.status + ' ' + b.length)
    vol.value = b
  } catch (e) { console.error('[HigadoCorte]', e); fallo.value = true }
})
</script>

<template>
  <div class="hc">
    <Segmentado :model-value="plano" :opciones="planos" :etiqueta="L('Plano del corte', 'Slice plane')" @update:model-value="plano = $event as Plano" />
    <p v-if="fallo" class="hc__fallo">{{ L('Los cortes no han podido cargarse.', 'The slices could not load.') }}</p>
    <template v-else>
      <div class="hc__marco">
        <div class="hc__imagen" :style="{ aspectRatio: `${ancho} / ${alto}`, maxWidth: `calc(var(--hc-alto) * ${ancho / alto})` }">
          <canvas ref="lienzo" role="img" :aria-label="L(`Corte ${i + 1} de ${n} del TC`, `CT slice ${i + 1} of ${n}`)" />
          <svg :viewBox="`0 0 ${ancho} ${alto}`" aria-hidden="true">
            <g v-for="m in marcas" :key="m.l.n" class="hc__marca" :class="{ 'hc__marca--suya': m.l.n === elegido || (elegido == null && m.l.posible_diana) }" @click="elegido = elegido === m.l.n ? null : m.l.n">
              <circle class="hc__toque" :cx="m.x" :cy="m.y" :r="Math.max(12, m.r + 4)" />
              <circle class="hc__aro" :cx="m.x" :cy="m.y" :r="m.r + 2" />
            </g>
          </svg>
          <span v-for="m in marcas" :key="m.l.n" class="hc__n" aria-hidden="true" :style="{ left: `${(m.x + m.r + 4) / ancho * 100}%`, top: `${m.y / alto * 100}%` }">{{ m.l.n }}</span>
        </div>
      </div>
      <p class="hc__lados" aria-hidden="true"><span>{{ lados[0] }}</span><span>{{ lados[1] }}</span></p>
      <label :for="id" class="sr-only">{{ L('Corte', 'Slice') }}</label>
      <input :id="id" v-model.number="i" type="range" min="0" :max="n - 1" step="1" class="hc__barra" :aria-valuetext="L(`${i + 1} de ${n}`, `${i + 1} of ${n}`)">
    </template>
  </div>
</template>

<style scoped>
.hc { --hc-alto: 20rem; display: flex; flex-direction: column; gap: var(--sp-8); }
.hc__marco { display: grid; place-items: center; min-height: 0; }
.hc__imagen { position: relative; width: 100%; }
.hc__imagen canvas, .hc__imagen svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hc__marca { cursor: pointer; }
.hc__toque { fill: transparent; }
.hc__aro { fill: none; stroke: var(--escena-texto); stroke-width: 1; stroke-dasharray: 3 2; vector-effect: non-scaling-stroke; }
.hc__marca--suya .hc__aro { stroke-width: 2.5; stroke-dasharray: none; }
.hc__n { position: absolute; translate: 0 -50%; padding-inline: 2px; background: var(--escena-fondo); color: var(--escena-texto); font: 600 var(--texto-xs) / 1.1 var(--font-body); pointer-events: none; }
.hc__lados { display: flex; justify-content: space-between; margin: 0; font-size: var(--texto-xs); }
.hc__barra { width: 100%; min-height: var(--control-min); margin: 0; accent-color: var(--escena-texto); cursor: pointer; }
.hc__barra:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hc__fallo { margin: 0; }
</style>
