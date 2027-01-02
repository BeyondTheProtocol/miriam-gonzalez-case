<script setup lang="ts">
// «verificado» es lo normal: aquí no se pinta en cada dato; solo se marcan las excepciones (Miriam, 24-oct).
provide('ocultarVerificado', true)
/**
 * /datos — el caso de Miriam en datos (rediseño v2: D2–D5).
 * Orden orientado a lectura clínica en ≤60 s:
 *   1. #s-hoy (resumen 60 s: elegibilidad, 6 KPIs, 6 chips, Imagen 1 dic TC/PET separados, A vigilar, Qué cambió)
 *   2. #que-buscamos (siempre abierto, doble .btn-secondary sin coral)
 *   3. #s-higado (imagen separada por equipo y trazador: 4L Equipo C / Histórico 3L Equipo B / 68Ga-DOTATOC)
 *   4. #s-evo (línea de tiempo con fármacos + ?peli=1 + 2 pestañas de analíticas + hormonas plegadas)
 *   5. #s-tejido (tabla longitudinal de biopsias sitio×fecha + muestras públicas)
 *   6. #s-historia (historia de tratamientos desde caso.lineas, fuente única)
 *   7. enlaces a /herramientas y /reservorio + vitrina (se mueve a /datos/otra-vista en PR3) + fuentes.
 */
import caso from '~/data/caso.json'
import type { Collections, ScienceEnCollectionItem } from '@nuxt/content'
import type { Analito, Contexto, Evento, Lang, Punto, Texto, Ventana } from '~/utils/datosCaso'
import { fmtLsn, unidadTxt, valCaso } from '~/utils/datosCaso'
import type { PeticionFuente } from '~/utils/peticiones'
import { peticionesPublicas } from '~/utils/peticiones'

const { locale, setLocale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const { trackIdioma, trackDatosTab, trackDatosCambio, trackDatosJson, trackDatosPeli } = useSupport()

const lang = computed<Lang>(() => (locale.value === 'en' ? 'en' : 'es'))
const L = (es: string, en: string) => (lang.value === 'en' ? en : es)
const T = (v: Texto | null | undefined) => txtCaso(v as Texto, lang.value)

const c = caso as any
const hoy = String(c.generado).slice(0, 10)
const hoyMs = msFecha(hoy)
const fuentes: Record<string, { publico: Texto }> = c.fuentes
const lineas: any[] = c.lineas ?? []
const em = c.enfermedad_medible ?? {}
const material: any[] = c.material ?? []
const seBusca: PeticionFuente[] = c.se_busca ?? []
const hayPeticiones = peticionesPublicas(seBusca).length > 0
const eventos: Evento[] = c.eventos ?? []
const grupos: Record<string, { analitos: Analito[] }> = c.analiticas.grupos
const an = (k: string) => buscarAnalito(grupos, k)
const fechaDx: string | null = (() => {
  const v = c.ficha?.fecha_diagnostico?.valor
  const s = typeof v === 'string' ? v : v?.es
  return /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') ? s : null
})()

const seoTitle = () => L('El caso en datos: evolución clínica, analíticas y tejido disponible', 'The case in data: clinical course, labs and available tissue')
const seoDescription = () => L(
  'El caso de Miriam para quien pueda moverlo: su evolución clínica de un vistazo, las analíticas desde 2021 y qué tejido existe y dónde. Cada cifra con su fuente.',
  'Miriam’s case for whoever can move it forward: her clinical course at a glance, labs since 2021 and what tissue exists and where. Every number with its source.')
useSeoMeta({
  title: seoTitle, description: seoDescription, ogTitle: seoTitle, ogDescription: seoDescription,
  ogType: 'website', twitterCard: 'summary_large_image', twitterTitle: seoTitle, twitterDescription: seoDescription,
})
defineOgImage('Default.takumi', { title: () => L('El caso en datos', 'The case in data'), description: seoDescription })

/* ── Aviso condicional «Read in English» (solo cliente, sin redirección automática) ─────────── */
const mostrarAvisoEn = ref(false)
const CLAVE_AVISO_EN = 'datos-en-banner-dismissed'
onMounted(() => {
  if (locale.value !== 'es') return
  try {
    const cerrado = sessionStorage.getItem(CLAVE_AVISO_EN) === '1'
    const navLang = (navigator.language || '').toLowerCase()
    if (!cerrado && navLang.startsWith('en')) mostrarAvisoEn.value = true
  } catch { /* sin sessionStorage */ }
})
function cerrarAvisoEn() {
  mostrarAvisoEn.value = false
  try { sessionStorage.setItem(CLAVE_AVISO_EN, '1') } catch { /* sin sessionStorage */ }
}
async function cambiarIdiomaBarra() {
  const destino: 'es' | 'en' = locale.value === 'en' ? 'es' : 'en'
  trackIdioma(locale.value, destino, paginaBase(route.name))
  await setLocale(destino)
}

/* ── Antigüedad en días: SOLO en cliente (test-salud-estatica §2 prohíbe «hace N días» en HTML) ── */
const clienteHoyMs = ref<number | null>(null)
onMounted(() => { clienteHoyMs.value = Date.now() })
const diasDesde = (iso: string | null | undefined): string => {
  if (clienteHoyMs.value == null || !iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const d = Math.floor((clienteHoyMs.value - msFecha(iso)) / DIA_MS)
  return d >= 0 ? ` · ${d} d` : ''
}

/* ── 1. Resumen 60 s (#s-hoy) ──────────────────────────────────────────────────────────────── */
const BASAL_4L = '2026-10-06'
const sistemicas = lineas.filter((l) => /^\d+L$/i.test(l.id))
const proxima = sistemicas.find((l) => { const i = rangoParcial(l.inicio); return i && i[0] > hoyMs })
const cifraTrat = computed(() => tratamientoHoy(lineas, hoyMs, lang.value))
const franja90 = Array.from({ length: 90 }, (_, i) => {
  const t = hoyMs - (89 - i) * DIA_MS
  return sistemicas.some((l) => { const a = rangoParcial(l.inicio); const z = l.fin ? rangoParcial(l.fin) : null; return a && t >= a[1] && (!z || t <= z[0]) })
})
const ecog = c.ficha?.ecog
const nLineas = sistemicas.filter((l) => { const i = rangoParcial(l.inicio); return i && i[0] <= hoyMs }).length
const nunca = c.nunca_recibido
const snc = (c.ficha?.sitios ?? []).find((x: any) => /^SNC|^CNS/.test(T(x.valor)))
const sncTxt = computed(() => (snc ? T(snc.valor).replace(/^(SNC|CNS):\s*/, '') : ''))
const fechaRmCraneal = '2026-10-01'
const imgDicTxt = computed(() => ({
  tc: L('Disminución de las lesiones hepáticas (s.II 15 × 12 mm; s.VII 8 × 5 mm). Hueso con discreto aumento del componente escleroso. Pulmón sin nódulos significativos.', 'Decrease in liver lesions (s.II 15 × 12 mm; s.VII 8 × 5 mm). Bone with slight increase in sclerotic component. Lung without significant nodules.'),
  rm: L('Mama: estabilidad radiológica (10 × 7 × 11 mm; adenopatía axilar 12 × 7 mm sin cambios). Columna (pág. 1 de 2): sin cambios frente al 2 oct 2026.', 'Breast: radiological stability (10 × 7 × 11 mm; axillary node 12 × 7 mm unchanged). Spine (page 1 of 2): no changes since 2 Oct 2026.'),
  basal: L('Sin valoración RECIST en los informes del 1 dic 2026. Basal de cribado del 2 oct 2026: hígado s.II 27 × 19 mm, s.VII 18 × 18 mm; mama 10 × 7 × 11 mm (5 oct 2026).', 'No RECIST assessment in the 1 Dec 2026 reports. Screening baseline 2 Oct 2026: liver s.II 27 × 19 mm, s.VII 18 × 18 mm; breast 10 × 7 × 11 mm (5 Oct 2026).'),
  control: L('Control 1 dic 2026: TC informa disminución de lesiones hepáticas (s.II 15 × 12 mm; s.VII 8 × 5 mm), discreto aumento escleroso óseo y pulmón sin nódulos significativos. RM de mama: estabilidad radiológica. RM de columna (pág. 1 de 2): sin cambios.', '1 Dec 2026 follow-up: CT reports decreased liver lesions (s.II 15 × 12 mm; s.VII 8 × 5 mm), slight sclerotic bone increase, and lung without significant nodules. Breast MRI: radiological stability. Spine MRI (page 1 of 2): unchanged.'),
  tejidoMeta: L('RE 85–100 % → 0 % en hígado · FFPE', 'ER 85–100% → 0% in liver · FFPE'),
  lsnUnit: L('LSN (AST)', 'ULN (AST)'),
  evoNota: L('Mismo eje que la línea de arriba. ▲▼ fuera de rango; ◆ marcado en el informe; 1× es el límite normal. Toca un gráfico para marcar esa fecha en todos.', 'Same axis as the timeline above. ▲▼ out of range; ◆ flagged on the report; 1× is the upper limit of normal. Tap a chart to mark that date across all of them.'),
}))
const lsnTxt = (p: Punto | null) => (p && xlsn(p) ? `${fmtLsn(xlsn(p)!, lang.value)}× LSN` : '')
const astValor = computed(() => (pAst ? `${fmtLsn(xlsn(pAst) ?? 0, lang.value)}×` : ''))

const dx = c.ficha?.diagnostico ?? null
const dxCorto = computed(() => L(
  'Carcinoma de mama infiltrante NST con diferenciación neuroendocrina; primario HR+/HER2 0 (biopsia ene 2024); metástasis hepática (biopsia ago 2026) RE 0 %, RP 5 %, HER2 0',
  'Invasive breast carcinoma NST with neuroendocrine differentiation; primary HR+/HER2 0 (biopsy Jan 2024); liver metastasis (biopsy Aug 2026) ER 0%, PR 5%, HER2 0'))
const resumenLineas = computed(() => L(
  '1L Letrozol + ribociclib (15 d, UCI) · 2L Fulvestrant + abemaciclib · 3L Fulvestrant + BG-75202 · 4L Dato-DXd',
  '1L Letrozole + ribociclib (15 d, ICU) · 2L Fulvestrant + abemaciclib · 3L Fulvestrant + BG-75202 · 4L Dato-DXd'))

const n = (v: number) => numCaso(v, lang.value)
const fmtDelta = (actual: number, ref: number | null | undefined, label: string): string => {
  if (ref == null || ref <= 0 || !Number.isFinite(actual)) return ''
  const pct = Math.round(((actual / ref) - 1) * 1000) / 10
  const signo = pct > 0 ? '+' : pct < 0 ? '−' : '±'
  const sep = lang.value === 'en' ? '%' : ' %'
  return `${label}: ${signo}${numCaso(Math.abs(pct), lang.value)}${sep}`
}
const puntoEn = (a: Analito | null, iso: string): Punto | null => a?.puntos.find((p) => p.f === iso) ?? null
const ultimo = (a: Analito | null) => (a ? a.puntos[a.puntos.length - 1] ?? null : null)
const previo = (a: Analito | null) => (a && a.puntos.length >= 2 ? a.puntos[a.puntos.length - 2] ?? null : null)
const persistencia = (a: Analito | null): number => {
  if (!a) return 0
  let k = 0
  for (let i = a.puntos.length - 1; i >= 0; i--) {
    const f = a.puntos[i]!.fuera
    if (f === 'alto' || f === 'bajo') k++
    else break
  }
  return k
}
const mini12 = (a: Analito | null, lsn = false) => {
  const ps = (a?.puntos ?? []).slice(-12).filter((p) => !lsn || xlsn(p) != null)
  const bandas = ps.map((p): [number, number] | null => (p.hi == null ? null : lsn ? [(p.lo ?? 0) / p.hi, 1] : [p.lo ?? 0, p.hi]))
  return { serie: ps.map((p) => (lsn ? xlsn(p)! : p.v)), formas: ps.map((p) => p.fuera), bandas, supuestas: ps.map((p) => p.ref_de === 'banda') }
}
const detalleKpi = (a: Analito | null, extra = ''): string => {
  const u = ultimo(a)
  if (!u) return extra
  const partes: string[] = []
  if (extra) partes.push(extra)
  const p4 = puntoEn(a, BASAL_4L)
  const d4 = fmtDelta(u.v, p4?.v, L('vs 4L', 'vs 4L'))
  if (d4) partes.push(d4)
  const k = persistencia(a)
  if (k >= 2) partes.push(L(`persistente · ${k} controles`, `persistent · ${k} labs`))
  return partes.join(' · ')
}
const previoKpi = (a: Analito | null, enLsn = false): string => {
  const p = previo(a)
  const u = ultimo(a)
  if (!p || !u) return ''
  const r = enLsn ? xlsn(p) : null
  const valTxt = r != null ? `${fmtLsn(r, lang.value)}× (${valCaso(p, lang.value)})` : valCaso(p, lang.value)
  const d = fmtDelta(u.v, p.v, L('Δ', 'Δ'))
  return L(`prev: ${valTxt} · ${fechaCorta(p.f, 'es')}${d ? ` (${d.replace('Δ: ', '')})` : ''}`,
    `prev: ${valTxt} · ${fechaCorta(p.f, 'en')}${d ? ` (${d.replace('Δ: ', '')})` : ''}`)
}

const ca = an('ca153'); const ldh = an('ldh'); const fa = an('fosfatasa_alcalina')
const ast = an('got'); const alt = an('gpt'); const hb = an('hemoglobina'); const linf = an('linfocitos_abs')
const pCa = ultimo(ca); const pLdh = ultimo(ldh); const pFa = ultimo(fa)
const pAst = ultimo(ast); const pAlt = ultimo(alt); const pHb = ultimo(hb); const pLinf = ultimo(linf)

// 6 chips exactos de función de órganos y médula (2×3 móvil, 6×1 desktop)
const FUNCION: [string, string, string][] = [
  ['leucocitos', 'Leucocitos', 'White cells'],
  ['neutrofilos_abs', 'Neutrófilos', 'Neutrophils'],
  ['plaquetas', 'Plaquetas', 'Platelets'],
  ['bilirrubina_total', 'Bilirrubina total', 'Total bilirubin'],
  ['creatinina', 'Creatinina', 'Creatinine'],
  ['albumina', 'Albúmina', 'Albumin'],
]
const funcion = computed(() => FUNCION.map(([k, es, en]) => {
  const a = an(k)
  const p = a ? ultimo(a) : null
  return a && p ? { k, nombre: L(es, en), a, p } : null
}).filter((x): x is NonNullable<typeof x> => !!x))
const fechaFuncion = computed(() => { const fs = new Set(funcion.value.map((x) => x.p.f)); return fs.size === 1 ? [...fs][0]! : null })
const lecturaFuncion = (x: { nombre: string; a: Analito; p: Punto }) => {
  const est = x.p.fuera === 'alto' ? L('por encima del rango', 'above range') : x.p.fuera === 'bajo' ? L('por debajo del rango', 'below range') : x.p.fuera ? L('marcado en el informe', 'flagged on report') : L('dentro del rango', 'within range')
  return `${est}. ${L('Ver su gráfico.', 'View chart.')}`
}

/* ── PETs e Imagen 1 dic 2026 (D5: CERO SUVmax OCR) ─────────────────────────────────────────── */
const pets = computed(() => [...(em.pet ?? [])].sort((a: any, b: any) => String(b.fecha).localeCompare(String(a.fecha))))
const petDic = computed(() => pets.value.find((p: any) => p.fecha === '2026-12-01') ?? null)
const pets3L = computed(() => pets.value.filter((p: any) => p.fecha === '2026-07-10' || p.fecha === '2026-09-08'))
const pestanaImg = ref<'4l' | '3l' | 'ga'>('4l')

/* ── 2–3. Ventana, contexto y evolución (#s-evo) ───────────────────────────────────────────── */
const ventana = ref<Ventana>('anio')
const rango = computed(() => rangoVentana(ventana.value, hoyMs))
const cursor = ref<string | null>(null)
const etapaSel = ref<string | null>(null)
const contexto: Contexto = {
  progresiones: eventos.filter((e) => e.clase === 'progresion' && e.precision === 'dia').map((e) => msFecha(e.desde)),
  bandas: sistemicas.map((l) => {
    const i = rangoParcial(l.inicio); const f = l.fin ? rangoParcial(l.fin) : null
    return i && i[0] <= hoyMs ? { id: l.id, ini: i[0], fin: f ? f[1] : hoyMs } : null
  }).filter((b): b is { id: string; ini: number; fin: number } => !!b),
}

type Mini = [string, 'real' | 'lsn', string, string, boolean?]
const PESTANAS: { k: 'tumorales_higado' | 'medula_funcion'; es: string; en: string; minis: Mini[] }[] = [
  { k: 'tumorales_higado', es: 'Tumorales e hígado', en: 'Tumor markers & liver', minis: [
    ['ca153', 'lsn', 'CA 15-3', 'CA 15-3'],
    ['cea', 'lsn', 'CEA', 'CEA'],
    ['ldh', 'lsn', 'LDH', 'LDH'],
    ['fosfatasa_alcalina', 'lsn', 'Fosfatasa alcalina', 'Alkaline phosphatase'],
    ['got', 'lsn', 'AST (GOT)', 'AST'],
    ['gpt', 'lsn', 'ALT (GPT)', 'ALT'],
    ['ggt', 'lsn', 'GGT', 'GGT'],
    ['bilirrubina_total', 'lsn', 'Bilirrubina total', 'Total bilirubin'],
    ['bilirrubina_directa', 'lsn', 'Bilirrubina directa', 'Direct bilirubin'],
    ['ca125', 'lsn', 'CA 125', 'CA 125'],
    ['ca199', 'lsn', 'CA 19-9', 'CA 19-9'],
    ['ca2729', 'lsn', 'CA 27.29', 'CA 27.29'],
    ['b2m', 'lsn', 'Beta-2-microglobulina', 'Beta-2 microglobulin'],
    ['cga', 'lsn', 'Cromogranina A', 'Chromogranin A'],
    ['nse', 'lsn', 'Enolasa neuronal específica (NSE)', 'Neuron-specific enolase (NSE)'],
  ] },
  { k: 'medula_funcion', es: 'Médula, renal e iones', en: 'Marrow, renal & electrolytes', minis: [
    ['hemoglobina', 'real', 'Hemoglobina', 'Hemoglobin'],
    ['leucocitos', 'real', 'Leucocitos', 'White cells'],
    ['neutrofilos_abs', 'real', 'Neutrófilos', 'Neutrophils'],
    ['linfocitos_abs', 'real', 'Linfocitos', 'Lymphocytes'],
    ['plaquetas', 'real', 'Plaquetas', 'Platelets'],
    ['creatinina', 'real', 'Creatinina', 'Creatinine'],
    ['nlr', 'real', 'Cociente neutrófilos/linfocitos', 'Neutrophil-to-lymphocyte ratio'],
    ['urea', 'real', 'Urea', 'Urea'],
    ['albumina', 'real', 'Albúmina', 'Albumin'],
    ['proteinas_totales', 'real', 'Proteínas totales', 'Total protein'],
    ['calcio', 'real', 'Calcio', 'Calcium'],
    ['fosforo', 'real', 'Fósforo', 'Phosphorus'],
    ['sodio', 'real', 'Sodio', 'Sodium'],
    ['potasio', 'real', 'Potasio', 'Potassium'],
    ['magnesio', 'real', 'Magnesio', 'Magnesium'],
    ['pcr', 'real', 'Proteína C reactiva', 'C-reactive protein'],
    ['glucosa', 'real', 'Glucosa', 'Glucose'],
  ] },
]
const HORMONAS: Mini[] = [
  ['tsh', 'lsn', 'TSH', 'TSH'],
  ['t4l', 'lsn', 'T4 libre', 'Free T4'],
  ['estradiol', 'real', 'Estradiol', 'Estradiol', true],
  ['fsh', 'real', 'FSH', 'FSH', true],
  ['lh', 'real', 'LH', 'LH', true],
]
const CINTA_HIGADO_KEYS = ['got', 'gpt', 'fosfatasa_alcalina', 'ggt', 'bilirrubina_total', 'bilirrubina_directa']
const cintaHigadoFilas = computed(() => CINTA_HIGADO_KEYS.map((k) => {
  const a = an(k)
  if (!a) return null
  const m = PESTANAS[0]!.minis.find((x) => x[0] === k)
  const nom = (m ? L(m[2], m[3]) : a.nombre).split(' (')[0]!
    .replace('Fosfatasa alcalina', 'FA').replace('Alkaline phosphatase', 'ALP')
    .replace('Bilirrubina total', 'Bili').replace('Total bilirubin', 'Bili')
    .replace('Bilirrubina directa', 'Bili D').replace('Direct bilirubin', 'D-bili')
  return { a, nombre: nom }
}).filter((x): x is { a: Analito; nombre: string } => !!x))

const MIN_GRAFICO = 3
const A_LA_VISTA = 6
const pestana = ref<'tumorales_higado' | 'medula_funcion'>('tumorales_higado')
const hormonasAbiertas = ref(false)
const plegadosAbiertos = ref(false)
const queCambio = ref<{ abrir: () => void } | null>(null)
const tres = (k: number) => k > 0 && k % 3 === 0

const aplicarPestana = () => {
  const q = String(ruta.query.pestana ?? '')
  if (q === 'marcadores' || q === 'higado' || q === 'tumorales_higado') pestana.value = 'tumorales_higado'
  else if (q === 'sangre' || q === 'otros' || q === 'medula_funcion') pestana.value = 'medula_funcion'
  else if (q === 'hormonas') { hormonasAbiertas.value = true }
  if (ruta.query.cambio === '1') nextTick(() => queCambio.value?.abrir())
}
const ruta = route
onMounted(aplicarPestana)
watch(() => [ruta.query.pestana, ruta.query.cambio], aplicarPestana)

function irPestana(k: 'tumorales_higado' | 'medula_funcion') {
  if (k === pestana.value) return
  plegadosAbiertos.value = false
  trackDatosTab(k)
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void> } }
  if (!doc.startViewTransition || document.visibilityState === 'hidden' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { pestana.value = k; return }
  const i0 = PESTANAS.findIndex((p) => p.k === pestana.value), i1 = PESTANAS.findIndex((p) => p.k === k)
  const html = document.documentElement
  html.dataset.vtDatos = i1 > i0 ? 'dcha' : 'izda'
  const t = doc.startViewTransition(async () => { pestana.value = k; await nextTick() })
  t.ready.catch(() => {})
  t.finished.catch(() => {}).finally(() => { delete html.dataset.vtDatos })
}

const todasPestana = computed(() => (PESTANAS.find((p) => p.k === pestana.value)?.minis ?? [])
  .map(([k, modo, es, en, sinBanda]) => ({ a: an(k), modo, nombre: L(es, en), sinBanda: !!sinBanda })).filter((m) => m.a))
const minis = computed(() => todasPestana.value.filter((m) => m.a!.puntos.length >= MIN_GRAFICO))
const minisVista = computed(() => minis.value.slice(0, A_LA_VISTA))
const minisPlegados = computed(() => minis.value.slice(A_LA_VISTA))
const pocasVeces = computed(() => todasPestana.value.filter((m) => m.a!.puntos.length < MIN_GRAFICO))
const hormonasMinis = computed(() => HORMONAS.map(([k, modo, es, en, sinBanda]) => ({ a: an(k), modo, nombre: L(es, en), sinBanda: !!sinBanda })).filter((m) => m.a && m.a.puntos.length >= MIN_GRAFICO))
const VENTANAS: [Ventana, string, string][] = [['anio', 'Último año', 'Last year'], ['dx', 'Desde el diagnóstico', 'Since diagnosis'], ['todo', 'Todo', 'All']]

/* ── Reproducción y Película (?peli=1) ─────────────────────────────────────────────────────── */
const DURACION = 16000
const cabezal = ref<number | null>(null)
const pausado = ref(false)
let raf = 0; let t0 = 0; let acumulado = 0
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
  if (cabezal.value != null && !pausado.value) { pausado.value = true; acumulado += performance.now() - t0; cancelAnimationFrame(raf); return }
  if (cabezal.value == null) { ventana.value = 'dx'; cursor.value = null; acumulado = 0 }
  pausado.value = false; t0 = performance.now(); raf = requestAnimationFrame(paso)
}
function reproducirDesdeVitrina() { if (cabezal.value == null) saltar('s-evo'); reproducir() }
function parar() { cancelAnimationFrame(raf); pausado.value = false; acumulado = 0; cabezal.value = null }
onBeforeUnmount(() => cancelAnimationFrame(raf))
const reproduciendo = computed(() => cabezal.value != null && !pausado.value)

const peliAbierta = computed(() => ruta.query.peli === '1')
const peliT = computed(() => { const t = String(ruta.query.t ?? ''); return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(msFecha(t)) ? t : null })
const rangoPeli = rangoVentana('dx', hoyMs)
const SERIES_PELI: Mini[] = [['ca153', 'lsn', 'CA 15-3', 'CA 15-3'], ['got', 'lsn', 'AST (GOT)', 'AST'], ['hemoglobina', 'real', 'Hemoglobina', 'Hemoglobin']]
const seriesPeli = computed(() => SERIES_PELI.map(([k, modo, es, en]) => ({ a: an(k), modo, nombre: L(es, en) }))
  .filter((x): x is { a: Analito; modo: 'real' | 'lsn'; nombre: string } => !!x.a && x.a.puntos.length >= MIN_GRAFICO))
let peliEmpujada = false
let botonPeli: HTMLElement | null = null
function abrirPeli(ev: MouseEvent, origen = 'evo') {
  parar()
  trackDatosPeli(origen)
  botonPeli = ev.currentTarget as HTMLElement
  peliEmpujada = true
  router.push({ query: { ...ruta.query, peli: '1' } })
}
watch(peliAbierta, (v) => { if (!v && botonPeli) nextTick(() => { botonPeli?.focus({ preventScroll: true }); botonPeli = null }) })
function cerrarPeli() {
  if (!peliAbierta.value) return
  if (peliEmpujada) { peliEmpujada = false; router.back(); return }
  const { peli: _p, t: _t, ...resto } = ruta.query
  router.replace({ query: resto, hash: ruta.hash })
}
function fechaPeli(iso: string) { if (peliAbierta.value && ruta.query.t !== iso) router.replace({ query: { ...ruta.query, t: iso }, hash: ruta.hash }) }
function verDatosDesdePeli() { cerrarPeli(); setTimeout(() => saltar('s-evo'), 80) }

/* ── Tejido y biopsias longitudinales (#s-tejido) ──────────────────────────────────────────── */
const sinFresco = material.find((m) => /fresco|fresh/i.test(T(m.muestra)) && /ningun|none|no consta/i.test(`${T(m.donde)} ${T(m.estado)}`))
const tituloMuestra = (m: any) => T(m.muestra).split(/\s*[(:.]/)[0]
const detalleMuestra = (m: any) => {
  let r = T(m.muestra).slice(tituloMuestra(m).length).replace(/^[\s:.]+/, '')
  if (r.startsWith('(')) { const i = r.indexOf(')'); if (i > 0) r = `${r.slice(1, i)}${r.slice(i + 1).replace(/^[\s:.]*/, '. ')}` }
  return r.replace(/\.\s*$/, '').replace(/^\.\s*/, '')
}
const receptores = computed<any[]>(() => c.ficha?.receptores ?? [])
const tablaBiopsias = computed(() => receptores.value.filter((r) => /RE|ER|RP|PR|HER2|Ki67|Cromogranina|Chromogranin|Sinaptofisina|Synaptophysin|PD-L1/i.test(T(r.marcador))))

/* ── Barra sticky única (6 chips exactos, top: 0, ≤52 px) ──────────────────────────────────── */
const SECCION_PETICION: [string, string, string][] = hayPeticiones ? [['que-buscamos', 'Qué buscamos', 'What we’re looking for']] : []
const SECCIONES: [string, string, string][] = [
  ['s-hoy', 'Hoy', 'Today'],
  ...SECCION_PETICION,
  ['s-higado', 'Imagen', 'Imaging'],
  ['s-evo', 'Evolución', 'Clinical course'],
  ['s-tejido', 'Tejido', 'Tissue'],
  ['s-historia', 'Historia', 'History'],
]
const activa = ref('s-hoy')

/* Pliegue móvil progresivo (≤720 px, D2): HTML abierto por defecto para no-JS/SEO/desktop */
const detHigado = ref<HTMLDetailsElement | null>(null)
const detEvo = ref<HTMLDetailsElement | null>(null)
const detTejido = ref<HTMLDetailsElement | null>(null)
const detHistoria = ref<HTMLDetailsElement | null>(null)

function abrirSiPlegado(el: HTMLElement | null) {
  if (!el) return
  if (el.tagName === 'DETAILS') (el as HTMLDetailsElement).open = true
  const hijo = el.querySelector<HTMLDetailsElement>(':scope > details')
  if (hijo) hijo.open = true
  let p = el.parentElement
  while (p) {
    if (p.tagName === 'DETAILS') (p as HTMLDetailsElement).open = true
    p = p.parentElement
  }
}

onMounted(() => {
  if (!window.matchMedia('(max-width: 720px)').matches) return
  const h = (location.hash || route.hash).slice(1)
  const dentro = (det: HTMLDetailsElement | null) => !!h && !!det && (det.id === h || !!det.querySelector(`#${CSS.escape(h)}`) || det.closest('section')?.id === h)
  if (detHigado.value && !dentro(detHigado.value)) detHigado.value.open = false
  if (detEvo.value && !dentro(detEvo.value)) detEvo.value.open = false
  if (detTejido.value && !dentro(detTejido.value)) detTejido.value.open = false
})

const yPagina = (el: HTMLElement) => { let y = 0; for (let k: HTMLElement | null = el; k; k = k.offsetParent as HTMLElement | null) y += k.offsetTop; return y }
function margen(): number {
  const barra = document.querySelector<HTMLElement>('.dt-barra')?.offsetHeight ?? 52
  return barra + 8
}
function clicSalto(ev: MouseEvent, id: string, antes?: () => void) {
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return
  ev.preventDefault(); antes?.(); saltar(id)
}
function enfocarPeticion() {
  const h = document.getElementById('h-busca')
  if (!h) return
  h.setAttribute('tabindex', '-1')
  h.focus({ preventScroll: true })
}
function alHash(h: string) {
  const id = h.slice(1)
  const validas = [...SECCIONES.map(([s]) => s), 's-pet', 's-vitrina', 's-dias', 'reservorio']
  if (!validas.includes(id)) return
  const recolocar = () => {
    const el = document.getElementById(id)
    if (el) {
      if (id === 's-pet') pestanaImg.value = 'ga'
      abrirSiPlegado(el)
      nextTick(() => window.scrollTo({ top: Math.max(0, yPagina(el) - margen()), behavior: 'instant' }))
    }
    if (id === 'que-buscamos') enfocarPeticion()
  }
  let quieto: ReturnType<typeof setTimeout> | undefined
  const t0 = performance.now()
  const alMover = () => {
    clearTimeout(quieto)
    quieto = setTimeout(() => { window.removeEventListener('scroll', alMover); recolocar() }, performance.now() - t0 > 3000 ? 0 : 200)
  }
  window.addEventListener('scroll', alMover, { passive: true })
  alMover()
}
onMounted(() => alHash(location.hash))
watch(() => ruta.hash, (h) => alHash(h))
function saltar(id: string) {
  const el = document.getElementById(id); if (!el) return
  if (id === 's-pet') pestanaImg.value = 'ga'
  abrirSiPlegado(el)
  nextTick(() => {
    window.scrollTo({ top: Math.max(0, yPagina(el) - margen()), behavior: smoothOrAuto() })
    history.replaceState(history.state, '', `#${id}`)
  })
}
let chipActivo: HTMLElement | null = null
let rafSpy = 0
function espiar() {
  cancelAnimationFrame(rafSpy)
  rafSpy = requestAnimationFrame(() => {
    let a = SECCIONES[0]![0]
    for (const [id] of SECCIONES) {
      const el = document.getElementById(id)
      if (el && yPagina(el) - window.scrollY <= margen() + 40) a = id
    }
    activa.value = a
  })
}
onMounted(() => { window.addEventListener('scroll', espiar, { passive: true }); espiar() })
watch(activa, () => nextTick(() => chipActivo?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: smoothOrAuto() })))
onBeforeUnmount(() => { window.removeEventListener('scroll', espiar); cancelAnimationFrame(rafSpy) })

function irAFecha(iso: string) {
  parar()
  const t = msFecha(iso)
  if (t < rangoVentana('anio', hoyMs)[0]) ventana.value = t < rangoVentana('dx', hoyMs)[0] ? 'todo' : 'dx'
  cursor.value = iso
  nextTick(() => saltar('s-evo'))
}

function irAPrueba(key: string, fecha: string) {
  const p = PESTANAS.find((x) => x.minis.some((m) => m[0] === key))
  if (p) {
    parar()
    pestana.value = p.k
    cursor.value = fecha
    nextTick(() => {
      plegadosAbiertos.value = minisPlegados.value.some((m) => m.a!.key === key)
      saltar('s-evo')
    })
    return
  }
  if (HORMONAS.some((m) => m[0] === key)) {
    parar()
    hormonasAbiertas.value = true
    cursor.value = fecha
    nextTick(() => saltar('s-evo'))
  }
}

/* ── QueCambio helpers ─────────────────────────────────────────────────────────────────────── */
const parUltimas = dosUltimas(grupos)
const entreDos = (iso: string) => !!parUltimas && iso > parUltimas[0] && iso <= parUltimas[1]
const transfusionEntre = entreDos('2026-09-09')
const nombresCortos = computed(() => {
  const m: Record<string, string> = {}
  for (const p of PESTANAS) for (const [k, , es, en] of p.minis) m[k] = L(es, en)
  for (const [k, , es, en] of HORMONAS) m[k] = L(es, en)
  return m
})
const entreAnaliticas = computed(() => sistemicas
  .filter((l) => l.fin && /^\d{4}-\d{2}-\d{2}$/.test(l.fin) && entreDos(l.fin))
  .map((l) => ({ txt: L(`fin de la ${l.id} el ${fechaCorta(l.fin, 'es')}`, `end of ${l.id} on ${fechaCorta(l.fin, 'en')}`), sello: l.sello })))
const notasCambio = computed(() => (transfusionEntre
  ? { hemoglobina: { txt: L('Entre las dos, una transfusión en urgencias el 9 sep 2026.', 'In between, a transfusion in the emergency room on Sep 9, 2026.'), sello: c.ficha?.estado_actual?.sello } }
  : {}) as Record<string, { txt: string; sello?: string }>)
const conGrafico = [...PESTANAS.flatMap((p) => p.minis.map((m) => m[0])), ...HORMONAS.map((m) => m[0])]

/* ── Historia clínica desde caso.lineas (fuente única) + PET Ga-68 de science.yml ─────────── */
const { data: ciencia } = await useAsyncData(
  `datos-science-${locale.value}`,
  () => queryCollection(`science_${locale.value || 'en'}` as keyof Collections).first() as Promise<ScienceEnCollectionItem | null>,
  { watch: [locale] },
)
const imagenGalio = computed(() => ciencia.value?.imaging ?? null)
const lineaActiva = (l: any) => /^\d+L$/i.test(l.id) && !l.fin
const fechaRangoLinea = (l: any) => {
  const ini = l.inicio ? (/^\d{4}-\d{2}-\d{2}$/.test(l.inicio) ? fechaCorta(l.inicio, lang.value) : l.inicio) : ''
  if (!l.fin) return L(`desde ${ini}`, `since ${ini}`)
  const fin = /^\d{4}-\d{2}-\d{2}$/.test(l.fin) ? fechaCorta(l.fin, lang.value) : l.fin
  return `${ini} — ${fin}`
}
</script>

<template>
  <div class="dt-raiz overflow-x-clip [--measure:58ch]">
    <div class="dt-progreso" aria-hidden="true" />
    <ClientOnly>
      <DatosPelicula :abierta="peliAbierta" :eventos="eventos" :lineas="lineas" :series="seriesPeli" :contexto="contexto"
                     :desde="rangoPeli[0]" :hasta="rangoPeli[1]" :diagnostico="fechaDx" :hoy="hoy" :t="peliT"
                     :sello="c.analiticas.sello" :lang="lang" @cerrar="cerrarPeli" @ver="verDatosDesdePeli" @fecha="fechaPeli" />
    </ClientOnly>

    <section class="section-spacing !pt-6 sm:!pt-10" :aria-label="L('El caso en datos', 'The case in data')">
      <div class="section-wide">
        <!-- Franja condicional «Read in English» (solo cliente cuando navigator.language empieza por en) -->
        <ClientOnly>
          <div v-if="mostrarAvisoEn" class="dt-en-banner" role="region" :aria-label="L('Idioma disponible', 'Language available')">
            <NuxtLink :to="localePath('/datos', 'en')" class="dt-en-banner__link" @click="trackIdioma('es', 'en', 'datos')">
              Reading in English? Open the English version (/en/data)
              <Icon name="ph:arrow-right" class="w-4 h-4 shrink-0" aria-hidden="true" />
            </NuxtLink>
            <button type="button" class="dt-en-banner__x" aria-label="Dismiss English banner" @click="cerrarAvisoEn">
              <Icon name="ph:x-bold" class="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </ClientOnly>

        <PageHeader
          variante="pagina"
          :title="L('El caso en datos', 'The case in data')"
          :subtitle="L('Resumen clínico de 60 segundos, analíticas desde 2021 y muestras disponibles. Cada cifra con su fuente.', '60-second clinical summary, labs since 2021 and available samples. Every number with its source.')"
        >
          <div class="mt-3 flex flex-wrap items-center gap-x-4">
            <ActualizadoEl :fecha="c.actualizado" />
            <a href="/datos/caso.json" download class="dt-json-link inline-flex items-center min-h-[44px] font-mono text-2xs uppercase tracking-[0.12em] underline underline-offset-2" @click="trackDatosJson()">{{ L('Descargar los datos (JSON)', 'Download data (JSON)') }}</a>
          </div>
        </PageHeader>

        <p class="dt-aviso">
          <Icon name="ph:info-fill" class="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{{ L('Resumen de sus informes, como apoyo a la decisión. No es diagnóstico ni consejo médico. Solo se marca lo que no está cotejado con el informe original: inferido, lo dice Miriam o sin verificar.', 'A summary of her reports, as decision support. Not a diagnosis or medical advice. Only what is not checked against the original report gets a label: inferred, per Miriam or unverified.') }}</span>
        </p>

        <section v-if="dx" class="dt-dx" :aria-label="L('Diagnóstico', 'Diagnosis')">
          <p class="dt-dx__v">{{ dxCorto }} <DatosSello :s="dx.sello" :lang="lang" /></p>
          <NuxtLink :to="localePath('/ciencia')" class="dt-dx__link">
            {{ L('Perfil anatomopatológico y molecular en La ciencia', 'Pathology and molecular profile on The science page') }}
            <Icon name="ph:arrow-right" class="w-4 h-4 shrink-0" aria-hidden="true" />
          </NuxtLink>
        </section>

        <!-- Única barra sticky (top: 0, ≤52 px) con 6 chips + conmutador de idioma fijo a la derecha -->
        <nav class="dt-barra" :aria-label="L('Secciones', 'Sections')">
          <div class="dt-barra__chips">
            <a v-for="[id, es, en] in SECCIONES" :key="id" :href="`#${id}`" class="dt-chip" @click="clicSalto($event, id)" :aria-current="activa === id ? 'true' : undefined"
               :ref="(el) => { if (el && activa === id) chipActivo = el as HTMLElement }">{{ L(es, en) }}</a>
          </div>
          <button type="button" class="dt-barra__lang" :aria-label="locale === 'en' ? 'ES · Español' : 'EN · English'" @click="cambiarIdiomaBarra">
            {{ locale === 'en' ? 'ES' : 'EN' }}
          </button>
        </nav>

        <!-- 1 · Hoy (resumen 60 s, SIEMPRE abierto) -->
        <section id="s-hoy" class="dt-sec" aria-labelledby="h-hoy">
          <h2 id="h-hoy" class="h2-seccion mb-3">{{ L('Hoy, en 60 segundos', 'Today, in 60 seconds') }}</h2>

          <ul class="dt-eleg" :aria-label="L('Estado clínico y elegibilidad', 'Clinical status and eligibility')">
            <li>
              <span class="dt-eleg__k">{{ L('Línea actual', 'Current line') }}</span>
              <span class="dt-eleg__v nums">{{ cifraTrat.valor }}</span>
              <span class="dt-eleg__f">{{ cifraTrat.detalle }} · {{ cifraTrat.fecha }}</span>
              <span v-if="cifraTrat.enCurso" class="dt-eleg__nota">{{ L('continuidad post-C1D1 inferida', 'post-C1D1 continuity inferred') }}</span>
            </li>
            <li v-if="ecog">
              <span class="dt-eleg__k">ECOG</span>
              <span class="dt-eleg__v nums">{{ T(ecog.valor) }}</span>
              <span class="dt-eleg__f nums">{{ fechaCorta(ecog.fecha, lang) }}<ClientOnly>{{ diasDesde(ecog.fecha) }}</ClientOnly></span>
              <DatosSello :s="ecog.sello" :lang="lang" />
            </li>
            <li v-if="snc" class="dt-eleg--ancha">
              <span class="dt-eleg__k">{{ L('Sistema nervioso central', 'Central nervous system') }}</span>
              <span class="dt-eleg__lista">{{ L('RM craneal sin diseminación metastásica intracraneal', 'Cranial MRI with no intracranial metastatic spread') }}</span>
              <span class="dt-eleg__f nums">{{ fechaCorta(fechaRmCraneal, lang) }}<ClientOnly>{{ diasDesde(fechaRmCraneal) }}</ClientOnly></span>
            </li>
            <li v-if="nunca" class="dt-eleg--ancha">
              <span class="dt-eleg__k">{{ L('Nunca ha recibido', 'Never received') }}</span>
              <span class="dt-eleg__lista">{{ (nunca.valor as Texto[]).map((x) => T(x).split(' (')[0]).join(' · ') }}</span>
              <span class="dt-eleg__nota">{{ L('4L incluye exposición a ADC de topoisomerasa I (Dato-DXd)', '4L includes exposure to topoisomerase I ADC (Dato-DXd)') }}</span>
            </li>
          </ul>
          <p class="dt-lineas-res">{{ L('Líneas:', 'Lines:') }} {{ resumenLineas }}</p>

          <!-- 6 KPIs fijos en rejilla par (2×3 móvil, 3×2 desktop) -->
          <div class="dt-cifras dt-cifras--seis">
            <a v-if="pCa" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'tumorales_higado' })">
              <DatosCifraClave etiqueta="CA 15-3" :valor="valCaso(pCa, lang)" :unidad="unidadTxt(ca!.unidad)" :fuera="pCa.fuera"
                               :detalle="detalleKpi(ca, lsnTxt(pCa))"
                               :fecha="fechaCorta(pCa.f, lang)" sello="extraido"
                               :serie="mini12(ca).serie" :formas="mini12(ca).formas" :bandas="mini12(ca).bandas" :supuestas="mini12(ca).supuestas"
                               :previo="previoKpi(ca)" :lang="lang" />
            </a>
            <a v-if="pLdh" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'tumorales_higado' })">
              <DatosCifraClave etiqueta="LDH" :valor="valCaso(pLdh, lang)" :unidad="unidadTxt(ldh!.unidad)" :fuera="pLdh.fuera"
                               :detalle="detalleKpi(ldh, lsnTxt(pLdh))"
                               :fecha="fechaCorta(pLdh.f, lang)" sello="extraido"
                               :serie="mini12(ldh).serie" :formas="mini12(ldh).formas" :bandas="mini12(ldh).bandas" :supuestas="mini12(ldh).supuestas"
                               :previo="previoKpi(ldh)" :lang="lang" />
            </a>
            <a v-if="pFa" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'tumorales_higado' })">
              <DatosCifraClave :etiqueta="L('Fosfatasa alcalina (FA)', 'Alkaline phosphatase (ALP)')" :valor="valCaso(pFa, lang)" :unidad="unidadTxt(fa!.unidad)" :fuera="pFa.fuera"
                               :detalle="detalleKpi(fa, lsnTxt(pFa))"
                               :fecha="fechaCorta(pFa.f, lang)" sello="extraido"
                               :serie="mini12(fa).serie" :formas="mini12(fa).formas" :bandas="mini12(fa).bandas" :supuestas="mini12(fa).supuestas"
                               :previo="previoKpi(fa)" :lang="lang" />
            </a>
            <a v-if="pAst" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'tumorales_higado' })">
              <DatosCifraClave :etiqueta="L('AST / ALT', 'AST / ALT')" :valor="astValor" :unidad="imgDicTxt.lsnUnit"
                               :fuera="pAst.fuera" :detalle="detalleKpi(ast, `AST ${n(pAst.v)} · ALT ${pAlt ? n(pAlt.v) : '—'} ${unidadTxt(ast!.unidad)}`)"
                               :fecha="fechaCorta(pAst.f, lang)" sello="extraido"
                               :serie="mini12(ast, true).serie" :formas="mini12(ast, true).formas" :bandas="mini12(ast, true).bandas" :supuestas="mini12(ast, true).supuestas"
                               :previo="previoKpi(ast, true)" :lang="lang" />
            </a>
            <a v-if="pHb" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'medula_funcion' })">
              <DatosCifraClave :etiqueta="L('Hemoglobina', 'Hemoglobin')" :valor="n(pHb.v)" :unidad="unidadTxt(hb!.unidad)" :fuera="pHb.fuera"
                               :detalle="detalleKpi(hb)"
                               :fecha="fechaCorta(pHb.f, lang)" sello="extraido"
                               :serie="mini12(hb).serie" :formas="mini12(hb).formas" :bandas="mini12(hb).bandas" :supuestas="mini12(hb).supuestas"
                               :previo="previoKpi(hb)"
                               :nota="transfusionEntre ? L('Entre las dos, una transfusión en urgencias el 9 sep 2026.', 'In between, a transfusion in the emergency room on Sep 9, 2026.') : ''"
                               :nota-sello="c.ficha?.estado_actual?.sello" :lang="lang" />
            </a>
            <a v-if="pLinf" href="#s-evo" class="dt-cifra-link" @click="clicSalto($event, 's-evo', () => { pestana = 'medula_funcion' })">
              <DatosCifraClave :etiqueta="L('Linfocitos abs.', 'Abs. lymphocytes')" :valor="n(pLinf.v)" :unidad="unidadTxt(linf!.unidad)" :fuera="pLinf.fuera"
                               :detalle="detalleKpi(linf)"
                               :fecha="fechaCorta(pLinf.f, lang)" sello="extraido"
                               :serie="mini12(linf).serie" :formas="mini12(linf).formas" :bandas="mini12(linf).bandas" :supuestas="mini12(linf).supuestas"
                               :previo="previoKpi(linf)" :lang="lang" />
            </a>
          </div>
          <p class="dt-pie">{{ L('Minilíneas: últimos 12 valores. En gris, el rango normal de cada informe; rayado, el habitual del laboratorio si falta en el informe. ▲▼ fuera de rango; ◆ marcado en el informe.', 'Sparklines: last 12 values. In gray, each report’s normal range; hatched, the lab’s usual one when missing. ▲▼ out of range; ◆ flagged on report.') }}</p>

          <!-- 6 chips de función de órganos y médula -->
          <section v-if="funcion.length" class="dt-funcion" aria-labelledby="h-funcion">
            <h3 id="h-funcion" class="dt-funcion__t">{{ L('Función de órganos y médula ósea', 'Organ and bone marrow function') }}<template v-if="fechaFuncion"> · <span class="nums">{{ fechaCorta(fechaFuncion, lang) }}</span></template> <DatosSello s="extraido" :lang="lang" /></h3>
            <ul class="dt-funcion__lista">
              <li v-for="x in funcion" :key="x.k">
                <button type="button" class="dt-funcion__item" @click="irAPrueba(x.k, x.p.f)">
                  <span class="dt-funcion__n">{{ x.nombre }}</span>
                  <span class="dt-funcion__v nums"><span v-if="x.p.fuera" class="dt-funcion__f" aria-hidden="true">{{ x.p.fuera === 'bajo' ? '▼' : x.p.fuera === 'alto' ? '▲' : '◆' }}</span>{{ valCaso(x.p, lang) }} <span class="dt-funcion__u">{{ unidadTxt(x.a.unidad) }}</span></span>
                  <DatosRangoBarra :p="x.p" :lang="lang" />
                  <span v-if="!fechaFuncion" class="dt-funcion__d nums">{{ fechaCorta(x.p.f, lang) }}</span>
                  <span class="sr-only">{{ lecturaFuncion(x) }}</span>
                </button>
              </li>
            </ul>
          </section>

          <!-- Imagen 1 dic 2026 (TC/RM y PET separados) + A vigilar -->
          <div class="dt-resumen-par">
            <div class="dt-panel-sec">
              <h3 class="dt-panel-sec__t">{{ L('Imagen del 1 dic 2026 (sin RECIST formal)', '1 Dec 2026 imaging (no formal RECIST)') }}</h3>
              <dl class="dt-mod-lista">
                <div>
                  <dt>{{ L('TC tórax-abdomen-pelvis', 'CT chest-abdomen-pelvis') }}</dt>
                  <dd>{{ imgDicTxt.tc }}</dd>
                </div>
                <div>
                  <dt>{{ L('RM mama y columna', 'Breast & spine MRI') }}</dt>
                  <dd>{{ imgDicTxt.rm }}</dd>
                </div>
                <div>
                  <dt>{{ L('PET-TC 18F-FDG', '18F-FDG PET-CT') }}</dt>
                  <dd>{{ L('Reducción global del índice metabólico en mama derecha, hueso e hígado, sin lesiones óseas nuevas claras. Nuevos hallazgos pulmonares a seguir.', 'Overall drop in metabolic activity in right breast, bone and liver, with no clearly new bone lesions. New lung findings to follow.') }}</dd>
                </div>
              </dl>
            </div>
            <div class="dt-panel-sec">
              <h3 class="dt-panel-sec__t">{{ L('A vigilar', 'To monitor') }}</h3>
              <ul class="dt-vigilar">
                <li><strong>{{ L('Pulmón:', 'Lung:') }}</strong> {{ L('TC sin nódulos significativos frente a PET-FDG con nuevos hallazgos a seguir. Espirometría basal (4 oct 2026): DLCO 52,2 %, FEV1 60,9 %.', 'CT without significant nodules vs FDG-PET with new findings to follow. Baseline spirometry (4 Oct 2026): DLCO 52.2%, FEV1 60.9%.') }}</li>
                <li><strong>{{ L('Columna:', 'Spine:') }}</strong> {{ L('copia impresa pág. 1 de 2 (falta pág. 2); extensión epidural anterior leve en D1, D11 y L5; discrepancia de numeración D11 (hoja RECIST) vs D12 (RM).', 'printed copy page 1 of 2 (page 2 missing); slight anterior epidural extension at D1, D11 and L5; D11 (RECIST sheet) vs D12 (MRI) numbering discrepancy.') }}</li>
                <li><strong>{{ L('Anexos:', 'Adnexa:') }}</strong> {{ L('hipermetabolismo heterogéneo en PET-FDG del 1 dic 2026; se sugiere correlato clínico.', 'heterogeneous hypermetabolism on 1 Dec 2026 FDG-PET; clinical correlation suggested.') }}</li>
                <li><strong>{{ L('Reservorio venoso:', 'Venous port:') }}</strong> {{ L('recambiado en oct 2026.', 'replaced in Oct 2026.') }} <NuxtLink :to="localePath('reservorio')" class="dt-link">{{ L('Ver historial', 'View history') }}</NuxtLink></li>
              </ul>
            </div>
          </div>

          <div class="mt-4">
            <DatosQueCambio ref="queCambio" :grupos="grupos" :nombres="nombresCortos" :entre="entreAnaliticas" :notas="notasCambio"
                            :con-grafico="conGrafico" :basal4l="BASAL_4L" :lang="lang" @ir="irAPrueba" @modo="trackDatosCambio($event)" />
          </div>
        </section>

        <!-- 2 · Qué buscamos (siempre abierto, doble .btn-secondary sin coral) -->
        <section v-if="hayPeticiones" id="que-buscamos" class="dt-sec" aria-labelledby="h-busca">
          <h2 id="h-busca" class="h2-seccion mb-3">{{ L('Qué buscamos', 'What we’re looking for') }}</h2>
          <QueBuscamos :fuente="seBusca" doble-cta />
        </section>

        <!-- 3 · Imagen separada por equipo y trazador (pliegue progresivo en ≤720 px) -->
        <section v-if="(em.recist ?? []).length" id="s-higado" class="dt-sec" aria-labelledby="h-carga">
          <details ref="detHigado" open class="dt-sec-det">
            <summary class="dt-sec-det__sum">
              <h2 id="h-carga" class="h2-seccion dt-sec-det__tit">{{ L('Imagen y carga tumoral', 'Imaging & tumor burden') }}</h2>
              <span class="dt-sec-det__meta nums">{{ L('4L · 1 dic 2026 (TC/RM/PET)', '4L · 1 Dec 2026 (CT/MRI/PET)') }}</span>
            </summary>
            <div class="dt-sec-det__body">
              <p class="dt-nota">{{ L('Cada equipo y cada trazador se muestran por separado. No se comparan medidas ni captaciones entre distintos escáneres o trazadores.', 'Each scanner and tracer is shown separately. Measurements and uptake are never compared across different scanners or tracers.') }}</p>
              <div class="dt-pestanas" role="group" :aria-label="L('Cohorte de imagen', 'Imaging cohort')">
                <button type="button" class="dt-pestana" :aria-pressed="pestanaImg === '4l'" @click="pestanaImg = '4l'">
                  <span v-if="pestanaImg === '4l'" class="dt-pastilla" aria-hidden="true" />{{ L('4L · Equipo C', '4L · Scanner C') }}
                </button>
                <button type="button" class="dt-pestana" :aria-pressed="pestanaImg === '3l'" @click="pestanaImg = '3l'">
                  <span v-if="pestanaImg === '3l'" class="dt-pastilla" aria-hidden="true" />{{ L('Histórico 3L · Equipo B', 'Archive 3L · Scanner B') }}
                </button>
                <button type="button" class="dt-pestana" :aria-pressed="pestanaImg === 'ga'" @click="pestanaImg = 'ga'">
                  <span v-if="pestanaImg === 'ga'" class="dt-pastilla" aria-hidden="true" />{{ L('68Ga-DOTATOC', '68Ga-DOTATOC') }}
                </button>
              </div>

              <!-- 4L · Equipo C -->
              <div v-show="pestanaImg === '4l'" class="dt-img-panel">
                <div class="dt-resumen-par">
                  <div class="dt-panel-sec">
                    <h3 class="dt-panel-sec__t">{{ L('Morfología: TC y RM (basal 2–5 oct vs 1 dic 2026)', 'Morphology: CT & MRI (2–5 Oct baseline vs 1 Dec 2026)') }}</h3>
                    <p class="dt-nota">{{ imgDicTxt.basal }}</p>
                    <p class="dt-nota">{{ imgDicTxt.control }}</p>
                  </div>
                  <div class="dt-panel-sec" v-if="petDic">
                    <h3 class="dt-panel-sec__t">{{ L('Metabolismo: PET-TC 18F-FDG · 1 dic 2026', 'Metabolism: 18F-FDG PET-CT · 1 Dec 2026') }} <DatosSello :s="petDic.sello" :lang="lang" /></h3>
                    <p class="dt-pet__v">{{ T(petDic.resumen) }}</p>
                  </div>
                </div>
              </div>

              <!-- Histórico 3L · Equipo B (siempre en DOM para test-cifras-datos y SEO) -->
              <div v-show="pestanaImg === '3l'" class="dt-img-panel">
                <p class="dt-nota">{{ L('Estudios del ensayo anterior (jul–sep 2026, otro centro y otro equipo). No comparables con 4L.', 'Previous trial scans (Jul–Sep 2026, different center and scanner). Not comparable with 4L.') }}</p>
                <div class="rejilla-par dt-carga-par">
                  <DatosCargaTumoral :recist="em.recist" :volumen="em.volumen ?? []" :lang="lang" />
                  <div>
                    <p class="dt-pie">{{ L('RECIST: informe del radiólogo', 'RECIST: radiologist’s report') }} <DatosSello :s="em.recist[0].sello" :lang="lang" /> · {{ L('Volumen: modelo de segmentación sobre los mismos TC, sin validar por radiología.', 'Volume: segmentation model on the same CT scans, not validated by radiology.') }}</p>
                    <ul v-if="pets3L.length" class="dt-busca mt-3">
                      <li v-for="p in pets3L" :key="p.fecha"><span class="nums">{{ fechaCorta(p.fecha, lang) }}</span> · {{ T(p.resumen) }} <DatosSello :s="p.sello" :lang="lang" /></li>
                    </ul>
                  </div>
                </div>
                <details class="dt-det">
                  <summary>{{ L('Lesión a lesión (3L)', 'Lesion by lesion (3L)') }}</summary>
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
              </div>

              <!-- 68Ga-DOTATOC (siempre presente en DOM estático para #s-pet y test-ciencia-pro §5) -->
              <div v-show="pestanaImg === 'ga'" class="dt-img-panel">
                <p class="dt-nota">{{ L('Trazador distinto (receptores de somatostatina), realizado antes de aparecer las lesiones hepáticas.', 'Different tracer (somatostatin receptors), performed before the liver lesions appeared.') }}</p>
              </div>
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
            </div>
          </details>
        </section>

        <!-- 4 · Evolución sincronizada + ?peli=1 + 2 pestañas de analíticas -->
        <section id="s-evo" class="dt-sec" aria-labelledby="h-evo">
          <details ref="detEvo" open class="dt-sec-det">
            <summary class="dt-sec-det__sum">
              <h2 id="h-evo" class="h2-seccion dt-sec-det__tit">{{ L('Evolución', 'Clinical course') }}</h2>
              <span class="dt-sec-det__meta nums">{{ L('45 pruebas · jul 2021–dic 2026', '45 tests · Jul 2021–Dec 2026') }}</span>
            </summary>
            <div class="dt-sec-det__body">
              <div class="dt-controles">
                <div class="dt-vistas" role="group" :aria-label="L('Ventana de tiempo', 'Time window')">
                  <button v-for="[k, es, en] in VENTANAS" :key="k" type="button" class="dt-vista" :aria-pressed="ventana === k" @click="parar(); ventana = k">{{ L(es, en) }}</button>
                </div>
                <button type="button" class="btn-dark min-h-[44px]" aria-haspopup="dialog" @click="abrirPeli($event, 'evo')">
                  <Icon name="ph:play-circle-fill" class="w-4 h-4 shrink-0" aria-hidden="true" />
                  {{ L('Ver el caso en el tiempo', 'See the case over time') }}
                </button>
              </div>

              <div v-if="cabezal != null" class="dt-reloj-fila">
                <p class="dt-reloj nums" aria-live="off">{{ fechaCorta(new Date(cabezal).toISOString().slice(0, 10), lang) }}</p>
                <button type="button" class="btn-dark min-h-[44px]" :aria-pressed="reproduciendo" @click="reproducir">
                  <Icon :name="reproduciendo ? 'ph:pause-fill' : 'ph:play-fill'" class="w-4 h-4" aria-hidden="true" />
                  {{ reproduciendo ? L('Pausa', 'Pause') : L('Seguir', 'Resume') }}
                </button>
                <button type="button" class="btn-secondary min-h-[44px]" @click="parar()">{{ L('Parar', 'Stop') }}</button>
              </div>

              <DatosLineaTiempo :eventos="eventos" :lineas="lineas" :desde="rango[0]" :hasta="rango[1]" :hoy="hoy" :lang="lang" :cabezal="cabezal" :etapa="etapaSel" @etapa="etapaSel = $event" />

              <h3 class="dt-h3">{{ L('Analíticas', 'Labs') }}</h3>
              <p class="dt-nota">{{ imgDicTxt.evoNota }}</p>

              <div class="dt-pestanas" role="group" :aria-label="L('Grupo de pruebas', 'Test group')">
                <button v-for="p in PESTANAS" :key="p.k" type="button" class="dt-pestana" :aria-pressed="pestana === p.k" aria-controls="dt-minis" @click="irPestana(p.k)">
                  <span v-if="pestana === p.k" class="dt-pastilla" aria-hidden="true" />
                  <span class="dt-pestana__txt">{{ L(p.es, p.en) }}</span>
                </button>
              </div>

              <div class="dt-vista-analiticas">
                <div id="dt-minis" class="dt-minis" :class="{ 'dt-minis--tres': tres(minisVista.length) }" aria-live="polite">
                  <DatosMiniSerie v-for="m in minisVista" :key="m.a!.key" :a="m.a!" :nombre="m.nombre" :modo="m.modo" :sin-banda="m.sinBanda"
                                  :resalta="etapaSel" :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                                  @cursor="parar(); cursor = $event" />
                </div>
                <p v-if="pestana === 'tumorales_higado'" class="dt-pie">
                  {{ L('Nota CA 15-3: el valor 215,4 U/mL aparece en dos extracciones de agosto (12 ago 2026 y 19 ago 2026); pendiente de cotejar ambos informes originales para confirmar si es duplicado.', 'CA 15-3 note: 215.4 U/mL appears on two August draws (12 Aug 2026 and 19 Aug 2026); pending review of both original reports to confirm whether it is a duplicate.') }}
                </p>
                <details v-if="minisPlegados.length" :key="pestana" class="dt-det" :open="plegadosAbiertos" @toggle="plegadosAbiertos = ($event.target as HTMLDetailsElement).open">
                  <summary>{{ L(`${minisPlegados.length} pruebas más`, `${minisPlegados.length} more tests`) }}</summary>
                  <DatosCintaHigado v-if="pestana === 'tumorales_higado' && cintaHigadoFilas.length" :filas="cintaHigadoFilas"
                                    :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                                    @cursor="parar(); cursor = $event" />
                  <p v-if="pestana === 'medula_funcion'" class="dt-pie">{{ L('El cociente neutrófilos/linfocitos (NLR) solo llega hasta el 30 abr 2026 en los informes extraídos.', 'Neutrophil-to-lymphocyte ratio (NLR) only goes up to 30 Apr 2026 in the extracted reports.') }}</p>
                  <div class="dt-minis" :class="{ 'dt-minis--tres': tres(minisPlegados.length) }">
                    <DatosMiniSerie v-for="m in minisPlegados" :key="m.a!.key" :a="m.a!" :nombre="m.nombre" :modo="m.modo" :sin-banda="m.sinBanda"
                                    :resalta="etapaSel" :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                                    @cursor="parar(); cursor = $event" />
                  </div>
                </details>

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
                </div>

                <details class="dt-det" :open="hormonasAbiertas" @toggle="hormonasAbiertas = ($event.target as HTMLDetailsElement).open">
                  <summary>{{ L('Hormonas y perfil tiroideo (series sin datos recientes)', 'Hormones & thyroid (older series)') }}</summary>
                  <p class="dt-pie">{{ L('TSH y T4 libre llegan hasta el 16 sep 2026; estradiol, FSH y LH hasta el 22 abr 2026. FSH y estradiol van sin banda de referencia.', 'TSH and free T4 run through 16 Sep 2026; estradiol, FSH and LH through 22 Apr 2026. FSH and estradiol are plotted without a reference band.') }}</p>
                  <div class="dt-minis">
                    <DatosMiniSerie v-for="m in hormonasMinis" :key="m.a!.key" :a="m.a!" :nombre="m.nombre" :modo="m.modo" :sin-banda="m.sinBanda"
                                    :resalta="etapaSel" :desde="rango[0]" :hasta="rango[1]" :contexto="contexto" :cursor="cursor" :cabezal="cabezal" :lang="lang"
                                    @cursor="parar(); cursor = $event" />
                  </div>
                </details>
              </div>
              <p class="dt-pie"><DatosSello :s="c.analiticas.sello" :lang="lang" /> {{ L('Cómo se leen y fechan: en «Fuentes y método».', 'How they are read and dated: under “Sources and method”.') }}</p>
            </div>
          </details>
        </section>

        <!-- 5 · Tejido y cambio fenotípico longitudinal (#s-tejido) -->
        <section id="s-tejido" class="dt-sec" aria-labelledby="h-tejido">
          <details ref="detTejido" open class="dt-sec-det">
            <summary class="dt-sec-det__sum">
              <h2 id="h-tejido" class="h2-seccion dt-sec-det__tit">{{ L('Tejido y muestras', 'Tissue and samples') }}</h2>
              <span class="dt-sec-det__meta">{{ imgDicTxt.tejidoMeta }}</span>
            </summary>
            <div class="dt-sec-det__body">
              <p v-if="sinFresco" class="dt-resumen-tejido">
                <strong>{{ T(sinFresco.muestra) }}:</strong> {{ T(sinFresco.estado) }}
                <DatosSello :s="sinFresco.sello" :lang="lang" />
              </p>

              <!-- Tabla longitudinal de receptores (escritorio) / fichas (móvil) -->
              <div v-if="tablaBiopsias.length" class="mb-4">
                <h3 class="dt-h3">{{ L('Evolución del fenotipo por biopsia', 'Phenotype evolution by biopsy') }}</h3>
                <div class="dt-bio-tabla" role="region" :aria-label="L('Tabla de receptores por muestra', 'Receptor table by sample')">
                  <table class="data-table dt-compacta">
                    <thead>
                      <tr>
                        <th>{{ L('Marcador', 'Marker') }}</th>
                        <th>{{ L('Primario / hueso / hígado', 'Primary / bone / liver') }}</th>
                        <th>{{ L('Nota', 'Note') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="r in tablaBiopsias" :key="T(r.marcador)">
                        <td class="col-marker">{{ T(r.marcador) }} <DatosSello :s="r.sello" :lang="lang" /></td>
                        <td class="nums">{{ T(r.valor) }}</td>
                        <td>{{ T(r.detalle) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <ul class="dt-bio-fichas">
                  <li v-for="r in tablaBiopsias" :key="T(r.marcador)" class="dt-tarjeta">
                    <p class="dt-tarjeta__t">{{ T(r.marcador) }} <DatosSello :s="r.sello" :lang="lang" /></p>
                    <p class="dt-tarjeta__l nums"><span>{{ L('Resultado', 'Result') }}</span> {{ T(r.valor) }}</p>
                    <p class="dt-tarjeta__det">{{ T(r.detalle) }}</p>
                  </li>
                </ul>
              </div>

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
            </div>
          </details>
        </section>

        <!-- 6 · Historia de tratamientos desde caso.lineas (fuente única, cerrada de entrada) -->
        <section class="dt-sec" :aria-label="L('Historia de tratamientos', 'Treatment history')">
          <details ref="detHistoria" id="s-historia" class="dt-det">
            <summary>{{ $t('ciencia.treatment_history') }}</summary>
            <p class="dt-nota">{{ L('Cada línea de tratamiento procede directamente de caso.json, con su fecha, motivo de cierre y sello de evidencia.', 'Each treatment line comes directly from caso.json, with its dates, reason for stopping and evidence seal.') }}</p>
            <ol class="dt-hist">
              <li v-for="l in lineas" :key="l.id" class="dt-hist__item">
                <span class="dt-hist__linea" :class="{ 'dt-hist__linea--activa': lineaActiva(l) }">{{ l.id }}</span>
                <div class="dt-hist__texto">
                  <p class="dt-hist__reg">
                    <span>{{ T(l.tratamiento) }}</span>
                    <span :class="['status-badge', lineaActiva(l) ? 'status-badge--curso' : 'status-badge--hecho']">{{ lineaActiva(l) ? L('Activo', 'Active') : L('Completado', 'Completed') }}</span>
                    <DatosSello :s="l.sello" :lang="lang" />
                  </p>
                  <p class="dt-hist__res nums">{{ fechaRangoLinea(l) }}<template v-if="l.motivo_fin"> · {{ T(l.motivo_fin) }}</template></p>
                  <p v-if="l.nota" class="dt-hist__res">{{ T(l.nota) }}</p>
                </div>
              </li>
            </ol>
          </details>
        </section>

        <!-- Enlaces a /herramientas y /reservorio (contratos test-salud-estatica §10d) -->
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

        <!-- Vitrina (se mueve a /datos/otra-vista en PR3) -->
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
            <p class="dt-nota">{{ L('Del diagnóstico a hoy, a pantalla completa.', 'From diagnosis to today, full screen.') }}</p>
            <div class="dt-controles">
              <button type="button" class="btn-dark min-h-[44px]" aria-haspopup="dialog" @click="abrirPeli($event, 'vitrina')">
                <Icon name="ph:film-strip-fill" class="w-4 h-4" aria-hidden="true" />
                {{ L('Ver el caso en el tiempo', 'See the case over time') }}
              </button>
              <button type="button" class="btn-secondary min-h-[44px]" :aria-pressed="reproduciendo" @click="reproducirDesdeVitrina">
                <Icon :name="reproduciendo ? 'ph:pause-fill' : 'ph:play-fill'" class="w-4 h-4" aria-hidden="true" />
                {{ reproduciendo ? L('Pausa', 'Pause') : cabezal != null ? L('Seguir', 'Resume') : L('Reproducir la evolución', 'Play the course') }}
              </button>
              <button type="button" class="dt-sonido" :aria-pressed="sonido.activo.value" @click="sonido.alternar()">
                <Icon :name="sonido.activo.value ? 'ph:speaker-high-fill' : 'ph:speaker-slash'" class="w-4 h-4" aria-hidden="true" />
                {{ sonido.activo.value ? L('Con sonido', 'Sound on') : L('Escuchar el CA 15-3', 'Hear CA 15-3') }}
              </button>
            </div>
          </section>
        </div>

        <!-- Fuentes y método -->
        <section class="dt-sec dt-plegados" :aria-label="L('Más detalle', 'More detail')">
          <p class="dt-molecular">
            {{ L('El diagnóstico completo, los receptores y el perfil molecular los tienes en', 'You’ll find the full diagnosis, receptors and molecular profile on') }}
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
.dt-en-banner { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-8); margin-bottom: var(--sp-12); padding: var(--sp-8) var(--sp-12); border-radius: var(--radius-btn); border: 1px solid var(--trazo-medio); background: var(--color-bg-card); }
.dt-en-banner__link { display: inline-flex; align-items: center; gap: var(--sp-8); min-height: var(--control-min); font: 600 var(--texto-xs)/1.3 var(--font-body); color: var(--texto-1); text-decoration: underline; text-underline-offset: 2px; }
.dt-en-banner__x { flex: none; display: inline-flex; align-items: center; justify-content: center; width: var(--control-min); height: var(--control-min); border-radius: var(--radius-pill); color: var(--texto-1); }
.dt-json-link { color: var(--texto-1); }
.dt-aviso { display: flex; gap: var(--sp-8); align-items: flex-start; font: 500 var(--texto-xs)/1.45 var(--font-body); color: var(--color-text);
  background: var(--color-bg-card); border-radius: var(--radius-btn); padding: var(--sp-12); margin: 0 0 var(--sp-8); max-width: var(--measure); }
.dt-progreso { display: none; }
@supports (animation-timeline: scroll()) {
  .dt-progreso { display: block; position: fixed; left: 0; right: 0; top: 0; height: 3px; z-index: 60;
    background: var(--color-miriam); transform-origin: 0 50%; animation: dt-avanza linear both; animation-timeline: scroll(root); }
  @keyframes dt-avanza { from { transform: scaleX(0); } to { transform: scaleX(1); } }
}
.dt-barra { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: var(--sp-8); min-height: 50px;
  margin: var(--sp-12) calc(var(--sp-16) * -1) 0; padding: var(--sp-4) var(--sp-16);
  background: var(--color-bg); border-bottom: 1px solid var(--trazo-suave); }
@media (min-width: 640px) { .dt-barra { margin: var(--sp-12) 0 0; padding: var(--sp-4) 0; } }
.dt-barra__chips { display: flex; flex: 1; min-width: 0; gap: var(--sp-8); overflow-x: auto; scrollbar-width: none; }
.dt-barra__chips::-webkit-scrollbar { display: none; }
.dt-barra__lang { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: var(--control-min); min-height: var(--control-min);
  border-radius: var(--radius-md); border: 1px solid var(--trazo-medio); background: var(--color-bg-card); color: var(--texto-1); font: 600 var(--texto-2xs)/1 var(--font-mono); text-transform: uppercase; }
.dt-chip { flex: none; display: inline-flex; align-items: center; min-height: var(--control-min); padding: 0 var(--sp-12); border-radius: var(--radius-pill); white-space: nowrap;
  font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); border: 1px solid var(--trazo-suave);
  transition: background var(--dur-micro), color var(--dur-micro), border-color var(--dur-micro); }
.dt-chip[aria-current='true'] { background: var(--color-text); color: var(--color-bg); border-color: var(--color-text); }
.dt-chip:focus-visible, .dt-barra__lang:focus-visible, .dt-en-banner__x:focus-visible, .dt-en-banner__link:focus-visible { outline: 2px solid var(--texto-1); outline-offset: 2px; }
.dt-cifra-link { display: block; border-radius: var(--radius-card); color: inherit; text-decoration: none; transition: transform var(--dur-micro) var(--curva-salida); }
.dt-cifra-link:active { transform: scale(0.98); }
.dt-cifra-link:focus-visible { outline: 2px solid var(--texto-1); outline-offset: 3px; }
.dt-cifra-link > * { height: 100%; }
.dt-sec { padding-top: var(--sp-24); scroll-margin-top: 60px; }
.dt-sec-det > summary { position: relative; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--sp-4) var(--sp-12);
  min-height: var(--control-min); cursor: pointer; list-style: none; border-top: 1px solid var(--trazo-suave); padding: var(--sp-12) var(--sp-24) 0 0; }
.dt-sec-det > summary::-webkit-details-marker { display: none; }
.dt-sec-det > summary::after { content: ''; position: absolute; right: 6px; top: calc(var(--sp-12) + 12px); width: 9px; height: 9px; border-right: 2px solid var(--texto-1);
  border-bottom: 2px solid var(--texto-1); transform: rotate(45deg); transition: transform var(--dur-micro) var(--curva-salida); }
.dt-sec-det[open] > summary::after { transform: rotate(-135deg) translateY(-2px); }
.dt-sec-det__tit { margin: 0; }
.dt-sec-det__meta { font: 600 var(--texto-xs)/1.3 var(--font-mono); color: var(--texto-2); }
.dt-sec-det__body { padding-top: var(--sp-12); }
.dt-h3 { font: 700 var(--texto-base)/1.3 var(--font-body); color: var(--color-text); margin: var(--sp-16) 0 var(--sp-8); }
.dt-nota { font: 400 var(--texto-xs)/1.5 var(--font-body); color: var(--color-text-soft); margin: 0 0 var(--sp-8); max-width: var(--measure); }
.dt-pie { font: 400 var(--texto-xs)/1.5 var(--font-body); color: var(--color-text-soft); margin: var(--sp-8) 0 0; max-width: var(--measure); }
.dt-link { color: var(--color-miriam); text-decoration: underline; text-underline-offset: 2px; }
.dt-eleg { list-style: none; margin: 0 0 var(--sp-8); padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-8); }
@media (min-width: 900px) { .dt-eleg { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--sp-12); } }
.dt-eleg li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--sp-8); padding: var(--sp-12); border-radius: var(--radius-btn); border: 1px solid var(--trazo-suave); background: var(--color-bg); min-width: 0; }
.dt-eleg--ancha { grid-column: span 2; }
@media (min-width: 900px) { .dt-eleg--ancha { grid-column: span 1; } }
.dt-eleg__k { width: 100%; font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); }
.dt-eleg__v { font: 700 var(--texto-xl)/1.1 var(--font-display); color: var(--color-text); }
.dt-eleg__f { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-eleg__nota { width: 100%; font: 500 var(--texto-xs)/1.35 var(--font-body); color: var(--texto-2); }
.dt-eleg__lista { font: 500 var(--texto-xs)/1.35 var(--font-body); color: var(--color-text); }
.dt-lineas-res { margin: 0 0 var(--sp-12); font: 500 var(--texto-xs)/1.45 var(--font-body); color: var(--texto-2); max-width: var(--measure); }
.dt-cifras { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-12); }
@media (min-width: 900px) { .dt-cifras--seis { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.dt-funcion { margin-top: var(--sp-16); }
.dt-funcion__t { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-8); font: 700 var(--texto-sm)/1.3 var(--font-body); color: var(--color-text); margin: 0 0 var(--sp-8); }
.dt-funcion__t .nums { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-funcion__lista { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-8); }
@media (min-width: 900px) { .dt-funcion__lista { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.dt-funcion__lista :deep(.rb) { flex-wrap: wrap; row-gap: 2px; margin-right: -8px; }
.dt-funcion__item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; min-height: var(--control-min); text-align: left; padding: var(--sp-12); border-radius: var(--radius-btn);
  border: 1px solid var(--trazo-suave); background: var(--color-bg); color: inherit; transition: border-color var(--dur-micro); }
@media (hover: hover) { .dt-funcion__item:hover { border-color: var(--trazo-medio); } }
.dt-funcion__item:focus-visible { outline: 2px solid var(--texto-1); outline-offset: 2px; }
.dt-funcion__n { font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); }
.dt-funcion__v { font: 700 var(--texto-base)/1.2 var(--font-mono); color: var(--color-text); }
.dt-funcion__u { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-funcion__f { color: var(--color-miriam); margin-right: 2px; }
.dt-funcion__d { font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); }
.dt-resumen-par { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-12); margin-top: var(--sp-16); }
@media (min-width: 900px) { .dt-resumen-par { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.dt-panel-sec { padding: var(--sp-16); border-radius: var(--radius-card); border: 1px solid var(--trazo-suave); background: var(--color-bg-card); }
.dt-panel-sec__t { margin: 0 0 var(--sp-8); font: 700 var(--texto-sm)/1.3 var(--font-body); color: var(--texto-1); }
.dt-mod-lista { display: grid; gap: var(--sp-8); margin: 0; }
.dt-mod-lista dt { font: 700 var(--texto-xs)/1.35 var(--font-body); color: var(--texto-1); }
.dt-mod-lista dd { margin: 2px 0 0; font: 400 var(--texto-xs)/1.45 var(--font-body); color: var(--texto-2); max-width: var(--measure); }
.dt-vigilar { margin: 0; padding-left: var(--sp-16); display: grid; gap: var(--sp-8); font: 400 var(--texto-xs)/1.45 var(--font-body); color: var(--texto-1); max-width: var(--measure); }
.dt-dx { margin: var(--sp-4) 0 0; padding: var(--sp-12); border-radius: var(--radius-card); border: 1px solid var(--trazo-suave); background: var(--color-bg); }
.dt-dx__v { font: 600 var(--texto-sm)/1.4 var(--font-body); color: var(--color-text); margin: 0; max-width: var(--measure); }
.dt-dx__link { display: inline-flex; align-items: center; gap: var(--sp-8); min-height: var(--control-min); margin-top: var(--sp-4); font: 600 var(--texto-xs)/1.4 var(--font-body); color: var(--color-miriam); text-decoration: underline; text-underline-offset: 2px; }
.dt-carga-par { row-gap: 0; }
.dt-img-panel { margin-top: var(--sp-12); }
.dt-busca { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sp-8); font: 400 var(--texto-xs)/1.5 var(--font-body); color: var(--color-text); max-width: var(--measure); }
.dt-busca li { padding: var(--sp-8) var(--sp-12); border-radius: var(--radius-btn); background: var(--color-bg-card); }
.dt-pet__v { font: 400 var(--texto-sm)/1.5 var(--font-body); color: var(--color-text); margin: 0; max-width: var(--measure); }
.dt-resumen-tejido { font: 400 var(--texto-sm)/1.45 var(--font-body); color: var(--color-text); margin: 0 0 var(--sp-12); padding: var(--sp-12); border-radius: var(--radius-btn); background: var(--color-miriam-soft); max-width: var(--measure); }
.dt-bio-tabla { display: none; overflow-x: auto; border: 1px solid var(--trazo-suave); border-radius: var(--radius-btn); }
.dt-bio-fichas { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sp-8); }
@media (min-width: 700px) { .dt-bio-tabla { display: block; } .dt-bio-fichas { display: none; } }
.dt-controles { display: flex; flex-wrap: wrap; gap: var(--sp-12); align-items: center; margin-bottom: var(--sp-12); }
.dt-vistas { display: inline-flex; gap: var(--sp-4); padding: var(--sp-4); border-radius: var(--radius-pill); background: var(--color-bg-card); }
.dt-sonido { display: inline-flex; align-items: center; gap: var(--sp-8); min-height: var(--control-min); padding: 0 var(--sp-12); border-radius: var(--radius-pill);
  border: 1px solid var(--trazo-medio); color: var(--color-text); font: 600 var(--texto-xs) var(--font-body); }
.dt-sonido[aria-pressed='true'] { background: var(--color-miriam-soft); border-color: var(--color-miriam); }
.dt-sonido:focus-visible { outline: 2px solid var(--texto-1); outline-offset: 2px; }
.dt-reloj-fila { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-12); margin: 0 0 var(--sp-4); }
.dt-reloj { font: var(--tipo-cifra); font-size: clamp(28px, 8vw, 44px); letter-spacing: var(--track-cifra); color: var(--color-miriam); margin: 0; }
.dt-vitrina { margin: var(--sp-32) calc(var(--sp-16) * -1) 0; padding: var(--sp-4) var(--sp-16) var(--sp-24); background: var(--color-bg-card); border-top: 1px solid var(--trazo-suave); border-bottom: 1px solid var(--trazo-suave); }
@media (min-width: 640px) { .dt-vitrina { margin: var(--sp-32) 0 0; padding: var(--sp-8) var(--sp-24) var(--sp-24); border: 1px solid var(--trazo-suave); border-radius: var(--radius-card); } }
.dt-vitrina .dt-tarjeta { background: var(--color-bg); }
.dt-vista { font: 600 var(--texto-xs)/1 var(--font-body); padding: 0 var(--sp-12); min-height: var(--control-min); min-width: var(--control-min); border-radius: var(--radius-pill); color: var(--color-text-soft); }
.dt-vista[aria-pressed='true'] { background: var(--color-text); color: var(--color-bg); }
.dt-pestanas { display: flex; flex-wrap: wrap; gap: var(--sp-8); margin: var(--sp-4) 0 var(--sp-8); }
.dt-pestana { position: relative; isolation: isolate; font: 600 var(--texto-sm)/1.2 var(--font-body); padding: var(--sp-8) var(--sp-16); min-height: var(--control-min); border-radius: var(--radius-pill); white-space: normal; text-align: center;
  border: 1px solid var(--trazo-medio); color: var(--color-text); }
.dt-pestana[aria-pressed='true'] { border-color: transparent; }
.dt-pastilla { position: absolute; inset: -1px; z-index: -1; border-radius: inherit; background: var(--color-miriam-soft); border: 1px solid var(--color-miriam); }
.dt-vista:focus-visible, .dt-pestana:focus-visible { outline: 2px solid var(--texto-1); outline-offset: 2px; }
.dt-minis { display: grid; grid-template-columns: minmax(0, 1fr); column-gap: 28px; }
@media (min-width: 900px) { .dt-minis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1024px) { .dt-minis--tres { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.dt-det { margin-top: var(--sp-12); border-top: 1px solid var(--trazo-suave); padding-top: var(--sp-4); }
.dt-det > summary { font: 700 var(--texto-ui)/1.3 var(--font-body); color: var(--color-text); cursor: pointer; min-height: var(--control-min); display: flex; align-items: center; justify-content: space-between; gap: var(--sp-12); list-style: none; }
.dt-det > summary::-webkit-details-marker { display: none; }
.dt-det > summary::after { content: ''; flex: none; width: 9px; height: 9px; margin-right: 6px; border-right: 2px solid var(--color-miriam);
  border-bottom: 2px solid var(--color-miriam); transform: rotate(45deg) translateY(-3px); transition: transform var(--dur-micro) var(--curva-salida); }
.dt-det[open] > summary::after { transform: rotate(-135deg) translateY(-3px); }
.dt-tabla-wrap { overflow-x: auto; border: 1px solid var(--trazo-suave); border-radius: var(--radius-btn); }
.dt-tabla-wrap:focus-visible { outline: 2px solid var(--texto-1); outline-offset: 2px; }
.dt-compacta :deep(td), .dt-compacta :deep(th) { padding: 6px 10px !important; }
.dt-tarjetas { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-12); }
@media (min-width: 700px) { .dt-tarjetas { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1000px) { .dt-tarjetas { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.dt-tarjeta { background: var(--color-bg-card); border: 1px solid var(--trazo-suave); border-radius: var(--radius-card); padding: var(--sp-12); min-width: 0; }
.dt-tarjeta--ancha { grid-column: 1 / -1; }
.dt-tarjeta__t { font: 700 var(--texto-sm)/1.35 var(--font-body); color: var(--color-text); margin: 0 0 var(--sp-4); }
.dt-tarjeta__det { font: 400 var(--texto-xs)/1.4 var(--font-body); color: var(--color-text-soft); margin: 0 0 var(--sp-8); }
.dt-tarjeta__l { font: 400 var(--texto-xs)/1.45 var(--font-body); color: var(--color-text); margin: 0 0 var(--sp-4); }
.dt-tarjeta__l span { font-weight: 600; color: var(--color-text-soft); margin-right: 4px; }
.dt-tarjeta__pie { display: flex; gap: var(--sp-8); align-items: center; font: 500 var(--texto-xs) var(--font-mono); color: var(--color-text-soft); margin: var(--sp-8) 0 0; }
.dt-pocas { margin-top: var(--sp-16); }
.dt-pocas__t { font: 600 var(--texto-xs) var(--font-body); color: var(--color-text-soft); margin: 0 0 var(--sp-8); }
.dt-pocas__fuera { font-weight: 600; }
.dt-lista { margin: 0; padding-left: 18px; display: grid; gap: var(--sp-8); font: 400 var(--texto-sm)/1.5 var(--font-body); color: var(--color-text); }
.dt-hist { list-style: none; margin: var(--sp-12) 0 0; padding: 0; display: grid; gap: var(--sp-16); }
.dt-hist__item { display: grid; grid-template-columns: 4.5rem minmax(0, 1fr); gap: var(--sp-12); align-items: start; }
.dt-hist__linea { display: inline-flex; align-items: center; justify-content: center; min-height: 2.25rem; border-radius: var(--radius-md); font: var(--tipo-etiqueta); text-transform: uppercase;
  color: var(--texto-2); border: 1px solid var(--trazo-medio); }
.dt-hist__linea--activa { background: var(--color-miriam-soft); color: var(--color-text); border-color: transparent; }
.dt-hist__texto { min-width: 0; }
.dt-hist__reg { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-12); margin: 0 0 var(--sp-4); font: var(--tipo-h4); color: var(--texto-1); max-width: var(--measure); }
.dt-hist__res { margin: 0 0 var(--sp-8); font: var(--tipo-body-sm); color: var(--texto-2); max-width: var(--measure); }
.dt-cita { margin: 0 0 var(--sp-12); padding-left: var(--sp-12); border-left: 2px solid var(--trazo-medio); font: var(--tipo-body-sm); font-style: italic; color: var(--texto-2); max-width: var(--measure); }
.dt-molecular { font: 400 var(--texto-sm)/1.5 var(--font-body); color: var(--color-text); margin: var(--sp-16) 0 0; max-width: var(--measure); }
</style>

<style>
.dt-pastilla { view-transition-name: dt-pastilla; }
.dt-vista-analiticas { view-transition-name: dt-vista; }
html[data-vt-datos]::view-transition-old(root), html[data-vt-datos]::view-transition-new(root) { animation: none; }
html[data-vt-datos]::view-transition-group(dt-pastilla) { animation-duration: 380ms; animation-timing-function: var(--curva-salida, cubic-bezier(.2,.8,.2,1)); }
html[data-vt-datos]::view-transition-old(dt-pastilla), html[data-vt-datos]::view-transition-new(dt-pastilla) { animation: none; mix-blend-mode: normal; height: 100%; width: 100%; }
html[data-vt-datos]::view-transition-old(dt-pastilla) { display: none; }
html[data-vt-datos]::view-transition-new(dt-pastilla) { animation: 380ms ease-out both dt-vt-pastilla; }
@keyframes dt-vt-pastilla { from { opacity: 0.45; } to { opacity: 1; } }
html[data-vt-datos]::view-transition-group(dt-vista) { animation-duration: 470ms; }
html[data-vt-datos]::view-transition-old(dt-vista) { animation: 150ms var(--curva-salida) both dt-vt-sale; }
html[data-vt-datos]::view-transition-new(dt-vista) { animation: 340ms var(--curva-salida, cubic-bezier(.2,.8,.2,1)) 130ms both dt-vt-entra; }
html[data-vt-datos='izda']::view-transition-old(dt-vista) { animation-name: dt-vt-sale-izda; }
html[data-vt-datos='izda']::view-transition-new(dt-vista) { animation-name: dt-vt-entra-izda; }
@keyframes dt-vt-sale { to { opacity: 0; transform: translateX(-24px); } }
@keyframes dt-vt-entra { from { opacity: 0; transform: translateX(32px); } }
@keyframes dt-vt-sale-izda { to { opacity: 0; transform: translateX(24px); } }
@keyframes dt-vt-entra-izda { from { opacity: 0; transform: translateX(-32px); } }
</style>
