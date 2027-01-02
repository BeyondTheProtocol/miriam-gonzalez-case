<script setup lang="ts">
/**
 * LineaTiempo — el eje de todo /datos: las líneas de tratamiento como barras y solo los eventos
 * que un clínico cruza con las analíticas (diagnóstico, progresiones, ingresos, biopsias). El
 * resto de la cronología vive en /timeline. Comparte la ventana de tiempo con los minis de
 * debajo, así que una progresión aquí cae en la misma x que en cada analítica.
 * Tocar (o enfocar con teclado) un símbolo escribe el evento debajo: en el móvil no hay hover.
 */
import type { Evento, Forma, Lang, Texto } from '~/utils/datosCaso'

interface Linea { id: string; tratamiento: Texto; inicio: string; fin: string | null; motivo_fin?: Texto | null }
const props = defineProps<{ eventos: Evento[]; lineas: Linea[]; desde: number; hasta: number; hoy: string; lang: Lang; cabezal?: number | null
  /** dentro de «El caso en el tiempo»: sin los botones ‹ › (allí manda el reloj) y con el pie en una línea */
  compacta?: boolean
  /** línea de tratamiento elegida (su id): se resalta aquí y, en la página, su banda en cada analítica */
  etapa?: string | null }>()
const emit = defineEmits<{ etapa: [id: string | null] }>()
const L = (es: string, en: string) => (props.lang === 'en' ? en : es)

const caja = ref<HTMLElement | null>(null)
const W = useAncho(caja)
// dentro de «El caso en el tiempo» (compacta) o en reproducción manda el cabezal: sin entrada
const { armado, visto } = useEntradaViva(caja, 0.3, () => !props.compacta && props.cabezal == null)
const X = (t: number) => linEscala(props.desde, props.hasta, EJE_IZQ, W.value - EJE_DER)(t)
const hoyMs = computed(() => msFecha(props.hoy))

const Y_EJE = 12
const Y_LIN = 20
const Y_RT = 44
const Y_EV = 70
const H = 96

const ticks = computed(() => {
  const out: { x: number; txt: string; anio: boolean }[] = []
  const corto = props.hasta - props.desde < 420 * DIA_MS
  for (let a = new Date(props.desde).getUTCFullYear(); a <= new Date(props.hasta).getUTCFullYear(); a++)
    for (let m = 0; m < 12; m++) {
      const t = Date.UTC(a, m, 1)
      if (t < props.desde || t > props.hasta) continue
      if (m === 0) out.push({ x: X(t), txt: String(a), anio: true })
      else if (corto && m % 3 === 0) out.push({ x: X(t), txt: mesCorto(m, props.lang), anio: false })
    }
  return out
})

const lineas = computed(() => props.lineas.map((l) => {
  const sistemica = /^\d+L$/i.test(l.id)
  const rt = l.id.toUpperCase().startsWith('RT')
  if (!sistemica && !rt) return null
  const ini = rangoParcial(l.inicio)
  if (!ini) return null
  const fin = l.fin ? rangoParcial(l.fin) : null
  const a = Math.max(ini[0], props.desde)
  const b = Math.min(fin ? fin[1] + DIA_MS : props.hasta, props.hasta, props.cabezal ?? Infinity)
  if (b <= props.desde || a >= props.hasta || b <= a) return null
  return { ...l, rt, x: X(a), w: Math.max(3, X(b) - X(a)), futura: ini[0] > hoyMs.value, abierta: !fin }
}).filter((l): l is NonNullable<typeof l> => !!l))

const FORMA: Record<string, Forma> = { diagnostico: 'estrella', progresion: 'banderin', ingreso: 'aspa', molecular: 'rombo', tratamiento: 'cuadrado' }
const clave = (e: Evento) => e.dibujar && (e.clase === 'diagnostico' || e.clase === 'progresion' || e.clase === 'ingreso'
  || e.clase === 'tratamiento'
  || (e.clase === 'molecular' && (/biops|c[eé]lula/i.test(e.titulo.es) || e.destacado)))
const nombreCortoLinea = (l: Linea): string => {
  const txt = txtCaso(l.tratamiento, props.lang).split(' (')[0] ?? ''
  if (/dato|datopotamab/i.test(txt)) return `${l.id} Dato-DXd`
  if (/bg-?75202/i.test(txt)) return `${l.id} BG-75202`
  if (/abemaciclib/i.test(txt)) return `${l.id} Fulv+Abema`
  if (/ribociclib|letrozol/i.test(txt)) return `${l.id} ${L('Letrozol', 'Letrozole')}`
  return l.id
}
const eventos = computed(() => {
  const filas: number[] = []
  return props.eventos.filter(clave)
    .filter((e) => msFecha(e.hasta) >= props.desde && msFecha(e.desde) <= Math.min(props.hasta, props.cabezal ?? Infinity))
    .sort((a, b) => a.desde.localeCompare(b.desde))
    .map((e) => {
      const puntual = e.precision === 'dia' && e.desde === e.hasta
      const xa = X(msFecha(e.desde))
      const xb = X(msFecha(e.hasta) + DIA_MS)
      const x = puntual ? xa : (xa + xb) / 2
      let fila = filas.findIndex((u) => x - u > 13)
      if (fila === -1) { fila = filas.length < 2 ? filas.push(-1e9) - 1 : 1 }
      filas[fila] = x
      return { ...e, puntual, xa, xb, x, y: Y_EV + fila * 13 }
    })
})
const sel = ref<string | null>(null)
/* tocar una línea de tratamiento la elige (o la suelta): no mueve nada, solo dice dónde mirar */
function elegirEtapa(id: string) { sel.value = null; emit('etapa', props.etapa === id ? null : id) }
// Las barras de línea llevan una zona táctil transparente de 44 px de alto que llega hasta el carril de la radioterapia: las de RT se pintan después, para que no las tape.
const lineasPintadas = computed(() => [...lineas.value.filter((l) => !l.rt), ...lineas.value.filter((l) => l.rt)])
const etapaTxt = computed(() => { const l = lineas.value.find((x) => x.id === props.etapa); return l ? `${l.id} · ${txtCaso(l.tratamiento, props.lang).split(' (')[0]}` : '' })
// Con el dedo, símbolos a 14-16 px no se aciertan (lo midió `diseno`): anterior/siguiente de 44 px.
function mover(d: 1 | -1) {
  const lista = eventos.value
  if (!lista.length) return
  const i = lista.findIndex((e) => e.id === sel.value)
  const j = i === -1 ? (d === 1 ? 0 : lista.length - 1) : Math.min(lista.length - 1, Math.max(0, i + d))
  sel.value = lista[j].id
}
// en reproducción, el pie cuenta el último evento por el que ha pasado el cabezal
const elegido = computed(() => (props.cabezal != null ? eventos.value[eventos.value.length - 1] ?? null
  : eventos.value.find((e) => e.id === sel.value) ?? null))
</script>

<template>
  <figure ref="caja" class="lt" :class="{ 'lt--armado': armado, 'lt--visto': visto }">
    <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" class="lt__svg" role="group"
         :aria-label="L('Línea de tiempo: tratamientos y eventos clave', 'Timeline: treatments and key events')">
      <g v-for="tk in ticks" :key="tk.x">
        <line :x1="tk.x" :x2="tk.x" :y1="Y_EJE + 3" :y2="H" :class="tk.anio ? 'lt__rej-anio' : 'lt__rej'" />
        <text :x="tk.x + 3" :y="Y_EJE" :class="['lt__tick', { 'lt__tick--anio': tk.anio }]">{{ tk.txt }}</text>
      </g>
      <g v-for="l in lineasPintadas" :key="l.id" :class="{ 'lt__lin': !l.rt && !compacta }" :tabindex="l.rt || compacta ? undefined : 0" :role="l.rt || compacta ? undefined : 'button'"
         :aria-pressed="l.rt || compacta ? undefined : etapa === l.id" :aria-label="l.rt || compacta ? undefined : `${l.w > 108 ? nombreCortoLinea(l) : l.id} — ${txtCaso(l.tratamiento, lang)}${l.motivo_fin ? `. ${txtCaso(l.motivo_fin, lang)}` : ''}. ${L('Resaltar en las analíticas', 'Highlight on the charts')}`"
         @click="!l.rt && !compacta && elegirEtapa(l.id)" @keydown.enter.prevent="!l.rt && !compacta && elegirEtapa(l.id)" @keydown.space.prevent="!l.rt && !compacta && elegirEtapa(l.id)">
        <rect v-if="!l.rt && !compacta" :x="l.x" :y="Y_LIN - 12" :width="Math.max(l.w, 24)" height="44" fill="transparent" />
        <rect :x="l.x" :y="l.rt ? Y_RT : Y_LIN" :width="l.w" :height="l.rt ? 8 : 20" rx="3"
              :class="['lt__linea', 'lt__crece', { 'lt__linea--rt': l.rt, 'lt__linea--futura': l.futura, 'lt__linea--sel': etapa === l.id }]"
              :style="{ animationDelay: `${Math.round((l.x / W) * 900)}ms` }">
          <title v-if="l.rt || compacta">{{ l.id }} · {{ txtCaso(l.tratamiento, lang) }}{{ l.motivo_fin ? ` → ${txtCaso(l.motivo_fin, lang)}` : '' }}</title>
        </rect>
        <text v-if="!l.rt && l.w > 22" :x="l.x + 5" :y="Y_LIN + 14" class="lt__linea-txt">{{ l.w > 108 ? nombreCortoLinea(l) : l.id }}</text>
      </g>
      <line :x1="X(hoyMs)" :x2="X(hoyMs)" :y1="Y_EJE + 3" :y2="H" class="lt__hoy" />
      <line v-if="cabezal != null" :x1="X(cabezal)" :x2="X(cabezal)" :y1="0" :y2="H" class="lt__cabezal" />
      <g v-for="e in eventos" :key="e.id" class="lt__ev" tabindex="0" role="button" :style="{ animationDelay: `${300 + Math.round((e.x / W) * 1100)}ms` }"
         :aria-label="`${e.fecha_texto}: ${txtCaso(e.titulo, lang)}`" :aria-pressed="sel === e.id"
         @click="sel = sel === e.id ? null : e.id; emit('etapa', null)" @keydown.enter.prevent="sel = e.id" @keydown.space.prevent="sel = e.id">
        <rect v-if="!e.puntual" :x="e.xa" :y="e.y - 2" :width="Math.max(2, e.xb - e.xa)" height="4" class="lt__franja" />
        <rect :x="e.x - 12" :y="e.y - 12" width="24" height="24" fill="transparent" />
        <path :d="pathForma(FORMA[e.clase ?? ''] ?? 'circulo', e.x, e.y, 5)"
              :class="['lt__glifo', { 'lt__glifo--fuerte': e.clase === 'progresion' || e.clase === 'diagnostico', 'lt__glifo--sel': sel === e.id }]" />
      </g>
    </svg>
    <div class="lt__nav" :class="{ 'lt__nav--compacta': compacta }">
      <button v-if="!compacta" type="button" class="lt__paso" :aria-label="L('Evento anterior', 'Previous event')" :disabled="cabezal != null" @click="mover(-1)">‹</button>
      <figcaption class="lt__pie" :aria-live="compacta ? 'off' : 'polite'">
        <template v-if="elegido"><strong class="nums">{{ elegido.fecha_texto }}</strong> · {{ txtCaso(elegido.titulo, lang) }}</template>
        <!-- dos líneas como mucho: el pie reserva ese alto y lo de debajo no salta (el texto entero va en el aria-label de la barra) -->
        <span v-else-if="etapaTxt" class="lt__etapa">{{ etapaTxt }}</span>
        <!-- en compacta no hay flechas ni hace falta tocar: el pie se queda en blanco hasta el primer evento -->
        <template v-else-if="!compacta">{{ L('Toca un símbolo o usa las flechas para ver qué pasó.', 'Tap a symbol or use the arrows to see what happened.') }}</template>
      </figcaption>
      <button v-if="!compacta" type="button" class="lt__paso" :aria-label="L('Evento siguiente', 'Next event')" :disabled="cabezal != null" @click="mover(1)">›</button>
    </div>
    <p class="lt__ley">
      <span><svg width="14" height="12" aria-hidden="true"><path :d="pathForma('estrella', 7, 6, 4.5)" class="lt__glifo lt__glifo--fuerte" /></svg>{{ L('diagnóstico', 'diagnosis') }}</span>
      <span><svg width="14" height="12" aria-hidden="true"><path :d="pathForma('banderin', 5, 6, 4)" class="lt__glifo lt__glifo--fuerte" /></svg>{{ L('progresión', 'progression') }}</span>
      <span><svg width="14" height="12" aria-hidden="true"><path :d="pathForma('rombo', 7, 6, 4.5)" class="lt__glifo" /></svg>{{ L('biopsia / célula', 'biopsy / single-cell') }}</span>
      <span><svg width="14" height="12" aria-hidden="true"><path :d="pathForma('cuadrado', 7, 6, 3.8)" class="lt__glifo" /></svg>{{ L('tratamiento / control', 'treatment / control') }}</span>
      <span><svg width="14" height="12" aria-hidden="true"><path :d="pathForma('aspa', 7, 6, 4)" class="lt__glifo" /></svg>{{ L('ingreso', 'hospitalization') }}</span>
      <span><svg width="18" height="12" aria-hidden="true"><rect x="0" y="4" width="18" height="5" rx="2" class="lt__linea lt__linea--rt" /></svg>{{ L('radioterapia', 'radiotherapy') }}</span>
    </p>
  </figure>
</template>

<style scoped>
.lt { margin: 0; }
.lt__svg { display: block; overflow: visible; }
.lt__rej { stroke: var(--viz-rejilla); }
.lt__rej-anio { stroke: var(--viz-eje); }
.lt__tick { font: 500 var(--texto-xs) var(--font-mono); fill: var(--color-text-soft); }
.lt__tick--anio { font-weight: 700; fill: var(--color-text); }
/* el trazo lleva el contraste ≥3:1 del objeto (WCAG 1.4.11); el relleno claro deja leer «1L» */
.lt__linea { fill: var(--viz-sev-2); stroke: var(--color-text); stroke-opacity: 0.8; }
.lt__linea--rt { fill: var(--viz-sev-4); stroke: none; }
.lt__linea--futura { fill: none; stroke-dasharray: 4 3; stroke-opacity: 0.8; }
.lt__lin { cursor: pointer; outline: none; }
.lt__linea--sel { stroke: var(--color-miriam); stroke-opacity: 1; stroke-width: 2.5; }
.lt__lin:focus-visible .lt__linea { stroke: var(--color-miriam); stroke-opacity: 1; stroke-width: 2.5; }
.lt__linea-txt { font: 700 var(--texto-xs) var(--font-mono); fill: var(--color-text); pointer-events: none; }
.lt__hoy { stroke: var(--color-miriam); stroke-width: 1.5; }
.lt__cabezal { stroke: var(--color-miriam); stroke-width: 2.5; }
.lt__ev { cursor: pointer; outline: none; }
.lt__ev:focus-visible .lt__glifo { stroke: var(--color-miriam); stroke-width: 2.5; }
.lt__franja { fill: var(--color-text); fill-opacity: 0.18; }
.lt__glifo { fill: var(--color-bg); stroke: var(--color-text); stroke-width: 1.4; }
.lt__glifo--fuerte { fill: var(--color-text); }
.lt__glifo--sel { fill: var(--color-miriam); stroke: var(--color-miriam); }
/* entrada: las barras crecen de izquierda a derecha y los eventos saltan en orden de fecha */
.lt__crece, .lt__ev { transform-box: fill-box; }
.lt__crece { transform-origin: left center; }
.lt__ev { transform-origin: center; }
.lt--armado:not(.lt--visto) .lt__crece { transform: scaleX(0); }
.lt--armado:not(.lt--visto) .lt__ev { opacity: 0; }
.lt--visto .lt__crece { animation: lt-crece 700ms var(--curva-salida) both; }
.lt--visto .lt__ev { animation: lt-pop 420ms var(--curva-salida) both; }
@keyframes lt-crece { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes lt-pop { 0% { opacity: 0; transform: scale(0.2); } 70% { opacity: 1; transform: scale(1.35); } 100% { opacity: 1; transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .lt--visto .lt__ev, .lt--visto .lt__crece { animation: none; } }
.lt__nav { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
.lt__paso { flex: none; width: 44px; height: 44px; border-radius: 999px; border: 1px solid rgb(var(--color-text-rgb) / 0.2); font: 700 22px/1 var(--font-body); color: var(--color-text); }
.lt__paso:disabled { opacity: 0.35; }
.lt__paso:focus-visible { outline: 2px solid var(--color-miriam); outline-offset: 2px; }
.lt__pie { flex: 1; font: 400 14px/1.4 var(--font-body); color: var(--color-text); margin: 0; min-height: 2.8em; display: flex; align-items: center; }
.lt__nav--compacta .lt__pie { display: block; min-height: 1.4em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; }
.lt__etapa { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
.lt__ley { display: flex; flex-wrap: wrap; gap: 4px 12px; font: 400 var(--texto-xs) var(--font-body); color: var(--color-text-soft); margin: 4px 0 0; }
.lt__ley span { display: inline-flex; align-items: center; gap: 4px; }
/* T3-BARRIDO: a la escala 13/15/16/17 desde `lg`; el móvil conserva su valor (regla de la tanda). */
@media (min-width: 1024px) { .lt__pie { font-size: var(--texto-sm); } }
</style>
