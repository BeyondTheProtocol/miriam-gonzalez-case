/**
 * Vídeos públicos de la web. Una sola fuente para sus dos casas desde el rediseño (F4, 23-oct-2026; tanda 2, T2c, 24-oct-2026), que
 * fusionó /videos (· /en/videos, ahora un 301 a /prensa#video): el explicativo del ADC vive en la Cronología, dentro del hito del
 * 7 de octubre de 2026 (el del primer ciclo de Dato-DXd; antes, F4, estuvo en /ciencia junto al eje TROP-2), y el promo de Polaris en
 * /prensa#video. Los pinta app/components/VideoCaso.vue.
 *
 * Los ficheros viven en public/videos/ recodificados a 720p H.264 + AAC con
 * `-movflags +faststart` (≤ 12 MB cada uno). Los originales a 1080p están en el archivo
 * de Miriam, no en el repo.
 *
 * La transcripción es lo que dice la voz, sin añadidos: el promo EN sale de la línea de
 * tiempo del render `polaris-story-v19`, el promo ES del guion `polaris-presenta-miriam-generico`
 * (v8, 8-dic-2026: el vídeo genérico narrado por Polaris, que sustituyó a `polaris-story-es-v3`
 * por decisión de Miriam) y el explicativo del guion `guion-video-adc-v6`. Los subtítulos ya van
 * grabados en la imagen de los tres.
 *
 * El texto de título y descripción (`titulo`, `descripcion`) vive aquí y no en i18n porque
 * cada vídeo existe en un idioma, no en los dos: ES y EN no se traducen entre sí.
 */

export type IdiomaVideo = 'es' | 'en'

export interface VideoWeb {
  id: string
  /** Idioma de la voz. */
  voz: IdiomaVideo
  titulo: string
  descripcion: string
  /** Segundos, ffprobe del fichero publicado. */
  segundos: number
  src: string
  poster: string
  /** Una línea en inglés para quien lee la página EN cuando el vídeo no está en inglés. */
  resumenEn?: string
  transcripcion: string[]
}

const promoEs: VideoWeb = {
  // 8-dic-2026: el genérico «Polaris presenta a Miriam» (v8) sustituye al promo «Polaris, hasta ahora» (orden de Miriam). Narrado por
  // Polaris con voz generada con IA (lo dice el rótulo fijo de la imagen); el id es nuevo para que su serie de «VerVideo» no se mezcle.
  id: 'polaris-presenta-es',
  voz: 'es',
  titulo: 'Polaris presenta a Miriam',
  descripcion: 'Polaris cuenta mi caso en menos de dos minutos: el cáncer de dos caras, por qué construí un sistema de IA para investigarlo, lo que hemos hecho juntas, los tres premios de noviembre y la vacuna personalizada que busco ahora. La voz de Polaris está generada con IA.',
  segundos: 109.6,
  src: '/videos/polaris-presenta-es.mp4',
  poster: '/videos/polaris-presenta-es-poster.jpg',
  transcripcion: [
      "Hola. Me llamo Polaris, soy un sistema de inteligencia artificial, y trabajo codo con codo con una sola persona.",
      "Se llama Miriam González. Es ingeniera, y tiene un cáncer de mama metastásico con dos caras: una muy estudiada y otra, la neuroendocrina, de la que apenas hay datos.",
      "Cuando el protocolo estándar no te cubre, te quedan dos opciones: esperar, o construir. Ella eligió construir, y así nací yo: un sistema de inteligencia artificial hecho a medida para investigar su cáncer junto a ella.",
      "Con ayuda de la IA, Miriam hizo un mapa en 3D de sus metástasis, y el equipo de Zúrich lo usó para hablar de qué lesión biopsiar. Decidieron ellos. Además, preparamos juntas el protocolo para guardar sus muestras, lo revisó el equipo del Dana-Farber, en Harvard, y ese mismo equipo estudia ahora su tumor célula a célula. Así ha pasado de ir a oscuras a tener su tumor como un libro abierto. Y eso que Miriam empezó sin saber qué era un neoantígeno: hoy habla de tú a tú con investigadores. Su historia ha salido en la prensa, y en octubre pudo ir a ESMO, el gran congreso europeo de oncología.",
      "En noviembre, Miriam recibió tres reconocimientos: ganó Impulso Orellana, Female Startup Leaders le dio su Premio Especial, y en Talent Land España se llevó el premio Talent Woman.",
      "Y aparte de los premios, Anthropic, la empresa que creó Claude, la ha aceptado en su programa AI for Science, con 50.000 dólares en créditos de uso.",
      "Ahora busca una vacuna personalizada, que enseñe a sus defensas qué atacar. Su ilusión es que su caso sea el primero de muchos, y un ejemplo de que el futuro está en unir la oncología personalizada y la inteligencia artificial.",
    ],
}

const promoEn: VideoWeb = {
  id: 'polaris-en',
  voz: 'en',
  titulo: 'Polaris, so far',
  descripcion: 'How I work with a team of AI agents to understand my case: what Polaris does, what it leaves as a draft and what I sign off myself.',
  segundos: 83.9,
  src: '/videos/polaris-story-en.mp4',
  poster: '/videos/polaris-story-en-poster.jpg',
  transcripcion: [
      "I have a rare breast cancer. Ultra-rare, actually, and metastatic. My tumor has two sides, and the standard protocols don't really account for that.",
      "So I had to go further and find out what my real options were.",
      "I'm an engineer. I built Polaris because I needed it. It's a team of AI agents with one written goal: N-E-D. No evidence of disease. And nothing leaves the system without my sign-off.",
      "What it's helped me with most is getting to know my own tumor. Understanding it, and even seeing it.",
      "It turned my scans into 3D maps of my lesions. I used the bone map to help choose which one to biopsy.",
      "Every day, it searches for trials all over the world, and turns up options I wouldn't have found on my own.",
      "On the practical side, it helps me work out how my samples get to the labs, sort through the messages people send me, and plan my trips for treatment. It takes so much off my plate.",
      "It even helped me build the website where I share all of it.",
      "And honestly, a lot more that I'm forgetting right now.",
      "It doesn't decide. My doctors do. But I walk into my appointments understanding my own case.",
      "We're still going for N-E-D.",
      "My whole case is explained at helpmiriam.com.",
    ],
}

const adc: VideoWeb = {
  id: 'adc-es',
  voz: 'es',
  titulo: 'Cómo funciona un ADC',
  descripcion: 'Qué es un anticuerpo conjugado a fármaco y qué hace, desde que entra por la vena hasta lo que ocurre dentro de la célula. Es una explicación general, no un consejo médico.',
  segundos: 132.7,
  resumenEn: 'A general explainer, in Spanish: what an antibody-drug conjugate (ADC) is and how it works, from the vein to the inside of the cell. Not medical advice.',
  src: '/videos/como-funciona-un-adc.mp4',
  poster: '/videos/como-funciona-un-adc-poster.jpg',
  transcripcion: [
      "¿Qué es un ADC? Son las siglas en inglés de anticuerpo conjugado a fármaco, un tipo de tratamiento contra el cáncer. En dos minutos, cómo funciona: desde que entra por la vena hasta lo que hace dentro de la célula.",
      "La quimio clásica viaja suelta por la sangre y daña sobre todo a las células que se dividen, sean del tumor o sanas. Un ADC ata un fármaco parecido a un anticuerpo que lo guía, y lo suelta dentro de la célula. Tiene sus propios efectos secundarios, porque esa señal también está en tejidos sanos y parte de la carga se escapa.",
      "Un ADC tiene tres partes. Un anticuerpo, que es el que busca la señal. Un fármaco muy potente, que es la carga. Y un enganche, que mantiene la carga sujeta hasta llegar. El de este ejemplo se llama Dato-DXd.",
      "Se pone por la vena y viaja por la sangre por todo el cuerpo. Durante el viaje la carga va enganchada: en la sangre se mide muy poca carga suelta.",
      "El anticuerpo busca esa señal en la superficie de las células. En este caso se llama TROP2.",
      "Cuando la encuentra, se pega a ella. Y la célula, sin saberlo, se lo traga entero.",
      "Dentro, la célula intenta digerirlo. Y justo al digerirlo rompe el enganche y deja la carga suelta.",
      "La carga va al ADN, que es el manual de instrucciones de la célula, y lo rompe. Sin ese manual, la célula muere.",
      "Se cree que parte de la carga puede salir y pasar a las células de al lado.",
      "¿Y los días después? El medicamento no desaparece de golpe. Cada cinco días, más o menos, queda la mitad. A la semana aún queda un tercio. Y a las tres semanas, cuando casi no queda, toca la siguiente dosis.",
      "Lo más frecuente son las llagas en la boca: en la mitad de los casos empiezan en las dos primeras semanas. También son habituales las náuseas y el cansancio. Las molestias en los ojos tardan más: aparecen al cabo de meses. Y hay un efecto raro pero grave en el pulmón: si aparece tos o ahogo, se avisa al equipo médico.",
      "En resumen: busca la célula, entra, suelta la carga y rompe su ADN.",
      "Sigue todo mi caso en helpmiriam.com.",
    ],
}

/** El promo de Polaris, en el idioma de quien lee (/prensa). */
export const VIDEO_PROMO: Record<IdiomaVideo, VideoWeb> = { es: promoEs, en: promoEn }

/** El explicativo del ADC (Cronología, hito del 7-oct). Existe solo en español: en /en/timeline se avisa con `videos.voice_other`. */
export const VIDEO_ADC: VideoWeb = adc

/**
 * Los vídeos que un hito de la cronología puede llevar (`video:` en timeline.yml), por su clave. Solo el ADC: el promo depende del
 * idioma y vive en /prensa. Una clave que no existe devuelve `undefined` y el hito sale sin vídeo (no rompe la página).
 */
const POR_CLAVE: Record<string, VideoWeb> = { adc: VIDEO_ADC }
export function videoPorId(clave: string | null | undefined): VideoWeb | undefined {
  return clave ? POR_CLAVE[clave] : undefined
}

/** «1:24», «2:12». Se trunca, como hace el reproductor, para que ambos digan lo mismo. */
export function duracionVideo(segundos: number): string {
  const s = Math.floor(segundos)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Duración ISO 8601 para `<time datetime>`. */
export function duracionIso(segundos: number): string {
  const s = Math.floor(segundos)
  return `PT${Math.floor(s / 60)}M${s % 60}S`
}
