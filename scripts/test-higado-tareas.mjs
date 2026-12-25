// Tareas de /higado con clic real, y controles equivalentes (24-dic-2026).
//
// Por qué existe: el PR #387 de /higado publicó un plano grande, dos miniaturas pulsables y tres botones de plano: dos controles
// para la misma tarea. El comité de diseño y dos jueces no lo vieron en tres PR (el #398 quitó las miniaturas) y ningún test
// podía verlo: test-diseno.ts declara que no detecta duplicados, test-diseno-render.mjs no hace clics y /higado no estaba en
// RUTAS. Este test hace lo que hace quien usa la herramienta: pulsa. Sobre el build ESTÁTICO, con el ratón de verdad
// (Input.dispatchMouseEvent), a 1280 px (el radiólogo que elige diana) y a 390 px (la paciente).
//
// Seis tareas, cada una con su camino más corto, desde una página recién cargada:
//   coronal      pasar a plano coronal                              sagital   pasar a plano sagital
//   avanzar      avanzar 3 cortes con «Corte siguiente»             retroceder  retroceder 3 con «Corte anterior»
//   lesion       elegir una lesión de la lista y leer su serie y su número de imagen en la ficha (y que la ficha quede a la vista)
//   lineas       ocultar y volver a mostrar las líneas de referencia
// Por tarea: clics (los del camino; los de preparación no cuentan), callejones (un clic tras el cual no cambia ni el estado de
// la pantalla ni el foco, o que cae sobre otra cosa por estar tapado el control), y si se completa.
//
// Controles equivalentes: desde cada plano de partida, se pulsa cada control visible del visor (botones, casillas) y se mira qué plano
// grande queda. Dos controles DISTINTOS que dejan el mismo plano nuevo son un par equivalente: la misma tarea con dos mandos. Cuenta
// los pares (por nombre del control, sin repetir entre planos de partida). Las marcas de lesión del propio dibujo no entran: no
// cambian de plano. Lo que sí queda fuera de lo medido: dos mandos con estados distintos que sirven a la misma intención.
//
// Ratchet, como test:diseno: scripts/higado-tareas-baseline.json. Un recuento puede BAJAR, nunca subir; si baja, el test avisa
// y pide `--actualizar` para dejar la mejora anotada. No se edita a mano.
//   pnpm build && pnpm test:higado-tareas
//   pnpm test:higado-tareas --actualizar     reescribe la baseline SOLO si nada empeora
//   pnpm test:higado-tareas --sin-baseline   solo mide y cuenta (para otro commit); no compara ni escribe
//   pnpm test:higado-tareas --detalle        imprime cada clic y cada sonda
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { abrirNavegador, ROOT } from './lib/navegador-cdp.mjs'

const RUTA_BASELINE = join(import.meta.dirname, 'higado-tareas-baseline.json')
const RUTA = '/higado'
const ANCHOS = [1280, 390]
const PLANOS = ['Axial', 'Coronal', 'Sagital']
const ARGS = process.argv.slice(2)
const ACTUALIZAR = ARGS.includes('--actualizar')
const SIN_BASELINE = ARGS.includes('--sin-baseline')
const DETALLE = ARGS.includes('--detalle')

if (!existsSync(join(ROOT, 'higado.html')) && !existsSync(join(ROOT, 'higado', 'index.html'))) {
  console.error(`No existe /higado en ${ROOT}. Corre antes \`pnpm exec nuxt generate\`.`)
  process.exit(2)
}

// ── lo que se inyecta en la página (se serializa con toString: no puede usar nada de fuera)
function enPagina() {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
  const nom = (e) => (e.getAttribute('aria-label') || e.closest('label')?.textContent || e.textContent || '').replace(/\s+/g, ' ').trim()
  const controles = () => [...document.querySelectorAll('.hc button, .hc input:not([type=range]), .hc [role=button], .hc a[href]')].filter(vis)
  const resolver = (s) => (s.sel
    ? [...document.querySelectorAll(s.sel)].filter(vis)[s.k ?? 0]
    : controles().find((e) => (s.nom ? nom(e) === s.nom : nom(e).includes(s.incl))))
  window.__t = {
    nombres: () => controles().map(nom),
    snap() {
      const lienzo = document.querySelector('.hc__grande canvas[data-plano]'), barra = document.querySelector('.hc__pasos input[type=range]')
      const act = document.activeElement, ficha = document.querySelector('.hc__ficha')
      const fr = ficha?.getBoundingClientRect()
      return {
        cargado: !!lienzo && !!document.querySelector('.hc__imagen svg') && !document.querySelector('.hc__carga'),
        plano: lienzo?.dataset.plano ?? null,
        idx: barra ? Number(barra.value) : null,
        lineas: document.querySelectorAll('.hc__grande line.hc__cruce').length,
        titulo: document.querySelector('.hc__titulo')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        lesion: document.querySelector('.hc__ficha-lesion')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        imagen: document.querySelector('.hc__ficha-imagen')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        fichaVista: !!fr && fr.width > 0 && fr.bottom > 0 && fr.top < innerHeight,
        foco: act && act !== document.body ? `${act.tagName}|${nom(act)}`.slice(0, 80) : '',
      }
    },
    // la primera fila de la lista que no es la lesión que ya enseña la ficha
    filaOtra() {
      const filas = [...document.querySelectorAll('.hig__filas button')].filter(vis)
      const actual = document.querySelector('.hc__ficha-lesion')?.textContent ?? ''
      for (let k = 0; k < filas.length; k++) {
        const n = filas[k].querySelector('span')?.textContent?.match(/\d+/)?.[0]
        if (n && !new RegExp(`Lesión ${n}(?!\\d)`).test(actual)) return { k, n: Number(n) }
      }
      return null
    },
    // lleva el control al centro de la ventana y dice dónde pulsar; `tapado` si lo que hay en ese punto no es él
    punto(s) {
      const el = resolver(s)
      if (!el) return { falta: true }
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
      const hit = document.elementFromPoint(x, y)
      return { x, y, tapado: !(hit && (el.contains(hit) || hit.contains(el))), nom: nom(el) }
    },
  }
}
const INSTALAR = `(${enPagina.toString()})()`

const firma = (s) => JSON.stringify([s.plano, s.idx, s.lineas, s.titulo, s.lesion, s.imagen])

async function cargarVisor(nav) {
  await nav.cargar(RUTA)
  await nav.evaluate(INSTALAR)
  for (let i = 0; i < 300; i++) {
    if ((await nav.evaluate('window.__t.snap().cargado')) === true) { await nav.sleep(250); return }
    await nav.sleep(100)
  }
  throw new Error('los cortes de /higado no cargaron en 30 s')
}
const snap = (nav) => nav.evaluate('window.__t.snap()')

// clic real: el ratón se mueve, se pulsa y se suelta en el centro del control
async function clic(nav, spec) {
  const p = await nav.evaluate(`window.__t.punto(${JSON.stringify(spec)})`)
  if (p.falta) return p
  await nav.sleep(60)
  await nav.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, pointerType: 'mouse' })
  await nav.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 })
  await nav.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 })
  await nav.sleep(220)
  return p
}

const TAREAS = [
  { id: 'coronal', preparar: [], pasos: () => [{ nom: 'Coronal' }], meta: (_s0, fin) => fin.plano === 'coronal' },
  { id: 'sagital', preparar: [], pasos: () => [{ nom: 'Sagital' }], meta: (_s0, fin) => fin.plano === 'sagital' },
  { id: 'avanzar', preparar: [], pasos: () => Array(3).fill({ nom: 'Corte siguiente' }), meta: (s0, fin) => fin.idx === s0.idx + 3 },
  { id: 'retroceder', preparar: [], pasos: () => Array(3).fill({ nom: 'Corte anterior' }), meta: (s0, fin) => fin.idx === s0.idx - 3 },
  { id: 'lesion', preparar: [], lesion: true,
    meta: (_s0, fin, _i, n) => new RegExp(`Lesión ${n}(?!\\d)`).test(fin.lesion) && /Serie \d+, imagen ≈ \d+/.test(fin.imagen) },
  { id: 'lineas', preparar: [], pasos: () => [{ incl: 'Líneas de referencia' }, { incl: 'Líneas de referencia' }],
    meta: (s0, fin, inter) => s0.lineas > 0 && inter[0].lineas === 0 && fin.lineas > 0 },
]

async function hacerTarea(nav, t) {
  await cargarVisor(nav)
  let n = null, pasos = t.pasos?.()
  if (t.lesion) {
    const o = await nav.evaluate('window.__t.filaOtra()')
    if (!o) return { id: t.id, clics: 0, callejones: 0, tapados: 0, completa: false, motivo: 'no hay una fila de lesión que elegir' }
    n = o.n; pasos = [{ sel: '.hig__filas button', k: o.k }]
  }
  const s0 = await snap(nav), inter = []
  let clics = 0, callejones = 0, tapados = 0, falta = null
  for (const spec of pasos) {
    const antes = await snap(nav), p = await clic(nav, spec)
    if (p.falta) { falta = `no encuentro el control ${JSON.stringify(spec)}`; break }
    const despues = await snap(nav)
    clics++
    if (p.tapado) tapados++
    const muerto = p.tapado || (firma(antes) === firma(despues) && antes.foco === despues.foco)
    if (muerto) callejones++
    inter.push(despues)
    if (DETALLE) console.log(`      clic ${clics} en «${p.nom}»${p.tapado ? ' (TAPADO)' : ''}: ${muerto ? 'callejón' : 'cambia'}  [${despues.plano} ${despues.idx}]`)
  }
  const fin = inter.at(-1) ?? s0
  const completa = !falta && !!t.meta(s0, fin, inter, n)
  const r = { id: t.id, clics, callejones, tapados, completa }
  if (t.id === 'lesion') r.ficha_a_la_vista = !!fin.fichaVista
  if (falta) r.motivo = falta
  return r
}

// pares de controles distintos que dejan el mismo plano grande, desde cada plano de partida
async function sondaEquivalentes(nav) {
  const pares = new Map() // «A ⇄ B» -> plano en que coinciden
  const filas = []
  for (const inicio of PLANOS) {
    await cargarVisor(nav)
    await clic(nav, { nom: inicio }) // los controles se listan ya en el plano de partida: unas miniaturas salen según cuál esté en grande
    const nombres = [...new Set(await nav.evaluate('window.__t.nombres()'))]
    const destinos = new Map()
    for (const nombre of nombres) {
      await clic(nav, { nom: inicio }) // volver al plano de partida (los demás efectos del clic anterior no cambian el plano)
      const a = (await snap(nav)).plano
      const p = await clic(nav, { nom: nombre })
      if (p.falta) continue
      const b = (await snap(nav)).plano
      if (b !== a) { if (!destinos.has(b)) destinos.set(b, []); destinos.get(b).push(nombre) }
    }
    for (const [plano, cs] of destinos) {
      filas.push(`desde ${inicio.toLowerCase()}, llevan a ${plano}: ${cs.map((c) => `«${c}»`).join(' · ')}`)
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) pares.set([cs[i], cs[j]].sort().join(' ⇄ '), plano)
    }
  }
  return { pares: [...pares.keys()].sort(), filas }
}

// Canario del detector de callejones: «Axial» ya está activo. El primer clic mueve el foco (no es callejón); el segundo no cambia ni el
// estado ni el foco, y TIENE que contarse. Sin él, un detector roto que leyera siempre 0 saldría en verde.
async function canarioCallejon(nav) {
  await cargarVisor(nav)
  let cuentan = 0
  for (let i = 0; i < 2; i++) {
    const antes = await snap(nav)
    await clic(nav, { nom: 'Axial' })
    const despues = await snap(nav)
    if (firma(antes) === firma(despues) && antes.foco === despues.foco) cuentan++
  }
  return cuentan === 1
}

// ── medir
const medido = {}
let canarioOk = false
for (const ancho of ANCHOS) {
  const nav = await abrirNavegador({ ancho, alto: ancho > 600 ? 900 : 844, escala: 1 })
  try {
    console.log(`\n/higado a ${ancho} px`)
    const tareas = {}
    for (const t of TAREAS) {
      const r = await hacerTarea(nav, t)
      tareas[t.id] = r
      console.log(`  ${r.completa ? '✅' : '❌'} ${t.id.padEnd(10)} clics ${r.clics} · callejones ${r.callejones}${r.tapados ? ` (tapados ${r.tapados})` : ''} · ${r.completa ? 'completa' : `NO se completa${r.motivo ? `: ${r.motivo}` : ''}`}${'ficha_a_la_vista' in r ? ` · ficha ${r.ficha_a_la_vista ? 'a la vista' : 'FUERA de la vista tras el clic'}` : ''}`)
    }
    if (ancho === ANCHOS[0]) { canarioOk = await canarioCallejon(nav); console.log(`  ${canarioOk ? '✅' : '❌'} canario: un clic repetido sobre el plano activo se cuenta como callejón`) }
    const eq = await sondaEquivalentes(nav)
    for (const f of eq.filas) if (DETALLE || eq.pares.length) console.log(`     ${f}`)
    console.log(`  ${eq.pares.length ? '⚠️' : '✅'} controles equivalentes (mismo plano): ${eq.pares.length} par${eq.pares.length === 1 ? '' : 'es'}`)
    for (const p of eq.pares) console.log(`       · ${p}`)
    medido[ancho] = { pares_equivalentes: eq.pares.length, pares: eq.pares, tareas }
  } finally {
    await nav.cerrar()
  }
}

if (!canarioOk) { console.error('\n❌ El detector de callejones no cuenta el clic repetido sobre el plano activo: sus ceros no valen.'); process.exit(1) }

// ── lo que entra en la baseline: solo recuentos que no deben subir
const contar = (m) => ({
  pares_equivalentes: m.pares_equivalentes,
  tareas: Object.fromEntries(Object.entries(m.tareas).map(([id, r]) => [id, {
    clics: r.clics, callejones: r.callejones, tapados: r.tapados, incompleta: r.completa ? 0 : 1,
    ...('ficha_a_la_vista' in r ? { ficha_fuera_de_vista: r.ficha_a_la_vista ? 0 : 1 } : {}),
  }])),
})
const actual = Object.fromEntries(ANCHOS.map((a) => [String(a), contar(medido[a])]))

if (SIN_BASELINE) {
  const total = ANCHOS.reduce((s, a) => s + medido[a].pares_equivalentes, 0)
  const rotas = ANCHOS.flatMap((a) => Object.values(medido[a].tareas).filter((r) => !r.completa).map((r) => `${r.id}@${a}`))
  console.log(`\n(sin baseline) pares equivalentes: ${total} · tareas sin completar: ${rotas.length ? rotas.join(', ') : 'ninguna'}`)
  process.exit(0)
}

const base = existsSync(RUTA_BASELINE) ? JSON.parse(readFileSync(RUTA_BASELINE, 'utf8')).anchos : null
const suben = [], bajan = []
function cmp(clave, a, b) { if (a > b) suben.push(`${clave}: ${b} → ${a}`); else if (a < b) bajan.push(`${clave}: ${b} → ${a}`) }
if (base) {
  for (const ancho of Object.keys(actual)) {
    const b = base[ancho]
    if (!b) { suben.push(`${ancho}: ancho sin baseline`); continue }
    cmp(`${ancho} · pares_equivalentes`, actual[ancho].pares_equivalentes, b.pares_equivalentes)
    for (const [id, r] of Object.entries(actual[ancho].tareas)) {
      const rb = b.tareas[id]
      if (!rb) { suben.push(`${ancho} · ${id}: tarea sin baseline`); continue }
      for (const k of Object.keys(r)) cmp(`${ancho} · ${id} · ${k}`, r[k], rb[k] ?? 0)
    }
  }
}

if (ACTUALIZAR) {
  if (base && suben.length) { console.error(`\n❌ No se actualiza la baseline: algo EMPEORA.\n  ${suben.join('\n  ')}`); process.exit(1) }
  writeFileSync(RUTA_BASELINE, JSON.stringify({
    version: 1,
    nota: 'Generado por scripts/test-higado-tareas.mjs (pnpm test:higado-tareas --actualizar). Un recuento puede bajar, nunca subir. No se edita a mano.',
    anchos: actual,
  }, null, 2) + '\n')
  console.log(`\n✅ Baseline ${base ? 'actualizada' : 'creada'}: ${RUTA_BASELINE}${bajan.length ? `\n  mejoras anotadas:\n  ${bajan.join('\n  ')}` : ''}`)
  process.exit(0)
}
if (!base) { console.error('\n❌ No hay baseline. Corre `pnpm test:higado-tareas --actualizar` y revisa su diff.'); process.exit(1) }
if (suben.length) { console.error(`\n❌ Empeora respecto a la baseline:\n  ${suben.join('\n  ')}`); process.exit(1) }
if (bajan.length) { console.error(`\n❌ Mejora sin anotar (el ratchet pide dejarla en la baseline). Corre \`pnpm test:higado-tareas --actualizar\`:\n  ${bajan.join('\n  ')}`); process.exit(1) }
console.log('\n✅ /higado: tareas y controles equivalentes iguales a la baseline')
