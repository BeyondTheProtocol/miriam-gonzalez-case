<script setup lang="ts">
/**
 * El hígado de Miriam con la posible diana señalada (Miriam, 17-dic-2026: «publica ya algo y ve iterando sobre lo publicado»). El 3D y
 * la lista, y los cortes del TC si el estudio los trae: elegir una lesión en un sitio la elige en todos. Hoy lleva el TC del 8-sep-2026
 * con los datos que ya enseña /lesiones; el del 1-dic, con cortes, sale de `visor3d web-estudio` (Polaris), sin identificadores.
 */
import datos from '~/data/higado.json'
import { ROMANO, type EscenaHigado } from '~/utils/higado'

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
const dianaAntes = escena.antes?.lesiones.find((l) => l.posible_diana)
const diana = escena.lesiones.find((l) => l.posible_diana)
const mm = (v: number) => v.toLocaleString(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const enFecha = (f: string, o: Intl.DateTimeFormatOptions) => new Date(f + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { ...o, timeZone: 'UTC' })
const mesCorto = (f: string) => enFecha(f, { month: 'short' })
const fecha = computed(() => enFecha(escena.fecha, { day: 'numeric', month: 'long', year: 'numeric' }))
const mesAhora = computed(() => enFecha(escena.fecha, { month: 'long' }))
const mesAntes = computed(() => (escena.antes ? enFecha(escena.antes.fecha, { month: 'long' }) : ''))
const alt = computed(() => L(`Hígado de Miriam en 3D, desde su TC del ${fecha.value}, con los vasos, la vesícula y las lesiones`,
  `Miriam’s liver in 3D, from her CT of ${fecha.value}, with the vessels, the gallbladder and the lesions`))
const alterna = (n: number) => { elegido.value = elegido.value === n ? null : n }
</script>

<template>
  <section class="hig visor" :class="{ 'hig--sin-cortes': !escena.cortes }" data-tema="oscuro" data-visor="higado" aria-labelledby="higado-titulo">
    <header class="hig__cabeza">
      <h1 id="higado-titulo" class="h3-seccion">{{ titulo() }}</h1>
      <p>{{ L(`TC del ${fecha}`, `CT of ${fecha}`) }}</p>
    </header>
    <div class="hig__modelo">
      <ClientOnly>
        <HigadoSolo v-model="elegido" :base="BASE" :escena="escena" :alt="alt" :ver-antes="verAntes" />
        <template #fallback><span class="visor__carga anima-esencial hig__carga" aria-hidden="true" /></template>
      </ClientOnly>
      <Segmentado
        v-if="escena.antes" class="hig__antes" modo="toggle" :etiqueta="L('Comparar', 'Compare')" :model-value="verAntes ? ['antes'] : []"
        :opciones="[{ valor: 'antes', etiqueta: L(`Cómo era en ${mesAntes}`, `How it was in ${mesAntes}`) }]" @update:model-value="verAntes = $event.length > 0" />
    </div>
    <div v-if="escena.antes" class="hig__clave">
      <p class="hig__leyenda">
        <span><svg width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="currentColor" /></svg>{{ L(`Maciza: ${mesAhora}`, `Solid: ${mesAhora}`) }}</span>
        <span><svg width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.5" /><path d="M1.5 8h13M8 1.5v13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" /></svg>{{ L(`Malla: ${mesAntes}`, `Mesh: ${mesAntes}`) }}</span>
      </p>
      <p class="hig__breve">{{ L('≈, sin confirmar. Apoyo, no diagnóstico.', '≈, unconfirmed. A support tool, not a diagnosis.') }}</p>
    </div>
    <div v-if="escena.cortes" class="hig__cortes">
      <ClientOnly><HigadoCorte v-model="elegido" :base="BASE" :escena="escena" /></ClientOnly>
    </div>
    <div class="hig__lista">
      <div v-if="diana" class="hig__diana">
        <button type="button" class="hig__fila" :aria-pressed="elegido === diana.n" @click="alterna(diana.n)">
          <b>{{ L('Posible diana de biopsia', 'Possible biopsy target') }}</b>
          <span>{{ L('Lesión', 'Lesion') }} {{ diana.n }} · {{ L('segmento', 'segment') }} {{ ROMANO[diana.segmento ?? 0] }} · {{ mm(diana.mm) }} mm{{ dianaAntes ? L(` (${mm(dianaAntes.mm)} en ${mesAntes})`, ` (${mm(dianaAntes.mm)} in ${mesAntes})`) : '' }}</span>
        </button>
        <p>{{ L('Según un radiólogo, casi seguro la misma que se biopsió en agosto. La diana la decide el equipo médico.', 'According to a radiologist, almost certainly the one biopsied in August. The medical team decides the target.') }}</p>
      </div>
      <p id="higado-lista" class="hig__rotulo">{{ L('Lesiones, por tamaño', 'Lesions, by size') }}</p>
      <p class="hig__fila--tabla hig__columnas" aria-hidden="true">
        <span>{{ L('N.º', 'No.') }}</span><span>{{ conSegmento ? L('Segmento', 'Segment') : '' }}</span>
        <span>{{ escena.antes ? L(`${mesCorto(escena.antes.fecha)} y ${mesCorto(escena.fecha)}`, `${mesCorto(escena.antes.fecha)} and ${mesCorto(escena.fecha)}`) : L('Tamaño', 'Size') }}</span>
      </p>
      <ol class="hig__filas" aria-labelledby="higado-lista">
        <li v-for="l in escena.lesiones" :key="l.n">
          <button type="button" class="hig__fila hig__fila--tabla" :aria-pressed="elegido === l.n" @click="alterna(l.n)">
            <span><span class="sr-only">{{ L('Lesión ', 'Lesion ') }}</span>{{ l.n }}</span>
            <span v-if="!conSegmento" />
            <span v-else><span class="sr-only">{{ L('segmento ', 'segment ') }}</span>{{ ROMANO[l.segmento ?? 0] || '—' }}</span>
            <span><span v-if="l.antes_mm" class="hig__fue"><span class="sr-only">{{ L(`en ${mesAntes}, `, `in ${mesAntes}, `) }}</span>{{ mm(l.antes_mm) }}<span class="sr-only">{{ L(' mm; ahora, ', ' mm; now, ') }}</span></span><span class="hig__es">{{ aprox(l) ? '≈ ' : '' }}{{ mm(l.mm) }} mm</span><span v-if="aprox(l)" class="sr-only">, {{ l.sin_confirmar ? L('sin confirmar', 'unconfirmed') : L('medida automática', 'automatic measurement') }}</span></span>
          </button>
        </li>
      </ol>
    </div>
    <p class="hig__pie">
      <template v-if="!escena.cortes">{{ L('Tamaños del informe y de la lectura informal de un radiólogo; ≈, medida automática. Las esferas dan sitio y tamaño, no forma. Apoyo, no diagnóstico.',
        'Sizes from the report and from a radiologist’s informal reading; ≈, automatic measurement. The spheres show position and size, not shape. A support tool, not a diagnosis.') }}</template>
      <template v-else>{{ L('Tamaños de la lectura informal de un radiólogo, que no es un informe firmado; ≈, detección automática sin confirmar. Segmentos aproximados. Las esferas dan sitio y tamaño, no forma. Apoyo, no diagnóstico.',
        'Sizes from a radiologist’s informal reading, which is not a signed report; ≈, automatic detection, unconfirmed. Segments are approximate. The spheres show position and size, not shape. A support tool, not a diagnosis.') }}</template>
      <template v-if="escena.antes">{{ ' ' }}{{ L(`La malla clara es cómo era cada lesión en ${mesAntes}, centrada en la de ahora. Si está vacía, el radiólogo ya no la ve en este TC y su sitio es estimado.`, `The light mesh is how each lesion was in ${mesAntes}, centred on the current one. If it is empty, the radiologist no longer sees it on this CT and its place is estimated.`) }}</template>
      {{ ' ' }}<NuxtLink :to="localePath({ name: 'lesiones' })" class="link-inline">{{ L('Mama, hígado y hueso', 'Breast, liver and bone') }}</NuxtLink>
    </p>
  </section>
</template>

<style scoped>
.hig { display: grid; gap: var(--sp-16); padding: var(--sp-16); border-radius: 0; grid-template-columns: minmax(0, 1fr); }
.hig p { margin: 0; }
.hig__cabeza p, .hig__pie { font-size: var(--texto-xs); line-height: 1.5; }
.hig__modelo { position: relative; height: 96vw; max-height: 34rem; }
.hig__antes { position: absolute; left: 0; bottom: 0; }
.hig__clave { display: grid; gap: var(--sp-4); font-size: var(--texto-xs); }
.hig__leyenda { display: flex; flex-wrap: wrap; gap: var(--sp-4) var(--sp-16); }
.hig__leyenda span { display: inline-flex; align-items: center; gap: var(--sp-8); }
.hig .hig__columnas { display: grid; gap: var(--sp-4); padding: 0 var(--sp-12) var(--sp-4); font-size: var(--texto-xs); }
.hig__es { display: inline-block; min-width: 4.6em; text-align: right; }
.hig__fue { display: inline-block; min-width: 3.2em; margin-right: var(--sp-12); text-align: right; }
.hig__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
.hig__diana { display: grid; gap: var(--sp-8); margin-bottom: var(--sp-16); font-size: var(--texto-sm); }
.hig .hig__rotulo { margin: 0 0 var(--sp-8); font: 600 var(--texto-sm) / 1.3 var(--font-body); color: inherit; }
.hig__filas { list-style: none; margin: 0; padding: 0; }
.hig__fila { display: grid; gap: var(--sp-4); width: 100%; min-height: var(--control-min); padding: var(--sp-8) var(--sp-12); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); background: transparent; color: inherit; font: 400 var(--texto-sm) / 1.3 var(--font-body); text-align: start; cursor: pointer; }
.hig__fila--tabla { grid-template-columns: 2rem 1fr auto; align-items: center; border-color: transparent; font-variant-numeric: tabular-nums; }
.hig__fila[aria-pressed="true"] { background: var(--seleccionado-bg); color: var(--seleccionado-text); border-color: currentColor; }
.hig__fila:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -2px; }
@media (hover: hover) and (pointer: fine) { .hig__fila:not([aria-pressed="true"]):hover { background: var(--secundario-hover); } }
.hig__pie { max-width: var(--measure); text-wrap: pretty; }
@media (min-width: 1024px) {
  .hig { grid-template: auto minmax(0, 1fr) auto / minmax(0, 1.2fr) minmax(20rem, 1fr) 16rem; gap: var(--sp-16) var(--sp-24); height: max(40rem, calc(100svh - 7rem)); padding: var(--sp-24); }
  .hig__cabeza { grid-area: 1 / 1 / 2 / 3; }
  .hig__modelo { grid-area: 2 / 1; height: auto; max-height: none; }
  .hig__cortes { grid-area: 2 / 2; align-self: center; }
  .hig__lista { grid-area: 1 / 3 / 3 / 4; display: flex; flex-direction: column; min-height: 0; }
  .hig__filas { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
  .hig__pie { grid-area: 3 / 1 / 4 / 4; max-width: var(--measure); }
  .hig__breve { display: none; }
  .hig__clave { grid-area: 2 / 1; align-self: start; justify-self: start; z-index: 1; }
  .hig--sin-cortes .hig__modelo { grid-area: 2 / 1 / 3 / 3; }
}
</style>
