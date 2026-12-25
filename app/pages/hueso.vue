<script setup lang="ts">
/**
 * Los huesos de Miriam en cada PET (plan aprobado el 25-dic-2026). Lo que capta cada hueso en cada PET, medido sobre la imagen por
 * `visor3d suv-hueso` (Polaris) y filtrado por `visor3d web-hueso`: sin identificadores ni equipo, solo una letra de grupo.
 * Tarea de quien la abre: ver qué huesos captan en una fecha y saber qué fechas se pueden comparar. La página no resta cifras de
 * equipos distintos ni da una cifra de todo el esqueleto. El dibujo es el esqueleto de atlas de /lesiones; las medidas son suyas.
 */
import datos from '~/data/hueso.json'
import ESQ from '~/data/esqueleto.json'
import datos3d from '~/data/hueso3d.json'
import { cambioHueso, nombreHueso, ordenHueso, parejasComparables, BANDA_RUIDO, SIN_DIBUJO, type DatosHueso, type DatosHueso3D } from '~/utils/hueso'

const d = datos as unknown as DatosHueso
const d3 = datos3d as unknown as DatosHueso3D
const POS = ESQ.huesos as Record<string, { u: number; v: number }>
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const titulo = () => copyHerramienta('bone', locale.value)[0]
const descripcion = () => copyHerramienta('bone', locale.value)[1]
useSeoMeta({
  title: titulo, description: descripcion, ogTitle: titulo, ogDescription: descripcion,
  ogType: 'website', twitterCard: 'summary_large_image', twitterTitle: titulo, twitterDescription: descripcion,
})
defineOgImage('Default.takumi', { title: titulo, description: descripcion })

const fechas = d.pruebas.map((p) => p.fecha).sort()
const HOY = fechas.length - 1
const dia = ref(HOY)
const fecha = computed(() => fechas[dia.value]!)
const enFecha = (f: string, o: Intl.DateTimeFormatOptions) => new Date(f + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { ...o, timeZone: 'UTC' })
// espacio duro: «8 sept» nunca se parte en dos líneas
const corta = (f: string) => enFecha(f, { day: 'numeric', month: 'short' }).replace(' ', '\u00a0')
const larga = (f: string) => enFecha(f, { day: 'numeric', month: 'long', year: 'numeric' })
const num = (v: number | undefined, dec = 1) => (v == null ? '—' : v.toLocaleString(locale.value, { minimumFractionDigits: dec, maximumFractionDigits: dec }))
function teclaFecha(e: KeyboardEvent) {
  const a = ({ ArrowLeft: dia.value - 1, ArrowUp: dia.value - 1, ArrowRight: dia.value + 1, ArrowDown: dia.value + 1, Home: 0, End: HOY } as Record<string, number>)[e.key]
  if (a == null) return
  e.preventDefault(); dia.value = Math.min(HOY, Math.max(0, a))
  nextTick(() => (document.getElementById(`hue-fecha-${dia.value}`) as HTMLElement | null)?.focus())
}

// qué pruebas van juntas: las del mismo grupo. Las demás se leen solas
const grupoDe = (f: string) => d.pruebas.find((p) => p.fecha === f)?.grupo ?? null
const companeras = (f: string) => fechas.filter((x) => x !== f && grupoDe(f) && grupoDe(x) === grupoDe(f))
const parejas = parejasComparables(d)
const pareja = computed(() => parejas.find((p) => p.includes(fecha.value)) ?? null)
const notaPrueba = computed(() => {
  const c = companeras(fecha.value)
  return c.length
    ? L(`Hecho en el mismo equipo que el del ${c.map(corta).join(', ')}: entre ellos sí se compara.`, `Done on the same scanner as the ${c.map(corta).join(', ')} one: those can be compared.`)
    : L('Es el único de su equipo: sus cifras se leen solas.', 'The only one from its scanner: its figures are read on their own.')
})

// la lista arranca con los huesos que tienen algún foco en alguna fecha; el resto se despliega
const focosDe = (f: string) => (d.focos[f] ?? [])
const conFoco = new Set(Object.values(d.focos).flat().filter((x) => !x.no_fiable).map((x) => x.hueso))
const tieneFoco = (h: string, f: string) => focosDe(f).some((x) => x.hueso === h && !x.no_fiable)
const todos = ref(false)
// en el móvil la lista empieza corta; en el ordenador va entera, con su propio desplazamiento
const CORTA = 10
const pestana = ref<'huesos' | 'focos'>('huesos')
const elegido = ref<string | null>(null)
const alterna = (h: string) => { elegido.value = elegido.value === h ? null : h }
const suv = (h: string, f: string) => d.huesos[h]?.fechas[f]?.suvmax
// la tabla solo enseña la fecha elegida y las de su mismo equipo: dos fechas de equipos distintos nunca salen en la misma fila
const columnas = computed(() => [fecha.value, ...companeras(fecha.value)].sort())
const filas = computed(() => Object.keys(d.huesos)
  .filter((h) => todos.value || conFoco.has(h))
  .sort((a, b) => (todos.value ? ordenHueso(a) - ordenHueso(b) : (suv(b, fecha.value) ?? 0) - (suv(a, fecha.value) ?? 0) || ordenHueso(a) - ordenHueso(b))))
// el cambio solo se dice de un hueso con foco en alguna de las dos fechas: en un hueso que apenas capta, un tanto por ciento es ruido
function cambio(h: string) {
  const p = pareja.value
  if (!p || !(tieneFoco(h, p[0]) || tieneFoco(h, p[1]))) return null
  const c = cambioHueso(d, h, p[0], p[1])
  if (!c) return null
  if (c.dentro) return { texto: L('sin cambio medible', 'no measurable change'), sr: '' }
  // la flecha dice el sentido, sin color: no juzga si es bueno o malo
  return { texto: `${c.pct > 0 ? '↑ +' : '↓ −'}${Math.abs(c.pct)} %`, sr: c.pct > 0 ? L('sube', 'up') : L('baja', 'down') }
}
const listaFocos = computed(() => {
  const l = [...focosDe(fecha.value)].sort((a, b) => Number(!!a.no_fiable) - Number(!!b.no_fiable) || (b.suvmax ?? 0) - (a.suvmax ?? 0))
  // un hueso con varios focos sale varias veces: cada fila dice cuál es
  const total: Record<string, number> = {}, va: Record<string, number> = {}
  for (const f of l) total[f.hueso] = (total[f.hueso] ?? 0) + 1
  return l.map((f) => ({ ...f, k: (va[f.hueso] = (va[f.hueso] ?? 0) + 1), de: total[f.hueso]! }))
})
// el hueso elegido en 3D, con los focos de ESA fecha: cada PET enseña su hueso y sus focos, sin enlazar fechas
const pieza = computed(() => (elegido.value ? d3.fechas[fecha.value]?.[elegido.value] ?? null : null))
const foco = ref<number | null>(null)
watch([elegido, fecha], () => { foco.value = null })
const ficha = computed(() => {
  const h = elegido.value
  if (!h || !d.huesos[h]) return null
  return { h, m: d.huesos[h]!.fechas[fecha.value] ?? {}, no_fiable: !!d.huesos[h]!.no_fiable, cambio: cambio(h) }
})

// el dibujo: atlas de cuerpo entero, cortado bajo los fémures (lo medido llega hasta ahí)
const VB_W = 440
const VB_H = Math.round(VB_W * ESQ.tamano[1]! / ESQ.tamano[0]!)
const VB_VIS = Math.round(VB_H * 0.64)
// el tamaño del círculo compara huesos DENTRO de esta prueba (frente al que más capta ese día), no una fecha con otra
const marcas = computed(() => {
  const hs = [...conFoco].filter((h) => POS[h] && suv(h, fecha.value) != null && !d.huesos[h]?.no_fiable)
  const max = Math.max(...hs.map((h) => suv(h, fecha.value)!), 0.01)
  return hs.map((h) => ({ h, x: POS[h]!.u * VB_W, y: POS[h]!.v * VB_H, r: 7 + 15 * (suv(h, fecha.value)! / max), foco: tieneFoco(h, fecha.value) }))
    .sort((a, b) => b.r - a.r)
})
const alt = computed(() => L(`Esqueleto de referencia visto de frente, con ${marcas.value.filter((m) => m.foco).length} huesos marcados con foco en el PET del ${larga(fecha.value)}`,
  `Reference skeleton seen from the front, with ${marcas.value.filter((m) => m.foco).length} bones marked as having a focus on the PET of ${larga(fecha.value)}`))
</script>

<template>
  <section class="hue visor" :class="{ 'hue--abierta': !!ficha }" data-tema="oscuro" data-visor="hueso" aria-labelledby="hueso-titulo">
    <header class="hue__cabeza">
      <h1 id="hueso-titulo" class="h3-seccion">{{ titulo() }}</h1>
      <p>{{ L('Cuánto trazador capta cada hueso en cada PET, medido sobre la imagen. Solo se comparan las pruebas hechas en el mismo equipo.', 'How much tracer each bone takes up on each PET, measured on the image. Only scans done on the same scanner are compared.') }}</p>
    </header>

    <div class="hue__banda">
      <p class="hue__prueba">{{ L('PET del', 'PET of') }} <b>{{ larga(fecha) }}</b></p>
      <div class="hue__fechas" role="radiogroup" :aria-label="L('Fecha del PET', 'PET date')" @keydown="teclaFecha">
        <button v-for="(f, i) in fechas" :id="`hue-fecha-${i}`" :key="f" type="button" role="radio" :aria-checked="i === dia" :tabindex="i === dia ? 0 : -1"
          :class="{ 'hue__fecha--junta': companeras(f).length }" @click="dia = i">
          {{ corta(f) }}<span class="hue__grupo">{{ companeras(f).length ? L(`con ${companeras(f).map(corta).join(', ')}`, `with ${companeras(f).map(corta).join(', ')}`) : L('se lee sola', 'read on its own') }}</span>
        </button>
      </div>
      <p class="hue__nota">{{ notaPrueba }}</p>
      <details class="hue__como">
        <summary>{{ L('Cómo se lee', 'How to read it') }}</summary>
        <p>{{ L(`Son medidas automáticas sobre la imagen del PET y de su TC. El informe y la lectura clínica son de sus médicos.`, `These are automatic measurements on the PET image and its CT. The report and the clinical reading belong to her doctors.`) }}</p>
        <p>{{ L(`Entre dos pruebas del mismo equipo, un cambio de SUVmax entre −${-BANDA_RUIDO.baja} % y +${BANDA_RUIDO.sube} % sale como «sin cambio medible»: es lo que varía la medida por sí sola en un mismo escáner, según un estudio de 38 lesiones óseas en 9 pacientes, con dos PET en 14 días. Aquí se aplica al hueso entero y a meses de distancia: es un mínimo.`, `Between two scans on the same scanner, a SUVmax change between −${-BANDA_RUIDO.baja}% and +${BANDA_RUIDO.sube}% is shown as “no measurable change”: that is how much the measurement varies on its own on one scanner, in a study of 38 bone lesions in 9 patients, with two PETs 14 days apart. Here it is applied to whole bones and months apart: it is a floor.`) }}</p>
        <p>{{ L('Un foco es una zona que capta más que su alrededor. No se sigue de una fecha a otra. El cráneo sale poco fiable: su medida se mezcla con la del cerebro, que está pegado.', 'A focus is an area with more uptake than its surroundings. It is not tracked from one date to the next. The skull is unreliable: its reading picks up the brain right next to it.') }}</p>
      </details>
    </div>

    <div class="hue__dibujo">
      <p class="hue__lado"><span>{{ L('Dcha. del cuerpo', 'Body’s right') }}</span><span>{{ L('Izq. del cuerpo', 'Body’s left') }}</span></p>
      <svg :viewBox="`0 0 ${VB_W} ${VB_VIS}`" role="img" :aria-label="alt">
        <image href="/esqueleto/esqueleto-anterior.png" x="0" y="0" :width="VB_W" :height="VB_H" preserveAspectRatio="xMidYMid meet" aria-hidden="true" />
        <g aria-hidden="true">
          <circle v-for="m in marcas" :key="m.h" :cx="m.x" :cy="m.y" :r="m.r" class="hue__marca"
            :class="{ 'hue__marca--foco': m.foco, 'hue__marca--suya': elegido === m.h }" @click="alterna(m.h)" />
        </g>
      </svg>
      <p class="hue__pie">{{ L('La figura es de atlas; las medidas, de Miriam. Círculo relleno: hueso con foco ese día. Círculo hueco: tuvo foco en otra fecha. El tamaño del círculo compara los huesos de este PET entre sí.', 'The figure is from an atlas; the measurements are Miriam’s. Filled circle: bone with a focus that day. Hollow circle: it had a focus on another date. Circle size compares the bones within this PET.') }}</p>
    </div>

    <div class="hue__panel" :class="{ 'hue__panel--abierta': !!ficha }">
      <div v-if="ficha" class="hue__ficha" aria-live="polite">
        <p class="hue__rotulo">{{ ficha.h.startsWith('vertebrae_') ? L('Vértebra ', 'Vertebra ') : '' }}{{ nombreHueso(ficha.h, locale) }} · {{ corta(fecha) }}<template v-if="ficha.no_fiable"> · {{ L('no fiable', 'not reliable') }}</template></p>
        <p v-if="SIN_DIBUJO.includes(ficha.h)" class="hue__nota">{{ L('No se dibuja: la figura de atlas no lo separa.', 'Not drawn: the atlas figure does not separate it.') }}</p>
        <div v-if="pieza" class="hue__3d">
          <div class="hue__lienzo">
            <HuesoSolo :key="`${fecha}-${ficha.h}`" v-model="foco" base="/hueso-3d/" :pieza="pieza"
              :alt="L(`${nombreHueso(ficha.h, locale)} en 3D con ${pieza.focos.length} ${pieza.focos.length === 1 ? 'foco' : 'focos'} del PET del ${larga(fecha)}`, `${nombreHueso(ficha.h, locale)} in 3D with ${pieza.focos.length} ${pieza.focos.length === 1 ? 'focus' : 'foci'} from the PET of ${larga(fecha)}`)" />
          </div>
          <ol class="hue__filas hue__suyos" :aria-label="L('Focos de este hueso', 'Foci in this bone')">
            <li v-for="(f, i) in pieza.focos" :key="i">
              <button type="button" class="hue__fila hue__fila--tabla" :aria-pressed="foco === i" @click="foco = foco === i ? null : i">
                <span class="hue__nombre">{{ L('Foco', 'Focus') }} {{ i + 1 }}<small v-if="f.toca?.length">{{ L('toca también', 'also touches') }} {{ f.toca.map((h) => nombreHueso(h, locale)).join(', ') }}</small><small v-if="f.elipsoide">{{ L('forma aproximada', 'approximate shape') }}</small></span>
                <span class="hue__foco">SUVmax {{ num(f.suvmax) }} · {{ num(f.ml) }} ml</span>
              </button>
            </li>
          </ol>
          <p class="hue__nota">{{ L(`Hueso y focos medidos sobre su TC y su PET del ${corta(fecha)}. La forma y los ml de cada foco son la zona de hueso que pasa el umbral de captación de ese día. Los focos se numeran de nuevo en cada fecha. El hueso se dibuja hasta donde llega la imagen de ese día.`, `Bone and foci measured on her CT and PET of ${corta(fecha)}. Each focus’s shape and ml are the area of bone above that day’s uptake threshold. Foci are numbered afresh on each date. The bone is drawn as far as that day’s image reaches.`) }}</p>
        </div>
        <p v-else-if="!ficha.no_fiable" class="hue__nota">{{ L(`Este hueso sale en 3D los días con algún foco propio. El ${corta(fecha)} no tiene ninguno medido.`, `This bone shows in 3D on days with a focus of its own. None measured on ${corta(fecha)}.`) }}</p>
        <div class="hue__cajas">
          <dl class="hue__caja hue__caja--capta">
            <dt>{{ L('Captación · cuánto trazador toma', 'Uptake · how much tracer it takes') }}</dt>
            <dd class="hue__cifra">SUVmax {{ num(ficha.m.suvmax) }}</dd>
            <dd>SUVpico {{ num(ficha.m.suvpico) }} · {{ num(ficha.m.ml_sobre_umbral) }} ml {{ L('sobre el umbral', 'above the threshold') }}</dd>
            <dd v-if="ficha.cambio && pareja">{{ L(`Del ${corta(pareja[0])} al ${corta(pareja[1])}: de ${num(suv(ficha.h, pareja[0]))} a ${num(suv(ficha.h, pareja[1]))}`, `From ${corta(pareja[0])} to ${corta(pareja[1])}: ${num(suv(ficha.h, pareja[0]))} to ${num(suv(ficha.h, pareja[1]))}`) }} ({{ ficha.cambio.texto }}<span v-if="ficha.cambio.sr" class="sr-only">, {{ ficha.cambio.sr }}</span>)</dd>
          </dl>
          <dl class="hue__caja hue__caja--densa">
            <dt>{{ L('Densidad · lo denso que se ve en el TC', 'Density · how dense it looks on the CT') }}</dt>
            <dd class="hue__cifra">{{ num(ficha.m.hu_media, 0) }} HU</dd>
            <dd>{{ L('Otra medida, aparte de la captación. Tampoco se compara entre equipos distintos.', 'A separate measurement from uptake. It is not compared across scanners either.') }}</dd>
          </dl>
        </div>
      </div>

      <div class="hue__pestanas" role="group" :aria-label="L('Qué se lista', 'What is listed')">
        <button type="button" class="hue__fila" :aria-pressed="pestana === 'huesos'" @click="pestana = 'huesos'">{{ L('Por hueso', 'By bone') }}</button>
        <button type="button" class="hue__fila" :aria-pressed="pestana === 'focos'" @click="pestana = 'focos'">{{ L(`Focos del ${corta(fecha)}`, `Foci on ${corta(fecha)}`) }} ({{ listaFocos.length }})</button>
      </div>

      <template v-if="pestana === 'huesos'">
        <p id="hueso-lista" class="hue__rotulo">{{ todos ? L(`Los ${filas.length} huesos medidos · SUVmax`, `All ${filas.length} bones measured · SUVmax`) : L(`${filas.length} huesos con algún foco · SUVmax, de mayor a menor el ${corta(fecha)}`, `${filas.length} bones with a focus · SUVmax, highest first on ${corta(fecha)}`) }}</p>
        <p class="hue__nota">{{ pareja ? L(`Dos PET del mismo equipo. Bajo cada hueso con foco, cuánto cambia su captación de trazador del ${corta(pareja[0])} al ${corta(pareja[1])}. Es una medida de imagen; la lectura clínica es de sus médicos.`, `Two PETs on the same scanner. Under each bone with a focus, how much its tracer uptake changes from ${corta(pareja[0])} to ${corta(pareja[1])}. It is an image measurement; the clinical reading belongs to her doctors.`) : L('Es el único PET de su equipo, así que se lee solo.', 'The only PET from its scanner, so it’s read on its own.') }}</p>
        <p class="hue__fila--tabla hue__columnas" aria-hidden="true">
          <span>{{ L('Hueso', 'Bone') }}</span>
          <span class="hue__hist"><span v-for="f in columnas" :key="f" :class="{ 'hue__suya': f === fecha }">{{ corta(f) }}</span></span>
        </p>
        <ol class="hue__filas" aria-labelledby="hueso-lista">
          <li v-for="(h, i) in filas" :key="h" :class="{ 'hue__resto': i >= CORTA && !todos && elegido !== h }">
            <button type="button" class="hue__fila hue__fila--tabla" :aria-pressed="elegido === h" @click="alterna(h)">
              <span class="hue__nombre">{{ nombreHueso(h, locale) }}<small v-if="d.huesos[h]?.no_fiable"> · {{ L('no fiable', 'not reliable') }}</small>
                <small v-else-if="cambio(h)" class="hue__cambio">{{ cambio(h)!.texto }}<span v-if="cambio(h)!.sr" class="sr-only">, {{ cambio(h)!.sr }}</span></small></span>
              <span class="hue__hist">
                <span v-for="f in columnas" :key="f" :class="{ 'hue__suya': f === fecha }"><span class="sr-only">{{ corta(f) }}: </span>{{ num(suv(h, f)) }}</span>
              </span>
            </button>
          </li>
        </ol>
        <button type="button" class="hue__fila hue__todas" :aria-pressed="todos" @click="todos = !todos">{{ todos ? L('Solo los que tienen algún foco', 'Only those with a focus') : L(`Ver los ${Object.keys(d.huesos).length} huesos`, `Show all ${Object.keys(d.huesos).length} bones`) }}</button>
      </template>

      <template v-else>
        <p id="hueso-focos" class="hue__rotulo">{{ L(`${listaFocos.length} focos el ${corta(fecha)}, de mayor a menor captación`, `${listaFocos.length} foci on ${corta(fecha)}, highest uptake first`) }}</p>
        <p class="hue__nota">{{ L('El número de focos depende también del equipo: solo se compara entre PET del mismo.', 'The number of foci also depends on the scanner: it’s only compared between PETs from the same one.') }}</p>
        <ol class="hue__filas" aria-labelledby="hueso-focos">
          <li v-for="(f, i) in listaFocos" :key="i">
            <button type="button" class="hue__fila hue__fila--tabla" :aria-pressed="elegido === f.hueso" @click="alterna(f.hueso)">
              <span class="hue__nombre">{{ nombreHueso(f.hueso, locale) }}<small v-if="f.no_fiable"> · {{ L('no fiable', 'not reliable') }}</small><small v-else-if="f.de > 1">{{ L(`foco ${f.k} de ${f.de} en este hueso`, `focus ${f.k} of ${f.de} in this bone`) }}</small></span>
              <span class="hue__foco">SUVmax {{ num(f.suvmax) }} · {{ num(f.ml) }} ml</span>
            </button>
          </li>
        </ol>
      </template>
    </div>
  </section>
</template>

<style scoped>
/* captación en el tono de lesión de /higado (trazo continuo) y densidad en crema (trazo discontinuo): nunca el mismo color ni el mismo trazo */
.hue { --hue-capta: color-mix(in srgb, var(--color-cta) 34%, var(--color-bg)); display: grid; gap: var(--sp-16); padding: var(--sp-16); border-radius: 0; grid-template-columns: minmax(0, 1fr); }
.hue p { margin: 0; }
.hue__cabeza p { max-width: 44rem; font-size: var(--texto-sm); line-height: 1.5; }
.hue__banda { display: grid; gap: var(--sp-8); padding: var(--sp-12) var(--sp-16); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); }
.hue .hue__prueba { font-size: var(--texto-sm); }
.hue__fechas { display: grid; grid-template-columns: repeat(v-bind('fechas.length'), minmax(0, 1fr)); gap: var(--sp-8); max-width: 34rem; }
.hue__fechas button { display: grid; gap: 2px; min-height: var(--control-min); padding: var(--sp-8) var(--sp-4); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); background: transparent; color: inherit; font: 600 var(--texto-sm) / 1.2 var(--font-body); cursor: pointer; }
.hue__fechas button[aria-checked="true"] { background: var(--seleccionado-bg); color: var(--seleccionado-text); border-color: currentColor; }
.hue__fechas button:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
/* las pruebas del mismo equipo comparten el trazo de color por debajo: se ve cuáles van juntas sin leer */
.hue__fechas .hue__fecha--junta { border-bottom: 3px solid var(--hue-capta); }
.hue__grupo { font: 400 var(--texto-xs) / 1.2 var(--font-body); }
.hue .hue__nota, .hue__como, .hue .hue__pie { font-size: var(--texto-xs); line-height: 1.5; }
.hue__como summary { display: inline-flex; align-items: center; min-height: var(--control-min); cursor: pointer; text-decoration: underline; text-underline-offset: 0.25em; }
.hue__como summary:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hue__como p { max-width: 44rem; padding-bottom: var(--sp-8); }
.hue__dibujo { display: grid; gap: var(--sp-4); justify-items: center; }
.hue__dibujo svg { width: 100%; max-width: 22rem; max-height: 52vh; }
.hue .hue__lado { display: flex; justify-content: space-between; width: 100%; max-width: 22rem; font: 600 var(--texto-xs) / 1.3 var(--font-body); }
.hue .hue__pie { max-width: 22rem; }
/* coral pleno con filo oscuro: el rosa claro se perdía sobre el gris del hueso (juicio de diseño, 25-dic) */
.hue__marca { fill: transparent; stroke: var(--color-cta); stroke-width: 2; cursor: pointer; filter: drop-shadow(0 0 1px var(--escena-fondo)) drop-shadow(0 0 1px var(--escena-fondo)); }
.hue__marca--foco { fill: color-mix(in srgb, var(--color-cta) 55%, transparent); }
.hue__marca--suya { stroke: var(--color-bg); stroke-width: 4; }
.hue__panel { display: flex; flex-direction: column; gap: var(--sp-8); min-width: 0; }
.hue__panel > * { width: 100%; }
.hue .hue__rotulo { font: 600 var(--texto-sm) / 1.3 var(--font-body); color: inherit; }
.hue__ficha { display: grid; gap: var(--sp-8); }
.hue__3d { display: grid; gap: var(--sp-8); }
.hue__suyos { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); column-gap: var(--sp-16); }
.hue__lienzo { height: min(24rem, 58vh); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); overflow: hidden; }
.hue__cajas { display: grid; gap: var(--sp-8); grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); }
.hue__caja { margin: 0; padding: var(--sp-12); border-radius: var(--radius-btn); font-size: var(--texto-xs); line-height: 1.5; }
.hue__caja dd { margin: 0; font-variant-numeric: tabular-nums; }
.hue__caja--capta { border: 1px solid var(--hue-capta); }
.hue__caja--densa { border: 1px dashed var(--trazo-interactivo); }
.hue__caja .hue__cifra { font: 600 var(--texto-xl) / 1.2 var(--font-body); }
.hue__pestanas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-8); }
.hue__filas { list-style: none; margin: 0; padding: 0; }
.hue__fila { display: grid; gap: var(--sp-4); width: 100%; min-height: var(--control-min); padding: var(--sp-8) var(--sp-12); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); background: transparent; color: inherit; font: 400 var(--texto-sm) / 1.3 var(--font-body); text-align: left; cursor: pointer; }
.hue__fila--tabla { grid-template-columns: minmax(0, 1fr) auto; align-items: center; border-color: transparent; font-variant-numeric: tabular-nums; }
.hue__fila[aria-pressed="true"] { background: var(--seleccionado-bg); color: var(--seleccionado-text); border-color: currentColor; }
.hue__fila:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -2px; }
@media (hover: hover) and (pointer: fine) { .hue__fila:not([aria-pressed="true"]):hover { background: var(--secundario-hover); } }
.hue .hue__columnas { display: grid; padding: 0 var(--sp-12) var(--sp-4); font-size: var(--texto-xs); }
.hue__nombre { display: grid; min-width: 0; }
.hue__nombre small { font-size: var(--texto-xs); }
.hue__hist { display: grid; grid-auto-flow: column; grid-auto-columns: 3.6rem; text-align: right; }
.hue__hist .hue__suya { font-weight: 700; }
.hue__foco { text-align: right; }
.hue .hue__todas { align-content: center; text-align: center; }
@media (max-width: 63.99rem) { .hue__resto { display: none; } }
@media (max-width: 24rem) { .hue__fechas { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 64rem) {
  .hue { grid-template: auto auto 40rem / minmax(16rem, 24rem) minmax(0, 1fr); gap: var(--sp-16) var(--sp-24); padding: var(--sp-24) max(var(--sp-24), calc((100% - 68rem) / 2)); }
  .hue__cabeza, .hue__banda { grid-column: 1 / 3; }
  .hue__banda { grid-template-columns: minmax(0, 34rem) minmax(0, 1fr); column-gap: var(--sp-24); align-items: start; }
  .hue__banda > .hue__prueba, .hue__banda > .hue__fechas { grid-column: 1; }
  .hue__banda > .hue__nota { grid-area: 1 / 2; }
  .hue__banda > .hue__como { grid-area: 2 / 2; }
  .hue__dibujo { grid-area: 3 / 1; align-content: start; min-height: 0; }
  .hue__dibujo svg { max-height: 33rem; }
  .hue__panel { grid-area: 3 / 2; min-height: 0; contain: size; }
  /* la lista se desvanece al final: se ve que sigue, sin una fila cortada por la mitad */
  /* con un hueso abierto baja el panel entero, no solo la lista */
  .hue--abierta { grid-template-rows: auto auto auto; }
  .hue__panel--abierta { contain: none; }
  .hue__panel--abierta .hue__filas { flex: none; overflow: visible; padding-bottom: 0; mask-image: none; }
  .hue__filas { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding-bottom: var(--sp-32); mask-image: linear-gradient(to bottom, var(--escena-fondo) calc(100% - 3rem), transparent); }
}
</style>
