/**
 * Las fotografías de la sala de prensa (/prensa#fotos), con su original para descargar y su versión web. Una sola fuente:
 * la página (PrensaGaleria), la salida del build (scripts/prensa-salida.ts: copia los originales y hace el zip de «descargar
 * todas» después de `nuxt generate`) y el freno (scripts/test-prensa-fotos.ts) leen de aquí. `archivo` es el original tal
 * cual llegó, en prensa-fotos-originales/ (lo que se descarga; NO en public/, que entero acaba en el paquete de las funciones
 * de Netlify, tope 250 MB); `<archivo sin .jpg>-web.jpg`, en public/prensa/fotos/, es la copia de 1600 px que pinta la
 * página (NuxtImg la sirve recortada y en WebP). Las dos se sirven bajo /prensa/fotos/.
 *
 * Quién sale y con qué crédito (5-dic-2026): los retratos son de Itziar Barros (uso editorial con crédito); las tres de
 * FSL en alta las mandó la organización del Female Founders Day para prensa; el resto son fotos cedidas por Miriam (hechas
 * por compañeras y compañeros en cada evento; sin nombrar a terceros). Ningún dato clínico en los pies. Los originales van sin el
 * bloque GPS del EXIF (tres llevaban las coordenadas del sitio; `exiftool -gps:all=`, sin recomprimir), con la orientación intacta.
 */
export type GrupoFotosPrensa = 'itziar' | 'fsl' | 'talent' | 'orellana'
export interface TextoBilingue {
  es: string
  en: string
}
export interface FotoPrensa {
  id: string
  /** Original en public/prensa/fotos/ (el que se descarga) */
  archivo: string
  ancho: number
  alto: number
  bytes: number
  grupo: GrupoFotosPrensa
  /** Día de la foto (ISO), si se sabe */
  fecha?: string
  alt: TextoBilingue
  credito: TextoBilingue
  /** Encuadre del recorte cuadrado de la miniatura (object-position), cuando el centro corta la cara */
  encuadre?: string
}

/** Ruta pública bajo la que se sirven originales, copias web y zip */
export const CARPETA_FOTOS_PRENSA = '/prensa/fotos'
/** Carpeta del repo (relativa a la raíz) con los originales; el build los copia a la salida */
export const CARPETA_ORIGINALES_REPO = 'prensa-fotos-originales'
export const ZIP_FOTOS_PRENSA = 'miriam-gonzalez-fotos-prensa.zip'

export const GRUPOS_FOTOS_PRENSA: { id: GrupoFotosPrensa; titulo: TextoBilingue; meta: TextoBilingue }[] = [
  {
    id: 'itziar',
    titulo: { es: 'Retratos oficiales', en: 'Official portraits' },
    meta: { es: 'Sesión editorial · © Itziar Barros (itziarbarros.com)', en: 'Editorial session · © Itziar Barros (itziarbarros.com)' },
  },
  {
    id: 'fsl',
    titulo: {
      es: 'Female Founders Day Madrid · premio especial Female Startup Leaders 2026',
      en: 'Female Founders Day Madrid · Female Startup Leaders 2026 special award',
    },
    meta: { es: 'Ateneo de Madrid · 24 de noviembre de 2026', en: 'Ateneo de Madrid · 24 November 2026' },
  },
  {
    id: 'talent',
    titulo: { es: 'Talent Land España · premio Talent Woman 2026', en: 'Talent Land Spain · Talent Woman 2026 award' },
    meta: { es: 'Talent Awards · Málaga · 25 y 26 de noviembre de 2026', en: 'Talent Awards · Málaga · 25–26 November 2026' },
  },
  {
    id: 'orellana',
    titulo: { es: 'Impulso Orellana', en: 'Impulso Orellana' },
    meta: { es: 'Fundación Botín · Madrid · 12 de noviembre de 2026', en: 'Fundación Botín · Madrid · 12 November 2026' },
  },
]

const CREDITO_ITZIAR: TextoBilingue = { es: '© Itziar Barros', en: '© Itziar Barros' }
const CREDITO_FSL: TextoBilingue = { es: 'Foto: Female Startup Leaders', en: 'Photo: Female Startup Leaders' }
const CREDITO_CEDIDA: TextoBilingue = { es: 'Foto cedida por Miriam González', en: 'Courtesy of Miriam González' }

export const FOTOS_PRENSA: FotoPrensa[] = [
  // Retratos oficiales (los dos primeros ya estaban en /prensa como «fotografías de prensa»)
  {
    id: 'itziar-retrato',
    archivo: 'miriam-gonzalez-itziar-retrato.jpg',
    ancho: 2190, alto: 3285, bytes: 4196512, grupo: 'itziar',
    alt: { es: 'Miriam González, retrato editorial', en: 'Miriam González, editorial portrait' },
    credito: CREDITO_ITZIAR, encuadre: '50% 20%',
  },
  {
    id: 'itziar-portatil-vertical',
    archivo: 'miriam-gonzalez-itziar-portatil-vertical.jpg',
    ancho: 2190, alto: 3285, bytes: 3870421, grupo: 'itziar',
    alt: { es: 'Miriam González con su portátil, en vertical', en: 'Miriam González with her laptop, portrait format' },
    credito: CREDITO_ITZIAR, encuadre: '50% 25%',
  },
  {
    id: 'itziar-portatil-horizontal',
    archivo: 'miriam-gonzalez-itziar-portatil-horizontal.jpg',
    ancho: 3200, alto: 1800, bytes: 382985, grupo: 'itziar',
    alt: { es: 'Miriam González con su portátil, en horizontal', en: 'Miriam González with her laptop, landscape format' },
    credito: CREDITO_ITZIAR,
  },
  {
    id: 'itziar-portatil-fondo-violeta',
    archivo: 'miriam-gonzalez-itziar-portatil-fondo-violeta.jpg',
    ancho: 3200, alto: 1800, bytes: 403928, grupo: 'itziar',
    alt: { es: 'Miriam González con su portátil, sobre fondo violeta', en: 'Miriam González with her laptop, on a violet background' },
    credito: CREDITO_ITZIAR,
  },
  // Female Founders Day Madrid (FSL), 24-nov-2026. Las tres primeras, en alta, son de la organización.
  {
    id: 'fsl-2026-photocall-premio',
    archivo: 'miriam-gonzalez-fsl-2026-photocall-premio.jpg',
    ancho: 4000, alto: 6000, bytes: 5319073, grupo: 'fsl', fecha: '2026-11-24',
    alt: {
      es: 'Miriam González en el photocall del Female Founders Day Madrid, con el premio especial Female Startup Leaders 2026',
      en: 'Miriam González at the Female Founders Day Madrid photocall, with the Female Startup Leaders 2026 special award',
    },
    credito: CREDITO_FSL, encuadre: '50% 30%',
  },
  {
    id: 'fsl-2026-entrega-premio',
    archivo: 'miriam-gonzalez-fsl-2026-entrega-premio.jpg',
    ancho: 6000, alto: 4000, bytes: 5858846, grupo: 'fsl', fecha: '2026-11-24',
    alt: {
      es: 'Miriam González recibe el premio especial Female Startup Leaders 2026 en el escenario del Ateneo de Madrid',
      en: 'Miriam González receives the Female Startup Leaders 2026 special award on stage at the Ateneo de Madrid',
    },
    credito: CREDITO_FSL,
  },
  {
    id: 'fsl-2026-foto-de-familia',
    archivo: 'miriam-gonzalez-fsl-2026-foto-de-familia.jpg',
    ancho: 6000, alto: 4000, bytes: 5124168, grupo: 'fsl', fecha: '2026-11-24',
    alt: {
      es: 'Foto de familia de las fundadoras del Female Founders Day Madrid 2026; Miriam González, con el premio, en el centro',
      en: 'Group photo of the founders at Female Founders Day Madrid 2026; Miriam González, holding the award, in the centre',
    },
    credito: CREDITO_FSL,
  },
  {
    id: 'fsl-2026-escenario-discurso',
    archivo: 'miriam-gonzalez-fsl-2026-escenario-discurso.jpg',
    ancho: 1200, alto: 1600, bytes: 166886, grupo: 'fsl', fecha: '2026-11-24',
    alt: {
      es: 'Miriam González habla en el escenario tras recibir el premio, con su nombre en la pantalla',
      en: 'Miriam González speaking on stage after receiving the award, her name on the screen',
    },
    credito: CREDITO_CEDIDA,
  },
  {
    id: 'fsl-2026-escenario-pantalla',
    archivo: 'miriam-gonzalez-fsl-2026-escenario-pantalla.jpg',
    ancho: 1600, alto: 1200, bytes: 190794, grupo: 'fsl', fecha: '2026-11-24',
    alt: {
      es: 'Miriam González en el escenario del Ateneo de Madrid durante la entrega de premios',
      en: 'Miriam González on stage at the Ateneo de Madrid during the awards ceremony',
    },
    credito: CREDITO_CEDIDA,
  },
  {
    id: 'fsl-2026-trofeo',
    archivo: 'miriam-gonzalez-fsl-2026-trofeo.jpg',
    ancho: 3024, alto: 4032, bytes: 1518747, grupo: 'fsl', fecha: '2026-11-24',
    alt: {
      es: 'El premio Female Startup Leaders 2026, con los nombres de las premiadas en la base',
      en: 'The Female Startup Leaders 2026 award, with the winners’ names on the base',
    },
    credito: CREDITO_CEDIDA,
  },
  // Talent Land España, Talent Awards 2026 (gala del 25-nov; fotos con el trofeo del 26-nov)
  {
    id: 'talent-land-2026-talent-woman',
    archivo: 'miriam-gonzalez-talent-land-2026-talent-woman.jpg',
    ancho: 2783, alto: 4166, bytes: 1487707, grupo: 'talent', fecha: '2026-11-26',
    alt: {
      es: 'Miriam González con el premio Talent Woman de los Talent Awards 2026, en Talent Land España (Málaga)',
      en: 'Miriam González with the Talent Woman award at the Talent Awards 2026, Talent Land Spain (Málaga)',
    },
    credito: CREDITO_CEDIDA, encuadre: '50% 30%',
  },
  {
    id: 'talent-land-2026-trofeo-detalle',
    archivo: 'miriam-gonzalez-talent-land-2026-trofeo-detalle.jpg',
    ancho: 3024, alto: 4032, bytes: 2402781, grupo: 'talent', fecha: '2026-11-25',
    alt: {
      es: 'El premio Talent Woman de los Talent Awards 2026, de cerca',
      en: 'The Talent Woman award of the Talent Awards 2026, close up',
    },
    credito: CREDITO_CEDIDA,
  },
  // Impulso Orellana, Fundación Botín, 12-nov-2026
  {
    id: 'impulso-orellana-2026-selfie',
    archivo: 'miriam-gonzalez-impulso-orellana-2026-selfie.jpg',
    ancho: 3024, alto: 4032, bytes: 3012444, grupo: 'orellana', fecha: '2026-11-12',
    alt: {
      es: 'Miriam González en la jornada de Impulso Orellana, en la Fundación Botín (Madrid)',
      en: 'Miriam González at the Impulso Orellana day at Fundación Botín (Madrid)',
    },
    credito: CREDITO_CEDIDA, encuadre: '50% 35%',
  },
  {
    id: 'impulso-orellana-2026-grupo-escenario',
    archivo: 'miriam-gonzalez-impulso-orellana-2026-grupo-escenario.jpg',
    ancho: 1600, alto: 1200, bytes: 222858, grupo: 'orellana', fecha: '2026-11-12',
    alt: {
      es: 'Miriam González, segunda por la izquierda, con otras participantes de Impulso Orellana',
      en: 'Miriam González, second from the left, with other Impulso Orellana participants',
    },
    credito: CREDITO_CEDIDA,
  },
]

/** Ruta pública del original (lo que se descarga). */
export const rutaOriginal = (f: FotoPrensa) => `${CARPETA_FOTOS_PRENSA}/${f.archivo}`
/** Ruta pública de la copia de 1600 px que pinta la página. */
export const rutaWeb = (f: FotoPrensa) => `${CARPETA_FOTOS_PRENSA}/${f.archivo.replace(/\.jpg$/, '-web.jpg')}`

/** Lo que pesará el zip del build: los originales sin comprimir más las cabeceras del zip y el CREDITOS.txt. */
export const bytesZipAprox = () => FOTOS_PRENSA.reduce((n, f) => n + f.bytes, 0) + FOTOS_PRENSA.length * 200 + 4000

/** «4,2 MB» / «4.2 MB», «383 KB»: MB y KB decimales, con el espacio fino que no se parte. */
export function formatoBytes(bytes: number, locale: string): string {
  if (bytes >= 1e6) return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1e6)} MB`
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(bytes / 1e3)} KB`
}
