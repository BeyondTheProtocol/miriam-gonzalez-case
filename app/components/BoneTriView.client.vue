<script setup lang="ts">
/**
 * BoneTriView — visor 3D «small multiples» del hueso reconstruido del CT.
 *
 * CONCEPTO A (aprobado): el MISMO hueso mostrado TRES VECES en paralelo y
 * SINCRONIZADAS, cada vista un mapa LIMPIO de UNA sola variable por vértice:
 *   · GALIO (receptor)   — gris → TEAL/cian, de suv_ga   (0 → ~9; ≥9 satura)
 *   · FDG   (azúcar)     — gris → ÁMBAR/naranja, de suv_fdg (0 → ~9)
 *   · BLÁSTICO (densidad)— gris → SEPIA, de density_hu (denso/blástico = sepia
 *                          oscuro saturado; trabecular = claro neutro)
 * La INTENSIDAD = saturación/valor dentro de cada colormap (perceptual, suave).
 * La captación es un GRADIENTE continuo: SIN contorno, SIN iso-líneas, SIN diana,
 * SIN halos, SIN parche-borde. Mapa limpio sobre TODO el hueso; la luz da el volumen.
 *
 * ARQUITECTURA (eficiente y sincronizada):
 *   · UN solo WebGLRenderer + UN canvas, dividido en 3 VIEWPORTS con setViewport +
 *     setScissor (scissor test): cada viewport pinta su propia escena.
 *   · La GEOMETRÍA se carga UNA vez (un PLY) y se COMPARTE entre los 3 meshes:
 *     mismo BufferGeometry, distinto MATERIAL y distinto ATRIBUTO DE COLOR por
 *     vértice (un colormap cada uno). Tres escenas, un mesh por escena.
 *   · UNA sola cámara + UN OrbitControls → rotar/zoom mueve las 3 vistas A LA VEZ
 *     (comparten orientación automáticamente). Arrastrar = girar, rueda = zoom.
 *   · El hueso es MATE/OPACO (MeshStandardMaterial, DoubleSide, normales
 *     recalculadas del winding) → nunca se ve «a través».
 *
 * DATOS reales por vértice en /metastasis/mesh/${KEY}.ply (PLYLoader custom mapping):
 *   density_hu → density · suv_fdg → fdg · suv_ga → ga (Float32, itemSize 1).
 *
 * BIOPSIA (#13): toggle de la simulación ILUSTRATIVA de la biopsia previa (aguja),
 * OFF por defecto; al activarse dibuja la aguja SOBRE el panel de densidad/blástico
 * (no ensucia las vistas limpias por defecto). Lógica portada de BoneViewer3D.
 *
 * HONESTIDAD: captación = gradiente, sin borde tumoral neto; Galio = proxy calibrado
 * por ahora; etiquetar por trazador/densidad, nunca por biología; informa, no concluye.
 * Fallback sin-WebGL digno (BoneFrameViewer). Bilingüe L(es,en). Estilo limpio, AA.
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js'

const props = defineProps<{
  meshKey?: string
  /* Foco con biopsia previa (hecho del caso: #13 ilíaco derecho). Cuando es
     true se OFRECE el toggle «Ver la biopsia previa» que dibuja una aguja ILUSTRATIVA
     sobre el panel de densidad/blástico. OFF por defecto. */
  biopsied?: boolean
  biopsyLabel?: string
  /* (auditoría fidelidad) foco IA montado sobre un hueso-PROXY (no es su hueso): NO dibujar
     el anillo-diana, que marcaría la zona ávida de un hueso ajeno como si fuera su diana. */
  noTarget?: boolean
}>()
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)

/* ---- panel definitions (data channel → colormap) ---- */
type Channel = 'ga' | 'fdg' | 'density'
interface Panel {
  id: Channel
  title: { es: string; en: string }
  sub: { es: string; en: string }
  /* leyenda 0 → máx */
  unit: { es: string; en: string }
  max: number
  /* dos paradas para el gradiente de la leyenda CSS (claro → saturado) */
  legendFrom: string
  legendTo: string
}
const PANELS: Panel[] = [
  {
    id: 'ga',
    title: { es: 'Galio · receptor', en: 'Gallium · receptor' },
    sub: { es: '⁶⁸Ga-DOTATOC (SSTR)', en: '⁶⁸Ga-DOTATOC (SSTR)' },
    unit: { es: 'SUV', en: 'SUV' },
    max: 9, // = GA_MAX (la escala de color satura en 9; ≥9 = teal máx)
    legendFrom: '#e7e2d6',
    legendTo: '#0f8c93',
  },
  {
    id: 'fdg',
    title: { es: 'FDG · glucólisis', en: 'FDG · glycolysis' },
    sub: { es: '¹⁸F-FDG (glucólisis)', en: '¹⁸F-FDG (glycolysis)' },
    unit: { es: 'SUV', en: 'SUV' },
    max: 9,
    legendFrom: '#e7e2d6',
    legendTo: '#d2691a',
  },
  {
    id: 'density',
    title: { es: 'Blástico · densidad CT', en: 'Blastic · CT density' },
    sub: { es: 'densidad (HU)', en: 'density (HU)' },
    unit: { es: 'HU', en: 'HU' },
    max: 1000,
    legendFrom: '#e7e2d6',
    legendTo: '#4a2f18',
  },
]

const host = ref<HTMLDivElement | null>(null)
const loading = ref(true)
const failed = ref(false)
/* foco sin malla PLY individual (#17 costilla, #19): estado honesto, sin init WebGL */
const noMesh = computed(() => !props.meshKey)
const biopsyAvailable = computed(() => !!props.biopsied && !noMesh.value && !failed.value)
const showBiopsy = ref(false)
const showTarget = ref(true)   // ON por defecto: la diana es el VALOR del tool (los doctores la quieren ver al instante); sutil + etiquetada «orientativa, no indicación» + toggle para ocultarla → «equipa, no indica» sin esconder el valor. La aguja (#13, incidental) sigue OFF; defaults distintos por rol distinto.
const targetAvailable = computed(() => !props.noTarget && !noMesh.value && !failed.value)

/* MÓVIL · PESTAÑAS: en stacked (móvil estrecho) NO apilamos 3 huesos pequeños; mostramos
   UN panel grande (el del trazador activo) a anchura completa + una fila de pestañas para
   alternar trazador. La rotación/zoom es COMPARTIDA (misma cámara) → cambiar de pestaña
   muestra el mismo encuadre con otro trazador (compara la discordancia alternando). */
const activePanel = ref(0)
function setActivePanel(i: number) {
  if (i < 0 || i > 2 || i === activePanel.value) return
  activePanel.value = i
  probe.show = false
  // el panel único llena TODO el canvas → su aspecto = aspecto del canvas; re-encuadra
  // conservando la orientación actual del orbit (no resetea la rotación del usuario).
  if (sharedGeo) frameObject(FILL, true)
}

/* ---- three.js state (1 renderer / 3 scenes / 1 camera / 1 controls) ---- */
let sueltaRueda: () => void = () => {}
let renderer: THREE.WebGLRenderer
let camera: THREE.PerspectiveCamera
let controls: OrbitControls
let pmrem: THREE.PMREMGenerator | null = null
/* 3 escenas, una por viewport; cada una con un mesh que comparte la MISMA geometría */
const scenes: THREE.Scene[] = []
const meshes: (THREE.Mesh | null)[] = [null, null, null]
let sharedGeo: THREE.BufferGeometry | null = null
let needleGroups: THREE.Group[] = []           // aguja de biopsia ILUSTRATIVA · una por panel (los 3)
let targetGroups: THREE.Group[] = []           // diana ILUSTRATIVA (anillo zona ávida) · una por panel
let raf = 0, ro: ResizeObserver | null = null
let curKey = ''
let boneRadius = 50
/* prefers-reduced-motion: si el usuario lo pide, el pulso de la diana es CASI nulo
   (un brillo fijo y discreto, sin latido). Se evalúa una vez y se escucha en vivo. */
let reduceMotion = false
let rmQuery: MediaQueryList | null = null
let rmListener: ((e: MediaQueryListEvent) => void) | null = null

/* ---- canales REALES por vértice (Float32, itemSize 1) leídos del PLY ---- */
let vDensity: Float32Array | null = null
let vFdg: Float32Array | null = null
let vGa: Float32Array | null = null
/* pico de captación combinada (max fdg/ga) → ancla de la aguja ilustrativa */
let hotIndex = -1

/* ====================================================================== */
/*  SONDA DE HOVER (P1 · doble caveat) — lee el valor CRUDO del vértice    */
/*  bajo el cursor y lo muestra con magnitud CUALITATIVA (jamás 2 dec.) +  */
/*  DOBLE CAVEAT honesto (valor proyectado · co-registro espacial).        */
/*  Raycast contra el BufferGeometry del mesh del panel SOBRE el que está   */
/*  el puntero (3 viewports en escritorio · 1 en móvil-pestañas). NO toca   */
/*  el marcador/parpadeo/cámara/controls: solo lee la geometría existente.  */
/* ====================================================================== */
let raycaster: THREE.Raycaster | null = null
const _ndc = new THREE.Vector2()
/* estado del tooltip (overlay HTML posicionado dentro del contenedor del visor) */
const probe = reactive({
  show: false,
  x: 0,            // px relativos al contenedor (cursor)
  y: 0,
  flipX: false,    // si está cerca del borde derecho, abre el tooltip a la izquierda
  channel: 0 as 0 | 1 | 2,   // panel sondeado (0 ga · 1 fdg · 2 density)
  ga: 0,
  fdg: 0,
  density: 0,
})
/* listeners para poder retirarlos al desmontar */
let probeMove: ((e: PointerEvent) => void) | null = null
let probeDown: ((e: PointerEvent) => void) | null = null
let probeUp: ((e: PointerEvent) => void) | null = null
let probeLeave: (() => void) | null = null
/* detección tap-vs-drag en táctil: si el dedo se mueve poco entre down y up = TAP (sonda);
   si se mueve = DRAG (rota el hueso, OrbitControls) → no sondeamos. */
let touchStart: { x: number; y: number; t: number } | null = null
let touchMoved = false

/* magnitud CUALITATIVA por canal (honestidad: NUNCA 2 decimales) */
function qualGa(v: number): { es: string; en: string } {
  if (v < 1.5) return { es: 'muy baja', en: 'very low' }
  if (v < 3) return { es: 'baja', en: 'low' }
  if (v < 5) return { es: 'media', en: 'moderate' }
  if (v < 9) return { es: 'alta', en: 'high' }
  return { es: 'muy alta', en: 'very high' }
}
function qualFdg(v: number): { es: string; en: string } {
  if (v < 1.5) return { es: 'muy baja', en: 'very low' }
  if (v < 3) return { es: 'baja', en: 'low' }
  if (v < 5) return { es: 'media', en: 'moderate' }
  if (v < 9) return { es: 'alta', en: 'high' }
  return { es: 'muy alta', en: 'very high' }
}
function qualDensity(v: number): { es: string; en: string } {
  if (v < 150) return { es: 'trabecular', en: 'trabecular' }
  if (v < 350) return { es: 'normal', en: 'normal' }
  if (v < 600) return { es: 'densa', en: 'dense' }
  return { es: 'muy densa (blástica)', en: 'very dense (blastic)' }
}
/* redondeo GROSERO a 1 cifra significativa-ish para acompañar a la magnitud cualitativa
   (orientativo, nunca SUVmáx de informe). SUV → ~0.5; HU → centena. */
function coarseSuv(v: number): string {
  return (Math.round(v * 2) / 2).toLocaleString(locale.value === 'en' ? 'en' : 'es', { maximumFractionDigits: 1 })
}
function coarseHu(v: number): string {
  return String(Math.round(v / 100) * 100)
}

/* ---- material del hueso (MATE / OPACO) ---- */
const BONE_MAT_BASE = {
  color: new THREE.Color(0xffffff),
  vertexColors: true,
  roughness: 0.95,
  metalness: 0.0,
  envMapIntensity: 0.08,
  transparent: false,
  opacity: 1,
  depthWrite: true,
  depthTest: true,
  flatShading: false,
  side: THREE.DoubleSide,
}

/* ---- colormap helpers (sRGB → lineal: three multiplica el color por vértice en LINEAL) ---- */
function lin255(r: number, g: number, b: number): [number, number, number] {
  const c = new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace)
  return [c.r, c.g, c.b]
}
/* rampa perceptual de paradas [pos 0..1, sRGB 0..255] → evaluador que interpola en LINEAL */
function makeRamp(stops: [number, [number, number, number]][]) {
  const S = stops.map(([p, c]) => { const [r, g, b] = lin255(c[0], c[1], c[2]); return [p, r, g, b] as const })
  return (t: number): [number, number, number] => {
    t = t < 0 ? 0 : t > 1 ? 1 : t
    for (let i = 0; i < S.length - 1; i++) {
      const a = S[i], b = S[i + 1]
      if (t <= b[0]) { const f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0; return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f] }
    }
    const z = S[S.length - 1]; return [z[1], z[2], z[3]]
  }
}

/* GALIO · gris neutro → TEAL/cian. Intensidad = valor+saturación: el fondo es un
   marfil-gris neutro (sin captación) y sube a teal saturado y oscuro en el núcleo. */
const gaRamp = makeRamp([
  [0.00, [222, 221, 214]],  // sin captación · marfil-gris neutro
  [0.18, [186, 200, 196]],  // muy bajo · gris verdoso apenas teñido
  [0.42, [104, 184, 188]],  // medio · cian claro
  [0.68, [28, 150, 158]],   // alto · teal
  [1.00, [9, 92, 100]],     // máx · teal oscuro saturado
])
/* FDG · gris neutro → ÁMBAR/naranja. */
const fdgRamp = makeRamp([
  [0.00, [222, 221, 214]],  // sin captación · marfil-gris neutro
  [0.18, [214, 198, 168]],  // muy bajo · arena
  [0.42, [232, 168, 92]],   // medio · ámbar claro
  [0.68, [214, 110, 28]],   // alto · naranja
  [1.00, [150, 64, 10]],    // máx · ámbar oscuro saturado
])
/* BLÁSTICO · densidad CT. Trabecular/normal = claro neutro; denso/blástico = SEPIA
   oscuro saturado. Tono cálido-marrón que sube en saturación y baja en valor con la HU. */
const densityRamp = makeRamp([
  [0.00, [226, 219, 204]],  // baja densidad / trabecular · marfil-arena claro neutro
  [0.22, [206, 184, 148]],  // normal · arena cálida
  [0.45, [183, 142, 92]],   // transición · sepia medio claro
  [0.68, [138, 94, 50]],    // denso · sepia
  [0.86, [96, 60, 30]],     // muy denso · sepia oscuro
  [1.00, [58, 34, 16]],     // blástico · sepia oscuro saturado
])

/* normalización por canal → t ∈ [0,1] con gamma suave (perceptual).
   GA_MAX=9 (no 13): la mayoría de focos de Galio están en 2.5–5 SUV; con el máximo
   en el outlier (D11 13.27) toda la captación moderada caía a ~0.3 de la rampa y se
   veía CASI BLANCA (p.ej. escápula #3, C3/C4, ilíaco-izq → «no se aprecia la lesión»).
   Con 9, esos focos suben a ~0.5 (teal claro y visible) y los muy ávidos (D11/L5,
   ≥9) saturan como los más calientes. El SUVmáx exacto se lee en la ficha y la tabla. */
const GA_MAX = 9, FDG_MAX = 9
/* DENSIDAD: la SUPERFICIE del hueso reconstruido se mueve sobre todo en 50–700 HU
   (la malla muestrea la corteza/borde, no el interior cortical de >1000 HU). Si
   normalizamos a 150→1000, casi todo el hueso cae en la zona clara y el mapa se ve
   «lavado» (casi blanco). Anclamos la rampa al rango REAL observado en la superficie
   (≈50→700 HU) con gamma<1 para realzar el contraste: trabecular/normal en sepia
   claro y el hueso DENSO/BLÁSTICO en sepia oscuro saturado, bien diferenciado. */
const HU_LO = 50, HU_HI = 700
function tGa(v: number): number { return Math.min(Math.max(v / GA_MAX, 0), 1) ** 0.80 }
function tFdg(v: number): number { return Math.min(Math.max(v / FDG_MAX, 0), 1) ** 0.80 }
function tDensity(v: number): number {
  const t = (v - HU_LO) / (HU_HI - HU_LO)
  return Math.min(Math.max(t, 0), 1) ** 0.85
}

/* construye un atributo de color por vértice para un canal dado → un mesh por colormap */
function buildColorAttr(channel: Channel): THREE.BufferAttribute {
  const n = vDensity!.length
  const col = new Float32Array(n * 3)
  const ramp = channel === 'ga' ? gaRamp : channel === 'fdg' ? fdgRamp : densityRamp
  for (let i = 0; i < n; i++) {
    let t: number
    if (channel === 'ga') t = tGa(vGa![i])
    else if (channel === 'fdg') t = tFdg(vFdg![i])
    else t = tDensity(vDensity![i])
    const [r, g, b] = ramp(t)
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b
  }
  return new THREE.BufferAttribute(col, 3)
}

function resize() {
  if (!host.value || !renderer) return
  // El canvas cubre las 3 vistas: en escritorio 3 columnas (w/3 cada una),
  // en móvil apilado 1 columna; lo gobierna `stacked` (recalculado aquí por ancho).
  updateStacked()
  const w = host.value.clientWidth
  const h = host.value.clientHeight
  if (w < 1 || h < 1) return        // aún sin layout (aspect-ratio sin resolver) → no encuadres con basura
  renderer.setSize(w, h, false)
  renderer.domElement.style.width = w + 'px'
  renderer.domElement.style.height = h + 'px'
  updateCameraAspect()
  // CLAVE: el aspecto de CADA celda cambió → hay que RE-ENCUADRAR (distancia + target),
  // no sólo la matriz de proyección. Si no, el hueso queda encuadrado para otro aspecto
  // (p.ej. el aspecto 1 inicial, antes de que el `aspect-ratio` CSS resolviera la altura)
  // y aparece descentrado / cortado / pegado arriba. Conservamos la orientación actual
  // del orbit (keepDir) para no resetear la rotación del usuario al redimensionar.
  if (sharedGeo) frameObject(FILL, true)
  // Un dibujo puntual tras cambiar el tamaño conserva el canvas al imprimir,
  // incluso si el visor nunca ha entrado en pantalla. No reanuda el bucle.
  if (!framePending && canDrawSnapshot()) renderScenes()
}

/* aspecto de la cámara = aspecto de UNA celda (no del canvas entero), para que el
   hueso no se deforme. La celda mide cellW × cellH (en píxeles CSS) según el layout;
   es EXACTAMENTE el aspecto del viewport que pinta esa celda en renderScenes(). */
const stacked = ref(false)
function cellSize(): { w: number; h: number } {
  if (!host.value) return { w: 1, h: 1 }
  const W = Math.max(1, host.value.clientWidth), H = Math.max(1, host.value.clientHeight)
  // móvil-pestañas (stacked): un solo panel grande llena TODO el canvas → la celda ES el
  // canvas entero (no W×H/3). Escritorio: 3 celdas en fila → W/3 × H.
  return stacked.value ? { w: W, h: H } : { w: W / 3, h: H }
}
function updateCameraAspect() {
  if (!camera) return
  const { w, h } = cellSize()
  const a = w / h
  if (!Number.isFinite(a) || a <= 0) return
  camera.aspect = a
  camera.updateProjectionMatrix()
}

function init() {
  const el = host.value!
  // prefers-reduced-motion: evalúa y escucha en vivo (afecta SOLO al pulso de la diana,
  // no al núcleo Three.js ni a OrbitControls).
  if (typeof window !== 'undefined' && window.matchMedia) {
    rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduceMotion = rmQuery.matches
    rmListener = (e: MediaQueryListEvent) => { reduceMotion = e.matches }
    rmQuery.addEventListener('change', rmListener)
  }
  // 3 escenas idénticas en iluminación; cada una recibe un mesh con su colormap.
  for (let i = 0; i < 3; i++) {
    const sc = new THREE.Scene()
    sc.background = new THREE.Color(0x1c1126)   // berenjena profundo (token berenjena-950) — negativoscopio de marca, ver B1
    sc.add(new THREE.HemisphereLight(0xffffff, 0x1a1d26, 0.95))
    const key = new THREE.DirectionalLight(0xfff4ea, 0.85); key.position.set(-0.6, 0.9, 1.0); sc.add(key)
    const fill = new THREE.DirectionalLight(0xbcd0ff, 0.38); fill.position.set(0.7, -0.2, -0.7); sc.add(fill)
    const rim = new THREE.DirectionalLight(0xffffff, 0.28); rim.position.set(0.2, 0.4, -1.0); sc.add(rim)
    scenes.push(sc)
  }
  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 8000)
  renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95
  renderer.autoClear = false                 // limpiamos a mano por viewport (scissor)
  el.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  // ambiente difuso tenue (mismo para las 3 escenas)
  pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  for (const sc of scenes) sc.environment = envTex
  // UNA sola cámara + UN OrbitControls (las 3 vistas comparten orientación)
  controls = new OrbitControls(camera, renderer.domElement)
  // la rueda sola hace scroll de la página; Ctrl/⌘ + rueda (o pellizco) acerca (ver useAlVer.ts)
  sueltaRueda = ruedaConModificador(renderer.domElement.parentElement!, () => L('Ctrl o ⌘ + rueda para acercar', 'Ctrl or ⌘ + scroll to zoom'))
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false
  controls.rotateSpeed = 0.9; controls.minDistance = 1; controls.maxDistance = 100000

  // ---- SONDA DE HOVER · listeners (no interfieren con OrbitControls) ----
  // RATÓN (puntero fino): pointermove sondea en vivo; al salir del canvas se oculta.
  // TÁCTIL (puntero grueso): un TAP corto (sin arrastrar) sondea/conmuta; un DRAG rota
  // el hueso (OrbitControls) → no sondeamos. Distinguimos por desplazamiento entre
  // pointerdown y pointerup (umbral ~10 px) y por duración (<500 ms).
  const TAP_MOVE = 10, TAP_MS = 500
  probeMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      // en táctil, mientras el dedo arrastra (rota), marcamos movimiento y NO sondeamos
      if (touchStart) {
        const dx = e.clientX - touchStart.x, dy = e.clientY - touchStart.y
        if (dx * dx + dy * dy > TAP_MOVE * TAP_MOVE) { touchMoved = true; probe.show = false }
      }
      return
    }
    probeAt(e.clientX, e.clientY)
  }
  probeDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') { probe.show = false; return }   // ratón: empieza un drag → oculta
    touchStart = { x: e.clientX, y: e.clientY, t: performance.now() }
    touchMoved = false
  }
  probeUp = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || !touchStart) return
    const dt = performance.now() - touchStart.t
    const wasTap = !touchMoved && dt < TAP_MS
    touchStart = null
    if (!wasTap) { return }                 // fue un drag (rotó el hueso) → no sondeamos
    // TAP corto: si ya hay tooltip visible, lo ocultamos (toggle); si no, sondeamos ahí
    if (probe.show) { probe.show = false; return }
    probeAt(e.clientX, e.clientY)
  }
  probeLeave = () => { probe.show = false }
  const dom = renderer.domElement
  dom.addEventListener('pointermove', probeMove, { passive: true })
  dom.addEventListener('pointerdown', probeDown, { passive: true })
  dom.addEventListener('pointerup', probeUp, { passive: true })
  dom.addEventListener('pointerleave', probeLeave, { passive: true })
  // mientras se orbita/zooma (drag o rueda) el tooltip estorbaría y quedaría desfasado → ocultar
  controls.addEventListener('start', () => { probe.show = false })

  resize()
  ro = new ResizeObserver(resize); ro.observe(el)
  startRenderLoop(el)
}

/* Mantiene el comportamiento continuo (damping y pulso) solo si el visor se ve. */
let io: IntersectionObserver | null = null
let inViewport = true
let renderLoopReady = false
let framePending = false

function canRender() {
  return renderLoopReady && inViewport && !document.hidden && !failed.value && !noMesh.value
}

function canDrawSnapshot() {
  return renderLoopReady && !!sharedGeo && !loading.value && !failed.value && !noMesh.value
}

function renderForPrint() {
  if (!canDrawSnapshot()) return
  if (!host.value) return
  const size = renderer.getSize(new THREE.Vector2())
  if (size.x !== host.value.clientWidth || size.y !== host.value.clientHeight) {
    resize()
    if (!framePending) return   // resize ya dibujó la instantánea
  }
  // No esperar al próximo RAF ni reencuadrar si el tamaño no cambió.
  renderScenes()
}

function tick() {
  framePending = false
  if (!canRender()) return
  controls.update()
  renderScenes()
  syncRenderLoop()
}

function syncRenderLoop() {
  if (canRender()) {
    if (!framePending) {
      raf = requestAnimationFrame(tick)
      framePending = true
    }
  } else if (framePending) {
    cancelAnimationFrame(raf)
    framePending = false
  }
}

function startRenderLoop(el: HTMLElement) {
  // Sin IntersectionObserver, solo se aplica la visibilidad de la pestaña.
  if (typeof IntersectionObserver !== 'undefined') {
    inViewport = false
    io = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (!entry) return
      inViewport = entry.isIntersecting
      syncRenderLoop()
    })
    io.observe(el)
  }
  renderLoopReady = true
  document.addEventListener('visibilitychange', syncRenderLoop)
  window.addEventListener('beforeprint', renderForPrint)
  syncRenderLoop()
}

function stopRenderLoop() {
  renderLoopReady = false
  syncRenderLoop()
  io?.disconnect()
  document.removeEventListener('visibilitychange', syncRenderLoop)
  window.removeEventListener('beforeprint', renderForPrint)
}

/* render: UN canvas, 3 viewports (setViewport + setScissor). Cada celda dibuja su
   escena con la MISMA cámara → orientación y zoom compartidos automáticamente. */
function renderScenes() {
  if (!renderer || !host.value) return
  // PULSO de la diana CALCADA en la superficie (el bucle ya es continuo): la diana es un
  // decal pegado al hueso (no se mueve), así que sólo «respira» en intensidad. Es un punto
  // ORIENTATIVO, no una alarma → pulso LENTO y SUAVE, de rango contenido (nunca se apaga ni
  // «chilla»). Período ~2.9 s/ciclo (ω≈0.00216). Curva: un coseno elevado (smoothstep sobre
  // el seno) → mesetas suaves en los extremos, sin el «tic» duro del seno puro. Opacidad
  // 0.78→1.0 (rango contenido, nunca tenue), emisivo 0.95→1.20 (coral vivo sin chillar).
  // prefers-reduced-motion: casi sin pulso (brillo fijo discreto) → respeta la preferencia.
  if (targetDecals.length) {
    let op: number, emi: number
    if (reduceMotion) {
      op = 0.95; emi = 1.05                                    // estático y discreto (sin latido)
    } else {
      const t = performance.now()
      const s = 0.5 + 0.5 * Math.sin(t * 0.00216)             // 0..1, ~2.9 s/ciclo
      const breath = s * s * (3 - 2 * s)                       // smoothstep → mesetas suaves
      op = 0.78 + 0.22 * breath                                // 0.78 → 1.0 (rango contenido)
      emi = 0.95 + 0.25 * breath                               // 0.95 → 1.20 · coral VIVO, sin chillar
    }
    for (const m of targetMats) {
      m.opacity = op
      m.emissiveIntensity = emi
    }
  }
  const W = host.value.clientWidth, H = host.value.clientHeight
  // OJO: setViewport/setScissor reciben píxeles CSS — three.js los multiplica por el
  // pixelRatio INTERNAMENTE. Multiplicar aquí por dpr provocaba un escalado ×dpr² (en
  // pantallas retina dpr=2 → ×4): el viewport se salía y el hueso aparecía arriba/cortado.
  renderer.setScissorTest(true)
  if (stacked.value) {
    // MÓVIL-PESTAÑAS: UN solo panel (el activo) ocupando TODO el canvas (viewport full-size).
    // Cambiar de pestaña → mismo encuadre, otro trazador (las 3 escenas comparten cámara).
    renderer.setViewport(0, 0, W, H)
    renderer.setScissor(0, 0, W, H)
    renderer.render(scenes[activePanel.value], camera)
  } else {
    // ESCRITORIO: 3 viewports en fila (intacto).
    for (let i = 0; i < 3; i++) {
      const w = W / 3, h = H
      const x = i * w, y = 0
      renderer.setViewport(x, y, w, h)
      renderer.setScissor(x, y, w, h)
      renderer.render(scenes[i], camera)
    }
  }
  renderer.setScissorTest(false)
}

/* encuadre: la boundingSphere ENTERA (radio r, centrada en el ORIGEN tras recentrar la
   geometría al CENTRO DE LA CAJA) cabe en la celda por su lado LIMITANTE, con margen.

   Aspecto: cada celda mide W/3 × H (escritorio) o W × H/3 (apilado) → es estrecha/alta,
   con aspect < 1. El FOV horizontal es entonces MENOR que el vertical, así que el lado
   que primero «toca» el borde es el HORIZONTAL. Encuadramos al FOV LIMITANTE = min(vFov,
   hFov): así el hueso cabe entero por los dos lados y queda centrado, sin cortarse ni
   dejar huecos negros. Es lo que hacía falta: si encuadras sólo al FOV vertical en una
   celda alta-estrecha, el hueso queda demasiado grande/desbordado a los lados; si usas un
   aspecto que no es el real del viewport, queda descentrado y pegado a un borde. */
const FILL = 0.84                                  // margen ~16 % (holgura para que NUNCA se corte)
const DEFAULT_DIR = new THREE.Vector3(0.32, 0.16, 1).normalize()
const _camRight = new THREE.Vector3()
const _camUp = new THREE.Vector3()
const _v = new THREE.Vector3()
/* medio-extentos del hueso PROYECTADOS sobre los ejes derecha/arriba de la cámara para una
   dirección de vista dada. Usar la esfera envolvente (radio r) para encuadrar deja huecos
   negros enormes en huesos «planos» o estrechos (p.ej. la vértebra D11, más ancha que alta):
   la esfera es el peor caso 3D, no lo que se VE. Midiendo el rectángulo real que ocupa el
   hueso en pantalla, llena cada celda por igual tanto si es pequeño como grande. */
function orientedHalfExtents(dir: THREE.Vector3): { halfW: number; halfH: number } | null {
  if (!sharedGeo) return null
  const pos = sharedGeo.getAttribute('position') as THREE.BufferAttribute | undefined
  if (!pos) return null
  // base ortonormal de la cámara: forward = -dir; right = forward × up0; up = right × forward
  const forward = dir.clone().normalize().multiplyScalar(-1)
  const up0 = Math.abs(forward.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)
  _camRight.copy(forward).cross(up0).normalize()
  _camUp.copy(_camRight).cross(forward).normalize()
  let maxW = 0, maxH = 0
  const n = pos.count
  for (let i = 0; i < n; i++) {
    _v.set(pos.getX(i), pos.getY(i), pos.getZ(i))   // geo recentrada: origen = centro de la caja
    const w = Math.abs(_v.dot(_camRight))
    const h = Math.abs(_v.dot(_camUp))
    if (w > maxW) maxW = w
    if (h > maxH) maxH = h
  }
  return { halfW: maxW, halfH: maxH }
}
function frameObject(fill = FILL, keepDir = false) {
  if (!sharedGeo || !camera || !controls) return
  updateCameraAspect()                             // aspecto REAL del viewport antes de medir el FOV
  // dirección de la cámara: conservar la del orbit actual al redimensionar (no resetea la
  // rotación del usuario); en carga / reencuadre manual, volver a la vista por defecto.
  let dir: THREE.Vector3
  if (keepDir) {
    dir = camera.position.clone().sub(controls.target)
    if (dir.lengthSq() < 1e-6) dir = DEFAULT_DIR.clone()
    else dir.normalize()
  } else {
    dir = DEFAULT_DIR.clone()
  }
  const r = boneRadius
  const vFov = (camera.fov * Math.PI) / 180
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)
  // distancia para que el hueso quepa por su lado LIMITANTE: medimos los medio-extentos
  // PROYECTADOS (halfW en X-pantalla, halfH en Y-pantalla) y exigimos que CADA uno entre en
  // su FOV → dist = max(halfW/tan(hFov/2), halfH/tan(vFov/2)). Así llena bien tanto el ilíaco
  // grande como la vértebra pequeña, y queda centrado (el centro de la caja está en el origen
  // = controls.target). Reservamos la esfera (r) como cota mínima de seguridad por si algún
  // vértice cae fuera (no se corta nunca).
  const ext = orientedHalfExtents(dir)
  let dist: number
  if (ext) {
    const distH = ext.halfH / Math.tan(vFov / 2)
    const distW = ext.halfW / Math.tan(hFov / 2)
    dist = Math.max(distH, distW) / fill
  } else {
    dist = r / Math.sin(Math.min(vFov, hFov) / 2) / fill
  }
  controls.target.set(0, 0, 0)                     // centro de la CAJA = origen (geo recentrada)
  camera.position.copy(dir.multiplyScalar(dist))   // a `dist` mirando al centro
  camera.near = Math.max(0.01, dist - r * 2)
  camera.far = dist + r * 4
  camera.updateProjectionMatrix()
  controls.minDistance = r * 0.6
  controls.maxDistance = dist * 2.6
  controls.update()
}
function reframe() { frameObject(FILL, false) }

/* ---------- precálculo: lee los 3 canales reales por vértice ---------- */
function precompute(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const n = pos.count
  const dAttr = geo.getAttribute('density') as THREE.BufferAttribute | undefined
  const fAttr = geo.getAttribute('fdg') as THREE.BufferAttribute | undefined
  const gAttr = geo.getAttribute('ga') as THREE.BufferAttribute | undefined
  const hasReal = !!(dAttr && fAttr && gAttr)
  const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined
  vDensity = new Float32Array(n); vFdg = new Float32Array(n); vGa = new Float32Array(n)
  hotIndex = -1
  let hotSuv = 0
  for (let i = 0; i < n; i++) {
    let d: number, f: number, g: number
    if (hasReal) { d = dAttr!.getX(i); f = fAttr!.getX(i); g = gAttr!.getX(i) }
    else {
      // FALLBACK: desempaquetar del RGB horneado (R=HU/1500, G=FDG/15, B=GA/15)
      d = (col ? col.getX(i) : 0.5) * 1500
      f = (col ? col.getY(i) : 0) * 15
      g = (col ? col.getZ(i) : 0) * 15
    }
    vDensity[i] = d; vFdg[i] = f; vGa[i] = g
    const s = f > g ? f : g
    if (s > hotSuv) { hotSuv = s; hotIndex = i }
  }
}

/* ---------- SONDA: raycast contra el mesh bajo el cursor → vértice más cercano ---------- */
/* Devuelve el índice de panel (0/1/2) cuya CELDA contiene el píxel (x,y) en coords del
   canvas. Escritorio: 3 columnas (W/3 cada una). Móvil-pestañas: siempre el panel activo. */
function panelAtPixel(px: number, w: number): 0 | 1 | 2 {
  if (stacked.value) return activePanel.value as 0 | 1 | 2
  const col = Math.floor((px / w) * 3)
  return (col < 0 ? 0 : col > 2 ? 2 : col) as 0 | 1 | 2
}
/* Sonda en coords de CLIENTE (clientX/clientY del evento). Halla la celda, monta NDC
   relativo a ESE viewport (no al canvas entero), raycast contra el mesh de esa escena,
   y del punto de intersección busca el VÉRTICE más cercano de la cara → lee vGa/vFdg/vDensity.
   Si no hay intersección o no hay datos, oculta el tooltip. */
function probeAt(clientX: number, clientY: number) {
  if (!renderer || !host.value || !camera || !sharedGeo || loading.value || failed.value) { probe.show = false; return }
  if (!raycaster) raycaster = new THREE.Raycaster()
  const canvas = renderer.domElement
  const rect = canvas.getBoundingClientRect()
  const px = clientX - rect.left          // px CSS dentro del canvas
  const py = clientY - rect.top
  const W = rect.width, H = rect.height
  if (px < 0 || py < 0 || px > W || py > H) { probe.show = false; return }
  const ch = panelAtPixel(px, W)
  const mesh = meshes[ch]
  if (!mesh) { probe.show = false; return }
  // viewport de la celda en px CSS: escritorio → columna ch de ancho W/3; apilado → todo el canvas
  const cellW = stacked.value ? W : W / 3
  const cellX = stacked.value ? 0 : ch * cellW
  // NDC dentro de la celda (la cámara proyecta sobre el viewport de la celda en renderScenes)
  _ndc.x = ((px - cellX) / cellW) * 2 - 1
  _ndc.y = -(py / H) * 2 + 1
  raycaster.setFromCamera(_ndc, camera)
  const hits = raycaster.intersectObject(mesh, false)
  if (!hits.length) { probe.show = false; return }
  const hit = hits[0]
  // vértice de la cara más cercano al punto de impacto → su valor crudo por canal
  let vi = -1
  if (hit.face) {
    const geo = mesh.geometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const cand = [hit.face.a, hit.face.b, hit.face.c]
    let best = Infinity
    for (const c of cand) {
      const dx = pos.getX(c) - hit.point.x, dy = pos.getY(c) - hit.point.y, dz = pos.getZ(c) - hit.point.z
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < best) { best = d2; vi = c }
    }
  }
  if (vi < 0 || !vGa || !vFdg || !vDensity || vi >= vGa.length) { probe.show = false; return }
  probe.ga = vGa[vi]; probe.fdg = vFdg[vi]; probe.density = vDensity[vi]
  probe.channel = ch
  // posición del tooltip relativa al CONTENEDOR (host), no al canvas (coinciden, pero usamos host)
  const hostRect = host.value.getBoundingClientRect()
  probe.x = clientX - hostRect.left
  probe.y = clientY - hostRect.top
  probe.flipX = probe.x > hostRect.width - 170   // cerca del borde derecho → abrir a la izquierda
  probe.show = true
}

/* ---------- carga del PLY (UNA vez) + 3 meshes que comparten la geometría ---------- */
function load(key: string) {
  loading.value = true; failed.value = false; curKey = key; probe.show = false
  const loader = new PLYLoader()
  loader.setCustomPropertyNameMapping({ density: ['density_hu'], fdg: ['suv_fdg'], ga: ['suv_ga'] })
  loader.load(`/metastasis/mesh/${key}.ply`, (geo) => {
    try {
      if (curKey !== key) return
      // normales recalculadas del winding (DoubleSide → hueso opaco, nunca translúcido)
      geo.deleteAttribute('normal'); geo.computeVertexNormals()
      // si el PLY trae RGBA, reducir a RGB (alfa<1 translucía el hueso) — sólo para el fallback
      const colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined
      if (colAttr && colAttr.itemSize === 4) {
        const n = colAttr.count, rgb = new Float32Array(n * 3)
        for (let i = 0; i < n; i++) { rgb[i * 3] = colAttr.getX(i); rgb[i * 3 + 1] = colAttr.getY(i); rgb[i * 3 + 2] = colAttr.getZ(i) }
        geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
      }
      disposeTargetMarker()   // libera el marcador anterior ANTES de descartar sus grupos/meshes
      disposeMeshes()
      disposeBiopsyNeedle()
      // RECENTRAR al CENTRO DE LA CAJA (bounding box), no al centro de la esfera: en
      // huesos irregulares (ilíaco, sacro) el centro de la esfera envolvente cae lejos
      // del centro visual y el hueso aparece descentrado en cada celda. El centro de la
      // caja queda en el medio del hueso → la cámara orbita el centro y se ve centrado.
      geo.computeBoundingBox()
      const bb = geo.boundingBox!
      const cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, cz = (bb.min.z + bb.max.z) / 2
      geo.translate(-cx, -cy, -cz)
      // radio de encuadre = radio de la esfera centrada en el ORIGEN que contiene la caja
      // recentrada (máxima distancia de un vértice al nuevo centro) → encuadre completo.
      geo.computeBoundingSphere()
      const s = geo.boundingSphere
      boneRadius = (s && s.radius) || 50
      sharedGeo = geo
      precompute(geo)
      // 3 meshes: MISMA geometría compartida, distinto material + atributo de color por vértice.
      for (let i = 0; i < 3; i++) {
        const mat = new THREE.MeshStandardMaterial({ ...BONE_MAT_BASE, color: new THREE.Color(0xffffff) })
        const m = new THREE.Mesh(geo, mat)
        // cada mesh necesita SU propio atributo de color → usamos un mesh con geometría
        // que comparte buffers de posición/normal/índice pero tiene su propio `color`.
        const perChannelGeo = geo.clone()                      // clona referencias (buffers compartidos)
        perChannelGeo.setAttribute('color', buildColorAttr(PANELS[i].id))
        m.geometry = perChannelGeo
        meshes[i] = m
        scenes[i].add(m)
      }
      // aguja de biopsia ILUSTRATIVA · UNA POR PANEL: cuelga de cada malla (los 3),
      // así rota con cada hueso y se ve en Galio, FDG y densidad por igual.
      needleGroups = []
      targetGroups = []
      for (let i = 0; i < 3; i++) {
        const ng = new THREE.Group(); meshes[i]!.add(ng); needleGroups.push(ng)
        const tg = new THREE.Group(); meshes[i]!.add(tg); targetGroups.push(tg)
      }
      updateCameraAspect()
      frameObject()
      buildBiopsyNeedle()
      buildTargetMarker()
      loading.value = false
      // El contenedor usa aspect-ratio CSS: su ALTURA real puede asentarse DESPUÉS de este
      // primer encuadre (sobre todo en ventanas anchas) → el hueso quedaría grande/cortado.
      // Re-encuadramos con el tamaño REAL en los siguientes frames y de nuevo a los 300 ms.
      requestAnimationFrame(() => requestAnimationFrame(() => { if (sharedGeo) resize() }))
      setTimeout(() => { if (sharedGeo) resize() }, 300)
    } catch (e) { console.error('[BoneTriView] build', e); loading.value = false; failed.value = true }
  }, undefined, (e) => { console.error('[BoneTriView] PLY load error', e); loading.value = false; failed.value = true })
}

function disposeMeshes() {
  for (let i = 0; i < 3; i++) {
    const m = meshes[i]
    if (m) {
      scenes[i].remove(m)
      ;(m.material as THREE.Material).dispose()
      // geometría per-canal: dispose; los buffers compartidos los libera sharedGeo
      if (m.geometry !== sharedGeo) m.geometry.dispose()
      meshes[i] = null
    }
  }
  if (sharedGeo) { sharedGeo.dispose(); sharedGeo = null }
}

/* ====================================================================== */
/*  AGUJA DE BIOPSIA ILUSTRATIVA (#13) — portada de BoneViewer3D.  */
/*  Sólo sobre el panel de DENSIDAD/BLÁSTICO; OFF por defecto. NO es la     */
/*  trayectoria real: recreación didáctica del abordaje posterolateral.    */
/* ====================================================================== */
const C_NEEDLE = '#b9c0c9'     // cuerpo · gris metálico claro
const C_NEEDLE_TIP = '#e6ebf0' // bisel de la punta · acero más claro
const C_ENTRY = '#d98a2b'      // marcador de ENTRADA · ámbar
const C_TIP_MK = '#c25a2b'     // marcador de la PUNTA (en hueso) · ámbar oscuro
let needleMats: THREE.Material[] = []
let needleGeos: THREE.BufferGeometry[] = []
/* ====================================================================== */
/*  SEÑAL DE LA ZONA DE MÁXIMA CAPTACIÓN (≈ dónde apuntaría la biopsia).    */
/*  Petición LITERAL de la paciente: la diana DIBUJADA como TEXTURA, como   */
/*  si el hueso tuviera una capa invisible por encima con la diana          */
/*  «siguiendo» la superficie → al rotar NO se despega (los intentos v1–v4  */
/*  con toro/sprite/baliza FLOTABAN: eran objetos SOBRE el hueso, no parte  */
/*  de él). HONESTO: la captación es un GRADIENTE sin borde tumoral neto →  */
/*  NO es un contorno; es un SÍMBOLO orientativo CALCADO en la superficie.  */
/*                                                                          */
/*  DISEÑO v5 «DIANA CALCADA» = THREE.DecalGeometry (solución A):           */
/*   El decal se construye CLIPEANDO los TRIÁNGULOS REALES del hueso contra */
/*   un proyector cúbico en el punto del pico, orientado por la normal. Sus */
/*   vértices yacen SOBRE las caras del hueso → conforma la curvatura local */
/*   y, al ser hijo de la malla en transform IDENTIDAD, gira CLAVADO con el */
/*   hueso: imposible que se despegue, porque ES la superficie. La textura  */
/*   (anillos de diana + cruceta) se pinta en canvas; depthTest:true → se   */
/*   ocluye sola cuando el punto rota detrás (comportamiento de algo        */
/*   pintado). polygonOffset evita z-fight con la cara que recubre. El      */
/*   PARPADEO anima la opacidad/emisivo en el bucle continuo.               */
/*  DS: aros coral #ff6b47 con borde malva #804fc3 de contraste, mate.      */
/*  Se distingue de la aguja de biopsia (#13, ÁMBAR FIJA) por color y      */
/*  parpadeo, y por SER superficie (la aguja es un objeto 3D montado).      */
/* ====================================================================== */
const C_TARGET_RING = '#804fc3'   // miriam/malva · borde de contraste de la diana
const C_TARGET_CORE = '#ff6b47'   // coral · aros de la diana (color de acción del DS)
let targetMats: THREE.MeshStandardMaterial[] = [] // materiales del decal (uno por panel) — dispose
let targetGeos: THREE.BufferGeometry[] = []       // geometrías de decal — dispose
let targetDecalTex: THREE.Texture | null = null   // textura de la diana (anillos) compartida
/* decales para el parpadeo (referencia a su material en renderScenes) */
let targetDecals: THREE.Mesh[] = []

/* textura de la DIANA (anillos concéntricos + cruceta) sobre fondo transparente, para
   proyectarla como decal sobre la superficie. Aros CORAL con borde MALVA de contraste
   (legible sobre hueso teal/ámbar/sepia). Honesto: símbolo orientativo, no contorno. */
function makeTargetDecalTex(): THREE.Texture {
  const s = 256, c = s / 2
  const cv = document.createElement('canvas'); cv.width = s; cv.height = s
  const ctx = cv.getContext('2d')!
  ctx.clearRect(0, 0, s, s)
  // PROFESIONAL (DS): foco luminoso coral MONOCROMO con VOLUMEN (gradiente interno tipo cuenta 3D)
  // + halo suave alrededor. No dos colores planos (eso es lo «esquemático»). Relleno → fiable.
  // 1) halo suave exterior (profundidad premium, borde difuso)
  const halo = ctx.createRadialGradient(c, c, s * 0.20, c, c, s * 0.5)
  halo.addColorStop(0, 'rgba(255,90,47,0.50)')
  halo.addColorStop(1, 'rgba(255,90,47,0)')
  ctx.fillStyle = halo; ctx.fillRect(0, 0, s, s)
  // 2) núcleo coral sólido con gradiente interno desplazado (luz arriba-izq → cuenta con volumen)
  const core = ctx.createRadialGradient(c - s * 0.05, c - s * 0.05, 0, c, c, s * 0.27)
  core.addColorStop(0.00, 'rgba(255,152,120,1)')   // realce claro (volumen)
  core.addColorStop(0.65, 'rgba(255,96,52,1)')
  core.addColorStop(1.00, 'rgba(222,68,34,1)')      // borde más hondo (no plano)
  ctx.fillStyle = core; ctx.beginPath(); ctx.arc(c, c, s * 0.27, 0, Math.PI * 2); ctx.fill()
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}
function disposeTargetMarker() {
  targetGroups.forEach((g) => g.clear())
  targetMats.forEach((m) => m.dispose()); targetMats = []
  targetGeos.forEach((g) => g.dispose()); targetGeos = []
  if (targetDecalTex) { targetDecalTex.dispose(); targetDecalTex = null }
  targetDecals = []
}
function buildTargetMarker() {
  disposeTargetMarker()
  if (props.noTarget || !showTarget.value || !targetGroups.length || hotIndex < 0) return
  targetDecalTex = makeTargetDecalTex()
  // tamaño del proyector del decal ~ 0.22·boneRadius (lado del cubo proyector); la
  // profundidad (Z del proyector) algo mayor para que clipe bien la cara curva.
  const half = boneRadius * 0.15   // SUTIL · marcador de punto discreto
  const depth = boneRadius * 0.48  // suficiente para clipar la cara (el escorzo en cresta es correcto: redondo de frente)
  const size = new THREE.Vector3(half * 2, half * 2, depth)
  for (let i = 0; i < 3; i++) {
    const mesh = meshes[i]
    if (!mesh) continue
    // DecalGeometry usa mesh.matrixWorld para la matriz de normales: asegúralo al día
    // (el mesh está en transform IDENTIDAD → coords locales = mundo).
    mesh.updateMatrixWorld(true)
    const geo = mesh.geometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute | undefined
    const peak = new THREE.Vector3(pos.getX(hotIndex), pos.getY(hotIndex), pos.getZ(hotIndex))
    const normal = (nrm
      ? new THREE.Vector3(nrm.getX(hotIndex), nrm.getY(hotIndex), nrm.getZ(hotIndex))
      : peak.clone()).normalize()

    // orientación del proyector: su eje +Z mira HACIA AFUERA (a lo largo de la normal),
    // así la cara texturizada del decal queda «de frente» sobre la superficie del hueso.
    // El proyector se sitúa LIGERAMENTE por fuera del pico y proyecta hacia el hueso.
    const m4 = new THREE.Matrix4()
    const up = Math.abs(normal.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
    // ojo a lo largo de la normal SOLO para orientar (−Z del decal mira al hueso)
    m4.lookAt(peak.clone().addScaledVector(normal, depth), peak, up)
    const orientation = new THREE.Euler().setFromRotationMatrix(m4)

    // CAJA CENTRADA EN EL PICO (atraviesa la superficie ±depth/2) → captura el aro ENTERO.
    // (antes se desplazaba hacia afuera y el centro/aro caían en su borde → «sonrisa» recortada).
    const decalGeo = new DecalGeometry(mesh, peak, orientation, size)
    targetGeos.push(decalGeo)

    const mat = new THREE.MeshStandardMaterial({
      map: targetDecalTex,                       // alpha del recorte (fondo transparente)
      color: new THREE.Color(0x000000),          // sin difusa → el color lo da el emissive (vivo, no depende de luz)
      emissive: new THREE.Color(0xffffff),
      emissiveMap: targetDecalTex,               // emite los colores de la textura (coral/malva)
      emissiveIntensity: 1.0,
      transparent: true,
      opacity: 1,
      roughness: 1,
      metalness: 0.0,
      depthTest: true,        // se ocluye solo al rotar el punto detrás (es superficie)
      depthWrite: false,      // capa pintada encima → no escribe profundidad (sin artefactos de orden)
      polygonOffset: true,    // anti z-fight con la cara que recubre
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      toneMapped: false,      // SIN ACES → coral VIVO (no rosa/pálido)
      side: THREE.FrontSide,
    })
    targetMats.push(mat)
    const decal = new THREE.Mesh(decalGeo, mat)
    decal.renderOrder = 6
    targetGroups[i]!.add(decal)
    targetDecals.push(decal)
  }
}
function disposeBiopsyNeedle() {
  needleGroups.forEach((g) => g.clear())
  needleMats.forEach((m) => m.dispose()); needleMats = []
  needleGeos.forEach((g) => g.dispose()); needleGeos = []
}
/* vértice de hueso MÁS DENSO dentro de un radio del punto p (coords de geometría) */
function densestNear(geo: THREE.BufferGeometry, p: THREE.Vector3, radius: number): THREE.Vector3 | null {
  if (!vDensity) return null
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const n = pos.count, r2 = radius * radius
  let best = -Infinity, bi = -1
  for (let i = 0; i < n; i++) {
    const dx = pos.getX(i) - p.x, dy = pos.getY(i) - p.y, dz = pos.getZ(i) - p.z
    if (dx * dx + dy * dy + dz * dz > r2) continue
    if (vDensity[i] > best) { best = vDensity[i]; bi = i }
  }
  if (bi < 0) return null
  return new THREE.Vector3(pos.getX(bi), pos.getY(bi), pos.getZ(bi))
}
function smallSphere(color: string, r: number): THREE.Mesh {
  const g = new THREE.SphereGeometry(r, 16, 12); needleGeos.push(g)
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.5, metalness: 0.1, depthTest: true, depthWrite: true, toneMapped: true })
  needleMats.push(m)
  return new THREE.Mesh(g, m)
}
function buildBiopsyNeedle() {
  disposeBiopsyNeedle()
  if (!needleGroups.length || !sharedGeo) return
  if (!props.biopsied || !showBiopsy.value) return
  if (hotIndex < 0) return
  const geo = meshes[2]!.geometry            // geometría del panel densidad (per-canal; mismos pos)
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute | undefined
  const peak = new THREE.Vector3(pos.getX(hotIndex), pos.getY(hotIndex), pos.getZ(hotIndex))
  const peakNrm = nrm
    ? new THREE.Vector3(nrm.getX(hotIndex), nrm.getY(hotIndex), nrm.getZ(hotIndex)).normalize()
    : peak.clone().normalize()
  // PUNTA en hueso denso cerca del foco pero DESPLAZADA del pico (la biopsia cayó en hueso)
  const inward = peakNrm.clone().multiplyScalar(-1)
  const offset = peak.clone().addScaledVector(inward, boneRadius * 0.18)
  let tip = densestNear(geo, offset, boneRadius * 0.22) ?? offset
  if (tip.distanceTo(peak) < boneRadius * 0.12) tip = peak.clone().addScaledVector(inward, boneRadius * 0.22)
  // abordaje posterolateral hacia el ala ilíaca, mezclado con la normal de la superficie
  const approach = new THREE.Vector3(0.78, 0.30, -0.54).normalize()
  const dir = approach.clone().multiplyScalar(0.6).add(peakNrm.clone().multiplyScalar(0.4)).normalize()
  const needleLen = boneRadius * 1.85
  const entry = tip.clone().addScaledVector(dir, needleLen)
  const axis = entry.clone().sub(tip)
  const len = axis.length()
  const up = axis.clone().normalize()
  // cuerpo: cilindro fino metálico
  const rad = Math.max(0.5, boneRadius * 0.018)
  const bodyLen = len * 0.93
  const bodyGeo = new THREE.CylinderGeometry(rad, rad, bodyLen, 20, 1, true); needleGeos.push(bodyGeo)
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(C_NEEDLE), roughness: 0.32, metalness: 0.85,
    side: THREE.DoubleSide, depthTest: true, depthWrite: true, toneMapped: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  needleMats.push(bodyMat)
  const body = new THREE.Mesh(bodyGeo, bodyMat)
  body.position.copy(tip.clone().addScaledVector(up, len - bodyLen / 2))
  body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up)
  // bisel de la punta: cono corto coaxial
  const bevelLen = Math.min(rad * 6, len * 0.07)
  const bevelGeo = new THREE.ConeGeometry(rad, bevelLen, 20); needleGeos.push(bevelGeo)
  const bevelMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(C_NEEDLE_TIP), roughness: 0.28, metalness: 0.9, depthTest: true, depthWrite: true, toneMapped: true })
  needleMats.push(bevelMat)
  const bevel = new THREE.Mesh(bevelGeo, bevelMat)
  bevel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up.clone().multiplyScalar(-1))
  bevel.position.copy(tip.clone().addScaledVector(up, bevelLen / 2))
  // marcadores: entrada (ámbar) + punta (ámbar oscuro, en hueso)
  const entryMk = smallSphere(C_ENTRY, Math.max(1.0, boneRadius * 0.035)); entryMk.position.copy(entry)
  const tipMk = smallSphere(C_TIP_MK, Math.max(0.9, boneRadius * 0.03)); tipMk.position.copy(tip)
  body.renderOrder = 7; bevel.renderOrder = 8; entryMk.renderOrder = 8; tipMk.renderOrder = 8
  // mete la aguja en LOS 3 paneles: original al panel 0, clones a 1 y 2 (clonan
  // geometría+material → mismo dibujo en Galio, FDG y densidad).
  const parts = [body, bevel, entryMk, tipMk]
  needleGroups.forEach((g, gi) => { for (const part of parts) g.add(gi === 0 ? part : part.clone()) })
}
function toggleBiopsy() { if (biopsyAvailable.value) showBiopsy.value = !showBiopsy.value }
function toggleTarget() { if (targetAvailable.value) showTarget.value = !showTarget.value }

/* ---------- ciclo de vida ---------- */
/* APILA vertical sólo cuando 3 columnas no caben con holgura (≈ < 150 px/columna).
   El visor vive en una COLUMNA del wiki (no en el ancho total de la página): a 1440
   esa columna mide ~600 px → 3 columnas de ~200 px caben bien (NO apilar). En móvil
   real (~310–360 px de columna) sí se apila. Umbral por el ANCHO DEL COMPONENTE, no
   por el breakpoint global, porque el componente puede ir en una columna estrecha. */
const STACK_BELOW = 460
function updateStacked() {
  if (!host.value) return
  const wasStacked = stacked.value
  stacked.value = host.value.clientWidth < STACK_BELOW
  if (wasStacked !== stacked.value) { updateCameraAspect(); frameObject() }
}

onMounted(() => {
  if (noMesh.value) { loading.value = false; return }
  let tries = 0
  const start = () => {
    if (!host.value) {
      if (tries++ < 30) { requestAnimationFrame(start); return }
      console.error('[BoneTriView] host nunca disponible'); failed.value = true; loading.value = false; return
    }
    try { updateStacked(); init(); if (props.meshKey) load(props.meshKey) }
    catch (e) { console.error('[BoneTriView] init', e); failed.value = true; loading.value = false }
  }
  start()
})
watch(() => props.meshKey, (k) => {
  showBiopsy.value = false
  if (!k || !renderer) return
  try { load(k) } catch (e) { console.error('[BoneTriView] load', e); failed.value = true; loading.value = false }
})
watch(() => props.biopsied, (b) => { if (!b) { showBiopsy.value = false; buildBiopsyNeedle() } })
watch(showBiopsy, () => { buildBiopsyNeedle() })
watch(showTarget, () => { buildTargetMarker() })
watch(() => props.noTarget, () => buildTargetMarker())
watch([failed, noMesh], syncRenderLoop)
onBeforeUnmount(() => {
  sueltaRueda()
  stopRenderLoop()
  ro?.disconnect()
  if (rmQuery && rmListener) rmQuery.removeEventListener('change', rmListener)
  const dom = renderer?.domElement
  if (dom) {
    if (probeMove) dom.removeEventListener('pointermove', probeMove)
    if (probeDown) dom.removeEventListener('pointerdown', probeDown)
    if (probeUp) dom.removeEventListener('pointerup', probeUp)
    if (probeLeave) dom.removeEventListener('pointerleave', probeLeave)
  }
  disposeBiopsyNeedle(); disposeTargetMarker(); disposeMeshes()
  pmrem?.dispose(); renderer?.dispose()
})
</script>

<template>
  <div class="w-full">
    <!-- sin reconstrucción 3D individual para este foco (honesto, sin inventar) -->
    <div
      v-if="noMesh"
      class="relative w-full flex items-center justify-center text-center text-xs px-5 leading-snug btv-caja"
      style="aspect-ratio:5/4;background:var(--escena-fondo);color:var(--escena-texto)"
    >
      {{ L('Sin reconstrucción 3D individual para este foco.', 'No individual 3D reconstruction for this focus.') }}
    </div>

    <template v-else>
      <!-- MÓVIL · PESTAÑAS de trazador (solo en stacked). UN panel grande + estas pestañas
           para alternar Galio/FDG/Densidad sin scroll. Táctiles ≥44px, activa = berenjena
           (DS miriam). aria tablist/tab/aria-selected. La rotación/zoom es compartida → al
           cambiar de pestaña se ve el MISMO encuadre con el otro trazador. -->
      <div
        v-if="stacked"
        class="btv-tabs"
        role="tablist"
        :aria-label="L('Trazador a mostrar', 'Tracer to show')"
      >
        <button
          v-for="(p, i) in PANELS"
          :key="p.id"
          type="button"
          class="btv-tab"
          :class="{ 'is-active': activePanel === i }"
          role="tab"
          :aria-selected="activePanel === i"
          @click="setActivePanel(i)"
        >
          <span class="btv-tab-title">{{ L(p.title.es, p.title.en) }}</span>
          <span class="btv-tab-sub">{{ L(p.sub.es, p.sub.en) }}</span>
        </button>
      </div>

      <!-- TÍTULOS + LEYENDA por panel (encima del canvas). ESCRITORIO: 3 columnas. MÓVIL
           (pestañas): solo el panel ACTIVO (las pestañas ya dicen cuál es). Cada panel:
           título + escala 0→máx. -->
      <div
        class="btv-titles"
        :class="[failed ? 'btv-titles--hidden' : '', stacked ? 'btv-titles--single' : '']"
        aria-hidden="false"
      >
        <template v-for="(p, i) in PANELS" :key="p.id">
          <div v-if="!stacked || activePanel === i" class="btv-title-cell">
            <p class="btv-title">{{ L(p.title.es, p.title.en) }}</p>
            <p class="btv-sub">{{ L(p.sub.es, p.sub.en) }}</p>
            <div class="btv-legend">
              <span class="btv-legend-min">0</span>
              <span class="btv-legend-bar" :style="{ background: `linear-gradient(to right, ${p.legendFrom}, ${p.legendTo})` }" />
              <span class="btv-legend-max"><span class="btv-figure">{{ p.max }}</span><span class="btv-legend-unit">{{ L(p.unit.es, p.unit.en) }}</span></span>
            </div>
          </div>
        </template>
      </div>

      <!-- CANVAS único. ESCRITORIO: 3 viewports en fila (setViewport+setScissor), una cámara
           → giran juntos. MÓVIL (pestañas): UN solo viewport full-size con el panel activo.
           El aspecto del contenedor cambia con el layout. -->
      <!-- ALTURA EN MÓVIL: antes 3 paneles apilados a aspect 5/12 (~860px: scroll excesivo,
           3 huesos pequeños). Ahora UN panel grande cuadrado-ish (aspect 4/5): a ~358px de
           ancho → ~448px de alto, un solo hueso grande y claro (~la mitad de antes). El
           núcleo Three.js NO se toca: solo el dimensionado del contenedor responsive. -->
      <div
        class="relative w-full select-none btv-caja"
        :style="`aspect-ratio:${stacked ? '4/5' : '12/5'};background:var(--escena-fondo);overflow:hidden`"
      >
        <div ref="host" role="img" :aria-label="L('Hueso en 3D · tres mapas del mismo hueso: captación de receptores de somatostatina (⁶⁸Ga-DOTATOC), glucolítica (¹⁸F-FDG) y densidad (TC). Arrástralo para girar; la tabla y las imágenes clave son la alternativa textual.', '3D bone · three maps of the same bone: somatostatin-receptor (⁶⁸Ga-DOTATOC) uptake, glycolytic (¹⁸F-FDG) uptake and density (CT). Drag to rotate; the table and key images are the text alternative.')" class="absolute inset-0 cursor-grab active:cursor-grabbing" :style="failed ? 'opacity:0;pointer-events:none' : ''" />

        <!-- separadores entre vistas (sólo decorativos; el canvas es único). SOLO escritorio
             (3 en fila); en móvil-pestañas hay UN solo panel → sin separadores. -->
        <template v-if="!failed && !stacked">
          <span class="btv-divider" style="left:33.333%" aria-hidden="true" />
          <span class="btv-divider" style="left:66.666%" aria-hidden="true" />
        </template>

        <!-- botón de reencuadre · icono SVG de «recentrar» (dos flechas en círculo),
             ópticamente centrado en su botón (el glifo Unicode ⟲ centraba distinto según
             la fuente del SO). -->
        <button
          v-if="!failed"
          type="button"
          class="btv-reframe"
          :aria-label="L('Reencuadrar la vista', 'Reset the view')"
          :title="L('Reencuadrar', 'Reset view')"
          @click="reframe"
        >
          <svg class="btv-reframe__svg" viewBox="0 0 24 24" focusable="false" aria-hidden="true">
            <!-- dos flechas en arco (recentrar/reencuadrar): arcos abiertos + puntas -->
            <path
              d="M19 12a7 7 0 0 1-11.95 4.95M5 12a7 7 0 0 1 11.95-4.95"
              fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round"
            />
            <path
              d="M17 3.2V7.2H13M7 20.8V16.8H11"
              fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round"
            />
          </svg>
        </button>

        <!-- TOGGLES dentro del visor (abajo-izquierda, columna): la DIANA orientativa y la
             AGUJA de biopsia. AMBOS OFF por defecto y mismo patrón aditivo (un botón para VER,
             y al activarlo aparece su rótulo aditivo debajo del visor; nunca ocultan texto). -->
        <div v-if="!failed && (targetAvailable || biopsyAvailable)" class="btv-toggles">
          <!-- DIANA orientativa (punto coral) -->
          <button
            v-if="targetAvailable"
            type="button"
            class="btv-target-toggle"
            :class="{ 'is-on': showTarget }"
            :aria-pressed="showTarget"
            @click="toggleTarget"
          >
            <span class="btv-target-dot" aria-hidden="true" />
            {{ showTarget
              ? L('Ocultar la diana orientativa', 'Hide orientative target')
              : L('Ver la diana orientativa', 'Show orientative target') }}
          </button>
          <!-- AGUJA de biopsia ILUSTRATIVA (#13): dibuja la aguja sobre el panel de densidad. -->
          <button
            v-if="biopsyAvailable"
            type="button"
            class="btv-biopsy-toggle"
            :class="{ 'is-on': showBiopsy }"
            :aria-pressed="showBiopsy"
            @click="toggleBiopsy"
          >
            <span class="btv-biopsy-dot" aria-hidden="true" />
            {{ showBiopsy
              ? L('Ocultar la biopsia previa', 'Hide prior biopsy')
              : L('Ver la biopsia previa', 'Show prior biopsy') }}
          </button>
        </div>

        <!-- SONDA DE HOVER · tooltip neutro posicionado en el cursor (dentro del visor).
             Lee el valor CRUDO del vértice y lo muestra con magnitud CUALITATIVA (jamás
             2 decimales) + DOBLE CAVEAT honesto. pointer-events:none → nunca estorba el
             giro ni el raycast. El panel sondeado se resalta (su trazador en negrita). -->
        <div
          v-if="probe.show && !failed && !loading"
          class="btv-probe"
          :class="{ 'btv-probe--flip': probe.flipX }"
          :style="{ left: probe.x + 'px', top: probe.y + 'px' }"
          aria-hidden="true"
        >
          <!-- número PROYECTADO (no SUVmáx de informe): se marca como aproximación (≈, peso
               ligero, mono tabular-nums) y la unidad va pequeña/volada → se lee DISTINTO de
               una cifra de informe. La magnitud cualitativa es el titular. -->
          <p class="btv-probe-row" :class="{ 'is-active': probe.channel === 0 }">
            <span class="btv-probe-k">⁶⁸Ga-DOTATOC</span>
            <span class="btv-probe-v">{{ L(qualGa(probe.ga).es, qualGa(probe.ga).en) }} <span class="btv-probe-num"><span class="btv-approx">≈</span><span class="btv-figure">{{ coarseSuv(probe.ga) }}</span><span class="btv-unit">SUV</span></span></span>
          </p>
          <p class="btv-probe-row" :class="{ 'is-active': probe.channel === 1 }">
            <span class="btv-probe-k">¹⁸F-FDG</span>
            <span class="btv-probe-v">{{ L(qualFdg(probe.fdg).es, qualFdg(probe.fdg).en) }} <span class="btv-probe-num"><span class="btv-approx">≈</span><span class="btv-figure">{{ coarseSuv(probe.fdg) }}</span><span class="btv-unit">SUV</span></span></span>
          </p>
          <p class="btv-probe-row" :class="{ 'is-active': probe.channel === 2 }">
            <span class="btv-probe-k">{{ L('Densidad (TC)', 'Density (CT)') }}</span>
            <span class="btv-probe-v">{{ L(qualDensity(probe.density).es, qualDensity(probe.density).en) }} <span class="btv-probe-num"><span class="btv-approx">≈</span><span class="btv-figure">{{ coarseHu(probe.density) }}</span><span class="btv-unit">HU</span></span></span>
          </p>
          <p class="btv-probe-caveat">
            {{ L('Valor proyectado sobre la malla, no SUVmáx de informe · localización aproximada por co-registro (FDG 24/03 y DOTATOC 26/05 son estudios de fechas distintas).',
                 'Value projected onto the mesh, not report SUVmax · location approximate by co-registration (FDG 24/03 and DOTATOC 26/05 are studies from different dates).') }}
          </p>
        </div>

        <!-- cargando -->
        <div v-if="loading && !failed" class="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none">
          <span class="btv-spin" />
          <span class="text-xs" style="color:var(--escena-texto)">{{ L('reconstruyendo 3D…', 'building 3D…') }}</span>
        </div>

        <!-- fallback digno sin-WebGL: fotograma del MISMO CT -->
        <div v-if="failed" class="absolute inset-0">
          <BoneFrameViewer :mesh-key="meshKey" kind="vertebra" />
          <div
            class="absolute bottom-0 inset-x-0 px-2 py-1 text-xs text-center"
            style="color:var(--escena-texto);background:linear-gradient(to top,color-mix(in srgb,var(--escena-fondo) 88%,black),transparent);pointer-events:none"
          >
            {{ L('Vista estática · este navegador no permite 3D interactivo', 'Static view · this browser does not support interactive 3D') }}
          </div>
        </div>
      </div>

      <!-- CAPTION · UNA línea corta de interacción (la honestidad va al desplegable) -->
      <div class="btv-foot">
        <p class="btv-cap">
          {{ failed
            ? L('Reconstrucción del CT · vista estática', 'Reconstruction from the CT · static view')
            : stacked
              ? L('Arrastra para girar · Ctrl o ⌘ + rueda para acercar · cambia de trazador con las pestañas (mismo encuadre)', 'Drag to rotate · Ctrl or ⌘ + scroll to zoom · switch tracer with the tabs (same framing)')
              : L('Arrastra para girar · Ctrl o ⌘ + rueda para acercar · las 3 vistas a la vez', 'Drag to rotate · Ctrl or ⌘ + scroll to zoom · all 3 views at once') }}
        </p>

        <!-- HONESTIDAD REUBICADA · desplegable SUTIL, PLEGADO por defecto. La info
             clínica sigue accesible (criterio del radiólogo) sin abrumar (criterio del
             diseñador). Voz neutral: informa, no concluye. -->
        <!-- (homogeneidad · §13) ⓘ «Cómo se lee el mapa» → tooltip Term (al pasar/enfocar),
             en vez de un <details> de clic-para-ver. La info queda en el aria-label de Term. -->
        <Term v-if="!failed" id="lectura_mapa3d" icono="ph:info" :label="L('Cómo se lee el mapa', 'How to read the map')" />
      </div>

      <!-- RÓTULO HONESTO de la DIANA orientativa (ADITIVO · sólo con el toggle activo).
           Clon del rótulo de la aguja: aparece, nunca oculta. Texto actualizado a la forma
           real del marcador (FOCO coral con volumen calcado en la superficie, ya no un «aro»). -->
      <p v-if="targetAvailable && showTarget" class="btv-target-cap">
        <span class="btv-target-cap-head">
          <span class="btv-target-cap-dot" aria-hidden="true" />
          {{ L('Diana orientativa', 'Orientative target') }}
        </span>
        {{ L('Foco coral parpadeante calcado SOBRE el hueso (sigue su superficie) · zona de máxima captación (≈ dónde apuntaría la biopsia) — una opción, no una indicación.',
             'Blinking coral focus printed ONTO the bone (following its surface) · peak-uptake zone (≈ where the biopsy would aim) — an option, not an instruction.') }}
      </p>

      <!-- RÓTULO HONESTO de la aguja ILUSTRATIVA (sólo con el toggle activo) -->
      <p v-if="biopsyAvailable && showBiopsy" class="btv-biopsy-cap">
        <span class="btv-biopsy-cap-head">
          <span class="btv-biopsy-swatch" :style="{ background: C_NEEDLE }" aria-hidden="true" />
          {{ L('Simulación ILUSTRATIVA de la biopsia previa · sobre el mapa de densidad', 'ILLUSTRATIVE simulation of the prior biopsy · over the density map') }}
        </span>
        {{ L('Trayectoria APROXIMADA, no la real — recreación didáctica. La punta queda en hueso denso (blástico): la biopsia dio solo hueso/músculo, sin tumor evaluable — el hueso blástico denso rinde poco tejido tumoral.',
             'APPROXIMATE trajectory, not the actual one — a teaching recreation. The tip lands in dense (blastic) bone: the biopsy yielded only bone/muscle, no evaluable tumour — dense blastic bone yields little tumour tissue.') }}
        <span class="btv-biopsy-key">
          <span class="btv-biopsy-mk" :style="{ background: C_ENTRY }" aria-hidden="true" /> {{ L('entrada', 'entry') }} ·
          <span class="btv-biopsy-mk" :style="{ background: C_TIP_MK }" aria-hidden="true" /> {{ L('punta (en hueso)', 'tip (in bone)') }}
        </span>
      </p>
    </template>
  </div>
</template>

<style scoped>
/* Sistema v3 (P1): la interfaz HTML del visor pinta con los tokens. El escenario oscuro y sus controles salen de --escena-*;
   la parte clara (pestañas, títulos, pie), de los roles. Quedan con color propio los trazadores (teal de 68Ga, ámbar de FDG y de la aguja
   y el coral de la diana): están PENDIENTES DE FIRMA de Miriam (canon, D7) y salen de aquí cuando se firmen. */

/* El recuadro oscuro del visor (y su versión sin reconstrucción): el radio de los tres visores de /lesiones (--radius-btn). */
.btv-caja { border-radius: var(--radius-btn); }

/* ---- títulos + leyenda por panel ---- */
.btv-titles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 8px;
}
/* Sin WebGL no hay tres paneles que titular. Antes los títulos se quedaban al 45 % de opacidad (1,9:1 de contraste); ahora no se pintan. */
.btv-titles--hidden { display: none; }
/* MÓVIL-PESTAÑAS: un solo título/leyenda (el del panel activo) → una columna a ancho completo. */
.btv-titles--single { grid-template-columns: 1fr; }
@media (max-width: 639px) {
  .btv-titles:not(.btv-titles--single) { grid-template-columns: 1fr; gap: 4px; }
}

/* ---- PESTAÑAS de trazador (solo MÓVIL · stacked) ----
   Fila de 3 pestañas táctiles (≥44px) para alternar Galio/FDG/Densidad sobre el panel único. Mismo lenguaje que <Segmentado>:
   activa = --seleccionado-bg con borde de 2 px (no solo el color); inactivas con el borde de los controles. */
.btv-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-bottom: 8px;
}
.btv-tab {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 1px;
  min-height: var(--control-min);
  padding: 6px 9px;
  border-radius: var(--radius-btn);
  border: 1px solid var(--trazo-interactivo);
  background: transparent;
  color: var(--texto-2);
  cursor: pointer;
  text-align: left;
  line-height: 1.15;
  transition: background var(--dur-micro) var(--curva-salida), border-color var(--dur-micro) var(--curva-salida), color var(--dur-micro) var(--curva-salida);
}
@media (hover: hover) and (pointer: fine) {
  .btv-tab:hover { background: var(--secundario-hover); border-color: var(--texto-1); }
}
.btv-tab:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.btv-tab.is-active {
  background: var(--seleccionado-bg);
  border-color: var(--texto-1);
  color: var(--seleccionado-text);
  box-shadow: inset 0 0 0 1px var(--texto-1);
}
.btv-tab-title {
  font-size: var(--texto-xs);
  font-weight: 700;
  color: inherit;
}
.btv-tab-sub {
  font-size: var(--texto-xs);
  color: inherit;
  /* a 13 px el trazador no cabe en una línea de una pestaña de ~105 px: parte entre palabras (en la fuente del cuerpo, más estrecha que
     la mono) en vez de cortarse con «…» o romper una palabra. El panel de debajo repite el subtítulo del trazador activo. */
  overflow-wrap: break-word;
  max-width: 100%;
  line-height: 1.2;
}
.btv-title-cell { min-width: 0; }
.btv-title {
  font-size: var(--texto-xs);
  font-weight: 700;
  color: var(--texto-1);
  line-height: 1.2;
}
.btv-sub {
  font-size: var(--texto-xs);
  color: var(--texto-2);
  line-height: 1.2;
  margin-top: 1px;
  /* el subtítulo lleva el trazador isotópico (⁶⁸Ga-DOTATOC / ¹⁸F-FDG) → mono de instrumento */
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
}
.btv-legend {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
}
.btv-legend-bar {
  flex: 1 1 auto;
  height: 7px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--trazo-medio);
  min-width: 28px;
}
.btv-legend-min, .btv-legend-max {
  font-size: var(--texto-xs);
  color: var(--texto-2);
  white-space: nowrap;
  display: inline-flex;
  align-items: baseline;
  gap: 2px;
}
/* cifra de instrumento: mono + tabular-nums (los dígitos no «bailan» al cambiar de foco) */
.btv-legend-min { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.btv-figure { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
/* UNIDAD: jerarquía por color y por no ser mono, no por tamaño (bajo 13 px no se baja) */
.btv-legend-unit {
  color: var(--texto-3);
  font-weight: 400;
}

/* ---- canvas / vistas ---- */
.btv-divider {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: color-mix(in srgb, var(--escena-texto) 22%, transparent);
  pointer-events: none;
  z-index: 1;
}
.btv-spin {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2.5px solid color-mix(in srgb, var(--escena-texto) 25%, transparent);
  border-top-color: var(--color-miriam-claro);
  animation: btv-rot 0.8s linear infinite;
}
@keyframes btv-rot { to { transform: rotate(360deg); } }

.btv-reframe {
  position: absolute;
  /* inset > radio del contenedor del visor (--radius-md, 8px, overflow:hidden) → el botón
     despeja la esquina redondeada con aire (a 8px quedaba justo en la tangente). */
  top: 10px;
  right: 10px;
  z-index: 2;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-md);
  border: 1px solid color-mix(in srgb, var(--escena-texto) 28%, transparent);
  background: color-mix(in srgb, var(--escena-fondo) 70%, transparent);
  color: var(--escena-texto);
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: background var(--dur-micro) var(--curva-salida), border-color var(--dur-micro) var(--curva-salida);
}
.btv-reframe__svg {
  display: block;
  width: 17px;
  height: 17px;
}
/* Zona pulsable de 44 px con el ratón: el botón se dibuja a 30 px y la caja transparente de un ::after (inset de -8: el relleno mide 28, 30 menos el borde de 1 px por lado)
   la completa, sin mover nada. Con el dedo el botón ya mide 44 (bloque táctil del final) y el ::after sobraría. */
.btv-reframe::after { content: ''; position: absolute; inset: -8px; }
@media (hover: hover) and (pointer: fine) {
  .btv-reframe:hover { background: var(--escena-velo); border-color: color-mix(in srgb, var(--escena-texto) 50%, transparent); }
}
.btv-reframe:focus-visible { outline: 2px solid var(--color-miriam-claro); outline-offset: 2px; }

/* ---- SONDA DE HOVER · tooltip neutro (sobrio, DS) ----
   Placa oscura translúcida sobre el escenario, sin color de marca (neutro): el
   valor lo dan magnitud cualitativa + redondeo grosero, y el doble caveat lo enmarca.
   pointer-events:none → nunca captura el giro/raycast; se desplaza un poco del cursor. */
.btv-probe {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  transform: translate(12px, 14px);
  max-width: 260px;
  padding: 7px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid color-mix(in srgb, var(--escena-texto) 30%, transparent);
  background: color-mix(in srgb, var(--escena-fondo) 92%, black);
  box-shadow: 0 4px 14px color-mix(in srgb, black 40%, transparent);
  color: var(--escena-texto);
  font-size: var(--texto-xs);
  line-height: 1.3;
}
/* cerca del borde derecho → abrir hacia la IZQUIERDA del cursor (no se sale del visor) */
.btv-probe--flip { transform: translate(calc(-100% - 12px), 14px); }
.btv-probe-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin: 0;
  color: color-mix(in srgb, var(--escena-texto) 80%, transparent);          /* filas no activas atenuadas */
}
.btv-probe-row.is-active { color: var(--color-bg); }   /* el panel sondeado, resaltado */
/* etiqueta del trazador: mono (instrumento), superíndices isotópicos ya en el texto */
.btv-probe-k {
  font-size: var(--texto-xs);
  white-space: nowrap;
  font-family: var(--font-mono);
  letter-spacing: -0.01em;
}
.btv-probe-v {
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
}
/* valor PROYECTADO (sonda) — DISTINTO de un SUVmáx de informe: peso ligero, color
   atenuado, cifra mono tabular-nums, marca de aproximación ≈ aún más ligera, unidad
   en el mismo cuerpo. La honestidad la codifica la tipografía: dato blando, no duro. */
.btv-probe-num {
  font-weight: 400;
  font-size: var(--texto-xs);
  color: color-mix(in srgb, var(--escena-texto) 75%, transparent);
  display: inline-flex;
  align-items: baseline;
  gap: 1px;
}
.btv-probe-num .btv-approx {
  font-weight: 300;
  opacity: 0.85;
  margin-right: 0.5px;
}
.btv-probe-num .btv-figure {
  color: color-mix(in srgb, var(--escena-texto) 90%, transparent);          /* la cifra un punto más clara que el resto del bloque proyectado */
}
.btv-probe-num .btv-unit {
  font-weight: 400;
  color: color-mix(in srgb, var(--escena-texto) 70%, transparent);
  margin-left: 1px;
}
.btv-probe-caveat {
  margin: 5px 0 0;
  padding-top: 5px;
  border-top: 1px solid color-mix(in srgb, var(--escena-texto) 16%, transparent);
  font-size: var(--texto-xs);
  line-height: 1.35;
  color: color-mix(in srgb, var(--escena-texto) 80%, transparent);
  font-style: italic;
}
/* en táctil el tooltip un punto mayor (se lee sin cursor fino) */
@media (pointer: coarse) {
  .btv-probe { font-size: var(--texto-sm); max-width: 280px; }
  .btv-probe-k, .btv-probe-num, .btv-probe-caveat { font-size: var(--texto-xs); }
}

/* TOGGLES dentro del visor (abajo-izquierda, columna). Ambos botones (diana + aguja)
   comparten zona y estilo de overlay: misma anchura de chip, sin solaparse, por encima
   del canvas pero sin tapar el botón de reencuadre (arriba-derecha). */
.btv-toggles {
  position: absolute;
  /* inset > radio del contenedor del visor (--radius-md, 8px, overflow:hidden) → los chips
     despejan la esquina inf-izq redondeada (a 8px quedaban en la tangente). */
  left: 10px;
  bottom: 10px;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: flex-start;
}

/* Toggle de la DIANA orientativa — overlay (mismo patrón que la aguja), punto coral.
   DS: borde coral sobre placa oscura translúcida, legible sobre el escenario. El coral es la acción (--color-cta). */
.btv-target-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  border: 1px solid color-mix(in srgb, var(--color-cta) 55%, transparent);
  background: color-mix(in srgb, var(--escena-fondo) 72%, transparent);
  color: color-mix(in srgb, var(--color-cta) 40%, var(--color-bg));
  font-size: var(--texto-xs);
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: background var(--dur-micro) var(--curva-salida), border-color var(--dur-micro) var(--curva-salida), color var(--dur-micro) var(--curva-salida);
}
@media (hover: hover) and (pointer: fine) {
  .btv-target-toggle:hover { background: var(--escena-velo); border-color: color-mix(in srgb, var(--color-cta) 85%, transparent); }
}
.btv-target-toggle:focus-visible { outline: 2px solid var(--color-cta); outline-offset: 2px; }
.btv-target-toggle.is-on { background: color-mix(in srgb, var(--color-cta) 18%, transparent); border-color: color-mix(in srgb, var(--color-cta) 95%, transparent); color: color-mix(in srgb, var(--color-cta) 26%, var(--color-bg)); }
.btv-target-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 2px solid var(--color-cta);
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--color-miriam) 40%, transparent);
  background: transparent;
}
.btv-target-toggle.is-on .btv-target-dot { background: var(--color-cta); }

/* Toggle de la aguja de biopsia ILUSTRATIVA — mismo overlay (la posición la da .btv-toggles). Ámbar de la aguja (C_NEEDLE): PENDIENTE DE FIRMA. */
.btv-biopsy-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  border: 1px solid rgba(217, 138, 43, 0.55);
  background: color-mix(in srgb, var(--escena-fondo) 72%, transparent);
  color: #e7c79a;
  font-size: var(--texto-xs);
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: background var(--dur-micro) var(--curva-salida), border-color var(--dur-micro) var(--curva-salida), color var(--dur-micro) var(--curva-salida);
}
@media (hover: hover) and (pointer: fine) {
  .btv-biopsy-toggle:hover { background: var(--escena-velo); border-color: rgba(217, 138, 43, 0.85); }
}
.btv-biopsy-toggle:focus-visible { outline: 2px solid #d98a2b; outline-offset: 2px; }
.btv-biopsy-toggle.is-on { background: rgba(217, 138, 43, 0.18); border-color: rgba(217, 138, 43, 0.95); color: #f3d8ad; }
.btv-biopsy-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #d98a2b;
  box-shadow: 0 0 0 2px rgba(217, 138, 43, 0.25);
}

/* rótulo honesto de la aguja: prosa, así que en la fuente del cuerpo (no en mono) y a 13 px */
.btv-biopsy-cap {
  font-size: var(--texto-xs);
  text-align: left;
  margin-top: 6px;
  padding: 7px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(217, 138, 43, 0.35);
  background: rgba(217, 138, 43, 0.07);
  font-family: var(--font-body);
  line-height: 1.45;
  color: var(--texto-1);
}
.btv-biopsy-cap-head {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.btv-biopsy-swatch {
  display: inline-block;
  width: 14px;
  height: 4px;
  border-radius: var(--radius-sm);
  border: 1px solid color-mix(in srgb, var(--escena-texto) 70%, var(--escena-fondo));
}
.btv-biopsy-key { display: inline-flex; align-items: center; gap: 5px; margin-left: 2px; }
.btv-biopsy-mk { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }

/* rótulo honesto de la DIANA orientativa (ADITIVO · clon del de la aguja, tono coral/malva) */
.btv-target-cap {
  font-size: var(--texto-xs);
  text-align: left;
  margin-top: 6px;
  padding: 7px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid color-mix(in srgb, var(--color-cta) 35%, transparent);
  background: color-mix(in srgb, var(--color-cta) 7%, transparent);
  font-family: var(--font-body);
  line-height: 1.45;
  color: var(--texto-1);
}
.btv-target-cap-head {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.btv-target-cap-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 2px solid var(--color-cta);
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--color-miriam) 55%, transparent);
}

/* PIE del visor · una sola línea de interacción + el desplegable de honestidad, en una
   fila que se reparte (la línea a la izquierda, el «Cómo se lee» a la derecha). En
   estrecho se apila sin huecos muertos. */
.btv-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: 8px;
}
/* CAPTION sobre fondo CREAM (no oscuro): fuente del cuerpo, color legible (AA),
   alineado a la izquierda. UNA sola línea de interacción; lo demás va al desplegable. */
.btv-cap {
  font-size: var(--texto-xs);
  text-align: left;
  font-family: inherit;
  line-height: 1.4;
  color: var(--texto-2);
  margin: 0;
}

/* (homogeneidad) CSS de .btv-read* eliminado: la ⓘ «Cómo se lee el mapa» pasó a tooltip Term. */

/* ── MÓVIL / TÁCTIL · áreas de toque ≥44px en los controles del visor ──────────
   En punteros gruesos (dedo) los overlays (reencuadre, toggles diana/aguja) y la
   leyenda crecen para cumplir la diana táctil sin descuadrar el escritorio (ratón).
   El marcador 3D y su parpadeo NO se tocan; esto es solo dimensionado de la UI HTML. */
@media (pointer: coarse) {
  .btv-reframe { width: var(--control-min); height: var(--control-min); }
  .btv-reframe::after { content: none; }
  .btv-reframe__svg { width: 22px; height: 22px; }
  .btv-target-toggle,
  .btv-biopsy-toggle {
    min-height: var(--control-min);
    padding: 9px 12px;
  }
  .btv-toggles { gap: 8px; }
  .btv-tab { min-height: 48px; }
}

/* Revisión del barrido: con el ratón, desde lg, los toggles de la diana y de la aguja miden 44 px de alto (27 hasta ahora; con el dedo ya los subía el bloque de arriba, y por
   debajo de lg con ratón no se toca, como el resto de la tanda). No hay sitio para dos zonas invisibles de 44 px: entre los dos botones hay 6 px y se pisarían. */
@media (min-width: 1024px) {
  .btv-target-toggle,
  .btv-biopsy-toggle { min-height: var(--control-min); }
}

/* ── MOTION · transiciones de estado del CHROME (pestañas, toggles, reencuadre) ──────
   Las curvas y duraciones son las del sistema (--curva-salida, --dur-micro). prefers-reduced-motion: sin transición y sin giro del
   spinner. El núcleo Three.js, el marcador y su pulso se gestionan en JS (reduceMotion) — aquí solo la UI HTML. */
@media (prefers-reduced-motion: reduce) {
  .btv-tab,
  .btv-target-toggle,
  .btv-biopsy-toggle,
  .btv-reframe {
    transition-duration: 0.001s;
  }
  .btv-spin { animation: none; }
}
</style>
