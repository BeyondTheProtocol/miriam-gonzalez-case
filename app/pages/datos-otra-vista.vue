<script setup lang="ts">
/**
 * /datos/otra-vista — El caso, visto de otra forma (D1).
 * Mueve la vitrina visual (Cielo de analíticas + Cada día desde el diagnóstico)
 * fuera de /datos para mantener la vista clínica centrada en lectura de 60 s.
 * Cero botones coral (.btn-cta): excluida de SALIDA_HERRAMIENTA en navegacion.ts.
 */
import caso from '~/data/caso.json'
import type { Analito, Contexto, Evento, Lang } from '~/utils/datosCaso'

const { locale } = useI18n()
const localePath = useLocalePath()
const lang = computed<Lang>(() => (locale.value === 'en' ? 'en' : 'es'))
const L = (es: string, en: string) => (lang.value === 'en' ? en : es)

const c = caso as any
const hoy = String(c.generado).slice(0, 10)
const hoyMs = msFecha(hoy)
const lineas: any[] = c.lineas ?? []
const em = c.enfermedad_medible ?? {}
const eventos: Evento[] = c.eventos ?? []
const grupos: Record<string, { analitos: Analito[] }> = c.analiticas.grupos
const sistemicas = lineas.filter((l) => /^\d+L$/i.test(l.id))
const fechaDx: string | null = (() => {
  const v = c.ficha?.fecha_diagnostico?.valor
  const s = typeof v === 'string' ? v : v?.es
  return /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') ? s : null
})()

const contexto: Contexto = {
  progresiones: eventos.filter((e) => e.clase === 'progresion' && e.precision === 'dia').map((e) => msFecha(e.desde)),
  bandas: sistemicas.map((l) => {
    const i = rangoParcial(l.inicio); const f = l.fin ? rangoParcial(l.fin) : null
    return i && i[0] <= hoyMs ? { id: l.id, ini: i[0], fin: f ? f[1] : hoyMs } : null
  }).filter((b): b is { id: string; ini: number; fin: number } => !!b),
}

const NOMBRES_CORTOS: [string, string, string][] = [
  ['ca153', 'CA 15-3', 'CA 15-3'],
  ['cea', 'CEA', 'CEA'],
  ['ldh', 'LDH', 'LDH'],
  ['fosfatasa_alcalina', 'Fosfatasa alcalina', 'Alkaline phosphatase'],
  ['got', 'AST (GOT)', 'AST'],
  ['gpt', 'ALT (GPT)', 'ALT'],
  ['ggt', 'GGT', 'GGT'],
  ['bilirrubina_total', 'Bilirrubina total', 'Total bilirubin'],
  ['bilirrubina_directa', 'Bilirrubina directa', 'Direct bilirubin'],
  ['ca125', 'CA 125', 'CA 125'],
  ['ca199', 'CA 19-9', 'CA 19-9'],
  ['ca2729', 'CA 27.29', 'CA 27.29'],
  ['b2m', 'Beta-2-microglobulina', 'Beta-2 microglobulin'],
  ['cga', 'Cromogranina A', 'Chromogranin A'],
  ['nse', 'Enolasa neuronal específica (NSE)', 'Neuron-specific enolase (NSE)'],
  ['hemoglobina', 'Hemoglobina', 'Hemoglobin'],
  ['leucocitos', 'Leucocitos', 'White cells'],
  ['neutrofilos_abs', 'Neutrófilos', 'Neutrophils'],
  ['linfocitos_abs', 'Linfocitos', 'Lymphocytes'],
  ['plaquetas', 'Plaquetas', 'Platelets'],
  ['creatinina', 'Creatinina', 'Creatinine'],
  ['nlr', 'Cociente neutrófilos/linfocitos', 'Neutrophil-to-lymphocyte ratio'],
  ['urea', 'Urea', 'Urea'],
  ['albumina', 'Albúmina', 'Albumin'],
  ['proteinas_totales', 'Proteínas totales', 'Total protein'],
  ['calcio', 'Calcio', 'Calcium'],
  ['fosforo', 'Fósforo', 'Phosphorus'],
  ['sodio', 'Sodio', 'Sodium'],
  ['potasio', 'Potasio', 'Potassium'],
  ['magnesio', 'Magnesio', 'Magnesium'],
  ['pcr', 'Proteína C reactiva', 'C-reactive protein'],
  ['glucosa', 'Glucosa', 'Glucose'],
  ['tsh', 'TSH', 'TSH'],
  ['t4l', 'T4 libre', 'Free T4'],
  ['estradiol', 'Estradiol', 'Estradiol'],
  ['fsh', 'FSH', 'FSH'],
  ['lh', 'LH', 'LH'],
]
const nombresCortos = computed(() => {
  const m: Record<string, string> = {}
  for (const [k, es, en] of NOMBRES_CORTOS) m[k] = L(es, en)
  return m
})

const seoTitle = () => L('El caso, visto de otra forma: cielo de analíticas y días', 'The case, seen another way: lab skyline and days')
const seoDescription = () => L(
  'Cada valor de laboratorio y cada día desde el diagnóstico de Miriam en una vista panorámica. Al tocar un punto se abre esa fecha en El caso en datos.',
  'Every lab value and every day since Miriam’s diagnosis in a panoramic view. Tapping a point opens that date on The case in data.')
useSeoMeta({
  title: seoTitle, description: seoDescription, ogTitle: seoTitle, ogDescription: seoDescription,
  ogType: 'website', twitterCard: 'summary_large_image', twitterTitle: seoTitle, twitterDescription: seoDescription,
})
defineOgImage('Default.takumi', { title: () => L('El caso, visto de otra forma', 'The case, seen another way'), description: seoDescription })

async function irADatosFecha(iso: string) {
  await navigateTo(localePath({ name: 'datos', query: { fecha: iso }, hash: '#s-evo' }))
}
</script>

<template>
  <div class="ov-raiz overflow-x-clip [--measure:58ch]">
    <section class="section-spacing !pt-6 sm:!pt-10" :aria-label="L('El caso, visto de otra forma', 'The case, seen another way')">
      <div class="section-wide">
        <p class="ov-miga">
          <NuxtLink :to="localePath('datos')" class="link-action min-h-[44px]">
            <Icon name="ph:arrow-left" class="w-4 h-4 shrink-0" aria-hidden="true" />
            {{ L('El caso en datos', 'The case in data') }}
          </NuxtLink>
        </p>

        <PageHeader
          variante="pagina"
          :title="L('El caso, visto de otra forma', 'The case, seen another way')"
          :subtitle="L('Los mismos datos de El caso en datos, dibujados para verlos de un golpe. Pulsa un punto o un día para leerlo y saltar a esa fecha.', 'The same data as The case in data, drawn to be seen at a glance. Tap a dot or a day to read it and jump to that date.')"
        >
          <div class="mt-3 flex flex-wrap items-center gap-x-4">
            <ActualizadoEl :fecha="c.actualizado" />
          </div>
        </PageHeader>

        <section id="s-vitrina" class="ov-sec" :aria-label="L('Cielo de analíticas', 'Lab skyline')">
          <DatosCielo :grupos="grupos" :contexto="contexto" :hoy="hoy" :lang="lang" :nombres="nombresCortos" @fecha="irADatosFecha" />
        </section>

        <section v-if="fechaDx" id="s-dias" class="ov-sec" aria-labelledby="h-dias">
          <h2 id="h-dias" class="h2-seccion mb-3">{{ L('Cada día desde el diagnóstico', 'Every day since diagnosis') }}</h2>
          <DatosDias :lineas="lineas" :eventos="eventos" :grupos="grupos" :tacs="(em.recist ?? []).map((r: any) => r.fecha)" :diagnostico="fechaDx" :hoy="hoy" :lang="lang" @fecha="irADatosFecha" />
        </section>

        <section class="ov-cierre" :aria-label="L('Volver o ver en el tiempo', 'Go back or watch over time')">
          <NuxtLink :to="localePath('datos')" class="btn-secondary min-h-[44px] w-full sm:w-auto">
            <Icon name="ph:arrow-left" class="w-4 h-4 shrink-0" aria-hidden="true" />
            {{ L('Volver a El caso en datos', 'Back to The case in data') }}
          </NuxtLink>
          <NuxtLink :to="localePath({ name: 'datos', query: { peli: '1' } })" class="btn-dark min-h-[44px] w-full sm:w-auto">
            <Icon name="ph:play-circle-fill" class="w-4 h-4 shrink-0" aria-hidden="true" />
            {{ L('Ver el caso en el tiempo', 'See the case over time') }}
          </NuxtLink>
        </section>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ov-miga { margin: 0 0 var(--sp-8); }
.ov-sec { padding-top: var(--sp-24); scroll-margin-top: calc(var(--cabecera-alto, 72px) + 12px); }
.ov-cierre { display: flex; flex-wrap: wrap; gap: var(--sp-12); margin-top: var(--sp-32); padding-top: var(--sp-24); border-top: 1px solid var(--trazo-suave); }
</style>
