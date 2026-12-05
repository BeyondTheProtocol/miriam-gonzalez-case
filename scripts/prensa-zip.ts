// El zip de «descargar todas» de la sala de prensa, hecho en cada build ANTES de `nuxt generate` y nunca en git (.gitignore): los
// originales ya pesan más de 30 MB y el zip los repetiría. Lee app/utils/prensaFotos.ts (la misma fuente que la página y que
// test-prensa-fotos), mete cada original y un CREDITOS.txt con el pie y el crédito de cada foto en los dos idiomas, y lo deja en
// public/prensa/fotos/<ZIP_FOTOS_PRENSA>, junto a los originales: nitro lo copia a la salida y el rastreador del prerender lo
// encuentra con 200 (hecho después del generate, /prensa y /en/press salían con «enlace roto»). Sin comprimir (un JPEG ya lo
// está): fflate en modo «store», puro JavaScript.
//
// Uso:  tsx scripts/prensa-zip.ts        (lo llama `pnpm generate`; en `nuxt dev` también vale para tener el zip)
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { CARPETA_FOTOS_PRENSA, FOTOS_PRENSA, GRUPOS_FOTOS_PRENSA, ZIP_FOTOS_PRENSA } from '../app/utils/prensaFotos'

const origen = join(process.cwd(), 'public', CARPETA_FOTOS_PRENSA)
const salida = origen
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
writeFileSync(join(salida, ZIP_FOTOS_PRENSA), zip)
console.log(`prensa-zip: ${ZIP_FOTOS_PRENSA} con ${Object.keys(entradas).length} entradas, ${(zip.byteLength / 1e6).toFixed(1)} MB en ${salida}`)
