<script setup lang="ts">
/**
 * El hígado en 3D, solo (Miriam, 17-dic-2026): el modelo a pantalla casi completa y un pie que dice de cuándo es y qué es cada
 * forma. Sin lentes, tablas ni botones; eso sigue en /lesiones, que usa las mismas mallas. Ningún dato nuevo respecto a /lesiones.
 * Si el 3D no carga sale la imagen fija de /lesiones, y el pie cambia con ella: no puede describir unas esferas que no están.
 */
const { locale } = useI18n()
const localePath = useLocalePath()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const titulo = () => copyHerramienta('liver', locale.value)[0]
const descripcion = () => copyHerramienta('liver', locale.value)[1]
const fallo = ref(false)

useSeoMeta({
  title: titulo, description: descripcion, ogTitle: titulo, ogDescription: descripcion,
  ogType: 'website', twitterCard: 'summary_large_image', twitterTitle: titulo, twitterDescription: descripcion,
})
defineOgImage('Default.takumi', { title: titulo, description: descripcion })

const alt = computed(() => L(
  'Hígado de Miriam desde su TC del 8 de septiembre de 2026, con los vasos, la vesícula y las lesiones',
  'Miriam’s liver from her 8 September 2026 CT, with the vessels, the gallbladder and the lesions'))
// el mismo texto que acompaña a esta imagen en /lesiones
const altFija = computed(() => L(
  'Reconstrucción 3D del hígado de Miriam desde su TC del 8 de septiembre de 2026, con los vasos y las lesiones: dos lesiones diana con anillo y la medida del radiólogo (segmento II, 20 mm; segmento IVb, 19 mm) y el resto, lesiones detectadas automáticamente y revisadas por un radiólogo, que las ha confirmado (no constan en el informe oficial firmado)',
  '3D reconstruction of Miriam’s liver from her 8 September 2026 CT, with the vessels and the lesions: two ringed target lesions with the radiologist’s measurement (segment II, 20 mm; segment IVb, 19 mm) and the rest, lesions detected automatically and reviewed by a radiologist, who confirmed them (not in the signed official report)'))
</script>

<template>
  <section class="hig visor" data-tema="oscuro" data-visor="higado" aria-labelledby="higado-titulo">
    <div class="hig__modelo">
      <ClientOnly>
        <HigadoSolo base="/lesiones/higado/" fallback="/lesiones/higado-2026-09-08.webp" :alt="alt" :fallback-alt="altFija" @fallo="fallo = true" />
        <template #fallback><span class="visor__carga anima-esencial hig__carga" aria-hidden="true" /></template>
      </ClientOnly>
    </div>
    <div class="hig__pie">
      <h1 id="higado-titulo" class="h3-seccion">{{ titulo() }}</h1>
      <p>
        <template v-if="fallo">{{ L('TC del 8 de septiembre de 2026. Imagen fija: el 3D no ha podido cargarse en este navegador.', 'CT from 8 September 2026. Still image: the 3D could not load in this browser.') }}</template>
        <template v-else>{{ L('TC del 8 de septiembre de 2026. Bultos crema: lesiones que detectó la IA y revisó un radiólogo. Esferas translúcidas: las que marcó solo el radiólogo; dan sitio y tamaño, no forma. Vasos en azul y violeta; vesícula en verde. Lectura informal, sin informe firmado. Apoyo, no diagnóstico.',
          'CT from 8 September 2026. Cream lumps: lesions detected by AI and reviewed by a radiologist. See-through spheres: those marked only by the radiologist; they show position and size, not shape. Vessels in blue and violet; gallbladder in green. Informal reading, no signed report. A support tool, not a diagnosis.') }}</template>
        {{ ' ' }}<NuxtLink :to="localePath({ name: 'lesiones' })" class="link-inline">{{ L('Medidas y PET', 'Measurements and PET') }}</NuxtLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.hig { display: flex; flex-direction: column; min-height: 34rem; height: calc(100svh - 7rem); border-radius: 0; }
.hig__modelo { position: relative; flex: 1 1 auto; min-height: 0; }
.hig__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
.hig__pie { padding: var(--sp-12) var(--sp-24) var(--sp-24); font-size: var(--texto-xs); line-height: 1.5; text-align: center; }
.hig__pie p { max-width: var(--measure); margin: var(--sp-8) auto 0; text-wrap: pretty; }
/* en vertical, el alto del modelo sale del ancho: sin hueco muerto entre el hígado y el pie */
@media (max-width: 640px) { .hig { height: auto; min-height: 0; } .hig__modelo { flex: none; height: 108vw; } }
</style>
