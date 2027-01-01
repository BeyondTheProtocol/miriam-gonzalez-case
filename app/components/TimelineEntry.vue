<template>
  <li :id="anchor ? 'lo-ultimo' : entry.anchor" class="relative pl-8 pb-9 last:pb-0 group scroll-mt-24">
    <!-- Dot · color por categoría (clinical/molecular/network); el más reciente
         destacado late en coral. `echo` = doble pulso de saludo al aterrizar
         desde "Lo último" del hero. -->
    <div
      class="tl-dot absolute left-0 top-1.5 w-[22px] h-[22px] rounded-full flex items-center justify-center transition-transform duration-200 group-hover:scale-110"
      :class="{ 'tl-dot-live': live, 'tl-dot-echo': echo }"
      :style="dotStyle"
    >
      <div class="w-2 h-2 rounded-full transition-colors" :style="innerStyle" />
    </div>

    <!-- Content -->
    <div>
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <time class="font-mono uppercase text-2xs tracking-[0.12em] text-tinta">
          {{ entry.date }}
        </time>
        <template v-if="entry.tag">
          <span class="tl-sep" aria-hidden="true">·</span>
          <span
            class="font-mono uppercase text-2xs tracking-[0.12em] font-semibold"
            :style="{ color: colorEtiqueta }"
          >
            {{ entry.tag }}
          </span>
        </template>
        <span
          v-if="live"
          class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-2xs font-semibold uppercase tracking-[0.08em]"
          style="background: rgba(255,107,71,0.12); color: #c2452a"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-coral" aria-hidden="true" />
          {{ $t('timeline.latest_badge') }}
        </span>
      </div>
      <h3 class="font-display font-semibold text-berenjena mt-1 mb-1.5 text-base">
        {{ entry.title }}
      </h3>
      <!-- T3-LOTE2 (A22): el hito a 16 px desde `lg` (15 antes; el móvil no cambia) y con la medida (68ch), no a los 94 a 101 caracteres de antes.
           T3-BARRIDO: 68ch dejaba hasta 90 caracteres por línea en español y 93 en inglés (Hanken a 16 px). `[--measure:58ch]` sustituye el token SOLO en este
           elemento (interino: el token global `--measure: 58ch` mueve la medida de /celula-a-celula, que es del PR #290, y se firma después). -->
      <p class="text-sm lg:text-base text-tinta leading-relaxed lg:leading-relaxed measure [--measure:58ch]">
        {{ entry.description }}
      </p>
      <!-- Vídeo del hito (`video:` en timeline.yml; hoy, el explicativo del ADC en el del 7-oct). Su título es un h4 porque el
           del hito es un h3. Lleva su transcripción en un plegable y, en inglés, el aviso de que está narrado en español. -->
      <VideoCaso v-if="video" :video="video" nivel="h4" class="mt-4 max-w-2xl" />
      <!-- aspect-[4/3] reserva el espacio antes de cargar (evita CLS); la imagen
           actual ya es 4:3 (1100×825) → se ve idéntica, object-cover encuadra. -->
      <NuxtImg v-if="entry.image" :src="entry.image" :alt="entry.imageAlt || ''"
        width="384" height="288" sizes="100vw sm:384px" format="webp"
        class="mt-4 rounded-card w-full max-w-sm aspect-[4/3] object-cover" loading="lazy" decoding="async" />
      <component :is="esInterno ? NuxtLink : 'a'" v-if="entry.link"
        v-bind="esInterno ? { to: entry.link } : { href: entry.link, target: '_blank', rel: 'noopener' }"
        class="tl-link mt-3 inline-flex items-center gap-1.5 rounded-lg py-1.5 pr-2 lg:min-h-control text-xs font-medium text-miriam transition-colors">
        <Icon :name="esInterno ? 'ph:arrow-right-bold' : 'ph:arrow-up-right-bold'"
          :class="esInterno ? 'w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5' : 'w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5'"
          aria-hidden="true" />
        {{ entry.linkLabel || $t('timeline.read_more') }}<span v-if="!esInterno" class="sr-only"> {{ $t('a11y.new_tab') }}</span>
      </component>
    </div>
  </li>
</template>

<script setup lang="ts">
import { NuxtLink } from '#components'

const props = defineProps<{
  // `anchor` = es el hito más reciente: lleva el id="lo-ultimo" al que apuntan el hero y
  // la barra global, esté o no destacado. `live` (píldora y punto coral) sí depende de
  // `highlight`. Iban juntos y el ancla desaparecía con cada entrada no destacada.
  anchor?: boolean
  live?: boolean
  echo?: boolean
  entry: {
    date: string
    tag?: string
    title: string
    description: string
    highlight?: boolean
    link?: string
    linkLabel?: string
    image?: string
    imageAlt?: string
    video?: string
    anchor?: string
  }
}>()

// Enlace interno (p. ej. /datos, /en/data, /celula-a-celula): navega en la misma pestaña sin icono externo.
const esInterno = computed(() => !!props.entry.link && props.entry.link.startsWith('/') && !props.entry.link.startsWith('//'))

// El vídeo del hito, por su clave (utils/videos.ts). Una clave desconocida no pinta nada.
const video = computed(() => videoPorId(props.entry.video))

const meta = computed(() => CATEGORY_META[categoryForTag(props.entry.tag)])
// El acento de «red» es el coral, que como texto sobre crema da 2,6:1 (lote 2, A22): la etiqueta va en --texto-1 y el color de la categoría lo lleva el punto del raíl.
const colorEtiqueta = computed(() => (categoryForTag(props.entry.tag) === 'network' ? 'var(--texto-1)' : meta.value.accent))

// El dot: vivo → coral; destacado → relleno suave + aro de su categoría;
// normal → crema con aro tenue. El interior lleva el acento de la categoría.
const dotStyle = computed(() => {
  if (props.live) return 'background:#faf6f0;border:2px solid #ff6b47'
  if (props.entry.highlight) return `background:${meta.value.soft};border:2px solid ${meta.value.accent}`
  return `background:#faf6f0;border:2px solid ${meta.value.ring}`
})
const innerStyle = computed(() => {
  if (props.live) return 'background:#ff6b47'
  if (props.entry.highlight) return `background:${meta.value.accent}`
  return `background:${meta.value.ring}`
})
</script>

<style scoped>
/* MOAT del color de página: el raíl se CORTA limpio al llegar al nodo (un hueco de
   3px arriba y abajo) en vez de atravesarlo sucio. El disco de fondo del dot ya tapa
   la línea hasta el aro; este anillo la tapa 3px MÁS ALLÁ del aro → hueco visible.
   (Pedido de Miriam: «la línea la atraviesa sucia».) */
.tl-dot {
  box-shadow: 0 0 0 3px var(--color-bg);
}
/* «Vivo»: 3 latidos al entrar y calma (nada late para siempre). El moat se conserva
   como primera sombra para que el hueco del raíl no desaparezca durante el pulso. */
.tl-dot-live {
  animation: tl-pulse 2s ease-in-out 3;
}
@keyframes tl-pulse {
  0%, 100% { box-shadow: 0 0 0 3px var(--color-bg), 0 0 0 0 rgb(var(--color-cta-rgb) / 0.35); }
  50% { box-shadow: 0 0 0 3px var(--color-bg), 0 0 0 6px rgb(var(--color-cta-rgb) / 0); }
}
/* Eco de llegada: doble pulso más amplio, una sola vez, y vuelve a la calma. */
.tl-dot-echo {
  animation: tl-echo 1.2s ease-in-out 2;
}
@keyframes tl-echo {
  0%, 100% { box-shadow: 0 0 0 3px var(--color-bg), 0 0 0 0 rgb(var(--color-cta-rgb) / 0.5); }
  50% { box-shadow: 0 0 0 3px var(--color-bg), 0 0 0 14px rgb(var(--color-cta-rgb) / 0); }
}
/* Separador «·» entre la fecha y la etiqueta (decorativo): `--texto-3` en lugar de `text-tinta/40` (2,19:1); el rol mide 4,9:1. */
.tl-sep { color: var(--texto-3); }
/* Afordancia del enlace: leve realce de fondo al pasar/enfocar (toque cómodo). */
/* Por debajo de `lg` el enlace mide 28 px (desde `lg`, 44 reales con `min-h-control`). Zona pulsable de 44: un ::after invisible de 8 px arriba y abajo. No mueve
   nada (con 44 px visibles, cada hito con enlace crecía 16 px); R10 cuenta la zona y no solo el dibujo. */
@media (max-width: 1023.98px) {
  .tl-link { position: relative; }
  .tl-link::after { content: ''; position: absolute; inset: -8px 0; }
}
.tl-link:hover,
.tl-link:focus-visible {
  color: var(--color-text);
  background: rgb(var(--color-miriam-rgb) / 0.08);
  outline: none;
}
.tl-link:focus-visible {
  outline: 2px solid var(--color-cta);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .tl-dot-live { animation: none; }
  .tl-dot-echo { animation: none; }
  .tl-dot { transition: none; }
}
</style>
