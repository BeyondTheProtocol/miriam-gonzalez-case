<script setup lang="ts">
/**
 * El hígado de Miriam con la posible diana señalada (Miriam, 17-dic-2026: «publica ya algo y ve iterando sobre lo publicado»). El 3D y
 * la lista, y los cortes del TC si el estudio los trae: elegir una lesión en un sitio la elige en todos. Hoy lleva el TC del 8-sep-2026
 * con los datos que ya enseña /lesiones; el del 1-dic, con cortes, sale de `visor3d web-estudio` (Polaris), sin identificadores.
 */
import datos from '~/data/higado.json'
import { ROMANO, type EscenaHigado, type LesionHigado } from '~/utils/higado'

const escena = datos as unknown as EscenaHigado
const BASE = escena.cortes ? '/higado-tc/' : '/lesiones/higado/'
const conSegmento = escena.lesiones.every((l) => l.segmento)
const aprox = (l: { sin_confirmar?: boolean; automatica?: boolean }) => l.sin_confirmar || l.automatica
const { locale } = useI18n()
const localePath = useLocalePath()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const titulo = () => copyHerramienta('liver', locale.value)[0]
const descripcion = () => copyHerramienta('liver', locale.value)[1]
useSeoMeta({
  title: titulo, description: descripcion, ogTitle: titulo, ogDescription: descripcion,
  ogType: 'website', twitterCard: 'summary_large_image', twitterTitle: titulo, twitterDescription: descripcion,
})
defineOgImage('Default.takumi', { title: titulo, description: descripcion })

const elegido = ref<number | null>(null)
const verAntes = ref(true)
// en el móvil la lista empieza corta; en el ordenador va entera, con su propio desplazamiento
const CORTA = 10
const todas = ref(false)
const diana = escena.lesiones.find((l) => l.posible_diana)
const mm = (v: number) => v.toLocaleString(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const enFecha = (f: string, o: Intl.DateTimeFormatOptions) => new Date(f + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { ...o, timeZone: 'UTC' })
const dianas = (escena as { dianas?: { fecha: string, antes_mm: number, ahora_mm: number } }).dianas
const mesDianas = computed(() => (dianas ? enFecha(dianas.fecha, { month: 'long' }) : ''))
const fecha = computed(() => enFecha(escena.fecha, { day: 'numeric', month: 'long', year: 'numeric' }))
const mesAhora = computed(() => enFecha(escena.fecha, { month: 'long' }))
const mesAntes = computed(() => (escena.antes ? enFecha(escena.antes.fecha, { month: 'long' }) : ''))
const alt = computed(() => L(`Hígado de Miriam en 3D, desde su TC del ${fecha.value}, con los vasos, la vesícula y las lesiones`,
  `Miriam’s liver in 3D, from her CT of ${fecha.value}, with the vessels, the gallbladder and the lesions`))
// la barra de evolución: `momento` va con el dedo y `dia` es la prueba más cercana. La lista y los cortes son del último TC: elegir ahí vuelve a él
const fechas = escena.evolucion.pruebas.map((p) => p.fecha)
const HOY = fechas.length - 1
const momento = ref(HOY)
const dia = computed(() => Math.round(momento.value))
const encaja = () => { momento.value = dia.value }
function teclaBarra(e: KeyboardEvent) {
  const a = ({ ArrowLeft: dia.value - 1, ArrowDown: dia.value - 1, ArrowRight: dia.value + 1, ArrowUp: dia.value + 1, Home: 0, End: HOY } as Record<string, number>)[e.key]
  if (a == null) return
  e.preventDefault(); momento.value = Math.min(HOY, Math.max(0, a))
}
const suDia = computed(() => enFecha(fechas[dia.value]!, { day: 'numeric', month: 'long', year: 'numeric' }))
const mesDia = computed(() => enFecha(fechas[dia.value]!, { month: 'long' }))
const automatica = computed(() => !!escena.evolucion.pruebas[dia.value]?.automatica)
const avisoAuto = computed(() => L('Contornos automáticos, no comparables con los medidos; los más tenues, estimados.', 'Automatic outlines, not comparable with the measured ones; the faintest are estimated.'))
const corta = (i: number) => enFecha(fechas[i]!, { day: 'numeric', month: 'short' })
// cuántas lesiones había en la última prueba medida anterior a la de la barra
const cuentaAntes = computed(() => {
  const k = escena.evolucion.pruebas.findLastIndex((p, i) => i < dia.value && !p.automatica)
  if (k < 0) return ''
  const n = escena.evolucion.pistas.filter((p) => p.estado[k] !== 'no').length
  return L(`${n} el ${corta(k)}`, `${n} on ${corta(k)}`)
})
// la tarjeta dice primero el tamaño de la fecha que marca la barra
const dianaTexto = computed(() => {
  const d = diana
  if (!d) return ''
  const hoy = `${mm(d.mm)} mm ${L('en', 'in')} ${mesAhora.value}`
  if (dia.value === HOY) return hoy + (d.antes_mm ? ` (${mm(d.antes_mm)} ${L('en', 'in')} ${mesAntes.value})` : '')
  const x = escena.evolucion.pistas.find((p) => p.n === d.n)?.mm[dia.value]
  return `${x != null ? `${mm(x)} mm` : L('sin medida', 'not measured')} ${L('en', 'in')} ${mesDia.value} (${hoy})`
})
const alterna = (n: number) => { elegido.value = elegido.value === n ? null : n }
// la lista es la de la prueba que marca la barra; cada lesión conserva su número en todas (Miriam, 17-dic-2026)
const iAntes = fechas.indexOf(escena.antes?.fecha ?? '')
// cuánto hígado ocupan las lesiones medidas ese día: esferas de su diámetro sobre el volumen de la malla del hígado (la del último TC)
const higadoMl = (escena as { higado_ml?: number }).higado_ml
function ocupado(k: number) {
  if (!higadoMl || k < 0 || escena.evolucion.pruebas[k]?.automatica) return null
  const ml = escena.evolucion.pistas.reduce((t, p) => t + (p.mm[k] != null ? Math.PI / 6 * p.mm[k]! ** 3 : 0), 0) / 1000
  return ml > 0 ? ml / higadoMl * 100 : null
}
// todas las lesiones medidas en la prueba de referencia de la lista: suma de diámetros entonces y hoy (la que ya no se ve suma 0;
// la que hoy solo tiene contorno automático no entra, porque no hay cifra que comparar)
const todasSuma = (() => {
  const ps = escena.evolucion.pistas.filter((p) => p.mm[iAntes] != null && p.estado[HOY] !== 'auto' && p.estado[HOY] !== 'estimada')
  // se suma en décimas enteras: en coma flotante 433,5 salía 433,49999 y se pintaba 433
  const suma = (k: number) => Math.round(ps.reduce((t, p) => t + Math.round((p.mm[k] ?? 0) * 10), 0) / 10)
  const antes = suma(iAntes)
  return iAntes >= 0 && iAntes < HOY && antes > 0 ? { n: ps.length, antes, ahora: suma(HOY), fuera: ps.filter((p) => p.mm[HOY] == null).length } : null
})()
const signo = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0')
const filas = computed(() => dia.value === HOY
  ? escena.lesiones.map((l) => ({ n: l.n, segmento: l.segmento, antes: l.antes_mm, ahora: l.mm as number | undefined, l: l as LesionHigado | undefined }))
  : escena.evolucion.pistas.filter((p) => p.estado[dia.value] !== 'no').map((p) => {
    // en una fecha anterior la fila dice el tamaño de ESA fecha, o qué hubo si nadie lo midió
    return { n: p.n, segmento: p.segmento, antes: p.mm[iAntes] ?? undefined, ahora: p.mm[dia.value] ?? undefined, l: undefined as LesionHigado | undefined, sin: p.estado[dia.value] === 'auto' ? L('automático', 'automatic') : L('sin contorno', 'no outline') }
  }).sort((a, b) => (b.ahora ?? b.antes ?? 0) - (a.ahora ?? a.antes ?? 0) || a.n - b.n))
watch(filas, (fs) => { if (elegido.value != null && !fs.some((f) => f.n === elegido.value)) elegido.value = null })
</script>

<template>
  <section class="hig visor" :class="{ 'hig--sin-cortes': !escena.cortes }" data-tema="oscuro" data-visor="higado" aria-labelledby="higado-titulo">
    <header class="hig__cabeza">
      <h1 id="higado-titulo" class="h3-seccion">{{ titulo() }}</h1>
      <p>{{ dia === HOY ? L(`TC del ${suDia}`, `CT of ${suDia}`) : L(`Lesiones del ${suDia}. Hígado, vasos y cortes: TC de ${mesAhora}`, `Lesions from ${suDia}. Liver, vessels and slices: ${mesAhora} CT`) }}</p>
      <!-- tres cifras que siguen a la barra; cada casilla guarda su hueco para que nada salte -->
      <dl class="hig__kpis">
        <div>
          <dt>{{ L('Lesiones', 'Lesions') }}</dt>
          <dd>{{ automatica ? '—' : filas.length }}</dd>
          <dd class="hig__kpi-nota">{{ automatica ? L('contorno automático, sin recuento', 'automatic outline, no count') : cuentaAntes }}</dd>
        </div>
        <div v-if="dia === HOY && todasSuma">
          <dt>{{ L(`Las ${todasSuma.n} lesiones de ${mesAntes}`, `The ${todasSuma.n} ${mesAntes} lesions`) }}</dt>
          <dd>{{ signo(Math.round((todasSuma.ahora / todasSuma.antes - 1) * 100)) }} %</dd>
          <dd class="hig__kpi-nota">{{ L(`sus diámetros suman de ${todasSuma.antes} a ${todasSuma.ahora} mm en ${mesAhora}; ${todasSuma.fuera} ya no se ven`, `their diameters add up from ${todasSuma.antes} to ${todasSuma.ahora} mm in ${mesAhora}; ${todasSuma.fuera} no longer visible`) }}</dd>
        </div>
        <div v-if="dianas">
          <dt>{{ L('Las 2 lesiones que mide el ensayo', 'The 2 lesions the trial measures') }}</dt>
          <dd>{{ dia === HOY ? `−${Math.round((1 - dianas.ahora_mm / dianas.antes_mm) * 100)} %` : '—' }}</dd>
          <dd class="hig__kpi-nota">{{ dia === HOY ? L(`en el hígado; sus diámetros suman de ${dianas.antes_mm} a ${dianas.ahora_mm} mm, de ${mesDianas} a ${mesAhora}`, `in the liver; their diameters add up from ${dianas.antes_mm} to ${dianas.ahora_mm} mm, ${mesDianas} to ${mesAhora}`) : L(`se compara ${mesDianas} con ${mesAhora}`, `compares ${mesDianas} with ${mesAhora}`) }}</dd>
        </div>
        <div v-if="ocupado(dia) != null">
          <dt>{{ L('Hígado ocupado', 'Liver occupied') }}</dt>
          <dd>≈ {{ mm(ocupado(dia)!) }} %</dd>
          <dd class="hig__kpi-nota">{{ L(`estimado: esferas del diámetro mayor, sobre el hígado de ${mesAhora}`, `estimate: spheres of the longest diameter, over the ${mesAhora} liver`) }}{{ dia === HOY && ocupado(iAntes) != null ? L(`; ≈ ${mm(ocupado(iAntes)!)} % en ${mesAntes}`, `; ≈ ${mm(ocupado(iAntes)!)} % in ${mesAntes}`) : '' }}</dd>
        </div>
        <div v-if="dia === HOY && dianas">
          <dt>{{ L('Respuesta en el ensayo', 'Response in the trial') }}</dt>
          <dd>{{ L('Parcial', 'Partial') }}</dd>
        </div>
      </dl>
    </header>
    <div v-if="diana" class="hig__diana">
      <button type="button" class="hig__fila" :aria-pressed="elegido === diana.n" @click="alterna(diana.n)">
        <b><span class="hig__punto" aria-hidden="true" />{{ L('Posible diana de biopsia', 'Possible biopsy target') }}</b>
        <span>{{ L('Lesión', 'Lesion') }} {{ diana.n }} · {{ L('segmento', 'segment') }} {{ ROMANO[diana.segmento ?? 0] }} · {{ dianaTexto }}</span>
      </button>
    </div>
    <div class="hig__modelo">
      <ClientOnly>
        <HigadoSolo v-model="elegido" :base="BASE" :escena="escena" :alt="alt" :ver-antes="verAntes" :momento="momento" />
        <template #fallback><span class="visor__carga anima-esencial hig__carga" aria-hidden="true" /></template>
      </ClientOnly>
    </div>
    <div class="hig__clave">
      <label v-if="dia > 0" class="hig__malla">
        <input v-model="verAntes" type="checkbox">
        <svg width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.5" /><path d="M1.5 8h13M8 1.5v13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" /></svg>
        {{ L('Malla: tamaño el', 'Mesh: size on') }} {{ corta(dia - 1) }}{{ escena.evolucion.pruebas[dia - 1]?.automatica ? L(', contorno automático', ', automatic outline') : '' }}
      </label>
    </div>
    <div v-if="fechas.length > 1" class="hig__tiempo">
      <input v-model.number="momento" type="range" min="0" :max="HOY" step="0.01" @change="encaja" @keydown="teclaBarra" :aria-label="L('Fecha del TC', 'CT date')" :aria-valuetext="automatica ? `${suDia}. ${avisoAuto}` : suDia">
      <div class="hig__fechas" aria-hidden="true">
        <button v-for="(f, i) in fechas" :key="f" type="button" tabindex="-1" :class="{ 'hig__fecha--suya': i === dia }" @click="momento = i">{{ corta(i) }}</button>
      </div>
    </div>
    <div class="hig__lista">
      <p id="higado-lista" class="hig__rotulo">{{ automatica ? L(`Lesiones de ${mesDia}, por su tamaño en ${mesAntes}`, `${mesDia} lesions, by their ${mesAntes} size`) : L(`${filas.length} lesiones en ${mesDia}, por tamaño`, `${filas.length} lesions in ${mesDia}, by size`) }}</p>
      <p class="hig__fila--tabla hig__columnas" aria-hidden="true">
        <span>{{ L('N.º', 'No.') }}</span><span>{{ conSegmento ? L('Segmento', 'Segment') : '' }}</span>
        <span class="hig__es">{{ L('Tamaño', 'Size') }}</span>
      </p>
      <ol class="hig__filas" aria-labelledby="higado-lista">
        <li v-for="(l, i) in filas" :key="l.n" :class="{ 'hig__resto': i >= CORTA && !todas && elegido !== l.n }">
          <button type="button" class="hig__fila hig__fila--tabla" :aria-pressed="elegido === l.n" @click="alterna(l.n)">
            <span><span class="sr-only">{{ L('Lesión ', 'Lesion ') }}</span>{{ l.n }}</span>
            <span v-if="!conSegmento" />
            <span v-else><span class="sr-only">{{ L('segmento ', 'segment ') }}</span>{{ ROMANO[l.segmento ?? 0] || '—' }}</span>
            <span>
              <span v-if="l.ahora" class="hig__es">{{ l.l && aprox(l.l) ? '≈ ' : '' }}{{ mm(l.ahora) }} mm</span><span v-else class="hig__es">{{ 'sin' in l ? l.sin : L('no se ve', 'not seen') }}</span>
              <span v-if="l.l && aprox(l.l)" class="sr-only">, {{ l.l.sin_confirmar ? L('sin confirmar', 'unconfirmed') : L('medida automática', 'automatic measurement') }}</span>
            </span>
          </button>
        </li>
      </ol>
      <button v-if="!todas && filas.length > CORTA" type="button" class="hig__fila hig__todas" @click="todas = true">{{ L(`Ver las ${filas.length}`, `Show all ${filas.length}`) }}</button>
    </div>
    <div v-if="escena.cortes" class="hig__cortes">
      <ClientOnly><HigadoCorte v-model="elegido" :base="BASE" :escena="escena" /></ClientOnly>
    </div>
  </section>
</template>

<style scoped>
/* ds-exc: violeta del segmento, el mismo código que la herramienta de biopsia (lo pidió Miriam el 17-dic-2026) */
.hig { --hig-diana: var(--color-cta); --hig-lesion: color-mix(in srgb, var(--color-cta) 34%, var(--color-bg)); --hig-segmento: var(--color-miriam-claro); display: grid; gap: var(--sp-16); padding: var(--sp-16); border-radius: 0; grid-template-columns: minmax(0, 1fr); }
.hig p { margin: 0; }
.hig__cabeza p { font-size: var(--texto-xs); line-height: 1.5; }
.hig__kpis { display: flex; flex-wrap: wrap; gap: var(--sp-12) var(--sp-24); margin: var(--sp-12) 0 0; }
.hig__kpis div { min-width: 6rem; }
.hig__kpis dt { font-size: var(--texto-xs); }
.hig__kpis dd { margin: 0; font: 600 var(--texto-xl) / 1.15 var(--font-body); font-variant-numeric: tabular-nums; }
.hig__kpis .hig__kpi-nota { max-width: 11rem; min-height: 3em; font: 400 var(--texto-xs) / 1.5 var(--font-body); }
.hig__modelo { position: relative; display: grid; height: 84vw; max-height: 32rem; }
.hig__tiempo { --n: v-bind('fechas.length'); max-width: 34rem; width: 100%; margin-inline: auto; }
/* la barra manda sobre el 3D, la lista y los cortes: sale del 3D y va arriba, en el centro (comité de diseño, 18-dic-2026) */
/* el mando de la barra cae justo encima de su fecha: se mete medio botón por cada lado */
.hig__tiempo input { display: block; width: calc(100% - 100% / var(--n) + 1rem); min-height: var(--control-min); margin: 0 auto; accent-color: var(--escena-texto); cursor: pointer; }
.hig__tiempo input:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hig__fechas { display: grid; grid-template-columns: repeat(var(--n), 1fr); margin-top: calc(-1 * var(--sp-12)); }
.hig__fechas button { min-height: var(--control-min); padding: 0; border: 0; background: transparent; color: inherit; font: 400 var(--texto-sm) / 1.2 var(--font-body); cursor: pointer; }
.hig__fechas .hig__fecha--suya { font-weight: 600; text-decoration: underline; text-underline-offset: 0.35em; text-decoration-thickness: 2px; }
.hig__punto { display: inline-block; width: 0.75em; height: 0.75em; margin-right: var(--sp-8); border-radius: 50%; background: var(--hig-diana); }
.hig__clave { display: grid; gap: var(--sp-4); max-width: 22rem; min-height: var(--control-min); font-size: var(--texto-xs); }
.hig .hig__malla { display: flex; align-items: center; gap: var(--sp-8); min-height: var(--control-min); }
.hig__malla input { width: 1.25rem; height: 1.25rem; margin: 0; accent-color: var(--hig-lesion); }
.hig__malla svg { color: var(--hig-lesion); }
label.hig__malla { cursor: pointer; }
.hig .hig__columnas { display: grid; gap: var(--sp-4); padding: 0 var(--sp-12) var(--sp-4); font-size: var(--texto-xs); }
.hig__es { display: inline-block; min-width: calc(4.6 * var(--texto-sm)); text-align: right; }
.hig__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
.hig__diana { display: grid; gap: var(--sp-8); font-size: var(--texto-sm); }
.hig .hig__rotulo { margin: 0 0 var(--sp-8); font: 600 var(--texto-sm) / 1.3 var(--font-body); color: inherit; }
.hig__filas { list-style: none; margin: 0; padding: 0; }
.hig__fila { display: grid; gap: var(--sp-4); width: 100%; min-height: var(--control-min); padding: var(--sp-8) var(--sp-12); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); background: transparent; color: inherit; font: 400 var(--texto-sm) / 1.3 var(--font-body); text-align: start; cursor: pointer; }
.hig__fila--tabla { grid-template-columns: 2rem 1fr auto; align-items: center; border-color: transparent; font-variant-numeric: tabular-nums; }
.hig__fila[aria-pressed="true"] { background: var(--seleccionado-bg); color: var(--seleccionado-text); border-color: currentColor; }
.hig__fila:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -2px; }
@media (hover: hover) and (pointer: fine) { .hig__fila:not([aria-pressed="true"]):hover { background: var(--secundario-hover); } }
.hig .hig__todas { margin-top: var(--sp-8); align-content: center; text-align: center; }
@media (max-width: 1023.98px) { .hig__resto { display: none; } }
@media (min-width: 1024px) {
  .hig { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1.2fr) minmax(20rem, 1fr) 16rem; gap: var(--sp-16) var(--sp-24); height: max(47rem, calc(100svh - 7rem)); padding: var(--sp-24); }
  .hig__cabeza { grid-area: 1 / 1 / 2 / 3; }
  .hig__diana { grid-area: 1 / 3; align-self: end; }
  .hig__tiempo { grid-area: 2 / 2; align-self: start; }
  .hig__modelo { grid-area: 2 / 1 / 4 / 2; height: auto; max-height: none; }
  .hig__cortes { grid-area: 3 / 2; align-self: start; }
  /* los cortes caben en su fila a cualquier alto de pantalla: antes se salían por arriba y por abajo */
  .hig__cortes :deep(.hc) { --hc-alto: clamp(11rem, calc((100svh - 36rem) * 0.6), 18rem); }
  .hig__cortes :deep(.hc__vista:not(.hc__vista--axial)) { --hc-alto: clamp(7.5rem, calc((100svh - 36rem) * 0.38), 11rem); }
  .hig__lista { grid-area: 2 / 3 / 4 / 4; display: flex; flex-direction: column; min-height: 0; }
  .hig .hig__todas { display: none; }
  .hig__filas { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
  .hig__clave { grid-area: 2 / 1; align-self: start; justify-self: start; z-index: 1; padding-right: var(--sp-12); border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 78%, transparent); }
  .hig--sin-cortes .hig__modelo { grid-area: 2 / 1 / 4 / 3; }
}
</style>
