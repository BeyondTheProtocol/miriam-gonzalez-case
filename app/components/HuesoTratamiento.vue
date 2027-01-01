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
const cortaAnio = (f: string) => new Date(f + 'T12:00:00Z').toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/ /g, '\u00a0')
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
  baja: ['capta menos, pasa QIBA o PERCIST', 'takes up less, passes QIBA or PERCIST'],
  baja_debil: ['capta menos, medida poco fiable', 'takes up less, unreliable measure'],
  igual: ['sin cambio medible', 'no measurable change'],
  sube: ['capta más, pasa QIBA o PERCIST', 'takes up more, passes QIBA or PERCIST'],
  sube_debil: ['capta más, medida poco fiable', 'takes up more, unreliable measure'],
  discordante: ['las dos medidas no coinciden', 'the two measures disagree'],
}
const SENTC: Record<string, [string, string]> = {
  igual: ['sin cambio medible', 'no measurable change'],
  discordante: ['las dos medidas no coinciden', 'the two measures disagree'],
  nuevo: ['sin foco listado en la fecha anterior: no se da porcentaje', 'no focus listed on the previous date: no percentage given'],
}
const pct1 = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString(locale.value, { maximumFractionDigits: 1 })}`
</script>

<template>
  <section class="ht" aria-labelledby="ht-titulo">
    <h2 id="ht-titulo" class="ht__titulo h3-seccion">{{ L(`Hueso con el tratamiento actual (desde el ${cortaAnio(TRATAMIENTO_NUEVO.inicio)})`, `Bone on the current treatment (since ${cortaAnio(TRATAMIENTO_NUEVO.inicio)})`) }}</h2>
    <p>{{ L('Qué pruebas hay de antes y de después de empezarlo, cuáles se pueden comparar y qué se ve en las que sí. Son medidas sobre la imagen; la lectura clínica es de sus médicos.', 'Which scans exist from before and after it started, which can be compared, and what the comparable ones show. These are measurements on the image; the clinical reading belongs to her doctors.') }}</p>
    <Aviso tipo="limites" :titulo="L('Sin validar', 'Not validated')"><p>{{ L('Todo lo de esta sección lo calcula un programa sobre las imágenes. No valora cómo va el tratamiento.', 'Everything in this section is computed by a program from the images. It does not assess how the treatment is going.') }}</p></Aviso>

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
      <h3 class="ht__rotulo h4-tarjeta">{{ L(`Densidad de cada foco · TC del ${corta(dens.fechas[0])} y del ${corta(dens.fechas[1])}, mismo equipo`, `Density of each focus · CTs of ${corta(dens.fechas[0])} and ${corta(dens.fechas[1])}, same scanner`) }}</h3>
      <p v-if="dens.banda_hu != null" class="ht__recuento">
        <b>{{ rec.mas }}</b> {{ L('más densos', 'denser') }} · <b>{{ rec.igual }}</b> {{ L('parecidos', 'similar') }} · <b>{{ rec.menos }}</b> {{ L('menos densos', 'less dense') }}
      </p>
      <p v-if="dens.banda_hu != null && (fuera || sinReg.length)" class="ht__recuento">{{ L('No medidos:', 'Not measured:') }}
        <span v-if="fuera">{{ L(`${fuera} fuera del campo del TC`, `${fuera} outside the CT’s field`) }}</span>
        <span v-if="sinReg.length"><template v-if="fuera"> · </template>{{ L(`${sinReg.length} porque su hueso no se pudo alinear bien entre pruebas (${[...new Set(sinReg.map((f) => nombreHueso(f.hueso, locale)))].join(', ')})`, `${sinReg.length} because their bone could not be aligned well between scans (${[...new Set(sinReg.map((f) => nombreHueso(f.hueso, locale)))].join(', ')})`) }}</span>
      </p>
      <p v-if="dens.cambio_global_hu != null" class="ht__global">{{ L(`El hueso sin focos también cambia: la mediana de ${dens.n_huesos_global} huesos cambia ${conSigno(dens.cambio_global_hu)} HU de un TC a otro. El contraste y la calibración del TC son parecidos en las dos fechas, así que no lo explican. Por eso cada foco se mide frente a su hueso de alrededor.`, `Bone without foci changes too: the median of ${dens.n_huesos_global} bones moves ${conSigno(dens.cambio_global_hu)} HU from one CT to the other. Contrast and CT calibration are similar on both dates, so they don't explain it. That is why each focus is measured against the bone around it.`) }}</p>
      <p v-if="dens.banda_hu != null" class="ht__nota">{{ L(`«Parecido» es un cambio dentro de ±${dens.banda_hu} HU.`, `“Similar” means a change within ±${dens.banda_hu} HU.`) }}</p>
      <details class="notes-disclosure"><summary>{{ L('Cómo se mide', 'How it is measured') }}</summary><p class="ht__nota">{{ L(`Cada foco del PET del ${corta(dens.fechas[1])} se mide en la misma zona en los dos TC, frente al hueso de su alrededor del mismo día. «Parecido» es un cambio dentro de ±${dens.banda_hu ?? '—'} HU. Es lo que cambian ${dens.n_huesos_banda} zonas del mismo tamaño en hueso sin focos, medidas de la misma forma. Es una medida nuestra; no hay una publicada para este protocolo.`, `Each focus on the ${corta(dens.fechas[1])} PET is measured in the same area on both CTs, against the bone around it on the same day. “Similar” means a change within ±${dens.banda_hu ?? '—'} HU: how much ${dens.n_huesos_banda} same-sized areas in bone without foci change when measured the same way. It's our own measure; there is no published one for this protocol.`) }}</p></details>
      <Aviso tipo="limites" :titulo="L('Densidad y tratamiento', 'Density and treatment')"><p>{{ L('Un foco puede hacerse más denso porque el hueso se repara, pero también por el ácido zoledrónico o por el flare de las primeras semanas de tratamiento. Y una lesión que sigue activa puede seguir densa. Por eso se lee junto con la captación y el informe.', 'A focus getting denser can be bone repairing itself, but zoledronic acid and the flare of a treatment’s first weeks do it too. And a lesion that is still active can stay dense. That is why it is read together with uptake and the report.') }}</p></Aviso>
      <details class="notes-disclosure">
        <summary>{{ L('Lista de focos', 'List of foci') }}</summary>
        <ul class="ht__lista">
          <li v-for="f in lista" :key="f.num">
            {{ L(`Foco ${f.num}`, `Focus ${f.num}`) }} · {{ nombreHueso(f.hueso, locale) }}: {{ L(`${conSigno(f.rel![0])} a ${conSigno(f.rel![1])} HU frente a su hueso`, `${conSigno(f.rel![0])} to ${conSigno(f.rel![1])} HU vs its bone`) }}<span v-if="f.s"> · {{ L(...SENT[f.s]!) }}</span>
          </li>
        </ul>
      </details>
    </div>

    <div v-if="capt && antesPet" class="ht__bloque">
      <h3 class="ht__rotulo h4-tarjeta">{{ L(`Captación de cada hueso · PET del ${corta(antesPet)} y del ${corta(ultimo)}, mismo equipo`, `Uptake of each bone · PETs of ${corta(antesPet)} and ${corta(ultimo)}, same scanner`) }}</h3>
      <p class="ht__recuento"><b>{{ capt.baja }}</b> {{ L('huesos captan menos', 'bones take up less') }} · <b>{{ capt.igual }}</b> {{ L('sin cambio medible', 'no measurable change') }} · <b>{{ capt.sube }}</b> {{ L('captan más', 'take up more') }} · <b>{{ capt.discordante }}</b> {{ L('en los que las dos medidas no coinciden', 'where the two measures disagree') }}<template v-if="capt.nuevo"> · <b>{{ capt.nuevo }}</b> {{ L('sin foco listado en la fecha anterior', 'with no focus listed on the previous date') }}</template></p>
      <p class="ht__nota">{{ L(`Banda de ruido: ${pct1(BANDA_RUIDO.baja)} a ${pct1(BANDA_RUIDO.sube)} % el máximo y ${pct1(BANDA_PICO.baja)} a ${pct1(BANDA_PICO.sube)} % el pico.`, `Noise band: ${pct1(BANDA_RUIDO.baja)} to ${pct1(BANDA_RUIDO.sube)}% for the maximum and ${pct1(BANDA_PICO.baja)} to ${pct1(BANDA_PICO.sube)}% for the peak.`) }}</p>
      <details class="notes-disclosure"><summary>{{ L('Cómo se mide', 'How it is measured') }}</summary><p class="ht__nota">{{ L(`Huesos con algún foco en una de las dos fechas. Los dos PET son del mismo equipo y se hicieron el mismo tiempo después de la inyección. Cada hueso se mira con dos medidas: el punto que más capta (SUVmax) y la media del centímetro cúbico que más capta (SUVpico). Cada una tiene su banda de lo que varía de por sí una lesión ósea de una prueba a otra: ${pct1(BANDA_RUIDO.baja)} a ${pct1(BANDA_RUIDO.sube)} % el máximo y ${pct1(BANDA_PICO.baja)} a ${pct1(BANDA_PICO.sube)} % el pico. Si las dos no dicen lo mismo, el hueso cuenta como «las dos medidas no coinciden». La banda viene de lesiones sueltas en otro equipo; aquí se aplica al hueso entero.`, `Bones with a focus on either date. Both PETs are from the same scanner and were taken the same time after injection. Each bone is read with two measures: the hottest point (SUVmax) and the average of the hottest cubic centimetre (SUVpeak). Each has its own band for how much a bone lesion varies by itself from one scan to the next: ${pct1(BANDA_RUIDO.baja)} to ${pct1(BANDA_RUIDO.sube)}% for the maximum and ${pct1(BANDA_PICO.baja)} to ${pct1(BANDA_PICO.sube)}% for the peak. If the two disagree, the bone counts as “disagreeing”. The band comes from single lesions on another scanner; here it is applied to the whole bone.`) }}</p></details>
      <details class="notes-disclosure">
        <summary>{{ L('Hueso a hueso', 'Bone by bone') }}</summary>
        <ul class="ht__lista">
          <li v-for="x in capt.huesos" :key="x.hueso">{{ nombreHueso(x.hueso, locale) }}: {{ L('máximo', 'max') }} {{ de(num2(x.max[0]), num2(x.max[1])) }}<template v-if="x.pctMax != null"> ({{ pct1(x.pctMax) }} %)</template> · {{ L('pico', 'peak') }} {{ de(num2(x.pico[0]), num2(x.pico[1])) }}<template v-if="x.pctPico != null"> ({{ pct1(x.pctPico) }} %)</template><span v-if="x.sentido !== 'baja' && x.sentido !== 'sube'"> · {{ L(...SENTC[x.sentido]!) }}</span></li>
        </ul>
      </details>
      <template v-if="ff && ff.parejas.length">
        <h4 class="ht__rotulo ht__rotulo--sub">{{ L('Foco a foco: el mismo sitio del hueso en las dos fechas', 'Focus by focus: the same spot of the bone on both dates') }}</h4>
        <p class="ht__recuento"><b>{{ ff.parejas.length }}</b> {{ L('focos se ven en las dos fechas', 'foci are seen on both dates') }}:</p>
        <table class="ht__tabla ht__tabla--ff">
          <caption class="ht__oculto">{{ L('Focos por sentido del cambio y fiabilidad de la medida', 'Foci by direction of change and reliability of the measure') }}</caption>
          <thead><tr><td></td><th scope="col">{{ L('Pasa QIBA o PERCIST', 'Passes QIBA or PERCIST') }}</th><th scope="col">{{ L('Medida poco fiable', 'Unreliable measure') }}</th></tr></thead>
          <tbody>
            <tr><th scope="row">{{ L('Captan menos', 'Take up less') }}</th><td>{{ ff.baja }}</td><td>{{ ff.baja_debil }}</td></tr>
            <tr><th scope="row">{{ L('Sin cambio medible', 'No measurable change') }}</th><td colspan="2" class="ht__centro">{{ ff.igual }}</td></tr>
            <tr><th scope="row">{{ L('Captan más', 'Take up more') }}</th><td>{{ ff.sube }}</td><td>{{ ff.sube_debil }}</td></tr>
          </tbody>
        </table>
        <p v-if="ff.discordante" class="ht__recuento"><b>{{ ff.discordante }}</b> {{ L('en los que las dos medidas no coinciden', 'where the two measures disagree') }}</p>
        <p class="ht__recuento">{{ L(`Sin pareja en la otra fecha: ${ff.soloAntes} focos del ${corta(antesPet)} (${num1(ff.mlSoloAntes)} ml) y ${ff.soloDespues} del ${corta(ultimo)} (${num1(ff.mlSoloDespues)} ml).`, `No pair on the other date: ${ff.soloAntes} foci from ${corta(antesPet)} (${num1(ff.mlSoloAntes)} ml) and ${ff.soloDespues} from ${corta(ultimo)} (${num1(ff.mlSoloDespues)} ml).`) }}<template v-if="ff.enHuella">{{ L(` Otros ${ff.enHuella} del ${corta(ultimo)} (${num1(ff.mlEnHuella)} ml) caen dentro de la huella (una esfera del mismo volumen) de un foco del ${corta(antesPet)}; si ese foco tiene pareja, la pareja lleva la marca.`, ` Another ${ff.enHuella} from ${corta(ultimo)} (${num1(ff.mlEnHuella)} ml) fall inside the footprint (a sphere of the same volume) of a focus from ${corta(antesPet)}; if that focus has a pair, the pair carries the flag.`) }}</template></p>
        <p v-if="ff.sinAlinear[0] + ff.sinAlinear[1] + ff.sinPista[0] + ff.sinPista[1]" class="ht__recuento">{{ L(`Sin seguir entre fechas: ${ff.sinAlinear[0] + ff.sinPista[0]} focos del ${corta(antesPet)} (${num1(ff.mlSinSeguir[0])} ml) y ${ff.sinAlinear[1] + ff.sinPista[1]} del ${corta(ultimo)} (${num1(ff.mlSinSeguir[1])} ml), porque su hueso no se pudo alinear bien entre pruebas o el foco no tiene seguimiento (${ff.huesosSinSeguir.map((h) => nombreHueso(h, locale)).join(', ')}).`, `Not followed between dates: ${ff.sinAlinear[0] + ff.sinPista[0]} foci from ${corta(antesPet)} (${num1(ff.mlSinSeguir[0])} ml) and ${ff.sinAlinear[1] + ff.sinPista[1]} from ${corta(ultimo)} (${num1(ff.mlSinSeguir[1])} ml), because their bone could not be aligned well between scans or the focus has no track (${ff.huesosSinSeguir.map((h) => nombreHueso(h, locale)).join(', ')}).`) }}</p>
        <p class="ht__nota">{{ L(`Umbral común para emparejar: SUV ${num2(ff.umbral ?? 0)}. Los ml de cada fecha usan el umbral de ese día y no se comparan entre fechas.`, `Common threshold for pairing: SUV ${num2(ff.umbral ?? 0)}. Each date’s ml use that day’s threshold and are not compared between dates.`) }}</p>
        <details class="notes-disclosure"><summary>{{ L('Cómo se mide', 'How it is measured') }}</summary><p class="ht__nota">{{ L(`Un foco de una fecha se empareja con el de la otra cuando, con los dos PET superpuestos sobre el mismo hueso, ocupan el mismo sitio. Para emparejar se usa un umbral común, SUV ${num2(ff.umbral ?? 0)} en las dos fechas; por debajo de él puede seguir habiendo algo. Los focos de la tabla de cada fecha, su número y sus ml salen en cambio del umbral de ese día, que no es el mismo en las dos: por eso los ml no se comparan entre fechas, y qué entra como foco puede cambiar de una fecha a otra. El SUVmax y el SUVpico de cada foco no dependen del umbral. Cada pareja se mira con el máximo y el pico, cada uno con su banda de ruido, como arriba. Esas bandas solo dicen cuánto varía una medida de por sí (son de otro equipo; la del pico es de SUV corregido por masa magra). «Pasa QIBA o PERCIST» quiere decir que el cambio pasa además un criterio de consenso más ancho: el de QIBA para el máximo (${pct1(UMBRAL_CONSENSO.qiba.baja)} / ${pct1(UMBRAL_CONSENSO.qiba.sube)} %) o el de PERCIST para el pico (±${UMBRAL_CONSENSO.percist.pct} % y ${num2(UMBRAL_CONSENSO.percist.abs)} de cambio). PERCIST lo define en SUL pico (masa magra) para la lesión más intensa de cada prueba; aquí se toma prestado para el SUV de cada foco y solo separa lo que sale con margen de lo que no. «Medida poco fiable» quiere decir que sale de la banda de ruido pero no de ese criterio, o que lleva una marca: un foco de menos de 1 ml (no llena el centímetro cúbico del pico), otro foco a menos de 15 mm (la pareja podría ser otra) o un foco de después dentro de la huella del de antes (el foco se ha partido y la pareja es solo un trozo). Las marcas valen igual para lo que baja que para lo que sube. El hueso entero y sus focos pueden no coincidir: el máximo del hueso puede caer en un sitio en una fecha y en otro sitio en la otra.`, `A focus on one date is paired with one on the other when, with both PETs overlaid on the same bone, they occupy the same spot. Pairing uses a common threshold, SUV ${num2(ff.umbral ?? 0)} on both dates; below it something may still be there. The foci in each date’s table, their number and their ml come instead from that day’s threshold, which is not the same on both dates: so the ml are not compared between dates, and what counts as a focus can change from one date to the other. Each focus’s SUVmax and SUVpeak do not depend on the threshold. Each pair is read with the maximum and the peak and each one's noise band, as above; those bands only say how much a measure varies by itself (they come from another scanner; the peak’s is lean-mass SUV). “Passes QIBA or PERCIST” means the change also passes a wider consensus criterion: QIBA for the maximum (${pct1(UMBRAL_CONSENSO.qiba.baja)} / ${pct1(UMBRAL_CONSENSO.qiba.sube)}%) or PERCIST for the peak (±${UMBRAL_CONSENSO.percist.pct}% and a change of ${num2(UMBRAL_CONSENSO.percist.abs)}). PERCIST defines it on SUL peak (lean mass) for the most intense lesion of each scan; here it is borrowed for each focus’s SUV and only separates what changes with a margin from what does not. “Unreliable measure” means it leaves the noise band but not that criterion, or carries a flag: a focus under 1 ml (it does not fill the peak’s cubic centimetre), another focus within 15 mm (the pair could be a different one) or a later focus inside the earlier one’s footprint (the focus has split and the pair is only one piece). The flags apply the same to what goes down and to what goes up. The whole bone can say something different from its foci: its maximum on one date can be in one place and on the other date, elsewhere.`) }}</p></details>
        <details class="notes-disclosure">
          <summary>{{ L('Lista de parejas', 'List of pairs') }}</summary>
          <ul class="ht__lista">
            <li v-for="x in ff.parejas" :key="x.num.join('-')">{{ nombreHueso(x.hueso, locale) }}, n.º {{ de(x.num[0], x.num[1]) }}: {{ L('máximo', 'max') }} {{ de(num2(x.max[0]), num2(x.max[1])) }} ({{ pct1(x.pctMax) }} %) · {{ L('pico', 'peak') }} {{ de(num2(x.pico[0]), num2(x.pico[1])) }} ({{ pct1(x.pctPico) }} %) · {{ L(...SENTF[x.sentido]!) }}<template v-if="x.pequeno"> · {{ L('menos de 1 ml', 'under 1 ml') }}</template><template v-if="x.vecino"> · {{ L('otro foco a menos de 15 mm', 'another focus within 15 mm') }}</template><template v-if="x.partido"> · {{ L('otro foco de después dentro de su huella', 'another later focus inside its footprint') }}</template><template v-if="x.concentrada"> · {{ L('captación concentrada en un punto', 'uptake concentrated in one spot') }}</template></li>
          </ul>
        </details>
      </template>
    </div>
  </section>
</template>

<style scoped>
.ht { display: grid; gap: var(--sp-8); padding: var(--sp-12) var(--sp-16); border: 1px solid var(--trazo-interactivo); border-radius: var(--radius-btn); font-size: var(--texto-sm); line-height: 1.5; }
.ht p { margin: 0; max-width: 44rem; }
.ht__titulo, .ht .ht__rotulo { margin: 0; }
.ht__tabla caption, .ht .ht__rotulo--sub { font: 600 var(--texto-sm) / 1.3 var(--font-body); text-align: left; padding-bottom: var(--sp-4); }
.ht__bloque { display: grid; gap: var(--sp-8); padding-top: var(--sp-8); border-top: 1px solid var(--trazo-interactivo); }
.ht .ht__recuento, .ht .ht__global { font-variant-numeric: tabular-nums; }
.ht .ht__nota { font-size: var(--texto-xs); }
.ht__rotulo--sub { margin-top: var(--sp-16); }
.ht__lista { margin: 0; padding-left: var(--sp-16); font-variant-numeric: tabular-nums; }
.ht__tablabox { overflow-x: auto; }
.ht__tabla { width: 100%; border-collapse: collapse; font-size: var(--texto-xs); }
.ht__tabla th, .ht__tabla td { padding: var(--sp-4) var(--sp-8); border-bottom: 1px solid var(--trazo-interactivo); text-align: left; vertical-align: top; }
.ht__tabla td:not(.ht__par) { white-space: nowrap; }
.ht__tabla tr:last-child th, .ht__tabla tr:last-child td { border-bottom: 0; }
.ht__tabla--ff { width: auto; font-variant-numeric: tabular-nums; }
.ht__tabla--ff td { text-align: right; }
.ht__tabla--ff td.ht__centro { text-align: center; }
.ht__oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (max-width: 40rem) {
  .ht__tabla:not(.ht__tabla--ff) thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ht__tabla:not(.ht__tabla--ff) tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--sp-8) 0; border-bottom: 1px solid var(--trazo-interactivo); }
  .ht__tabla:not(.ht__tabla--ff) th, .ht__tabla:not(.ht__tabla--ff) td { border: 0; padding: var(--sp-4) 0; }
  .ht__tabla:not(.ht__tabla--ff) tr:last-child { border-bottom: 0; }
  .ht__tabla tbody th, .ht__tabla .ht__par { grid-column: 1 / -1; }
  .ht__tabla td[data-l]::before { content: attr(data-l) " "; display: block; opacity: 0.8; }
}
</style>
