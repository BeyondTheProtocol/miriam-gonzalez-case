<script setup lang="ts">
/** Tamaño de vóxel «a × b × c» (el signo va en el script: en la plantilla el test de diseño lo leería como icono). */
const voxTexto = (v: number[]) => v.map((x) => num(x, x % 1 ? 1 : 0)).join(' \u00D7 ')
/**
 * Los huesos de Miriam en cada PET (plan aprobado el 25-dic-2026; corrección de datos, 26-dic-2026). Lo que capta cada hueso en
 * cada PET, medido sobre la imagen por `visor3d suv-hueso` (Polaris) y filtrado por `visor3d web-hueso`: sin identificadores ni
 * equipo, solo una letra de grupo. Tarea de quien la abre: ver qué huesos captan en una fecha y saber qué fechas se pueden comparar.
 * La página no resta, no pone flecha ni color entre equipos distintos ni da una cifra de todo el esqueleto. El PET del 5 oct
 * existe y su imagen no está: sale como hueco, y las lesiones de referencia de su informe y del de diciembre van en un bloque aparte.
 * El dibujo es el esqueleto de atlas de /lesiones; las medidas son suyas.
 * Fase C (27-dic-2026): arriba, su PET de cuerpo entero girando (proyección de máxima intensidad, escala SUV fija y rotulada) con
 * los focos pulsables; el atlas pasa a mapa de situación. Al abrir un foco: primero su corte real PET sobre TC, luego sus cifras
 * (de hueso.json, nunca de la imagen) y luego el 3D del hueso pintado con la captación FDG, la densidad del TC o la zona medida.
 */
import datos from '~/data/hueso.json'
import ESQ from '~/data/esqueleto.json'
import datos3d from '~/data/hueso3d.json'
import datosEvo from '~/data/hueso-evolucion.json'
import datosDens from '~/data/hueso-densidad.json'
import { cambioHueso, cambiosPorHueso, filaDeFoco, focoDelInforme, informeEnFecha, nombreHueso, ordenHueso, parejasComparables, BANDA_PICO, BANDA_RUIDO, HUECOS, INFORME, SIN_DIBUJO, TRATAMIENTO_NUEVO, type AvisoFoco, type DatosDensidad, type DatosHueso, type DatosHueso3D, type DatosHuesoEvo, type FocoHueso, type FocoHueso3D } from '~/utils/hueso'

const d = datos as unknown as DatosHueso
const d3 = datos3d as unknown as DatosHueso3D
const dE = datosEvo as unknown as DatosHuesoEvo
const dD = datosDens as unknown as DatosDensidad
// el último PET con imagen antes del tratamiento actual: la captación entre equipos, solo como contexto
const antesPet = d.pruebas.map((p) => p.fecha).filter((f) => f < TRATAMIENTO_NUEVO.inicio).sort().at(-1) ?? null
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
// las cifras del informe, con los decimales que trae el informe (14,2 no se escribe 14,20)
const numInf = (v: number) => v.toLocaleString(locale.value, { maximumFractionDigits: 2 })
const pctBanda = (v: number) => `${v < 0 ? '−' : '+'}${num(Math.abs(v))}`
function teclaFecha(e: KeyboardEvent) {
  const a = ({ ArrowLeft: dia.value - 1, ArrowUp: dia.value - 1, ArrowRight: dia.value + 1, ArrowDown: dia.value + 1, Home: 0, End: HOY } as Record<string, number>)[e.key]
  if (a == null) return
  e.preventDefault(); dia.value = Math.min(HOY, Math.max(0, a))
  nextTick(() => (document.getElementById(`hue-fecha-${dia.value}`) as HTMLElement | null)?.focus())
}
// la serie de fechas con los huecos en su sitio: un PET sin imagen se ve donde cae, no desaparece
const serie = computed(() => [...fechas.map((f, i) => ({ f, i, hueco: false })), ...HUECOS.map((h) => ({ f: h.fecha, i: -1, hueco: true }))]
  .sort((a, b) => a.f.localeCompare(b.f)))

// qué pruebas van juntas: las del mismo grupo. Las demás no se comparan
const grupoDe = (f: string) => d.pruebas.find((p) => p.fecha === f)?.grupo ?? null
const companeras = (f: string) => fechas.filter((x) => x !== f && grupoDe(f) && grupoDe(x) === grupoDe(f))
const parejas = parejasComparables(d)
const pareja = computed(() => parejas.find((p) => p.includes(fecha.value)) ?? null)
// un hueco entre esta fecha y la anterior o la siguiente: lo dice la nota de la fecha
const huecoJunto = (f: string) => HUECOS.find((h) => serie.value.findIndex((x) => x.f === h.fecha) === serie.value.findIndex((x) => x.f === f) - 1
  || serie.value.findIndex((x) => x.f === h.fecha) === serie.value.findIndex((x) => x.f === f) + 1) ?? null
const notaPrueba = computed(() => {
  const c = companeras(fecha.value)
  const hueco = huecoJunto(fecha.value)
  const base = c.length
    ? L(`Hecho en el mismo equipo que el del ${c.map(corta).join(', ')}: entre ellos sí se compara.`, `Done on the same scanner as the ${c.map(corta).join(', ')} one: those can be compared.`)
    : L('Hecho en un equipo distinto al de los demás PET medidos: sus cifras se leen dentro de esta fecha.', 'Done on a different scanner from the other measured PETs: its figures are read within this date.')
  if (!hueco || fecha.value < hueco.fecha) return base
  return `${base} ${L(`El radiólogo compara con el PET del ${corta(hueco.fecha)}, del que solo está el informe. Sus lesiones de referencia van abajo.`, `The radiologist compares against the ${corta(hueco.fecha)} PET, which exists only as a report. Its reference lesions are listed below.`)}`
})

// avisos de un foco: describen lo que se ve, no deciden si es lesión
function textoAviso(a: AvisoFoco, f: FocoHueso) {
  if (a === 'fuera') return L('Al lado, fuera del hueso, hay algo que capta más.', 'Something nearby, outside the bone, takes up more tracer.')
  if (a === 'concentrada') return L('Captación concentrada en poco volumen: el SUVmax pasa del doble del SUVpico.', 'Uptake concentrated in a small volume: SUVmax is more than twice SUVpeak.')
  return L(`Baja densidad en el TC en el punto de máxima captación${f.hu_max != null ? ` (${f.hu_max} HU)` : ''}: puede ser médula, lesión lítica o un desajuste entre PET y TC.`,
    `Low density on the CT at its point of maximum uptake${f.hu_max != null ? ` (${f.hu_max} HU)` : ''}: it may be marrow, a lytic lesion or a PET-CT misalignment.`)
}

const etiquetaAviso = (a: AvisoFoco, f: FocoHueso) => a === 'fuera' ? L('captación fuera', 'uptake outside') : a === 'concentrada' ? L('concentrada', 'concentrated')
  : L(`densidad baja${f.hu_max != null ? ` (${f.hu_max} HU)` : ''}`, `low density${f.hu_max != null ? ` (${f.hu_max} HU)` : ''}`)
// la lista arranca con los huesos que tienen foco en esta fecha o en una del mismo equipo; el resto se despliega
const focosDe = (f: string) => (d.focos[f] ?? [])
const tieneFoco = (h: string, f: string) => focosDe(f).some((x) => x.hueso === h && !x.no_fiable)
const conFocoEn = (f: string) => new Set([f, ...companeras(f)].flatMap((x) => focosDe(x).filter((y) => !y.no_fiable).map((y) => y.hueso)))
const conFoco = computed(() => conFocoEn(fecha.value))
const todos = ref(false)
// en el móvil la lista empieza corta; en el ordenador va entera, con su propio desplazamiento
const CORTA = 10
const pestana = ref<'huesos' | 'focos'>('huesos')
const elegido = ref<string | null>(null)
const alterna = (h: string) => { elegido.value = elegido.value === h ? null : h }
// la cifra principal es el SUVpico (esfera de 1 ml): pesa menos un vóxel suelto que el SUVmax
const pico = (h: string, f: string) => d.huesos[h]?.fechas[f]?.suvpico
const suv = (h: string, f: string) => d.huesos[h]?.fechas[f]?.suvmax
// la tabla solo enseña la fecha elegida y las de su mismo equipo: dos fechas de equipos distintos nunca salen en la misma fila
const columnas = computed(() => [fecha.value, ...companeras(fecha.value)].sort())
const filas = computed(() => Object.keys(d.huesos)
  .filter((h) => todos.value || conFoco.value.has(h))
  .sort((a, b) => (todos.value ? ordenHueso(a) - ordenHueso(b) : (pico(b, fecha.value) ?? 0) - (pico(a, fecha.value) ?? 0) || ordenHueso(a) - ordenHueso(b))))
// el cambio solo se dice de un hueso con foco en alguna de las dos fechas: en un hueso que apenas capta, un tanto por ciento es ruido
// la etiqueta sale de la misma clasificación que la sección del tratamiento (cambiosPorHueso): una sola regla en toda la página
const cambios = computed(() => (pareja.value ? cambiosPorHueso(d, pareja.value[0], pareja.value[1]) : {}))
function cambio(h: string) {
  const p = pareja.value
  if (!p || !(tieneFoco(h, p[0]) || tieneFoco(h, p[1]))) return null
  const x = cambios.value[h]
  if (!x) return null
  if (x.sentido === 'nuevo') return { texto: L('sin foco listado en la fecha anterior', 'no focus listed on the previous date'), sr: '' }
  if (x.sentido === 'discordante') return { texto: L('las dos medidas no coinciden', 'the two measures disagree'), sr: '' }
  if (x.sentido === 'igual') return { texto: L('sin cambio medible', 'no measurable change'), sr: '' }
  const c = cambioHueso(d, h, p[0], p[1])
  if (!c) return null
  // la flecha dice el sentido, sin color: no juzga si es bueno o malo
  // fuera de la banda por centésimas: con dos decimales, para que la cifra no parezca dentro
  const uno = Math.round(c.pct * 10) / 10
  const dec = uno >= BANDA_RUIDO.baja && uno <= BANDA_RUIDO.sube ? 2 : 1
  return { texto: `SUVmax ${c.pct > 0 ? '↑ +' : '↓ −'}${num(Math.abs(c.pct), dec)} %`, sr: c.pct > 0 ? L('sube', 'up') : L('baja', 'down') }
}
// focos de la fecha en tres grupos: medidos sin aviso, con aviso (aparte, con su texto) y los del cráneo, no fiables
const ordenados = computed(() => [...focosDe(fecha.value)].sort((a, b) => (b.suvpico ?? 0) - (a.suvpico ?? 0) || (b.suvmax ?? 0) - (a.suvmax ?? 0)))
const fiables = computed(() => ordenados.value.filter((f) => !f.no_fiable))
const focosLimpios = computed(() => fiables.value.filter((f) => !f.aviso?.length))
const focosAviso = computed(() => fiables.value.filter((f) => f.aviso?.length))
const avisosHoy = computed(() => [...new Set(focosAviso.value.flatMap((f) => f.aviso ?? []))])
const focosNoFiables = computed(() => ordenados.value.filter((f) => f.no_fiable))
// el hueso elegido en 3D, con los focos de ESA fecha: cada PET enseña su hueso y sus focos, sin enlazar fechas
const pieza = computed(() => (elegido.value ? d3.fechas[fecha.value]?.[elegido.value] ?? null : null))
// la evolución del hueso elegido (todas sus fechas superpuestas sobre el último PET), si la hay y la fecha está en ella
const evo = computed(() => (elegido.value && dE.huesos[elegido.value] && dE.fechas.includes(fecha.value)
  ? { datos: dE, pieza: dE.huesos[elegido.value]!, base: '/hueso-3d/evo/' } : null))
// la fecha del visor es la de la página: moverla en uno mueve la otra
const momentoEvo = computed({ get: () => Math.max(0, dE.fechas.indexOf(fecha.value)), set: (i: number) => { const k = fechas.indexOf(dE.fechas[i]!); if (k >= 0) dia.value = k } })
const foco = ref<number | null>(null)
watch([elegido, fecha], () => { foco.value = null })
// el foco abierto: el de la lista del 3D, con su fila de hueso.json (de ahí salen todas sus cifras)
const focoAbierto = computed(() => {
  const p = pieza.value, k = foco.value
  const f = p && k != null ? p.focos[k] : null
  if (!f || !elegido.value) return null
  return { f, k: k as number, fila: filaDeFoco(d, fecha.value, { ...f, hueso: elegido.value }) }
})
// abrir un foco desde la proyección o desde la lista de focos: su hueso y, ya abierto, su posición en la lista del 3D
function abreFoco(hueso: string, num: number) {
  elegido.value = hueso
  nextTick(() => {
    const k = d3.fechas[fecha.value]?.[hueso]?.focos.findIndex((x) => x.num === num) ?? -1
    foco.value = k >= 0 ? k : null
    nextTick(() => document.getElementById('hueso-ficha')?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
  })
}
// el número de un foco de la lista en el 3D (posición en hueso.json + 1), o null si no tiene 3D
const numDe = (f: FocoHueso) => { const i = focosDe(fecha.value).indexOf(f); return i >= 0 && d3.fechas[fecha.value]?.[f.hueso]?.focos.some((x) => x.num === i + 1) ? i + 1 : null }
function abreFila(f: FocoHueso) { const n = numDe(f); if (n) abreFoco(f.hueso, n); else alterna(f.hueso) }
// la cabecera: el PET de esta fecha y sus focos fiables como aros
const cuerpo = computed(() => d3.cuerpos?.[fecha.value] ?? null)
// las cifras visibles salen siempre de hueso.json (filaDeFoco); del 3D solo se toma dónde está y cómo se dibuja
const filaDe3D = (h: string, f: FocoHueso3D) => filaDeFoco(d, fecha.value, { ...f, hueso: h })
const cifrasPieza = computed(() => (pieza.value && elegido.value ? pieza.value.focos.map((f) => {
  const x = filaDe3D(elegido.value!, f)
  return x ? `SUVpico ${num(x.suvpico)} · SUVmax ${num(x.suvmax)} · ${num(x.ml)} ml` : null
}) : []))
const marcasPet = computed(() => Object.entries(d3.fechas[fecha.value] ?? {}).flatMap(([h, p]) => p.focos.flatMap((f) => {
  const fila = f.cuerpo ? filaDe3D(h, f) : null
  return fila ? [{ id: `${h}#${f.num}`, p: f.cuerpo!, titulo: `${nombreHueso(h, locale.value)} · SUVpico ${num(fila.suvpico)}` }] : []
})))
const marcaAbierta = computed(() => (focoAbierto.value && elegido.value ? `${elegido.value}#${focoAbierto.value.f.num}` : null))
function eligeMarca(id: string) { const [h, n] = id.split('#'); abreFoco(h!, Number(n)) }
const formaTexto = (f: FocoHueso3D, p: { voxel_mm: number[] }) => f.forma === 'suave'
  ? L('contorno suavizado', 'smoothed outline')
  : L(`en vóxeles de ${p.voxel_mm.map((x) => num(x, x % 1 ? 1 : 0)).join(' × ')} mm`, `in ${p.voxel_mm.map((x) => num(x, x % 1 ? 1 : 0)).join(' × ')} mm voxels`)
const altPet = computed(() => L(`PET de cuerpo entero del ${larga(fecha.value)} en proyección de máxima intensidad, sin la cabeza, con ${marcasPet.value.length} focos marcados. Los mismos focos, con sus cifras, están en la lista de focos.`,
  `Whole-body PET of ${larga(fecha.value)} as a maximum intensity projection, without the head, with ${marcasPet.value.length} foci marked. The same foci, with their figures, are in the foci list.`))
// el foco de la lista que es este foco 3D (mismo hueso y mismo SUVmax): de ahí sale su aviso
const avisoDe3D = (f: { suvmax: number; suvpico: number; ml: number }) => fiables.value.find((x) => x.hueso === elegido.value && x.suvmax === f.suvmax && x.suvpico === f.suvpico && x.ml === f.ml)?.aviso ?? []
const ficha = computed(() => {
  const h = elegido.value
  if (!h || !d.huesos[h]) return null
  return { h, m: d.huesos[h]!.fechas[fecha.value] ?? {}, no_fiable: !!d.huesos[h]!.no_fiable, cambio: cambio(h), informe: informeEnFecha(h, fecha.value) }
})
// las lesiones del informe, con lo que la medida tiene de cada una el 1 dic
const informe = computed(() => INFORME.lesiones.map((x) => ({ ...x, foco: focoDelInforme(d, x.hueso, x.valores[1]!), max: suv(x.hueso, INFORME.fechas[1]) })))

// el dibujo: atlas de cuerpo entero, cortado bajo los fémures (lo medido llega hasta ahí)
const VB_W = 440
const VB_H = Math.round(VB_W * ESQ.tamano[1]! / ESQ.tamano[0]!)
const VB_VIS = Math.round(VB_H * 0.64)
// el tamaño del círculo compara huesos DENTRO de esta prueba (frente al que más capta ese día), no una fecha con otra;
// el círculo hueco solo recuerda focos de fechas del mismo equipo
const marcas = computed(() => {
  const hs = [...conFoco.value].filter((h) => POS[h] && pico(h, fecha.value) != null && !d.huesos[h]?.no_fiable)
  const max = Math.max(...hs.map((h) => pico(h, fecha.value)!), 0.01)
  return hs.map((h) => ({ h, x: POS[h]!.u * VB_W, y: POS[h]!.v * VB_H, r: 7 + 15 * (pico(h, fecha.value)! / max), foco: tieneFoco(h, fecha.value) }))
    .sort((a, b) => b.r - a.r)
})
const hayHuecos = computed(() => marcas.value.some((m) => !m.foco))
const alt = computed(() => L(`Esqueleto de referencia visto de frente, con ${marcas.value.filter((m) => m.foco).length} huesos marcados con foco en el PET del ${larga(fecha.value)}`,
  `Reference skeleton seen from the front, with ${marcas.value.filter((m) => m.foco).length} bones marked as having a focus on the PET of ${larga(fecha.value)}`))
</script>

<template>
  <section class="hue visor" :class="{ 'hue--abierta': !!ficha }" data-tema="oscuro" data-visor="hueso" aria-labelledby="hueso-titulo">
    <header class="hue__cabeza">
      <h1 id="hueso-titulo" class="h3-seccion">{{ titulo() }}</h1>
      <p>{{ L('Cuánto trazador capta cada hueso en cada PET, medido sobre la imagen. Solo se comparan las pruebas hechas en el mismo equipo.', 'How much tracer each bone takes up on each PET, measured on the image. Only scans done on the same scanner are compared.') }}</p>
    </header>

    <HuesoTratamiento :d="d" :dens="dD" :evo="dE" :antes-pet="antesPet" />

    <div class="hue__banda">
      <p class="hue__prueba">{{ L('PET del', 'PET of') }} <b>{{ larga(fecha) }}</b></p>
      <div class="hue__fechas" role="radiogroup" :aria-label="L('Fecha del PET', 'PET date')" :style="{ '--hue-n': serie.length }" @keydown="teclaFecha">
          <template v-for="s in serie" :key="s.f">
            <p v-if="s.hueco" class="hue__hueco">{{ corta(s.f) }}<span class="hue__grupo">{{ L('solo informe', 'report only') }}</span></p>
            <button v-else :id="`hue-fecha-${s.i}`" type="button" role="radio" :aria-checked="s.i === dia" :tabindex="s.i === dia ? 0 : -1"
              :class="{ 'hue__fecha--junta': companeras(s.f).length }" @click="dia = s.i">
              {{ corta(s.f) }}<span class="hue__grupo">{{ L(`equipo ${grupoDe(s.f)}`, `scanner ${grupoDe(s.f)}`) }}</span>
            </button>
          </template>
      </div>
      <p class="hue__nota">{{ notaPrueba }}</p>
      <details class="hue__como">
        <summary>{{ L('Cómo se lee', 'How to read it') }}</summary>
        <p>{{ L(`Son medidas automáticas sobre la imagen del PET y de su TC. El informe y la lectura clínica son de sus médicos.`, `These are automatic measurements on the PET image and its CT. The report and the clinical reading belong to her doctors.`) }}</p>
        <p>{{ L('La cifra principal de cada hueso es el SUVpico: la captación media de la esfera de 1 ml que más capta. El SUVmax es un solo punto. Los ml sobre el umbral y el número de focos dependen del umbral de ese día y del equipo: se leen dentro de cada fecha.', 'Each bone’s main figure is SUVpeak: the mean uptake of the 1 ml sphere that takes up the most. SUVmax is a single point. The ml above the threshold and the number of foci depend on that day’s threshold and on the scanner: they are read within each date.') }}</p>
        <p>{{ L(`Entre dos PET del mismo equipo, cada hueso se mira con dos medidas, el SUVmax y el SUVpico. Cada una tiene su banda, lo que varía por sí sola de una prueba a otra: de ${pctBanda(BANDA_RUIDO.baja)} % a ${pctBanda(BANDA_RUIDO.sube)} % el SUVmax y de ${pctBanda(BANDA_PICO.baja)} % a ${pctBanda(BANDA_PICO.sube)} % el SUVpico. Si las dos quedan dentro de su banda, sale «sin cambio medible»; si no dicen lo mismo, «las dos medidas no coinciden». El porcentaje que se ve es el del SUVmax. Las bandas salen de un estudio en otro equipo, de 38 lesiones óseas en 9 pacientes con enfermedad estable y sin cambio de tratamiento, con dos PET en 14 días. Aquí se aplican al hueso entero y con meses entre pruebas, así que son un mínimo. Entre equipos distintos no se compara, por eso no hay banda.`, `Between two PETs on the same scanner, each bone is read with two measures, SUVmax and SUVpeak. Each has its own band, how much it moves by itself from one scan to the next: ${pctBanda(BANDA_RUIDO.baja)}% to ${pctBanda(BANDA_RUIDO.sube)}% for SUVmax and ${pctBanda(BANDA_PICO.baja)}% to ${pctBanda(BANDA_PICO.sube)}% for SUVpeak. If both stay inside their band, it's shown as “no measurable change”; if they don't agree, “the two measures disagree”. The percentage shown is SUVmax's. The bands come from a study on another scanner, of 38 bone lesions in 9 patients with stable disease and no change in treatment, scanned twice within 14 days. Here they're applied to whole bones, months apart, so they're a floor. Scans from different scanners aren't compared, so there's no band.`) }}</p>
        <p>{{ L('Un foco es una zona de hueso que capta por encima del umbral de ese día. En la captación no se sigue de una fecha a otra; en la densidad de arriba, cada foco del último PET se mide en la misma zona en los dos TC. El cráneo sale poco fiable: su medida se mezcla con la del cerebro, que está pegado.', 'A focus is an area of bone with uptake above that day’s threshold. For uptake it is not tracked from one date to the next; in the density above, each focus of the latest PET is measured in the same area on both CTs. The skull is unreliable: its reading picks up the brain right next to it.') }}</p>
      </details>
    </div>

    <div v-if="cuerpo" class="hue__pet">
      <p class="hue__rotulo">{{ L(`Su PET del ${corta(fecha)}, de cuerpo entero · equipo ${grupoDe(fecha)}`, `Her PET of ${corta(fecha)}, whole body · scanner ${grupoDe(fecha)}`) }}</p>
      <HuesoPet base="/hueso-3d/" :cuerpo="cuerpo" :marcas="marcasPet" :elegida="marcaAbierta" :alt="altPet" @elige="eligeMarca" />
      <div class="hue__escala">
        <span>SUV 0</span><span class="hue__barra" aria-hidden="true" /><span>{{ num(cuerpo.tope_suv, 0) }} {{ L('o más', 'or more') }}</span>
      </div>
      <p class="hue__nota">{{ L(`Proyección de máxima intensidad: cada punto es la captación más alta en esa línea de mirada; la imagen es plana. La escala es fija y la misma en todas las fechas. Va sin la cabeza. Cada aro es un foco medido: al tocarlo se abren su corte, sus cifras y su hueso en 3D.`, `Maximum intensity projection: each point is the highest uptake along that line of sight; the image is flat. The scale is fixed and the same on every date. Shown without the head. Each ring is a measured focus: tap it to open its slice, its figures and its bone in 3D.`) }}</p>
    </div>

    <details class="hue__informe" :open="fecha === INFORME.fechas[1]">
      <summary id="hueso-informe" class="hue__rotulo">{{ L(`Del informe del radiólogo · PET del ${corta(INFORME.fechas[0])} y del ${corta(INFORME.fechas[1])}`, `From the radiologist’s report · PETs of ${corta(INFORME.fechas[0])} and ${corta(INFORME.fechas[1])}`) }}</summary>
      <p>{{ L(`Al comparar el ${corta(INFORME.fechas[1])} con el ${corta(INFORME.fechas[0])}, el radiólogo describe menos captación en conjunto y ninguna lesión nueva clara. En las fracturas de L1 y L3 no describe cambios de peso.`, `Comparing ${corta(INFORME.fechas[1])} with ${corta(INFORME.fechas[0])}, the radiologist describes less uptake overall, no clear new lesions and no meaningful change in the L1 and L3 fractures.`) }}</p>
      <div class="hue__tablabox">
      <table class="hue__tabla">
        <caption class="sr-only">{{ L('Lesiones óseas de referencia del informe, con su SUVmax en cada fecha', 'Reference bone lesions from the report, with their SUVmax on each date') }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ L('Lesión de referencia', 'Reference lesion') }}</th>
            <th v-for="f in INFORME.fechas" :key="f" scope="col">SUVmax · {{ corta(f) }}</th>
            <th scope="col">{{ L(`En la medida del ${corta(INFORME.fechas[1])}`, `In the ${corta(INFORME.fechas[1])} measurement`) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="x in informe" :key="x.hueso">
            <th scope="row">{{ L(x.es, x.en) }}</th>
            <td v-for="(v, i) in x.valores" :key="i" :data-l="`SUVmax · ${corta(INFORME.fechas[i]!)}`">{{ numInf(v) }}</td>
            <td class="hue__ident">
              <template v-if="x.foco">{{ L(`Casa con el foco de ${numInf(x.valores[1]!)} (${nombreHueso(x.hueso, locale)})`, `Matches the ${numInf(x.valores[1]!)} focus (${nombreHueso(x.hueso, locale)})`) }}</template>
              <template v-else>{{ L(`Ningún foco medido casa con ella. El máximo de ese hueso, ${num(x.max, 2)}, está en otro punto.`, `No measured focus matches it. That bone’s maximum, ${num(x.max, 2)}, is at another spot.`) }}</template>
            </td>
          </tr>
        </tbody>
      </table>
      </div>
      <p class="hue__nota">{{ L(`Cifras copiadas del informe, sin pasar por esta herramienta. El informe no dice si el PET del ${corta(INFORME.fechas[0])} se hizo en el mismo equipo que el del ${corta(INFORME.fechas[1])}.`, `Figures copied from the report, not run through this tool. The report does not say whether the ${corta(INFORME.fechas[0])} PET was done on the same scanner as the ${corta(INFORME.fechas[1])} one.`) }}</p>
    </details>

    <div class="hue__dibujo">
      <p class="hue__lado"><span>{{ L('Dcha. del cuerpo', 'Body’s right') }}</span><span>{{ L('Izq. del cuerpo', 'Body’s left') }}</span></p>
      <svg :viewBox="`0 0 ${VB_W} ${VB_VIS}`" role="img" :aria-label="alt">
        <image href="/esqueleto/esqueleto-anterior.png" x="0" y="0" :width="VB_W" :height="VB_H" preserveAspectRatio="xMidYMid meet" aria-hidden="true" />
        <g aria-hidden="true">
          <circle v-for="m in marcas" :key="m.h" :cx="m.x" :cy="m.y" :r="m.r" class="hue__marca"
            :class="{ 'hue__marca--foco': m.foco, 'hue__marca--suya': elegido === m.h }" @click="alterna(m.h)" />
        </g>
      </svg>
      <p class="hue__pie">{{ L('Mapa de situación: figura de atlas con sus medidas. Círculo relleno: hueso con foco ese día.', 'Location map: an atlas figure with her measurements. Filled circle: bone with a focus that day.') }}<template v-if="hayHuecos">{{ L(` Círculo hueco: tuvo foco en el PET del ${companeras(fecha).map(corta).join(', ')}, del mismo equipo.`, ` Hollow circle: it had a focus on the ${companeras(fecha).map(corta).join(', ')} PET, same scanner.`) }}</template>{{ L(' El tamaño del círculo compara el SUVpico de los huesos de este PET entre sí.', ' Circle size compares the SUVpeak of the bones within this PET.') }}</p>
    </div>

    <div class="hue__panel" :class="{ 'hue__panel--abierta': !!ficha }">
      <div v-if="ficha" id="hueso-ficha" class="hue__ficha" aria-live="polite">
        <p class="hue__rotulo">{{ ficha.h.startsWith('vertebrae_') ? L('Vértebra ', 'Vertebra ') : '' }}{{ nombreHueso(ficha.h, locale) }} · {{ corta(fecha) }}<template v-if="ficha.no_fiable"> · {{ L('no fiable', 'not reliable') }}</template></p>
        <p v-if="SIN_DIBUJO.includes(ficha.h)" class="hue__nota">{{ L('No se dibuja: la figura de atlas no lo separa.', 'Not drawn: the atlas figure does not separate it.') }}</p>
        <p v-if="ficha.informe" class="hue__nota hue__nota--informe">{{ L(`En el informe, lesión de referencia: SUVmax ${numInf(ficha.informe.valores[0]!)} el ${corta(INFORME.fechas[0])} y ${numInf(ficha.informe.valores[1]!)} el ${corta(INFORME.fechas[1])}.`, `In the report, reference lesion: SUVmax ${numInf(ficha.informe.valores[0]!)} on ${corta(INFORME.fechas[0])} and ${numInf(ficha.informe.valores[1]!)} on ${corta(INFORME.fechas[1])}.`) }}<template v-if="!focoDelInforme(d, ficha.h, ficha.informe.valores[1]!)">{{ L(' Ningún foco medido de este hueso casa con ella.', ' None of this bone’s measured foci matches it.') }}</template></p>
        <section v-if="focoAbierto" class="hue__focoab" :aria-label="L(`Foco ${focoAbierto.k + 1} de este hueso`, `Focus ${focoAbierto.k + 1} in this bone`)">
          <p class="hue__rotulo">{{ L('Foco', 'Focus') }} {{ focoAbierto.k + 1 }} · {{ nombreHueso(ficha.h, locale) }} · {{ corta(fecha) }}</p>
          <div v-if="focoAbierto.f.cortes" class="hue__cortes">
            <figure v-for="(c, i) in focoAbierto.f.cortes" :key="c">
              <img :src="`/hueso-3d/${c}`" width="360" height="360" loading="lazy" decoding="async"
                :alt="i === 0 ? L(`Corte axial de su TC con el PET encima, centrado en el foco ${focoAbierto.k + 1}`, `Axial slice of her CT with the PET on top, centred on focus ${focoAbierto.k + 1}`) : L(`Corte sagital de su TC con el PET encima, centrado en el foco ${focoAbierto.k + 1}`, `Sagittal slice of her CT with the PET on top, centred on focus ${focoAbierto.k + 1}`)">
              <figcaption>{{ i === 0 ? L('Axial', 'Axial') : L('Sagital', 'Sagittal') }}</figcaption>
            </figure>
          </div>
          <p v-if="focoAbierto.f.hondo" class="hue__nota">{{ L(`Este foco queda a más de ${num(pieza?.pinta?.prof_mm ?? 10, 0)} mm de la superficie del hueso: el hueso pintado no llega a él. Se ve en «Zona medida».`, `This focus lies more than ${num(pieza?.pinta?.prof_mm ?? 10, 0)} mm below the bone surface: the painted bone does not reach it. It shows in “Measured zone”.`) }}</p>
          <p v-if="focoAbierto.f.cabeza" class="hue__nota">{{ L('Este foco queda por encima de la base del cráneo, la zona que la página no enseña: aquí van sus cifras y su hueso en 3D, sin corte.', 'This focus sits above the base of the skull, the area the page leaves out: its figures and its bone in 3D are here, without a slice.') }}</p>
          <p v-if="focoAbierto.f.cortes && cuerpo" class="hue__nota">{{ L(`Corte de su TC con su PET encima, centrado en el punto de máxima captación medido (dentro del círculo). El color del PET empieza en SUV ${num(cuerpo.escala_corte[0])} y llega a pleno en ${num(cuerpo.escala_corte[1], 0)}. Cada imagen abarca ${num(cuerpo.campo_mm / 10, 0)} cm; la barra, 2 cm.`, `A slice of her CT with her PET on top, centred on the measured point of highest uptake (inside the circle). The PET colour starts at SUV ${num(cuerpo.escala_corte[0])} and is full at ${num(cuerpo.escala_corte[1], 0)}. Each image spans ${num(cuerpo.campo_mm / 10, 0)} cm; the bar is 2 cm.`) }}</p>
          <dl v-if="focoAbierto.fila" class="hue__caja hue__caja--capta hue__cifrasfoco">
            <dt>{{ L('Captación del foco', 'Focus uptake') }}</dt>
            <dd class="hue__cifra">SUVpico {{ num(focoAbierto.fila.suvpico) }}</dd>
            <dd>SUVmax {{ num(focoAbierto.fila.suvmax) }} · {{ num(focoAbierto.fila.ml) }} ml {{ L('sobre el umbral de ese día', 'above that day’s threshold') }}</dd>
            <dd v-for="a in focoAbierto.fila.aviso ?? []" :key="a" class="hue__motivo">{{ textoAviso(a, focoAbierto.fila) }}</dd>
          </dl>
        </section>
        <div v-if="pieza || evo" class="hue__3d">
          <div class="hue__lienzo">
            <HuesoSolo :key="evo ? `evo-${ficha.h}` : `${fecha}-${ficha.h}`" v-model="foco" v-model:momento="momentoEvo" base="/hueso-3d/" :pieza="pieza" :evo="evo" :fecha-texto="corta"
              :cifras="cifrasPieza" :rampa="cuerpo?.escala_corte ?? Object.values(d3.cuerpos)[0]?.escala_corte"
              :alt="evo ? L(`${nombreHueso(ficha.h, locale)} en 3D: sus ${dE.fechas.length} PET superpuestos, ahora el del ${larga(fecha)}, con ${pieza?.focos.length ?? 0} ${(pieza?.focos.length ?? 0) === 1 ? 'foco' : 'focos'} medidos ese día`, `${nombreHueso(ficha.h, locale)} in 3D: its ${dE.fechas.length} PETs overlaid, now the one of ${larga(fecha)}, with ${pieza?.focos.length ?? 0} ${(pieza?.focos.length ?? 0) === 1 ? 'focus' : 'foci'} measured that day`)
                : L(`${nombreHueso(ficha.h, locale)} en 3D con ${pieza!.focos.length} ${pieza!.focos.length === 1 ? 'foco' : 'focos'} del PET del ${larga(fecha)}`, `${nombreHueso(ficha.h, locale)} in 3D with ${pieza!.focos.length} ${pieza!.focos.length === 1 ? 'focus' : 'foci'} from the PET of ${larga(fecha)}`)" />
          </div>
          <p v-if="evo" class="hue__nota">{{ L(`Las ${dE.fechas.length} fechas van superpuestas sobre el hueso del PET del ${corta(dE.fechas[dE.fechas.length - 1]!)}: cada una se encaja en él solo moviéndola, sin deformarla. Al cambiar de fecha, el hueso se queda quieto y lo de dentro va cambiando poco a poco entre fechas del mismo equipo. Entre equipos distintos (línea discontinua en la barra) se salta de una fecha a otra de golpe, sin seguir los focos: captación y tamaño no se comparan entre equipos, y el tamaño lo valora el informe de medicina nuclear. La zona medida usa un único umbral para todas las fechas de un mismo equipo, el más alto de esas fechas; por eso ahí puede salir más pequeña que los ml de la lista, que usan el umbral de su propio día. El tamaño no tiene banda de ruido medida. En «Captación FDG» y «Densidad del TC», cada punto de la superficie lleva, respectivamente, el valor más alto del PET y la densidad media del TC en sus primeros ${num(dE.pinta.prof_mm, 0)} mm hacia dentro, solo dentro de este hueso; donde no hay dato, gris azulado.`, `The ${dE.fechas.length} dates are overlaid on the bone from the ${corta(dE.fechas[dE.fechas.length - 1]!)} PET: each one is moved into place on it without being deformed. When you change dates, the bone stays still and what's inside morphs gradually between dates from the same scanner. Between different scanners (dashed line in the bar) the view jumps straight from one date to the next, without tracking the foci: uptake and size are not compared across scanners, and size is assessed in the nuclear medicine report. The measured zone uses a single threshold for all dates from the same scanner, the highest among them, so on those dates it may look smaller than the ml in the list, which use each day's own threshold. Size has no measured noise band. In “FDG uptake” and “CT density”, each point on the surface shows, respectively, the highest PET value and the mean CT density in its first ${num(dE.pinta.prof_mm, 0)} mm inwards, inside this bone only; where there's no data, bluish grey.`) }}</p>
          <ol v-if="pieza" class="hue__filas hue__suyos" :aria-label="L('Focos de este hueso', 'Foci in this bone')">
            <li v-for="(f, i) in pieza.focos" :key="i">
              <button type="button" class="hue__fila hue__fila--tabla" :aria-pressed="foco === i" @click="foco = foco === i ? null : i">
                <span class="hue__nombre">{{ L('Foco', 'Focus') }} {{ i + 1 }}<small v-if="f.toca?.length">{{ L('toca también', 'also touches') }} {{ f.toca.map((h) => nombreHueso(h, locale)).join(', ') }}</small><small>{{ formaTexto(f, pieza) }}</small><small v-if="avisoDe3D(f).length" class="hue__conmotivo">{{ L('con aviso, en la lista de focos', 'with a note, in the foci list') }}</small></span>
                <span v-if="filaDe3D(ficha.h, f)" class="hue__foco">SUVpico {{ num(filaDe3D(ficha.h, f)!.suvpico) }} · SUVmax {{ num(filaDe3D(ficha.h, f)!.suvmax) }} · {{ num(filaDe3D(ficha.h, f)!.ml) }} ml</span>
              </button>
            </li>
          </ol>
          <p v-if="pieza && !evo" class="hue__nota">{{ L(`Hueso y focos medidos sobre su TC y su PET del ${corta(fecha)}. En «Captación FDG» y «Densidad del TC», cada punto de la superficie lleva el valor más alto del PET y la densidad media del TC en sus primeros ${num(pieza.pinta?.prof_mm ?? 10, 0)} mm hacia dentro, solo dentro de este hueso: dice dónde capta, no cuánto ocupa. La zona medida es la parte del hueso que pasa el umbral de ese día, y sus ml son los de esa zona. Se dibuja con contorno suavizado cuando así conserva su volumen (±10 %) y, si no, en los vóxeles de su TC (${voxTexto(pieza.voxel_mm)} mm). Los focos se numeran de nuevo en cada fecha. El hueso se dibuja hasta donde llega la imagen de ese día; donde no llega el PET, el pintado va en gris azulado, «sin dato».`, `Bone and foci measured on her CT and PET of ${corta(fecha)}. In “FDG uptake” and “CT density”, each point of the surface carries the highest PET value and the mean CT density in its first ${num(pieza.pinta?.prof_mm ?? 10, 0)} mm inwards, only inside this bone: it shows where it takes up, not how much it fills. The measured zone is the part of the bone above that day’s threshold, and its ml are that zone’s. It is drawn with a smoothed outline when that keeps its volume (±10%), and otherwise in the voxels of her CT (${voxTexto(pieza.voxel_mm)} mm). Foci are numbered afresh on each date. The bone is drawn as far as that day’s image reaches; where the PET does not reach, the painting is bluish grey, “no data”.`) }}</p>
        </div>
        <p v-else-if="!ficha.no_fiable" class="hue__nota">{{ L(`Este hueso sale en 3D los días con algún foco propio. El ${corta(fecha)} no tiene ninguno medido.`, `This bone shows in 3D on days with a focus of its own. None measured on ${corta(fecha)}.`) }}</p>
        <div class="hue__cajas">
          <dl class="hue__caja hue__caja--capta">
            <dt>{{ L('Captación · cuánto trazador toma', 'Uptake · how much tracer it takes') }}</dt>
            <dd class="hue__cifra">SUVpico {{ num(ficha.m.suvpico) }}</dd>
            <dd>SUVmax {{ num(ficha.m.suvmax) }} · {{ num(ficha.m.ml_sobre_umbral) }} ml {{ L('sobre el umbral de ese día', 'above that day’s threshold') }}</dd>
            <dd v-if="ficha.cambio && pareja">{{ L(`Del ${corta(pareja[0])} al ${corta(pareja[1])}: SUVmax de ${num(suv(ficha.h, pareja[0]))} a ${num(suv(ficha.h, pareja[1]))}, SUVpico de ${num(pico(ficha.h, pareja[0]))} a ${num(pico(ficha.h, pareja[1]))}`, `From ${corta(pareja[0])} to ${corta(pareja[1])}: SUVmax ${num(suv(ficha.h, pareja[0]))} to ${num(suv(ficha.h, pareja[1]))}, SUVpeak ${num(pico(ficha.h, pareja[0]))} to ${num(pico(ficha.h, pareja[1]))}`) }} ({{ ficha.cambio.texto }}<span v-if="ficha.cambio.sr" class="sr-only">, {{ ficha.cambio.sr }}</span>)</dd>
            <dd v-else-if="!pareja">{{ L('No comparable con otras fechas: ningún otro PET medido es del mismo equipo.', 'Not comparable with other dates: no other measured PET is from the same scanner.') }}</dd>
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
        <button type="button" class="hue__fila" :aria-pressed="pestana === 'focos'" @click="pestana = 'focos'">{{ L(`Focos del ${corta(fecha)}`, `Foci on ${corta(fecha)}`) }}</button>
      </div>

      <template v-if="pestana === 'huesos'">
        <p id="hueso-lista" class="hue__rotulo">{{ todos ? L(`Los ${filas.length} huesos medidos · SUVpico`, `All ${filas.length} bones measured · SUVpeak`) : L(`Huesos con algún foco · SUVpico, de mayor a menor el ${corta(fecha)}`, `Bones with a focus · SUVpeak, highest first on ${corta(fecha)}`) }}</p>
        <p class="hue__nota">{{ pareja ? L(`Dos PET del mismo equipo. Bajo cada hueso con foco va cómo cambia su captación del ${corta(pareja[0])} al ${corta(pareja[1])}, según el SUVmax y el SUVpico, cada uno con su banda. El porcentaje, cuando sale, es el del SUVmax. Es una medida de imagen y la lectura clínica la hacen sus médicos.`, `Two PETs on the same scanner. Under each bone with a focus is how its uptake changes from ${corta(pareja[0])} to ${corta(pareja[1])} by SUVmax and SUVpeak, each with its own band. The percentage, when shown, is SUVmax's. It's an imaging measurement. Her doctors do the clinical reading.`) : L('Esta fecha se lee sola: ningún otro PET medido es de este equipo.', 'This date is read on its own: no other measured PET is from this scanner.') }}</p>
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
                <span v-for="f in columnas" :key="f" :class="{ 'hue__suya': f === fecha }"><span class="sr-only">{{ corta(f) }}: </span>{{ num(pico(h, f)) }}</span>
              </span>
            </button>
          </li>
        </ol>
        <button type="button" class="hue__fila hue__todas" :aria-pressed="todos" @click="todos = !todos">{{ todos ? L('Solo los que tienen algún foco', 'Only those with a focus') : L(`Ver los ${Object.keys(d.huesos).length} huesos`, `Show all ${Object.keys(d.huesos).length} bones`) }}</button>
      </template>

      <template v-else>
        <p id="hueso-focos" class="hue__rotulo">{{ L(`Focos del ${corta(fecha)}, de mayor a menor SUVpico`, `Foci on ${corta(fecha)}, highest SUVpeak first`) }}</p>
        <p class="hue__nota">{{ L(`El ${corta(fecha)} hay ${fiables.length} focos medidos con el umbral de ese día.`, `On ${corta(fecha)} there are ${fiables.length} foci measured with that day’s threshold.`) }}</p>
        <ol class="hue__filas" aria-labelledby="hueso-focos">
          <li v-for="(f, i) in focosLimpios" :key="i">
            <button type="button" class="hue__fila hue__fila--tabla" :aria-pressed="elegido === f.hueso && (!numDe(f) || focoAbierto?.f.num === numDe(f))" @click="abreFila(f)">
              <span class="hue__nombre">{{ nombreHueso(f.hueso, locale) }}</span>
              <span class="hue__foco">SUVpico {{ num(f.suvpico) }} · SUVmax {{ num(f.suvmax) }} · {{ num(f.ml) }} ml</span>
            </button>
          </li>
        </ol>
        <template v-if="focosAviso.length">
          <p id="hueso-avisos" class="hue__rotulo hue__rotulo--aparte">{{ L(`Con aviso (${focosAviso.length})`, `With a note (${focosAviso.length})`) }}</p>
          <p class="hue__nota">{{ L('Medidos igual que los demás. En la imagen hay algo que conviene saber al leer su cifra.', 'Measured like the others. Something in the image is worth knowing when reading their figure.') }}</p>
          <dl class="hue__leyenda">
            <template v-for="a in avisosHoy" :key="a"><dt>{{ etiquetaAviso(a, {} as FocoHueso) }}</dt><dd>{{ textoAviso(a, {} as FocoHueso) }}</dd></template>
          </dl>
          <ol class="hue__filas hue__marcados" aria-labelledby="hueso-avisos">
            <li v-for="(f, i) in focosAviso" :key="i">
              <button type="button" class="hue__fila hue__fila--tabla" :aria-pressed="elegido === f.hueso && (!numDe(f) || focoAbierto?.f.num === numDe(f))" @click="abreFila(f)">
                <span class="hue__nombre">{{ nombreHueso(f.hueso, locale) }}
                  <small class="hue__motivo">{{ (f.aviso ?? []).map((a) => etiquetaAviso(a, f)).join(' · ') }}</small></span>
                <span class="hue__foco">SUVpico {{ num(f.suvpico) }} · SUVmax {{ num(f.suvmax) }} · {{ num(f.ml) }} ml</span>
              </button>
            </li>
          </ol>
        </template>
        <template v-if="focosNoFiables.length">
          <p id="hueso-nofiables" class="hue__rotulo">{{ L(`Cráneo, no fiable (${focosNoFiables.length})`, `Skull, not reliable (${focosNoFiables.length})`) }}</p>
          <ol class="hue__filas" aria-labelledby="hueso-nofiables">
            <li v-for="(f, i) in focosNoFiables" :key="i">
              <button type="button" class="hue__fila hue__fila--tabla" :aria-pressed="elegido === f.hueso" @click="alterna(f.hueso)">
                <span class="hue__nombre">{{ nombreHueso(f.hueso, locale) }}<small>{{ L('su medida se mezcla con la del cerebro', 'its reading picks up the brain') }}</small></span>
                <span class="hue__foco">SUVpico {{ num(f.suvpico) }} · SUVmax {{ num(f.suvmax) }} · {{ num(f.ml) }} ml</span>
              </button>
            </li>
          </ol>
        </template>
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
.hue__fechas { display: grid; grid-template-columns: repeat(var(--hue-n), minmax(0, 1fr)); gap: var(--sp-8); max-width: 40rem; }
/* el PET sin imagen: en su sitio de la serie, sin botón y con trazo discontinuo */
.hue .hue__hueco { display: grid; gap: 2px; align-content: center; min-height: var(--control-min); padding: var(--sp-8) var(--sp-4); border: 1px dashed var(--trazo-interactivo); border-radius: var(--radius-btn); font: 600 var(--texto-sm) / 1.2 var(--font-body); text-align: center; }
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
.hue__pet { display: grid; gap: var(--sp-8); min-width: 0; }
.hue__escala { display: flex; align-items: center; gap: var(--sp-8); font: 600 var(--texto-xs) / 1.2 var(--font-body); font-variant-numeric: tabular-nums; }
/* la barra de la escala: el mismo gris invertido que la imagen (claro = poca captación) */
.hue__barra { flex: 1 1 auto; max-width: 16rem; height: 0.75rem; border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-sm); background: linear-gradient(to right, var(--escena-texto), var(--escena-fondo)); }
.hue__focoab { display: grid; gap: var(--sp-8); padding-bottom: var(--sp-8); border-bottom: 1px solid var(--trazo-interactivo); }
.hue__cortes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-8); }
.hue__cortes figure { display: grid; gap: var(--sp-4); margin: 0; min-width: 0; }
.hue__cortes img { display: block; width: 100%; height: auto; border-radius: var(--radius-btn); background: var(--escena-fondo); }
.hue__cortes figcaption { font: 600 var(--texto-xs) / 1.2 var(--font-body); }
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
/* lo que dice el informe va aparte de lo medido: filo grueso a la izquierda, ningún color de captación */
.hue__informe { display: grid; gap: var(--sp-8); padding: var(--sp-12) var(--sp-16); border: 1px solid var(--trazo-interactivo); border-left: 4px solid currentColor; border-radius: var(--radius-btn); font-size: var(--texto-sm); line-height: 1.5; }
.hue__informe > p:not(.hue__nota, .hue__rotulo) { max-width: 44rem; }
.hue__tablabox { overflow-x: auto; }
.hue__tabla { width: 100%; border-collapse: collapse; font-size: var(--texto-xs); font-variant-numeric: tabular-nums; }
.hue__tabla th, .hue__tabla td { padding: var(--sp-4) var(--sp-8); border-bottom: 1px solid var(--trazo-interactivo); text-align: left; vertical-align: top; }
.hue__tabla thead th { font-weight: 600; }
.hue__tabla thead th:not(:first-child):not(:last-child) { text-align: right; }
.hue__tabla td:not(.hue__ident) { text-align: right; white-space: nowrap; }
.hue__ident { min-width: 12rem; }
/* en pantalla estrecha cada lesión es una tarjeta: la columna que dice si se identifica nunca queda fuera de la vista */
@media (max-width: 40rem) {
  .hue__tabla thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .hue__tabla tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--sp-8) 0; border-bottom: 1px solid var(--trazo-interactivo); }
  .hue__tabla th, .hue__tabla td { border: 0; padding: var(--sp-4) 0; }
  .hue__tabla tbody th, .hue__tabla .hue__ident { grid-column: 1 / -1; min-width: 0; }
  .hue__tabla td:not(.hue__ident) { text-align: left; }
  .hue__tabla td[data-l]::before { content: attr(data-l) " "; display: block; font-weight: 400; opacity: 0.8; }
}
.hue .hue__rotulo--aparte { margin-top: var(--sp-16); padding-top: var(--sp-8); border-top: 1px solid var(--trazo-interactivo); }
.hue__leyenda { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--sp-4) var(--sp-8); margin: 0; font-size: var(--texto-xs); line-height: 1.5; }
.hue__leyenda dt { font-style: italic; }
.hue__leyenda dd { margin: 0; }
.hue__informe > summary { display: flex; align-items: center; min-height: var(--control-min); cursor: pointer; }
.hue__informe > summary:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hue__informe:not([open]) { gap: 0; }
/* en pantalla estrecha la cifra baja bajo el nombre: el nombre y el aviso nunca quedan en una columna de una palabra */
@media (max-width: 30rem) {
  .hue__fila--tabla:has(.hue__foco) { grid-template-columns: minmax(0, 1fr); }
  .hue__fila--tabla .hue__foco { text-align: left; }
}
.hue__suyos .hue__fila--tabla { grid-template-columns: minmax(0, 1fr); }
.hue__suyos .hue__foco { text-align: left; }
.hue__motivo, .hue__conmotivo { font-style: italic; }
.hue__marcados .hue__fila--tabla { align-items: start; }
.hue__ficha { display: grid; gap: var(--sp-8); }
.hue__3d { display: grid; gap: var(--sp-8); }
.hue__suyos { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); column-gap: var(--sp-16); }
.hue__lienzo { border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); overflow: hidden; }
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
@media (max-width: 30rem) { .hue__fechas { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 64rem) {
  .hue { grid-template: auto auto auto auto 40rem / minmax(16rem, 24rem) minmax(0, 1fr); gap: var(--sp-16) var(--sp-24); padding: var(--sp-24) max(var(--sp-24), calc((100% - 68rem) / 2)); }
  .hue__cabeza, .hue__banda, .hue__informe { grid-column: 1 / 3; }
  .hue__banda { grid-template-columns: minmax(0, 40rem) minmax(0, 1fr); column-gap: var(--sp-24); align-items: start; }
  .hue__banda > .hue__prueba, .hue__banda > .hue__fechas { grid-column: 1; }
  .hue__banda > .hue__nota { grid-area: 1 / 2; }
  .hue__banda > .hue__como { grid-area: 2 / 2; }
  .hue__pet { grid-column: 1 / 3; grid-template-columns: minmax(0, 1fr) minmax(14rem, 22rem); column-gap: var(--sp-24); align-items: start; }
  .hue__pet > .hue__rotulo, .hue__pet > .hp { grid-column: 1; }
  .hue__pet > .hue__escala { grid-area: 2 / 2; align-self: end; }
  .hue__pet > .hue__nota { grid-area: 3 / 2; }
  .hue__pet > .hp { grid-row: 2 / 5; }
  .hue__dibujo { grid-area: 5 / 1; align-content: start; min-height: 0; }
  .hue__dibujo svg { max-height: 26rem; }
  .hue__panel { grid-area: 5 / 2; min-height: 0; contain: size; }
  /* la lista se desvanece al final: se ve que sigue, sin una fila cortada por la mitad */
  /* con un hueso abierto baja el panel entero, no solo la lista */
  .hue--abierta { grid-template-rows: auto auto auto auto auto; }
  .hue__panel--abierta { contain: none; }
  .hue__panel--abierta .hue__filas { flex: none; overflow: visible; padding-bottom: 0; mask-image: none; }
  .hue__filas { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding-bottom: var(--sp-32); mask-image: linear-gradient(to bottom, var(--escena-fondo) calc(100% - 3rem), transparent); }
}
</style>
