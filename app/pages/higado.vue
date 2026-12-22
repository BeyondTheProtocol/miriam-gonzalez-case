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
const pctDianas = dianas ? signo(Math.round((dianas.ahora_mm / dianas.antes_mm - 1) * 100)) : ''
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
// las cifras se comparan con la prueba anterior que tenga tamaños, y dicen su fecha (Miriam, 20-dic-2026: cada una con la anterior)
const kRef = computed(() => escena.evolucion.pruebas.findLastIndex((_, i) => i < dia.value && medidas(i) > 0))
const medidas = (k: number) => escena.evolucion.pistas.filter((p) => p.mm[k] != null).length
// una prueba está «sin medida» si ninguna lesión tiene tamaño ese día
const sinMedida = computed(() => medidas(dia.value) === 0)
const porConfirmar = computed(() => escena.evolucion.pistas.filter((p) => p.estado[dia.value] === 'auto' && p.mm[dia.value] == null).length)
const sinTamano = computed(() => escena.evolucion.pistas.filter((p) => p.estado[dia.value] === 'estimada').length)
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
const sinContorno = L('sin contorno', 'no outline')
// cuánto hígado ocupan las lesiones medidas ese día: esferas de su diámetro sobre el volumen de la malla del hígado (la del último TC)
const higadoMl = (escena as { higado_ml?: number }).higado_ml
function ocupado(k: number) {
  if (!higadoMl || k < 0) return null
  const ml = escena.evolucion.pistas.reduce((t, p) => t + (p.mm[k] != null ? Math.PI / 6 * p.mm[k]! ** 3 : 0), 0) / 1000
  return ml > 0 ? ml / higadoMl * 100 : null
}
// suma de diámetros de las lesiones medidas en la prueba de referencia, entonces y el día de la barra (la que no se ve suma 0;
// la que ese día solo tiene contorno automático no entra, porque no hay cifra que comparar)
const cambio = computed(() => {
  const k = kRef.value, d = dia.value
  if (k < 0 || sinMedida.value) return null
  const ps = escena.evolucion.pistas.filter((p) => p.mm[k] != null && p.estado[d] !== 'estimada' && !(p.estado[d] === 'auto' && p.mm[d] == null))
  // se suma en décimas enteras: en coma flotante 433,5 salía 433,49999 y se pintaba 433
  const suma = (x: number) => Math.round(ps.reduce((t, p) => t + Math.round((p.mm[x] ?? 0) * 10), 0) / 10)
  const antes = suma(k), ahora = suma(d)
  return antes > 0 ? { n: ps.length, antes, ahora, fuera: ps.filter((p) => p.mm[d] == null).length, de: medidas(k), pct: Math.round((ahora / antes - 1) * 100) } : null
})
const total = (k: number) => Math.round(escena.evolucion.pistas.reduce((s, p) => s + Math.round((p.mm[k] ?? 0) * 10), 0) / 10)
function signo(v: number) { return v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0' }
// la flecha dice el sentido, sin color: no juzga si es bueno o malo
const sentido = (v: number) => (v < 0 ? { f: '↓', t: L('baja', 'down') } : v > 0 ? { f: '↑', t: L('sube', 'up') } : null)
const cifras = computed(() => {
  const d = dia.value, k = kRef.value, auto = sinMedida.value
  const el = k >= 0 ? L(`el ${corta(k)}`, `on ${corta(k)}`) : ''
  const o = ocupado(d), oAntes = k >= 0 ? ocupado(k) : null
  const n = medidas(d), nAntes = k >= 0 ? medidas(k) : null
  return [
    { rotulo: L('Lesiones medidas', 'Lesions measured'), valor: auto ? '—' : String(n), s: !auto && nAntes != null ? sentido(n - nAntes) : null,
      nota: [porConfirmar.value ? L(`+${porConfirmar.value} por confirmar (${n + porConfirmar.value} en total)`, `+${porConfirmar.value} unconfirmed (${n + porConfirmar.value} in all)`) : '', sinTamano.value ? L(`+${sinTamano.value} sin tamaño (${n + sinTamano.value} en total)`, `+${sinTamano.value} without a size (${n + sinTamano.value} in all)`) : '', nAntes != null ? `${nAntes} ${el}` : L('primera prueba medida', 'first measured scan')].filter(Boolean) },
    { rotulo: L('Suma de diámetros', 'Sum of diameters'), valor: cambio.value ? `${signo(cambio.value.pct)} %` : n ? `${total(d)} mm` : '—', s: cambio.value ? sentido(cambio.value.pct) : null,
      nota: cambio.value ? [L(`de ${cambio.value.antes} a ${cambio.value.ahora} mm`, `${cambio.value.antes} to ${cambio.value.ahora} mm`), cambio.value.fuera ? L(`${cambio.value.n} del ${corta(k)}; ${cambio.value.fuera} ya no se ven`, `${cambio.value.n} from ${corta(k)}; ${cambio.value.fuera} no longer seen`) : cambio.value.n < cambio.value.de ? L(`${cambio.value.n} de las ${cambio.value.de} del ${corta(k)}`, `${cambio.value.n} of the ${cambio.value.de} from ${corta(k)}`) : L(`las ${cambio.value.n} medidas ${el}`, `the ${cambio.value.n} measured on ${corta(k)}`)] : [n ? L(`las ${n} medidas; primera prueba`, `the ${n} measured; first scan`) : L('sin prueba anterior', 'no earlier scan')] },
    { rotulo: L('Hígado ocupado', 'Liver occupied'), valor: o != null ? `≈ ${mm(o)} %` : '—', s: o != null && oAntes != null ? sentido(Math.round(o * 10) - Math.round(oAntes * 10)) : null,
      nota: [o != null && oAntes != null ? `≈ ${mm(oAntes)} % ${el}` : L('estimado', 'estimate')] },
  ]
})
// la historia de cada lesión: su tamaño en cada prueba, o nada si ese día no tiene cifra (jueces, ronda 4)
function historia(n: number, hoy?: number) {
  const h: (number | null)[] = [...(escena.evolucion.pistas.find((p) => p.n === n)?.mm ?? fechas.map(() => null))]
  if (hoy != null) h[HOY] = hoy
  return h
}
const filas = computed(() => dia.value === HOY
  ? escena.lesiones.map((l) => ({ n: l.n, segmento: l.segmento, antes: l.antes_mm, ahora: l.mm as number | undefined, l: l as LesionHigado | undefined, h: historia(l.n, l.mm) }))
  : escena.evolucion.pistas.filter((p) => p.estado[dia.value] !== 'no' && (sinMedida.value || p.estado[dia.value] !== 'estimada')).map((p) => {
    // en una fecha anterior la fila dice el tamaño de ESA fecha, o qué hubo si nadie lo midió
    return { n: p.n, segmento: p.segmento, antes: p.mm[iAntes] ?? undefined, ahora: p.mm[dia.value] ?? undefined, l: undefined as LesionHigado | undefined, h: p.mm as (number | null)[], sin: p.estado[dia.value] === 'auto' ? L('solo contorno', 'outline only') : sinContorno }
  }).sort((a, b) => (b.ahora ?? b.antes ?? 0) - (a.ahora ?? a.antes ?? 0) || a.n - b.n))
watch(filas, (fs) => { if (elegido.value != null && !fs.some((f) => f.n === elegido.value)) elegido.value = null })
</script>

<template>
  <section class="hig visor" :class="{ 'hig--sin-cortes': !escena.cortes }" data-tema="oscuro" data-visor="higado" aria-labelledby="higado-titulo">
    <header class="hig__cabeza">
      <h1 id="higado-titulo" class="h3-seccion">{{ titulo() }}</h1>
      <!-- el ensayo compara siempre con su referencia fija: va aparte de las cifras que siguen a la barra -->
      <p v-if="dianas">{{ L(`Ensayo, con sus medidas: 2 lesiones diana del hígado, ${pctDianas} % (de ${dianas.antes_mm} a ${dianas.ahora_mm} mm, de ${mesDianas} a ${mesAhora}) · Respuesta parcial`, `Trial, by its own measurements: 2 target lesions in the liver, ${pctDianas} % (${dianas.antes_mm} to ${dianas.ahora_mm} mm, ${mesDianas} to ${mesAhora}) · Partial response`) }}</p>
    </header>
    <!-- la fecha y las cifras que cambian con ella van juntas en una banda -->
    <div class="hig__banda">
      <div v-if="fechas.length > 1" class="hig__tiempo">
        <p class="hig__prueba">{{ L('Prueba del', 'Scan of') }} <b>{{ suDia }}</b></p>
        <input v-model.number="momento" type="range" min="0" :max="HOY" step="0.01" @change="encaja" @keydown="teclaBarra" :aria-label="L('Fecha del TC', 'CT date')" :aria-valuetext="sinMedida ? `${suDia}. ${avisoAuto}` : suDia">
        <div class="hig__fechas" aria-hidden="true">
          <button v-for="(f, i) in fechas" :key="f" type="button" tabindex="-1" :class="{ 'hig__fecha--suya': i === dia }" @click="momento = i">{{ corta(i) }}</button>
        </div>
      </div>
      <div class="hig__cifras">
        <dl v-if="!sinMedida" class="hig__kpis">
          <div v-for="c in cifras" :key="c.rotulo">
            <dt>{{ c.rotulo }}</dt>
            <dd>{{ c.valor }}<template v-if="c.s"><span class="hig__flecha" aria-hidden="true">{{ c.s.f }}</span><span class="sr-only">, {{ c.s.t }}</span></template></dd>
            <dd class="hig__kpi-nota"><span v-for="t in c.nota" :key="t">{{ t }}</span></dd>
          </div>
        </dl>
        <p v-if="sinMedida" class="hig__sin">{{ L('Este TC solo lo midió el ensayo, en sus 2 lesiones diana. Aquí las lesiones son contornos automáticos, sin medida.', 'Only the trial measured this CT, on its 2 target lesions. Here the lesions are automatic outlines, with no measurement.') }}</p>
        <details v-else class="hig__como">
          <summary>{{ L('Cómo se calcula', 'How it is calculated') }}</summary>
          <p><template v-if="cambio">{{ L(`Diámetros: ${cambio.n} lesiones medidas el ${corta(kRef)} sumaban ${cambio.antes} mm y esas mismas suman ${cambio.ahora} mm el ${corta(dia)}`, `Diameters: ${cambio.n} lesions measured on ${corta(kRef)} added up to ${cambio.antes} mm and the same ones add up to ${cambio.ahora} mm on ${corta(dia)}`) }}{{ cambio.fuera ? L(`; ${cambio.fuera} no se ven en este TC y cuentan 0. `, `; ${cambio.fuera} are not seen on this CT and count as 0. `) : '. ' }}</template><template v-if="automatica">{{ L(`Tamaños del ${corta(dia)}: el diámetro mayor del contorno de cada lesión en un corte axial. `, `${corta(dia)} sizes: the longest diameter of each lesion’s outline on an axial slice. `) }}</template>{{ L(`Hígado ocupado: estimado con una esfera del diámetro mayor de cada lesión, sobre el volumen del hígado de ${mesAhora}.`, `Liver occupied: estimated with a sphere of each lesion’s longest diameter, over the ${mesAhora} liver volume.`) }}</p>
        </details>
      </div>
    </div>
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
      <p v-if="dia !== HOY" class="hig__capas">{{ L(`Lesiones del ${corta(dia)} sobre el hígado del ${corta(HOY)}`, `Lesions from ${corta(dia)} on the liver from ${corta(HOY)}`) }}</p>
      <label v-if="dia > 0" class="hig__malla">
        <input v-model="verAntes" type="checkbox">
        <svg width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.5" /><path d="M1.5 8h13M8 1.5v13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" /></svg>
        {{ dia > 0 && medidas(dia - 1) === 0 ? L('Malla: contorno automático del', 'Mesh: automatic outline from') : L('Malla: tamaño el', 'Mesh: size on') }} {{ corta(dia - 1) }}
      </label>
    </div>
    <div class="hig__lista">
      <p id="higado-lista" class="hig__rotulo">{{ sinMedida ? L(`Sin medidas en ${mesDia}. Tamaño que tenían en ${mesAntes}`, `Not measured in ${mesDia}. Their size in ${mesAntes}`) : L(`${filas.length} lesiones en ${mesDia}, por tamaño (mm)`, `${filas.length} lesions in ${mesDia}, by size (mm)`) }}</p>
      <p class="hig__fila--tabla hig__columnas" aria-hidden="true">
        <span>{{ L('N.º', 'No.') }}</span><span>{{ conSegmento ? L('Segmento', 'Segment') : '' }}</span>
        <span v-if="sinMedida" class="hig__es">{{ L(`En ${mesAntes}`, `In ${mesAntes}`) }}</span>
        <span v-else class="hig__hist"><span v-for="(f, k) in fechas" :key="f" :class="{ 'hig__suya': k === dia }">{{ corta(k) }}</span></span>
      </p>
      <ol class="hig__filas" aria-labelledby="higado-lista">
        <li v-for="(l, i) in filas" :key="l.n" :class="{ 'hig__resto': i >= CORTA && !todas && elegido !== l.n }">
          <button type="button" class="hig__fila hig__fila--tabla" :aria-pressed="elegido === l.n" @click="alterna(l.n)">
            <span><span class="sr-only">{{ L('Lesión ', 'Lesion ') }}</span>{{ l.n }}</span>
            <span v-if="!conSegmento" />
            <span v-else><span class="sr-only">{{ L('segmento ', 'segment ') }}</span>{{ ROMANO[l.segmento ?? 0] || '—' }}</span>
            <span v-if="sinMedida">
              <span v-if="l.ahora" class="hig__es">{{ l.l && aprox(l.l) ? '≈ ' : '' }}{{ mm(l.ahora) }} mm</span><span v-else-if="sinMedida && l.antes" class="hig__es">{{ mm(l.antes) }} mm{{ 'sin' in l && l.sin === sinContorno ? ` · ${sinContorno}` : '' }}</span><span v-else class="hig__es">{{ 'sin' in l ? l.sin : L('no se ve', 'not seen') }}</span>
              <span v-if="l.l && aprox(l.l)" class="sr-only">, {{ l.l.sin_confirmar ? L('sin confirmar', 'unconfirmed') : L('medida automática', 'automatic measurement') }}</span>
            </span>
            <span v-else class="hig__hist">
              <span v-for="(x, k) in l.h" :key="k" :class="{ 'hig__suya': k === dia }"><span class="sr-only">{{ corta(k) }}: </span>{{ x == null ? '—' : `${k === HOY && l.l && aprox(l.l) ? '≈ ' : ''}${mm(x)}` }}<span v-if="x != null" class="sr-only"> mm{{ k === HOY && l.l && aprox(l.l) ? `, ${l.l.sin_confirmar ? L('sin confirmar', 'unconfirmed') : L('medida automática', 'automatic measurement')}` : '' }},</span><span v-else class="sr-only">{{ L('sin cifra', 'no figure') }},</span></span>
            </span>
          </button>
        </li>
      </ol>
      <button v-if="!todas && filas.length > CORTA" type="button" class="hig__fila hig__todas" @click="todas = true">{{ L(`Ver las ${filas.length}`, `Show all ${filas.length}`) }}</button>
    </div>
    <div v-if="escena.cortes" class="hig__cortes">
      <p class="hig__cortes-nota">{{ L(`Cortes del TC del ${corta(HOY)}`, `Slices from the ${corta(HOY)} CT`) }}{{ dia === HOY ? '' : L('; no cambian con la fecha', '; they do not change with the date') }}</p>
      <ClientOnly>
        <HigadoCorte v-model="elegido" :base="BASE" :escena="escena" />
        <template #fallback><div class="hig__cortes-espera"><span class="visor__carga anima-esencial hig__carga" aria-hidden="true" /></div></template>
      </ClientOnly>
    </div>
  </section>
</template>

<style scoped>
/* ds-exc: violeta del segmento, el mismo código que la herramienta de biopsia (lo pidió Miriam el 17-dic-2026) */
.hig { --hig-diana: var(--color-cta); --hig-lesion: color-mix(in srgb, var(--color-cta) 34%, var(--color-bg)); --hig-segmento: var(--color-miriam-claro); display: grid; gap: var(--sp-16); padding: var(--sp-16); border-radius: 0; grid-template-columns: minmax(0, 1fr); }
.hig p { margin: 0; }
.hig__cabeza p { font-size: var(--texto-sm); line-height: 1.5; }
.hig__banda { display: grid; gap: var(--sp-12); padding: var(--sp-12) var(--sp-16); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); }
.hig .hig__prueba { font-size: var(--texto-sm); }
.hig__kpis { display: grid; grid-template: auto auto auto / repeat(3, minmax(0, 1fr)); gap: 0 var(--sp-12); margin: 0; }
/* rótulo, cifra y nota comparten filas entre las tres casillas: un rótulo de dos líneas no descuadra los números */
.hig__kpis div { display: grid; grid-row: span 3; grid-template-rows: subgrid; }
.hig__kpis dt { align-self: end; }
.hig__kpis dt { font-size: var(--texto-xs); }
.hig__kpis dd { margin: 0; font: 600 var(--texto-xl) / 1.15 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.hig__flecha { margin-left: 0.3em; font-weight: 400; }
.hig__kpi-nota span { display: block; }
.hig__kpis .hig__kpi-nota { min-height: 1.5em; font: 400 var(--texto-xs) / 1.5 var(--font-body); white-space: normal; }
.hig .hig__capas { font: 600 var(--texto-sm) / 1.4 var(--font-body); }
.hig .hig__sin, .hig__como, .hig .hig__cortes-nota { font-size: var(--texto-xs); line-height: 1.5; }
.hig .hig__sin, .hig__como { min-height: var(--control-min); margin-top: var(--sp-4); }
.hig__como summary { display: inline-flex; align-items: center; min-height: var(--control-min); cursor: pointer; text-decoration: underline; text-underline-offset: 0.25em; }
.hig__como summary:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hig__como p { max-width: 44rem; padding-bottom: var(--sp-8); }
.hig .hig__cortes-nota { margin-bottom: var(--sp-8); }
/* el visor de cortes se coloca según el ancho de su caja, no el de la ventana */
.hig__cortes { container-type: inline-size; }
.hig__cortes-espera { position: relative; min-height: calc(76cqw + 40rem); /* ds-exc: hueco reservado del visor de cortes hasta que monta en el cliente, algo menos que su alto real medido (939 px a 390, 961 a 1440, 697 a 768; 22-dic-2026): la imagen crece con el ancho y el resto es fijo */ }
@container (min-width: 30rem) { .hig__cortes-espera { min-height: calc(min(76cqw, 400px) + 34rem); } }
@container (min-width: 44rem) { .hig__cortes-espera { min-height: 43rem; } }
.hig__modelo { position: relative; display: grid; height: 84vw; max-height: 32rem; }
.hig__tiempo { --n: v-bind('fechas.length'); max-width: 30rem; width: 100%; }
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
.hig__hist { display: grid; grid-template-columns: repeat(3, minmax(0, 3.1rem)); text-align: right; }
.hig__hist .hig__suya { font-weight: 700; }
.hig__es { display: inline-block; min-width: calc(4.6 * var(--texto-sm)); text-align: right; }
.hig__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
.hig__diana { display: grid; gap: var(--sp-8); font-size: var(--texto-sm); }
.hig .hig__rotulo { margin: 0 0 var(--sp-8); font: 600 var(--texto-sm) / 1.3 var(--font-body); color: inherit; }
.hig__filas { list-style: none; margin: 0; padding: 0; }
.hig__fila { display: grid; gap: var(--sp-4); width: 100%; min-height: var(--control-min); padding: var(--sp-8) var(--sp-12); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); background: transparent; color: inherit; font: 400 var(--texto-sm) / 1.3 var(--font-body); text-align: start; cursor: pointer; }
.hig__fila--tabla { grid-template-columns: 2rem minmax(0, 1fr) minmax(0, auto); align-items: center; border-color: transparent; font-variant-numeric: tabular-nums; }
.hig__fila[aria-pressed="true"] { background: var(--seleccionado-bg); color: var(--seleccionado-text); border-color: currentColor; }
.hig__fila:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -2px; }
@media (hover: hover) and (pointer: fine) { .hig__fila:not([aria-pressed="true"]):hover { background: var(--secundario-hover); } }
.hig .hig__todas { margin-top: var(--sp-8); align-content: center; text-align: center; }
@media (max-width: 63.99rem) {
  .hig__resto { display: none; }
  /* la fecha de cada capa va encima del 3D, sin empujarlo hacia abajo */
  .hig:has(.hig__diana) :is(.hig__modelo, .hig__clave) { grid-area: 3 / 1; }
  .hig:has(.hig__diana) .hig__diana { grid-area: 4 / 1; }
  .hig:has(.hig__diana) .hig__clave { align-self: start; justify-self: start; z-index: 1; border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 78%, transparent); }
}
@media (min-width: 64rem) {
  /* tableta ancha: 3D y lista arriba, cortes a lo ancho debajo */
  .hig { grid-template: auto auto 32rem auto / minmax(0, 1.6fr) 17rem; gap: var(--sp-16) var(--sp-24); padding: var(--sp-24); }
  .hig__cabeza { grid-area: 1 / 1; }
  .hig__banda { grid-area: 2 / 1 / 3 / 3; grid-template-columns: minmax(16rem, 24rem) minmax(0, 1fr); gap: var(--sp-24); align-items: start; }
  .hig__cifras { min-height: 7.5rem; }
  .hig__diana { grid-area: 1 / 2; align-self: end; }
  .hig__modelo { grid-area: 3 / 1; height: auto; max-height: none; }
  .hig__clave { grid-area: 3 / 1; align-self: start; justify-self: start; z-index: 1; padding-right: var(--sp-12); border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 78%, transparent); }
  .hig__lista { grid-area: 3 / 2; display: flex; flex-direction: column; min-height: 0; }
  .hig__cortes { grid-area: 4 / 1 / 5 / 3; }
  .hig .hig__todas { display: none; }
  .hig__filas { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
}
@media (min-width: 80rem) {
  /* escritorio: el 3D manda; los cortes, con su fecha fija, entre el 3D y la lista */
  /* la columna de los cortes llega a 524 px (cuatro aumentos del volumen a 2 mm) y su alto sale del ancho, no de la ventana: la fila
     crece con ellos y la página baja (22-dic-2026). El 3D se estira a esa fila; la lista no la empuja, se desplaza dentro */
  /* ds-exc: 524 px = 131 vóxeles × 4 aumentos; 20rem, el mínimo en que caben los mandos del visor */
  .hig { grid-template: auto auto minmax(32rem, auto) / minmax(0, 1fr) minmax(20rem, calc(524px + var(--sp-8))) 17rem; }
  .hig__lista { contain: size; }
  .hig__cabeza { grid-area: 1 / 1 / 2 / 3; }
  .hig__diana { grid-area: 2 / 3; align-self: start; }
  /* los mandos del 3D, lejos de los cortes: junto a ellos parecían suyos */
  .hig__modelo :deep(.hs__mandos) { right: auto; left: var(--sp-8); }
  .hig__cortes { grid-area: 3 / 2; min-width: 0; }
  .hig__lista { grid-area: 3 / 3; }
  .hig--sin-cortes .hig__modelo { grid-area: 3 / 1 / 4 / 3; }
}
</style>
