<script setup lang="ts">
/**
 * HigadoSolo — el hígado de Miriam en 3D (Miriam, 17-dic-2026). El modelo y nada más: la lista y los cortes van fuera, en HigadoCorte
 * y en la página, y las tres piezas comparten la lesión elegida (`v-model`, el número de la lista).
 *
 * Se gira arrastrando, se acerca con pellizco o Ctrl/⌘ + rueda y, al tocar una lesión, la cámara va a ella y las demás se
 * apagan; tocar fuera, o Escape, vuelve al hígado entero. Sin arrastrar: tocar el fondo lo gira 45° hacia ese lado. Con teclado:
 * flechas giran, + y - acercan, Intro recorre las lesiones. No gira solo: lo mueve quien mira.
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import { ROMANO, volumenDe, type EscenaHigado, type LesionHigado, type PistaHigado } from '~/utils/higado'

const props = defineProps<{ base: string; escena: EscenaHigado; alt: string; verAntes?: boolean; /** en qué prueba está la barra; entre dos, un número con decimales */ momento?: number }>()
const emit = defineEmits<{ fallo: [] }>()
const elegido = defineModel<number | null>({ default: null })
const EV = props.escena.evolucion
const HOY = EV.pruebas.length - 1         // las pruebas van por orden y la de ahora es la última
const idAyuda = useId()
const voz = ref('')                       // lo que oye un lector de pantalla al elegir una lesión
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)

const host = ref<HTMLDivElement | null>(null)
const cargando = ref(true)
const fallo = ref(false)

const RAS_A_THREE = new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1)
const AO = { vertexColors: true }   // oclusión horneada en el color de vértice (scripts/hornea-ao.py)

let renderer: THREE.WebGLRenderer | null = null
let pmrem: THREE.PMREMGenerator | null = null
let controls: OrbitControls | null = null
let ro: ResizeObserver | null = null
let io: IntersectionObserver | null = null
let raf = 0
let enVista = true
let pinta = true                         // solo se dibuja si algo ha cambiado (batería)
let sueltaCarga: () => void = () => {}
let sueltaRueda: () => void = () => {}
const escena = new THREE.Scene()
const camara = new THREE.PerspectiveCamera(26, 1, 1, 5000)
let radio = 100
const tinte = { value: new THREE.Color() }  // el segmento de la lesión que se mira, en la piel del hígado
const apagar = { value: 0 }              // 0 = hígado entero; 1 = con una lesión elegida, la cápsula y los vasos ceden
const sitio = new Map<THREE.Object3D, PistaHigado>()
const diana = props.escena.lesiones.find((l) => l.posible_diana)
let mallaDiana: THREE.Mesh | null = null
let elegida: THREE.Mesh | null = null
const hoy = new THREE.Group(); escena.add(hoy)
let vuelo: { de: THREE.Vector3; a: THREE.Vector3; objDe: THREE.Vector3; objA: THREE.Vector3; t0: number; ms: number; apDe: number; apA: number } | null = null

/* La cápsula: transparente por el centro, encendida en la silueta, y cálida donde el tejido es fino (la delgadez viene en el
   color de vértice de higado.ply; no es un color). Es el material de LiverView, con el borde más fino y limpio. */
function capsula(lado: THREE.Side) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xb04a34, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.28, sheen: 0.5,
    sheenRoughness: 0.5, sheenColor: new THREE.Color(0xe39a86), vertexColors: true, transparent: true, depthWrite: false, side: lado })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uApagar = apagar; sh.uniforms.uTinte = tinte
    sh.vertexShader = 'attribute float suyo;\nvarying float vSuyo;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuyo = suyo;')
    sh.fragmentShader = 'uniform float uApagar;\nuniform vec3 uTinte;\nvarying float vSuyo;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '')
      .replace('#include <opaque_fragment>',
        'float fr = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.6);\n'
        + 'float fino = vColor.r;\n'
        + 'outgoingLight += vec3(1.0, 0.46, 0.34) * (0.10 + fino * (0.34 + 0.60 * fr));\n'
        + 'outgoingLight += vec3(1.0, 0.66, 0.55) * pow(fr, 2.5) * 0.55;\n'
        + 'float sg = smoothstep(0.35, 0.65, vSuyo);\n'
        + 'outgoingLight = mix(outgoingLight, uTinte * (0.45 + 0.7 * fr), 0.75 * sg);\n'
        + 'diffuseColor.a = (mix(0.17, 0.95, fr) + 0.12 * fino + 0.10 * sg) * (1.0 - 0.45 * uApagar);\n'
        + '#include <opaque_fragment>')
  }
  return m
}
const vaso = (c: number) => new THREE.MeshPhysicalMaterial({ ...AO, color: c, roughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.5 })
const VASOS: Record<string, () => THREE.Material> = {
  porta: () => vaso(0x6a48cf), vasos: () => vaso(0x3a78e6), vci: () => vaso(0x2350c0),
  vesicula: () => new THREE.MeshPhysicalMaterial({ ...AO, color: 0x6f9a3a, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.6, depthWrite: false }),
}
const COLOR_LESION = new THREE.Color(0xfda087)      // --hig-lesion; al arrancar se lee de la página
const lesionMat = () => new THREE.MeshPhysicalMaterial({ ...AO, color: COLOR_LESION, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.15, emissive: COLOR_LESION, emissiveIntensity: 0.3 })
/* Todas las lesiones se pintan igual, las haya visto la IA o solo el radiólogo (Miriam, 17-dic-2026: otro color «puede pensar que es
   por otro motivo más importante»). La posible diana sí lleva su color, antes y ahora, sin cartel encima (Miriam, 17-dic-2026: «molesta»); lo pone la página en --hig-diana.
   Los colores son los de la herramienta de antes: lesiones en coral suave, segmento en violeta, y la que se busca en crema (ΔE2000
   de 20 a 27 con las demás, daltonismo incluido; en coral vivo serían 10 a 14 y en violeta se perdería en la porta). */
const colorDiana = new THREE.Color()

/* La evolución (Miriam, 17-dic-2026): el hígado y los vasos no cambian, son los del último TC; cambian las lesiones, y poco a poco. Cada una
   es una esfera deformada con un radio por dirección y por prueba, y entre dos pruebas los radios se mezclan. La malla de alambre es la
   misma lesión en la prueba anterior a la que se mira: va siempre una por detrás. */
interface Pista { p: PistaHigado; l: LesionHigado | null; m: THREE.Mesh; red: THREE.Mesh; r: Uint16Array[]; c: THREE.Vector3[] }
const pistas: Pista[] = []
const pistaDe = new Map<THREE.Object3D, Pista>()
const antes = new THREE.Group()
const ALAMBRE = 0.34
const CLARO = new THREE.Color()             // el texto de la escena
let dirs = new Float32Array()
let vivo = props.momento ?? HOY            // por dónde va la animación; persigue a `momento`
const fechaVista = ref(Math.round(vivo))
watch(() => props.verAntes, (v) => { antes.visible = !!v; pinta = true }, { immediate: true })
/** Lo firme que se dibuja: entera si la midió un radiólogo, traslúcida si el contorno es automático y tenue si ese día no se midió. La posible diana, siempre entera: traslúcida perdía su color. */
const FIRME = { medida: 1, auto: 0.62, estimada: 0.3, no: 1 } as const
const firmeza = (p: PistaHigado, i: number, otra: number) => FIRME[p.estado[i] === 'no' ? p.estado[otra]! : p.estado[i]!]
/** Pone una malla en el momento `t`; devuelve su radio mayor (0 = no está). */
function amolda(m: THREE.Mesh, q: Pista, t: number) {
  const i = Math.min(HOY, Math.floor(t)), j = Math.min(HOY, i + 1), f = t - i, a = q.r[i]!, b = q.r[j]!
  const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute, x = pos.array as Float32Array
  let tope = 0
  for (let k = 0; k < pos.count; k++) {
    const r = (a[k]! + (b[k]! - a[k]!) * f) / 100
    if (r > tope) tope = r
    x[3 * k] = dirs[3 * k]! * r; x[3 * k + 1] = dirs[3 * k + 1]! * r; x[3 * k + 2] = dirs[3 * k + 2]! * r
  }
  m.visible = tope > 0.05
  if (!m.visible) return 0
  pos.needsUpdate = true; m.geometry.boundingSphere!.radius = tope; m.geometry.boundingSphere!.center.set(0, 0, 0)
  m.position.lerpVectors(q.c[i]!, q.c[j]!, f)
  return tope
}
function situa() {
  const i = Math.min(HOY, Math.floor(vivo)), j = Math.min(HOY, i + 1), f = vivo - i, u = Math.max(0, vivo - 1), ui = Math.min(HOY, Math.floor(u)), uj = Math.min(HOY, ui + 1)
  for (const q of pistas) {
    const ahora = amolda(q.m, q, vivo)
    if (ahora) {
      q.m.geometry.computeVertexNormals()
      const mat = q.m.material as THREE.MeshPhysicalMaterial, suya = !!q.l?.posible_diana, o = suya ? 1 : THREE.MathUtils.lerp(firmeza(q.p, i, j), firmeza(q.p, j, i), f), solida = o > 0.99
      mat.opacity = o; mat.depthWrite = solida
      if (mat.transparent === solida) { mat.transparent = !solida; mat.needsUpdate = true }
    }
    // la malla solo enseña lo que se vio en esa prueba; antes de la primera no hay nada que enseñar
    const vista = (k: number) => (q.p.estado[k] === 'estimada' ? 0 : 1), w = THREE.MathUtils.lerp(vista(ui), vista(uj), u - ui) * Math.min(1, vivo)
    const era = amolda(q.red, q, u), red = q.red.material as THREE.MeshBasicMaterial, dentro = era < ahora      // si era más pequeña, su malla queda dentro: una trama tenue por encima
    if (w < 0.02) q.red.visible = false
    red.depthTest = !dentro; red.color.copy(dentro ? CLARO : q.l?.posible_diana ? colorDiana : COLOR_LESION)
    red.opacity = (dentro ? (q.l?.posible_diana ? 0.16 : 0.3) * Math.min(1, (ahora - era) / 2) : q.l?.posible_diana ? 0.5 : ALAMBRE) * w
  }
  const d = Math.round(vivo)
  if (d !== fechaVista.value) fechaVista.value = d
  for (const x of [debajo, mirada]) if (x.value && !x.value.visible) x.value = null
  if (elegida && !mirada.value && elegida.visible) mirada.value = elegida
  pinta = true
}
/** Un paso hacia donde está la barra, pasando por las pruebas de en medio. */
let reloj = 0
function avanza() {
  const ahora = performance.now(), dt = Math.min(0.05, (ahora - reloj) / 1000), meta = props.momento ?? HOY; reloj = ahora
  if (vivo === meta) return
  const paso = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 9 : dt * 0.8
  vivo = Math.abs(meta - vivo) <= paso ? meta : vivo + Math.sign(meta - vivo) * paso
  situa()
}
async function traeEvolucion() {
  const r = await fetch(props.base + EV.fichero), b = await r.arrayBuffer(), D = EV.direcciones, N = EV.pistas.length, T = EV.pruebas.length
  if (!r.ok || b.byteLength !== D * 12 + (EV.caras + EV.caras_alambre) * 6 + N * T * D * 2 + N * D) throw new Error(`evolución: ${r.status}, ${b.byteLength} bytes`)
  let o = 0
  const ras = new Float32Array(b, o, D * 3); o += D * 12
  const caras = new Uint16Array(b, o, EV.caras * 3); o += EV.caras * 6
  const red = new Uint16Array(b, o, EV.caras_alambre * 3); o += EV.caras_alambre * 6
  const radios = new Uint16Array(b, o, N * T * D); o += N * T * D * 2
  const luz = new Uint8Array(b, o, N * D), v = new THREE.Vector3()
  dirs = new Float32Array(D * 3)
  for (let k = 0; k < D; k++) v.fromArray(ras, 3 * k).applyMatrix4(RAS_A_THREE).toArray(dirs, 3 * k)
  const nRed = Math.max(...red) + 1
  const nueva = (n: number, ix: Uint16Array) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = new THREE.Sphere(); return g
  }
  EV.pistas.forEach((p, i) => {
    const l = props.escena.lesiones.find((x) => x.n === p.n) ?? null, g = nueva(D, caras), tono = new Float32Array(D * 3)
    for (let k = 0; k < D; k++) tono.fill(luz[i * D + k]! / 255, 3 * k, 3 * k + 3)
    g.setAttribute('color', new THREE.BufferAttribute(tono, 3))
    const c = l?.posible_diana ? colorDiana : COLOR_LESION
    const m = new THREE.Mesh(g, lesionMat()), w = new THREE.Mesh(nueva(nRed, red), new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: ALAMBRE, depthWrite: false }))
    ;(m.material as THREE.MeshPhysicalMaterial).emissive.copy(c); m.renderOrder = 1; w.renderOrder = 2; hoy.add(m); antes.add(w)
    const q: Pista = { p, l, m, red: w, r: Array.from({ length: T }, (_, t) => radios.subarray((i * T + t) * D, (i * T + t + 1) * D)), c: p.centros.map((x) => new THREE.Vector3(...x).applyMatrix4(RAS_A_THREE)) }
    pistas.push(q); pistaDe.set(m, q); pistaDe.set(w, q)
    sitio.set(m, p)
    if (l?.posible_diana) mallaDiana = m
  })
  hoy.add(antes)
}
/** Las que se ven ahora y están en la lista, en su orden. */
const enLista = () => pistas.filter((q) => q.m.visible).sort((a, b) => a.p.n - b.p.n).map((q) => q.m)
async function geometria(url: string) {
  const g = await new PLYLoader().loadAsync(url)
  g.applyMatrix4(RAS_A_THREE); g.computeVertexNormals(); g.computeBoundingSphere(); return g
}
/* higado.ply trae 420 caras (de 58.546) pegadas una encima de otra. En una cápsula translúcida se pintan dos veces y salen motas
   claras que alguien podría tomar por lesiones. Se quitan las repetidas (dos con el giro contrario se anulan; si sobra una, queda
   una) y la delgadez de cada vértice pasa a la mediana de sus vecinos. Los vértices no se mueven: la forma es la medida. */
function limpiaCapsula(g: THREE.BufferGeometry, pasadas = 3) {
  const col = g.getAttribute('color'), ix = g.index
  if (!ix) return
  const caras = new Map<string, { v: [number, number, number]; neto: number }>()
  for (let i = 0; i < ix.count; i += 3) {
    const v: [number, number, number] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]
    const k = [...v].sort((x, y) => x - y).join(), menor = v.indexOf(Math.min(...v))
    const signo = v[(menor + 1) % 3]! < v[(menor + 2) % 3]! ? 1 : -1
    const c = caras.get(k)
    if (!c) caras.set(k, { v, neto: signo })
    else { c.neto += signo; if (signo === Math.sign(c.neto)) c.v = v }
  }
  const queda: number[] = []
  for (const c of caras.values()) if (c.neto !== 0) queda.push(...c.v)
  g.setIndex(queda); g.computeVertexNormals()
  if (!col) return
  const n = col.count, vec: Set<number>[] = Array.from({ length: n }, () => new Set())
  for (let i = 0; i < queda.length; i += 3) {
    const [a, b, c] = [queda[i]!, queda[i + 1]!, queda[i + 2]!]
    vec[a]!.add(b).add(c); vec[b]!.add(a).add(c); vec[c]!.add(a).add(b)
  }
  for (let k = 0; k < pasadas; k++) {
    const antes = Float32Array.from({ length: n }, (_, i) => col.getX(i))
    for (let i = 0; i < n; i++) {
      const w = [antes[i]!, ...[...vec[i]!].map((x) => antes[x]!)].sort((x, y) => x - y), v = w[w.length >> 1]!
      col.setXYZ(i, v, v, v)
    }
  }
}
/* De qué segmento es cada trozo de piel: el primero que se encuentra entrando desde la superficie. Sin mapa, la piel va entera. */
let piel: THREE.BufferGeometry | null = null
let deQuien: Uint8Array | null = null
async function segmentos(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = props.escena.cortes
  g.setAttribute('suyo', new THREE.BufferAttribute(new Float32Array(p.count), 1)); piel = g
  if (!c?.segmentos) return
  const [nx, ny] = c.forma
  let s: Uint8Array
  try { s = await volumenDe(props.base, c, c.segmentos) } catch (e) { console.error('[HigadoSolo] segmentos', e); return }
  deQuien = new Uint8Array(p.count)
  for (let i = 0; i < p.count; i++) for (const t of [2, 4, 7, 10, 0, -3]) {
    const x = p.getX(i) - n.getX(i) * t, y = p.getY(i) - n.getY(i) * t, z = p.getZ(i) - n.getZ(i) * t
    const v = [-x, z, y].map((w, k) => Math.round((w - c.origen[k]!) / c.paso_mm[k]!)) as [number, number, number]      // de three a RAS
    if (v.some((w, k) => w < 0 || w >= c.forma[k]!)) continue
    const q = s[v[0] + nx * (v[1] + ny * v[2])]!
    if (q) { deQuien[i] = q; break }
  }
}
function tine() {
  const l = (elegida && sitio.get(elegida)) ?? diana, a = piel?.getAttribute('suyo') as THREE.BufferAttribute | undefined
  if (!a || !deQuien) return
  for (let i = 0; i < a.count; i++) a.setX(i, l?.segmento && deQuien[i] === l.segmento ? 1 : 0)
  a.needsUpdate = true; pinta = true
}
function pon(g: THREE.BufferGeometry, m: THREE.Material, orden: number) {
  const x = new THREE.Mesh(g, m); x.renderOrder = orden; hoy.add(x); return x
}
const centro = (m: THREE.Mesh) => m.geometry.boundingSphere!.center.clone().add(m.position)

function talla() {
  const el = host.value
  if (!el || !renderer) return
  const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight)
  renderer.setSize(w, h, false); camara.aspect = w / h; camara.updateProjectionMatrix(); pinta = true
}
// en vertical manda el ancho, y el hígado girado lo llena: ahí hace falta la esfera entera
const lejos = () => radio * Math.max(0.9, 1.08 / camara.aspect) / Math.sin(THREE.MathUtils.degToRad(camara.fov / 2))

function vuela(objetivo: THREE.Vector3, distancia: number, ap: number) {
  const dir = camara.position.clone().sub(controls!.target).normalize()
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  vuelo = { de: camara.position.clone(), a: objetivo.clone().addScaledVector(dir, distancia), objDe: controls!.target.clone(), objA: objetivo.clone(),
    t0: performance.now(), ms: quieto ? 1 : 600, apDe: apagar.value, apA: ap }
  // con movimiento reducido no hay vuelo: cambia de vista con un fundido corto
  if (quieto) renderer?.domElement.animate([{ opacity: 0.2 }, { opacity: 1 }], 200)
}
function pintaEleccion() {
  for (const { m } of pistas) {
    const mat = m.material as THREE.MeshPhysicalMaterial
    const suya = !elegida || m === elegida
    mat.color.copy(m === mallaDiana ? colorDiana : COLOR_LESION).multiplyScalar(suya ? 1 : 0.45); mat.emissiveIntensity = m === elegida ? 0.75 : suya ? 0.3 : 0.05
  }
}
function elige(m: THREE.Mesh | null) {
  if (m === elegida) m = null            // tocar otra vez la misma vuelve al hígado entero
  if (!m && !elegida) return
  elegida = m; mirada.value = m?.visible ? m : null; pintaEleccion(); tine(); pinta = true
  const l = m ? sitio.get(m) : null
  elegido.value = l?.n ?? null
  voz.value = !l ? L('Hígado entero', 'Whole liver') : [`${L('Lesión', 'Lesion')} ${l.n}`, ...(info.value ? [info.value.titulo, ...info.value.datos] : [])].join(', ')
  if (m) vuela(centro(m), radio * 1.5, 1)
  else vuela(new THREE.Vector3(), lejos(), 0)
}
// la elección que llega de la lista o del corte
watch(elegido, (n) => {
  if (cargando.value) return             // aún no hay piezas: init la marca al terminar
  if ((elegida && sitio.get(elegida)?.n) === (n ?? null) || (!elegida && n == null)) return
  elige(n == null ? null : pistas.find((q) => q.p.n === n)?.m ?? null)
})
function coloca() {
  const el = ficha.value, o = info.value?.o as THREE.Mesh | undefined
  if (!el || !o) return
  const p = centro(o), w = host.value!.clientWidth, h = host.value!.clientHeight
  const borde = p.clone().add(new THREE.Vector3(0, o.geometry.boundingSphere!.radius, 0).applyQuaternion(camara.quaternion)).project(camara)
  p.project(camara)
  const x = Math.min(w - el.offsetWidth / 2 - 4, Math.max(el.offsetWidth / 2 + 4, (p.x + 1) / 2 * w)), y = (1 - p.y) / 2 * h, r = Math.abs(borde.y - p.y) / 2 * h
  const cabe = y - r - 10 - el.offsetHeight > 0
  el.style.transform = `translate(${x}px, ${cabe ? y - r - 10 : Math.min(h - el.offsetHeight, y + r + 10)}px) translate(-50%, ${cabe ? '-100%' : '0'})`
  el.style.visibility = 'visible'
}

/* Lleva la cámara alrededor de lo que se mira: giro e inclinación en radianes, y `escala` para acercar (<1) o alejar (>1). */
function mueve(giro: number, inclina: number, escala = 1) {
  if (!controls) return
  const s = new THREE.Spherical().setFromVector3(camara.position.clone().sub(controls.target))
  s.theta += giro; s.phi = Math.min(Math.PI - 0.1, Math.max(0.1, s.phi + inclina))
  s.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.radius * escala))
  vuelo = null; camara.position.setFromSpherical(s).add(controls.target); pinta = true
}

/* Acercar e inclinar con un toque, para quien no puede pellizcar ni arrastrar (WCAG 2.5.1 y 2.5.7); girar ya va tocando el fondo. */
const mandos = computed(() => [
  { t: L('Acercar', 'Zoom in'), d: 'M9 3v12M3 9h12', y: 0, z: 0.8 },
  { t: L('Alejar', 'Zoom out'), d: 'M3 9h12', y: 0, z: 1.25 },
  { t: L('Ver más desde arriba', 'Tilt up'), d: 'M4 11l5-5 5 5', y: -0.3, z: 1 },
  { t: L('Ver más desde abajo', 'Tilt down'), d: 'M4 7l5 5 5-5', y: 0.3, z: 1 },
])

/* La ficha de una lesión, pegada a ella: al pasar el ratón, o la elegida (así sale también con el dedo y con el teclado). */
const ficha = ref<HTMLDivElement | null>(null)
const debajo = shallowRef<THREE.Object3D | null>(null)
const mirada = shallowRef<THREE.Object3D | null>(null)     // la elegida, para que la ficha cambie con ella
const num = (v: number) => v.toLocaleString(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const mes = (f: string) => new Date(f + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { month: 'long', timeZone: 'UTC' })
const info = computed(() => {
  const o = debajo.value ?? mirada.value
  if (!o) return null
  const q = pistaDe.get(o), d = fechaVista.value
  if (!q) return null
  const { p: pi, l } = q, seg = pi.segmento ? `${L('segmento', 'segment')} ${ROMANO[pi.segmento]}` : '', est = pi.estado[d]!
  const titulo = [l?.posible_diana ? L('Posible diana', 'Possible target') : `${L('Lesión', 'Lesion')} ${pi.n}`, seg].filter(Boolean).join(' · ')
  // la última medida de un radiólogo antes de esta fecha
  const val = (i: number) => pi.mm[i] ?? null
  const k = pi.mm.findLastIndex((x, i) => i < d && x != null)
  // si la prueba de justo antes no dejó cifra, se dice qué hubo ese día
  // la malla es la prueba de justo antes; si esa no dejó cifra, se dice en su propia línea qué enseña la malla
  const hueco = d > 0 && k < d - 1 && pi.estado[d - 1] !== 'no' ? `${L('Malla', 'Mesh')}: ${mes(EV.pruebas[d - 1]!.fecha)}, ${pi.estado[d - 1] === 'auto' ? L('contorno automático, sin medida', 'automatic outline, not measured') : L('tamaño estimado', 'estimated size')}` : ''
  const previa = k < 0 ? '' : `${num(val(k)!)} ${L('en', 'in')} ${mes(EV.pruebas[k]!.fecha)}`
  const mm = d === HOY && l ? `${l.sin_confirmar || l.automatica ? '≈ ' : ''}${num(l.mm)} mm` : pi.mm[d] != null ? `${num(pi.mm[d]!)} mm` : ''
  const datos = [est === 'no' ? (previa ? L('ya no se ve', 'no longer visible') : L('no se ve', 'not visible')) : est === 'estimada' ? L('sin contorno ese día, tamaño estimado', 'no outline that day, estimated size') : mm || L('contorno automático', 'automatic outline')]
  if (previa) datos[0] += ` (${mm ? previa : previa.replace(/^[\d.,]+/, (v) => `${v} mm`)})`
  if (hueco) datos.push(hueco)
  if (d !== HOY || !l) return { o, titulo, datos }
  const p = l.pet, vecino = p?.dudoso ? L(', con un foco más activo al lado', ', with a more active focus beside it') : ''
  const suPet = props.escena.pet ? ` (PET, ${new Date(props.escena.pet.fecha + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' })})` : ''
  if (p) datos.push((p.suvmax != null ? `SUVmax ${num(p.suvmax)}` : L('SUV: como el del hígado', 'SUV: same as the liver')) + suPet + vecino)
  else if (props.escena.pet) datos.push(L('SUV sin medir', 'SUV not measured'))
  return { o, titulo, datos }
})
watch(info, () => { pinta = true }, { flush: 'post' })
function apunta(e: PointerEvent) {
  const r = host.value!.getBoundingClientRect()
  rayo.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camara)
}
/** Lo que hay bajo el puntero: la lesión, o la malla de una que en esta fecha ya no está. */
const alcanza = () => rayo.intersectObjects(pistas.filter((q) => q.m.visible).map((q) => q.m), false)[0]?.object
  ?? (antes.visible ? rayo.intersectObjects(pistas.filter((q) => !q.m.visible && q.red.visible).map((q) => q.red), false)[0]?.object : undefined) ?? null
function pasa(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || e.buttons || !renderer || cargando.value) return
  apunta(e)
  const o = alcanza()
  if (o !== debajo.value) { debajo.value = o; host.value!.style.cursor = o && sitio.has(o) ? 'pointer' : '' }
}
const sale = () => { debajo.value = null; if (host.value) host.value.style.cursor = '' }

let gesto = { x: 0, y: 0, t: 0 }
const rayo = new THREE.Raycaster()
function baja(e: PointerEvent) { gesto = { x: e.clientX, y: e.clientY, t: performance.now() } }
function sube(e: PointerEvent) {
  if (cargando.value) return
  if (Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 6 || performance.now() - gesto.t > 400) return
  const r = host.value!.getBoundingClientRect()
  apunta(e)
  const o = alcanza() as THREE.Mesh | null
  if (o && !sitio.has(o)) { mirada.value = o === mirada.value ? null : o; return }      // no está en la lista de hoy: solo su ficha
  const tocada = o
  if (!tocada && !elegida && mirada.value) { mirada.value = null; return }
  // Girar sin arrastrar (WCAG 2.5.7): con el hígado entero, tocar el fondo lo gira hacia ese lado.
  if (!tocada && !elegida) mueve(e.clientX < r.left + r.width / 2 ? Math.PI / 4 : -Math.PI / 4, 0)
  else elige(tocada)
}
function tecla(e: KeyboardEvent) {
  if (cargando.value || e.ctrlKey || e.metaKey || e.altKey) return
  const paso = ({ ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15], '+': [0, 0, 0.85], '=': [0, 0, 0.85], '-': [0, 0, 1.18] } as Record<string, [number, number, number?]>)[e.key]
  if (e.key === 'Escape') elige(null)
  else if (e.key === 'Enter' && enLista().length) {
    e.preventDefault()
    const ls = enLista(), n = ls.length, i = elegida ? ls.indexOf(elegida) : e.shiftKey ? n : -1
    elige(ls[(i + (e.shiftKey ? n - 1 : 1)) % n]!)
  } else if (paso) { e.preventDefault(); mueve(...paso) }
}

async function init() {
  const el = host.value!
  // lienzo transparente: el fondo es el de .visor (--escena-fondo), sin repetir el color aquí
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
  // Las luces van con la cámara: el hígado se lee igual de bien desde cualquier lado.
  for (const [col, i, x, y, z] of [[0xfff0dc, 1.8, 2.5, 3, 4], [0xb8c8ff, 0.7, -4, 0.5, 2], [0xffd9f0, 2.4, -1, 2, -5]] as const) {
    const l = new THREE.DirectionalLight(col, i); l.position.set(x, y, z); camara.add(l, l.target)
  }
  escena.add(camara)
  controls = new OrbitControls(camara, c)
  c.style.touchAction = 'pan-y'         // el dedo en vertical baja por la página; en horizontal gira; con dos, acerca e inclina
  sueltaRueda = ruedaConModificador(el, () => L('Ctrl o ⌘ + rueda para acercar', 'Ctrl or ⌘ + scroll to zoom'))
  controls.enableDamping = true; controls.dampingFactor = 0.06; controls.enablePan = false; controls.rotateSpeed = 0.85
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
  controls.addEventListener('start', () => { vuelo = null })

  // el navegador resuelve los tokens (color-mix incluido) y el lienzo los pasa a números
  const uno = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, sonda = el.appendChild(document.createElement('i'))
  const token = (k: string, c: THREE.Color) => {
    sonda.style.color = `var(${k})`; uno.fillStyle = getComputedStyle(sonda).color; uno.fillRect(0, 0, 1, 1)
    const [r, g, b] = uno.getImageData(0, 0, 1, 1).data; c.setRGB(r! / 255, g! / 255, b! / 255, THREE.SRGBColorSpace)
  }
  token('--hig-lesion', COLOR_LESION); token('--hig-diana', colorDiana); token('--hig-segmento', tinte.value); token('--escena-texto', CLARO); sonda.remove()

  const esc = props.escena
  // Si una pieza no llega, no hay 3D: un hígado al que le falta una lesión sin decirlo engaña más que un aviso.
  const [gh] = await Promise.all([
    geometria(props.base + esc.mallas.higado),
    ...Object.keys(VASOS).filter((k) => esc.mallas[k]).map((k) => geometria(props.base + esc.mallas[k]).then((g) => pon(g, VASOS[k]!(), k === 'vesicula' ? 2 : 1))),
    traeEvolucion(),
  ])
  if (ido) { suelta(); return }
  pintaEleccion(); situa()
  limpiaCapsula(gh); await segmentos(gh)
  if (ido) { suelta(); return }
  tine()
  pon(gh, capsula(THREE.BackSide), 3); pon(gh, capsula(THREE.FrontSide), 4)
  radio = gh.boundingSphere!.radius
  controls.minDistance = radio * 0.9; controls.maxDistance = radio * 9
  talla()
  camara.position.set(0.34, 0.16, 1).setLength(lejos()); controls.update()
  let ancho = el.clientWidth
  ro = new ResizeObserver(() => { talla(); if (!elegida && el.clientWidth !== ancho) { ancho = el.clientWidth; camara.position.setLength(lejos()) } }); ro.observe(el)
  io = new IntersectionObserver((e) => { enVista = e.some((x) => x.isIntersecting) }); io.observe(el)
  cargando.value = false
  const ya = pistas.find((q) => q.p.n === elegido.value && q.m.visible)
  if (ya) elige(ya.m)
  const tic = () => {
    raf = requestAnimationFrame(tic)
    if (!enVista) return                 // fuera de pantalla no se pinta (batería)
    if (vuelo) {
      const t = Math.min(1, Math.max(0, (performance.now() - vuelo.t0) / vuelo.ms)), f = 1 - (1 - t) ** 3
      camara.position.lerpVectors(vuelo.de, vuelo.a, f); controls!.target.lerpVectors(vuelo.objDe, vuelo.objA, f)
      apagar.value = vuelo.apDe + (vuelo.apA - vuelo.apDe) * f
      if (t >= 1) vuelo = null
      pinta = true
    }
    avanza()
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
      init().catch((e) => { if (ido) return; console.error('[HigadoSolo]', e); falla() })
    })
  }
  arranca()
})
let ido = false            // se ha salido de la página: lo que llegue tarde se suelta y no arranca nada
function suelta() {
  escena.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
  // Soltar el contexto WebGL YA: dispose() no lo hace, y cada visor cerrado dejaba el suyo vivo (mismo caso que CelulaExplorarEstructura)
  controls?.dispose(); pmrem?.dispose(); renderer?.forceContextLoss(); renderer?.dispose()
}
onBeforeUnmount(() => {
  ido = true
  sueltaRueda(); sueltaCarga(); cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect()
  suelta()
})
</script>

<template>
  <div class="hs">
    <p v-if="fallo" class="hs__fallo">{{ L('El 3D no ha podido cargarse en este navegador. Los cortes y la lista siguen aquí.', 'The 3D could not load in this browser. The slices and the list are still here.') }}</p>
    <template v-else>
      <div ref="host" class="hs__lienzo" role="application" tabindex="0" :aria-roledescription="L('modelo 3D', '3D model')" :aria-label="alt" :aria-describedby="idAyuda" @pointerdown="baja" @pointerup="sube" @pointermove="pasa" @pointerleave="sale" @keydown="tecla" />
      <p :id="idAyuda" class="hs__ayuda">{{ L('Flechas: girar. Más y menos: acercar y alejar. Intro: lesión siguiente. Mayúsculas e Intro: lesión anterior. Escape: hígado entero.', 'Arrow keys: rotate. Plus and minus: zoom in and out. Enter: next lesion. Shift and Enter: previous lesion. Escape: whole liver.') }}</p>
      <div v-if="info" ref="ficha" class="hs__ficha" aria-hidden="true">
        <b>{{ info.titulo }}</b><span v-for="d in info.datos" :key="d">{{ d }}</span>
      </div>
      <div v-if="!cargando" class="hs__mandos">
        <button v-for="b in mandos" :key="b.d" type="button" :aria-label="b.t" @click="mueve(0, b.y, b.z)">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="b.d" /></svg>
        </button>
      </div>
      <p class="sr-only" role="status" aria-live="polite">{{ voz }}</p>
    </template>
    <span v-if="cargando && !fallo" class="visor__carga anima-esencial hs__carga" aria-hidden="true" />
  </div>
</template>

<style scoped>
.hs { position: relative; width: 100%; height: 100%; min-height: 0; }
.hs__lienzo { position: absolute; inset: 0; cursor: grab; }
.hs__lienzo:active { cursor: grabbing; }
/* la ayuda de teclado la oye siempre un lector de pantalla y solo se ve al llegar con el tabulador */
.hs__ayuda { position: absolute; inset: auto 0 var(--sp-4); padding-inline: var(--sp-24); font-size: var(--texto-xs); text-align: center; opacity: 0; pointer-events: none; }
.hs__lienzo:focus-visible + .hs__ayuda { opacity: 1; }
.hs__lienzo:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -4px; }
.hs__fallo { display: grid; place-items: center; height: 100%; margin: 0; padding: var(--sp-24); text-align: center; }
.hs__ficha { position: absolute; left: 0; top: 0; visibility: hidden; display: grid; gap: 2px; max-width: 18rem; padding: var(--sp-8) var(--sp-12); border-radius: var(--radius-btn); background: var(--escena-texto); color: var(--escena-fondo); font: 400 var(--texto-xs) / 1.35 var(--font-body); font-variant-numeric: tabular-nums; pointer-events: none; z-index: 2; }
/* .hs delante: los botones globales de la web llevan su propio fondo */
.hs .hs__mandos { position: absolute; right: var(--sp-8); bottom: var(--sp-8); display: grid; gap: 2px; }
.hs .hs__mandos button { display: grid; place-items: center; width: var(--control-min); height: var(--control-min); padding: 0; border: 0; border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 72%, transparent); color: var(--escena-texto); cursor: pointer; }
.hs .hs__mandos button:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -2px; }
.hs__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
</style>
