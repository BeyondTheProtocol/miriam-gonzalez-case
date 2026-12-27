<script setup lang="ts">
/**
 * HuesoSolo — un hueso de Miriam en 3D con sus focos dentro (plan aprobado el 25-dic-2026). Motor de HigadoSolo, sin sus piezas de
 * hígado: el hueso va translúcido para que se vea dónde cae cada foco, y los focos, opacos. Una fecha cada vez: la malla es la del
 * TC de ese PET y los focos, los de ese día; aquí no se alinea ni se empareja nada entre fechas.
 *
 * Fase C (27-dic-2026): cada foco lleva dos capas que se encienden y apagan aparte. La CAPTACIÓN es el PET real recortado
 * alrededor del foco (proyección de máxima intensidad dentro de su caja, borde difuso como el del dato, escala fija); la ZONA
 * MEDIDA es la malla de lo que pasó el umbral: suave si conserva su volumen (±10 %) y, si no, en los vóxeles del TC.
 * Ninguna cifra sale de la textura: las pone la página desde hueso.json.
 *
 * Se gira arrastrando, se acerca con pellizco o Ctrl/⌘ + rueda; tocar un foco lo elige y la cámara va a él; tocar fuera, o Escape,
 * vuelve al hueso entero. Con teclado: flechas giran, + y - acercan, Intro recorre los focos. La lista de focos vive en la página
 * y comparte el elegido (`v-model`, su posición en la lista).
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

import type { PiezaHueso3D } from '~/utils/hueso'

// cifras: el texto de cada foco ya hecho por la página desde hueso.json (fuente única); el 3D no pinta cifras propias
const props = defineProps<{ base: string; pieza: PiezaHueso3D; alt: string; tope?: number; rampa?: [number, number]; cifras: (string | null)[] }>()
const sinPet = ref(false)
const emit = defineEmits<{ fallo: [] }>()
const elegido = defineModel<number | null>({ default: null })
const idAyuda = useId()
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)

const host = ref<HTMLDivElement | null>(null)
const ficha = ref<HTMLDivElement | null>(null)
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
const cajasPet: THREE.Mesh[] = []
const verPet = ref(true)
const verZona = ref(true)
const hayPet = ref(false)
const COLOR_FOCO = new THREE.Color(), COLOR_HUESO = new THREE.Color()
// el shader del PET escribe sin codificar: necesita los bytes sRGB tal cual (con el color linealizado salía un rojo más oscuro que el coral)
const COLOR_FOCO_S = new THREE.Color()

const info = computed(() => {
  const k = debajo.value ?? elegido.value
  const f = k == null ? null : props.pieza.focos[k]
  return f ? { k, titulo: `${L('Foco', 'Focus')} ${k! + 1}`, dato: props.cifras[k!] ?? '' } : null
})
const voz = computed(() => {
  const k = elegido.value, f = k == null ? null : props.pieza.focos[k]
  return f ? [`${L('Foco', 'Focus')} ${k! + 1}`, props.cifras[k!]].filter(Boolean).join(', ') : L('Hueso entero', 'Whole bone')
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
  focos.forEach((m, i) => {
    // el elegido no depende solo del color: los demás se vuelven translúcidos y él lleva contorno. Con el PET encendido la
    // zona medida va translúcida para que se vea la captación de dentro.
    const mat = m.material as THREE.MeshStandardMaterial, suyo = elegido.value == null || elegido.value === i
    const op = (suyo ? 1 : 0.5) * (hayPet.value && verPet.value ? 0.32 : 1)
    mat.transparent = op < 1; mat.opacity = op; mat.depthWrite = op === 1; mat.needsUpdate = true
    m.visible = verZona.value
  })
  cajasPet.forEach((c, i) => {
    c.visible = verPet.value
    ;(c.material as THREE.ShaderMaterial).uniforms.uOpaco!.value = elegido.value == null || elegido.value === i ? 1 : 0.45
  })
  const m = elegido.value == null ? null : focos[elegido.value]
  if (contorno) {
    contorno.visible = !!m
    // la malla del foco, un 6 % más grande desde su centro y pintada por la cara de detrás (las mallas llegan con el giro invertido): queda un filo claro alrededor
    if (m) { contorno.geometry = m.geometry; contorno.scale.setScalar(1.06); contorno.position.copy(centro(m)).multiplyScalar(-0.06) }
    if (!verZona.value) contorno.visible = false
  }
  pinta = true
}
watch([verPet, verZona], () => pintaEleccion())
watch(elegido, (k) => {
  if (cargando.value) return
  pintaEleccion()
  const m = k == null ? null : focos[k]
  if (m) vuela(centro(m), cerca(m))
  else vuela(new THREE.Vector3(), lejos())
})
function mueve(giro: number, inclina: number, escala = 1) {
  if (!controls) return
  const s = new THREE.Spherical().setFromVector3(camara.position.clone().sub(controls.target))
  s.theta += giro; s.phi = Math.min(Math.PI - 0.1, Math.max(0.1, s.phi + inclina))
  s.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.radius * escala))
  vuelo = null; camara.position.setFromSpherical(s).add(controls.target); pinta = true
}
const mandos = computed(() => [
  { t: L('Acercar', 'Zoom in'), d: 'M9 3v12M3 9h12', y: 0, z: 0.8 },
  { t: L('Alejar', 'Zoom out'), d: 'M3 9h12', y: 0, z: 1.25 },
  { t: L('Ver más desde arriba', 'Tilt up'), d: 'M4 11l5-5 5 5', y: -0.3, z: 1 },
  { t: L('Ver más desde abajo', 'Tilt down'), d: 'M4 7l5 5 5-5', y: 0.3, z: 1 },
])
function coloca() {
  const el = ficha.value, m = info.value ? focos[info.value.k!] : null
  if (!el || !m) return
  const p = centro(m), w = host.value!.clientWidth, h = host.value!.clientHeight
  const borde = p.clone().add(new THREE.Vector3(0, m.geometry.boundingSphere!.radius, 0).applyQuaternion(camara.quaternion)).project(camara)
  p.project(camara)
  const px = (p.x + 1) / 2 * w, x = Math.min(w - el.offsetWidth / 2 - 4, Math.max(el.offsetWidth / 2 + 4, px)), y = (1 - p.y) / 2 * h, r = Math.abs(borde.y - p.y) / 2 * h
  const cabe = y - r - 10 - el.offsetHeight > 0
  el.style.transform = `translate(${x}px, ${cabe ? y - r - 10 : Math.min(h - el.offsetHeight, y + r + 10)}px) translate(-50%, ${cabe ? '-100%' : '0'})`
  // el pico señala el foco aunque la ficha se haya corrido para caber
  el.style.setProperty('--pico', `${Math.max(-el.offsetWidth / 2 + 10, Math.min(el.offsetWidth / 2 - 10, px - x))}px`); el.dataset.abajo = cabe ? '' : '1'
  el.style.visibility = 'visible'
}
watch(info, () => { pinta = true }, { flush: 'post' })

function alcanza(e: PointerEvent) {
  const r = host.value!.getBoundingClientRect()
  rayo.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camara)
  const o = rayo.intersectObjects(focos, false)[0]?.object as THREE.Mesh | undefined
  return o ? focos.indexOf(o) : null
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
  const n = focos.length
  if (e.key === 'Escape') elegido.value = null
  else if (e.key === 'Enter' && n) {
    e.preventDefault()
    const i = elegido.value ?? (e.shiftKey ? n : -1)
    elegido.value = (i + (e.shiftKey ? n - 1 : 1)) % n
  } else if (paso) { e.preventDefault(); mueve(...paso) }
}

// La captación de un foco: proyección de máxima intensidad de su recorte del PET dentro de su caja, en el color de los focos y
// con la opacidad que sube con el SUV (de 1,5, transparente, a 10, pleno: la misma rampa que los cortes).
const PET_VERT = /* glsl */ `
out vec3 vPos;
void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const PET_FRAG = /* glsl */ `
precision highp float; precision highp sampler3D;
uniform sampler3D uVol; uniform vec3 uCam; uniform vec3 uColor; uniform float uPasos; uniform float uOpaco; uniform vec2 uRampa;
in vec3 vPos; out vec4 color;
void main() {
  vec3 d = normalize(vPos - uCam), inv = 1.0 / d;
  vec3 tmax = max((vec3(-0.5) - vPos) * inv, (vec3(0.5) - vPos) * inv);
  float sal = min(min(tmax.x, tmax.y), tmax.z), paso = sal / uPasos, m = 0.0;
  for (int i = 0; i < 256; i++) {
    if (float(i) >= uPasos) break;
    m = max(m, texture(uVol, vPos + d * ((float(i) + 0.5) * paso) + 0.5).r);
  }
  float a = clamp((m - uRampa.x) / (uRampa.y - uRampa.x), 0.0, 1.0) * 0.9 * uOpaco;
  if (a < 0.01) discard;
  color = vec4(uColor, a);
}`
async function trae(url: string): Promise<Uint8Array> {
  const r = await fetch(url)
  if (!r.ok || !r.body || typeof DecompressionStream === 'undefined') throw new Error(`sin PET: ${r.status}`)
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
function ponPet(datos: Uint8Array, tope: number, rampa: [number, number]) {
  for (const f of props.pieza.focos) {
    if (!f.pet) continue
    const [nx, ny, nz] = f.pet.dim
    const t = new THREE.Data3DTexture(datos.slice(f.pet.o, f.pet.o + nx * ny * nz), nx, ny, nz)
    t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PET_VERT, fragmentShader: PET_FRAG, transparent: true, depthWrite: false, side: THREE.FrontSide,
      uniforms: { uVol: { value: t }, uCam: { value: new THREE.Vector3() }, uColor: { value: COLOR_FOCO_S }, uPasos: { value: Math.min(256, Math.ceil(Math.hypot(nx, ny, nz) * 1.5)) }, uOpaco: { value: 1 }, uRampa: { value: new THREE.Vector2(rampa[0] / tope, rampa[1] / tope) } } })
    const c = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)
    const tam = [nx * f.pet.voxel_mm[0]!, ny * f.pet.voxel_mm[1]!, nz * f.pet.voxel_mm[2]!]
    // la caja en mm RAS relativos al centro del hueso (su esquina mínima + medio lado), llevada a los ejes de three como las mallas
    c.matrixAutoUpdate = false
    c.matrix.copy(RAS_A_THREE).multiply(new THREE.Matrix4().makeTranslation(f.pet.min[0] + tam[0]! / 2, f.pet.min[1] + tam[1]! / 2, f.pet.min[2] + tam[2]! / 2)).multiply(new THREE.Matrix4().makeScale(tam[0]!, tam[1]!, tam[2]!))
    c.renderOrder = 3; c.updateMatrixWorld(true)
    cajasPet.push(c); escena.add(c)
  }
  hayPet.value = cajasPet.length > 0
}
function camaraEnCajas() {
  for (const c of cajasPet) (c.material as THREE.ShaderMaterial).uniforms.uCam!.value.copy(camara.position).applyMatrix4(c.matrixWorld.clone().invert())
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
  COLOR_FOCO_S.copy(COLOR_FOCO).convertLinearToSRGB()

  // Si una pieza no llega, no hay 3D: un hueso al que le falta un foco sin decirlo engaña más que un aviso.
  const [gh, gf] = await Promise.all([geometria(props.base + props.pieza.malla), geometria(props.base + props.pieza.focos_malla)])
  if (ido) { suelta(); return }
  const caras = gf.index!.array
  for (const f of props.pieza.focos) {
    // cada foco es su tramo de caras del PLY común
    const g = gf.clone(); g.setIndex(Array.from(caras.subarray(3 * f.caras[0], 3 * (f.caras[0] + f.caras[1]))))
    const suelto = g.toNonIndexed(); suelto.computeBoundingSphere(); g.dispose()
    // en vóxeles, caras planas: se ve el vóxel, que es lo que el estudio resuelve
    const m = new THREE.Mesh(suelto, new THREE.MeshStandardMaterial({ color: COLOR_FOCO, emissive: COLOR_FOCO, emissiveIntensity: 0.12, roughness: 0.5, flatShading: f.forma === 'voxel' }))
    focos.push(m); escena.add(m)
  }
  gf.dispose()
  contorno = new THREE.Mesh(focos[0]!.geometry, new THREE.MeshBasicMaterial({ color: COLOR_HUESO, side: THREE.FrontSide })); contorno.visible = false; escena.add(contorno)
  // el hueso, translúcido y sin escribir profundidad: los focos de dentro se ven desde cualquier lado
  for (const [lado, op, orden] of [[THREE.BackSide, 0.16, 1], [THREE.FrontSide, 0.3, 2]] as const) {
    const m = new THREE.Mesh(gh, new THREE.MeshPhysicalMaterial({ color: COLOR_HUESO, roughness: 0.6, transparent: true, opacity: op, depthWrite: false, side: lado }))
    m.renderOrder = orden; escena.add(m)
  }
  // la captación es aparte: si no llega, el hueso y la zona medida siguen, y se dice
  if (props.pieza.pet_malla && props.tope) {
    try { ponPet(await trae(props.base + props.pieza.pet_malla), props.tope, props.rampa ?? [1.5, 10]) } catch (e) { console.error('[HuesoSolo] PET', e); sinPet.value = true }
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
  const ya = elegido.value == null ? null : focos[elegido.value]
  if (ya) vuela(centro(ya), cerca(ya))
  const tic = () => {
    raf = requestAnimationFrame(tic)
    if (!enVista) return
    if (vuelo) {
      const t = Math.min(1, Math.max(0, (performance.now() - vuelo.t0) / vuelo.ms)), f = 1 - (1 - t) ** 3
      camara.position.lerpVectors(vuelo.de, vuelo.a, f); controls!.target.lerpVectors(vuelo.objDe, vuelo.objA, f)
      if (t >= 1) vuelo = null
      pinta = true
    }
    if (controls!.update()) pinta = true
    if (pinta) { pinta = false; camaraEnCajas(); renderer!.render(escena, camara); coloca() }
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
  cajasPet.forEach((c) => ((c.material as THREE.ShaderMaterial).uniforms.uVol!.value as THREE.Texture).dispose())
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
      <div ref="host" class="hs3__lienzo" role="application" tabindex="0" :aria-roledescription="L('modelo 3D', '3D model')" :aria-label="alt" :aria-describedby="idAyuda" @pointerdown="baja" @pointerup="sube" @pointermove="pasa" @pointerleave="sale" @keydown="tecla" />
      <p :id="idAyuda" class="hs3__ayuda">{{ L('Flechas: girar. + y -: acercar y alejar. Intro: foco siguiente. Mayús + Intro: foco anterior. Escape: hueso entero.', 'Arrow keys: rotate. + and -: zoom in and out. Enter: next focus. Shift + Enter: previous focus. Escape: whole bone.') }}</p>
      <div v-if="info" ref="ficha" class="hs3__ficha" aria-hidden="true"><b>{{ info.titulo }}</b><span>{{ info.dato }}</span></div>
      <div v-if="!cargando && hayPet" class="hs3__capas" role="group" :aria-label="L('Capas', 'Layers')">
        <button type="button" :aria-pressed="verPet" @click="verPet = !verPet">{{ L('Captación del PET', 'PET uptake') }}</button>
        <button type="button" :aria-pressed="verZona" @click="verZona = !verZona">{{ L('Zona medida', 'Measured zone') }}</button>
      </div>
      <p v-if="sinPet" class="hs3__sinpet">{{ L('La captación del PET no ha podido cargarse; se ven el hueso y la zona medida.', 'The PET uptake could not load; the bone and the measured zone are shown.') }}</p>
      <div v-if="!cargando" class="hs3__mandos">
        <button v-for="b in mandos" :key="b.d" type="button" :aria-label="b.t" :title="b.t" @click="mueve(0, b.y, b.z)">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="b.d" /></svg>
        </button>
      </div>
      <p class="sr-only" role="status" aria-live="polite">{{ cargando ? '' : voz }}</p>
    </template>
    <span v-if="cargando && !fallo" class="visor__carga anima-esencial hs3__carga" aria-hidden="true" />
  </div>
</template>

<style scoped>
.hs3 { position: relative; width: 100%; height: 100%; min-height: 0; }
.hs3__lienzo { position: absolute; inset: 0; cursor: grab; }
.hs3__lienzo:active { cursor: grabbing; }
.hs3__ayuda { position: absolute; inset: auto 0 var(--sp-4); margin: 0; padding-inline: var(--sp-24); font-size: var(--texto-xs); text-align: center; opacity: 0; pointer-events: none; }
.hs3__lienzo:focus-visible + .hs3__ayuda { opacity: 1; }
.hs3__lienzo:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -4px; }
.hs3__fallo { display: grid; place-items: center; height: 100%; margin: 0; padding: var(--sp-24); text-align: center; }
/* en móvil el bocadillo tapaba los botones de capas, y la tarjeta del foco ya da sus cifras (comité de diseño, 27-dic-26) */
@media (max-width: 639.98px) { .hs3__ficha { display: none !important; } }
.hs3__ficha { position: absolute; left: 0; top: 0; visibility: hidden; display: grid; gap: 2px; max-width: 18rem; padding: var(--sp-8) var(--sp-12); border-radius: var(--radius-btn); background: var(--escena-texto); color: var(--escena-fondo); font: 400 var(--texto-xs) / 1.35 var(--font-body); font-variant-numeric: tabular-nums; pointer-events: none; z-index: 2; box-shadow: 0 0 0 1px var(--escena-fondo), 0 4px 12px color-mix(in srgb, var(--escena-fondo) 60%, transparent); }
.hs3__ficha::after { content: ''; position: absolute; left: calc(50% + var(--pico, 0px)); top: 100%; translate: -50% 0; border: 6px solid transparent; border-top-color: var(--escena-texto); }
.hs3__ficha[data-abajo='1']::after { top: auto; bottom: 100%; border-top-color: transparent; border-bottom-color: var(--escena-texto); }
.hs3 .hs3__mandos { position: absolute; right: var(--sp-8); bottom: var(--sp-8); display: grid; gap: 2px; }
.hs3 .hs3__mandos button:nth-child(3) { margin-top: var(--sp-8); }
.hs3 .hs3__mandos button { display: grid; place-items: center; width: var(--control-min); height: var(--control-min); padding: 0; border: 0; border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 72%, transparent); color: var(--escena-texto); cursor: pointer; }
.hs3 .hs3__mandos button:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: -2px; }
.hs3 .hs3__capas { position: absolute; left: var(--sp-8); top: var(--sp-8); display: flex; flex-wrap: wrap; gap: var(--sp-4); max-width: calc(100% - var(--sp-16)); }
.hs3 .hs3__capas button { min-height: var(--control-min); padding: 0 var(--sp-12); border: 1px solid var(--escena-texto); border-radius: var(--radius-btn); background: color-mix(in srgb, var(--escena-fondo) 72%, transparent); color: var(--escena-texto); font: 600 var(--texto-xs) / 1.2 var(--font-body); cursor: pointer; }
.hs3 .hs3__capas button[aria-pressed="false"] { opacity: 0.7; text-decoration: line-through; }
.hs3 .hs3__capas button:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.hs3__sinpet { position: absolute; inset: auto var(--sp-8) var(--sp-8) var(--sp-8); margin: 0; font-size: var(--texto-xs); }
.hs3__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
</style>
