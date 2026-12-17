<script setup lang="ts">
/**
 * HigadoSolo — el hígado de Miriam en 3D y nada más (Miriam, 17-dic-2026: «que cogieras el visor del hígado, no todos los
 * botones e interfaz; solo mejorar el 3D»). Sin lentes, rótulos, leyendas ni tabla: eso vive en LiverView (/lesiones).
 *
 * Mismas mallas públicas que LiverView (public/lesiones/higado/, TC del 8-sep-2026): aquí no entra ningún dato nuevo.
 * Se gira arrastrando, se acerca con pellizco o Ctrl/⌘ + rueda y, al tocar una lesión, la cámara va a ella y las demás se
 * apagan; tocar fuera, o Escape, vuelve al hígado entero. Sin arrastrar: tocar el fondo lo gira 45° hacia ese lado. Con teclado:
 * flechas giran, + y - acercan, Intro recorre las lesiones. No gira solo: lo mueve quien mira (Miriam, 17-dic-2026).
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const props = defineProps<{ base: string; fallback: string; fallbackAlt: string; alt: string }>()
const emit = defineEmits<{ fallo: [] }>()
const idAyuda = useId()
const voz = ref('')                       // lo que oye un lector de pantalla al elegir una lesión
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)

interface Escena {
  mallas: Record<string, string>
  lesiones: { malla: string }[]
  marcas_radiologo?: { centro: [number, number, number]; radio_mm: number }[]
}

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
const apagar = { value: 0 }              // 0 = hígado entero; 1 = con una lesión elegida, la cápsula y los vasos ceden
const tocables: THREE.Mesh[] = []        // primero las que tienen forma medida, en el orden de escena.json; después las esferas
let conForma = 0
let elegida: THREE.Mesh | null = null
let vuelo: { de: THREE.Vector3; a: THREE.Vector3; objDe: THREE.Vector3; objA: THREE.Vector3; t0: number; ms: number; apDe: number; apA: number } | null = null

/* La cápsula: transparente por el centro, encendida en la silueta, y cálida donde el tejido es fino (la delgadez viene en el
   color de vértice de higado.ply; no es un color). Es el material de LiverView, con el borde más fino y limpio. */
function capsula(lado: THREE.Side) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xb04a34, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.28, sheen: 0.5,
    sheenRoughness: 0.5, sheenColor: new THREE.Color(0xe39a86), vertexColors: true, transparent: true, depthWrite: false, side: lado })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uApagar = apagar
    sh.fragmentShader = 'uniform float uApagar;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '')
      .replace('#include <opaque_fragment>',
        'float fr = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.6);\n'
        + 'float fino = vColor.r;\n'
        + 'outgoingLight += vec3(1.0, 0.46, 0.34) * (0.10 + fino * (0.34 + 0.60 * fr));\n'
        + 'outgoingLight += vec3(1.0, 0.66, 0.55) * pow(fr, 2.5) * 0.55;\n'
        + 'diffuseColor.a = (mix(0.17, 0.95, fr) + 0.12 * fino) * (1.0 - 0.45 * uApagar);\n'
        + '#include <opaque_fragment>')
  }
  return m
}
const vaso = (c: number) => new THREE.MeshPhysicalMaterial({ ...AO, color: c, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.12 })
const VASOS: Record<string, () => THREE.Material> = {
  porta: () => vaso(0x6a48cf), vasos: () => vaso(0x3a78e6), vci: () => vaso(0x2350c0),
  vesicula: () => new THREE.MeshPhysicalMaterial({ ...AO, color: 0x6f9a3a, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.6, depthWrite: false }),
}
const CREMA = new THREE.Color(0xf0d9ab)
const lesionMat = () => new THREE.MeshPhysicalMaterial({ ...AO, color: CREMA, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.15, emissive: 0x7a4e1c, emissiveIntensity: 0.3 })
const lesionSinAO = () => { const m = lesionMat(); m.vertexColors = false; return m }   // las esferas no traen color de vértice
/* Todas las lesiones se pintan igual, las haya visto la IA o solo el radiólogo (Miriam, 17-dic-2026: otro color «puede pensar que es
   por otro motivo más importante»). Quién vio cada una está en /lesiones. De las 35 que marcó solo el radiólogo se conoce el
   sitio y el tamaño, no la forma: van como esfera, y el pie de la página lo dice. */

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
function pon(g: THREE.BufferGeometry, m: THREE.Material, orden: number) {
  const x = new THREE.Mesh(g, m); x.renderOrder = orden; escena.add(x); return x
}
const centro = (m: THREE.Mesh) => m.geometry.boundingSphere!.center.clone().add(m.position)

function talla() {
  const el = host.value
  if (!el || !renderer) return
  const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight)
  renderer.setSize(w, h, false); camara.aspect = w / h; camara.updateProjectionMatrix(); pinta = true
}
// en vertical manda el ancho, y el hígado girado lo llena: ahí hace falta la esfera entera
const lejos = () => (radio * (camara.aspect < 1 ? 1.08 : 0.9)) / Math.sin(THREE.MathUtils.degToRad(camara.fov / 2)) / Math.min(1, camara.aspect)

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
    mat.color.copy(CREMA).multiplyScalar(suya ? 1 : 0.45); mat.emissiveIntensity = m === elegida ? 0.75 : suya ? 0.3 : 0.05
  }
}
function elige(m: THREE.Mesh | null) {
  if (m === elegida) m = null            // tocar otra vez la misma vuelve al hígado entero
  if (!m && !elegida) return
  elegida = m; pintaEleccion(); pinta = true
  const i = m ? tocables.indexOf(m) : -1
  voz.value = !m ? L('Hígado entero', 'Whole liver')
    : i < conForma ? L(`Lesión ${i + 1}`, `Lesion ${i + 1}`)
      : L(`Lesión ${i + 1}, en esfera: sitio y tamaño, no forma`, `Lesion ${i + 1}, shown as a sphere: position and size, not shape`)
  if (m) vuela(centro(m), Math.max(radio * 1.5, m.geometry.boundingSphere!.radius * 9), 1)
  else vuela(new THREE.Vector3(), lejos(), 0)
}

/* Lleva la cámara alrededor de lo que se mira: giro e inclinación en radianes, y `escala` para acercar (<1) o alejar (>1). */
function mueve(giro: number, inclina: number, escala = 1) {
  if (!controls) return
  const s = new THREE.Spherical().setFromVector3(camara.position.clone().sub(controls.target))
  s.theta += giro; s.phi = Math.min(Math.PI - 0.1, Math.max(0.1, s.phi + inclina))
  s.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.radius * escala))
  vuelo = null; camara.position.setFromSpherical(s).add(controls.target); pinta = true
}

let gesto = { x: 0, y: 0, t: 0 }
const rayo = new THREE.Raycaster()
function baja(e: PointerEvent) { gesto = { x: e.clientX, y: e.clientY, t: performance.now() } }
function sube(e: PointerEvent) {
  if (Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 6 || performance.now() - gesto.t > 400) return
  const r = host.value!.getBoundingClientRect()
  rayo.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camara)
  const tocada = (rayo.intersectObjects(tocables, false)[0]?.object as THREE.Mesh) ?? null
  // Girar sin arrastrar (WCAG 2.5.7): con el hígado entero, tocar el fondo lo gira hacia ese lado.
  if (!tocada && !elegida) mueve(e.clientX < r.left + r.width / 2 ? Math.PI / 4 : -Math.PI / 4, 0)
  else elige(tocada)
}
function tecla(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const paso = ({ ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15], '+': [0, 0, 0.85], '=': [0, 0, 0.85], '-': [0, 0, 1.18] } as Record<string, [number, number, number?]>)[e.key]
  if (e.key === 'Escape') elige(null)
  else if (e.key === 'Enter' && tocables.length) {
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

  const r = await fetch(props.base + 'escena.json')
  if (!r.ok) throw new Error('escena.json: ' + r.status)
  const esc: Escena = await r.json()
  // Si una pieza no llega, no hay 3D: un hígado al que le falta una lesión sin decirlo engaña más que la imagen fija.
  const ia: THREE.Mesh[] = []
  const [gh] = await Promise.all([
    geometria(props.base + esc.mallas.higado),
    ...Object.keys(VASOS).filter((k) => esc.mallas[k]).map((k) => geometria(props.base + esc.mallas[k]).then((g) => pon(g, VASOS[k]!(), k === 'vesicula' ? 2 : 1))),
    ...esc.lesiones.map((x, i) => geometria(props.base + x.malla).then((g) => { ia[i] = pon(g, lesionMat(), 1) })),
  ])
  tocables.push(...ia); conForma = ia.length
  for (const m of esc.marcas_radiologo ?? []) {
    const g = new THREE.SphereGeometry(m.radio_mm, 28, 20); g.computeBoundingSphere()
    const x = pon(g, lesionSinAO(), 1); x.position.set(...m.centro); tocables.push(x)
  }
  limpiaCapsula(gh)
  pon(gh, capsula(THREE.BackSide), 3); pon(gh, capsula(THREE.FrontSide), 4)
  radio = gh.boundingSphere!.radius
  controls.minDistance = radio * 0.9; controls.maxDistance = radio * 9
  talla()
  camara.position.set(0.34, 0.16, 1).setLength(lejos()); controls.update()
  let ancho = el.clientWidth
  ro = new ResizeObserver(() => { talla(); if (!elegida && el.clientWidth !== ancho) { ancho = el.clientWidth; camara.position.setLength(lejos()) } }); ro.observe(el)
  io = new IntersectionObserver((e) => { enVista = e.some((x) => x.isIntersecting) }); io.observe(el)
  cargando.value = false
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
    if (controls!.update()) pinta = true
    if (pinta) { pinta = false; renderer!.render(escena, camara) }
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
    <img v-if="fallo" :src="fallback" :alt="fallbackAlt" width="1000" height="1000" class="hs__fija">
    <template v-else>
      <div ref="host" class="hs__lienzo" role="application" tabindex="0" :aria-roledescription="L('modelo 3D', '3D model')" :aria-label="alt" :aria-describedby="idAyuda" @pointerdown="baja" @pointerup="sube" @keydown="tecla" />
      <p :id="idAyuda" class="hs__ayuda">{{ L('Flechas: girar. Más y menos: acercar y alejar. Intro: lesión siguiente. Mayúsculas e Intro: lesión anterior. Escape: hígado entero.', 'Arrow keys: rotate. Plus and minus: zoom in and out. Enter: next lesion. Shift and Enter: previous lesion. Escape: whole liver.') }}</p>
      <p class="sr-only" role="status" aria-live="polite">{{ voz }}</p>
    </template>
    <span v-if="cargando && !fallo" class="visor__carga anima-esencial hs__carga" aria-hidden="true" />
  </div>
</template>

<style scoped>
.hs { position: relative; width: 100%; height: 100%; }
.hs__lienzo { position: absolute; inset: 0; cursor: grab; }
.hs__lienzo:active { cursor: grabbing; }
/* la ayuda de teclado la oye siempre un lector de pantalla y solo se ve al llegar con el tabulador */
.hs__ayuda { position: absolute; inset: auto 0 var(--sp-12); padding-inline: var(--sp-24); font-size: var(--texto-xs); text-align: center; opacity: 0; pointer-events: none; }
.hs__lienzo:focus-visible + .hs__ayuda { opacity: 1; }
.hs__lienzo:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -4px; }
.hs__fija { display: block; width: auto; height: 100%; max-width: 100%; aspect-ratio: 1; object-fit: contain; margin-inline: auto; clip-path: inset(1px round var(--radius-card)); }
.hs__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
</style>
