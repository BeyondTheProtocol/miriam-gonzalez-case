<script setup lang="ts">
/**
 * Hueso con el tratamiento nuevo (29-dic-2026, plan aprobado por Miriam: «lo que sea mejor para que yo y el equipo médico podamos
 * responder cómo está yendo el tratamiento nuevo»). Tres cosas, en el orden en que pesan (comité médico, 29-dic):
 *   1. qué pruebas hay de antes y de después del 7 oct, y si cada par se puede comparar (cabeceras DICOM, verificado);
 *   2. la densidad de cada foco entre los dos TC del mismo equipo, kVp y reconstrucción, frente a su hueso de alrededor;
 *   3. la captación entre PET de equipos distintos, solo como contexto y con su banda ancha.
 * Las 4 lesiones del informe oct→dic van en su bloque de la página. Nada aquí dice respuesta ni progresión: en hueso, que la
 * densidad suba puede ser hueso que se repara (Du 2007, PMID 17592153), el ácido zoledrónico (PMID 17912514) o el flare de las
 * primeras semanas (PMID 41079074).
 */
import { BANDA_PICO, BANDA_RUIDO, UMBRAL_CONSENSO, nombreHueso, PRUEBAS_TRATAMIENTO, parejasFocos, recuentoCaptacion, recuentoDensidad, sentidoDensidad, TRATAMIENTO_NUEVO, type DatosDensidad, type DatosHueso, type DatosHuesoEvo } from '~/utils/hueso'

const props = defineProps<{ d: DatosHueso; dens: DatosDensidad | null; evo: DatosHuesoEvo; antesPet: string | null }>()
const { locale } = useI18n()
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
/** «antes a después» en palabras: la flecha suelta cuenta como icono en el sistema (R6). */
const de = (a: string | number, b: string | number) => L(`${a} a ${b}`, `${a} to ${b}`)
const corta = (f: string) => new Date(f + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(' ', '\u00a0')
const conSigno = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString(locale.value)}`

const PRUEBA: Record<string, [string, string]> = {
  tc: ['TC diagnóstico', 'Diagnostic CT'],
  rm: ['RM de columna', 'Spine MRI'],
  pet: ['PET (captación)', 'PET (uptake)'],
  tcpet: ['TC del PET (densidad)', 'PET’s CT (density)'],
  gamma: ['Gammagrafía ósea', 'Bone scan'],
}
const PAR: Record<string, [string, string]> = {
  medido: ['Mismo equipo y mismos ajustes: medido abajo', 'Same scanner and settings: measured below'],
  lectura: ['Mismo equipo: lo compara el radiólogo en su informe', 'Same scanner: the radiologist compares them in the report'],
  no: ['Cambia el voltaje del TC: la densidad no se compara', 'The CT voltage changes: density is not compared'],
  sin_pareja: ['Sin prueba igual después', 'No matching scan afterwards'],
}

const rec = computed(() => (props.dens ? recuentoDensidad(props.dens) : null))
const lista = computed(() => (props.dens ? props.dens.focos.filter((f) => !f.fuera_de_campo && !f.registro_no_fiable).map((f) => ({ ...f, s: sentidoDensidad(f, props.dens!.banda_hu) })) : []))
const fuera = computed(() => (props.dens ? props.dens.focos.filter((f) => f.fuera_de_campo).length : 0))
const sinReg = computed(() => (props.dens ? props.dens.focos.filter((f) => f.registro_no_fiable) : []))
const SENT: Record<string, [string, string]> = {
  mas: ['más denso que antes frente a su hueso', 'denser than before relative to its bone'],
  igual: ['parecido', 'similar'],
  menos: ['menos denso que antes frente a su hueso', 'less dense than before relative to its bone'],
}
const ultimo = computed(() => props.d.pruebas.map((p) => p.fecha).sort().at(-1)!)
const capt = computed(() => (props.antesPet ? recuentoCaptacion(props.d, props.antesPet, ultimo.value) : null))
const num1 = (v: number) => v.toLocaleString(locale.value, { maximumFractionDigits: 1 })
const num2 = (v: number) => v.toLocaleString(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const ff = computed(() => (props.antesPet ? parejasFocos(props.d, props.evo, props.antesPet, ultimo.value) : null))
const SENTF: Record<string, [string, string]> = {
  baja: ['capta menos, con claridad', 'takes up less, clearly'],
  baja_debil: ['capta menos, medida poco fiable', 'takes up less, unreliable measure'],
  igual: ['sin cambio medible', 'no measurable change'],
  sube: ['capta más, con claridad', 'takes up more, clearly'],
  sube_debil: ['capta más, medida poco fiable', 'takes up more, unreliable measure'],
  discordante: ['las dos medidas no coinciden', 'the two measures disagree'],
}
const SENTC: Record<string, [string, string]> = {
  igual: ['sin cambio medible', 'no measurable change'],
  discordante: ['las dos medidas no coinciden', 'the two measures disagree'],
  nuevo: ['sin foco en la fecha de antes: no se da porcentaje', 'no focus on the earlier date: no percentage given'],
}
const pct1 = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString(locale.value, { maximumFractionDigits: 1 })}`
</script>

<template>
  <section class="ht" aria-labelledby="ht-titulo">
    <h2 id="ht-titulo" class="ht__titulo">{{ L(`Hueso con el tratamiento actual (desde el ${corta(TRATAMIENTO_NUEVO.inicio)})`, `Bone on the current treatment (since ${corta(TRATAMIENTO_NUEVO.inicio)})`) }}</h2>
    <p>{{ L('Qué pruebas hay de antes y de después de empezarlo, cuáles se pueden comparar y qué se ve en las que sí. Es medida sobre la imagen; la lectura clínica es de sus médicos.', 'Which scans exist from before and after it started, which can be compared, and what the comparable ones show. These are measurements on the image; the clinical reading belongs to her doctors.') }}</p>

    <div class="ht__tablabox">
      <table class="ht__tabla">
        <caption class="ht__rotulo">{{ L('Pruebas de hueso de antes y de después', 'Bone scans before and after') }}</caption>
        <thead><tr><th scope="col">{{ L('Prueba', 'Scan') }}</th><th scope="col">{{ L('Antes', 'Before') }}</th><th scope="col">{{ L('Después', 'After') }}</th><th scope="col">{{ L('¿Se comparan?', 'Comparable?') }}</th></tr></thead>
        <tbody>
          <tr v-for="p in PRUEBAS_TRATAMIENTO" :key="p.id">
            <th scope="row">{{ L(...PRUEBA[p.id]!) }}</th>
            <td :data-l="L('Antes', 'Before')">{{ p.antes ? corta(p.antes) : '—' }}</td>
            <td :data-l="L('Después', 'After')">{{ p.despues ? corta(p.despues) : '—' }}</td>
            <td class="ht__par">{{ L(...PAR[p.par]!) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="dens && rec" class="ht__bloque">
      <p class="ht__rotulo">{{ L(`Densidad de cada foco · TC del ${corta(dens.fechas[0])} y del ${corta(dens.fechas[1])}, mismo equipo`, `Density of each focus · CTs of ${corta(dens.fechas[0])} and ${corta(dens.fechas[1])}, same scanner`) }}</p>
      <p v-if="dens.banda_hu != null" class="ht__recuento">
        <b>{{ rec.mas }}</b> {{ L('más densos', 'denser') }} · <b>{{ rec.igual }}</b> {{ L('parecidos', 'similar') }} · <b>{{ rec.menos }}</b> {{ L('menos densos', 'less dense') }}
        <span v-if="fuera"> · {{ L(`${fuera} fuera del campo del TC`, `${fuera} outside the CT’s field`) }}</span>
        <span v-if="sinReg.length"> · {{ L(`${sinReg.length} sin medir porque su hueso no se pudo alinear bien entre pruebas (${[...new Set(sinReg.map((f) => nombreHueso(f.hueso, locale)))].join(', ')})`, `${sinReg.length} not measured because their bone could not be aligned well between scans (${[...new Set(sinReg.map((f) => nombreHueso(f.hueso, locale)))].join(', ')})`) }}</span>
      </p>
      <p v-if="dens.cambio_global_hu != null" class="ht__global">{{ L(`El hueso sin focos también cambia: en la mediana de ${dens.n_huesos_global} huesos, ${conSigno(dens.cambio_global_hu)} HU de un TC a otro. El contraste y la calibración del TC son parecidos en las dos fechas, así que no lo explican. Por eso cada foco se mide frente a su hueso de alrededor.`, `Bone without foci changes too: the median of ${dens.n_huesos_global} bones moves ${conSigno(dens.cambio_global_hu)} HU from one CT to the other. Contrast and CT calibration are similar on both dates, so they don't explain it. That is why each focus is measured against the bone around it.`) }}</p>
      <p class="ht__nota">{{ L(`Cada foco del PET del ${corta(dens.fechas[1])} se mide en la misma zona en los dos TC, frente al hueso de su alrededor del mismo día. «Parecido» es un cambio dentro de ±${dens.banda_hu ?? '—'} HU: lo que cambian, medidas igual, ${dens.n_huesos_banda} zonas del mismo tamaño en hueso sin focos. Es una medida nuestra; no hay una publicada para este protocolo.`, `Each focus on the ${corta(dens.fechas[1])} PET is measured in the same area on both CTs, against the bone around it on the same day. “Similar” means a change within ±${dens.banda_hu ?? '—'} HU: how much ${dens.n_huesos_banda} same-sized areas in bone without foci change when measured the same way. It's our own measure; there is no published one for this protocol.`) }}</p>
      <Aviso tipo="limites" :titulo="L('Densidad y tratamiento', 'Density and treatment')"><p>{{ L('Que un foco se haga más denso puede ser hueso que se repara, pero también lo hacen el ácido zoledrónico y el flare de las primeras semanas de un tratamiento. Y una lesión que sigue activa también puede seguir densa. Por eso se lee junto con la captación y el informe.', 'A focus getting denser can be bone repairing itself, but zoledronic acid and the flare of a treatment’s first weeks do it too. And a lesion that is still active can stay dense. That is why it is read together with uptake and the report.') }}</p></Aviso>
      <details class="ht__como">
        <summary>{{ L('Foco a foco', 'Focus by focus') }}</summary>
        <ul class="ht__lista">
          <li v-for="f in lista" :key="f.num">
            {{ L(`Foco ${f.num}`, `Focus ${f.num}`) }} · {{ nombreHueso(f.hueso, locale) }}: {{ L(`${conSigno(f.rel![0])} a ${conSigno(f.rel![1])} HU frente a su hueso`, `${conSigno(f.rel![0])} to ${conSigno(f.rel![1])} HU vs its bone`) }}<span v-if="f.s"> · {{ L(...SENT[f.s]!) }}</span>
          </li>
        </ul>
      </details>
    </div>

    <div v-if="capt && antesPet" class="ht__bloque">
      <p class="ht__rotulo">{{ L(`Captación de cada hueso · PET del ${corta(antesPet)} y del ${corta(ultimo)}, mismo equipo`, `Uptake of each bone · PETs of ${corta(antesPet)} and ${corta(ultimo)}, same scanner`) }}</p>
      <p class="ht__recuento"><b>{{ capt.baja }}</b> {{ L('huesos captan menos', 'bones take up less') }} · <b>{{ capt.igual }}</b> {{ L('sin cambio medible', 'no measurable change') }} · <b>{{ capt.sube }}</b> {{ L('captan más', 'take up more') }} · <b>{{ capt.discordante }}</b> {{ L('con las dos medidas en desacuerdo', 'where the two measures disagree') }}<template v-if="capt.nuevo"> · <b>{{ capt.nuevo }}</b> {{ L('con foco solo en la fecha de después', 'with a focus only on the later date') }}</template></p>
      <p class="ht__recuento">{{ L(`Focos: ${capt.focos[0]} a ${capt.focos[1]} · volumen que capta: ${capt.ml[0]} a ${capt.ml[1]} ml`, `Foci: ${capt.focos[0]} to ${capt.focos[1]} · volume taking up: ${capt.ml[0]} to ${capt.ml[1]} ml`) }}</p>
      <p class="ht__nota">{{ L(`Huesos con algún foco en una de las dos fechas. Los dos PET son del mismo equipo y se hicieron a la misma hora tras la inyección. Cada hueso se mira con dos medidas: el punto que más capta (SUVmax) y la media del centímetro cúbico que más capta (SUVpico). Cada una tiene su banda de lo que varía de por sí una lesión ósea de una prueba a otra: ${pct1(BANDA_RUIDO.baja)} a ${pct1(BANDA_RUIDO.sube)} % el máximo y ${pct1(BANDA_PICO.baja)} a ${pct1(BANDA_PICO.sube)} % el pico. Si las dos no dicen lo mismo, el hueso cuenta como «en desacuerdo». La banda viene de lesiones sueltas en otro equipo; aquí se aplica al hueso entero.`, `Bones with a focus on either date. Both PETs are from the same scanner and were taken at the same time after injection. Each bone is read with two measures: the hottest point (SUVmax) and the average of the hottest cubic centimetre (SUVpeak). Each has its own band for how much a bone lesion varies by itself from one scan to the next: ${pct1(BANDA_RUIDO.baja)} to ${pct1(BANDA_RUIDO.sube)}% for the maximum and ${pct1(BANDA_PICO.baja)} to ${pct1(BANDA_PICO.sube)}% for the peak. If the two disagree, the bone counts as “disagreeing”. The band comes from single lesions on another scanner; here it is applied to the whole bone.`) }}</p>
      <details class="ht__como">
        <summary>{{ L('Hueso a hueso', 'Bone by bone') }}</summary>
        <ul class="ht__lista">
          <li v-for="x in capt.huesos" :key="x.hueso">{{ nombreHueso(x.hueso, locale) }}: {{ L('máximo', 'max') }} {{ de(num2(x.max[0]), num2(x.max[1])) }}<template v-if="x.pctMax != null"> ({{ pct1(x.pctMax) }} %)</template> · {{ L('pico', 'peak') }} {{ de(num2(x.pico[0]), num2(x.pico[1])) }}<template v-if="x.pctPico != null"> ({{ pct1(x.pctPico) }} %)</template><span v-if="x.sentido !== 'baja' && x.sentido !== 'sube'"> · {{ L(...SENTC[x.sentido]!) }}</span></li>
        </ul>
      </details>
      <template v-if="ff && ff.parejas.length">
        <p class="ht__rotulo ht__rotulo--sub">{{ L('Foco a foco: el mismo sitio del hueso en las dos fechas', 'Focus by focus: the same spot of the bone on both dates') }}</p>
        <Aviso tipo="limites" :titulo="L('Sin validar', 'Not validated')"><p>{{ L('Cambio automático, sin validar. No valora cómo va el tratamiento.', 'Automatic change, not validated. It does not assess how the treatment is going.') }}</p></Aviso>
        <p class="ht__recuento"><b>{{ ff.parejas.length }}</b> {{ L('focos se ven en las dos fechas', 'foci are seen on both dates') }}:</p>
        <ul class="ht__lista ht__lista--recuento">
          <li><b>{{ ff.baja }}</b> {{ L('captan menos, con claridad', 'take up less, clearly') }} · <b>{{ ff.baja_debil }}</b> {{ L('captan menos, medida poco fiable', 'take up less, unreliable measure') }}</li>
          <li><b>{{ ff.igual }}</b> {{ L('sin cambio medible', 'no measurable change') }} · <b>{{ ff.discordante }}</b> {{ L('con las dos medidas en desacuerdo', 'where the two measures disagree') }}</li>
          <li><b>{{ ff.sube }}</b> {{ L('captan más, con claridad', 'take up more, clearly') }} · <b>{{ ff.sube_debil }}</b> {{ L('captan más, medida poco fiable', 'take up more, unreliable measure') }}</li>
        </ul>
        <p class="ht__recuento">{{ L(`${ff.soloAntes} focos del ${corta(antesPet)} (${num1(ff.mlSoloAntes)} ml) quedan por debajo del umbral el ${corta(ultimo)} · ${ff.soloDespues} focos del ${corta(ultimo)} (${num1(ff.mlSoloDespues)} ml) quedaban por debajo el ${corta(antesPet)}`, `${ff.soloAntes} foci from ${corta(antesPet)} (${num1(ff.mlSoloAntes)} ml) fall below the threshold on ${corta(ultimo)} · ${ff.soloDespues} foci from ${corta(ultimo)} (${num1(ff.mlSoloDespues)} ml) were below it on ${corta(antesPet)}`) }}</p>
        <p class="ht__nota">{{ L(`Un foco de una fecha se empareja con el de la otra cuando, con los dos PET superpuestos sobre el mismo hueso, ocupan el mismo sitio. El umbral para contar un foco es SUV ${num2(ff.umbral ?? 0)} en las dos fechas; por debajo de él puede seguir habiendo algo. Cada pareja se mira con el máximo y el pico y la banda de ruido de cada uno, como arriba; esas bandas solo dicen cuánto varía una medida de por sí (son de otro equipo y de SUV corregido por masa magra). «Con claridad» quiere decir que el cambio pasa además un criterio de consenso más ancho: el de QIBA para el máximo (${pct1(UMBRAL_CONSENSO.qiba.baja)} / ${pct1(UMBRAL_CONSENSO.qiba.sube)} %) o el de PERCIST para el pico (±${UMBRAL_CONSENSO.percist.pct} % y ${num2(UMBRAL_CONSENSO.percist.abs)} de cambio). «Medida poco fiable», que sale de la banda de ruido pero no de ese criterio, o que lleva marca: foco de menos de 1 ml, que no llena el centímetro cúbico del pico, u otro foco a menos de 15 mm, así que la pareja podría ser otra. Las dos marcas valen igual para lo que baja que para lo que sube. El hueso entero puede decir otra cosa que sus focos: su máximo de una fecha puede estar en un sitio y el de la otra, en otro.`, `A focus on one date is paired with one on the other when, with both PETs overlaid on the same bone, they occupy the same spot. The threshold for counting a focus is SUV ${num2(ff.umbral ?? 0)} on both dates; below it something may still be there. Each pair is read with the maximum and the peak and each one's noise band, as above; those bands only say how much a measure varies by itself (they come from another scanner and from lean-mass SUV). “Clearly” means the change also passes a wider consensus criterion: QIBA for the maximum (${pct1(UMBRAL_CONSENSO.qiba.baja)} / ${pct1(UMBRAL_CONSENSO.qiba.sube)}%) or PERCIST for the peak (±${UMBRAL_CONSENSO.percist.pct}% and a change of ${num2(UMBRAL_CONSENSO.percist.abs)}). “Unreliable measure” means it leaves the noise band but not that criterion, or carries a flag: a focus under 1 ml, which does not fill the peak’s cubic centimetre, or another focus within 15 mm, so the pair could be a different one. Both flags apply the same to what goes down and to what goes up. The whole bone can say something different from its foci: its maximum on one date can be in one place and on the other date, elsewhere.`) }}</p>
        <details class="ht__como">
          <summary>{{ L('Foco a foco', 'Focus by focus') }}</summary>
          <ul class="ht__lista">
            <li v-for="x in ff.parejas" :key="x.num.join('-')">{{ nombreHueso(x.hueso, locale) }}, n.º {{ de(x.num[0], x.num[1]) }}: {{ L('máximo', 'max') }} {{ de(num2(x.max[0]), num2(x.max[1])) }} ({{ pct1(x.pctMax) }} %) · {{ L('pico', 'peak') }} {{ de(num2(x.pico[0]), num2(x.pico[1])) }} ({{ pct1(x.pctPico) }} %) · {{ de(num1(x.ml[0]), num1(x.ml[1])) }} ml · {{ L(...SENTF[x.sentido]!) }}<template v-if="x.pequeno"> · {{ L('menos de 1 ml', 'under 1 ml') }}</template><template v-if="x.vecino"> · {{ L('otro foco a menos de 15 mm', 'another focus within 15 mm') }}</template></li>
          </ul>
        </details>
      </template>
    </div>
  </section>
</template>

<style scoped>
.ht { display: grid; gap: var(--sp-8); padding: var(--sp-12) var(--sp-16); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); font-size: var(--texto-sm); line-height: 1.5; }
.ht p { margin: 0; max-width: 44rem; }
.ht__titulo { margin: 0; font: 600 var(--texto-md, 1.125rem) / 1.3 var(--font-body); }
.ht .ht__rotulo, .ht__tabla caption { font: 600 var(--texto-sm) / 1.3 var(--font-body); text-align: left; padding-bottom: var(--sp-4); }
.ht__bloque { display: grid; gap: var(--sp-8); padding-top: var(--sp-8); border-top: 1px solid var(--trazo-interactivo); }
.ht .ht__recuento, .ht .ht__global { font-variant-numeric: tabular-nums; }
.ht .ht__nota, .ht__como { font-size: var(--texto-xs); }
.ht__como summary { display: inline-flex; align-items: center; min-height: var(--control-min); cursor: pointer; text-decoration: underline; text-underline-offset: 0.25em; }
.ht__como summary:focus-visible { outline: 2px solid var(--anillo-foco); outline-offset: 2px; }
.ht__rotulo--sub { margin-top: var(--sp-16); }
.ht__lista { margin: 0; padding-left: var(--sp-16); font-variant-numeric: tabular-nums; }
.ht__tablabox { overflow-x: auto; }
.ht__tabla { width: 100%; border-collapse: collapse; font-size: var(--texto-xs); }
.ht__tabla th, .ht__tabla td { padding: var(--sp-4) var(--sp-8); border-bottom: 1px solid var(--trazo-interactivo); text-align: left; vertical-align: top; }
.ht__tabla td:not(.ht__par) { white-space: nowrap; }
@media (max-width: 40rem) {
  .ht__tabla thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ht__tabla tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--sp-8) 0; border-bottom: 1px solid var(--trazo-interactivo); }
  .ht__tabla th, .ht__tabla td { border: 0; padding: var(--sp-4) 0; }
  .ht__tabla tbody th, .ht__tabla .ht__par { grid-column: 1 / -1; }
  .ht__tabla td[data-l]::before { content: attr(data-l) " "; display: block; opacity: 0.8; }
}
</style>
