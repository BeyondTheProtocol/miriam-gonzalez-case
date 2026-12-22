<script setup lang="ts">
/**
 * HigadoCorte — los cortes del TC de /higado (17-dic-2026; un plano grande y dos miniaturas desde el 22-dic-2026, con el consenso del
 * comité de diseño y de los jueces). Comparte con el 3D y con la lista la lesión elegida: al elegirla, los tres planos van a ella. El
 * grande se pasa con una barra, con ‹ › o con la rueda sobre la imagen; una miniatura lo cambia de plano. Cada plano marca con líneas
 * dónde lo cortan los otros dos. Tocar un círculo elige esa lesión (desmarcar, en la lista). La ficha da el número de imagen de la lesión para encontrarla en el TC original.
 */
import { EJES, ROMANO, aVoxel, bordeSegmento, corte, cruzadas, imagenDe, volumenDe, type EscenaHigado, type Plano } from '~/utils/higado'

const props = defineProps<{ base: string; escena: EscenaHigado }>()
const elegido = defineModel<number | null>({ default: null })
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const id = useId()

const c = props.escena.cortes!   // la página solo lo monta si hay cortes
const PLANOS: Plano[] = ['axial', 'coronal', 'sagital']
// cuatro píxeles de pantalla por vóxel como mucho: más, con el volumen a 2 mm, solo emborrona
const AUMENTO = 4
const nombre = (p: Plano) => ({ axial: 'Axial', coronal: 'Coronal', sagital: L('Sagital', 'Sagittal') })[p]
const suya = computed(() => props.escena.lesiones.find((l) => l.n === elegido.value) ?? props.escena.lesiones.find((l) => l.posible_diana))
const en = (p: Plano) => {
  const k = EJES[p].pasa, v = suya.value ? Math.round(aVoxel(c, suya.value.centro)[k]) : c.forma[k] >> 1
  return Math.min(c.forma[k] - 1, Math.max(0, v))
}
const donde = reactive<Record<Plano, number>>({ axial: en('axial'), coronal: en('coronal'), sagital: en('sagital') })
// una lesión que ya no está en este TC no mueve los cortes
watch(elegido, (n) => { if (props.escena.lesiones.some((l) => l.n === n)) for (const p of PLANOS) donde[p] = en(p) })

// el número de imagen de la propia lesión sale de su centro, sin pasar por la rejilla de la web
const imagenSuya = computed(() => (c.imagen && suya.value ? Math.round(c.imagen.por_mm * suya.value.centro[2] + c.imagen.en_cero) : undefined))
const grande = ref<Plano>('axial')
const minis = computed(() => PLANOS.filter((p) => p !== grande.value))
const lineas = ref(true)

const vol = shallowRef<Uint8Array | null>(null)
const seg = shallowRef<Uint8Array | null>(null)
const vistas = computed(() => Object.fromEntries(PLANOS.map((p) => {
  const { pasa, col, fila } = EJES[p], i = donde[p], s = suya.value?.segmento
  // dónde cortan los otros dos planos, con la misma cuenta que los círculos (columnas y filas van del final al principio)
  const cruces = PLANOS.filter((q) => q !== p).map((q) => {
    const k = EJES[q].pasa, v = (c.forma[k] - 0.5 - donde[q]) * c.paso_mm[k]
    return k === col ? { q, x: v } : { q, y: v }
  })
  return [p, {
    p, i, n: c.forma[pasa], ancho: c.forma[col] * c.paso_mm[col], alto: c.forma[fila] * c.paso_mm[fila], px: c.forma[col] * AUMENTO,
    marcas: cruzadas(props.escena, p, i), cruces,
    borde: seg.value && s ? bordeSegmento(seg.value, c, p, i, s) : '',
    // en el corte de la lesión, el mismo número que la ficha (comité de diseño, 22-dic-2026: dos números para el mismo corte confundían)
    imagen: p === 'axial' ? (suya.value && i === en('axial') && imagenSuya.value != null ? imagenSuya.value : imagenDe(c, i)) : undefined,
    lados: p === 'sagital' ? [L('Delante', 'Front'), L('Detrás', 'Back')] : [L('Derecha', 'Right'), L('Izquierda', 'Left')],
  }]
})) as Record<Plano, { p: Plano; i: number; n: number; ancho: number; alto: number; px: number; marcas: ReturnType<typeof cruzadas>; cruces: { q: Plano; x?: number; y?: number }[]; borde: string; imagen?: number; lados: string[] }>)
const g = computed(() => vistas.value[grande.value])

const raiz = ref<HTMLElement | null>(null)
const fallo = ref(false)
const dia = computed(() => new Date(props.escena.fecha + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }))
function pinta() {
  if (!vol.value) return
  // cada plano está en un solo lienzo, el grande o una miniatura: se buscan por su plano (las refs se cruzan al cambiar de sitio)
  for (const el of raiz.value?.querySelectorAll<HTMLCanvasElement>('canvas[data-plano]') ?? []) {
    const p = el.dataset.plano as Plano
    const { ancho: w, alto: h, g } = corte(vol.value, c, p, donde[p])
    el.width = w; el.height = h
    const im = new ImageData(w, h)
    for (let k = 0; k < g.length; k++) { im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = g[k]!; im.data[k * 4 + 3] = 255 }
    el.getContext('2d')!.putImageData(im, 0, 0)
  }
}
watch([vol, donde, grande], pinta, { flush: 'post' })

/* La rueda sobre la imagen pasa cortes; hacia abajo, hacia los pies (como el número de imagen del TC). En el primer o el último corte
   no se queda la rueda: la página sigue bajando. Un golpe de rueda es un corte; el panel táctil, que manda deltas pequeños, se acumula.
   La rueda solo pasa cortes con la imagen activada (se pulsa; se suelta al salir el puntero): sin eso, la página que baja se quedaba
   enganchada en los cortes (comité de diseño, 22-dic-2026). Sin activar, la página baja y un aviso dice cómo, una vez. */
const mueve = (d: number) => { const p = grande.value; donde[p] = Math.min(c.forma[EJES[p].pasa] - 1, Math.max(0, donde[p] + d)) }
let acumulado = 0
const activa = ref(false)
const aviso = ref(false)
let avisado = false, tAviso: ReturnType<typeof setTimeout> | undefined
function rueda(e: WheelEvent) {
  const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1)
  if (!d || e.ctrlKey) return
  if (!activa.value) {
    if (!avisado) { aviso.value = true; clearTimeout(tAviso); tAviso = setTimeout(() => { aviso.value = false; avisado = true }, 3000) }
    return
  }
  const paso = d > 0 ? -1 : 1, p = grande.value, sig = donde[p] + paso
  if (sig < 0 || sig > c.forma[EJES[p].pasa] - 1) { acumulado = 0; return }
  e.preventDefault()
  if (Math.abs(d) >= 50) { acumulado = 0; mueve(paso); return }
  acumulado += d
  if (Math.abs(acumulado) >= 30) { acumulado = 0; mueve(paso) }
}
// tocar un círculo elige la lesión y no activa la rueda; Esc la suelta (comité de diseño, 22-dic-2026)
const pulsa = (e: PointerEvent) => { if (!(e.target as Element).closest('.hc__marca--toca')) activa.value = true }
const suelta = (e: KeyboardEvent) => { if (e.key === 'Escape') activa.value = false }
watch(activa, (a) => { if (a) window.addEventListener('keydown', suelta); else window.removeEventListener('keydown', suelta) })
onBeforeUnmount(() => { window.removeEventListener('keydown', suelta); clearTimeout(tAviso) })

onMounted(async () => {
  try { vol.value = await volumenDe(props.base, c, c.fichero) } catch (e) { console.error('[HigadoCorte]', e); fallo.value = true }
  if (c.segmentos) try { seg.value = await volumenDe(props.base, c, c.segmentos) } catch (e) { console.error('[HigadoCorte]', e) }
})
</script>

<template>
  <div ref="raiz" class="hc" :style="{ '--hc-max': `${Math.max(c.forma[0], c.forma[1]) * AUMENTO}px` }">
    <p v-if="fallo" class="hc__fallo">{{ L('Los cortes no han cargado. Prueba a recargar la página.', 'The slices didn’t load. Try reloading the page.') }}</p>
    <template v-else>
      <div v-if="suya" class="hc__ficha" aria-live="polite">
        <p class="hc__ficha-lesion"><span class="hc__ficha-que">{{ elegido == null ? L('Posible diana', 'Possible target') : L('Lesión elegida', 'Selected lesion') }}</span> {{ L('Lesión', 'Lesion') }} {{ suya.n }}<template v-if="suya.segmento"> · {{ L('segmento', 'segment') }} {{ ROMANO[suya.segmento] }}</template></p>
        <p v-if="imagenSuya != null" class="hc__ficha-imagen">{{ L(`Serie ${c.imagen!.serie}, imagen ≈ ${imagenSuya}`, `Series ${c.imagen!.serie}, image ≈ ${imagenSuya}`) }}</p>
        <p v-if="imagenSuya != null">{{ L('Centro de la lesión, para buscarla en el TC original', 'Centre of the lesion, to find it in the original CT') }}</p>
      </div>

      <div class="hc__mandos">
        <div class="hc__planos" role="group" :aria-label="L('Plano en grande', 'Plane in the large view')">
          <button v-for="p in PLANOS" :key="p" type="button" class="hc__boton" :aria-pressed="grande === p" @click="grande = p">{{ nombre(p) }}</button>
        </div>
        <button type="button" class="hc__boton" :aria-pressed="lineas" @click="lineas = !lineas">{{ L('Líneas de referencia', 'Reference lines') }}</button>
      </div>

      <div class="hc__grande">
        <p class="hc__titulo">
          <b>{{ nombre(g.p) }} · {{ dia }}</b>
          <span v-if="g.imagen">{{ L(`Serie ${c.imagen!.serie}, imagen ≈ ${g.imagen}`, `Series ${c.imagen!.serie}, image ≈ ${g.imagen}`) }}</span>
        </p>
        <div class="hc__imagen hc__rueda" :style="{ aspectRatio: `${g.ancho} / ${g.alto}`, width: `min(100%, ${g.px}px)` }" :class="{ 'hc__rueda--activa': activa }" @wheel="rueda" @pointerdown="pulsa" @pointerleave="activa = false">
          <canvas :key="g.p" :data-plano="g.p" role="img" :aria-label="L(`Corte ${nombre(g.p).toLowerCase()} ${g.i + 1} de ${g.n} del TC`, `${nombre(g.p)} CT slice ${g.i + 1} of ${g.n}`)" />
          <svg v-if="vol" :viewBox="`0 0 ${g.ancho} ${g.alto}`" aria-hidden="true">
            <template v-if="lineas"><line v-for="x in g.cruces" :key="x.q" class="hc__cruce" v-bind="x.x != null ? { x1: x.x, x2: x.x, y1: 0, y2: g.alto } : { x1: 0, x2: g.ancho, y1: x.y, y2: x.y }" /></template>
            <template v-if="g.borde"><path class="hc__segmento hc__segmento--halo" :d="g.borde" /><path class="hc__segmento" :d="g.borde" /></template>
            <g v-for="m in g.marcas" :key="m.l.n" class="hc__marca hc__marca--toca" :class="{ 'hc__marca--suya': m.l.n === suya?.n, 'hc__marca--otra': elegido != null && m.l.n !== suya?.n, 'hc__marca--diana': m.l.posible_diana, 'hc__marca--duda': m.l.sin_confirmar || m.l.automatica }" @click="elegido = m.l.n">
              <circle class="hc__toque" :cx="m.x" :cy="m.y" :r="Math.max(9, m.r + 4)" />
              <circle v-if="m.l.n === suya?.n" class="hc__contra" :cx="m.x" :cy="m.y" :r="m.r + 6" />
              <circle v-if="m.l.n === suya?.n" class="hc__aro hc__aro--fuera" :cx="m.x" :cy="m.y" :r="m.r + 6" />
              <circle class="hc__contra" :cx="m.x" :cy="m.y" :r="m.r + 2" />
              <circle class="hc__aro" :cx="m.x" :cy="m.y" :r="m.r + 2" />
            </g>
          </svg>
          <span v-for="m in vol ? g.marcas : []" :key="m.l.n" class="hc__n" :class="{ 'hc__n--diana': m.l.posible_diana, 'hc__n--suya': m.l.n === suya?.n}" aria-hidden="true" :style="{ left: `${(m.x + m.r + (m.l.n === suya?.n ? 8 : 4)) / g.ancho * 100}%`, top: `${m.y / g.alto * 100}%` }">{{ m.l.n }}</span>
          <span v-if="aviso" class="hc__pista" aria-hidden="true">{{ L('Haz clic en la imagen para pasar cortes con la rueda', 'Click the image to scroll through the slices') }}</span>
          <span v-if="!vol" class="hc__carga" role="status"><span class="visor__carga anima-esencial" aria-hidden="true" />{{ L('Cargando los cortes…', 'Loading the slices…') }}</span>
        </div>
        <p class="hc__lados" aria-hidden="true" :style="{ width: `min(100%, ${g.px}px)` }"><span>{{ g.lados[0] }}</span><span>{{ g.lados[1] }}</span></p>
      </div>

      <div class="hc__pasos">
        <button type="button" class="hc__boton hc__paso" :aria-disabled="g.i <= 0" :aria-label="L('Corte anterior', 'Previous slice')" @click="mueve(-1)"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg></button>
        <label :for="`${id}-barra`" class="sr-only">{{ L(`Corte ${nombre(g.p).toLowerCase()}`, `${nombre(g.p)} slice`) }}</label>
        <input :id="`${id}-barra`" v-model.number="donde[g.p]" type="range" min="0" :max="g.n - 1" step="1" class="hc__barra" :aria-valuetext="L(`${g.i + 1} de ${g.n}`, `${g.i + 1} of ${g.n}`) + (g.imagen ? L(`, imagen ≈ ${g.imagen}`, `, image ≈ ${g.imagen}`) : '')">
        <button type="button" class="hc__boton hc__paso" :aria-disabled="g.i >= g.n - 1" :aria-label="L('Corte siguiente', 'Next slice')" @click="mueve(1)"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg></button>
      </div>
      <p class="hc__ayuda">{{ activa ? L('Ya puedes pasar cortes con la rueda. Para soltarla, pulsa Esc o saca el puntero de la imagen', 'The wheel now scrolls through the slices. Press Esc or move the pointer off the image to release it') : L('Haz clic en la imagen para pasar cortes con la rueda', 'Click the image to scroll through the slices') }}</p>

      <!-- clave por posición: al cambiar de plano el botón pulsado sigue montado y conserva el foco (comité de diseño) -->
      <div class="hc__minis">
        <button v-for="(p, n) in minis" :key="n" type="button" class="hc__mini" :aria-label="L(`Ver el corte ${nombre(p).toLowerCase()} en grande`, `Show the ${nombre(p).toLowerCase()} slice in the large view`)" @click="grande = p">
          <span class="hc__mini-titulo">{{ nombre(p) }}</span>
          <span class="hc__imagen" :style="{ aspectRatio: `${vistas[p].ancho} / ${vistas[p].alto}`, maxWidth: `calc(var(--hc-mini) * ${vistas[p].ancho / vistas[p].alto})` }">
            <canvas :key="p" :data-plano="p" aria-hidden="true" />
            <svg v-if="vol" :viewBox="`0 0 ${vistas[p].ancho} ${vistas[p].alto}`" aria-hidden="true">
              <template v-if="lineas"><line v-for="x in vistas[p].cruces" :key="x.q" class="hc__cruce" v-bind="x.x != null ? { x1: x.x, x2: x.x, y1: 0, y2: vistas[p].alto } : { x1: 0, x2: vistas[p].ancho, y1: x.y, y2: x.y }" /></template>
              <template v-if="vistas[p].borde"><path class="hc__segmento hc__segmento--halo" :d="vistas[p].borde" /><path class="hc__segmento" :d="vistas[p].borde" /></template>
              <g v-for="m in vistas[p].marcas" :key="m.l.n" class="hc__marca" :class="{ 'hc__marca--suya': m.l.n === suya?.n, 'hc__marca--otra': elegido != null && m.l.n !== suya?.n, 'hc__marca--diana': m.l.posible_diana, 'hc__marca--duda': m.l.sin_confirmar || m.l.automatica }">
                <circle class="hc__contra" :cx="m.x" :cy="m.y" :r="m.r + 2" />
                <circle class="hc__aro" :cx="m.x" :cy="m.y" :r="m.r + 2" />
              </g>
            </svg>
          </span>
        </button>
      </div>

      <p v-if="seg && suya?.segmento" class="hc__leyenda"><svg width="26" height="10" aria-hidden="true"><path class="hc__segmento" d="M1 5h24" /></svg>{{ L(`Segmento ${ROMANO[suya.segmento]}, aproximado`, `Segment ${ROMANO[suya.segmento]}, approximate`) }}</p>
    </template>
  </div>
</template>

<style scoped>
/* Móvil y columna estrecha: ficha, mandos, el plano grande a todo el ancho, la barra y las miniaturas debajo. Con sitio, la ficha y las
   miniaturas pasan a una columna al lado del grande. */
.hc { --hc-mini: 9rem; /* ds-exc: alto de las miniaturas, solo de este visor */ display: grid; grid-template-columns: minmax(0, 1fr); grid-template-areas: "ficha" "mandos" "grande" "pasos" "ayuda" "minis" "leyenda"; gap: var(--sp-12); align-content: start; }
.hc p { margin: 0; font-size: var(--texto-xs); }
.hc__fallo { grid-column: 1 / -1; }
.hc__ficha { grid-area: ficha; display: grid; gap: var(--sp-4); padding: var(--sp-8) var(--sp-12); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); }
.hc .hc__ficha-lesion { font: 600 var(--texto-sm) / 1.3 var(--font-body); }
.hc__ficha-que { display: block; font: 400 var(--texto-xs) / 1.5 var(--font-body); }
.hc .hc__ficha-imagen { font: 600 var(--texto-lg) / 1.2 var(--font-body); font-variant-numeric: tabular-nums; }
.hc__mandos { grid-area: mandos; display: flex; flex-wrap: wrap; gap: var(--sp-8); align-items: center; }
.hc__planos { display: flex; flex-wrap: wrap; }
.hc__planos .hc__boton { border-radius: 0; }
.hc__planos .hc__boton:first-child { border-radius: var(--radius-btn) 0 0 var(--radius-btn); }
.hc__planos .hc__boton:last-child { border-radius: 0 var(--radius-btn) var(--radius-btn) 0; }
.hc__planos .hc__boton + .hc__boton { margin-left: -1px; }
.hc__boton { min-width: var(--control-min); min-height: var(--control-min); padding: 0 var(--sp-12); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); background: transparent; color: inherit; font: 400 var(--texto-sm) / 1.2 var(--font-body); cursor: pointer; }
.hc__boton[aria-pressed="true"] { position: relative; background: var(--seleccionado-bg); color: var(--seleccionado-text); border-color: currentColor; }
.hc__boton[aria-disabled="true"] { /* ds-exc: botón sin paso posible; aria-disabled y no disabled para que el foco no se pierda al llegar al extremo */ opacity: 0.4; cursor: default; }
.hc__boton:focus-visible, .hc__mini:focus-visible, .hc__barra:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; position: relative; z-index: 1; }
@media (hover: hover) and (pointer: fine) { .hc__boton:not([aria-pressed="true"], [aria-disabled="true"]):hover, .hc__mini:hover { background: var(--secundario-hover); } }
.hc__grande { grid-area: grande; display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
.hc__titulo { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 var(--sp-8); max-width: var(--hc-max); }
.hc__lados { display: flex; justify-content: space-between; gap: var(--sp-8); }
.hc__imagen { position: relative; display: block; background: var(--escena-fondo); }
.hc__imagen canvas, .hc__imagen svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hc__grande .hc__imagen { touch-action: pan-y; }
.hc__rueda--activa { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hc__pista { position: absolute; left: 50%; top: var(--sp-8); translate: -50% 0; padding: var(--sp-4) var(--sp-12); border-radius: var(--radius-pill); background: color-mix(in srgb, var(--escena-fondo) 86%, transparent); color: var(--escena-texto); font: 600 var(--texto-xs) / 1.3 var(--font-body); max-width: calc(100% - var(--sp-16)); width: max-content; text-align: center; pointer-events: none; z-index: 1; }
.hc__carga { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sp-8); color: var(--escena-texto); font-size: var(--texto-xs); }
.hc__carga .visor__carga { position: static; }
.hc__pasos { grid-area: pasos; display: flex; align-items: center; gap: var(--sp-8); max-width: var(--hc-max); }
.hc__paso { display: grid; place-items: center; padding: 0; }
.hc__paso path { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.hc__barra { flex: 1 1 auto; min-width: 0; min-height: var(--control-min); margin: 0; accent-color: var(--escena-texto); cursor: pointer; }
.hc__ayuda { grid-area: ayuda; display: none; max-width: var(--hc-max); min-height: 2lh; /* ds-exc: dos líneas reservadas para que el texto de la rueda activa no mueva lo de debajo */ }
@media (hover: hover) and (pointer: fine) { .hc__ayuda { display: block; } }
.hc__minis { grid-area: minis; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-8); }
.hc__mini { display: flex; flex-direction: column; align-items: center; gap: var(--sp-4); min-width: 0; min-height: var(--control-min); padding: var(--sp-4); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); background: transparent; color: inherit; cursor: pointer; }
.hc__mini .hc__imagen { width: 100%; }
.hc__mini-titulo { align-self: start; font-size: var(--texto-xs); }
.hc__leyenda { grid-area: leyenda; display: flex; align-items: center; gap: var(--sp-8); }
/* ds-exc: trazos y opacidades de las marcas sobre la imagen del TC, que no tienen token (como en el resto del visor) */
.hc__cruce { stroke: var(--escena-texto); stroke-width: 1; opacity: 0.45; vector-effect: non-scaling-stroke; }
.hc__segmento { fill: none; stroke: var(--hig-segmento); stroke-width: 2; stroke-dasharray: 7 5; vector-effect: non-scaling-stroke; }
.hc__segmento--halo { stroke: var(--escena-fondo); stroke-width: 4; stroke-dasharray: none; opacity: 0.85; }
.hc__marca--toca { cursor: pointer; }
.hc__toque { fill: transparent; }
.hc__aro { fill: none; stroke: var(--hig-lesion); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.hc__contra { fill: none; stroke: var(--escena-fondo); stroke-width: 4; vector-effect: non-scaling-stroke; }
.hc__marca--duda .hc__aro { stroke-dasharray: 4 3; }
.hc__marca--diana .hc__aro { stroke: var(--hig-diana); stroke-width: 2.2; }
/* la elegida, con un segundo aro; las demás que cruzan el corte se quedan atrás */
.hc__marca--suya .hc__aro { stroke: var(--escena-texto); stroke-width: 2.4; stroke-dasharray: none; }
.hc__marca--suya.hc__marca--diana .hc__aro { stroke: var(--hig-diana); }
.hc__marca--otra { opacity: 0.55; }
.hc__n { position: absolute; translate: 0 -50%; padding-inline: 2px; background: var(--escena-fondo); color: var(--hig-lesion); font: 600 var(--texto-xs) / 1.1 var(--font-body); pointer-events: none; }
.hc__n--diana { color: var(--hig-diana); }
.hc__n--suya { color: var(--escena-texto); font-size: var(--texto-sm); }
.hc__n--suya.hc__n--diana { color: var(--hig-diana); }
/* columna media (portátil): la ficha baja detrás de la barra para que plano y barra quepan a la vez; el título del plano ya da la imagen */
@container (min-width: 30rem) and (max-width: 43.99rem) {
  .hc { grid-template-areas: "mandos" "grande" "pasos" "ayuda" "ficha" "minis" "leyenda"; }
}
/* ds-exc: el visor pasa a dos columnas cuando caben 524 px y la columna de la ficha (11-16rem) */
@container (min-width: 44rem) {
  .hc { grid-template-columns: minmax(0, var(--hc-max)) minmax(11rem, 16rem); grid-template-areas: "mandos ficha" "grande ficha" "grande minis" "pasos minis" "ayuda minis" "leyenda minis"; grid-template-rows: auto auto 1fr auto auto auto; column-gap: var(--sp-24); }
  .hc__ficha { align-self: start; }
  .hc__minis { grid-template-columns: minmax(0, 1fr); align-content: start; }
}
</style>
