<script setup lang="ts">
/**
 * Galería de la sala de prensa (5-dic-2026): las fotos de los eventos para que un periodista las coja sin pedirlas. Cada foto lleva su
 * pie, su crédito y su descarga a tamaño completo; arriba, un zip con todas (hecho en cada build por scripts/prensa-salida.ts). Qué fotos y
 * con qué texto: app/utils/prensaFotos.ts, la misma fuente que el zip y que el freno test-prensa-fotos.
 *
 * Rejilla de miniaturas cuadradas: 2 columnas en móvil, 3 desde 768 px y 4 desde 1024. La miniatura es un enlace que abre el original
 * en otra pestaña (verla antes de bajarla); «Descargar» (`link-action`, 44 px) la guarda con `download`. La miniatura es la copia de
 * 1600 px, que NuxtImg recorta y sirve en WebP: el original de 6000 px no se pinta nunca.
 *
 * Medición (Umami, sin cookies): `data-umami-event` en cada enlace, que el propio script cuenta al clic («Ver-foto-prensa»,
 * «Descarga-foto-prensa» y «Descarga-zip-prensa», con la foto en `foto`); nada a mano, como en la tira de prensa de la home.
 *
 * Accesibilidad: cada grupo es una `section` con su H4; la miniatura lleva nombre propio (aria-label con el pie) y la descarga dice lo que
 * se ve («Descargar · medidas · peso») más el pie en un `sr-only` detrás, nunca un aria-label distinto del texto visible (axe
 * label-content-name-mismatch, WCAG 2.5.3). El pie va en un `figcaption` visible y el icono nunca es un glifo. Sin hover propio.
 */
import { bytesZipAprox, CARPETA_FOTOS_PRENSA, FOTOS_PRENSA, GRUPOS_FOTOS_PRENSA, ZIP_FOTOS_PRENSA, formatoBytes, rutaOriginal, rutaWeb, type FotoPrensa } from '~/utils/prensaFotos'

const { locale } = useI18n()
const L = computed(() => (locale.value === 'en' ? 'en' : 'es'))
const idioma = computed(() => (L.value === 'en' ? 'en-US' : 'es-ES'))

const grupos = computed(() =>
  GRUPOS_FOTOS_PRENSA.map((g) => ({ ...g, fotos: FOTOS_PRENSA.filter((f) => f.grupo === g.id) })).filter((g) => g.fotos.length > 0)
)
const tam = (bytes: number) => formatoBytes(bytes, idioma.value)
const px = (n: number) => new Intl.NumberFormat(idioma.value).format(n)
/** « · 6000 × 4000 px · 5,9 MB», detrás de «Descargar» (el espacio va dentro del texto: R11). */
const detalle = (f: FotoPrensa) => ` · ${px(f.ancho)} × ${px(f.alto)} px · ${tam(f.bytes)}`
const rutaZip = `${CARPETA_FOTOS_PRENSA}/${ZIP_FOTOS_PRENSA}`
const pesoZip = computed(() => tam(bytesZipAprox()))
</script>

<template>
  <div class="galeria">
    <a
      :href="rutaZip"
      :download="ZIP_FOTOS_PRENSA"
      class="btn-secondary galeria__zip"
      data-umami-event="Descarga-zip-prensa"
    >
      <Icon name="ph:download-simple" class="w-4 h-4" aria-hidden="true" />
      {{ $t('press.photos_zip', { size: pesoZip }) }}
    </a>

    <section v-for="g in grupos" :key="g.id" class="galeria__grupo" :aria-labelledby="`fotos-${g.id}`">
      <h4 :id="`fotos-${g.id}`" class="h4-tarjeta galeria__titulo">{{ g.titulo[L] }}</h4>
      <p class="etiqueta galeria__meta">{{ g.meta[L] }}</p>
      <ul class="galeria__lista" role="list">
        <li v-for="f in g.fotos" :key="f.id">
          <figure class="galeria__figura">
            <a
              :href="rutaOriginal(f)"
              target="_blank"
              rel="noopener"
              class="galeria__ver"
              :aria-label="$t('press.photo_open_aria', { alt: f.alt[L] })"
              data-umami-event="Ver-foto-prensa"
              :data-umami-event-foto="f.id"
            >
              <NuxtImg
                :src="rutaWeb(f)"
                :alt="f.alt[L]"
                width="600"
                sizes="50vw md:33vw lg:300px"
                format="webp"
                class="galeria__img"
                :style="f.encuadre ? { objectPosition: f.encuadre } : undefined"
                loading="lazy"
              />
            </a>
            <figcaption class="galeria__pie">
              <p class="galeria__alt">{{ f.alt[L] }}</p>
              <p class="galeria__credito">{{ f.credito[L] }}</p>
              <a
                :href="rutaOriginal(f)"
                :download="f.archivo"
                class="link-action galeria__descarga"
                data-umami-event="Descarga-foto-prensa"
                :data-umami-event-foto="f.id"
              >
                <Icon name="ph:download-simple" class="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{{ $t('press.photo_download') }}<span class="galeria__dim">{{ detalle(f) }}</span><span class="sr-only">{{ ', ' + f.alt[L] }}</span></span>
              </a>
            </figcaption>
          </figure>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
/* Sistema v3: solo tokens. El aire entre grupos es el de un capítulo corto; dentro, la rejilla de miniaturas. */
.galeria { display: grid; gap: var(--sp-48); }
.galeria__zip { width: fit-content; }
.galeria__grupo { display: grid; gap: var(--sp-8); }
.galeria__titulo { margin: 0; max-width: var(--measure); }
.galeria__meta { margin: 0; max-width: var(--measure); }
.galeria__lista { list-style: none; margin: var(--sp-16) 0 0; padding: 0; display: grid; gap: var(--sp-24) var(--sp-16); grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (min-width: 768px) { .galeria__lista { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sp-32) var(--sp-24); } }
@media (min-width: 1024px) { .galeria__lista { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--sp-32); } }
.galeria__figura { margin: 0; display: grid; gap: var(--sp-8); }
/* La miniatura: cuadrada, con el radio de tarjeta; el enlace es el bloque entero para que el anillo de foco la rodee. */
.galeria__ver { display: block; border-radius: var(--radius-card); overflow: hidden; }
.galeria__img { display: block; width: 100%; height: auto; aspect-ratio: 1 / 1; object-fit: cover; }
.galeria__pie { display: grid; gap: var(--sp-4); }
.galeria__alt { margin: 0; font: var(--tipo-body-sm); color: var(--texto-1); }
.galeria__credito { margin: 0; font: var(--tipo-body-sm); color: var(--texto-2); }
.galeria__descarga { width: fit-content; }
.galeria__dim { font-weight: 400; color: var(--texto-2); }
</style>
