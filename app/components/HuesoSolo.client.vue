<script setup lang="ts">
/**
 * HuesoSolo — un hueso de Miriam en 3D con sus focos dentro (plan aprobado el 25-dic-2026). Motor de HigadoSolo, sin sus piezas de
 * hígado: el hueso va translúcido para que se vea dónde cae cada foco, y los focos, opacos. Una fecha cada vez: la malla es la del
 * TC de ese PET y los focos, los de ese día; aquí no se alinea ni se empareja nada entre fechas.
 *
 * Tres vistas del mismo hueso (27-dic-2026, tras ver el visor de /lesiones): CAPTACIÓN FDG y DENSIDAD DEL TC pintan el hueso
 * opaco, un valor por vértice (el SUV más alto y la densidad media en sus primeros 10 mm hacia dentro, solo dentro de este hueso;
 * lo emite visor3d.py); la FDG con la misma escala que los cortes. ZONA MEDIDA deja el hueso translúcido con la malla de lo que
 * pasó el umbral dentro: suave si conserva su volumen (±10 %) y, si no, en los vóxeles del TC.
 * Ninguna cifra sale de aquí: las pone la página desde hueso.json.
 *
 * EVOLUCIÓN (28-dic-2026, Miriam: «un cambiador de fecha en el visor… que cambie evolutivamente como en el hígado, no de golpe»):
 * con `evo`, el hueso es el del último PET y todas las fechas van superpuestas sobre él (visor3d web-hueso-evolucion). El
 * pintado de cada fecha se funde con el de la siguiente y cada foco es una pista (centro y un radio por dirección por fecha,
 * con un mismo umbral en todas) que crece, encoge, aparece o se apaga poco a poco, como las lesiones de HigadoSolo. La fecha
 * se elige en la barra del visor y es la misma que la de la página (`v-model:momento`). El foco elegido sigue siendo la
 * posición en la lista de la página: su pista es la que lleva su fila de hueso.json esa fecha (`num`).
 *
 * Se gira arrastrando, se acerca con pellizco o Ctrl/⌘ + rueda; tocar un foco lo elige y la cámara va a él; tocar fuera, o Escape,
 * vuelve al hueso entero. Con teclado: flechas giran, + y - acercan, Intro recorre los focos. La lista de focos vive en la página
 * y comparte el elegido (`v-model`, su posición en la lista).
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import type { DatosHuesoEvo, PiezaEvo, PiezaHueso3D } from '~/utils/hueso'
import { bytesEvo, tramoAnimable } from '~/utils/hueso'

// cifras: el texto de cada foco ya hecho por la página desde hueso.json (fuente única); el 3D no pinta cifras propias
// pieza: el hueso de la fecha de la página (null en evolución si ese día no tiene focos propios)
const props = defineProps<{ base: string; pieza: PiezaHueso3D | null; alt: string; rampa?: [number, number]; cifras: (string | null)[]
  evo?: { datos: DatosHuesoEvo; pieza: PiezaEvo; base: string } | null; fechaTexto?: (f: string) => string }>()
const momento = defineModel<number>('momento', { default: 0 })
const sinPinta = ref(false)
const emit = defineEmits<{ fallo: [] }>()
const elegido = defineModel<number | null>({ default: null })
const idAyuda = useId()
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)

const host = ref<HTMLDivElement | null>(null)
const ficha = ref<HTMLDivElement | null>(null)
const arriba = ref<HTMLDivElement | null>(null)
const cargando = ref(true)
const fallo = ref(false)
const debajo = ref<number | null>(null)

const RAS_A_THREE = new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1)
let renderer: THREE.WebGLRenderer | null = null
let pmrem: THREE.PMREMGenerator | null = null
let controls: OrbitControls | null = null
let ro: ResizeObserver | null = null
let io: IntersectionObserver | null = null
let raf = 0
let enVista = true
let pinta = true
let ido = false
let radio = 100
let sueltaCarga: () => void = () => {}
let sueltaRueda: () => void = () => {}
let vuelo: { de: THREE.Vector3; a: THREE.Vector3; objDe: THREE.Vector3; objA: THREE.Vector3; t0: number; ms: number } | null = null
const escena = new THREE.Scene()
const camara = new THREE.PerspectiveCamera(26, 1, 1, 5000)
const rayo = new THREE.Raycaster()
const focos: THREE.Mesh[] = []
let contorno: THREE.Mesh | null = null
const translucidos: THREE.Mesh[] = []
let pintado: THREE.Mesh | null = null
const colores: Partial<Record<'fdg' | 'hu', THREE.BufferAttribute>> = {}
type Vista = 'fdg' | 'hu' | 'zona'
const vista = ref<Vista>('zona')
const hayPinta = ref(false)
const COLOR_FOCO = new THREE.Color(), COLOR_HUESO = new THREE.Color()

// ── evolución: estado de la animación ──
const EVO = computed(() => props.evo ?? null)
const nFechas = computed(() => EVO.value?.datos.fechas.length ?? 0)
let vivo = momento.value                    // la fecha que se ve ahora, con decimales mientras pasa de una a otra
let dirs = new Float32Array()               // direcciones de la icosfera, ya en el marco de three
let radios: Uint16Array[][] = []            // [pista][fecha] → un radio por dirección, centésimas de mm
let centrosEvo: THREE.Vector3[][] = []      // [pista][fecha]
let pintasEvo: (Record<'fdg' | 'hu', Float32Array> | null)[] = []
let mezcla: THREE.BufferAttribute | null = null
// tramos entre equipos: los focos de cada extremo con su umbral propio, en malla rayada (relleno tenue + alambre);
// no se tocan ni llevan ficha: muestran dónde sigue cada foco, no cuánto cambia
const cruces: { tramo: number; relleno: THREE.Mesh; alambre: THREE.Mesh; r: [Uint16Array, Uint16Array]; c: [THREE.Vector3, THREE.Vector3]; pareja: boolean; robusto: boolean }[] = []
const enCruce = ref(false)                  // el momento que se ve está dentro de un tramo entre equipos
const quieta = ref(true)                    // la animación ha llegado a la fecha elegida
/** Las pistas (mallas) de la fila k de la lista en la fecha elegida: con el umbral común una zona del día puede partirse en dos,
 *  y las dos son suyas. Sin evolución, la malla k. */
function mallasDe(k: number | null): THREE.Mesh[] {
  if (k == null) return []
  if (!EVO.value) return focos[k] ? [focos[k]!] : []
  const n = props.pieza?.focos[k]?.num
  return n == null ? [] : focos.filter((_, i) => EVO.value!.pieza.pistas[i]!.num[momento.value] === n)
}
/** La mayor de ellas, la que se señala con la cámara y la ficha. */
function mallaDe(k: number | null): THREE.Mesh | null {
  const v = mallasDe(k).filter((m) => m.visible)
  return v.sort((a, b) => b.geometry.boundingSphere!.radius - a.geometry.boundingSphere!.radius)[0] ?? null
}
/** La fila de la lista que es esta malla (al revés que mallaDe). */
function kDe(i: number): number | null {
  if (!EVO.value) return i
  const n = EVO.value.pieza.pistas[i]?.num[momento.value]
  const k = n == null ? -1 : props.pieza?.focos.findIndex((f) => f.num === n) ?? -1
  return k >= 0 ? k : null
}

const info = computed(() => {
  if (enCruce.value) return null
  const k = debajo.value ?? elegido.value
  const f = k == null ? null : props.pieza?.focos[k]
  return f ? { k, titulo: `${L('Foco', 'Focus')} ${k! + 1}`, dato: props.cifras[k!] ?? '' } : null
})
const voz = computed(() => {
  const k = elegido.value, f = k == null ? null : props.pieza?.focos[k]
  const dia = EVO.value && props.fechaTexto ? `${props.fechaTexto(EVO.value.datos.fechas[momento.value]!)}: ` : ''
  return dia + (f ? [`${L('Foco', 'Focus')} ${k! + 1}`, props.cifras[k!]].filter(Boolean).join(', ') : L('Hueso entero', 'Whole bone'))
})

const centro = (m: THREE.Mesh) => m.geometry.boundingSphere!.center.clone()
const lejos = () => radio * Math.max(1.05, 1.15 / camara.aspect) / Math.sin(THREE.MathUtils.degToRad(camara.fov / 2))
// al elegir un foco la cámara se acerca a medias: el foco crece, pero se sigue viendo en qué parte del hueso está
const cerca = (m: THREE.Mesh) => Math.max(lejos() * 0.62, m.geometry.boundingSphere!.radius * 8)
function talla() {
  const el = host.value
  if (!el || !renderer) return
  const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight)
  renderer.setSize(w, h, false); camara.aspect = w / h; camara.updateProjectionMatrix(); pinta = true
}
function vuela(objetivo: THREE.Vector3, distancia: number) {
  const dir = camara.position.clone().sub(controls!.target).normalize()
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  vuelo = { de: camara.position.clone(), a: objetivo.clone().addScaledVector(dir, distancia), objDe: controls!.target.clone(), objA: objetivo.clone(), t0: performance.now(), ms: quieto ? 1 : 600 }
  if (quieto) renderer?.domElement.animate([{ opacity: 0.2 }, { opacity: 1 }], 200)
}
function pintaEleccion() {
  const suyas = mallasDe(elegido.value)
  focos.forEach((m, i) => {
    // el elegido no depende solo del color: él va encendido y con contorno, y los demás se oscurecen (≥3:1 contra el elegido, comité de diseño 27-dic-26).
    const mat = m.material as THREE.MeshStandardMaterial, suyo = elegido.value == null || suyas.includes(m)
    if (pintada()) {
      // sobre el hueso pintado solo va el foco elegido, translúcido y por encima de la superficie: sin él, elegirlo en la lista
      // no marcaba nada en el hueso (comité de diseño, 27-dic-26)
      m.visible = suyas.includes(m) && hayForma(i)
      mat.transparent = true; mat.opacity = 0.6; mat.depthWrite = false; mat.depthTest = false; m.renderOrder = 5
      mat.color.copy(COLOR_FOCO); mat.emissive.copy(COLOR_FOCO); mat.emissiveIntensity = 0.12; mat.toneMapped = true
    } else {
      // el elegido, coral encendido y siempre por delante (un foco grande delante no lo tapa); los demás, coral oscuro y tenue,
      // opacidad, que no se confunda con el hueso. Sin foco elegido, todos sólidos.
      const solo = suyas.includes(m)
      m.visible = hayForma(i)
      mat.transparent = !suyo; mat.opacity = suyo ? 1 : 0.22; mat.depthWrite = suyo; mat.depthTest = !solo; m.renderOrder = solo ? 6 : 0
      // el elegido, casi todo emisivo y sin tone mapping: sale el coral de la marca y no un melocotón quemado por las luces;
      // conserva un 35 % de color difuso para que se lea su volumen
      // (solo cuando hay uno elegido; sin elección, todos con luz normal para que se lea la forma de cada uno)
      mat.color.copy(COLOR_FOCO).multiplyScalar(solo ? 0.35 : suyo ? 1 : 0.2); mat.emissive.copy(COLOR_FOCO).multiplyScalar(suyo ? 1 : 0.2)
      mat.emissiveIntensity = solo ? 0.7 : suyo ? 0.12 : 0.05; mat.toneMapped = !solo
    }
    mat.needsUpdate = true
  })
  translucidos.forEach((m) => { m.visible = !pintada() })
  if (pintado) {
    pintado.visible = pintada()
    if (pintada() && !EVO.value) { pintado.geometry.setAttribute('color', colores[vista.value as 'fdg' | 'hu']!) }
  }
  const m = mallaDe(elegido.value)
  if (contorno) {
    contorno.visible = !!m
    // la malla del foco, un 10 % más grande desde su centro y pintada por la cara de detrás (las mallas llegan con el giro invertido): queda un filo claro alrededor
    if (m) { contorno.geometry = m.geometry; contorno.scale.setScalar(1.1); contorno.position.copy(centro(m)).multiplyScalar(-0.1) }
    // por delante como el foco, justo debajo de él
    const cm = contorno.material as THREE.MeshBasicMaterial; cm.depthTest = false; contorno.renderOrder = 5
    if (pintada()) contorno.visible = false
  }
  pinta = true
}
function pintada() { return vista.value !== 'zona' && !!pintado }
// una pista con todos sus radios a 0 en este momento no tiene forma: no se dibuja ni se puede tocar
const forma = new Set<number>()
const hayForma = (i: number) => !EVO.value || forma.has(i)
watch(vista, () => { situa(); pintaEleccion() })
watch(elegido, (k) => {
  if (cargando.value) return
  pintaEleccion()
  const m = mallaDe(k)
  if (m && m.visible) vuela(centro(m), cerca(m))
  else vuela(new THREE.Vector3(), lejos())
})
watch(momento, () => {
  quieta.value = false; pinta = true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) renderer?.domElement.animate([{ opacity: 0.2 }, { opacity: 1 }], 200)
})
// la barra de fechas del visor: una por PET con imagen; entre dos de equipo distinto, una marca de «no comparable»
const fechasEvo = computed(() => (EVO.value ? EVO.value.datos.fechas.map((f, i) => ({
  i, t: props.fechaTexto ? props.fechaTexto(f) : f,
  corte: i > 0 && !EVO.value!.datos.comparable[i - 1],
  suelta: !EVO.value!.pieza.registro[i]?.valido,
})) : []))
const avisoFecha = computed(() => {
  if (enCruce.value) return L('Tramo entre equipos distintos: muestra dónde sigue cada foco; el cambio de tamaño lo valora el informe de medicina nuclear.', 'Stretch between different scanners: it shows where each focus continues; the change in size is assessed by the nuclear medicine report.')
  const x = fechasEvo.value[momento.value]
  if (!x) return ''
  if (x.suelta) return L(`El ${x.t} este hueso no se pudo superponer al del último PET: esa fecha va sin pintado ni zona.`, `On ${x.t} this bone could not be overlaid on the latest PET: that date has no painting and no zone.`)
  return x.corte ? L('Equipo distinto al de la fecha anterior: captación y tamaño no se comparan con ella.', 'Different scanner from the previous date: uptake and size are not compared with it.') : ''
})
function teclaFechaEvo(e: KeyboardEvent) {
  const T = nFechas.value, a = ({ ArrowLeft: momento.value - 1, ArrowUp: momento.value - 1, ArrowRight: momento.value + 1, ArrowDown: momento.value + 1, Home: 0, End: T - 1 } as Record<string, number>)[e.key]
  if (a == null) return
  e.preventDefault(); e.stopPropagation(); momento.value = Math.min(T - 1, Math.max(0, a))
  nextTick(() => (host.value?.parentElement?.querySelector(`[data-fecha="${momento.value}"]`) as HTMLElement | null)?.focus())
}
function mueve(giro: number, inclina: number, escala = 1) {
  if (!controls) return
  const s = new THREE.Spherical().setFromVector3(camara.position.clone().sub(controls.target))
  s.theta += giro; s.phi = Math.min(Math.PI - 0.1, Math.max(0.1, s.phi + inclina))
  s.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.radius * escala))
  vuelo = null; camara.position.setFromSpherical(s).add(controls.target); pinta = true
}
const opciones = computed<{ v: Vista; t: string }[]>(() => [
  { v: 'fdg', t: L('Captación FDG', 'FDG uptake') }, { v: 'hu', t: L('Densidad del TC', 'CT density') }, { v: 'zona', t: L('Zona medida', 'Measured zone') }])
const mandos = computed(() => [
  { t: L('Acercar', 'Zoom in'), d: 'M9 3v12M3 9h12', y: 0, z: 0.8 },
  { t: L('Alejar', 'Zoom out'), d: 'M3 9h12', y: 0, z: 1.25 },
  { t: L('Ver más desde arriba', 'Tilt up'), d: 'M4 11l5-5 5 5', y: -0.3, z: 1 },
  { t: L('Ver más desde abajo', 'Tilt down'), d: 'M4 7l5 5 5-5', y: 0.3, z: 1 },
])
function coloca() {
  const el = ficha.value, m = info.value ? mallaDe(info.value.k!) : null
  if (!el || !m || !m.visible) { if (el) el.style.visibility = 'hidden'; return }
  const p = centro(m), w = host.value!.clientWidth, h = host.value!.clientHeight
  const borde = p.clone().add(new THREE.Vector3(0, m.geometry.boundingSphere!.radius, 0).applyQuaternion(camara.quaternion)).project(camara)
  p.project(camara)
  const px = (p.x + 1) / 2 * w, x = Math.min(w - el.offsetWidth / 2 - 4, Math.max(el.offsetWidth / 2 + 4, px)), y = (1 - p.y) / 2 * h, r = Math.abs(borde.y - p.y) / 2 * h
  // la ficha nunca sube por encima de la barra de arriba: taparía la fecha y la vista elegidas (comité de diseño, 28-dic-26)
  const techo = arriba.value && getComputedStyle(arriba.value).position === 'absolute' ? arriba.value.offsetTop + arriba.value.offsetHeight + 8 : 0
  const cabe = y - r - 10 - el.offsetHeight > techo
  el.style.transform = `translate(${x}px, ${cabe ? y - r - 10 : Math.min(h - el.offsetHeight, y + r + 10)}px) translate(-50%, ${cabe ? '-100%' : '0'})`
  // el pico señala el foco aunque la ficha se haya corrido para caber
  el.style.setProperty('--pico', `${Math.max(-el.offsetWidth / 2 + 10, Math.min(el.offsetWidth / 2 - 10, px - x))}px`); el.dataset.abajo = cabe ? '' : '1'
  el.style.visibility = 'visible'
}
watch(info, () => { pinta = true }, { flush: 'post' })

function alcanza(e: PointerEvent) {
  const r = host.value!.getBoundingClientRect()
  rayo.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camara)
  const o = rayo.intersectObjects(focos.filter((m) => m.visible), false)[0]?.object as THREE.Mesh | undefined
  return o ? kDe(focos.indexOf(o)) : null
}
function pasa(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || e.buttons || cargando.value) return
  const k = alcanza(e)
  if (k !== debajo.value) { debajo.value = k; host.value!.style.cursor = k == null ? '' : 'pointer' }
}
const sale = () => { debajo.value = null; if (host.value) host.value.style.cursor = '' }
let gesto = { x: 0, y: 0, t: 0 }
function baja(e: PointerEvent) { gesto = { x: e.clientX, y: e.clientY, t: performance.now() } }
function sube(e: PointerEvent) {
  if (cargando.value || Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 6 || performance.now() - gesto.t > 400) return
  const k = alcanza(e), r = host.value!.getBoundingClientRect()
  // Girar sin arrastrar (WCAG 2.5.7): con el hueso entero, tocar el fondo lo gira hacia ese lado.
  if (k == null && elegido.value == null) mueve(e.clientX < r.left + r.width / 2 ? Math.PI / 4 : -Math.PI / 4, 0)
  else elegido.value = k === elegido.value ? null : k
}
function tecla(e: KeyboardEvent) {
  if (cargando.value || e.ctrlKey || e.metaKey || e.altKey) return
  const paso = ({ ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15], '+': [0, 0, 0.85], '=': [0, 0, 0.85], '-': [0, 0, 1.18] } as Record<string, [number, number, number?]>)[e.key]
  const n = props.pieza?.focos.length ?? 0
  if (e.key === 'Escape') elegido.value = null
  else if (e.key === 'Enter' && n) {
    e.preventDefault()
    const i = elegido.value ?? (e.shiftKey ? n : -1)
    elegido.value = (i + (e.shiftKey ? n - 1 : 1)) % n
  } else if (paso) { e.preventDefault(); mueve(...paso) }
}

// El hueso pintado: rampas de /lesiones (BoneTriView), lineales. La FDG va con la escala de los cortes (SUV 1,5 claro → 10 pleno),
// así que la médula normal (~SUV 2-3) apenas se tiñe; la densidad, de 50 a 700 HU como en /lesiones.
type Parada = [number, [number, number, number]]
const RAMPA_FDG: Parada[] = [[0, [222, 221, 214]], [0.18, [214, 198, 168]], [0.42, [232, 168, 92]], [0.68, [214, 110, 28]], [1, [150, 64, 10]]]
const RAMPA_HU: Parada[] = [[0, [226, 219, 204]], [0.22, [206, 184, 148]], [0.45, [183, 142, 92]], [0.68, [138, 94, 50]], [0.86, [96, 60, 30]], [1, [58, 34, 16]]]
const HU_RAMPA: [number, number] = [50, 700]
function enRampa(p: Parada[], t: number): THREE.Color {
  t = Math.min(Math.max(t, 0), 1)
  let k = 0
  while (k < p.length - 2 && t > p[k + 1]![0]) k++
  const [ta, ca] = p[k]!, [tb, cb] = p[k + 1]!, f = (t - ta) / (tb - ta || 1)
  const a = new THREE.Color().setRGB(ca[0] / 255, ca[1] / 255, ca[2] / 255, THREE.SRGBColorSpace)
  const b = new THREE.Color().setRGB(cb[0] / 255, cb[1] / 255, cb[2] / 255, THREE.SRGBColorSpace)
  return a.lerp(b, f)
}
// «sin dato» (fuera del campo del PET, o sin muestra dentro del hueso): gris azulado frío, fuera de las dos rampas cálidas,
// para que no se lea como «capta poco»
const SIN_DATO = new THREE.Color().setRGB(0.42, 0.45, 0.52, THREE.SRGBColorSpace)
const SIN_DATO_CSS = `#${SIN_DATO.getHexString(THREE.SRGBColorSpace)}`
const hayHueco = reactive({ fdg: false, hu: false })
const rampaFdg = computed<[number, number]>(() => props.rampa ?? [1.5, 10])
/** La barra de la leyenda sale de la MISMA función que pinta el hueso (11 muestras). */
const leyenda = computed(() => {
  if (vista.value === 'zona') return null
  const p = vista.value === 'fdg' ? RAMPA_FDG : RAMPA_HU
  const pasos = Array.from({ length: 11 }, (_, i) => `#${enRampa(p, i / 10).getHexString(THREE.SRGBColorSpace)} ${i * 10}%`)
  const [a, b] = vista.value === 'fdg' ? rampaFdg.value : HU_RAMPA
  const n = (x: number) => x.toLocaleString(locale.value, { maximumFractionDigits: 1 })
  return vista.value === 'fdg'
    ? { titulo: L('Captación FDG', 'FDG uptake'), hueco: hayHueco.fdg ? L('sin dato del PET', 'no PET data') : '', desde: `SUV ${n(a)} ${L('o menos', 'or less')}`, hasta: `${n(b)} ${L('o más', 'or more')}`, fondo: `linear-gradient(to right, ${pasos.join(', ')})` }
    : { titulo: L('Densidad del TC', 'CT density'), hueco: hayHueco.hu ? L('sin dato', 'no data') : '', desde: `${n(a)} HU ${L('o menos', 'or less')}`, hasta: `${n(b)} ${L('o más', 'or more')}`, fondo: `linear-gradient(to right, ${pasos.join(', ')})` }
})
async function trae(url: string): Promise<Uint8Array> {
  const r = await fetch(url)
  if (!r.ok || !r.body || typeof DecompressionStream === 'undefined') throw new Error(`sin pintado: ${r.status}`)
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
/** Los dos canales de un pintado (uint8) en colores por vértice, con las rampas de arriba. */
function colorea(datos: Uint8Array, n: number, pz: { tope_suv: number; hu_rango: [number, number]; sin_dato: number }) {
  if (datos.length !== 2 * n) throw new Error(`pintado de ${datos.length} valores para ${n} vértices`)
  const [hlo, hhi] = pz.hu_rango, [r0, r1] = rampaFdg.value, sale = {} as Record<'fdg' | 'hu', Float32Array>
  for (const canal of ['fdg', 'hu'] as const) {
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const o = datos[(canal === 'fdg' ? 0 : n) + i]!
      if (o === pz.sin_dato) { col[i * 3] = SIN_DATO.r; col[i * 3 + 1] = SIN_DATO.g; col[i * 3 + 2] = SIN_DATO.b; hayHueco[canal] = true; continue }
      const b = o / 255
      const t = canal === 'fdg' ? (b * pz.tope_suv - r0) / (r1 - r0) : (hlo + b * (hhi - hlo) - HU_RAMPA[0]) / (HU_RAMPA[1] - HU_RAMPA[0])
      const c = enRampa(canal === 'fdg' ? RAMPA_FDG : RAMPA_HU, t); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    sale[canal] = col
  }
  return sale
}
function ponPinta(gh: THREE.BufferGeometry, datos: Uint8Array) {
  const c = colorea(datos, gh.getAttribute('position').count, props.pieza!.pinta!)
  colores.fdg = new THREE.BufferAttribute(c.fdg, 3); colores.hu = new THREE.BufferAttribute(c.hu, 3)
  const g = gh.clone(); g.setAttribute('color', colores.fdg!)
  pintado = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }))
  pintado.visible = false; escena.add(pintado)
  hayPinta.value = true; vista.value = 'fdg'
}

/** La evolución: pistas de focos (icosfera deformada por sus radios) y el pintado de cada fecha sobre la malla de referencia. */
async function cargaEvo(gh: THREE.BufferGeometry) {
  const E = EVO.value!, P = E.pieza, T = nFechas.value, D = P.direcciones, N = P.pistas.length
  const r = await fetch(E.base + P.evo), b = await r.arrayBuffer()
  if (!r.ok || b.byteLength !== bytesEvo(P, T)) throw new Error(`evolución: ${r.status}, ${b.byteLength} bytes`)
  let o = 0
  const ras = new Float32Array(b, o, D * 3); o += D * 12
  const caras = new Uint16Array(b, o, P.caras * 3); o += P.caras * 6
  const todo = new Uint16Array(b, o, N * T * D), v = new THREE.Vector3()
  dirs = new Float32Array(D * 3)
  for (let k = 0; k < D; k++) v.fromArray(ras, 3 * k).applyMatrix4(RAS_A_THREE).toArray(dirs, 3 * k)
  P.pistas.forEach((p, i) => {
    radios.push(Array.from({ length: T }, (_, t) => todo.subarray((i * T + t) * D, (i * T + t + 1) * D)))
    centrosEvo.push(p.centros.map((c) => new THREE.Vector3(...c).applyMatrix4(RAS_A_THREE)))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setIndex(new THREE.BufferAttribute(caras, 1)); g.boundingSphere = new THREE.Sphere()
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: COLOR_FOCO, emissive: COLOR_FOCO, emissiveIntensity: 0.12, roughness: 0.5 }))
    focos.push(m); escena.add(m)
  })
  const resto = new Uint16Array(b, o + N * T * D * 2, (P.cruces?.length ?? 0) * 2 * D)
  P.cruces?.forEach((x, j) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setIndex(new THREE.BufferAttribute(caras, 1)); g.boundingSphere = new THREE.Sphere()
    const robusto = x.robusto.every(Boolean), pareja = x.estado === 'pareja'
    // una pareja: relleno tenue y alambre; sin pareja: solo el alambre; poco robusto: todo más apagado
    const relleno = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: COLOR_FOCO, emissive: COLOR_FOCO, emissiveIntensity: 0.1, roughness: 0.6, transparent: true, opacity: 0, depthWrite: false }))
    const alambre = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: COLOR_FOCO, wireframe: true, transparent: true, opacity: 0 }))
    relleno.visible = alambre.visible = false
    escena.add(relleno, alambre)
    cruces.push({ tramo: x.tramo, relleno, alambre, pareja, robusto,
      r: [resto.subarray(2 * j * D, (2 * j + 1) * D), resto.subarray((2 * j + 1) * D, (2 * j + 2) * D)],
      c: [new THREE.Vector3(...x.centros[0]).applyMatrix4(RAS_A_THREE), new THREE.Vector3(...x.centros[1]).applyMatrix4(RAS_A_THREE)] })
  })
  // una fecha sin pintado (no se superpuso, o no llegó) se ve «sin dato»: nunca se inventa con la de al lado
  const n = gh.getAttribute('position').count
  const crudos = await Promise.all(P.pintas.map((u) => (u ? trae(E.base + u).catch((e) => { console.error('[HuesoSolo] pintado', u, e); return null }) : Promise.resolve(null))))
  pintasEvo = crudos.map((x) => (x ? colorea(x, n, E.datos.pinta) : null))
  if (pintasEvo.some((x) => !x)) { hayHueco.fdg = true; hayHueco.hu = true }
  if (pintasEvo.some(Boolean)) {
    mezcla = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const g = gh.clone(); g.setAttribute('color', mezcla)
    pintado = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }))
    pintado.visible = false; escena.add(pintado)
    hayPinta.value = true; vista.value = 'fdg'
  } else sinPinta.value = true
  vivo = momento.value
  situa()
}
/** Lleva el hueso pintado y las pistas al momento `vivo` (entre dos fechas, mezcla lineal de color, centro y radios). */
function situa() {
  if (!EVO.value) return
  const T = nFechas.value, a = Math.max(0, Math.min(T - 1, Math.floor(vivo))), b = Math.min(T - 1, a + 1), f = vivo - a
  // Tramo entre equipos: nada se funde ni se transforma (cabos de /hueso, 31-dic-2026: diseño y verificación vieron que la
  // mezcla del pintado y de las parejas se leía como evolución). El pintado cambia de golpe a mitad del tramo.
  const cruza = a !== b && !EVO.value.datos.comparable[a]
  const fPinta = cruza ? (f < 0.5 ? 0 : 1) : f
  if (mezcla) {
    const canal = vista.value === 'hu' ? 'hu' : 'fdg', A = pintasEvo[a]?.[canal], B = pintasEvo[b]?.[canal], out = mezcla.array as Float32Array
    const s = [SIN_DATO.r, SIN_DATO.g, SIN_DATO.b]
    for (let i = 0; i < out.length; i++) { const x = A ? A[i]! : s[i % 3]!, y = B ? B[i]! : s[i % 3]!; out[i] = x + (y - x) * fPinta }
    mezcla.needsUpdate = true
  }
  forma.clear()
  const D = dirs.length / 3
  // dibuja una icosfera deformada: centro y radios mezclados entre dos extremos; devuelve el radio mayor (mm)
  const dibuja = (g: THREE.BufferGeometry, ra: Uint16Array, rb: Uint16Array, ca: THREE.Vector3, cb: THREE.Vector3, t: number) => {
    const at = g.getAttribute('position') as THREE.BufferAttribute, pos = at.array as Float32Array
    const cx = ca.x + (cb.x - ca.x) * t, cy = ca.y + (cb.y - ca.y) * t, cz = ca.z + (cb.z - ca.z) * t
    let max = 0
    for (let k = 0; k < D; k++) {
      const rr = (ra[k]! + (rb[k]! - ra[k]!) * t) / 100
      if (rr > max) max = rr
      pos[3 * k] = cx + dirs[3 * k]! * rr; pos[3 * k + 1] = cy + dirs[3 * k + 1]! * rr; pos[3 * k + 2] = cz + dirs[3 * k + 2]! * rr
    }
    at.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere()
    return max
  }
  // Tramo entre equipos: los focos de la fecha (umbral común de su equipo) se funden con los del tramo (umbral propio)
  // al salir y al llegar, en el primer y el último 15 %; en medio solo se ven los del tramo.
  const w = !cruza ? 0 : Math.min(1, f / 0.15, (1 - f) / 0.15)
  enCruce.value = cruza && w > 0.5
  const fFoco = cruza ? (f < 0.5 ? 0 : 1) : f      // en un tramo entre equipos los focos de la fecha no se transforman
  focos.forEach((m, i) => {
    const max = dibuja(m.geometry, radios[i]![a]!, radios[i]![b]!, centrosEvo[i]![a]!, centrosEvo[i]![b]!, fFoco)
    const mat = m.material as THREE.MeshStandardMaterial
    mat.transparent = w > 0; mat.opacity = 1 - w; mat.depthWrite = w === 0
    m.visible = w < 1
    // por debajo de medio milímetro no se ve ni se puede tocar: es una pista que aún no ha nacido o ya se ha apagado
    if (max > 0.5 && !enCruce.value) forma.add(i)
  })
  for (const x of cruces) {
    const suyo = cruza && x.tramo === a
    x.relleno.visible = x.alambre.visible = suyo && w > 0
    if (!x.relleno.visible) continue
    dibuja(x.relleno.geometry, x.r[0], x.r[1], x.c[0], x.c[1], x.pareja ? fPinta : 0)   // la pareja salta, no crece
    const tenue = x.robusto ? 1 : 0.45;
    (x.relleno.material as THREE.MeshStandardMaterial).opacity = (x.pareja ? 0.45 : 0) * tenue * w;
    (x.alambre.material as THREE.MeshBasicMaterial).opacity = 0.7 * tenue * w
  }
  pinta = true
}
async function geometria(url: string) {
  const g = await new PLYLoader().loadAsync(url)
  g.applyMatrix4(RAS_A_THREE); g.computeVertexNormals(); g.computeBoundingSphere(); return g
}
async function init() {
  const el = host.value!
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const c = renderer.domElement
  c.style.cssText = 'display:block;width:100%;height:100%'
  el.appendChild(c)
  pmrem = new THREE.PMREMGenerator(renderer)
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  escena.environmentIntensity = 0.85
  for (const [col, i, x, y, z] of [[0xfff0dc, 1.8, 2.5, 3, 4], [0xb8c8ff, 0.7, -4, 0.5, 2], [0xffd9f0, 2.0, -1, 2, -5]] as const) {
    const l = new THREE.DirectionalLight(col, i); l.position.set(x, y, z); camara.add(l, l.target)
  }
  escena.add(camara)
  controls = new OrbitControls(camara, c)
  c.style.touchAction = 'pan-y'
  sueltaRueda = ruedaConModificador(el, () => L('Ctrl o ⌘ + rueda para acercar', 'Ctrl or ⌘ + scroll to zoom'))
  controls.enableDamping = true; controls.dampingFactor = 0.06; controls.enablePan = false; controls.rotateSpeed = 0.85
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
  controls.addEventListener('start', () => { vuelo = null })

  // el navegador resuelve los tokens y el lienzo los pasa a números
  const uno = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, sonda = el.appendChild(document.createElement('i'))
  const token = (k: string, col: THREE.Color) => {
    sonda.style.color = `var(${k})`; uno.fillStyle = getComputedStyle(sonda).color; uno.fillRect(0, 0, 1, 1)
    const [r, g, b] = uno.getImageData(0, 0, 1, 1).data; col.setRGB(r! / 255, g! / 255, b! / 255, THREE.SRGBColorSpace)
  }
  token('--color-cta', COLOR_FOCO); token('--escena-texto', COLOR_HUESO); sonda.remove()

  // Si una pieza no llega, no hay 3D: un hueso al que le falta un foco sin decirlo engaña más que un aviso.
  const E = EVO.value
  const gh = await geometria(E ? E.base + E.pieza.malla : props.base + props.pieza!.malla)
  if (ido) { suelta(); return }
  if (E) await cargaEvo(gh)
  else {
    const gf = await geometria(props.base + props.pieza!.focos_malla)
    const caras = gf.index!.array
    for (const f of props.pieza!.focos) {
      // cada foco es su tramo de caras del PLY común
      const g = gf.clone(); g.setIndex(Array.from(caras.subarray(3 * f.caras[0], 3 * (f.caras[0] + f.caras[1]))))
      const suelto = g.toNonIndexed(); suelto.computeBoundingSphere(); g.dispose()
      // en vóxeles, caras planas: se ve el vóxel, que es lo que el estudio resuelve
      const m = new THREE.Mesh(suelto, new THREE.MeshStandardMaterial({ color: COLOR_FOCO, emissive: COLOR_FOCO, emissiveIntensity: 0.12, roughness: 0.5, flatShading: f.forma === 'voxel' }))
      focos.push(m); escena.add(m)
    }
    gf.dispose()
  }
  if (ido) { suelta(); return }
  contorno = new THREE.Mesh(focos[0]?.geometry ?? new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: COLOR_HUESO, side: THREE.FrontSide })); contorno.visible = false; escena.add(contorno)
  // el hueso en «rayos X»: casi transparente donde mira de frente y opaco en el borde. Antes iba en dos capas translúcidas
  // (16 % y 30 %) que tapaban los focos con un velo blanco y los lavaban; así el contorno del hueso se lee y lo de dentro, limpio.
  const rx = new THREE.Mesh(gh, new THREE.ShaderMaterial({
    uniforms: { color: { value: COLOR_HUESO.clone() } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 color; varying vec3 vN; varying vec3 vV; void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(color, 0.03 + 0.62 * f);\n#include <colorspace_fragment>\n}',
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }))
  rx.renderOrder = 2; escena.add(rx); translucidos.push(rx)
  // el pintado es aparte: si no llega, queda la zona medida, y se dice
  if (!E && props.pieza?.pinta) {
    try { ponPinta(gh, await trae(props.base + props.pieza.pinta.archivo)) } catch (e) { console.error('[HuesoSolo] pintado', e); sinPinta.value = true }
    if (ido) { suelta(); return }
  }
  radio = gh.boundingSphere!.radius
  controls.minDistance = radio * 0.6; controls.maxDistance = radio * 9
  talla()
  camara.position.set(0.3, 0.14, 1).setLength(lejos()); controls.update()
  let ancho = el.clientWidth
  ro = new ResizeObserver(() => { talla(); if (elegido.value == null && el.clientWidth !== ancho) { ancho = el.clientWidth; camara.position.setLength(lejos()) } }); ro.observe(el)
  io = new IntersectionObserver((e) => { enVista = e.some((x) => x.isIntersecting) }); io.observe(el)
  cargando.value = false
  pintaEleccion()
  // si el foco se eligió en la lista mientras cargaba, la cámara va a él al terminar
  const ya = mallaDe(elegido.value)
  if (ya && ya.visible) vuela(centro(ya), cerca(ya))
  let antes = performance.now()
  const tic = () => {
    raf = requestAnimationFrame(tic)
    const ahora = performance.now(), dt = Math.min(0.1, (ahora - antes) / 1000); antes = ahora
    if (!enVista) return
    if (EVO.value && vivo !== momento.value) {
      // como el hígado: pasa por las fechas de en medio, ~1,25 s por tramo; con movimiento reducido, de golpe.
      // Un tramo entre equipos distintos se recorre con sus cruces (umbral propio en cada extremo, malla rayada); solo se
      // salta con un fundido si una de las dos fechas no se superpuso o el PET no ve el hueso (comité médico, 29-dic-26)
      const sube = momento.value > vivo, de = sube ? Math.floor(vivo) : Math.ceil(vivo) - 1
      const paso = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 9 : dt * 0.8
      if (de >= 0 && de < nFechas.value - 1 && !tramoAnimable(EVO.value.datos, EVO.value.pieza, de) && Number.isInteger(vivo)) {
        vivo = sube ? de + 1 : de
        renderer?.domElement.animate([{ opacity: 0.15 }, { opacity: 1 }], 350)
      } else vivo = Math.abs(momento.value - vivo) <= paso ? momento.value : vivo + Math.sign(momento.value - vivo) * paso
      situa(); pintaEleccion()
      if (vivo === momento.value) quieta.value = true
    }
    if (vuelo) {
      const t = Math.min(1, Math.max(0, (performance.now() - vuelo.t0) / vuelo.ms)), f = 1 - (1 - t) ** 3
      camara.position.lerpVectors(vuelo.de, vuelo.a, f); controls!.target.lerpVectors(vuelo.objDe, vuelo.objA, f)
      if (t >= 1) vuelo = null
      pinta = true
    }
    if (controls!.update()) pinta = true
    if (pinta) { pinta = false; renderer!.render(escena, camara); coloca() }
  }
  tic()
}

function falla() { fallo.value = true; cargando.value = false; emit('fallo') }
onMounted(() => {
  let intentos = 0
  const arranca = () => {
    if (!host.value) {
      if (intentos++ < 30) { requestAnimationFrame(arranca); return }
      falla(); return
    }
    sueltaCarga = cargaCercana(host.value, () => {
      init().catch((e) => { if (ido) return; console.error('[HuesoSolo]', e); falla() })
    })
  }
  arranca()
})
function suelta() {
  escena.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
  controls?.dispose(); pmrem?.dispose(); renderer?.dispose()
}
onBeforeUnmount(() => {
  ido = true
  sueltaRueda(); sueltaCarga(); cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect()
  suelta()
})
</script>

<template>
  <div class="hs3">
    <p v-if="fallo" class="hs3__fallo">{{ L('El 3D no ha podido cargarse en este navegador. Las cifras y la lista siguen aquí.', 'The 3D could not load in this browser. The figures and the list are still here.') }}</p>
    <template v-else>
      <div v-if="!cargando && (hayPinta || EVO)" ref="arriba" class="hs3__arriba">
        <div v-if="hayPinta" class="hs3__capas" role="group" :aria-label="L('Qué se ve', 'What is shown')">
          <button v-for="o in opciones" :key="o.v" type="button" :aria-pressed="vista === o.v" @click="vista = o.v">{{ o.t }}</button>
        </div>
        <div v-if="EVO" class="hs3__fechas" role="radiogroup" :aria-label="L('Fecha del PET', 'PET date')" @keydown="teclaFechaEvo">
          <template v-for="x in fechasEvo" :key="x.i">
            <span v-if="x.corte" class="hs3__corte" aria-hidden="true" :title="L('Equipo distinto: no comparable', 'Different scanner: not comparable')"><svg width="10" height="28" viewBox="0 0 10 28" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"><path d="M5 1v26" /></svg></span>
            <button type="button" role="radio" :data-fecha="x.i" :aria-checked="momento === x.i" :tabindex="momento === x.i ? 0 : -1"
              :aria-label="[x.t, x.corte ? L('equipo distinto al de la fecha anterior', 'different scanner from the previous date') : '', x.suelta ? L('sin superponer', 'not overlaid') : ''].filter(Boolean).join(', ')"
              :class="{ 'hs3__suelta': x.suelta }" @click="momento = x.i">{{ x.t }}<span v-if="x.suelta" class="hs3__sinsup" aria-hidden="true">{{ L(' · sin superponer', ' · not overlaid') }}</span></button>
          </template>
        </div>
        <p v-if="EVO && fechasEvo.some((x) => x.corte)" class="hs3__leyfechas"><svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"><path d="M5 1v12" /></svg>{{ L('equipo distinto: no se compara', 'different scanner: not compared') }}</p>
        <p v-if="enCruce" class="hs3__leyfechas"><span class="hs3__rayado" aria-hidden="true" />{{ L('malla rayada: foco con su pareja; solo la malla: sin pareja comparable; más apagado: poco firme', 'hatched mesh: focus with its partner; mesh only: no comparable partner; fainter: not robust') }}</p>
        <p v-if="EVO && avisoFecha" class="hs3__avisofecha">{{ avisoFecha }}</p>
      </div>
      <div class="hs3__marco">
        <div ref="host" class="hs3__lienzo" role="application" tabindex="0" :aria-roledescription="L('modelo 3D', '3D model')" :aria-label="alt" :aria-describedby="idAyuda" @pointerdown="baja" @pointerup="sube" @pointermove="pasa" @pointerleave="sale" @keydown="tecla" />
        <p :id="idAyuda" class="hs3__ayuda">{{ L('Flechas: girar. + y -: acercar y alejar. Intro: foco siguiente. Mayús + Intro: foco anterior. Escape: hueso entero.', 'Arrow keys: rotate. + and -: zoom in and out. Enter: next focus. Shift + Enter: previous focus. Escape: whole bone.') }}</p>
        <div v-if="info" ref="ficha" class="hs3__ficha" aria-hidden="true"><b>{{ info.titulo }}</b><span>{{ info.dato }}</span></div>
        <p v-if="sinPinta" class="hs3__sinpet">{{ L('El hueso pintado no ha podido cargarse; se ven el hueso y la zona medida.', 'The painted bone could not load; the bone and the measured zone are shown.') }}</p>
        <div v-if="!cargando" class="hs3__mandos">
          <button v-for="b in mandos" :key="b.d" type="button" :aria-label="b.t" :title="b.t" @click="mueve(0, b.y, b.z)">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="b.d" /></svg>
          </button>
        </div>
      </div>
      <!-- el sitio de la leyenda se guarda también en «Zona medida»: si no, el lienzo saltaba al cambiar de vista -->
      <div v-if="!cargando && hayPinta" class="hs3__ley" :style="{ visibility: leyenda ? 'visible' : 'hidden' }" :aria-hidden="!leyenda">
        <template v-if="leyenda">
          <b>{{ leyenda.titulo }}</b><span class="hs3__barra" :style="{ background: leyenda.fondo }" /><span class="hs3__extremos"><span>{{ leyenda.desde }}</span><span>{{ leyenda.hasta }}</span></span>
          <span v-if="leyenda.hueco" class="hs3__hueco"><span class="hs3__muestra" :style="{ background: SIN_DATO_CSS }" />{{ leyenda.hueco }}</span>
        </template>
      </div>
      <p class="sr-only" role="status" aria-live="polite">{{ cargando ? '' : voz }}</p>
    </template>
    <span v-if="cargando && !fallo" class="visor__carga anima-esencial hs3__carga" aria-hidden="true" />
  </div>
</template>

<style scoped>
/* vistas, fechas y aviso arriba y la leyenda abajo, en su flujo y fuera del lienzo: encima tapaban el foco o la punta del
   hueso (comité de diseño, 28-dic-26). El lienzo, con su ficha y sus mandos, va en su marco. */
.hs3 { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; }
.hs3__marco { position: relative; flex: 1 1 auto; min-height: min(24rem, 58vh); }
.hs3__lienzo { position: absolute; inset: 0; cursor: grab; }
.hs3__lienzo:active { cursor: grabbing; }
.hs3__ayuda { position: absolute; inset: auto 0 var(--sp-4); margin: 0; padding-inline: var(--sp-24); font-size: var(--texto-xs); text-align: center; opacity: 0; pointer-events: none; }
.hs3__lienzo:focus-visible + .hs3__ayuda { opacity: 1; }
.hs3__lienzo:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -4px; }
.hs3__fallo { display: grid; place-items: center; height: 100%; margin: 0; padding: var(--sp-24); text-align: center; }
/* en móvil el bocadillo tapaba los botones de capas, y la tarjeta del foco ya da sus cifras (comité de diseño, 27-dic-26) */
@media (max-width: 639.98px) { .hs3__ficha { display: none !important; } }
@media (max-width: 639.98px) { .hs3__marco { min-height: min(22rem, 52vh); } }
.hs3__ficha { position: absolute; left: 0; top: 0; visibility: hidden; display: grid; gap: 2px; max-width: 18rem; padding: var(--sp-8) var(--sp-12); border-radius: var(--radius-btn); background: var(--escena-texto); color: var(--escena-fondo); font: 400 var(--texto-xs) / 1.35 var(--font-body); font-variant-numeric: tabular-nums; pointer-events: none; z-index: 2; box-shadow: 0 0 0 1px var(--escena-fondo), 0 4px 12px color-mix(in srgb, var(--escena-fondo) 60%, transparent); }
.hs3__ficha::after { content: ''; position: absolute; left: calc(50% + var(--pico, 0px)); top: 100%; translate: -50% 0; border: 6px solid transparent; border-top-color: var(--escena-texto); }
.hs3__ficha[data-abajo='1']::after { top: auto; bottom: 100%; border-top-color: transparent; border-bottom-color: var(--escena-texto); }
.hs3 .hs3__mandos { position: absolute; right: var(--sp-8); bottom: var(--sp-8); display: grid; gap: 2px; }
.hs3 .hs3__mandos button:nth-child(3) { margin-top: var(--sp-8); }
.hs3 .hs3__mandos button { display: grid; place-items: center; width: var(--control-min); height: var(--control-min); padding: 0; border: 0; border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 72%, transparent); color: var(--escena-texto); cursor: pointer; }
.hs3 .hs3__mandos button:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -2px; }
.hs3__arriba { display: grid; justify-items: start; gap: var(--sp-4); padding: var(--sp-8); }
.hs3 .hs3__capas { display: flex; flex-wrap: wrap; gap: var(--sp-4); }
/* la fecha, debajo de qué se ve: misma familia de botón, más fina, y la elegida llena */
.hs3 .hs3__fechas { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4); }
.hs3 .hs3__fechas button { min-height: var(--control-min); padding: 0 var(--sp-8); border: 1px solid color-mix(in srgb, var(--escena-texto) 55%, transparent); border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 88%, transparent); color: var(--escena-texto); font: 400 var(--texto-xs) / 1.2 var(--font-body); font-variant-numeric: tabular-nums; cursor: pointer; }
/* la fecha elegida, con borde grueso y sin relleno: no se confunde con la vista elegida, que va llena */
.hs3 .hs3__fechas button[aria-checked="true"] { border: 2px solid var(--escena-texto); font-weight: 700; }
.hs3__sinsup { font-weight: 400; opacity: 0.8; }
.hs3__rayado { width: 14px; height: 14px; flex: none; border: 1px solid var(--color-cta); background: repeating-linear-gradient(45deg, color-mix(in srgb, var(--color-cta) 55%, transparent) 0 2px, transparent 2px 4px); }
.hs3__leyfechas { display: flex; align-items: center; gap: var(--sp-4); margin: 0; color: var(--escena-texto); font-size: var(--texto-xs); }
.hs3 .hs3__fechas button:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
/* entre dos fechas de equipo distinto, una línea discontinua: el tramo no se compara */
.hs3__corte { display: grid; place-items: center; color: var(--escena-texto); }
.hs3__avisofecha { max-width: 32rem; margin: 0; color: var(--escena-texto); font-size: var(--texto-xs); }
.hs3 .hs3__capas button { min-height: var(--control-min); padding: 0 var(--sp-12); border: 1px solid var(--escena-texto); border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 88%, transparent); color: var(--escena-texto); font: 600 var(--texto-xs) / 1.2 var(--font-body); cursor: pointer; }
/* se elige una de tres vistas: la elegida va llena, las otras en contorno (antes, capas sueltas, tachadas al apagarse) */
.hs3 .hs3__capas button[aria-pressed="true"] { background: var(--escena-texto); color: var(--escena-fondo); }
.hs3 .hs3__capas button:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hs3__ley { display: grid; gap: var(--sp-4); width: min(16rem, calc(100% - var(--sp-16))); padding: var(--sp-8); color: var(--escena-texto); font: 600 var(--texto-xs) / 1.2 var(--font-body); font-variant-numeric: tabular-nums; pointer-events: none; }
.hs3__barra { display: block; height: 0.6rem; border-radius: var(--radius-sm); }
.hs3__hueco { display: flex; align-items: center; gap: var(--sp-4); font-weight: 400; }
.hs3__muestra { display: inline-block; width: 0.8rem; height: 0.6rem; border-radius: var(--radius-sm); }
.hs3__extremos { display: flex; justify-content: space-between; gap: var(--sp-8); font-weight: 400; }
.hs3__sinpet { position: absolute; inset: auto var(--sp-8) var(--sp-8) var(--sp-8); max-width: calc(100% - 5rem); margin: 0; font-size: var(--texto-xs); }
.hs3__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
</style>
