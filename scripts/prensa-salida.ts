// Lo que la sala de prensa añade a la salida del build DESPUÉS de `nuxt generate` (último paso de `pnpm generate`): los originales de la
// galería (/prensa#fotos) y el zip de «descargar todas». Los originales viven en prensa-fotos-originales/ (en git) y NO en public/: todo
// lo que hay en public/ acaba dentro del paquete de las funciones de Netlify (donations y fundraiser), que tiene un tope de 250 MB y ya
// rondaba los 200; con 68 MB más, el deploy del PR #374 falló con «The function exceeds the maximum size of 250 MB». En public/ solo
// quedan las copias de 1600 px (-web.jpg), que NuxtImg necesita en el build. Las rutas servidas no cambian: /prensa/fotos/<original> y
// /prensa/fotos/<zip>. Como no existen hasta este paso, el rastreador del prerender no las pide: nitro.prerender.ignore ('/prensa/fotos/').
// El zip va sin comprimir (un JPEG ya lo está): fflate en modo «store», con un CREDITOS.txt (pie y crédito de cada foto, ES y EN).
//
// Uso:  tsx scripts/prensa-salida.ts        (después de `nuxt generate`; sin .output/public ni dist, falla)
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { CARPETA_FOTOS_PRENSA, CARPETA_ORIGINALES_REPO, FOTOS_PRENSA, GRUPOS_FOTOS_PRENSA, ZIP_FOTOS_PRENSA } from '../app/utils/prensaFotos'

const raiz = process.cwd()
const origen = join(raiz, CARPETA_ORIGINALES_REPO)
// dist es un enlace a .output/public (lo deja nuxt generate); si alguna vez fuera una carpeta aparte, se escribe en las dos
const salidas = [...new Set(['dist', '.output/public'].map((r) => join(raiz, r)).filter((r) => existsSync(r)).map((r) => realpathSync(r)))]
if (salidas.length === 0) {
  console.error('prensa-salida: no hay .output/public ni dist; corre `nuxt generate` antes')
  process.exit(1)
}

const carpeta = ZIP_FOTOS_PRENSA.replace(/\.zip$/, '')
const entradas: Zippable = {}
const lineas: string[] = [
  'FOTOS DE PRENSA · Miriam González · helpmiriam.com/prensa',
  '',
  'Uso editorial libre en piezas sobre el caso, citando el crédito de cada foto.',
  'Free for editorial use in stories about the case; credit each photo as listed below.',
  '',
]
for (const g of GRUPOS_FOTOS_PRENSA) {
  const fotos = FOTOS_PRENSA.filter((f) => f.grupo === g.id)
  if (fotos.length === 0) continue
  lineas.push(`## ${g.titulo.es} / ${g.titulo.en}`, `${g.meta.es} / ${g.meta.en}`, '')
  for (const f of fotos) {
    entradas[`${carpeta}/${f.archivo}`] = [new Uint8Array(readFileSync(join(origen, f.archivo))), { level: 0 }]
    lineas.push(f.archivo, `  ES: ${f.alt.es} · ${f.credito.es}`, `  EN: ${f.alt.en} · ${f.credito.en}`, `  ${f.ancho} × ${f.alto} px`, '')
  }
}
entradas[`${carpeta}/CREDITOS.txt`] = [strToU8(lineas.join('\n')), { level: 0 }]
const zip = zipSync(entradas, { level: 0 })
for (const salida of salidas) {
  const destino = join(salida, CARPETA_FOTOS_PRENSA)
  mkdirSync(destino, { recursive: true })
  for (const f of FOTOS_PRENSA) copyFileSync(join(origen, f.archivo), join(destino, f.archivo))
  writeFileSync(join(destino, ZIP_FOTOS_PRENSA), zip)
  console.log(`prensa-salida: ${FOTOS_PRENSA.length} originales y ${ZIP_FOTOS_PRENSA} (${(zip.byteLength / 1e6).toFixed(1)} MB) en ${destino}`)
}
