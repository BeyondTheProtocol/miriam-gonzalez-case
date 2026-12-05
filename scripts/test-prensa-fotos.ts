// Frenos de la galería de fotos de la sala de prensa (/prensa#fotos; 5-dic-2026). La clase del fallo: la galería se mantiene a mano y se
// desincroniza sin que nada avise (una foto en la lista que no está en disco, un peso o unas medidas que no son las del fichero, un pie
// sin traducir, una palabra vetada en un pie, una clave de i18n que falta en un idioma, un original que vuelve a public/ y revienta el
// paquete de las funciones de Netlify, el zip que deja de llegar a la salida del build).
//
// 1. Cada foto de app/utils/prensaFotos.ts tiene su original en prensa-fotos-originales/ y su copia -web.jpg en public/prensa/fotos/,
//    con los bytes y las medidas que declara; ningún original está en public/ (todo public/ acaba en las funciones de Netlify, tope 250 MB).
// 2. La copia web no pasa de 1600 px; los originales no pasan de 60 MB en total (el zip los repite).
// 3. Ids únicos; pie y crédito en los dos idiomas, no vacíos; sin «Olune» ni «científica»; ningún grupo vacío.
// 4. /prensa pinta PrensaGaleria y ya no lleva las dos fotos sueltas; las claves press.* del componente existen en ES y EN; `generate`
//    termina con scripts/prensa-salida.ts (después de `nuxt generate`); nitro.prerender.ignore lleva '/prensa/fotos/' y
//    linkChecker.excludeLinks '/prensa/fotos/**' (rastreador e inspector pedirían los originales y el zip antes de que existan).
// 5. Con build (.output/public), cada original y el zip están en la salida (si no, la descarga da 404) y el zip pesa al menos lo que
//    suman los originales.
//
// Uso:  pnpm test:prensa-fotos
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CARPETA_FOTOS_PRENSA, CARPETA_ORIGINALES_REPO, FOTOS_PRENSA, GRUPOS_FOTOS_PRENSA, ZIP_FOTOS_PRENSA, rutaWeb } from '../app/utils/prensaFotos'

let fallos = 0
const ok = (cond: boolean, msg: string) => {
  console.log(`  ${cond ? '✅' : '❌'} ${msg}`)
  if (!cond) fallos++
}

/** Medidas de un JPEG leyendo su marcador SOF, sin dependencias. La orientación EXIF no se mira: se compara el par sin orden. */
function medidasJpeg(buf: Buffer): [number, number] | null {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null
  let pos = 2
  while (pos + 9 < buf.length) {
    if (buf[pos] !== 0xff) {
      pos++
      continue
    }
    const marcador = buf[pos + 1]!
    if (marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7)) {
      pos += 2
      continue
    }
    const largo = buf.readUInt16BE(pos + 2)
    const esSof = marcador >= 0xc0 && marcador <= 0xcf && marcador !== 0xc4 && marcador !== 0xc8 && marcador !== 0xcc
    if (esSof) return [buf.readUInt16BE(pos + 7), buf.readUInt16BE(pos + 5)]
    pos += 2 + largo
  }
  return null
}
const mismoPar = (m: [number, number] | null, w: number, h: number) => !!m && ((m[0] === w && m[1] === h) || (m[0] === h && m[1] === w))

const originales = join(process.cwd(), CARPETA_ORIGINALES_REPO)
const publico = join(process.cwd(), 'public', CARPETA_FOTOS_PRENSA)
const VETADAS = ['olune', 'científica', 'scientist']
const ids = new Set<string>()
let total = 0

// 1 a 3
for (const f of FOTOS_PRENSA) {
  const original = join(originales, f.archivo)
  const web = join(process.cwd(), 'public', rutaWeb(f))
  ok(existsSync(original), `${f.id}: el original ${f.archivo} está en ${CARPETA_ORIGINALES_REPO}/`)
  ok(!existsSync(join(publico, f.archivo)), `${f.id}: el original NO está en public/ (iría al paquete de las funciones de Netlify)`)
  ok(existsSync(web), `${f.id}: la copia web existe en public/`)
  if (existsSync(original)) {
    const buf = readFileSync(original)
    const medidas = medidasJpeg(buf)
    ok(buf.byteLength === f.bytes, `${f.id}: ${f.bytes} bytes (el fichero tiene ${buf.byteLength})`)
    ok(mismoPar(medidas, f.ancho, f.alto), `${f.id}: ${f.ancho} × ${f.alto} px (el fichero mide ${medidas?.join(' × ') ?? '?'})`)
    total += buf.byteLength
  }
  if (existsSync(web)) {
    const medidas = medidasJpeg(readFileSync(web))
    ok(!!medidas && Math.max(...medidas) <= 1600, `${f.id}: la copia web mide 1600 px como mucho (${medidas?.join(' × ') ?? '?'})`)
  }
  ok(!ids.has(f.id), `${f.id}: id único`)
  ids.add(f.id)
  for (const idioma of ['es', 'en'] as const) {
    ok(f.alt[idioma].trim().length > 10 && f.credito[idioma].trim().length > 3, `${f.id}: pie y crédito en ${idioma}`)
    const texto = `${f.alt[idioma]} ${f.credito[idioma]}`.toLowerCase()
    ok(!VETADAS.some((p) => texto.includes(p)), `${f.id}: sin palabras vetadas en ${idioma}`)
  }
  ok(GRUPOS_FOTOS_PRENSA.some((g) => g.id === f.grupo), `${f.id}: su grupo (${f.grupo}) está declarado`)
}
ok(total <= 60e6, `originales: ${(total / 1e6).toFixed(1)} MB en total (tope 60 MB)`)
for (const g of GRUPOS_FOTOS_PRENSA) ok(FOTOS_PRENSA.some((f) => f.grupo === g.id), `grupo «${g.id}» con fotos`)

// 4
const pagina = readFileSync('app/pages/prensa.vue', 'utf-8')
ok(pagina.includes('<PrensaGaleria'), '/prensa pinta PrensaGaleria')
ok(!pagina.includes('miriam-prensa-retrato.jpg'), '/prensa ya no lleva las dos fotos sueltas de antes')
const componente = readFileSync('app/components/PrensaGaleria.vue', 'utf-8')
const claves = new Set([...componente.matchAll(/\$t\('press\.([a-z_]+)'/g)].map((m) => m[1]!))
const es = JSON.parse(readFileSync('i18n/locales/es.json', 'utf-8')).press as Record<string, string>
const en = JSON.parse(readFileSync('i18n/locales/en.json', 'utf-8')).press as Record<string, string>
ok(claves.size >= 3, `el componente usa ${claves.size} claves press.*`)
for (const k of claves) ok(k in es && k in en, `press.${k} existe en ES y EN`)
ok('photo_download_note' in es && 'photo_download_note' in en, 'press.photo_download_note (la nota de /prensa) existe en ES y EN')
const pkg = JSON.parse(readFileSync('package.json', 'utf-8')) as { scripts: Record<string, string> }
const gen = pkg.scripts.generate ?? ''
ok(gen.includes('scripts/prensa-salida.ts') && gen.indexOf('scripts/prensa-salida.ts') > gen.indexOf('nuxt generate'), '`generate` termina con scripts/prensa-salida.ts, después de `nuxt generate`')
const nuxtConfig = readFileSync('nuxt.config.ts', 'utf-8')
ok(nuxtConfig.includes(`'${CARPETA_FOTOS_PRENSA}/'`), `nitro.prerender.ignore lleva '${CARPETA_FOTOS_PRENSA}/'`)
ok(nuxtConfig.includes(`'${CARPETA_FOTOS_PRENSA}/**'`), `linkChecker.excludeLinks lleva '${CARPETA_FOTOS_PRENSA}/**' (si no, el inspector de enlaces cuenta 29 errores por página)`)

// 5
const build = join(process.cwd(), '.output', 'public', CARPETA_FOTOS_PRENSA)
if (existsSync(join(process.cwd(), '.output', 'public'))) {
  const faltan = FOTOS_PRENSA.filter((f) => !existsSync(join(build, f.archivo))).map((f) => f.archivo)
  ok(faltan.length === 0, `build: los ${FOTOS_PRENSA.length} originales están en la salida${faltan.length ? ` (faltan ${faltan.join(', ')})` : ''}`)
  const zip = join(build, ZIP_FOTOS_PRENSA)
  ok(existsSync(zip), `build: ${ZIP_FOTOS_PRENSA} está en la salida (sin él, «descargar todas» da 404)`)
  if (existsSync(zip)) ok(statSync(zip).size >= total, `build: el zip pesa al menos lo que los originales (${(statSync(zip).size / 1e6).toFixed(1)} MB)`)
} else {
  console.log('  · sin build (.output/public): la salida no se comprueba')
}

console.log(fallos ? `\n❌ ${fallos} fallo(s)` : '\n✅ galería de prensa en orden')
process.exit(fallos ? 1 : 0)
