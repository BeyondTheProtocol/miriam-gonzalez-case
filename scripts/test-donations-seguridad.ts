// Test de seguridad de netlify/functions/donations.mts (auditoría 29-dic-2026).
//
// Lo que no puede romperse sin que nadie lo note:
// 1. Referer se compara por `new URL(referer).origin`, nunca por prefijo (`https://helpmiriam.com.evil.com` → DENY).
// 2. Un Origin no permitido NO se salva por llevar un Referer permitido.
// 3. Las respuestas 403 / 405 nunca llevan `Netlify-CDN-Cache-Control: public` (no envenenan la caché durable de la CDN).
//
// Uso:  pnpm test:donations-seguridad
import handler, { forbidden, isAllowedRequest } from '../netlify/functions/donations.mts'

let fallos = 0
const ok = (cond: boolean, msg: string) => {
  console.log(`  ${cond ? '✅' : '❌'} ${msg}`)
  if (!cond) fallos++
}

const req = (headers: Record<string, string>, method = 'GET') =>
  new Request('https://helpmiriam.com/donations.json', { method, headers })

// 1. Validación estricta de Origin y Referer
ok(isAllowedRequest(req({})) === true, 'sin Origin ni Referer → permitido')
ok(isAllowedRequest(req({ origin: 'https://helpmiriam.com' })) === true, 'Origin helpmiriam.com → permitido')
ok(isAllowedRequest(req({ origin: 'https://www.helpmiriam.com' })) === true, 'Origin www.helpmiriam.com → permitido')
ok(isAllowedRequest(req({ referer: 'https://helpmiriam.com/gracias' })) === true, 'Referer helpmiriam.com/gracias → permitido')
ok(
  isAllowedRequest(req({ referer: 'https://helpmiriam.com.evil.com/phish' })) === false,
  'Referer prefijado helpmiriam.com.evil.com → denegado'
)
ok(isAllowedRequest(req({ referer: 'not-a-valid-url' })) === false, 'Referer malformado → denegado')
ok(isAllowedRequest(req({ origin: 'https://evil.example' })) === false, 'Origin externo → denegado')

// 2. Origin malo no se salva por Referer bueno
ok(
  isAllowedRequest(req({ origin: 'https://evil.example', referer: 'https://helpmiriam.com/gracias' })) === false,
  'Origin malo + Referer bueno → denegado'
)

// 3. 403 y 405 nunca son cacheables en CDN
const res403 = forbidden(req({ referer: 'https://evil.example/' }))
ok(res403.status === 403, 'forbidden() devuelve 403')
ok(
  (res403.headers.get('netlify-cdn-cache-control') || '').includes('no-store'),
  '403 lleva Netlify-CDN-Cache-Control: no-store'
)
ok(
  !(res403.headers.get('netlify-cdn-cache-control') || '').includes('public'),
  '403 nunca lleva Netlify-CDN-Cache-Control public'
)
ok((res403.headers.get('cache-control') || '').includes('no-store'), '403 lleva Cache-Control: no-store')

const resHandler403 = await handler(req({ referer: 'https://helpmiriam.com.evil.com/' }))
ok(resHandler403.status === 403, 'handler devuelve 403 ante Referer prefijado')
ok(
  (resHandler403.headers.get('netlify-cdn-cache-control') || '').includes('no-store'),
  'handler 403 no es cacheable en CDN'
)

const res405 = await handler(req({}, 'POST'))
ok(res405.status === 405, 'POST devuelve 405')
ok(
  (res405.headers.get('netlify-cdn-cache-control') || '').includes('no-store'),
  '405 no es cacheable en CDN'
)

if (fallos) {
  console.log(`\n❌ ${fallos} fallo(s)`)
  process.exit(1)
}
console.log('\n✅ todo en verde')
