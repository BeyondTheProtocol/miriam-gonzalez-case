<script setup lang="ts">
/**
 * El hígado en 3D, solo (Miriam, 17-dic-2026): el modelo a pantalla casi completa y una línea que dice de cuándo es y qué es cada
 * forma. Sin lentes, tablas ni botones; eso sigue en /lesiones, que usa las mismas mallas. Ningún dato nuevo respecto a /lesiones.
 */
const { locale } = useI18n()
const localePath = useLocalePath()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const titulo = () => copyHerramienta('liver', locale.value)[0]
const descripcion = () => copyHerramienta('liver', locale.value)[1]

useSeoMeta({
  title: titulo, description: descripcion, ogTitle: titulo, ogDescription: descripcion,
  ogType: 'website', twitterCard: 'summary_large_image', twitterTitle: titulo, twitterDescription: descripcion,
})
defineOgImage('Default.takumi', { title: titulo, description: descripcion })

const alt = computed(() => L(
  'Modelo 3D del hígado de Miriam desde su TC del 8 de septiembre de 2026, con los vasos, la vesícula y las lesiones. Se gira con el ratón, el dedo o las flechas.',
  '3D model of Miriam’s liver from her 8 September 2026 CT, with the vessels, the gallbladder and the lesions. Rotate it with the mouse, a finger or the arrow keys.'))
</script>

<template>
  <section class="hig visor" data-tema="oscuro" data-visor="higado" aria-labelledby="higado-titulo">
    <div class="hig__modelo">
      <ClientOnly>
        <HigadoSolo base="/lesiones/higado/" fallback="/lesiones/higado-2026-09-08.webp" :alt="alt" />
        <template #fallback><span class="visor__carga anima-esencial hig__carga" aria-hidden="true" /></template>
      </ClientOnly>
    </div>
    <div class="hig__pie">
      <h1 id="higado-titulo" class="h4-tarjeta">{{ titulo() }}</h1>
      <p>
        {{ L('TC del 8 de septiembre de 2026. Formas opacas: lesiones detectadas por la IA y revisadas por un radiólogo. Esferas translúcidas: las que solo marcó el radiólogo. Lectura informal, sin informe firmado.',
          'CT from 8 September 2026. Solid shapes: lesions detected by AI and reviewed by a radiologist. See-through spheres: those only the radiologist marked. Informal reading, with no signed report.') }}
        <NuxtLink :to="localePath({ name: 'lesiones' })" class="link-inline">{{ L('Medidas y PET', 'Measurements and PET') }}</NuxtLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.hig { display: flex; flex-direction: column; min-height: 34rem; height: calc(100svh - 7rem); border-radius: 0; }
.hig__modelo { position: relative; flex: 1 1 auto; min-height: 0; }
.hig__carga { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
.hig__pie { padding: 0.75rem 1.25rem 1.25rem; font-size: 0.8125rem; line-height: 1.5; text-align: center; }
.hig__pie p { max-width: 46rem; margin: 0.25rem auto 0; text-wrap: pretty; }
</style>
