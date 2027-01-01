<script setup lang="ts">
// «verificado» es lo normal: aquí no se pinta en cada dato; solo se marcan las excepciones (Miriam, 24-oct).
provide('ocultarVerificado', true)
/**
 * /datos — el caso de Miriam en datos, para quien puede moverlo. Versión 2 (24-sep-2026, a
 * petición de Miriam): SOLO clínica (el perfil molecular ya está en /ciencia), móvil primero y
 * con el dato por delante. Orden de lectura, de arriba abajo en un móvil de 375 px (rediseño F1,
 * 23-oct-2026: «Qué buscamos» sube al segundo lugar, con su ancla #que-buscamos):
 *   1. hoy, en cuatro cifras · 2. qué buscamos (la petición a quien puede mover el caso) ·
 *   3. tejido y muestras · 4. carga tumoral · 5. evolución (línea de tiempo + analíticas en
 *   pequeños múltiplos con la misma ventana y la misma fecha marcada) · 6. un enlace a «Todas las herramientas» (el índice
 *   /herramientas vuelve a ser una página viva, tanda 2, T2a, 24-oct-2026: F4 lo había plegado aquí como franja #visores) y otro
 *   a la página del reservorio (#reservorio; también vuelve a ser una página, con su 3D) · 7. «el caso, visto de otra forma»
 *   (la vitrina) y lo demás, plegado.
 * Todo sale de app/data/caso.json (Polaris, `tools/caso_publico.py`): cada cifra con su fuente y
 * su sello, fail-closed. Esta página ordena y dibuja; no interpreta.
 */
import caso from '~/data/caso.json'
import type { Analito, Contexto, Evento, Lang, Punto, Texto, Ventana } from '~/utils/datosCaso'
import { unidadTxt, valCaso } from '~/utils/datosCaso'
import type { PeticionFuente } from '~/utils/peticiones'
import { peticionesPublicas } from '~/utils/peticiones'

const { locale } = useI18n()
const localePath = useLocalePath()
const lang = computed<Lang>(() => (locale.value === 'en' ? 'en' : 'es'))
const L = (es: string, en: string) => (lang.value === 'en' ? en : es)
const T = (v: Texto | null | undefined) => txtCaso(v as Texto, lang.value)

// El JSON lo valida Polaris antes de escribirlo; aquí se tipa lo justo para leerlo.
const c = caso as any
const hoy = String(c.generado).slice(0, 10)
const hoyMs = msFecha(hoy)
const fuentes: Record<string, { publico: Texto }> = c.fuentes
const fuenteTxt = (id: string) => T(fuentes[id]?.publico) || id
const lineas: any[] = c.lineas ?? []
const em = c.enfermedad_medible ?? {}
const material: any[] = c.material ?? []
const seBusca: PeticionFuente[] = c.se_busca ?? []
/* qué peticiones se publican y en qué orden, lo decide utils/peticiones.ts; sin ninguna, la sección no sale */
const hayPeticiones = peticionesPublicas(seBusca).length > 0
const eventos: Evento[] = c.eventos ?? []
const grupos: Record<string, { analitos: Analito[] }> = c.analiticas.grupos
const an = (k: string) => buscarAnalito(grupos, k)
const fechaDx: string | null = (() => { const v = c.ficha?.fecha_diagnostico?.valor; const s = typeof v === 'string' ? v : v?.es; return /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') ? s : null })()

const seoTitle = () => L('El caso en datos: evolución clínica, analíticas y tejido disponible', 'The case in data: clinical course, labs and available tissue')
const seoDescription = () => L(
  'El caso de Miriam para quien pueda moverlo: su evolución clínica de un vistazo, las analíticas desde 2021 y qué tejido existe y dónde. Cada cifra con su fuente.',
  'Miriam’s case for whoever can move it forward: her clinical course at a glance, labs since 2021 and what tissue exists and where. Every number with its source.')
useSeoMeta({
  title: seoTitle, description: seoDescription, ogTitle: seoTitle, ogDescription: seoDescription,
  ogType: 'website', twitterCard: 'summary_large_image', twitterTitle: seoTitle, twitterDescription: seoDescription,
})
defineOgImage('Default.takumi', { title: () => L('El caso en datos', 'The case in data'), description: seoDescription })

/* ── 1. hoy, en cuatro cifras ─────────────────────────────────────────────────── */
const sistemicas = lineas.filter((l) => /^\d+L$/i.test(l.id))
const proxima = sistemicas.find((l) => { const i = rangoParcial(l.inicio); return i && i[0] > hoyMs })
/* «Tratamiento» de hoy: la misma cuenta que la línea «Ahora» de la home (rediseño F5; utils/datosCaso.ts) */
const cifraTrat = computed(() => tratamientoHoy(lineas, hoyMs, lang.value))
/** últimos 90 días: ¿había una línea sistémica en curso? (solo días seguros; un mes aproximado cuenta como no) */
const franja90 = Array.from({ length: 90 }, (_, i) => {
  const t = hoyMs - (89 - i) * 86400000
  return sistemicas.some((l) => { const a = rangoParcial(l.inicio); const z = l.fin ? rangoParcial(l.fin) : null; return a && t >= a[1] && (!z || t <= z[0]) })
})
/* fila de elegibilidad: lo que un oncólogo mira primero, todo ya en caso.json con su sello */
const ecog = c.ficha?.ecog
const nLineas = sistemicas.filter((l) => { const i = rangoParcial(l.inicio); return i && i[0] <= hoyMs }).length
const nunca = c.nunca_recibido
// T3-LOTE2 (A24): las casillas de la fila KPI (ECOG, líneas sistémicas y «nunca ha recibido»; el SNC va aparte desde `lg`) y las rejillas de
// minigráficos sin hueco: tres columnas desde `lg` solo si el número cuadra (con nueve marcadores se ven seis y los otros tres, plegados).
const nEleg = [ecog, true, nunca].filter(Boolean).length
const tres = (n: number) => n > 0 && n % 3 === 0
const snc = (c.ficha?.sitios ?? []).find((x: any) => /^SNC|^CNS/.test(T(x.valor)))
/* SNC: el texto sale del dato (fuente.json), no de la plantilla. Hasta el 29-sep aquí ponía «no estudiado»
   y había una RM craneal negativa del 13-jul-2026. */
const sncTxt = computed(() => (snc ? T(snc.valor).replace(/^(SNC|CNS):\s*/, '') : ''))
/* diagnóstico en UNA línea (Miriam, 26-sep): el perfil anatomopatológico y molecular vive en /ciencia.
   El tipo, del diagnóstico de caso.json (verificado); la fecha, la de la biopsia. Sitios de enfermedad
   en corto: «Hueso: metástasis incontables…» hasta el primer «;». */
const dx = c.ficha?.diagnostico ?? null
const dxCorto = computed(() => L('Cáncer de mama con diferenciación neuroendocrina (BC-NED); primario HR+/HER2 0; metástasis hepática (2026) RE 0 %, RP 5 %, HER2 0', 'Breast cancer with neuroendocrine differentiation (BC-NED); primary HR+/HER2 0; liver metastasis (2026) ER 0%, PR 5%, HER2 0'))
const mesAnio = (iso: string, lg: Lang) => `${mesCorto(Number(iso.slice(5, 7)) - 1, lg)} ${iso.slice(0, 4)}`
const sitiosCortos = computed(() => (c.ficha?.sitios ?? []).filter((x: any) => !/^SNC|^CNS/.test(T(x.valor))).map((x: any) => {
  const t = T(x.valor); const i = t.indexOf(':')
  const k = i > 0 && i < 30 ? t.slice(0, i) : ''
  return { k, v: (k ? t.slice(i + 1) : t).split(';')[0]!.trim(), sello: x.sello }
}))
/* PET: el más reciente a la vista, los anteriores plegados (en caso.json, sin pintar hasta ahora) */
const pets = computed(() => [...(em.pet ?? [])].sort((a: any, b: any) => String(b.fecha).localeCompare(String(a.fecha))))
/* anterior de cada analítica, para decir cuánto cambió */
// en la misma unidad que la cifra grande de su tarjeta: con «veces el límite», el anterior también en veces
const previoTxt = (a: Analito | null, enLsn = false) => {
  if (!a || a.puntos.length < 2) return ''
  const p = a.puntos[a.puntos.length - 2]!
  const r = enLsn ? xlsn(p) : null
  // la unidad, del dato (no escrita a mano): si la tarjeta se reutiliza con otra prueba, no miente
  const v = (lg: 'es' | 'en') => (r != null ? `${numCaso(Math.round(r * 10) / 10, lg)}× (${valCaso(p, lg)} ${unidadTxt(a.unidad)})` : valCaso(p, lg))
  return L(`antes: ${v('es')} · ${fechaCorta(p.f, 'es')}`, `before: ${v('en')} · ${fechaCorta(p.f, 'en')}`)
}
const ultimo = (a: Analito | null) => (a ? a.puntos[a.puntos.length - 1] : null)
/* minilínea de «Hoy»: últimos 12 valores con su marca de fuera de rango y, detrás, el rango normal de
   CADA informe (en escalones), en la MISMA unidad que la línea. Con la banda del último informe para
   todos, una Hb de 11,7 normal en su informe (11,7-16,1) caía bajo la banda de 12-15 sin ▼ (diseno, r4).
   En ×LSN, un punto sin límite se cae (no se mezclan unidades). */
const mini12 = (a: Analito | null, lsn = false) => {
  const ps = (a?.puntos ?? []).slice(-12).filter((p) => !lsn || xlsn(p) != null)
  const bandas = ps.map((p): [number, number] | null => (p.hi == null ? null : lsn ? [(p.lo ?? 0) / p.hi, 1] : [p.lo ?? 0, p.hi]))
  // rango que el informe NO trae (el habitual del laboratorio): su tramo va rayado, no liso
  return { serie: ps.map((p) => (lsn ? xlsn(p)! : p.v)), formas: ps.map((p) => p.fuera), bandas, supuestas: ps.map((p) => p.ref_de === 'banda') }
}
const r1 = (v: number) => numCaso(Math.round(v * 10) / 10, lang.value)
const ca = an('ca153'); const hb = an('hemoglobina'); const ast = an('got'); const alt = an('gpt')
const pCa = ultimo(ca); const pHb = ultimo(hb); const pAst = ultimo(ast); const pAlt = ultimo(alt)

/* ── 2-3. ventana, contexto y fecha compartidas ───────────────────────────────── */
const ventana = ref<Ventana>('anio')
const rango = computed(() => rangoVentana(ventana.value, hoyMs))
const cursor = ref<string | null>(null)
/** línea de tratamiento elegida al tocarla en la línea de tiempo: su banda se marca en cada analítica */
const etapaSel = ref<string | null>(null)
const contexto: Contexto = {
  progresiones: eventos.filter((e) => e.clase === 'progresion' && e.precision === 'dia').map((e) => msFecha(e.desde)),
  bandas: sistemicas.map((l) => {
    const i = rangoParcial(l.inicio); const f = l.fin ? rangoParcial(l.fin) : null
    return i && i[0] <= hoyMs ? { id: l.id, ini: i[0], fin: f ? f[1] : hoyMs } : null
  }).filter((b): b is { id: string; ini: number; fin: number } => !!b),
}
/** [clave, modo, nombre ES, nombre EN, sin banda]. Sin banda: el rango impreso depende de la fase del
 *  ciclo (FSH, estradiol) y muchos informes no lo traen; una banda única mentiría. */
type Mini = [string, 'real' | 'lsn', string, string, boolean?]
const PESTANAS: { k: string; es: string; en: string; minis: Mini[] }[] = [
  { k: 'marcadores', es: 'Marcadores', en: 'Markers', minis: [
    ['ca153', 'lsn', 'CA 15-3', 'CA 15-3'], ['cea', 'lsn', 'CEA', 'CEA'], ['ldh', 'lsn', 'LDH', 'LDH'],
    ['ca125', 'lsn', 'CA 125', 'CA 125'], ['ca199', 'lsn', 'CA 19-9', 'CA 19-9'], ['ca2729', 'lsn', 'CA 27.29', 'CA 27.29'],
    ['b2m', 'lsn', 'Beta-2-microglobulina', 'Beta-2 microglobulin'], ['cga', 'lsn', 'Cromogranina A', 'Chromogranin A'],
    ['nse', 'lsn', 'Enolasa neuronal específica (NSE)', 'Neuron-specific enolase (NSE)']] },
  { k: 'higado', es: 'Hígado', en: 'Liver', minis: [
    ['got', 'lsn', 'AST (GOT)', 'AST'], ['gpt', 'lsn', 'ALT (GPT)', 'ALT'], ['fosfatasa_alcalina', 'lsn', 'Fosfatasa alcalina', 'Alkaline phosphatase'],
    ['ggt', 'lsn', 'GGT', 'GGT'], ['bilirrubina_total', 'lsn', 'Bilirrubina total', 'Total bilirubin'],
    ['bilirrubina_directa', 'lsn', 'Bilirrubina directa', 'Direct bilirubin']] },
  { k: 'sangre', es: 'Sangre', en: 'Blood count', minis: [
    ['hemoglobina', 'real', 'Hemoglobina', 'Hemoglobin'], ['leucocitos', 'real', 'Leucocitos', 'White cells'],
    ['neutrofilos_abs', 'real', 'Neutrófilos', 'Neutrophils'], ['linfocitos_abs', 'real', 'Linfocitos', 'Lymphocytes'],
    ['nlr', 'real', 'Cociente neutrófilos/linfocitos', 'Neutrophil-to-lymphocyte ratio'], ['plaquetas', 'real', 'Plaquetas', 'Platelets']] },
  { k: 'otros', es: 'Riñón y más', en: 'Kidney and more', minis: [
    ['creatinina', 'real', 'Creatinina', 'Creatinine'], ['urea', 'real', 'Urea', 'Urea'], ['albumina', 'real', 'Albúmina', 'Albumin'],
    ['proteinas_totales', 'real', 'Proteínas totales', 'Total protein'],
    ['calcio', 'real', 'Calcio', 'Calcium'], ['fosforo', 'real', 'Fósforo', 'Phosphorus'], ['sodio', 'real', 'Sodio', 'Sodium'], ['potasio', 'real', 'Potasio', 'Potassium'],
    ['magnesio', 'real', 'Magnesio', 'Magnesium'], ['pcr', 'real', 'Proteína C reactiva', 'C-reactive protein'], ['glucosa', 'real', 'Glucosa', 'Glucose']] },
  // TSH y T4 libre en veces el límite: el laboratorio cambió de rango en 2024 (0,89-1,76 → 0,54-1,24 ng/dL)
  { k: 'hormonas', es: 'Hormonas', en: 'Hormones', minis: [
    ['tsh', 'lsn', 'TSH', 'TSH'], ['t4l', 'lsn', 'T4 libre', 'Free T4'],
    ['estradiol', 'real', 'Estradiol', 'Estradiol', true], ['fsh', 'real', 'FSH', 'FSH', true], ['lh', 'real', 'LH', 'LH', true]] },
]
/** Una prueba con 1-2 valores no hace línea (y en la ventana de un año saldría vacía): va a una tabla. */
const MIN_GRAFICO = 3
const pestana = ref('marcadores')
const queCambio = ref<{ abrir: () => void } | null>(null)
// (el antiguo ?ver3d=1, «enlace directo al catéter en 3D», ya no hace nada: el 3D del reservorio salió de /datos en F4)
// enlace directo a una pestaña (/datos?pestana=higado): para compartir justo esa vista
// OJO (mismo fallo que /ciencia con ?nivel=pro): en la página prerenderizada Nuxt hidrata con la
// ruta del payload, SIN query; en setup y onMounted `route.query` llega vacía y la query aparece
// después. Por eso se vigila, no se lee una vez.
const ruta = useRoute()
const aplicarPestana = () => {
  const q = String(ruta.query.pestana ?? ''); if (PESTANAS.some((p) => p.k === q)) pestana.value = q
  if (ruta.query.cambio === '1') nextTick(() => queCambio.value?.abrir()) // enlace directo a «qué cambió»
}
onMounted(aplicarPestana)
/* cambiar de pestaña con una View Transition: la pastilla activa se desliza hasta la nueva y los
   gráficos entran desde el lado de la pestaña elegida. Sin API o con movimiento reducido, cambio seco. */
function irPestana(k: string) {
  if (k === pestana.value) return
  plegadosAbiertos.value = false
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void> } }
  // pestaña oculta: el navegador aborta la transición (InvalidStateError); ahí, cambio seco
  if (!doc.startViewTransition || document.visibilityState === 'hidden' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { pestana.value = k; return }
  const i0 = PESTANAS.findIndex((p) => p.k === pestana.value), i1 = PESTANAS.findIndex((p) => p.k === k)
  const html = document.documentElement
  html.dataset.vtDatos = i1 > i0 ? 'dcha' : 'izda'
  const t = doc.startViewTransition(async () => { pestana.value = k; await nextTick() })
  t.ready.catch(() => {}) // si se aborta, el estado ya cambió dentro del callback: no hay nada que rescatar
  t.finished.catch(() => {}).finally(() => { delete html.dataset.vtDatos })
}
watch(() => [ruta.query.pestana, ruta.query.cambio], aplicarPestana)
const todasPestana = computed(() => (PESTANAS.find((p) => p.k === pestana.value)?.minis ?? [])
  .map(([k, modo, es, en, sinBanda]) => ({ a: an(k), modo, nombre: L(es, en), sinBanda: !!sinBanda })).filter((m) => m.a))
const minis = computed(() => todasPestana.value.filter((m) => m.a!.puntos.length >= MIN_GRAFICO))
/* más de 6 gráficos en una pestaña: 5 a la vista y el resto plegado (Riñón y más medía 2.343 px a 375; diseno, 26-sep) */
const A_LA_VISTA = 5
const minisVista = computed(() => (minis.value.length > A_LA_VISTA + 1 ? minis.value.slice(0, A_LA_VISTA) : minis.value))
const minisPlegados = computed(() => minis.value.slice(minisVista.value.length))
const plegadosAbiertos = ref(false)
const pocasVeces = computed(() => todasPestana.value.filter((m) => m.a!.puntos.length < MIN_GRAFICO))
const VENTANAS: [Ventana, string, string][] = [['anio', 'Último año', 'Last year'], ['dx', 'Desde el diagnóstico', 'Since diagnosis'], ['todo', 'Todo', 'All']]

/* ── reproducir la evolución: un cabezal recorre del diagnóstico a hoy y todo se dibuja a su paso ── */
const DURACION = 16000 // ms para ~2 años y medio: lo bastante lento para leer cada evento
const cabezal = ref<number | null>(null)
const pausado = ref(false)
let raf = 0
let t0 = 0
let acumulado = 0 // ms de reproducción ya consumidos antes de la última pausa
/* sonido (opcional): cada valor de CA 15-3 y cada progresión por los que pasa el cabezal */
const sonido = useSonido()
const puntosCa = computed(() => (ca?.puntos ?? []).map((p) => ({ t: msFecha(p.f), r: xlsn(p), fuera: p.fuera === 'alto' || p.fuera === 'bajo' })))
function sonar(de: number, a: number) {
  if (!sonido.activo.value || a <= de) return
  for (const p of puntosCa.value) if (p.t > de && p.t <= a && p.r != null) sonido.valor(p.r, p.fuera)
  for (const t of contexto.progresiones) if (t > de && t <= a) sonido.progresion()
}
function paso(ahora: number) {
  if (pausado.value) return
  const frac = Math.min(1, Math.max(0, (acumulado + ahora - t0) / DURACION))
  const antes = cabezal.value ?? rango.value[0]
  cabezal.value = rango.value[0] + (hoyMs - rango.value[0]) * frac
  sonar(antes, cabezal.value)
  if (frac < 1) raf = requestAnimationFrame(paso)
  else setTimeout(() => { if (!pausado.value) cabezal.value = null }, 2500)
}
function reproducir() {
  if (cabezal.value != null && !pausado.value) { // pausa
    pausado.value = true
    acumulado += performance.now() - t0
    cancelAnimationFrame(raf)
    return
  }
  if (cabezal.value == null) { ventana.value = 'dx'; cursor.value = null; acumulado = 0 } // desde el principio
  pausado.value = false
  t0 = performance.now()
  raf = requestAnimationFrame(paso)
}
/** desde la vitrina: sube a «Evolución» (donde están los gráficos que se dibujan) y arranca */
function reproducirDesdeVitrina() {
  if (cabezal.value == null) saltar('s-evo')
  reproducir()
}
function parar() { cancelAnimationFrame(raf); pausado.value = false; acumulado = 0; cabezal.value = null }
onBeforeUnmount(() => cancelAnimationFrame(raf))
const reproduciendo = computed(() => cabezal.value != null && !pausado.value)

/* ── la película del caso: el mismo recorrido, a pantalla completa (app/components/datos/Pelicula.vue) ──
   Se abre con ?peli=1 (y ?t=AAAA-MM-DD para un día): así el enlace se comparte y Atrás la cierra.
   Igual que ?pestana=, la query se VIGILA: en la página prerenderizada llega después de hidratar. */
const router = useRouter()
const peliAbierta = computed(() => ruta.query.peli === '1')
const peliT = computed(() => { const t = String(ruta.query.t ?? ''); return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(msFecha(t)) ? t : null })
const rangoPeli = rangoVentana('dx', hoyMs)
const SERIES_PELI: Mini[] = [['ca153', 'lsn', 'CA 15-3', 'CA 15-3'], ['got', 'lsn', 'AST (GOT)', 'AST'], ['hemoglobina', 'real', 'Hemoglobina', 'Hemoglobin']]
const seriesPeli = computed(() => SERIES_PELI.map(([k, modo, es, en]) => ({ a: an(k), modo, nombre: L(es, en) }))
  .filter((x): x is { a: Analito; modo: 'real' | 'lsn'; nombre: string } => !!x.a && x.a.puntos.length >= MIN_GRAFICO))
/* miniatura del botón de entrada: cada línea sistémica ya empezada, a escala sobre el mismo rango del recorrido */
const miniBandas = contexto.bandas.map((b) => {
  const f = (t: number) => Math.min(1, Math.max(0, (t - rangoPeli[0]) / (hoyMs - rangoPeli[0])))
  return { id: b.id, x: rc(f(b.ini) * 92), w: rc(Math.max(2, (f(Math.min(b.fin, hoyMs)) - f(b.ini)) * 92)) }
})
const miniViva = ref(false)
onMounted(() => {
  let primera = false
  try { primera = sessionStorage.getItem('datos-entrada-vista') == null } catch { primera = false }
  miniViva.value = primera && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
})
let peliEmpujada = false // la abrió un botón de esta página: cerrar es volver atrás
let botonPeli: HTMLElement | null = null // para devolverle el foco al cerrar (Safari no enfoca un botón al pulsarlo)
function abrirPeli(ev: MouseEvent) { parar(); botonPeli = ev.currentTarget as HTMLElement; peliEmpujada = true; router.push({ query: { ...ruta.query, peli: '1' } }) }
watch(peliAbierta, (v) => { if (!v && botonPeli) nextTick(() => { botonPeli?.focus({ preventScroll: true }); botonPeli = null }) })
function cerrarPeli() {
  if (!peliAbierta.value) return
  if (peliEmpujada) { peliEmpujada = false; router.back(); return }
  const { peli: _p, t: _t, ...resto } = ruta.query
  router.replace({ query: resto, hash: ruta.hash })
}
function fechaPeli(iso: string) { if (peliAbierta.value && ruta.query.t !== iso) router.replace({ query: { ...ruta.query, t: iso }, hash: ruta.hash }) }
function verDatosDesdePeli() { cerrarPeli(); setTimeout(() => saltar('s-evo'), 80) }
const sinFresco = material.find((m) => /fresco|fresh/i.test(T(m.muestra)) && /ningun|none|no existe/i.test(`${T(m.donde)} ${T(m.estado)}`))
/* tarjeta de muestra: título corto («Hígado, segmento IVa») y el resto del texto, entero, debajo */
const tituloMuestra = (m: any) => T(m.muestra).split(/\s*[(:.]/)[0]
const detalleMuestra = (m: any) => {
  let r = T(m.muestra).slice(tituloMuestra(m).length).replace(/^[\s:.]+/, '')
  // «(biopsia 8-jul-2026, Zúrich): 6 cilindros…» → «biopsia 8-jul-2026, Zúrich. 6 cilindros…»
  if (r.startsWith('(')) { const i = r.indexOf(')'); if (i > 0) r = `${r.slice(1, i)}${r.slice(i + 1).replace(/^[\s:.]*/, '. ')}` }
  return r.replace(/\.\s*$/, '').replace(/^\.\s*/, '')
}

/** desde el cielo: esa fecha en toda la página (ventana que la contenga, cursor, y bajar a Evolución) */
function irAFecha(iso: string) {
  parar()
  const t = msFecha(iso)
  if (t < rangoVentana('anio', hoyMs)[0]) ventana.value = t < rangoVentana('dx', hoyMs)[0] ? 'todo' : 'dx'
  cursor.value = iso
  nextTick(() => saltar('s-evo'))
}

/* barra de secciones: la activa es la última cuyo inicio ya pasó bajo la cabecera */
// en el orden de lectura de un clínico o un investigador (Miriam, 25-sep; oncologo-virtual + diseno), con la
// petición en segundo lugar desde el 23-oct (rediseño F1): estado y elegibilidad → qué buscamos → material →
// enfermedad medible → evolución → vitrina. Mismo orden que el DOM (scroll-spy).
// «Carga tumoral» y no «Hígado»: la pestaña de analíticas ya se llama «Hígado» (diseno); el h2 lo dice igual.
// `que-buscamos` va SIN el prefijo `s-`: es el ancla que comparten /caso, la home y /ciencia. Estar aquí la
// pone en la barra de secciones, en el scroll-spy y en la recolocación de alHash al llegar con #que-buscamos.
// Un salto a esta ancla desde la barra de secciones cuenta como «VerPeticion» con origen `datos`
// (el plugin de Umami mide todo enlace a #que-buscamos): se separa por origen.
const SECCION_PETICION: [string, string, string][] = hayPeticiones ? [['que-buscamos', 'Qué buscamos', 'What we’re looking for']] : []
// Seis chips (T2a, 24-oct-2026): la franja de herramientas (#visores, con su chip «Herramientas») salió de esta página y volvió a
// /herramientas. La fila de enlaces del final (herramientas y reservorio) no lleva chip: es un pie de página, no una sección.
const SECCIONES: [string, string, string][] = [['s-hoy', 'Hoy', 'Today'], ...SECCION_PETICION,
  ['s-tejido', 'Tejido', 'Tissue'], ['s-higado', 'Carga tumoral', 'Tumor burden'],
  ['s-evo', 'Evolución', 'Clinical course'], ['s-vitrina', 'Otra vista', 'Another view']]
const activa = ref('s-hoy')
/* saltar a una sección SIN el router: su scrollBehavior (toda la web) fija top: 80 e ignora el
   scroll-margin-top de .dt-sec, y el título quedaba bajo la barra fija (medido por CDP a 390 px) */
/** posición en la página sin transformaciones: la entrada animada de .dt-sec (translateY) engañaba a
 *  scrollIntoView y las secciones lejanas aterrizaban ~33 px más arriba */
const yPagina = (el: HTMLElement) => { let y = 0; for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop; return y }
/* La cabecera fija ([data-cabecera-fija]: la barra «lo último» + SiteNav) mide ~103 px en móvil y ~111 desde 640 px. La barra
   de secciones se pegaba a `top: 64/72 px`, de antes de que se montara «lo último» (26-sep): la cabecera la tapaba (~40 px de
   cada chip; quedaban ~13 de 44 px tocables, medido con elementFromPoint a 375, 1024 y 1280 px). Ahora se MIDE, como hace
   router.options.ts, y llega a la CSS como --dt-cab (la CSS lleva un valor de reserva para el primer pintado y sin JS). */
const cabAlto = ref(0)
const estiloCab = computed(() => (cabAlto.value ? { '--dt-cab': `${cabAlto.value}px` } : undefined))
let vigilaCab: ResizeObserver | undefined
onMounted(() => {
  const cab = document.querySelector<HTMLElement>('[data-cabecera-fija]')
  if (!cab) return
  const medir = () => { cabAlto.value = cab.offsetHeight }
  medir()
  if (typeof ResizeObserver !== 'undefined') { vigilaCab = new ResizeObserver(medir); vigilaCab.observe(cab) }
})
onBeforeUnmount(() => vigilaCab?.disconnect())
/** hueco que dejan la cabecera fija y la barra de secciones (= scroll-margin-top de .dt-sec). Se lee del DOM en el momento:
 *  así no hay carrera con el observador de arriba ni con una cabecera que cambie de alto (la barra «lo último» puede no estar). */
function margen(): number {
  const alto = (sel: string, reserva: number) => document.querySelector<HTMLElement>(sel)?.offsetHeight ?? reserva
  return alto('[data-cabecera-fija]', 103) + alto('.dt-barra', 61)
}
/** clic normal: salto propio; con Cmd/Ctrl/Mayús o botón central, lo de siempre (abrir en pestaña nueva) */
function clicSalto(ev: MouseEvent, id: string, antes?: () => void) {
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return
  ev.preventDefault(); antes?.(); saltar(id)
}
/* al abrir /datos#s-… (o recargar tras un salto), el router vuelve a aplicar su top: 80 y el título
   quedaba bajo la barra (73-79 px frente a 125, medido a 375 px). Mismo fallo de hidratación que
   ?pestana=: en onMounted location.hash aún llega VACÍO (medido por CDP: scrollTo(0) con hash «»,
   y 50 ms después el scroll suave del router, ~1,3 s). Por eso se vigila ruta.hash, se espera a que
   el scroll se quede quieto 200 ms y se recoloca en seco ('instant': 'auto' heredaría el smooth). */
let hashHecho = false
/* Quien llega por /caso (el enlace que se reenvía a médicos) con teclado o con lector de pantalla empieza en «Qué buscamos»
   y no en los chips ni en «Hoy»: sin esto el primer Tab caía en el chip «Tejido» y había que cruzar ~2.500 px de «Hoy» hasta
   las peticiones. El destino antiguo (/ciencia#mapa-acceso) ya llevaba el foco a su ancla. Una vez, tras recolocar, y sin
   mover la página (un segundo scroll a la vez que el de la recolocación se pisaría). */
function enfocarPeticion() {
  const h = document.getElementById('h-busca')
  if (!h) return
  h.setAttribute('tabindex', '-1')
  h.focus({ preventScroll: true })
}
function alHash(h: string) {
  const id = h.slice(1)
  // también las secciones sin chip (el calendario de la vitrina y la fila del reservorio), que se pueden enlazar: #reservorio lo
  // usaban el 302 de /reservorio y /lesiones, y puede seguir en enlaces de fuera; ya no abre nada, solo deja el título a la vista
  if (hashHecho || !(SECCIONES.some(([s]) => s === id) || id === 's-dias' || id === 'reservorio')) return
  hashHecho = true
  const recolocar = () => {
    const el = document.getElementById(id)
    if (el) window.scrollTo({ top: Math.max(0, yPagina(el) - margen()), behavior: 'instant' })
    if (id === 'que-buscamos') enfocarPeticion()
  }
  let quieto: ReturnType<typeof setTimeout> | undefined
  const t0 = performance.now()
  const alMover = () => {
    clearTimeout(quieto)
    quieto = setTimeout(() => { window.removeEventListener('scroll', alMover); recolocar() }, performance.now() - t0 > 3000 ? 0 : 200)
  }
  window.addEventListener('scroll', alMover, { passive: true })
  alMover() // si el router no llega a mover nada, igual se recoloca
}
onMounted(() => alHash(location.hash))
watch(() => ruta.hash, (h) => alHash(h))
function saltar(id: string) {
  const el = document.getElementById(id); if (!el) return
  window.scrollTo({ top: Math.max(0, yPagina(el) - margen()), behavior: smoothOrAuto() })
  history.replaceState(history.state, '', `#${id}`)
}
let chipActivo: HTMLElement | null = null
// activa = la ÚLTIMA sección cuyo inicio ya cruzó la barra (con «la primera que corta la franja»,
// al saltar a una sección se marcaba la anterior, que aún asomaba)
let rafSpy = 0
function espiar() {
  cancelAnimationFrame(rafSpy)
  rafSpy = requestAnimationFrame(() => {
    let a = SECCIONES[0]![0]
    for (const [id] of SECCIONES) { const el = document.getElementById(id); if (el && yPagina(el) - window.scrollY <= margen() + 40) a = id }
    activa.value = a
  })
}
onMounted(() => { window.addEventListener('scroll', espiar, { passive: true }); espiar() })
watch(activa, () => nextTick(() => chipActivo?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: smoothOrAuto() })))
onBeforeUnmount(() => { window.removeEventListener('scroll', espiar); cancelAnimationFrame(rafSpy) })

/* «qué cambió» entre las dos últimas analíticas: nombres cortos, lo que pasó entre medias y el salto al gráfico */
const parUltimas = dosUltimas(grupos)
const sinAnio = (iso: string, lg: Lang) => fechaCorta(iso, lg).replace(/,? \d{4}$/, '')
const entreDos = (iso: string) => !!parUltimas && iso > parUltimas[0] && iso <= parUltimas[1]
// la transfusión del 9-sep solo se cuenta si cae entre las dos analíticas comparadas: con una nueva, deja de salir
const transfusionEntre = entreDos('2026-09-09')
const nombresCortos = computed(() => {
  const m: Record<string, string> = { leucocitos: L('Leucocitos', 'White cells') }
  for (const p of PESTANAS) for (const [k, , es, en] of p.minis) m[k] = L(es, en)
  return m
})
const entreAnaliticas = computed(() => sistemicas.filter((l) => l.fin && /^\d{4}-\d{2}-\d{2}$/.test(l.fin) && entreDos(l.fin))
  .map((l) => ({ txt: L(`fin de la ${l.id} el ${sinAnio(l.fin, 'es')}`, `end of ${l.id} on ${sinAnio(l.fin, 'en')}`), sello: l.sello })))
const notasCambio = computed(() => (transfusionEntre ? { hemoglobina: { txt: L('Entre las dos, una transfusión en urgencias el 9 sep.', 'In between, a transfusion in the emergency room on Sep 9.'), sello: c.ficha?.estado_actual?.sello } } : {}) as Record<string, { txt: string; sello?: string }>)
const conGrafico = PESTANAS.flatMap((p) => p.minis.map((m) => m[0]))
/* función de órganos y médula ósea: lo que mira un equipo de ensayo en el cribado, de la última analítica
   que trae cada prueba (oncologo-virtual). Solo el dato y su rango; el panel no dice si «pasa criterios».
   Hb y AST ya tienen tarjeta propia arriba. */
const FUNCION: [string, string, string][] = [['neutrofilos_abs', 'Neutrófilos', 'Neutrophils'], ['linfocitos_abs', 'Linfocitos', 'Lymphocytes'],
  ['plaquetas', 'Plaquetas', 'Platelets'], ['bilirrubina_total', 'Bilirrubina total', 'Total bilirubin'],
  ['creatinina', 'Creatinina', 'Creatinine'], ['albumina', 'Albúmina', 'Albumin']]
const funcion = computed(() => FUNCION.map(([k, es, en]) => { const a = an(k); const p = a?.puntos[a.puntos.length - 1]; return a && p ? { k, nombre: L(es, en), a, p } : null })
  .filter((x): x is NonNullable<typeof x> => !!x))
// lector de pantalla: «×» (se lee «por», no «equis») y el estado, que en pantalla va en la barra (voz-miriam)
const lecturaFuncion = (x: { nombre: string; a: Analito; p: Punto }) => {
  const est = x.p.fuera === 'alto' ? L('por encima del rango', 'above range') : x.p.fuera === 'bajo' ? L('por debajo del rango', 'below range') : x.p.fuera ? L('marcado en el informe', 'flagged on report') : L('dentro del rango', 'within range')
  return `${x.nombre}: ${valCaso(x.p, lang.value)} ${unidadTxt(x.a.unidad)}, ${est}. ${L('Ver su gráfico.', 'View chart.')}`
}
const fechaFuncion = computed(() => { const fs = new Set(funcion.value.map((x) => x.p.f)); return fs.size === 1 ? [...fs][0]! : null })
function irAPrueba(key: string, fecha: string) {
  const p = PESTANAS.find((x) => x.minis.some((m) => m[0] === key)); if (!p) return
  parar(); pestana.value = p.k; cursor.value = fecha
  // si la prueba cae en los plegados, se despliegan: saltar a un gráfico oculto no sirve
  nextTick(() => { plegadosAbiertos.value = minisPlegados.value.some((m) => m.a!.key === key); saltar('s-evo') })
}

const n = (v: number) => numCaso(v, lang.value)

/* ── La historia de tratamientos y el PET con Galio-68 (tanda 2, T2c, 24-oct-2026) ───────────────────────────────────
   Salieron de /ciencia, que queda solo con la lectura profesional, y viven aquí tal cual estaban (con las correcciones clínicas
   C5 y C6 aplicadas en science.yml). Siguen en content/<lang>/science.yml, no en caso.json: la dosis de la radioterapia sobre L3 y
   los días de UCI solo viven ahí. Cuando pasen a caso.json, estos dos bloques leerán de él y llevarán sello por cifra. */
import type { Collections, ScienceEnCollectionItem } from '@nuxt/content'
const { data: ciencia } = await useAsyncData(
  `datos-science-${locale.value}`,
  () => queryCollection(`science_${locale.value || 'en'}` as keyof Collections).first() as Promise<ScienceEnCollectionItem | null>,
  { watch: [locale] },
)
const tratamientos = computed(() => ciencia.value?.treatments ?? [])
const imagenGalio = computed(() => ciencia.value?.imaging ?? null)
</script>

<template>
  <div class="dt-raiz overflow-x-clip [--measure:58ch]" :style="estiloCab">
    <div class="dt-progreso" aria-hidden="true" />
    <ClientOnly>
      <DatosPelicula :abierta="peliAbierta" :eventos="eventos" :lineas="lineas" :series="seriesPeli" :contexto="contexto"
                     :desde="rangoPeli[0]" :hasta="rangoPeli[1]" :diagnostico="fechaDx" :hoy="hoy" :t="peliT"
                     :sello="c.analiticas.sello" :lang="lang" @cerrar="cerrarPeli" @ver="verDatosDesdePeli" @fecha="fechaPeli" />
    </ClientOnly>
    <section class="section-spacing !pt-8 sm:!pt-12" :aria-label="L('El caso en datos', 'The case in data')">
      <div class="section-wide">
        <PageHeader
          variante="pagina"
          :title="L('El caso en datos', 'The case in data')"
          :subtitle="L('La evolución clínica de Miriam de un vistazo, con la fuente de cada cifra.', 'Miriam’s clinical course at a glance, and where every number comes from.')"
        >
          <!-- La fecha, con la voz de Nota que usan las demás páginas (rediseño F3): la de caso.json, no la del build. -->
          <div class="mt-4 flex flex-wrap items-center gap-x-4">
            <ActualizadoEl :fecha="c.actualizado" />
            <a href="/datos/caso.json" download class="inline-flex items-center min-h-[44px] font-mono text-2xs uppercase tracking-[0.12em] text-miriam underline underline-offset-2">{{ L('Descargar los datos', 'Download the data') }}</a>
          </div>
        </PageHeader>
        <p class="dt-aviso">
          <Icon name="ph:info-fill" class="w-4 h-4 shrink-0" aria-hidden="true" />
          {{ L('Resumen de sus informes, como apoyo a la decisión. No es diagnóstico ni consejo médico. Cada cifra está cotejada con su informe original; solo se marca lo que no: inferido, lo dice Miriam o sin verificar.', 'A summary of her reports, as decision support. Not a diagnosis or medical advice. Every number is checked against its original report; only what isn’t gets a mark: inferred, per Miriam or unverified.') }}
        </p>

        <!-- 0 · el diagnóstico en una línea: sin esto, «Hoy» no tiene sujeto (oncologo-virtual). La anatomía
             patológica entera (marcadores neuroendocrinos, receptores, somatostatina) está en /ciencia (Miriam, 26-sep) -->
        <section v-if="dx" class="dt-dx" :aria-label="L('Diagnóstico', 'Diagnosis')">
          <p class="dt-dx__v">{{ dxCorto }}<template v-if="fechaDx">, {{ L('biopsia de', 'biopsy of') }} <span class="nums">{{ mesAnio(fechaDx, lang) }}</span></template> <DatosSello :s="dx.sello" :lang="lang" /></p>
          <NuxtLink :to="localePath('/ciencia')" class="dt-dx__link">{{ L('Perfil anatomopatológico y molecular en La\u00a0ciencia\u00a0→', 'Pathology and molecular profile on The science\u00a0page\u00a0→') }}</NuxtLink>
        </section>

        <!-- entrada a «El caso en el tiempo»: franja propia bajo el diagnóstico, botón secundario (contorno) para
             no competir con la lectura de «Hoy» (diseno, 10-oct-2026). No toca la cabecera ni «Hoy». -->
        <p class="dt-peli-arriba">
          <button type="button" class="dt-sonido" aria-haspopup="dialog" @click="abrirPeli">
            <Icon name="ph:play-circle-fill" class="w-4 h-4" aria-hidden="true" />
            {{ L('Ver el caso en el tiempo', 'See the case over time') }}
            <!-- miniatura del recorrido: las líneas de tratamiento a escala, del diagnóstico a hoy. Es un dibujo de
                 invitación, no un dato que se lea (sin cifras ni rótulos). Solo en cliente y con hueco reservado:
                 aparece dibujándose, sin parpadeo ni salto. Se dibuja en la primera visita; después sale ya hecha. -->
            <span class="dt-peli-mini" aria-hidden="true">
              <ClientOnly>
                <svg viewBox="0 0 96 12" width="96" height="12" :class="{ 'dt-peli-mini--viva': miniViva }">
                  <line x1="0" x2="96" y1="6" y2="6" class="dt-peli-mini__eje" />
                  <rect v-for="(b, i) in miniBandas" :key="b.id" :x="b.x" y="2" :width="b.w" height="8" rx="2" class="dt-peli-mini__linea" :style="{ animationDelay: `${200 + i * 140}ms` }" />
                  <circle cx="94" cy="6" r="2" class="dt-peli-mini__hoy" />
                </svg>
              </ClientOnly>
            </span>
          </button>
        </p>

        <!-- barra de secciones fija con la sección activa (scroll-spy): en el móvil, saltar sin perderse -->
        <nav class="dt-barra" :aria-label="L('Secciones', 'Sections')">
          <a v-for="[id, es, en] in SECCIONES" :key="id" :href="`#${id}`" class="dt-chip" @click="clicSalto($event, id)" :aria-current="activa === id ? 'true' : undefined"
             :ref="(el) => { if (el && activa === id) chipActivo = el as HTMLElement }">{{ L(es, en) }}</a>
        </nav>

        <!-- 1 · Hoy -->
        <section id="s-hoy" class="dt-sec" aria-labelledby="h-hoy">
          <h2 id="h-hoy" class="h2-seccion mb-3">{{ L('Hoy', 'Today') }}</h2>
          <ul class="dt-eleg" :style="{ '--n': nEleg }" :aria-label="L('Datos que suelen decidir un ensayo', 'Data that usually decide a trial')">
            <li v-if="ecog"><span class="dt-eleg__k">ECOG</span><span class="dt-eleg__v nums">{{ T(ecog.valor) }}</span><span class="dt-eleg__f">{{ fechaCorta(ecog.fecha, lang) }}</span><DatosSello :s="ecog.sello" :lang="lang" /></li>
            <li><span class="dt-eleg__k">{{ L('Líneas sistémicas', 'Systemic lines') }}</span><span class="dt-eleg__v nums">{{ nLineas }}</span><span class="dt-eleg__f">{{ sistemicas.filter((l) => rangoParcial(l.inicio)![0] <= hoyMs).map((l) => l.id).join(' · ') }}</span></li>
            <li v-if="nunca" class="dt-eleg--ancha"><span class="dt-eleg__k">{{ L('Nunca ha recibido', 'Never received') }}</span><span class="dt-eleg__lista">{{ (nunca.valor as Texto[]).map((x) => T(x).split(' (')[0]).join(' · ') }}</span><DatosSello :s="nunca.sello" :lang="lang" /></li>
            <li v-if="snc" class="dt-eleg--ancha dt-eleg--snc"><span class="dt-eleg__k">{{ L('Sistema nervioso central', 'Central nervous system') }}</span><span class="dt-eleg__lista">{{ sncTxt }}</span><DatosSello :s="snc.sello" :lang="lang" /></li>
          </ul>
          <!-- dónde hay enfermedad: el sujeto de «Hoy» (oncologo-virtual); SNC ya va en la fila de arriba -->
          <ul v-if="sitiosCortos.length" class="dt-sitios" :aria-label="L('Dónde hay enfermedad', 'Disease sites')">
            <li v-for="(x, i) in sitiosCortos" :key="i"><strong v-if="x.k">{{ x.k }}</strong>{{ x.k ? ': ' : '' }}{{ x.v }} <DatosSello :s="x.sello" :lang="lang" /></li>
          </ul>
          <div class="dt-cifras">
            <a href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo')" :aria-label="L('Ver la línea de tiempo de tratamientos', 'See the treatment timeline')">
            <DatosCifraClave :etiqueta="L('Tratamiento', 'Treatment')" :valor="cifraTrat.valor" :detalle="cifraTrat.detalle"
                             :fecha="cifraTrat.fecha" :sello="cifraTrat.sello" :franja="franja90"
                             :nota="proxima ? L('En TROPION-Breast06 (VHIO): pruebas previas a la primera dosis.', 'In TROPION-Breast06 (VHIO): tests before the first dose.') : ''" :nota-sello="cifraTrat.notaSello" :lang="lang" />
            </a>
            <a v-if="pCa" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'marcadores' })">
            <DatosCifraClave etiqueta="CA 15-3" :valor="valCaso(pCa, lang)" :unidad="unidadTxt(ca!.unidad)" :fuera="pCa.fuera"
                             :detalle="xlsn(pCa) ? L(`${r1(xlsn(pCa)!)} veces el límite normal`, `${r1(xlsn(pCa)!)} times the upper limit`) : ''"
                             :fecha="fechaCorta(pCa.f, lang)" sello="extraido" :serie="mini12(ca).serie" :formas="mini12(ca).formas" :bandas="mini12(ca).bandas" :supuestas="mini12(ca).supuestas" :previo="previoTxt(ca)" :lang="lang" />
            </a>
            <a v-if="pHb" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'sangre' })">
            <DatosCifraClave :etiqueta="L('Hemoglobina', 'Hemoglobin')" :valor="n(pHb.v)" :unidad="unidadTxt(hb!.unidad)" :fuera="pHb.fuera"
                             :fecha="fechaCorta(pHb.f, lang)" sello="extraido" :serie="mini12(hb).serie" :formas="mini12(hb).formas" :bandas="mini12(hb).bandas" :supuestas="mini12(hb).supuestas" :previo="previoTxt(hb)"
                             :nota="transfusionEntre ? L('Entre las dos, una transfusión en urgencias el 9 sep.', 'In between, a transfusion in the emergency room on Sep 9.') : ''"
                             :nota-sello="c.ficha?.estado_actual?.sello" :lang="lang" />
            </a>
            <a v-if="pAst" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'higado' })">
            <DatosCifraClave :etiqueta="L('Hígado (AST)', 'Liver (AST)')" :valor="`${r1(xlsn(pAst) ?? 0)}×`" :unidad="L('límite normal', 'upper limit')"
                             :fuera="pAst.fuera" :detalle="`AST ${n(pAst.v)} · ALT ${pAlt ? n(pAlt.v) : '—'} ${unidadTxt(ast!.unidad)}`"
                             :fecha="fechaCorta(pAst.f, lang)" sello="extraido" :serie="mini12(ast, true).serie" :formas="mini12(ast, true).formas" :bandas="mini12(ast, true).bandas" :supuestas="mini12(ast, true).supuestas" :previo="previoTxt(ast, true)"
                             :nota="pAst.ref_de === 'banda' ? L('Límite: el habitual del laboratorio; este informe no lo trae.', 'Limit: the lab’s usual one; this report does not print it.') : ''" :lang="lang" />
            </a>
            <!-- lo que más cambió entre las dos últimas analíticas; al tocarlo, la hoja con todas -->
            <DatosQueCambio ref="queCambio" :grupos="grupos" :nombres="nombresCortos" :entre="entreAnaliticas" :notas="notasCambio"
                            :con-grafico="conGrafico" :lang="lang" @ir="irAPrueba" />
          </div>
          <p class="dt-pie">{{ L('Minilíneas: hasta los últimos 12 valores. En gris, el rango normal de cada informe; rayado, el habitual del laboratorio si el informe no lo trae. ▲▼ fuera de rango; ◆ marcado en el informe.', 'Sparklines: up to the last 12 values. In gray, each report’s normal range; hatched, the lab’s usual one when the report prints none. ▲▼ out of range; ◆ flagged on report.') }}</p>
          <section v-if="funcion.length" class="dt-funcion" aria-labelledby="h-funcion">
            <h3 id="h-funcion" class="dt-funcion__t">{{ L('Función de órganos y médula ósea', 'Organ and bone marrow function') }}<template v-if="fechaFuncion"> · <span class="nums">{{ fechaCorta(fechaFuncion, lang) }}</span></template> <DatosSello s="extraido" :lang="lang" /></h3>
            <ul class="dt-funcion__lista">
              <li v-for="x in funcion" :key="x.k">
                <button type="button" class="dt-funcion__item" @click="irAPrueba(x.k, x.p.f)"
                        :aria-label="lecturaFuncion(x)">
                  <span class="dt-funcion__n">{{ x.nombre }}</span>
                  <span class="dt-funcion__v nums"><span v-if="x.p.fuera" class="dt-funcion__f" aria-hidden="true">{{ x.p.fuera === 'bajo' ? '▼' : x.p.fuera === 'alto' ? '▲' : '◆' }}</span>{{ valCaso(x.p, lang) }} <span class="dt-funcion__u">{{ unidadTxt(x.a.unidad) }}</span></span>
                  <DatosRangoBarra :p="x.p" :lang="lang" />
                  <span v-if="!fechaFuncion" class="dt-funcion__d nums">{{ fechaCorta(x.p.f, lang) }}</span>
                </button>
              </li>
            </ul>
          </section>
        </section>

        <!-- 2 · Qué buscamos: la petición a quien puede mover el caso. Antes colgaba al final de «Tejido» (y plegada a
             partir de la tercera). Es la palanca más directa de la web hacia NED, y el ancla que comparten /caso (el
             enlace que se reenvía a médicos), la home y /ciencia (rediseño F1, 23-oct-2026). Las 5 peticiones que ya
             eran públicas, en un orden de prioridad PROVISIONAL (utils/peticiones.ts); sin plegar: el que llega aquí
             por el ancla viene a leerlas. -->
        <section v-if="hayPeticiones" id="que-buscamos" class="dt-sec" aria-labelledby="h-busca">
          <h2 id="h-busca" class="h2-seccion mb-3">{{ L('Qué buscamos', 'What we’re looking for') }}</h2>
          <QueBuscamos :fuente="seBusca" />
        </section>

        <!-- 3 · Tejido: decide el acceso a la vacuna (ruta a NED), por eso antes que Evolución y que la carga tumoral -->
        <section id="s-tejido" class="dt-sec" aria-labelledby="h-tejido">
          <h2 id="h-tejido" class="h2-seccion mb-3">{{ L('Tejido y muestras', 'Tissue and samples') }}</h2>
          <p v-if="sinFresco" class="dt-resumen-tejido">
            <strong>{{ L('Todo el material disponible está en parafina.', 'All available material is in paraffin.') }}</strong>
            {{ L('No hay tejido fresco, congelado ni PBMC.', 'There is no fresh or frozen tissue and no PBMC.') }}
            <DatosSello :s="sinFresco.sello" :lang="lang" />
          </p>
          <div class="dt-tarjetas">
            <article v-for="(m, i) in material.slice(0, 3)" :key="i" class="dt-tarjeta">
              <p class="dt-tarjeta__t">{{ tituloMuestra(m) }}</p>
              <p v-if="detalleMuestra(m)" class="dt-tarjeta__det">{{ detalleMuestra(m) }}</p>
              <p class="dt-tarjeta__l"><span>{{ L('Dónde', 'Where') }}</span> {{ T(m.donde) }} · <span>{{ L('Estado', 'Status') }}</span> {{ T(m.estado) }}</p>
              <p class="dt-tarjeta__pie"><span class="nums">{{ m.fecha }}</span> <DatosSello :s="m.sello" :lang="lang" /></p>
            </article>
            <details v-if="material.length > 3" class="dt-det dt-tarjeta--ancha">
              <summary>{{ material.length === 4 ? L('1 muestra más', '1 more sample') : L(`Otras ${material.length - 3} muestras`, `${material.length - 3} more samples`) }}</summary>
              <div class="dt-tarjetas">
                <article v-for="(m, i) in material.slice(3)" :key="i" class="dt-tarjeta">
                  <p class="dt-tarjeta__t">{{ tituloMuestra(m) }}</p>
              <p v-if="detalleMuestra(m)" class="dt-tarjeta__det">{{ detalleMuestra(m) }}</p>
                  <p class="dt-tarjeta__l"><span>{{ L('Dónde', 'Where') }}</span> {{ T(m.donde) }} · <span>{{ L('Estado', 'Status') }}</span> {{ T(m.estado) }}</p>
                  <p class="dt-tarjeta__pie"><span class="nums">{{ m.fecha }}</span> <DatosSello :s="m.sello" :lang="lang" /></p>
                </article>
              </div>
            </details>
          </div>
        </section>

        <!-- 4 · Carga tumoral: lo segundo que busca un clínico (RECIST y PET de cuerpo entero, por eso no «en el hígado»); antes en el 5.º pantallazo -->
        <section v-if="(em.recist ?? []).length" id="s-higado" class="dt-sec" aria-labelledby="h-carga">
          <h2 id="h-carga" class="h2-seccion mb-3">{{ L('Carga tumoral', 'Tumor burden') }}</h2>
          <!-- T3-LOTE2 (A24): texto + pieza (regla de retícula 1). La figura (la regla, el globo y su resumen) a la izquierda y las notas de la medida y el último
               PET a la derecha, desde `lg`; debajo, la pila de siempre. El dibujo mide su propio ancho (`useAncho`), así que en media fila se redibuja sin encoger el texto. -->
          <div class="rejilla-par dt-carga-par">
          <DatosCargaTumoral :recist="em.recist" :volumen="em.volumen ?? []" :lang="lang" />
            <div>
            <p class="dt-pie">{{ L('RECIST: informe del radiólogo', 'RECIST: radiologist’s report') }} <DatosSello :s="em.recist[0].sello" :lang="lang" /> · {{ L('Volumen: modelo de segmentación sobre los mismos TC, sin validar por radiología.', 'Volume: segmentation model on the same CT scans, not validated by radiology.') }}</p>
            <div v-if="pets.length" class="dt-pet">
              <p class="dt-pet__k">{{ L('PET más reciente', 'Latest PET') }} · <span class="nums">{{ fechaCorta(pets[0].fecha, lang) }}</span> <DatosSello :s="pets[0].sello" :lang="lang" /></p>
              <p class="dt-pet__v">{{ T(pets[0].resumen) }}</p>
              <details v-if="pets.length > 1" class="dt-det">
                <summary>{{ pets.length === 2 ? L('1 PET anterior', '1 earlier PET scan') : L(`${pets.length - 1} PET anteriores`, `${pets.length - 1} earlier PET scans`) }}</summary>
                <ul class="dt-busca"><li v-for="p in pets.slice(1)" :key="p.fecha"><span class="nums">{{ fechaCorta(p.fecha, lang) }}</span> · {{ T(p.resumen) }} <DatosSello :s="p.sello" :lang="lang" /></li></ul>
              </details>
            </div>
            </div>
          </div>
          <details class="dt-det">
            <summary>{{ L('Lesión a lesión', 'Lesion by lesion') }}</summary>
            <!-- tabindex + región con nombre: con el scroll horizontal, quien va con teclado tiene que poder entrar a desplazarla (axe scrollable-region-focusable, WCAG 2.1.1) -->
            <div class="dt-tabla-wrap" tabindex="0" role="region" :aria-label="L('Tabla lesión a lesión', 'Lesion-by-lesion table')">
              <table class="data-table dt-compacta">
                <thead><tr><th>{{ L('Lesión', 'Lesion') }}</th><th>{{ L('Fecha', 'Date') }}</th><th>{{ L('Diám. mm', 'Diam. mm') }}</th><th>{{ L('Vol. ml', 'Vol. ml') }}</th><th>SUVmax</th></tr></thead>
                <tbody>
                  <template v-for="les in em.lesiones ?? []" :key="T(les.id)">
                    <tr v-for="(e, j) in les.estudios" :key="j">
                      <td v-if="j === 0" :rowspan="les.estudios.length" class="col-marker">{{ T(les.id) }}</td>
                      <td class="nums whitespace-nowrap">{{ e.fecha }}</td>
                      <td class="nums">{{ e.diametro_mm != null ? n(e.diametro_mm) : '—' }}</td>
                      <td class="nums">{{ e.volumen_ml != null ? n(e.volumen_ml) : '—' }}</td>
                      <td class="nums">{{ e.suvmax != null ? n(e.suvmax) : '—' }}</td>
                    </tr>
                  </template>
                </tbody>
              </table>
            </div>
            <p class="dt-pie">{{ L('En 3D, con las medidas del radiólogo:', 'In 3D, with the radiologist’s measurements:') }} <NuxtLink :to="localePath('/lesiones')" class="dt-link">{{ L('mama, hígado y hueso', 'breast, liver and bone') }}</NuxtLink></p>
          </details>
        </section>

        <!-- 5 · Evolución: línea de tiempo + analíticas con la misma ventana (la profundidad, no la entrada) -->
        <section id="s-evo" class="dt-sec" aria-labelledby="h-evo">
          <h2 id="h-evo" class="h2-seccion mb-3">{{ L('Evolución', 'Clinical course') }}</h2>
          <div class="dt-controles">
            <div class="dt-vistas" role="group" :aria-label="L('Ventana de tiempo', 'Time window')">
              <button v-for="[k, es, en] in VENTANAS" :key="k" type="button" class="dt-vista" :aria-pressed="ventana === k" @click="parar(); ventana = k">{{ L(es, en) }}</button>
            </div>
          </div>
          <!-- durante la reproducción (se lanza desde la vitrina), el reloj y su pausa, aquí junto a los gráficos -->
          <div v-if="cabezal != null" class="dt-reloj-fila">
            <p class="dt-reloj nums" aria-live="off">{{ fechaCorta(new Date(cabezal).toISOString().slice(0, 10), lang) }}</p>
            <button type="button" class="dt-play" :aria-pressed="reproduciendo" @click="reproducir">
              <Icon :name="reproduciendo ? 'ph:pause-fill' : 'ph:play-fill'" class="w-4 h-4" aria-hidden="true" />
              {{ reproduciendo ? L('Pausa', 'Pause') : L('Seguir', 'Resume') }}
            </button>
            <button type="button" class="dt-sonido" @click="parar()">{{ L('Parar', 'Stop') }}</button>
          </div>
          <DatosLineaTiempo :eventos="eventos" :lineas="lineas" :desde="rango[0]" :hasta="rango[1]" :hoy="hoy" :lang="lang" :cabezal="cabezal" :etapa="etapaSel" @etapa="etapaSel = $event" />

          <h3 class="dt-h3">{{ L('Analíticas', 'Labs') }}</h3>
          <p class="dt-nota">{{ L('Mismo eje que la línea de arriba. ▲▼ fuera de rango; ◆ marcado en el informe sin salirse del rango; 1× es el límite normal. Toca un gráfico y verás esa fecha en todos.',
                                  'Same axis as the timeline above. ▲▼ out of range; ◆ flagged on the report without leaving the range; 1× is the upper limit of normal. Tap a chart to see that date on all of them.') }}</p>
          <div class="dt-pestanas" role="group" :aria-label="L('Grupo de pruebas', 'Test group')">
            <button v-for="p in PESTANAS" :key="p.k" type="button" class="dt-pestana" :aria-pressed="pestana === p.k" aria-controls="dt-minis" @click="irPestana(p.k)"><span v-if="pestana === p.k" class="dt-pastilla" aria-hidden="true" /><span class="dt-pestana__txt">{{ L(p.es, p.en) }}</span></button>
          </div>
          <div class="dt-vista-analiticas">
          <!-- hígado: cinta de calor (forma nueva); los cinco gráficos, a un toque -->
          <template v-if="pestana === 'higado'">
            <DatosCintaHigado :filas="minis.map((m) => ({ a: m.a!, nombre: m.nombre.split(' (')[0].replace('Fosfatasa alcalina', 'FA').replace('Alkaline phosphatase', 'ALP').replace('Bilirrubina total', 'Bili').replace('Total bilirubin', 'Bili').replace('Bilirrubina directa', 'Bili D').replace('Direct bilirubin', 'D-bili') }))"
                              :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                              @cursor="parar(); cursor = $event" />
            <details class="dt-det">
              <summary>{{ L('Cada prueba en su gráfico', 'Each test on its own chart') }}</summary>
              <div class="dt-minis" :class="{ 'dt-minis--tres': tres(minis.length) }">
                <DatosMiniSerie v-for="m in minis" :key="m.a!.key" :a="m.a!" :nombre="m.nombre" :modo="m.modo" :sin-banda="m.sinBanda"
                                :resalta="etapaSel" :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                                @cursor="parar(); cursor = $event" />
              </div>
            </details>
          </template>
          <template v-else>
          <div id="dt-minis" class="dt-minis" :class="{ 'dt-minis--tres': tres(minisVista.length) }" aria-live="polite">
            <DatosMiniSerie v-for="m in minisVista" :key="m.a!.key" :a="m.a!" :nombre="m.nombre" :modo="m.modo" :sin-banda="m.sinBanda"
                            :resalta="etapaSel" :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                            @cursor="parar(); cursor = $event" />
          </div>
          <details v-if="minisPlegados.length" :key="pestana" class="dt-det" :open="plegadosAbiertos" @toggle="plegadosAbiertos = ($event.target as HTMLDetailsElement).open">
            <summary>{{ L(`${minisPlegados.length} pruebas más: ${minisPlegados.map((m) => m.nombre).join(', ')}`, `${minisPlegados.length} more tests: ${minisPlegados.map((m) => m.nombre).join(', ')}`) }}</summary>
            <div class="dt-minis" :class="{ 'dt-minis--tres': tres(minisPlegados.length) }">
              <DatosMiniSerie v-for="m in minisPlegados" :key="m.a!.key" :a="m.a!" :nombre="m.nombre" :modo="m.modo" :sin-banda="m.sinBanda"
                              :resalta="etapaSel" :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                              @cursor="parar(); cursor = $event" />
            </div>
          </details>
          </template>
          <!-- lo medido una o dos veces: tabla, no línea (con un año de ventana saldría vacío) -->
          <div v-if="pocasVeces.length" class="dt-pocas">
            <p class="dt-pocas__t">{{ L('Medidas una o dos veces', 'Measured once or twice') }}</p>
            <div class="dt-tabla-wrap" tabindex="0" role="region" :aria-label="L('Tabla de pruebas medidas una o dos veces', 'Table of tests measured once or twice')">
              <table class="data-table dt-compacta">
                <thead><tr><th>{{ L('Prueba', 'Test') }}</th><th>{{ L('Fecha', 'Date') }}</th><th>{{ L('Valor', 'Value') }}</th><th>{{ L('Rango del informe', 'Report range') }}</th></tr></thead>
                <tbody>
                  <template v-for="m in pocasVeces" :key="m.a!.key">
                    <tr v-for="(p, j) in m.a!.puntos" :key="p.f">
                      <td v-if="j === 0" :rowspan="m.a!.puntos.length">{{ m.nombre }}</td>
                      <td class="nums whitespace-nowrap">{{ fechaCorta(p.f, lang) }}</td>
                      <td class="nums whitespace-nowrap" :class="{ 'dt-pocas__fuera': p.fuera }">{{ valCaso(p, lang) }} {{ unidadTxt(m.a!.unidad) }}{{ p.fuera === 'bajo' ? ' ▼' : p.fuera === 'alto' ? ' ▲' : p.fuera ? ' ◆' : '' }}</td>
                      <td class="nums whitespace-nowrap">{{ p.hi != null ? (p.lo ? `${n(p.lo)}–${n(p.hi)}` : `< ${n(p.hi)}`) : '—' }}{{ p.ref_de === 'banda' && p.hi != null ? ' *' : '' }}<template v-if="p.ref_fase"> ({{ T(p.ref_fase) }})</template></td>
                    </tr>
                  </template>
                </tbody>
              </table>
            </div>
            <p v-if="pocasVeces.some((m) => m.a!.key === 'cga')" class="dt-pie">{{ L('El informe de MD Anderson advierte que la cromogranina A no es un marcador tumoral específico: la elevan también otras enfermedades y algunos fármacos.', 'The MD Anderson report notes that chromogranin A is not a specific tumor marker: other conditions and some drugs also raise it.') }}</p>
            <p v-if="pocasVeces.some((m) => m.a!.puntos.some((p) => p.ref_de === 'banda' && p.hi != null))" class="dt-pie">{{ L('* El informe no trae rango: el habitual del laboratorio.', '* The report prints no range: the lab’s usual one.') }}</p>
          </div>
          <p v-if="pestana === 'hormonas'" class="dt-pie">{{ L('TSH y T4 libre, en veces el límite de su informe (el laboratorio cambió de rango en junio de 2024). FSH y estradiol, sin banda: desde junio de 2024 el informe de Murcia no imprime rango, y el de MD Anderson imprime uno por fase; aquí va el de fase folicular, el primero que lista. El signo < marca un valor por debajo del límite que mide el laboratorio.', 'TSH and free T4, in times the upper limit of each report (the lab changed its range in June 2024). FSH and estradiol, without a band: since June 2024 the Murcia report prints no range, and the MD Anderson report prints one per phase; shown here is the follicular one, the first it lists. The < sign marks a value below the limit the lab can measure.') }}</p>
          </div>
          <p class="dt-pie"><DatosSello :s="c.analiticas.sello" :lang="lang" /> {{ L('Cómo se leen y fechan: en «Fuentes y método».', 'How they are read and dated: under “Sources and method”.') }}</p>
        </section>

        <!-- 5 bis · Historia de tratamientos y PET con Galio-68: dos plegables que salieron de /ciencia (T2c). Sin H2 ni chip nuevo (la barra
             de secciones sigue en seis): son parte de «Evolución». Orden fijo: s-evo → s-historia → s-pet → reservorio. -->
        <section v-if="tratamientos.length || imagenGalio" class="dt-sec" :aria-label="L('Historia de tratamientos e imagen funcional', 'Treatment history and functional imaging')">
          <details v-if="tratamientos.length" id="s-historia" class="dt-det">
            <summary>{{ $t('ciencia.treatment_history') }}</summary>
            <p class="dt-nota">{{ L(
              'Cada línea de tratamiento ha controlado la enfermedad durante un tiempo antes de que el tumor escape. Es un patrón compatible con atacar solo el eje hormonal y dejar fuera el componente neuroendocrino; la metástasis hepática de 2026, con RE 0 % y marcadores neuroendocrinos positivos, encaja con esa lectura, pero no la demuestra.',
              'Each treatment line has held the disease for a while before the tumour escaped. The pattern is compatible with targeting only the hormonal axis and leaving out the neuroendocrine component; the 2026 liver metastasis, ER 0% with positive neuroendocrine markers, fits that reading but does not prove it.') }}</p>
            <ol class="dt-hist">
              <li v-for="tx in tratamientos" :key="tx.line" class="dt-hist__item">
                <span class="dt-hist__linea" :class="{ 'dt-hist__linea--activa': tx.active }">{{ tx.line }}</span>
                <div class="dt-hist__texto">
                  <p class="dt-hist__reg">
                    <span>{{ tx.regimen }}</span>
                    <span :class="['status-badge', tx.active ? 'status-badge--curso' : 'status-badge--hecho']">{{ tx.badge || (tx.active ? L('Activo', 'Active') : L('Completado', 'Completed')) }}</span>
                  </p>
                  <p class="dt-hist__res">{{ tx.outcome }}</p>
                </div>
              </li>
            </ol>
            <p class="dt-nota">{{ L('Texto de la historia clínica, pasado aquí desde La ciencia sin cambios. Todavía no está en los datos de arriba, así que sus cifras no llevan sello por separado.', 'Clinical-history text, moved here from The science page unchanged. It is not yet in the data above, so its figures carry no separate seal.') }}</p>
          </details>

          <details v-if="imagenGalio" id="s-pet" class="dt-det">
            <summary>{{ imagenGalio.title }} · {{ imagenGalio.date }}</summary>
            <i18n-t keypath="ciencia.imaging_intro" tag="p" class="dt-nota">
              <template #sstr>SSTR+</template>
              <template #prrt>PRRT</template>
            </i18n-t>
            <p class="dt-nota">{{ $t('ciencia.imaging_what') }}</p>
            <blockquote v-if="imagenGalio.quote" class="dt-cita">«{{ imagenGalio.quote }}»</blockquote>
            <p class="dt-hist__res"><span class="font-semibold">{{ $t('ciencia.meaning_label') }}:</span> {{ imagenGalio.meaning }}</p>
            <p v-if="imagenGalio.caveat" class="dt-nota">{{ imagenGalio.caveat }}</p>
          </details>
        </section>

        <!-- 6 · Las herramientas y el reservorio: solo enlaces (tanda 2 del rediseño, T2a, 24-oct-2026). F4 (23-oct) había plegado aquí
             el índice /herramientas (franja #visores) y la página /reservorio (bloque plegado #reservorio, sin 3D) con sendos
             redirects; Miriam decidió el 24-oct que las dos vuelven a ser páginas, así que esta página ya no las repite: una fila con
             «Todas las herramientas» y otra con el reservorio. #reservorio se conserva como ancla (enlaces de fuera que ya existían). -->
        <section class="dt-sec" :aria-label="$t('nav.all_tools')">
          <p class="dt-nota">
            <NuxtLink :to="localePath('herramientas')" class="link-action group">
              {{ $t('nav.all_tools') }}
              <Icon name="ph:arrow-right" class="w-4 h-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </NuxtLink>
          </p>
        </section>
        <section id="reservorio" class="dt-sec" aria-labelledby="h-reservorio">
          <h2 id="h-reservorio" class="h2-seccion mb-3">{{ L('Reservorio venoso', 'Venous port') }}</h2>
          <p class="dt-nota">
            <NuxtLink :to="localePath('reservorio')" class="link-action group">
              {{ L('El reservorio: qué es y por qué se cambió', 'The port: what it is and why it was replaced') }}
              <Icon name="ph:arrow-right" class="w-4 h-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </NuxtLink>
          </p>
        </section>

        <!-- 6 · vitrina: lo más visual y menos accionable de un vistazo, al final (Miriam, 25-sep); un solo
             bloque con fondo propio, para que se lea como escaparate y no como piezas sueltas (diseno) -->
        <div class="dt-vitrina">
        <section id="s-vitrina" class="dt-sec" aria-labelledby="h-vitrina">
          <h2 id="h-vitrina" class="h2-seccion mb-3">{{ L('El caso, visto de otra forma', 'The case, seen another way') }}</h2>
          <p class="dt-nota">{{ L('Los mismos datos de arriba, dibujados para verlos de un golpe. Pulsa un punto o un día para leerlo; desde ahí puedes ir a esa fecha.', 'The same data as above, drawn to be seen at a glance. Click or tap a dot or a day to read it; from there you can jump to that date.') }}</p>
          <DatosCielo :grupos="grupos" :contexto="contexto" :hoy="hoy" :lang="lang" :nombres="nombresCortos" @fecha="irAFecha" />

        </section>
        <section v-if="fechaDx" id="s-dias" class="dt-sec" aria-labelledby="h-dias">
          <h2 id="h-dias" class="h2-seccion mb-3">{{ L('Cada día desde el diagnóstico', 'Every day since diagnosis') }}</h2>
          <DatosDias :lineas="lineas" :eventos="eventos" :grupos="grupos" :tacs="(em.recist ?? []).map((r: any) => r.fecha)" :diagnostico="fechaDx" :hoy="hoy" :lang="lang" @fecha="irAFecha" />
        </section>

        <section id="s-peli" class="dt-sec" aria-labelledby="h-peli">
          <h3 id="h-peli" class="dt-h3">{{ L('El caso en el tiempo', 'The case over time') }}</h3>
          <p class="dt-nota">{{ L('Del diagnóstico a hoy, a pantalla completa. Dale a reproducir, páralo o arrastra la línea de tiempo.', 'From diagnosis to today, full screen. Press play, pause, or drag the timeline.') }}</p>
          <div class="dt-controles">
            <button type="button" class="dt-play" aria-haspopup="dialog" @click="abrirPeli">
              <Icon name="ph:film-strip-fill" class="w-4 h-4" aria-hidden="true" />
              {{ L('Ver el caso en el tiempo', 'See the case over time') }}
            </button>
          </div>
        </section>
        <section class="dt-sec" :aria-label="L('La evolución, en movimiento', 'The course, in motion')">
          <h3 class="dt-h3">{{ L('La evolución, en movimiento', 'The course, in motion') }}</h3>
          <p class="dt-nota">{{ L('Un cabezal recorre del diagnóstico a hoy y los gráficos de «Evolución» se dibujan a su paso.', 'A playhead runs from diagnosis to today and the charts in “Clinical course” draw as it passes.') }}</p>
          <div class="dt-controles">
            <button type="button" class="dt-play" :aria-pressed="reproduciendo" @click="reproducirDesdeVitrina">
              <Icon :name="reproduciendo ? 'ph:pause-fill' : 'ph:play-fill'" class="w-4 h-4" aria-hidden="true" />
              {{ reproduciendo ? L('Pausa', 'Pause') : cabezal != null ? L('Seguir', 'Resume') : L('Reproducir la evolución', 'Play the course') }}
            </button>
            <button type="button" class="dt-sonido" :aria-pressed="sonido.activo.value" @click="sonido.alternar()">
              <Icon :name="sonido.activo.value ? 'ph:speaker-high-fill' : 'ph:speaker-slash'" class="w-4 h-4" aria-hidden="true" />
              {{ sonido.activo.value ? L('Con sonido', 'Sound on') : L('Escuchar el CA 15-3', 'Hear CA 15-3') }}
            </button>
          </div>
          <p v-if="sonido.activo.value" class="dt-nota">{{ L('Al reproducir, cada valor de CA 15-3 suena: más agudo cuantas más veces supera el límite normal; timbre más brillante si está fuera de rango; golpe grave en cada progresión.', 'While playing, each CA 15-3 value sounds: higher the more times it exceeds the upper limit; brighter timbre when out of range; a low thud at each progression.') }}</p>
        </section>
        </div>

        <!-- 7 · lo demás, plegado -->
        <section class="dt-sec dt-plegados" :aria-label="L('Más detalle', 'More detail')">
          <p class="dt-molecular">
            {{ L('El diagnóstico completo, los receptores, la historia de tratamientos y el perfil molecular los tienes en', 'You’ll find the full diagnosis, receptors, treatment history and molecular profile on') }}
            <NuxtLink :to="localePath('/ciencia')" class="dt-link">{{ L('La ciencia', 'The science page') }}</NuxtLink>.
          </p>
          <details class="dt-det">
            <summary>{{ L('Fuentes y método', 'Sources and method') }}</summary>
            <p class="dt-nota">{{ L('Generamos esta página a partir de un perfil que revisamos a mano sobre los informes de Miriam, de las analíticas leídas de sus informes de laboratorio y de la cronología de esta web. Si un dato no tiene fuente, no lo publicamos. Sellos: verificado (cotejado con el informe original), extraído del informe (lectura automática), inferido, lo dice Miriam (sin documento detrás) o sin verificar.',
                                   'We build this page from a profile we review by hand against Miriam’s reports, from lab values read off her lab reports and from this site’s timeline. If something has no source, we don’t publish it. Labels: verified (checked against the original report), extracted from report (read automatically), inferred, per Miriam (no document behind it) or unverified.') }}</p>
            <p class="dt-nota">{{ T(c.analiticas.fuente) }}</p>
            <ul class="dt-lista dt-nota"><li v-for="(f, k) in fuentes" :key="k">{{ T(f.publico) }}</li></ul>
          </details>
        </section>
      </div>
    </section>
  </div>
</template>

<style scoped>
.dt-aviso { display: flex; gap: 8px; align-items: flex-start; font: 500 13.5px/1.45 var(--font-body); color: var(--color-text);
  background: var(--color-bg-card); border-radius: 12px; padding: 10px 12px; margin: 0 0 8px; max-width: var(--measure); }
.dt-progreso { display: none; }
/* barra de progreso de lectura (animation-timeline: scroll()); sin soporte, no aparece */
@supports (animation-timeline: scroll()) {
  .dt-progreso { display: block; position: fixed; left: 0; right: 0; top: 0; height: 3px; z-index: 60;
    background: var(--color-miriam); transform-origin: 0 50%; animation: dt-avanza linear both; animation-timeline: scroll(root); }
  @keyframes dt-avanza { from { transform: scaleX(0); } to { transform: scaleX(1); } }
}
/* alto de la cabecera fija: valor de reserva (medido: «lo último» + nav) hasta que la página lo mide y lo pone en línea */
.dt-raiz { --dt-cab: 103px; }
@media (min-width: 640px) { .dt-raiz { --dt-cab: 111px; } }
.dt-barra { position: sticky; top: var(--dt-cab); z-index: 40; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
  margin: 16px -16px 0; padding: 8px 16px; background: rgb(var(--color-bg-rgb) / 0.92); backdrop-filter: saturate(1.4) blur(8px);
  border-bottom: 1px solid rgb(var(--color-text-rgb) / 0.08); }
/* Desenfoque funcional (barra fija sobre los gráficos): quien reduce transparencia la ve opaca. */
@media (prefers-reduced-transparency: reduce) { .dt-barra { background: rgb(var(--color-bg-rgb)); backdrop-filter: none; } }
.dt-barra::-webkit-scrollbar { display: none; }
@media (min-width: 640px) { .dt-barra { margin: 16px 0 0; padding: 8px 0; } }
.dt-chip { flex: none; display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 999px; white-space: nowrap;
  font: 600 13px var(--font-body); color: var(--color-text-soft); border: 1px solid rgb(var(--color-text-rgb) / 0.12);
  transition: background var(--dur-micro), color var(--dur-micro), border-color var(--dur-micro); }
.dt-chip[aria-current='true'] { background: var(--color-text); color: var(--color-bg); border-color: var(--color-text); }
.dt-chip:focus-visible { outline: 2px solid var(--color-miriam); outline-offset: 2px; }
.dt-cifra-link { display: block; border-radius: 14px; color: inherit; text-decoration: none; transition: transform var(--dur-micro) var(--curva-salida); }
.dt-cifra-link:active { transform: scale(0.98); }
.dt-cifra-link:focus-visible { outline: 2px solid var(--color-miriam); outline-offset: 3px; }
.dt-cifra-link > * { height: 100%; }
.dt-sec { padding-top: 32px; scroll-margin-top: calc(var(--dt-cab) + 61px); } /* 61 = alto de la barra de secciones */
/* Sin entrada al hacer scroll (26-sep-2026): las secciones se leen, no se animan al pasar (skill
   `movimiento-movil`). Antes había un `animation-timeline: view()` que deslizaba cada sección. */
.dt-h3 { font: 700 17px/1.3 var(--font-body); color: var(--color-text); margin: 26px 0 6px; }
.dt-nota { font: 400 13px/1.5 var(--font-body); color: var(--color-text-soft); margin: 0 0 10px; max-width: var(--measure); }
.dt-pie { font: 400 var(--texto-xs)/1.5 var(--font-body); color: var(--color-text-soft); margin: 10px 0 0; max-width: var(--measure); }
.dt-link { color: var(--color-miriam); text-decoration: underline; text-underline-offset: 2px; }
.dt-eleg { list-style: none; margin: 0 0 12px; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
@media (min-width: 900px) { .dt-eleg { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.dt-eleg li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; padding: 10px 12px; border-radius: 12px; border: 1px solid rgb(var(--color-text-rgb) / 0.1); background: var(--color-bg); min-width: 0; }
.dt-eleg--ancha { grid-column: span 2; }
@media (min-width: 900px) { .dt-eleg--ancha { grid-column: span 1; } }
.dt-eleg__k { width: 100%; font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); }
.dt-eleg__v { font: 700 22px/1.1 var(--font-display); color: var(--color-text); }
.dt-eleg__f { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-eleg__lista { font: 500 13px/1.35 var(--font-body); color: var(--color-text); }
/* T3-LOTE2 (A24), desde `lg`: la fila KPI son tantas casillas como datos hay (`--n`; el SNC, un texto largo de unos 330 caracteres, sale de la rejilla y va
   debajo, a la medida), las cifras con `--tipo-cifra` y los valores de texto con `--texto-xl`. Por debajo de `lg`, la fila de siempre. */
@media (min-width: 1024px) {
  .dt-eleg { grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 12px; }
  .dt-eleg__v { font: var(--tipo-cifra); letter-spacing: var(--track-cifra); }
  .dt-eleg li:not(.dt-eleg--snc) .dt-eleg__lista { font: 500 var(--texto-xl)/1.25 var(--font-body); }
  .dt-eleg--snc { grid-column: 1 / -1; }
  .dt-eleg--snc .dt-eleg__lista { max-width: var(--measure); font: 400 var(--texto-ui)/1.5 var(--font-body); }
}
/* «Carga tumoral»: la pila conserva sus márgenes de siempre; el hueco de `.rejilla-par` solo cuenta entre columnas. */
.dt-carga-par { row-gap: 0; }
.dt-funcion { margin-top: 14px; }
.dt-funcion__t { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font: 700 14px/1.3 var(--font-body); color: var(--color-text); margin: 0 0 8px; }
.dt-funcion__t .nums { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-funcion__lista { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
@media (min-width: 900px) { .dt-funcion__lista { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
/* T3-LOTE2 (revisión): con el suelo de 13 px la palabra de `RangoBarra` («dentro», «por debajo», «within») ya no cabía al lado de la pista en tarjetas de
   133 a 150 px (900 a ~1050 px y 360 px) y salía de la tarjeta. Ahora baja bajo la pista cuando no cabe. `margin-right: -8px` le deja usar hasta 8 px del
   relleno de 12 antes de bajar: las etiquetas cortas que ya cabían dentro de la tarjeta (375 px o más, unos 1100 px o más) no cambian. La etiqueta larga
   («por debajo», la tarjeta de Linfocitos) sí baja también en esos anchos, de 375 px en adelante: antes se partía en dos líneas junto a la pista (99 px de
   alto) y ahora cabe en una, bajo la pista (98 px). */
.dt-funcion__lista :deep(.rb) { flex-wrap: wrap; row-gap: 2px; margin-right: -8px; }
.dt-funcion__item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; min-height: 44px; text-align: left; padding: 10px 12px; border-radius: 12px;
  border: 1px solid rgb(var(--color-text-rgb) / 0.1); background: var(--color-bg); color: inherit; transition: border-color var(--dur-micro); }
.dt-funcion__item:hover { border-color: rgb(var(--color-text-rgb) / 0.25); }
.dt-funcion__item:focus-visible { outline: 2px solid var(--color-miriam); outline-offset: 2px; }
.dt-funcion__n { font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); }
.dt-funcion__v { font: 700 18px/1.2 var(--font-mono); color: var(--color-text); }
.dt-funcion__u { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-funcion__f { color: var(--color-miriam); margin-right: 2px; }
.dt-funcion__d { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-dx { margin: 4px 0 0; padding: 12px 14px; border-radius: 14px; border: 1px solid rgb(var(--color-text-rgb) / 0.1); background: var(--color-bg); }
.dt-dx__k { font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); margin: 0 0 2px; }
.dt-dx__v { font: 600 15px/1.4 var(--font-body); color: var(--color-text); margin: 0; max-width: var(--measure); }
.dt-pocas { margin-top: 14px; }
.dt-pocas__t { font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); margin: 0 0 6px; }
.dt-pocas__fuera { font-weight: 600; }
.dt-dx__link { display: inline-flex; align-items: center; min-height: var(--control-min); margin-top: 6px; font: 600 13px/1.4 var(--font-body); color: var(--color-miriam); text-decoration: underline; text-underline-offset: 2px; }
.dt-sitios { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 4px; font: 400 13.5px/1.45 var(--font-body); color: var(--color-text); max-width: var(--measure); }
.dt-sitios li { padding-left: 12px; position: relative; }
.dt-sitios li::before { content: ''; position: absolute; left: 0; top: 0.6em; width: 5px; height: 5px; border-radius: 50%; background: var(--color-miriam); }
.dt-busca { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; font: 400 14px/1.5 var(--font-body); color: var(--color-text); max-width: var(--measure); }
.dt-busca li { padding: 8px 12px; border-radius: 10px; background: var(--color-bg-card); }
.dt-pet { margin-top: 14px; padding: 12px 14px; border-radius: 14px; background: var(--color-bg-card); }
.dt-pet__k { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); margin: 0 0 4px; }
.dt-pet__v { font: 400 14px/1.5 var(--font-body); color: var(--color-text); margin: 0; max-width: var(--measure); } /* a 768 px el texto del último PET (≈105 car. por línea) pasaba de la medida; mismo tope que .dt-sitios */
.dt-resumen-tejido { font: 400 14px/1.45 var(--font-body); color: var(--color-text); margin: 0 0 12px; padding: 10px 12px; border-radius: 12px; background: var(--color-miriam-soft); max-width: var(--measure); }
.dt-cifras { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
@media (min-width: 900px) { .dt-cifras { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; } }
.dt-controles { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 12px; }
.dt-vistas { display: inline-flex; gap: 4px; padding: 3px; border-radius: 999px; background: rgb(var(--color-text-rgb) / 0.05); }
.dt-play { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border-radius: 999px;
  background: var(--color-miriam); color: #fff; font: 700 14px var(--font-body); }
.dt-sonido { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; border-radius: 999px;
  border: 1px solid rgb(var(--color-text-rgb) / 0.2); color: var(--color-text); font: 600 13.5px var(--font-body); }
.dt-sonido[aria-pressed='true'] { background: var(--color-miriam-soft); border-color: var(--color-miriam); }
.dt-sonido:focus-visible { outline: 2px solid var(--color-miriam); outline-offset: 2px; }
.dt-play:focus-visible { outline: 2px solid var(--color-text); outline-offset: 2px; }
.dt-peli-arriba { margin: 14px 0 0; }
.dt-peli-mini { display: inline-block; width: 96px; height: 12px; margin-left: 4px; flex: none; }
.dt-peli-mini svg { display: block; }
.dt-peli-mini__eje { stroke: rgb(var(--color-text-rgb) / 0.25); }
.dt-peli-mini__linea { fill: var(--color-miriam); transform-box: fill-box; transform-origin: left center; }
.dt-peli-mini__hoy { fill: var(--color-text); }
.dt-peli-mini--viva .dt-peli-mini__linea { animation: dt-mini-crece 600ms var(--curva-salida) both; }
@keyframes dt-mini-crece { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) { .dt-peli-mini--viva .dt-peli-mini__linea { animation: none; } }
.dt-reloj-fila { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 4px; }
.dt-reloj-fila .dt-reloj { margin: 0; }
.dt-vitrina { margin: 40px -16px 0; padding: 4px 16px 20px; background: var(--color-bg-card); border-top: 1px solid rgb(var(--color-text-rgb) / 0.08); border-bottom: 1px solid rgb(var(--color-text-rgb) / 0.08); }
@media (min-width: 640px) { .dt-vitrina { margin: 40px 0 0; padding: 8px 24px 28px; border: 1px solid rgb(var(--color-text-rgb) / 0.08); border-radius: 24px; } }
.dt-vitrina .dt-tarjeta { background: var(--color-bg); }
.dt-reloj { font: var(--tipo-cifra); font-size: clamp(28px, 8vw, 44px); letter-spacing: var(--track-cifra); color: var(--color-miriam); margin: 0 0 4px; }
.dt-vista { font: 600 13px/1 var(--font-body); padding: 0 12px; min-height: 44px; min-width: var(--control-min); border-radius: 999px; color: var(--color-text-soft); }
.dt-vista[aria-pressed='true'] { background: var(--color-text); color: var(--color-bg); }
.dt-pestanas { display: flex; gap: 6px; overflow-x: auto; margin: 4px 0 6px; padding-bottom: 2px; }
.dt-pestana { font: 600 14px/1 var(--font-body); padding: 0 14px; min-height: 44px; border-radius: 999px; white-space: nowrap;
  border: 1px solid rgb(var(--color-text-rgb) / 0.15); color: var(--color-text); }
.dt-pestana { position: relative; isolation: isolate; }
.dt-pestana[aria-pressed='true'] { border-color: transparent; }
/* el fondo de la activa es un elemento propio: es lo único que se desliza al cambiar de pestaña */
.dt-pastilla { position: absolute; inset: -1px; z-index: -1; border-radius: inherit; background: var(--color-miriam-soft); border: 1px solid var(--color-miriam); }
.dt-vista:focus-visible, .dt-pestana:focus-visible { outline: 2px solid var(--color-miriam); outline-offset: 2px; }
.dt-minis { display: grid; grid-template-columns: minmax(0, 1fr); column-gap: 28px; }
@media (min-width: 900px) { .dt-minis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1024px) { .dt-minis--tres { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.dt-det { margin-top: 12px; border-top: 1px solid rgb(var(--color-text-rgb) / 0.1); padding-top: 4px; }
.dt-det > summary { font: 700 16px/1.3 var(--font-body); color: var(--color-text); cursor: pointer; min-height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 12px; list-style: none; }
/* flex quita el marcador nativo: sin esto un desplegable parece un título (lo vio `diseno`) */
.dt-det > summary::-webkit-details-marker { display: none; }
.dt-det > summary::after { content: ''; flex: none; width: 9px; height: 9px; margin-right: 6px; border-right: 2px solid var(--color-miriam);
  border-bottom: 2px solid var(--color-miriam); transform: rotate(45deg) translateY(-3px); transition: transform var(--dur-micro) var(--curva-salida); }
.dt-det[open] > summary::after { transform: rotate(-135deg) translateY(-3px); }
.dt-tabla-wrap { overflow-x: auto; border: 1px solid rgb(var(--color-text-rgb) / 0.08); border-radius: 12px; }
.dt-tabla-wrap:focus-visible { outline: 2px solid var(--color-miriam-claro); outline-offset: 2px; }
.dt-compacta :deep(td), .dt-compacta :deep(th) { padding: 6px 10px !important; }
.dt-tarjetas { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
@media (min-width: 700px) { .dt-tarjetas { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1000px) { .dt-tarjetas { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.dt-tarjeta { background: var(--color-bg-card); border: 1px solid rgb(var(--color-text-rgb) / 0.08); border-radius: 14px; padding: 12px 14px; min-width: 0; }
.dt-tarjeta--ancha { grid-column: 1 / -1; }
.dt-tarjeta__t { font: 700 14.5px/1.35 var(--font-body); color: var(--color-text); margin: 0 0 4px; }
.dt-tarjeta__det { font: 400 var(--texto-xs)/1.4 var(--font-body); color: var(--color-text-soft); margin: 0 0 6px; }
.dt-tarjeta__l { font: 400 13px/1.45 var(--font-body); color: var(--color-text); margin: 0 0 4px; }
.dt-tarjeta__l span { font-weight: 600; color: var(--color-text-soft); margin-right: 4px; }
.dt-tarjeta__pie { display: flex; gap: 8px; align-items: center; font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); margin: 8px 0 0; }
.dt-lista { margin: 0; padding-left: 18px; display: grid; gap: 6px; font: 400 14.5px/1.5 var(--font-body); color: var(--color-text); }
.dt-lista-trat { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; font: 400 14px/1.45 var(--font-body); color: var(--color-text); }
.dt-lista-trat p { margin: 0; }
.dt-hist { list-style: none; margin: var(--sp-12) 0 0; padding: 0; display: grid; gap: var(--sp-16); }
.dt-hist__item { display: grid; grid-template-columns: 3rem minmax(0, 1fr); gap: var(--sp-12); align-items: start; }
.dt-hist__linea { display: inline-flex; align-items: center; justify-content: center; min-height: 2.25rem; border-radius: var(--radius-md); font: var(--tipo-etiqueta); text-transform: uppercase;
  color: var(--texto-2); border: 1px solid var(--trazo-medio); }
.dt-hist__linea--activa { background: var(--color-miriam-soft); color: var(--color-text); border-color: transparent; }
.dt-hist__texto { min-width: 0; }
.dt-hist__reg { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-12); margin: 0 0 var(--sp-4); font: var(--tipo-h4); color: var(--texto-1); max-width: var(--measure); }
.dt-hist__res { margin: 0 0 var(--sp-8); font: var(--tipo-body-sm); color: var(--texto-2); max-width: var(--measure); }
.dt-cita { margin: 0 0 var(--sp-12); padding-left: var(--sp-12); border-left: 2px solid var(--trazo-medio); font: var(--tipo-body-sm); font-style: italic; color: var(--texto-2); max-width: var(--measure); }
.dt-ficha { margin: 0; }
.dt-ficha__fila { display: grid; grid-template-columns: 1fr; gap: 2px; padding: 8px 0; border-bottom: 1px solid rgb(var(--color-text-rgb) / 0.07); }
@media (min-width: 700px) { .dt-ficha__fila { grid-template-columns: minmax(150px, 220px) 1fr; gap: 12px; } }
.dt-ficha__fila dt { font: 600 13px/1.45 var(--font-body); color: var(--color-text-soft); }
.dt-ficha__fila dd { font: 400 14px/1.5 var(--font-body); color: var(--color-text); margin: 0; }
.dt-molecular { font: 400 14px/1.5 var(--font-body); color: var(--color-text); margin: 18px 0 0; max-width: var(--measure); }
.dt-ayuda { margin: 28px 0 8px; }
/* T3-BARRIDO: la escala es 13/15/16/17. Los 13,5, 14 y 14,5 px de esta página pasan a ella desde `lg`; por debajo conservan su valor (el móvil no se toca en
   esta tanda). Las etiquetas y los avisos van al suelo (13); el cuerpo de tarjeta, a 15. */
@media (min-width: 1024px) {
  .dt-aviso, .dt-sitios, .dt-sonido { font-size: var(--texto-xs); }
  .dt-funcion__t, .dt-busca, .dt-pet__v, .dt-resumen-tejido, .dt-play, .dt-pestana, .dt-lista-trat, .dt-ficha__fila dd, .dt-molecular,
  .dt-tarjeta__t, .dt-lista { font-size: var(--texto-sm); }
}
</style>

<style>
/* View Transition de las pestañas de /datos: solo animan la pastilla y la vista; el resto, quieto */
.dt-pastilla { view-transition-name: dt-pastilla; }
.dt-vista-analiticas { view-transition-name: dt-vista; }
html[data-vt-datos]::view-transition-old(root), html[data-vt-datos]::view-transition-new(root) { animation: none; }
html[data-vt-datos]::view-transition-group(dt-pastilla) { animation-duration: 380ms; animation-timing-function: var(--curva-salida, cubic-bezier(.2,.8,.2,1)); }
html[data-vt-datos]::view-transition-old(dt-pastilla), html[data-vt-datos]::view-transition-new(dt-pastilla) { animation: none; mix-blend-mode: normal; height: 100%; width: 100%; }
html[data-vt-datos]::view-transition-old(dt-pastilla) { display: none; }
/* la pastilla va por encima del texto mientras se desliza: translúcida para que el texto se lea */
html[data-vt-datos]::view-transition-new(dt-pastilla) { animation: 380ms ease-out both dt-vt-pastilla; }
@keyframes dt-vt-pastilla { from { opacity: 0.45; } to { opacity: 1; } }
html[data-vt-datos]::view-transition-group(dt-vista) { animation-duration: 470ms; }
/* en serie, no a la vez: si se solapan, dos gráficos distintos se leen como uno roto */
html[data-vt-datos]::view-transition-old(dt-vista) { animation: 150ms var(--curva-salida) both dt-vt-sale; }
html[data-vt-datos]::view-transition-new(dt-vista) { animation: 340ms var(--curva-salida, cubic-bezier(.2,.8,.2,1)) 130ms both dt-vt-entra; }
html[data-vt-datos='izda']::view-transition-old(dt-vista) { animation-name: dt-vt-sale-izda; }
html[data-vt-datos='izda']::view-transition-new(dt-vista) { animation-name: dt-vt-entra-izda; }
@keyframes dt-vt-sale { to { opacity: 0; transform: translateX(-24px); } }
@keyframes dt-vt-entra { from { opacity: 0; transform: translateX(32px); } }
@keyframes dt-vt-sale-izda { to { opacity: 0; transform: translateX(24px); } }
@keyframes dt-vt-entra-izda { from { opacity: 0; transform: translateX(-32px); } }
</style>
