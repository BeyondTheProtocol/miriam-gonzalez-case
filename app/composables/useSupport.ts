import type { RolContacto } from '../utils/rolesContacto'

/**
 * Medición de conversión (plan §D.5).
 * Dispara el goal de Plausible `Apoyar` en cada clic de un CTA de apoyo/donar,
 * con `props.location` para saber QUÉ botón convierte (home_hero, cabecera,
 * barra_movil, colabora…). Sin esto, cada donante exitoso solo cuenta como
 * una "salida" hacia GoFundMe y no se distingue de un rebote.
 *
 * Un único nombre de goal (`Apoyar`) para todo el sitio → se marca una vez en
 * Plausible y el desglose por botón vive en la propiedad `location`.
 */
export const GOFUNDME_URL = 'https://gofund.me/3e25cae99'

// URL larga de la misma campaña (los cortos gofund.me/3e25cae99 y /60665ab35
// redirigen aquí, comprobado con curl el 23-oct-2026). La usa el aviso de
// «Campaña oficial» para que lo que se lee coincida con el destino.
export const GOFUNDME_CANONICAL_URL =
  'https://www.gofundme.com/f/biopsia-molecular-que-puede-cambiar-su-tratamiento'

export function useSupport() {
  const nuxtApp = useNuxtApp()

  // Doble evento: «<Nombre>» = total (un solo número) y «<Nombre>: <botón>» =
  // desglose por ubicación sin custom properties (de pago en Plausible). Cada
  // nombre tiene su goal en el panel; el props se mantiene por si algún día se
  // activa el plan con propiedades.
  function fire(name: string, location: string) {
    if (!import.meta.client) return
    // $plausible lo inyecta @nuxtjs/plausible (solo en cliente).
    const plausible = nuxtApp.$plausible as
      | {
          trackEvent?: (
            name: string,
            opts?: { props?: Record<string, string> }
          ) => void
        }
      | undefined
    plausible?.trackEvent?.(name, { props: { location } })
    plausible?.trackEvent?.(`${name}: ${location}`)
  }

  function trackSupport(location: string) {
    fire('Apoyar', location)
    // Umami (convivencia con Plausible): «Donar» con el botón como propiedad.
    trackUmami('Donar', { location })
    // Deja la etiqueta para «Clic-gofundme» (plugins/umami-delegado.client.ts), que cuenta TODO clic a
    // GoFundMe, también el de enlaces sin trackSupport, y le pone a cada uno el botón que lo originó.
    recordarApoyo(location)
    // Marca para el aviso suave al volver de GoFundMe (DonationReturnPrompt).
    try {
      sessionStorage.setItem('hm_support_ts', String(Date.now()))
    } catch {
      /* sin sessionStorage */
    }
  }

  // P6 · mide quién elige LEER la ciencia (vs donar) para ver el reparto del
  // embudo más allá del clic del héroe. No toca el goal «Apoyar».
  function trackScience(location: string) {
    fire('VerCiencia', location)
    // Umami (convivencia con Plausible): mismo evento «VerCiencia», con el botón
    // como propiedad. Mismo patrón que «Donar» en trackSupport.
    trackUmami('VerCiencia', { location })
  }

  // Clic en el enlace del aviso «Campaña oficial». Evento propio: no cuenta
  // como «Apoyar» ni arma el «¿Has donado?» de DonationReturnPrompt.
  function trackOfficialCampaign(location: string) {
    trackUmami('CampanaOficial', { location })
    // Ese enlace también va a GoFundMe: «Clic-gofundme» lo cuenta con su propio origen, no como «sin_etiqueta».
    recordarApoyo(`campana_oficial_${location}`)
  }

  function trackPress(outlet: string) {
    trackUmami('Clic-prensa', { medio: outlet })
  }

  // «Contacto» { rol }: lo emiten las tarjetas de /colabora. El rol es del vocabulario ÚNICO de rolesContacto.ts, el mismo que usan el
  // formulario («Contacto-enviado») y «Contacto-clic» (plugins/umami-delegado.client.ts, F0, el clic a /contacto desde cualquier página,
  // con el rol de ?role=): desde T2d (24-oct-2026) los tres se pueden cruzar. Antes esta tarjeta decía `press`; ahora `journalist`.
  function trackContact(role: RolContacto) {
    trackUmami('Contacto', { rol: role })
  }

  function trackPathway(route: string) {
    trackUmami('Pathway', { ruta: route })
  }

  // Mide quién abre el mapa de metástasis y desde dónde (teaser de la home,
  // /ciencia, /links…). Mismo patrón que trackScience: un evento, el origen como
  // propiedad → se ve si el acceso «al primer vistazo» en la home convierte.
  function trackMapa(location: string) {
    fire('VerMapa', location)
    trackUmami('VerMapa', { location })
  }

  // /lesiones tiene su propio evento: si el teaser siguiera mandando VerMapa, esa métrica
  // mezclaría clics al mapa con clics a otra página (consejero-marketing, 19-sep).
  function trackLesiones(location: string) {
    fire('VerLesiones', location)
    trackUmami('VerLesiones', { location })
  }

  // Entradas a /datos (teaser de la home, /lesiones, /links, pie): mismo patrón que VerMapa.
  function trackDatos(origen: string) {
    trackUmami('VerDatos', { origen })
  }

  // Entradas a /celula-a-celula y a su explorador (diseno, 19-oct): hasta ahora no se medía de dónde
  // llegaba nadie. `origen`: herramientas · home_teaser · home_camino_<camino> · pie · divisor · tarjeta_proximos · ciencia_acceso.
  function trackCelula(origen: string) {
    trackUmami('VerCelula', { origen })
  }
  function trackExplorador(origen: string) {
    trackUmami('VerExplorador', { origen })
  }
  // /laminillas (20-oct; hereda el hueco de /biopsia-osea, que redirige aquí).
  function trackLaminillas(origen: string) {
    trackUmami('VerLaminillas', { origen })
  }
  // Entrada a una herramienta por su clave de NAV, con el evento propio de cada una. La usan los accesos
  // directos de «Elige tu camino» (origen home_camino_<camino>). El reservorio no tiene evento.
  function trackHerramienta(key: string, origen: string) {
    if (key === 'map') trackMapa(origen)
    else if (key === 'lesions') trackLesiones(origen)
    else if (key === 'data') trackDatos(origen)
    else if (key === 'cell_by_cell') trackCelula(origen)
    else if (key === 'cell_explorer') trackExplorador(origen)
    else if (key === 'slides') trackLaminillas(origen)
  }

  // Clic en «Lo último» (señal de recencia): desde el hero de la home, desde la barra global o, tras donar, desde /gracias.
  function trackLatest(origen: 'hero' | 'barra' | 'gracias') {
    trackUmami('VerUltimo', { origen })
  }

  // Navegación principal (SiteNav, escritorio y móvil). `destino` es la clave del ítem
  // (home, science, timeline…), no la ruta: así ES y EN suman en el mismo valor.
  function trackNav(destino: string) {
    trackUmami('Navegar', { destino })
  }

  // Cambio de idioma a mano (el selector ES/EN de la cabecera): «Idioma» { de, a, pagina }. `pagina` es la ruta base DONDE se cambió
  // (ciencia, index…), no la de llegada, así que se lee antes de navegar. Mide el rebote entre `/` y `/en`: el 31 % de los visitantes
  // llega con el navegador en inglés y pocos acaban en `/en`; hasta ahora solo había recorridos, que no ven el clic.
  function trackIdioma(de: string, a: string, pagina: string) {
    trackUmami('Idioma', { de, a, pagina })
  }

  // Las cuatro puertas de la home (rediseño F5, 23-oct-2026): un solo evento, «Puerta», con la puerta como propiedad
  // (apoyar · clinico · prensa · otras). Sustituye al «Pathway» de las siete tarjetas con minutos y pasos y al
  // «PathwayCurioso» de la tarjeta «Acabo de llegar»: ambas desaparecen de la home, así que esas series se cortan ahí
  // (el «Pathway» de los chips «por perfil» de /colabora sigue hasta F10). Línea base de antes: F0.
  function trackPuerta(id: string) {
    trackUmami('Puerta', { puerta: id })
  }

  // Página 404: qué ruta se pidió. Solo el pathname (sin query ni hash, que pueden llevar
  // datos) y recortado. El script de Umami es `defer` y puede no estar aún cuando monta la
  // página de error, así que se reintenta unos segundos antes de rendirse.
  function track404(ruta: string) {
    if (!import.meta.client) return
    const data = { ruta: ruta.slice(0, 200) }
    let intentos = 0
    const enviar = () => {
      if ((window as unknown as { umami?: unknown }).umami) trackUmami('Error404', data)
      else if (++intentos < 20) window.setTimeout(enviar, 250)
    }
    enviar()
  }

  function trackShare(method: string, from?: string) {
    trackUmami('Compartir', {
      metodo: method,
      ...(from ? { desde: from } : {}),
    })
  }

  // Hub de enlaces (link-in-bio, /links): qué destino clica quien llega desde
  // la bio de Instagram/redes. Un único evento «Bio-link» con el destino como
  // propiedad (mismo patrón que «Clic-prensa»/«Contacto»: un goal, desglose por
  // prop) → en Umami se ve cuál convierte sin crear un evento por enlace.
  function trackBioLink(destination: string) {
    trackUmami('Bio-link', { destino: destination })
  }

  // Vídeos de la web (el ADC en el hito del 7-oct de la Cronología, el promo en /prensa; antes, /videos): un solo evento «VerVideo», al primer play de cada vídeo, con su id.
  function trackVideo(id: string) {
    trackUmami('VerVideo', { id })
  }

  // Instrumentación ligera sin cookies dentro de /datos (tab de analíticas, cambio de ventana en QueCambio, descarga JSON, apertura ?peli=1).
  function trackDatosTab(tab: string) {
    trackUmami('Datos-tab', { tab, pagina: 'datos' })
  }
  function trackDatosCambio(modo: string) {
    trackUmami('Datos-cambio', { modo, pagina: 'datos' })
  }
  function trackDatosJson() {
    trackUmami('Datos-json', { pagina: 'datos' })
  }
  function trackDatosPeli(origen: string) {
    trackUmami('Datos-peli', { origen, pagina: 'datos' })
  }

  return {
    GOFUNDME_URL,
    GOFUNDME_CANONICAL_URL,
    trackSupport,
    trackScience,
    trackOfficialCampaign,
    trackPress,
    trackContact,
    trackPathway,
    trackShare,
    trackBioLink,
    trackMapa,
    trackLesiones,
    trackDatos,
    trackCelula,
    trackExplorador,
    trackLaminillas,
    trackHerramienta,
    trackLatest,
    trackNav,
    trackIdioma,
    trackVideo,
    trackDatosTab,
    trackDatosCambio,
    trackDatosJson,
    trackDatosPeli,
    trackPuerta,
    track404,
  }
}
