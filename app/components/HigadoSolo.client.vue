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

import { ROMANO, type EscenaHigado, type LesionHigado, type PruebaHigado } from '~/utils/higado'

const props = defineProps<{ base: string; escena: EscenaHigado; alt: string; verAntes?: boolean }>()
const emit = defineEmits<{ fallo: [] }>()
const elegido = defineModel<number | null>({ default: null })
const HOY = props.escena.pruebas?.length ?? 0     // las pruebas van por orden y la de ahora es la última
const dia = defineModel<number>('dia', { default: undefined })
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
const tocables: THREE.Mesh[] = []        // en el orden de la lista
const sitio = new Map<THREE.Object3D, LesionHigado>()
const idas = new Map<THREE.Object3D, number>()      // las mallas de antes que hoy están vacías → lo que medían
const rotulo = ref<HTMLSpanElement | null>(null)   // «posible diana», pegado a su lesión
const diana = props.escena.lesiones.find((l) => l.posible_diana)
let mallaDiana: THREE.Mesh | null = null
let elegida: THREE.Mesh | null = null
let vuelo: { de: THREE.Vector3; a: THREE.Vector3; objDe: THREE.Vector3; objA: THREE.Vector3; t0: number; ms: number; apDe: number; apA: number } | null = null

/* La cápsula: transparente por el centro, encendida en la silueta, y cálida donde el tejido es fino (la delgadez viene en el
   color de vértice de higado.ply; no es un color). Es el material de LiverView, con el borde más fino y limpio. */
function capsula(lado: THREE.Side, ve: { value: number }) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xb04a34, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.28, sheen: 0.5,
    sheenRoughness: 0.5, sheenColor: new THREE.Color(0xe39a86), vertexColors: true, transparent: true, depthWrite: false, side: lado })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uApagar = apagar; sh.uniforms.uTinte = tinte; sh.uniforms.uVe = ve
    sh.vertexShader = 'attribute float suyo;\nvarying float vSuyo;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuyo = suyo;')
    sh.fragmentShader = 'uniform float uApagar;\nuniform float uVe;\nuniform vec3 uTinte;\nvarying float vSuyo;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '')
      .replace('#include <opaque_fragment>',
        'float fr = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.6);\n'
        + 'float fino = vColor.r;\n'
        + 'outgoingLight += vec3(1.0, 0.46, 0.34) * (0.10 + fino * (0.34 + 0.60 * fr));\n'
        + 'outgoingLight += vec3(1.0, 0.66, 0.55) * pow(fr, 2.5) * 0.55;\n'
        + 'float sg = smoothstep(0.35, 0.65, vSuyo);\n'
        + 'outgoingLight = mix(outgoingLight, uTinte * (0.45 + 0.7 * fr), 0.75 * sg);\n'
        + 'diffuseColor.a = (mix(0.17, 0.95, fr) + 0.12 * fino + 0.10 * sg) * (1.0 - 0.45 * uApagar) * uVe;\n'
        + '#include <opaque_fragment>')
  }
  return m
}
const vaso = (c: number) => new THREE.MeshPhysicalMaterial({ ...AO, color: c, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.12 })
const VASOS: Record<string, () => THREE.Material> = {
  porta: () => vaso(0x6a48cf), vasos: () => vaso(0x3a78e6), vci: () => vaso(0x2350c0),
  vesicula: () => new THREE.MeshPhysicalMaterial({ ...AO, color: 0x6f9a3a, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.6, depthWrite: false }),
}
const COLOR_LESION = new THREE.Color(0xfda087)      // --hig-lesion; al arrancar se lee de la página
const lesionMat = () => new THREE.MeshPhysicalMaterial({ ...AO, color: COLOR_LESION, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.15, emissive: COLOR_LESION, emissiveIntensity: 0.3 })
const lesionSinAO = () => { const m = lesionMat(); m.vertexColors = false; return m }   // las esferas no traen color de vértice
/* Todas las lesiones se pintan igual, las haya visto la IA o solo el radiólogo (Miriam, 17-dic-2026: otro color «puede pensar que es
   por otro motivo más importante»). Las que solo tienen sitio y tamaño van como esfera, y el pie de la página lo dice. La posible
   diana sí lleva su color, antes y ahora, además del rótulo (Miriam, 17-dic-2026); lo pone la página en --hig-diana.
   Los colores son los de la herramienta de antes: lesiones en coral suave, segmento en violeta, y la que se busca en crema (ΔE2000
   de 20 a 27 con las demás, daltonismo incluido; en coral vivo serían 10 a 14 y en violeta se perdería en la porta). */
const colorDiana = new THREE.Color()

/* Cómo era cada lesión en el TC anterior: solo su malla de alambre, encima de la de ahora (Miriam, 17-dic-2026: «verlo como estaba antes,
   superpuesto»). Se ve la reducción sin saltar de una fecha a otra. No se toca ni se elige: es una referencia. */
const antes = new THREE.Group()
const alambre = new THREE.MeshBasicMaterial({ color: 0xf5efe6, wireframe: true, transparent: true, opacity: 0.32, depthWrite: false })
const alambreDiana = alambre.clone(); alambreDiana.opacity = 0.45
watch(() => props.verAntes, (v) => { antes.visible = !!v; pinta = true }, { immediate: true })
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
  const r = await fetch(props.base + c.segmentos), s = new Uint8Array(await r.arrayBuffer()), [nx, ny, nz] = c.forma
  if (!r.ok || s.length !== nx * ny * nz) { console.error('[HigadoSolo] segmentos', r.status, s.length); return }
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
  const x = new THREE.Mesh(g, m); x.renderOrder = orden; hoy.g.add(x); return x
}
/* La evolución: cada prueba es un grupo con su hígado y sus lesiones, y al cambiar de fecha uno se funde en otro. Las anteriores se
   piden la primera vez que se miran. Los vasos solo están en la de ahora: con otra forma de hígado no encajarían. */
interface Prueba { g: THREE.Group; ve: { value: number }; mats: Map<THREE.Material, number>; lesiones: THREE.Mesh[]; diana: THREE.Mesh | null }
const nueva = (v: number): Prueba => { const g = new THREE.Group(); g.visible = v > 0; escena.add(g); return { g, ve: { value: v }, mats: new Map(), lesiones: [], diana: null } }
const hoy = nueva(1)
const pruebas = new Map<number, Prueba>([[HOY, hoy]])
const deAntes = new Map<THREE.Object3D, { l: PruebaHigado['lesiones'][number]; auto: boolean }>()
const pidiendo = ref(false)
let mirando = HOY                         // la que se ve, o a la que se va
let reloj = 0
/** Apunta la opacidad de cada material que no sea la cápsula (esa la lleva su propio `ve`), para fundirlo. */
function apuntaMats(p: Prueba) {
  p.g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && o.renderOrder < 3) p.mats.set(m, m.transparent ? m.opacity : 1) })
}
async function traePrueba(i: number) {
  const q = props.escena.pruebas![i]!, p = nueva(0)
  const [piel] = await Promise.all([geometria(props.base + q.mallas.higado), ...q.lesiones.map(async (l) => {
    const m = new THREE.Mesh(l.malla ? await geometria(props.base + l.malla) : new THREE.SphereGeometry((l.mm ?? 0) / 2, 28, 20), lesionSinAO())
    if (q.automatica) { const mat = m.material as THREE.MeshPhysicalMaterial; mat.transparent = true; mat.opacity = 0.4; mat.depthWrite = false; mat.emissiveIntensity = 0.1 }     // las que solo vio el programa, traslúcidas: no son comparables con las del radiólogo
    if (!l.malla) { m.geometry.computeBoundingSphere(); m.position.set(...l.centro).applyMatrix4(RAS_A_THREE) }
    if (l.posible_diana) { const mat = m.material as THREE.MeshPhysicalMaterial; mat.color.copy(colorDiana); mat.emissive.copy(colorDiana); p.diana = m }
    m.renderOrder = 1; p.g.add(m); p.lesiones.push(m); deAntes.set(m, { l, auto: q.automatica })
  })])
  limpiaCapsula(piel); piel.setAttribute('suyo', new THREE.BufferAttribute(new Float32Array(piel.getAttribute('position').count), 1))
  for (const [lado, orden] of [[THREE.BackSide, 3], [THREE.FrontSide, 4]] as const) { const x = new THREE.Mesh(piel, capsula(lado, p.ve)); x.renderOrder = orden; p.g.add(x) }
  apuntaMats(p)
  return p
}
async function vaA(i: number) {
  debajo.value = mirada.value = null
  if (!pruebas.has(i)) {
    pidiendo.value = true
    try { const p = await traePrueba(i); if (pruebas.has(i)) escena.remove(p.g); else pruebas.set(i, p) } catch (e) {
      console.error('[HigadoSolo] prueba', i, e); pidiendo.value = false
      if (dia.value === i) dia.value = HOY
      return
    }
    pidiendo.value = false
  }
  if ((dia.value ?? HOY) !== i) return     // mientras llegaba se ha pedido otra fecha
  mirando = i; reloj = performance.now(); pinta = true
}
watch(dia, (i) => { if (!cargando.value) vaA(i ?? HOY) })
/** Un paso del fundido; devuelve si queda por fundir. */
function funde() {
  const t = performance.now(), paso = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, (t - reloj) / 450)
  reloj = t
  let queda = false
  for (const [i, p] of pruebas) {
    const a = i === mirando ? 1 : 0
    if (p.ve.value === a) continue
    p.ve.value = a ? Math.min(1, p.ve.value + paso) : Math.max(0, p.ve.value - paso)
    p.g.visible = p.ve.value > 0; queda = true
    for (const [m, o] of p.mats) { m.opacity = o * p.ve.value; m.transparent = o < 1 || p.ve.value < 1 }
  }
  return queda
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
  for (const m of tocables) {
    const mat = m.material as THREE.MeshPhysicalMaterial
    const suya = !elegida || m === elegida
    mat.color.copy(m === mallaDiana ? colorDiana : COLOR_LESION).multiplyScalar(suya ? 1 : 0.45); mat.emissiveIntensity = m === elegida ? 0.75 : suya ? 0.3 : 0.05
  }
}
function elige(m: THREE.Mesh | null) {
  if (m === elegida) m = null            // tocar otra vez la misma vuelve al hígado entero
  if (!m && !elegida) return
  elegida = m; mirada.value = m; pintaEleccion(); tine(); pinta = true
  const l = m ? sitio.get(m) : null
  elegido.value = l?.n ?? null
  voz.value = !l ? L('Hígado entero', 'Whole liver') : [`${L('Lesión', 'Lesion')} ${l.n}`, info.value!.titulo, ...info.value!.datos].join(', ')
  if (m) vuela(centro(m), Math.max(radio * 1.5, m.geometry.boundingSphere!.radius * 9), 1)
  else vuela(new THREE.Vector3(), lejos(), 0)
}
// la elección que llega de la lista o del corte
watch(elegido, (n) => {
  if ((elegida && sitio.get(elegida)?.n) === (n ?? null) || (!elegida && n == null)) return
  elige(n == null ? null : tocables.find((m) => sitio.get(m)!.n === n) ?? null)
})
function rotula() {
  const el = rotulo.value
  const suya = pruebas.get(mirando)?.diana
  if (!el) return
  if (!suya) { el.style.visibility = 'hidden'; return }
  const c = centro(suya).project(camara), w = host.value!.clientWidth, h = host.value!.clientHeight
  const x = Math.min(w - el.offsetWidth / 2 - 8, Math.max(el.offsetWidth / 2 + 8, (c.x + 1) / 2 * w))
  el.style.transform = `translate(${x}px, ${Math.max(el.offsetHeight + 4, (1 - c.y) / 2 * h - 14)}px) translate(-50%, -100%)`
  el.style.visibility = info.value?.o === suya ? 'hidden' : 'visible'      // la ficha ya lo dice
}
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

/* La ficha de una lesión, pegada a ella: al pasar el ratón, o la elegida (así sale también con el dedo y con el teclado). */
const ficha = ref<HTMLDivElement | null>(null)
const debajo = shallowRef<THREE.Object3D | null>(null)
const mirada = shallowRef<THREE.Object3D | null>(null)     // la elegida, para que la ficha cambie con ella
const num = (v: number) => v.toLocaleString(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const mes = (f: string) => new Date(f + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { month: 'long', timeZone: 'UTC' })
const info = computed(() => {
  const o = debajo.value ?? mirada.value
  if (!o) return null
  const a = props.escena.antes
  if (idas.has(o)) return { o, titulo: L(`Solo en ${mes(a!.fecha)}`, `Only in ${mes(a!.fecha)}`), datos: [L(`${num(idas.get(o)!)} mm, sitio aproximado`, `${num(idas.get(o)!)} mm, approximate position`)] }
  const v = deAntes.get(o)
  if (v) {
    const s = v.l.segmento ? `${L('segmento', 'segment')} ${ROMANO[v.l.segmento]}` : ''
    return { o, titulo: v.l.posible_diana ? `${L('Posible diana', 'Possible target')} · ${s}` : s.charAt(0).toUpperCase() + s.slice(1) || L('Lesión', 'Lesion'), datos: [v.auto || v.l.mm == null ? L('contorno automático', 'automatic outline') : `${num(v.l.mm)} mm`] }
  }
  const l = sitio.get(o)
  if (!l) return null
  const datos = [`${l.sin_confirmar || l.automatica ? '≈ ' : ''}${num(l.mm)} mm${l.antes_mm ? L(` (${num(l.antes_mm)} en ${mes(a!.fecha)})`, ` (${num(l.antes_mm)} in ${mes(a!.fecha)})`) : ''}`]
  const p = l.pet, vecino = p?.dudoso ? L(', con un foco más activo al lado', ', with a more active focus beside it') : ''
  if (p) datos.push((p.suvmax != null ? `SUVmax ${num(p.suvmax)}` : L('SUV: como el del hígado', 'SUV: same as the liver')) + vecino)
  else if (props.escena.pet) datos.push(L('SUV sin medir', 'SUV not measured'))
  return { o, titulo: `${l.posible_diana ? L('Posible diana', 'Possible target') : `${L('Lesión', 'Lesion')} ${l.n}`}${l.segmento ? ` · ${L('segmento', 'segment')} ${ROMANO[l.segmento]}` : ''}`, datos }
})
watch(info, () => { pinta = true }, { flush: 'post' })
function apunta(e: PointerEvent) {
  const r = host.value!.getBoundingClientRect()
  rayo.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camara)
}
function pasa(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || e.buttons || !renderer || cargando.value) return
  apunta(e)
  const o = mirando !== HOY ? rayo.intersectObjects(pruebas.get(mirando)!.lesiones, false)[0]?.object ?? null : rayo.intersectObjects(tocables, false)[0]?.object ?? (antes.visible ? rayo.intersectObjects([...idas.keys()], false)[0]?.object : undefined) ?? null
  if (o !== debajo.value) { debajo.value = o; host.value!.style.cursor = o && sitio.has(o) ? 'pointer' : '' }
}
const sale = () => { debajo.value = null; if (host.value) host.value.style.cursor = '' }

let gesto = { x: 0, y: 0, t: 0 }
const rayo = new THREE.Raycaster()
function baja(e: PointerEvent) { gesto = { x: e.clientX, y: e.clientY, t: performance.now() } }
function sube(e: PointerEvent) {
  if (Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 6 || performance.now() - gesto.t > 400) return
  const r = host.value!.getBoundingClientRect()
  apunta(e)
  if (mirando !== HOY) {                   // en una prueba anterior, tocar una lesión enseña su ficha; la cámara no se mueve
    const o = rayo.intersectObjects(pruebas.get(mirando)!.lesiones, false)[0]?.object ?? null
    if (o || mirada.value) mirada.value = o === mirada.value ? null : o
    else mueve(e.clientX < r.left + r.width / 2 ? Math.PI / 4 : -Math.PI / 4, 0)
    return
  }
  const tocada = (rayo.intersectObjects(tocables, false)[0]?.object as THREE.Mesh) ?? null
  // Girar sin arrastrar (WCAG 2.5.7): con el hígado entero, tocar el fondo lo gira hacia ese lado.
  if (!tocada && !elegida) mueve(e.clientX < r.left + r.width / 2 ? Math.PI / 4 : -Math.PI / 4, 0)
  else elige(tocada)
}
function tecla(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const paso = ({ ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15], '+': [0, 0, 0.85], '=': [0, 0, 0.85], '-': [0, 0, 1.18] } as Record<string, [number, number, number?]>)[e.key]
  if (e.key === 'Escape') elige(null)
  else if (e.key === 'Enter' && tocables.length && mirando === HOY) {
    e.preventDefault()
    const n = tocables.length, i = elegida ? tocables.indexOf(elegida) : e.shiftKey ? n : -1
    elige(tocables[(i + (e.shiftKey ? n - 1 : 1)) % n]!)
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
  token('--hig-lesion', COLOR_LESION); token('--hig-diana', colorDiana); token('--hig-segmento', tinte.value); sonda.remove()
  alambre.color.copy(COLOR_LESION); alambreDiana.color.copy(colorDiana)

  const esc = props.escena
  // Si una pieza no llega, no hay 3D: un hígado al que le falta una lesión sin decirlo engaña más que un aviso.
  const [gh] = await Promise.all([
    geometria(props.base + esc.mallas.higado),
    ...Object.keys(VASOS).filter((k) => esc.mallas[k]).map((k) => geometria(props.base + esc.mallas[k]).then((g) => pon(g, VASOS[k]!(), k === 'vesicula' ? 2 : 1))),
    ...esc.lesiones.map(async (l, i) => {
      let m: THREE.Mesh
      if (l.malla) m = pon(await geometria(props.base + l.malla), lesionMat(), 1)
      else {
        const g = new THREE.SphereGeometry(l.mm / 2, 28, 20); g.computeBoundingSphere()
        m = pon(g, lesionSinAO(), 1); m.position.set(...l.centro).applyMatrix4(RAS_A_THREE)
      }
      tocables[i] = m; sitio.set(m, l)
      if (l.posible_diana) mallaDiana = hoy.diana = m
    }),
    ...(esc.antes?.lesiones ?? []).map(async (l) => {
      const m = new THREE.Mesh(l.malla ? await geometria(props.base + l.malla) : new THREE.SphereGeometry(l.mm / 2, 14, 10), l.posible_diana ? alambreDiana : alambre)
      if (!l.malla) m.position.set(...l.centro).applyMatrix4(RAS_A_THREE)
      m.geometry.computeBoundingSphere(); m.renderOrder = 2; antes.add(m)
      if (l.desaparecida) idas.set(m, l.mm)
    }),
  ])
  hoy.g.add(antes)
  if (mallaDiana) { (mallaDiana.material as THREE.MeshPhysicalMaterial).emissive.copy(colorDiana); pintaEleccion() }
  limpiaCapsula(gh); await segmentos(gh); tine()
  pon(gh, capsula(THREE.BackSide, hoy.ve), 3); pon(gh, capsula(THREE.FrontSide, hoy.ve), 4); apuntaMats(hoy)
  radio = gh.boundingSphere!.radius
  controls.minDistance = radio * 0.9; controls.maxDistance = radio * 9
  talla()
  camara.position.set(0.34, 0.16, 1).setLength(lejos()); controls.update()
  let ancho = el.clientWidth
  ro = new ResizeObserver(() => { talla(); if (!elegida && el.clientWidth !== ancho) { ancho = el.clientWidth; camara.position.setLength(lejos()) } }); ro.observe(el)
  io = new IntersectionObserver((e) => { enVista = e.some((x) => x.isIntersecting) }); io.observe(el)
  cargando.value = false
  if ((dia.value ?? HOY) !== HOY) vaA(dia.value)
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
    if (funde()) pinta = true
    if (controls!.update()) pinta = true
    if (pinta) { pinta = false; renderer!.render(escena, camara); rotula(); coloca() }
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
      init().catch((e) => { console.error('[HigadoSolo]', e); falla() })
    })
  }
  arranca()
})
onBeforeUnmount(() => {
  sueltaRueda(); sueltaCarga(); cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect()
  escena.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
  controls?.dispose(); pmrem?.dispose(); renderer?.dispose()
})
</script>

<template>
  <div class="hs">
    <p v-if="fallo" class="hs__fallo">{{ L('El 3D no ha podido cargarse en este navegador. Los cortes y la lista siguen aquí.', 'The 3D could not load in this browser. The slices and the list are still here.') }}</p>
    <template v-else>
      <div ref="host" class="hs__lienzo" role="application" tabindex="0" :aria-roledescription="L('modelo 3D', '3D model')" :aria-label="alt" :aria-describedby="idAyuda" @pointerdown="baja" @pointerup="sube" @pointermove="pasa" @pointerleave="sale" @keydown="tecla" />
      <p :id="idAyuda" class="hs__ayuda">{{ L('Flechas: girar. Más y menos: acercar y alejar. Intro: lesión siguiente. Mayúsculas e Intro: lesión anterior. Escape: hígado entero.', 'Arrow keys: rotate. Plus and minus: zoom in and out. Enter: next lesion. Shift and Enter: previous lesion. Escape: whole liver.') }}</p>
      <span v-if="diana" ref="rotulo" class="hs__rotulo" aria-hidden="true">{{ L('Posible diana', 'Possible target') }}</span>
      <div v-if="info" ref="ficha" class="hs__ficha" aria-hidden="true">
        <b>{{ info.titulo }}</b><span v-for="d in info.datos" :key="d">{{ d }}</span>
      </div>
      <p class="sr-only" role="status" aria-live="polite">{{ voz }}</p>
    </template>
    <span v-if="(cargando || pidiendo) && !fallo" class="visor__carga anima-esencial hs__carga" aria-hidden="true" />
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
.hs__rotulo { position: absolute; left: 0; top: 0; visibility: hidden; padding: var(--sp-4) var(--sp-8); border-radius: var(--radius-btn); background: var(--hig-diana); color: var(--escena-fondo); font: 600 var(--texto-xs) / 1.2 var(--font-body); white-space: nowrap; pointer-events: none; }
/* el trazo que baja del rótulo a su lesión */
.hs__rotulo::after { content: ''; position: absolute; left: 50%; top: 100%; width: 2px; height: 14px; translate: -50% 0; background: var(--hig-diana); }
.hs__ficha { position: absolute; left: 0; top: 0; visibility: hidden; display: grid; gap: 2px; max-width: 18rem; padding: var(--sp-8) var(--sp-12); border-radius: var(--radius-btn); background: var(--escena-texto); color: var(--escena-fondo); font: 400 var(--texto-xs) / 1.35 var(--font-body); font-variant-numeric: tabular-nums; pointer-events: none; z-index: 2; }
.hs__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
</style>
