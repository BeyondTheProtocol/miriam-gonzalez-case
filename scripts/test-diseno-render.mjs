// Regla R10 del lint de diseño (sistema v3, S6): lo que solo se ve con la página pintada, en Chrome, sobre el build ESTÁTICO.
// Mismo ratchet que scripts/test-diseno.ts: un recuento puede BAJAR, nunca subir (scripts/diseno-render-baseline.json).
//
// Mide en cada ruta, a 320, 360, 390, 768 y 1280 px (320 es el reflow de WCAG 1.4.10 y el zoom del 400 % sobre 1280):
//   desborde            1 si la página se sale del ancho (scroll horizontal).
//   h1_borde            1 si el borde izquierdo del H1 no cae bajo el del logo (±1 px).
//   texto_bajo_suelo    elementos con texto por debajo de 13 px (12 solo en mono y mayúsculas; por debajo de 12, nunca).
//   texto_svg_bajo_suelo  lo mismo para el texto DENTRO de un <svg>, que el recuento anterior no mira (el recorrido salta todo lo que está en un SVG):
//                       el tamaño que cuenta es el de pantalla, font-size del <text> × escala de su viewBox (getScreenCTM). Un `font-size="9"` en un
//                       viewBox de 440 mostrado a 290 px son 6 px, y eso es lo que lee quien mira (revisión de P1: las marcas de vértebra y el contador
//                       de la insignia de EsqueletoFocos salían a 6 px y el `texto_bajo_suelo 33 → 0` de /lesiones lo daba por resuelto sin contarlos).
//   objetivos_pequenos  controles de menos de 44 px (salvo un enlace dentro de una frase, que la norma exime). Cuenta la zona pulsable, no solo el dibujo: un
//                       `::before` o `::after` absoluto de 44 px (sin `pointer-events: none`) la amplía (revisión del barrido).
//   objetivos_svg       controles que cuelgan de un <svg> (`[role=button]`, `[role=tab]`, `a[href]`) y miden menos de 24 px por algún lado, el MÍNIMO de WCAG 2.5.8
//                       (T3-BARRIDO). El recorrido del DOM de arriba salta todo lo que está dentro de un SVG, así que los marcadores de evento de 22 × 22 px y las
//                       barras de línea de 20 px de alto de «El caso en el tiempo» no los veía nadie. Umbral de 24 y no de 44 porque una figura no puede crecer como un
//                       botón. Se mide la caja de su <g>, zona táctil transparente incluida. Es una métrica NUEVA con su propia baseline (objetivos_pequenos no puede subir).
//   El build estático no trae /donations.json (es una función de Netlify): sin datos, /colabora no pinta el muro de donantes ni sus controles (zoom del
//   mapa de estrellas, «Recientes» y «Top», paginador), y siete controles de 36 px no los veía nadie (revisión del barrido). Se inyecta un `fetch` con
//   datos SINTÉTICOS (nombres inventados, solo para medir; nunca entran en el repo ni en la web) para /colabora y /en/collaborate.
//   La barra fija de apoyo del móvil (`.mobile-support-bar`) solo aparece tras pasar el hero (480 px de scroll): con el scroll en 0 no existía y su texto
//   de 11,5 px y su enlace de 20 px de alto salían en verde. A 390 px, tras bajar, se miden sus controles y su texto y se suman a `objetivos_pequenos`
//   y `texto_bajo_suelo` de la ruta (0 si la ruta no la pinta).
//   RUTAS lleva también las páginas en inglés (T3-BARRIDO): las palabras de la cabecera y del pie son más cortas y un enlace de 36 px de ancho («Team», «Press»)
//   que en español mide 60 no saltaba en ninguna medición.
//   desborde_oculto     cajas visibles cuyo borde derecho cae fuera de la ventana y que NO están dentro de un contenedor de scroll o de recorte más estrecho que
//                       ella (revisión del barrido, 26-oct-2026). `desborde` mira solo `scrollWidth` de la página, y la raíz lleva `overflow-x: clip`: lo que se
//                       sale queda cortado y el recuento da 0. Así pasó con la gráfica del FDG del mapa a 375 px: una rejilla sin columna explícita la dejaba en
//                       460 px dentro de una tarjeta de 277, se perdían el segundo punto, la fecha y el final de los párrafos, y ningún test lo veía. Se cuenta la
//                       caja más externa que se sale; lo decorativo (`aria-hidden`) y lo fijo no cuentan. Una pieza que se desliza a propósito (`.tabla-scroll`,
//                       la galería de /laminillas: `overflow-x: auto` o `scroll`) no cuenta, ni un recorte (`hidden`, `clip`) dentro de una caja más estrecha que la
//                       ventana. Sí cuenta lo que solo tapa la raíz o un contenedor tan ancho como la ventana.
//   contraste           elementos de texto por debajo de 4,5:1 (3:1 si es grande) sobre su fondo aplanado.
//   foco_tapado         pasos de Tab cuyo foco queda debajo de la cabecera fija (WCAG 2.4.11).
//   linea_larga         bloques de texto cuya línea MÁS LARGA, tal como se pinta, pasa de 90 caracteres (lote 0 del repaso de escritorio,
//                       25-oct-2026). Se cuenta el texto de verdad con Range (no el CSS): un `max-w-3xl` suelto da 100 a 190 caracteres y
//                       ningún otro recuento lo veía. Por qué 90: `--measure` (68ch) da de 81 a 90 caracteres con Hanken a 13 a 16 px (medido por la revisión del
//                       barrido, 26-oct-2026; el lote 0 suponía unos 80 a 85, inferencia sobre el ancho medio de Hanken sin probar), así que 90 es el tope de lo que el token
//                       ya permite y no una holgura. Con 58ch, que es lo recomendado (DS sección 8, punto d), el umbral baja a 80. Un bloque
//                       cuenta aunque tenga una sola línea: una línea de 120 caracteres es larga se parta o no. No se miran: tablas (columnas),
//                       <pre>, SVG ni lo oculto. A 390 px da 0 en la práctica (342 px no dan para 90 caracteres), así que es una métrica de 1280.
//                       ¿Da lo mismo en otra máquina? (revisión del lote 0) Hay decenas de bloques con la línea más larga entre 86 y 94 caracteres, y el
//                       ratchet falla también cuando un recuento BAJA, así que un corte de línea distinto pondría rojo el PR. Comprobado (25-oct-2026): el
//                       mismo build da los mismos recuentos, ruta por ruta, en el Chrome del Mac y en el Chromium 156 de Debian 12 (Linux arm64, en un
//                       contenedor), con y sin `--font-render-hinting=none`. Aun así el test fija ese flag y espera a `document.fonts.ready`, para que el
//                       corte no dependa del hinting ni de que la fuente haya cargado. SIN probar: el Google Chrome de ubuntu-latest (x86_64) de
//                       diseno.yml. Si su primer run da otro recuento, mira `--detalle` antes de tocar la baseline.
//   recorte_1412        elementos cuyo TEXTO deja de verse al inyectar las cuatro reglas de WCAG 1.4.12 (text spacing): interlineado de
//                       1,5 veces el tamaño de letra, 2 veces el tamaño entre párrafos, 0,12em entre letras y 0,16em entre palabras. El
//                       criterio no pide que la web USE esos valores, sino que AGUANTE que alguien se los imponga (una hoja de usuario, una
//                       extensión, el modo lectura) «sin perder contenido ni funcionalidad»: una caja de alto fijo con `overflow: hidden`
//                       pasa en verde en todo lo demás de R10 y borra una línea en cuanto el interlineado sube a 1,5. Se mide el ANTES y el
//                       DESPUÉS de inyectar, en una llamada APARTE (la última de cada clave) que deshace los estilos al terminar: si al
//                       entrar esta métrica se moviera cualquier otro recuento, la inyección estaría tocando lo que no debe. Solo cuenta lo
//                       que el antes no traía. Cuenta un ELEMENTO (una vez, aunque le pase por dos motivos) cuando:
//                         · alto / ancho — está en una caja que recorta (`overflow` `hidden` o `clip`) y su `scrollHeight`/`scrollWidth` se
//                           sale por más de 1 px en ese eje, Y asoma una línea de texto de verdad fuera de la caja de relleno. Las dos
//                           condiciones, porque `scrollHeight > clientHeight` salta también con `overflow: visible` (medido el 2-nov-2026)
//                           y porque un adorno desbordado no es texto perdido. `overflow: clip` sí dispara el recuento (medido: 154 > 40).
//                         · elipsis — lo mismo por el ancho en una caja con `text-overflow: ellipsis`, donde antes cabía. Va aparte porque
//                           ahí la pérdida es silenciosa: no hay barra ni corte visible, solo tres puntos.
//                         · solape — su texto se pisa con el de otro elemento por más de 2 px en los DOS ejes (2 y no 0: dos palabras
//                           vecinas de la misma línea se tocan por décimas). Cuenta a los dos elementos del par.
//                       Y una caja NO cuenta la línea que un recorte de más ADENTRO ya esconde: la pérdida es de aquél, y contar las
//                       dos sería contar dos veces la misma línea perdida.
//                       El reparto por motivo sale en la última línea de la salida (es lo que hace falta para decidir si la métrica vale
//                       como ratchet, porque el ratchet guarda un solo número por clave).
//                       NO cuenta: lo que YA se recortaba antes de inyectar (`-webkit-line-clamp`, un acordeón a `max-height: 0`), lo que se
//                       DESLIZA (`overflow` `auto` o `scroll`: el texto se alcanza, y eso no es pérdida de contenido), lo que no es texto,
//                       el texto de un `<svg>` (no reflúa como una caja CSS; su suelo lo mira `texto_svg_bajo_suelo`), html y body (lo que se
//                       sale de la PÁGINA ya lo cuentan `desborde` y `desborde_oculto`, y la raíz lleva `overflow-x: clip` de serie), ni dos
//                       textos que cuelgan de contenedores fijos o pegajosos DISTINTOS (se pisan o no según el scroll, y eso no lo decide
//                       1.4.12). Para el solape, lo pintado se recorta antes a su caja visible, contando también los contenedores que se
//                       deslizan: lo que está fuera de la vista de un `.tabla-scroll` no se pinta encima de lo que hay debajo de la caja.
//                       La inyección pone los valores EXACTOS del criterio y no un «al menos»: donde la web ya pone más (cejas en mono a
//                       0,2em, titulares a 1,6 de interlineado) los BAJA, y un texto más corto o más bajo no puede crear un recorte que no
//                       existiera. Subestima, nunca infla, que es el lado seguro de un ratchet. MEDIDO, y no solo razonado (2-nov-2026):
//                       frente a una inyección de SOLO SUBIR (por elemento, el máximo entre lo que hay y lo que pide el criterio), los
//                       recuentos salen IDÉNTICOS en 11 combinaciones de ruta y ancho —el mapa a 320, 390 y 768, su espejo EN a 360,
//                       /datos a 360 y 390, /guia-de-estilo a 320, /ciencia, /, /timeline y /colabora—, y eso con 249 a 1242 elementos por
//                       página que ya van por encima del criterio en algo. Así que la elección entre valores exactos y «al menos» no cambia
//                       lo que cuenta esta métrica; se queda la exacta porque es la prueba de referencia de WCAG.
//                       Tampoco mide el texto que, en el momento de medir, está a opacidad 0: la portada de la home entra animándose y el
//                       gate apaga las animaciones, así que 84 de sus 149 nodos de texto se quedan en opacidad 0 (medido el 2-nov-2026).
//                       Es el mismo punto ciego que ya tiene `contraste`, que también se salta lo que no se pinta.
//                       El texto de un <details> SÍ se mide, abierto (2-nov-2026). La métrica pone `open` en todos los <details> de
//                       main, header y footer antes del escaneo «antes», mide los DOS estados con ellos abiertos —así la resta sigue
//                       comparando lo mismo— y los devuelve a como estaban al terminar, junto con los estilos. Antes quedaban fuera por
//                       `checkVisibility()`, que es lo correcto mientras están cerrados (nadie los ve, así que no pueden «dejar de
//                       verse»), pero eso los dejaba sin medir NI cerrados ni abiertos: unos mil nodos de texto en diez rutas (las
//                       cifras, abajo), y parte de los ceros de la baseline era contenido de desplegable que nadie había
//                       comprobado nunca. Una persona SÍ puede abrirlo, y el texto que se recorta ahí es contenido perdido igual que
//                       cualquier otro. Dos controles, los dos MEDIDOS (2-nov-2026), porque cada uno tapa el agujero del otro:
//                         · NEGATIVO (inyección nula) — los dos escaneos con todas las esperas y SIN meter el CSS. Dio 0 en las diez
//                           claves probadas en el Mac (el mapa, su espejo EN, /ciencia, /timeline y /datos a 320 y 390) y 0 en los
//                           CINCO anchos de /celula-a-celula/explorar en el CI, que es la única ruta con un hallazgo nuevo y la que el
//                           Mac no reproduce (da 5 donde el CI da 12). Así que lo que se cuenta con el CSS puesto lo causó 1.4.12 y no
//                           la apertura.
//                         · POSITIVO — cuántos nodos de texto deja medibles la apertura. Un 0 en el control de arriba también saldría si
//                           la apertura no hiciera nada, y «ningún hallazgo nuevo» es ambiguo de la misma forma, así que hace falta ver
//                           que SÍ expone algo. Se cuentan los nodos que ANTES de abrir no se pintaban y DESPUÉS sí: cada uno una vez
//                           (contar por desplegable cuenta dos veces el que está anidado) y sin el <summary>, que se ve con el
//                           desplegable cerrado y siempre se midió. En el Mac, a 390 px: 395 en /datos, 272 en
//                           /celula-a-celula/explorar, 262 en /mapa-metastasis, 51 en /ciencia, 14 en /prensa, 13 en /timeline, 11 en
//                           /herramientas, 2 en /guia-de-estilo, 1 en /laminillas, 0 en /lesiones (que no trae ninguno cerrado):
//                           1 021 nodos de texto que antes no se miraban en ningún estado.
//                           Y no todo lo que no se pintaba pasa a medirse: en el mapa quedan 124 de 386 y en /laminillas 54 de 55. Ese
//                           resto es el punto ciego de abajo —opacidad 0, y paneles con v-if, v-show o [hidden]—, no éste.
//                       Y lo que salió: UNA clave sube (/celula-a-celula/explorar:320, de 12 a 13) y ninguna baja, así que el texto de
//                       los desplegables aguanta 1.4.12 casi entero. El elemento nuevo es el envoltorio de la página del explorador
//                       (`div.overflow-x-clip` de celula-a-celula-explorar.vue): con un desplegable abierto y 1.4.12 puesto, su
//                       contenido mide 320 px dentro de una caja de 305 y una línea de texto se queda cortada. Atribuido y
//                       clasificado en el CI con tres variantes sobre el MISMO build: tal cual 13, sin abrir los desplegables 12 (y su
//                       lista de ejemplos es la misma MENOS esa línea), abriendo y sin inyectar el CSS 0 a los cinco anchos. Y con
//                       réplicas, porque esa clave es la más sensible al entorno que hay: 12 en 5 pasadas sin abrir, 13 en 3 con
//                       abrir, sin una sola excepción. Que no baje ninguna importa tanto como que suba una: si abrir
//                       moviera la maquetación lo bastante para BORRAR un hallazgo del estado cerrado —que es el que ve casi todo el
//                       mundo—, el ratchet lo absorbería como «BAJA: bien». Comprobado en las 210 claves de la pasada del CI.
//                       Lo que SIGUE fuera: solo se abre el <details> NATIVO. Un panel que se esconde con `v-if`, `v-show` o `[hidden]`
//                       (las pestañas de `Segmentado`, las capas de /lesiones, el explorador) sigue sin medirse en su estado cerrado, y
//                       abrirlo no es poner un atributo: hay que pulsar su control. Queda anotado en
//                       `web-recortes-1412-mapa-y-explorador`.
//                       El canario (`--canario`, ver `CANARIO_ESPERADO`) corre TAMBIÉN en el CI, sobre /mapa-metastasis a 390 px, que no
//                       está en cero (3 → 10 → 3): así prueba la resta antes/después con hallazgos ya presentes, y tapa un agujero del
//                       ratchet, porque un detector que se rompiera y empezara a leer 0 saldría como «BAJA: bien» y alguien lo absorbería.
//                       Nació de la deuda `web-r10-metrica-recortes-wcag-1412`: el encargo del PR #344 la pedía «si cabe» y se dejó fuera a
//                       propósito (es una métrica NUEVA en las 210 claves y su deuda se revisa aparte de la tipografía de V1).
//   sticky_tapado       elementos `position: sticky` (fuera de la cabecera) cuyo `top` queda por encima del borde de abajo de la cabecera fija:
//                       al pegarse, la cabecera los tapa (WCAG 2.4.11). Un `lg:top-24` son 96 px y la cabecera mide 73 (112 con la barra «lo
//                       último»). Se mide por geometría y no haciendo scroll: solo cuenta el que SÍ puede pegarse (su contenedor es más alto
//                       que él y ningún antepasado tiene overflow, que anularía el sticky) y se mueve con el viewport.
//   axe_<regla>         axe-core 4.14.0 (MPL-2.0) sobre la página pintada: UNA métrica por regla, con el número de nodos que la incumplen
//                       (WCAG 2.0, 2.1 y 2.2 A/AA más buenas prácticas; ver `AXE_ETIQUETAS`). Tapa lo que nada de lo de arriba mira: ARIA
//                       (roles, nombres, valores, ids a los que apunta), nombres que no contienen el texto visible (2.5.3), regiones con
//                       scroll que el teclado no alcanza. En la baseline van dentro de `axe`, solo las reglas con algo; la que falta vale 0,
//                       así que una regla nueva en una ruta SUBE. Nació de la cata del 13-nov-2026 sobre helpmiriam.com (13 reglas, tres
//                       críticas: deslizadores de /datos sin `aria-valuenow` y el listbox del diagrama de fenotipo del mapa, con
//                       `role=button` dentro y un `aria-activedescendant` a un id inexistente). Corre con la página como la mide MEDIR
//                       (scroll 0, animaciones apagadas) y sin iframes. Su `color-contrast` se solapa con `contraste` y no mide lo mismo
//                       (axe deja como «incompleto», y aquí no cuenta, lo que no sabe resolver: degradados, imágenes, texto tapado).
//
// Y tres comprobaciones SIN baseline (o cumplen o no): el visor 3D de /lesiones con WebGL por software (ver `VISOR_3D`); `.rejilla-par` a 390 px, con un SVG de 700 px dentro, no ensancha la columna del texto; y el cielo de
// /links a 1024, 1280, 1440 y 1920 px (desde `lg`) deja ver la estrella coral «tú» (al menos el 90 % de su área, sin el avatar ni nada encima) y la
// guía dentro de su caja, y en las cajas anchas (1440 y 1920) las once ancladas (lote 3, A36). Por debajo de `lg` no se afirma nada: ahí la «tú» sigue detrás del
// avatar (a 375 px se ve un 0,6 %, a 768 un 4,3 %; arreglarlo toca la composición del móvil).
// Y dos más, también sin baseline (T3-CIERRE, 26-oct-2026; ver `BARRA_ULTIMO` y `PROSA_LEGAL`): en /equipo, la barra «Lo último» no crece (39 px) y su zona pulsable mide 44 px
// de verdad (`elementFromPoint`, no solo el `::after` que R10 cuenta) sin tapar el borde de ningún control de la cabecera; y en /privacidad, el `<h3>` suelto de la prosa legal es el
// rol `.h4-tarjeta` (17 px, Hanken 700) con 32 px de aire arriba y 12 abajo, y el `<h2>` de capítulo es mayor. Los dos corren a 390 y 1280 px.
//
// No mide el texto sobre degradados ni sobre imágenes (se salta cualquier nodo con un ANTEPASADO con background-image; el degradado del
// propio nodo, el marcador de los enlaces en línea, sí se mide sobre su color de fondo y los de sus antepasados),
// ni los visores 3D con WebGL (se miden sin él, para que el recuento no dependa de la GPU de cada máquina), ni dispositivo real: es emulación de Chrome, y hover pegado, zoom de iOS y safe-area quedan «sin verificar en teléfono».
//
//   pnpm exec nuxt generate && pnpm test:diseno-render
//   pnpm test:diseno-render --actualizar           graba la baseline (solo si nada sube)
//   pnpm test:diseno-render --actualizar --absorber   además admite las RUTAS NUEVAS (las que la baseline no conoce) y las MÉTRICAS NUEVAS (las que
//                                                  su ruta aún no trae) con el recuento que traen; jamás sube un recuento conocido. Igual que `pnpm test:diseno --absorber`: una ruta nueva que
//                                                  entra en RUTAS no puede «bajar» desde un 0 que nunca existió.
//   pnpm test:diseno-render --rutas /,/datos       solo esas rutas (no compara la baseline)
//   pnpm test:diseno-render --rutas / --visor      además, la comprobación del visor 3D de /lesiones (con `--rutas` sola no corre: levanta un segundo Chrome)
//   pnpm test:diseno-render --detalle              imprime los primeros ejemplos de cada recuento
//   pnpm test:diseno-render --canario              el canario de `recorte_1412`: siembra siete recortes de verdad en `main` (uno por camino
//                                                  del detector, incluida una dentro de un <details> cerrado) y exige que cuente los seis que
//                                                  pierden texto, no el que se desliza, y que vuelva a su recuento al quitarlos. Sin canario no
//                                                  hay prueba de que la métrica mida algo.
//                                                  `--rutas <ruta>` y `--ancho <px>` eligen dónde (por defecto, / a 1280). No compara baseline.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { abrirNavegador, ROOT } from './lib/navegador-cdp.mjs'

const RUTA_BASELINE = join(import.meta.dirname, 'diseno-render-baseline.json')
export const RUTAS = [
  '/', '/ciencia', '/ciencia/evidencia', '/colabora', '/contacto', '/datos', '/equipo', '/gastos', '/gracias',
  '/laminillas', '/lesiones', '/links', '/mapa-metastasis', '/marcas', '/prensa', '/timeline', '/celula-a-celula',
  '/celula-a-celula/explorar', '/aviso-legal', '/privacidad', '/cookies', '/guia-de-estilo',
  // T2a (24-oct-2026): las tres páginas que volvieron a la vida (el mapa ya estaba)
  '/herramientas', '/reservorio', '/historia',
  // 24-dic-2026: la herramienta del hígado (cortes del TC en canvas 2D; el 3D se mide sin WebGL, como los demás visores)
  '/higado',
  // D1: vitrina visual (Cielo y Dias) fuera de /datos
  '/datos/otra-vista', '/en/data/another-view',
  // La página de una sola acción para quien trabaja en esto, en los dos idiomas: lleva el formulario en una sola columna.
  '/expertos', '/en/experts',
  // T3-BARRIDO: las páginas en inglés más largas y el pie, que se pinta en todas (la palabra inglesa del pie es más corta: «Team», «Press», «Slides»)
  '/en', '/en/science', '/en/science/evidence', '/en/data', '/en/tools', '/en/team',
  // T3-BARRIDO (revisión): el espejo EN de cada página que toca la tanda. Un chip «All» de 37 px de ancho en /en/mapa-metastasis (en español, «Todos», mide más de 44)
  // no lo veía ninguna ruta de esta lista.
  '/en/mapa-metastasis', '/en/timeline', '/en/collaborate', '/en/contact', '/en/expenses', '/en/brands', '/en/press', '/en/lesiones', '/en/reservorio',
]
// 320 es el ancho que pide WCAG 1.4.10 (reflow) y el que da un zoom del 400 % sobre 1280; 360 y 390 son los dos teléfonos
// reales más comunes y 768, la tableta en vertical. Con solo 390 y 1280, el desborde del captcha de /contacto a 360 px
// (54 px fuera a 320, 14 a 360; medido el 2-nov-2026 en helpmiriam.com) pasaba el CI en verde.
const ANCHOS = [320, 360, 390, 768, 1280]
// Las comprobaciones sin baseline que nacieron con dos anchos (T3-CIERRE) siguen con los suyos: miran un alto y un
// interlineado, no el reflow, y repetirlas en cinco anchos solo alargaría el CI.
const ANCHO_MOVIL = 390
const ANCHOS_AUX = [ANCHO_MOVIL, 1280]
const METRICAS = ['desborde', 'desborde_oculto', 'h1_borde', 'texto_bajo_suelo', 'texto_svg_bajo_suelo', 'objetivos_pequenos', 'objetivos_svg', 'contraste', 'foco_tapado', 'linea_larga', 'sticky_tapado', 'recorte_1412']
const PASOS_TAB = 14
// axe-core (axe_<regla>, ver la cabecera): las reglas de WCAG 2.0, 2.1 y 2.2 A/AA más las buenas prácticas, las mismas de la cata
// del 13-nov-2026. Se inyecta en cada página tal cual sale de node_modules; no hace llamadas de red propias.
const AXE_FUENTE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const AXE_ETIQUETAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa', 'best-practice']
// `iframes: false`: un iframe de otro origen (un vídeo) no contesta a axe y la pasada esperaría a su tiempo límite.
// `preload: false`: sin ella axe vuelve a pedir las hojas de estilo; solo la usa una regla (css-orientation-lock) y así no depende del servidor.
const AXE_CORRER = `(async () => {
  const r = await axe.run(document, { runOnly: { type: 'tag', values: ${JSON.stringify(AXE_ETIQUETAS)} }, resultTypes: ['violations'], iframes: false, preload: false })
  const por = {}, ej = {}
  for (const v of r.violations) {
    por[v.id] = v.nodes.length
    ej['axe_' + v.id] = v.nodes.slice(0, 6).map((n) => (n.impact || v.impact || '?') + ' · ' + n.target.join(' ') + ' · ' + (n.failureSummary || '').replace(/\\s+/g, ' ').slice(0, 160))
  }
  return { por, ej }
})()`
// Nombre corto de cada métrica en la línea de salida (con slice(0, 8), «desborde» y «desborde_oculto», u «objetivos_pequenos» y «objetivos_svg», salían iguales).
const ETIQUETA = { desborde: 'desborde', desborde_oculto: 'desb_ocu', h1_borde: 'h1_borde', texto_bajo_suelo: 'txt_bajo', texto_svg_bajo_suelo: 'txt_svg', objetivos_pequenos: 'obj_peq', objetivos_svg: 'obj_svg', contraste: 'contraste', foco_tapado: 'foco_tap', linea_larga: 'lin_larg', sticky_tapado: 'sticky', recorte_1412: 'rec_1412' }

/** Corre dentro de la página. Devuelve recuentos y los primeros ejemplos de cada uno. */
const MEDIR = `(() => {
  const ej = { desborde_oculto: [], texto_bajo_suelo: [], texto_svg_bajo_suelo: [], objetivos_pequenos: [], objetivos_svg: [], contraste: [], linea_larga: [], sticky_tapado: [] }
  const cuenta = { desborde: 0, desborde_oculto: 0, h1_borde: 0, texto_bajo_suelo: 0, texto_svg_bajo_suelo: 0, objetivos_pequenos: 0, objetivos_svg: 0, contraste: 0, linea_larga: 0, sticky_tapado: 0 }
  const lienzo = document.createElement('canvas'); lienzo.width = lienzo.height = 1
  const cx = lienzo.getContext('2d', { willReadFrequently: true })
  const rgba = (css) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2] }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const nombre = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' «' + (e.textContent || '').trim().slice(0, 24) + '»'
  const visible = (e, r) => r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'
  const srOnly = (r, cs) => cs.position === 'absolute' && (r.width <= 2 || r.height <= 2)
  const enSvg = (e) => !!e.closest('svg')

  // desborde
  if (document.documentElement.scrollWidth > innerWidth + 1) cuenta.desborde = 1

  // desborde oculto: una caja que se sale por la derecha y que ningún contenedor de scroll o de recorte más estrecho que la ventana explica. Se cuenta la más
  // externa (si su padre ya se sale, el hijo no suma).
  const clipEstrecho = (el) => {
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const o = getComputedStyle(a).overflowX
      if (o === 'auto' || o === 'scroll') return true // se desliza: llega a todo (la galería de /laminillas ocupa la ventana entera y se desliza)
      if ((o === 'hidden' || o === 'clip') && a.getBoundingClientRect().width < innerWidth - 2) return true // recorte dentro de una caja más estrecha que la ventana
    }
    return false
  }
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) || el.closest('[aria-hidden="true"]')) continue
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || r.right <= innerWidth + 1.5 || clipEstrecho(el)) continue
    const p = el.parentElement
    if (p && p !== document.body && p.getBoundingClientRect().right > innerWidth + 1.5 && getComputedStyle(p).display !== 'none') continue
    cuenta.desborde_oculto++
    if (ej.desborde_oculto.length < 6) ej.desborde_oculto.push('right ' + Math.round(r.right) + ' > ' + innerWidth + ', ' + Math.round(r.width) + 'px de ancho ' + nombre(el))
  }

  // H1 bajo el logo
  const logo = document.querySelector('header a[href="/"], header a[href="/en"], header a')
  const h1 = document.querySelector('main h1, h1')
  if (logo && h1) {
    const rh = h1.getBoundingClientRect()
    if (rh.width > 2 && Math.abs(rh.left - logo.getBoundingClientRect().left) > 1) cuenta.h1_borde = 1
  }

  // fondo aplanado de un elemento. Se salta (null) lo que tenga una imagen o un degradado en un ANTEPASADO, porque detrás del texto
  // hay algo que no se puede aplanar a un color. El degradado del PROPIO nodo no lo salta: es el marcador de .link-inline y
  // .prose a (background-size 0 % en reposo), y saltárselo dejaba sin medir justo la clase de elemento que más contraste pierde
  // (revisión de la fase DS: un enlace a 2,88:1 en /guia-de-estilo salía con contraste 0 y el CI en verde).
  const fondoDe = (e) => {
    let capas = []
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n)
      if (n !== e && n !== document.body && n !== document.documentElement && cs.backgroundImage !== 'none') return null
      const c = rgba(cs.backgroundColor)
      if (c[3] > 0) capas.push(c)
      if (c[3] >= 1) break
    }
    let base = rgba(getComputedStyle(document.documentElement).backgroundColor)
    if (base[3] < 1) base = [255, 255, 255, 1]
    for (let i = capas.length - 1; i >= 0; i--) { const c = capas[i]; base = [0, 1, 2].map((k) => c[k] * c[3] + base[k] * (1 - c[3])).concat([1]) }
    return base
  }
  const opacidad = (e) => { let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return o }

  // cabecera fija: solo cuenta si su posición es sticky o fixed (en /datos es relative y se va con el scroll).
  const cabCand = document.querySelector('[data-cabecera-fija]') || document.querySelector('header')
  const cabEsFija = !!cabCand && ['sticky', 'fixed'].includes(getComputedStyle(cabCand).position)
  const cabecera = cabEsFija ? cabCand : null
  const cabBorde = cabecera ? cabecera.getBoundingClientRect().bottom : 0
  // ¿Se pega de verdad al viewport? Un antepasado con overflow (auto, scroll o hidden) es su contenedor de scroll y el sticky no llega a
  // pegarse a la ventana; y si su contenedor no es más alto que él, no tiene recorrido para pegarse.
  const sePegaAlViewport = (e) => {
    for (let a = e.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const o = getComputedStyle(a)
      if (/(auto|scroll|hidden)/.test(o.overflowX + ' ' + o.overflowY)) return false
    }
    const p = e.parentElement
    return !!p && p.getBoundingClientRect().height > e.getBoundingClientRect().height + 1
  }

  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT)
  let n
  while ((n = w.nextNode())) {
    if (enSvg(n) || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(n.tagName)) continue
    const cs = getComputedStyle(n)
    const r = n.getBoundingClientRect()
    if (!visible(n, r) || srOnly(r, cs)) continue
    if (n.disabled || n.getAttribute('aria-disabled') === 'true') continue // un control deshabilitado está exento de contraste y de tamaño
    if (cs.position === 'sticky' && cabecera && !n.closest('[data-cabecera-fija], header')) {
      const arriba = parseFloat(cs.top)
      if (!Number.isNaN(arriba) && arriba < cabBorde - 1 && sePegaAlViewport(n)) { cuenta.sticky_tapado++; if (ej.sticky_tapado.length < 6) ej.sticky_tapado.push('top ' + Math.round(arriba) + 'px < cabecera ' + Math.round(cabBorde) + 'px ' + nombre(n)) }
    }
    const propio = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().length > 0)

    if (propio) {
      // texto bajo el suelo
      const fs = parseFloat(cs.fontSize)
      const mono = /mono|jetbrains/i.test(cs.fontFamily) && cs.textTransform === 'uppercase'
      if (fs < 12 || (fs < 13 && !mono)) { cuenta.texto_bajo_suelo++; if (ej.texto_bajo_suelo.length < 6) ej.texto_bajo_suelo.push(fs + 'px ' + nombre(n)) }
      // contraste
      const fondo = fondoDe(n)
      if (fondo && opacidad(n) > 0.05) {
        const fg = rgba(cs.color)
        const o = opacidad(n)
        const a = fg[3] * o
        const color = [0, 1, 2].map((k) => fg[k] * a + fondo[k] * (1 - a))
        const grande = fs >= 24 || (fs >= 18.66 && parseInt(cs.fontWeight) >= 700)
        const rr = ratio(color, fondo)
        if (rr < (grande ? 3 : 4.5)) { cuenta.contraste++; if (ej.contraste.length < 6) ej.contraste.push(rr.toFixed(2) + ' ' + nombre(n)) }
      }
    }

    // objetivos táctiles
    const interactivo = n.matches('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=radio], [role=checkbox], [role=switch]')
    if (interactivo && r.right > 0 && r.left < innerWidth + 1 && !n.closest('.skip-link, .sr-only') && !n.classList.contains('skip-link')) {
      let enFrase = false
      if (n.tagName === 'A' && cs.display === 'inline') {
        const pariente = n.parentElement
        const otro = [...pariente.childNodes].filter((c) => c !== n && (c.nodeType === 3 ? c.textContent.trim().length > 2 : (c.nodeType === 1 && getComputedStyle(c).display === 'inline'))).length
        enFrase = otro > 0
      }
      // La zona pulsable también es la de un ::before o ::after absoluto y con ratón (el patrón del botón de descargar la imagen clave del mapa: dibujo de 28 px,
      // zona de 44 con inset de -8 px). Se mide su caja real (getComputedStyle da el ancho y el alto usados de un pseudo posicionado); un pseudo con
      // pointer-events none es decoración y no cuenta.
      let ancho = r.width, alto = r.height
      for (const q of ['::before', '::after']) {
        const ps = getComputedStyle(n, q)
        if (ps.content === 'none' || ps.display === 'none' || ps.position !== 'absolute' || ps.pointerEvents === 'none') continue
        ancho = Math.max(ancho, parseFloat(ps.width) || 0); alto = Math.max(alto, parseFloat(ps.height) || 0)
      }
      if (!enFrase && (alto < 43.5 || ancho < 43.5)) { cuenta.objetivos_pequenos++; if (ej.objetivos_pequenos.length < 6) ej.objetivos_pequenos.push(Math.round(ancho) + 'x' + Math.round(alto) + ' ' + nombre(n)) }
    }
  }

  // texto dentro de un SVG, a su tamaño de pantalla (el recorrido de arriba salta todo lo que cuelga de un <svg>)
  for (const t of document.querySelectorAll('svg text')) {
    if (!(t.textContent || '').trim()) continue
    const r = t.getBoundingClientRect()
    const cs = getComputedStyle(t)
    if (!visible(t, r) || cs.display === 'none') continue
    const ctm = t.getScreenCTM()
    if (!ctm) continue
    const escala = Math.sqrt(Math.abs(ctm.a * ctm.d - ctm.b * ctm.c)) // escala de área: vale también si el SVG se gira
    const fs = parseFloat(cs.fontSize) * escala
    const mono = /mono|jetbrains/i.test(cs.fontFamily) && cs.textTransform === 'uppercase'
    if (fs < 12 || (fs < 13 && !mono)) { cuenta.texto_svg_bajo_suelo++; if (ej.texto_svg_bajo_suelo.length < 6) ej.texto_svg_bajo_suelo.push(fs.toFixed(1) + 'px ' + nombre(t)) }
  }

  // controles dentro de un SVG: el recorrido de arriba salta todo lo que cuelga de un <svg>. Umbral de WCAG 2.5.8 (24 px), no los 44 de la marca.
  for (const c of document.querySelectorAll('svg [role=button], svg [role=tab], svg a[href]')) {
    const r = c.getBoundingClientRect()
    const cs = getComputedStyle(c)
    if (!visible(c, r) || cs.display === 'none' || c.getAttribute('aria-disabled') === 'true') continue
    if (r.width < 23.5 || r.height < 23.5) { cuenta.objetivos_svg++; if (ej.objetivos_svg.length < 6) ej.objetivos_svg.push(Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + nombre(c)) }
  }

  // línea larga: se agrupa el texto por su bloque (el antepasado más cercano que no es en línea) y se cuentan los caracteres de cada línea
  // PINTADA con Range. Una línea nueva empieza cuando un carácter cae más de media altura por debajo del anterior.
  const LINEA_MAX = 90
  const bloques = new Map()
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let tn
  while ((tn = tw.nextNode())) {
    if (!tn.textContent.trim()) continue
    const padre = tn.parentElement
    if (!padre || padre.closest('svg, script, style, noscript, pre, table, textarea, [aria-hidden="true"], .sr-only')) continue
    let b = padre
    while (b && b !== document.body && /^(inline|contents)$/.test(getComputedStyle(b).display)) b = b.parentElement
    if (!b || b === document.body) continue
    if (!bloques.has(b)) bloques.set(b, [])
    bloques.get(b).push(tn)
  }
  const rango = document.createRange()
  for (const [b, nodos] of bloques) {
    const rb = b.getBoundingClientRect()
    const cb = getComputedStyle(b)
    if (!visible(b, rb) || cb.display === 'none') continue
    let total = 0
    for (const t of nodos) total += t.textContent.length
    if (total <= LINEA_MAX) continue
    if (rb.width < LINEA_MAX * parseFloat(cb.fontSize) * 0.36) continue // ni con el carácter más estrecho caben 90 en esa anchura
    let max = 0, actual = 0, arriba = null
    for (const t of nodos) {
      const txt = t.textContent
      for (let i = 0; i < txt.length; i++) {
        rango.setStart(t, i); rango.setEnd(t, i + 1)
        const q = rango.getClientRects()
        if (!q.length || (q[0].width === 0 && q[0].height === 0)) continue
        if (arriba !== null && q[0].top > arriba + q[0].height * 0.5) { if (actual > max) max = actual; actual = 0 }
        arriba = q[0].top
        actual++
      }
    }
    if (actual > max) max = actual
    if (max > LINEA_MAX) { cuenta.linea_larga++; if (ej.linea_larga.length < 8) ej.linea_larga.push(max + ' car. en ' + Math.round(rb.width) + 'px (' + cb.fontSize + ') ' + nombre(b)) }
  }
  return { cuenta, ej }
})()`

// recorte_1412: el texto que DEJA DE VERSE con las cuatro reglas de WCAG 1.4.12 (text spacing) puestas. Corre al final de
// cada medición, en su propia llamada, y DESHACE los estilos: ninguna otra métrica los ve (si alguna se mueve, la
// inyección está tocando lo que no debe).
const RECORTE_1412 = `(async () => {
  const CANARIO = __CANARIO__
  // Las cuatro reglas del criterio. Se imponen sobre main, header y footer; el texto de un <svg> queda fuera, porque no
  // reflúa como una caja CSS (su suelo lo mira texto_svg_bajo_suelo).
  // Son los valores EXACTOS de la prueba de referencia de WCAG y no un «al menos»: donde la web ya pone más (las cejas en
  // mono a 0,2em de letra, los titulares a 1,6 de interlineado) esto BAJA el valor, y un texto más corto o más bajo no
  // puede crear un recorte que no existiera. Subestima, nunca infla, que es el lado seguro de un ratchet. Y está MEDIDO:
  // contra una inyección de solo subir, los recuentos son idénticos en 11 pares de ruta y ancho (ver la cabecera).
  const CSS = 'main, header, footer, main *:not(svg, svg *), header *:not(svg, svg *), footer *:not(svg, svg *) { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } main p, header p, footer p { margin-bottom: 2em !important }'
  const raices = [...document.querySelectorAll('main, header, footer')]
  if (!raices.length) return { cuenta: 0, ej: [], tipos: { alto: 0, ancho: 0, elipsis: 0, solape: 0 } }
  const FUERA = 'svg, script, style, noscript, textarea, [aria-hidden="true"], .sr-only'
  const nombre = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' «' + (e.textContent || '').trim().slice(0, 24) + '»'
  const corta = (v) => v === 'hidden' || v === 'clip'
  // Lo que RECORTA LO PINTADO no es solo hidden y clip: en un contenedor que se desliza, lo que queda fuera de la vista
  // tampoco se pinta ahí. Sin esto, el texto de una pieza deslizable (la galería de /laminillas, .tabla-scroll) salía
  // «solapado» con lo que hay debajo de la caja, que es un falso positivo (lo cazó la siembra (e) del canario).
  const recortaPintura = (v) => v === 'hidden' || v === 'clip' || v === 'auto' || v === 'scroll'
  // ¿Se PINTA esto? Lo decide el navegador, no tres propiedades a mano. Un <details> CERRADO deja su contenido con
  // display: block, visibility: visible y content-visibility: visible —nada que mirar en el estilo calculado— y el
  // texto de dentro sigue devolviendo sus líneas con getClientRects(). Al crecer la página, ese texto invisible
  // empezaba a pisar al de al lado y la métrica lo contaba: era 279 de los 280 de /mapa-metastasis. checkVisibility()
  // devuelve false ahí (medido), y con las dos opciones añade el visibility: hidden y la opacidad 0 de CUALQUIER
  // antepasado (que no se hereda en el estilo calculado, así que mirar el nodo no basta). No se pasa
  // «contentVisibilityAuto»: dejaría sin medir todo lo que está bajo el pliegue de una caja con content-visibility:
  // auto (hoy la web no usa ninguna).
  // Los <details> ya no llegan aquí cerrados: se abren antes de los dos escaneos (ver más abajo), así que este filtro
  // los deja pasar y lo que sigue tapando es lo demás —la opacidad 0, el visibility: hidden, el display: none y el
  // panel que un <details> abierto siga escondiendo por dentro.
  const SE_PINTA = { opacityProperty: true, visibilityProperty: true }
  const sePinta = (e) => e.checkVisibility(SE_PINTA)
  const relleno = (e, cs) => { const r = e.getBoundingClientRect(); const b = (k) => parseFloat(cs['border' + k + 'Width']) || 0; return { left: r.left + b('Left'), top: r.top + b('Top'), right: r.right - b('Right'), bottom: r.bottom - b('Bottom') } }
  const ids = new Map()
  let nid = 0
  const id = (e) => { let v = ids.get(e); if (v === undefined) ids.set(e, (v = ++nid)); return v }

  // Un escaneo: las cajas de las que se sale su propio texto y los pares de textos que se pisan.
  const escanear = () => {
    // La caja donde de verdad se ve lo que hay dentro de un elemento: la de relleno de cada antepasado que recorta,
    // intersecada, y solo en el eje que recorta (overflow-x: hidden deja el otro eje en auto, así que no recorta en él).
    const visibles = new Map()
    const cajaVisible = (e) => {
      if (visibles.has(e)) return visibles.get(e)
      const p = e.parentElement
      let c = p && p !== document.documentElement ? cajaVisible(p) : { left: -1e7, top: -1e7, right: 1e7, bottom: 1e7 }
      const cs = getComputedStyle(e)
      if (recortaPintura(cs.overflowX) || recortaPintura(cs.overflowY)) {
        const r = relleno(e, cs)
        c = {
          left: recortaPintura(cs.overflowX) ? Math.max(c.left, r.left) : c.left,
          right: recortaPintura(cs.overflowX) ? Math.min(c.right, r.right) : c.right,
          top: recortaPintura(cs.overflowY) ? Math.max(c.top, r.top) : c.top,
          bottom: recortaPintura(cs.overflowY) ? Math.min(c.bottom, r.bottom) : c.bottom,
        }
      }
      visibles.set(e, c)
      return c
    }
    // El antepasado fijo o pegajoso de cada elemento. Dos textos de contenedores fijos DISTINTOS se pisan o no según el
    // scroll (la barra fija de apoyo del móvil se pondría encima de media página), y eso no lo decide 1.4.12.
    const fijos = new Map()
    const fijoDe = (e) => {
      if (fijos.has(e)) return fijos.get(e)
      const p = e.parentElement
      const v = /^(fixed|sticky)$/.test(getComputedStyle(e).position) ? e : p && p !== document.documentElement ? fijoDe(p) : null
      fijos.set(e, v)
      return v
    }

    // 1. Las líneas de texto PINTADAS, con el elemento del que cuelga cada una.
    const lineas = []
    for (const raiz of raices) {
      const tw = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT)
      let t
      while ((t = tw.nextNode())) {
        if (!t.textContent.trim()) continue
        const p = t.parentElement
        if (!p || p.closest(FUERA)) continue
        if (!sePinta(p)) continue
        const rango = document.createRange()
        rango.selectNodeContents(t)
        for (const q of rango.getClientRects()) {
          if (q.width < 1 || q.height < 1) continue
          lineas.push({ el: p, q })
        }
      }
    }

    // 2. Cajas que recortan y de las que se sale TEXTO. Dispara scrollHeight/scrollWidth (que salta también con overflow
    // visible: medido, de ahí el filtro por el modo de cada eje) y además se exige que lo que asome sea una línea de texto
    // de verdad, no un adorno desbordado. html y body quedan fuera: lo que se sale de la PÁGINA ya lo cuentan «desborde»
    // y «desborde_oculto», y la raíz lleva overflow-x: clip de serie.
    const cajas = new Map()
    for (const raiz of raices) {
      for (const el of [raiz, ...raiz.querySelectorAll('*')]) {
        if (!el.matches('main, header, footer') && el.closest(FUERA)) continue
        if (!sePinta(el)) continue
        const cs = getComputedStyle(el)
        const cy = corta(cs.overflowY)
        const cx = corta(cs.overflowX)
        if (!cy && !cx) continue
        const r = el.getBoundingClientRect()
        if (r.width < 2 || r.height < 2) continue
        const alto = cy && el.scrollHeight > el.clientHeight + 1
        const ancho = cx && el.scrollWidth > el.clientWidth + 1
        if (!alto && !ancho) continue
        const caja = relleno(el, cs)
        // Lo que recortan las cajas que hay ENTRE el dueño del texto y esta: si un recorte de dentro ya esconde esa
        // línea, la pérdida es de aquél y no de ésta, y contar las dos sería contar dos veces la misma línea perdida.
        // Solo se calcula para las líneas que ya asoman, que son pocas.
        const entre = (te) => {
          let c = { left: -1e7, top: -1e7, right: 1e7, bottom: 1e7 }
          for (let n = te; n && n !== el; n = n.parentElement) {
            const cz = getComputedStyle(n)
            if (!recortaPintura(cz.overflowX) && !recortaPintura(cz.overflowY)) continue
            const r2 = relleno(n, cz)
            if (recortaPintura(cz.overflowX)) { c.left = Math.max(c.left, r2.left); c.right = Math.min(c.right, r2.right) }
            if (recortaPintura(cz.overflowY)) { c.top = Math.max(c.top, r2.top); c.bottom = Math.min(c.bottom, r2.bottom) }
          }
          return c
        }
        // La geometría primero y el parentesco después: comparar dos flotantes es mucho más barato que recorrer el
        // árbol, y la gran mayoría de las líneas de la página no asoman por esta caja.
        for (const { el: te, q } of lineas) {
          let porAlto = alto && q.bottom > caja.bottom + 1
          let porAncho = ancho && q.right > caja.right + 1
          if (!porAlto && !porAncho) continue
          if (te !== el && !el.contains(te)) continue
          if (te !== el) {
            const c = entre(te)
            if (porAlto) porAlto = Math.min(q.bottom, c.bottom) > caja.bottom + 1
            if (porAncho) porAncho = Math.min(q.right, c.right) > caja.right + 1
            if (!porAlto && !porAncho) continue
          }
          if (porAlto) { cajas.set(el, { tipo: 'alto', detalle: el.scrollHeight + ' > ' + el.clientHeight + ' px de alto' }); break }
          cajas.set(el, { tipo: cs.textOverflow === 'ellipsis' ? 'elipsis' : 'ancho', detalle: el.scrollWidth + ' > ' + el.clientWidth + ' px de ancho' })
          break
        }
      }
    }

    // 3. Textos que se pisan. Cada línea se recorta ANTES a su caja visible: sin eso, la línea que ya cuenta como recorte
    // volvería a contar como solape con lo que hay pintado debajo del recorte. Barrido ordenado por «top» y no n² : en
    // /mapa-metastasis (29 000 px de alto) hay miles de líneas y esto corre 2 veces en cada una de las 210 claves.
    const pares = new Map()
    const lista = []
    for (const { el, q } of lineas) {
      const c = cajaVisible(el)
      const v = { left: Math.max(q.left, c.left), top: Math.max(q.top, c.top), right: Math.min(q.right, c.right), bottom: Math.min(q.bottom, c.bottom) }
      if (v.right - v.left < 2 || v.bottom - v.top < 2) continue
      lista.push({ el, q: v })
    }
    lista.sort((a, b) => a.q.top - b.q.top)
    for (let i = 0; i < lista.length; i++) {
      const A = lista[i]
      for (let j = i + 1; j < lista.length; j++) {
        const B = lista[j]
        if (B.q.top >= A.q.bottom - 2) break // ordenadas por top: ninguna de las siguientes llega a pisar a A
        if (A.el === B.el || A.el.contains(B.el) || B.el.contains(A.el)) continue
        const sx = Math.min(A.q.right, B.q.right) - Math.max(A.q.left, B.q.left)
        const sy = Math.min(A.q.bottom, B.q.bottom) - Math.max(A.q.top, B.q.top)
        if (sx <= 2 || sy <= 2) continue // dos palabras vecinas en la misma línea se tocan por décimas de píxel
        if (fijoDe(A.el) !== fijoDe(B.el)) continue
        const a = id(A.el)
        const b = id(B.el)
        const clave = Math.min(a, b) + '|' + Math.max(a, b)
        if (!pares.has(clave)) pares.set(clave, { a: A.el, b: B.el, sx: Math.round(sx), sy: Math.round(sy) })
      }
    }
    return { cajas, pares }
  }

  // Canario (--canario): siete siembras, una por camino del detector. Sin él no hay prueba de que la métrica mida algo.
  // (a) alto fijo que cabe justo con overflow: hidden → cuenta  (b) igual con clip → cuenta
  // (c) nowrap + ellipsis con el ancho justo + 2 px → cuenta    (d) caja de alto fijo con overflow visible seguida de un
  // párrafo → cuenta como solape (los DOS elementos)            (e) igual que (a) con overflow: auto → NO cuenta
  // (f) nowrap + overflow: hidden y SIN elipsis → cuenta como «ancho», que es una rama distinta de la de la elipsis
  // (g) igual que (a) dentro de un <details> CERRADO → cuenta, y es la siembra del camino nuevo (la apertura de abajo)
  if (CANARIO) {
    const madre = raices.find((r) => r.tagName === 'MAIN') || raices[0]
    const linea = 'Palabras de relleno para que la caja del canario lleve varias líneas de texto de verdad y se pueda medir el recorte. '
    const caja = (ov) => {
      const d = document.createElement('div')
      d.className = 'canario-1412'
      d.style.cssText = 'width:300px;font-size:16px;line-height:1.2'
      d.innerHTML = '<p style="margin:0;font-size:16px;line-height:1.2">' + linea + linea + '</p>'
      madre.appendChild(d)
      d.style.height = d.scrollHeight + 'px' // cabe justo: con 1,2 no se sale, con 1,5 sí
      d.style.overflow = ov
      return d
    }
    caja('hidden')
    caja('clip')
    caja('auto')
    const elip = document.createElement('div')
    elip.className = 'canario-1412'
    elip.style.cssText = 'font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:max-content'
    elip.textContent = linea
    madre.appendChild(elip)
    elip.style.width = Math.ceil(elip.getBoundingClientRect().width) + 2 + 'px'
    // (f) nowrap + overflow: hidden y SIN text-overflow: es el camino «ancho», que no tenía siembra. Sin ella, una
    // regresión que solo rompiera esa rama no la cazaba el canario: saldría como una BAJA en la única clave que hoy
    // trae un «ancho» (la cabecera de /mapa-metastasis), y el ratchet avisa, pero el canario decía que todo bien.
    const anc = document.createElement('div')
    anc.className = 'canario-1412'
    anc.style.cssText = 'font-size:16px;white-space:nowrap;overflow:hidden;width:max-content'
    anc.textContent = linea
    madre.appendChild(anc)
    anc.style.width = Math.ceil(anc.getBoundingClientRect().width) + 2 + 'px'
    const sol = document.createElement('div')
    sol.className = 'canario-1412'
    sol.style.cssText = 'width:300px'
    sol.innerHTML = '<div style="overflow:visible;font-size:16px;line-height:1.2">' + linea + '</div><p style="margin:0;font-size:16px;line-height:1.2">Párrafo de debajo, al que el de arriba se le echa encima.</p>'
    madre.appendChild(sol)
    sol.firstElementChild.style.height = sol.firstElementChild.getBoundingClientRect().height + 'px'
    // (g) el MISMO recorte de (a), pero dentro de un <details> CERRADO: es la siembra del camino nuevo. Sin la apertura
    // de abajo no cuenta (cerrado, su texto no se pinta y la métrica lo salta entero); con ella, sí. La caja se mide con
    // el <details> ABIERTO y se cierra después: dentro de uno cerrado no hay maquetación, scrollHeight daría 0, la caja
    // recortaría ya en el «antes» y la resta borraría la siembra, con lo que el canario leería +0 como si el camino
    // estuviera roto.
    const des = document.createElement('details')
    des.className = 'canario-1412'
    des.open = true
    des.innerHTML = '<summary>Canario</summary>'
    const dentro = document.createElement('div')
    dentro.style.cssText = 'width:300px;font-size:16px;line-height:1.2'
    dentro.innerHTML = '<p style="margin:0;font-size:16px;line-height:1.2">' + linea + linea + '</p>'
    des.appendChild(dentro)
    madre.appendChild(des)
    dentro.style.height = dentro.scrollHeight + 'px' // cabe justo: con 1,2 no se sale, con 1,5 sí
    dentro.style.overflow = 'hidden'
    des.open = false
  }

  // Los <details> se abren ANTES del «antes», y los dos escaneos los ven abiertos. Por qué: cerrado, su texto no se
  // pinta —checkVisibility() devuelve false— y la métrica lo saltaba entero, así que ese texto no se medía NI cerrado
  // ni abierto (1 021 nodos en diez rutas, 395 de ellos en /datos; el control positivo de la cabecera los cuenta), y
  // parte de los ceros de la baseline era contenido de desplegable que nadie había comprobado nunca contra 1.4.12.
  // Cerrado nadie lo ve, así que
  // no puede «dejar de verse»; pero una persona SÍ puede abrirlo, y el texto que se recorta ahí es contenido perdido
  // igual que cualquier otro. Abiertos en los DOS escaneos, la resta sigue comparando lo mismo: solo cuenta lo que
  // rompe 1.4.12, no lo que aparece al abrir.
  // Va ANTES del scrollTo a propósito: hay un toggle que hace scroll (el <details id=detalle-foco> del mapa), y así
  // el scrollTo(0, 0) de abajo lo deshace. Se restauran al final, junto con los estilos.
  const cerrados = raices.flatMap((r) => [...r.querySelectorAll('details')]).filter((d) => !d.open)
  for (const d of cerrados) d.open = true
  // El evento toggle se despacha de forma ASÍNCRONA, y hay desplegables con el atributo open enlazado a un ref de Vue. Sin
  // esta espera, lo que un toggle monta llegaría ENTRE el antes y el después y saldría como hallazgo de 1.4.12 sin
  // serlo (comprobado con el control de inyección nula: ver la cabecera).
  if (cerrados.length) await new Promise((r) => setTimeout(r, 250))

  window.scrollTo(0, 0) // BARRA_FIJA deja la página en 700 px: con la barra fuera, todos los anchos miden lo mismo
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  const antes = escanear()
  const estilo = document.createElement('style')
  estilo.textContent = CSS
  document.head.appendChild(estilo)
  // Dos cuadros y una pausa: hay piezas que se recolocan con un ResizeObserver y no en el mismo reflujo.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  await new Promise((r) => setTimeout(r, 150))
  const despues = escanear()
  estilo.remove()
  // Se deshace todo lo que esta llamada tocó: los estilos y los desplegables que estaban cerrados. El toggle del
  // cierre también es asíncrono, así que se le da un tick para que los watchers de Vue lo vean antes de volver.
  for (const d of cerrados) d.open = false
  if (cerrados.length) await new Promise((r) => setTimeout(r, 0))
  for (const c of document.querySelectorAll('.canario-1412')) c.remove()

  // Solo lo que el ANTES no traía: una caja con -webkit-line-clamp o un acordeón a max-height: 0 ya recortaba, y eso no
  // es pérdida causada por 1.4.12. Se cuenta cada ELEMENTO una vez, aunque le pase por dos motivos.
  const tipos = { alto: 0, ancho: 0, elipsis: 0, solape: 0 }
  const tocados = new Set()
  const ej = []
  for (const [el, { tipo, detalle }] of despues.cajas) {
    if (antes.cajas.has(el) || tocados.has(el)) continue
    tocados.add(el)
    tipos[tipo]++
    if (ej.length < 8) ej.push(tipo + ': ' + detalle + ' ' + nombre(el))
  }
  for (const [clave, par] of despues.pares) {
    if (antes.pares.has(clave)) continue
    let nuevos = 0
    for (const el of [par.a, par.b]) {
      if (tocados.has(el)) continue
      tocados.add(el)
      tipos.solape++
      nuevos++
    }
    if (nuevos && ej.length < 14) ej.push('solape: ' + par.sx + ' × ' + par.sy + ' px entre ' + nombre(par.a) + ' y ' + nombre(par.b))
  }
  return { cuenta: tocados.size, ej, tipos }
})()`
const fuenteRecorte = (canario) => RECORTE_1412.replace('__CANARIO__', canario ? 'true' : 'false')

async function pulsarTab(nav) {
  for (const type of ['keyDown', 'keyUp']) {
    await nav.cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 })
  }
  await nav.sleep(60)
}

/** Foco por teclado: ¿queda tapado por la cabecera fija? */
async function focoTapado(nav) {
  await nav.evaluate('window.scrollTo(0, 0); document.activeElement && document.activeElement.blur()')
  let tapados = 0
  const ej = []
  for (let i = 0; i < PASOS_TAB; i++) {
    await pulsarTab(nav)
    const d = await nav.evaluate(`(() => {
      const a = document.activeElement
      if (!a || a === document.body) return null
      if (a.closest('header, [data-cabecera-fija], .skip-link') || a.classList.contains('skip-link')) return { dentro: true }
      const cabCand = document.querySelector('[data-cabecera-fija]') || document.querySelector('header')
      const cab = cabCand && ['sticky', 'fixed'].includes(getComputedStyle(cabCand).position) ? cabCand : null
      const hb = cab ? cab.getBoundingClientRect().bottom : 0
      const r = a.getBoundingClientRect()
      return { dentro: false, top: r.top, bottom: r.bottom, alto: r.height, hb, nombre: a.tagName.toLowerCase() + ' «' + (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 20) + '»' }
    })()`)
    if (!d || d.dentro) continue
    // tapado = más de la mitad del control queda bajo la cabecera
    if (d.top < d.hb && d.bottom - d.hb < d.alto / 2) { tapados++; if (ej.length < 4) ej.push(`top ${Math.round(d.top)} < cabecera ${Math.round(d.hb)}: ${d.nombre}`) }
  }
  return { tapados, ej }
}

// Los visores 3D (/lesiones, /mapa-metastasis, el explorador) pintan un DOM distinto según si el Chrome tiene WebGL: el del Mac
// y el del runner de Linux no coinciden (lo midió el primer run de diseno.yml, 24-oct-2026: solo esas dos rutas daban otro recuento).
// Se mide SIEMPRE sin WebGL, que es el estado que ve quien no puede usarlo, y así el número es el mismo en cualquier máquina.
const SIN_WEBGL = `(() => {
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
    return /webgl/i.test(String(tipo)) ? null : original.call(this, tipo, ...resto)
  }
})()`

// Datos SINTÉTICOS del muro de donantes (revisión del barrido). Nombres inventados; el importe y la fecha, también. Solo en /colabora y /en/collaborate.
const STUB_DONACIONES = `(() => {
  if (!/^\\/(colabora|en\\/collaborate)\\/?$/.test(location.pathname)) return
  const nombres = ['Lucía M.', 'Carlos R. G.', 'Marta', 'Álvaro S.', 'Noelia P. T.', 'Iván', 'Sofía L.', 'Pablo D.', 'Elena V.', 'Jorge C.', 'Irene', 'Hugo B.', 'Clara F.', 'Rubén A.', 'Paula N.', 'Daniel O.', 'Inés', 'Adrián M.', 'Carmen R.', 'Sergio L.', 'Beatriz', 'Óscar T.', 'Laura G.', 'Mario P.', 'Anónimo']
  const importes = [5, 10, 10, 15, 20, 20, 25, 30, 40, 50, 50, 60, 75, 100, 100, 120, 150, 200, 250, 300, 500, 8, 12, 18, 35]
  const donaciones = []
  for (let i = 0; i < 120; i++) donaciones.push({ id: 'sint' + i, name: nombres[i % nombres.length] + (i >= 25 ? ' ' + String.fromCharCode(65 + (i % 26)) + '.' : ''), amount: importes[(i * 7) % importes.length], currencyCode: 'EUR', createdAt: '2026-10-' + String((i % 25) + 1).padStart(2, '0') })
  const campana = { currentAmount: { amount: 97972, currencyCode: 'EUR' }, donationCount: 2339, donationsEnabled: true, origen: 'vivo', actualizado: new Date().toISOString() }
  const original = window.fetch.bind(window)
  window.fetch = (entrada, init) => {
    const url = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || ''
    const json = (d) => Promise.resolve(new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json' } }))
    if (/\\/donations\\.json(\\?|$)/.test(url)) return json(donaciones)
    if (/\\/fundraiser\\.json(\\?|$)/.test(url)) return json(campana)
    return original(entrada, init)
  }
})()`

// El captcha de Cloudflare, con las medidas que publica su documentación (consultada el 2-nov-2026:
// normal 300 × 65, compact 150 × 140, flexible 100 % con un MÍNIMO de 300, × 65). Sin este doble, R10 no ve
// el widget: el build de CI no lleva `NUXT_PUBLIC_TURNSTILE_SITE_KEY`... y con clave haría falta salir a la red.
// El workflow pone la clave de PRUEBAS de Cloudflare (1x00000000000000000000AA) para que el <div> se pinte, y esto
// sustituye al script: `loadScript()` vuelve en cuanto existe `window.turnstile`, así que no hay ninguna petición.
// Lo que importa medir es el ANCHO FIJO: es lo que ensancha la pista que lo contiene y, con ella, la página entera.
// La caja no lleva texto ni controles ni contraste que medir, así que no mueve ningún otro recuento. `flex: none`
// porque el widget de verdad tampoco encoge (su mínimo automático es su propio ancho).
const STUB_TURNSTILE = `(() => {
  const MEDIDAS = { normal: [300, 65, 0], compact: [150, 140, 0], flexible: ['100%', 65, 300] }
  let n = 0
  window.turnstile = {
    render(el, opts) {
      const [ancho, alto, min] = MEDIDAS[(opts && opts.size) || 'normal'] || MEDIDAS.normal
      const caja = document.createElement('div')
      caja.className = 'stub-turnstile'
      caja.setAttribute('aria-hidden', 'true')
      caja.style.cssText = 'width:' + (typeof ancho === 'number' ? ancho + 'px' : ancho) + ';height:' + alto + 'px;flex:none;background:#f9f9f9;border:1px solid #e5e5e5;box-sizing:border-box'
      if (min) caja.style.minWidth = min + 'px'
      const id = 'stub' + ++n
      caja.setAttribute('data-stub-id', id)
      el.appendChild(caja)
      return id
    },
    remove(id) { const c = document.querySelector('.stub-turnstile[data-stub-id="' + id + '"]'); if (c) c.remove() },
    reset() {},
  }
})()`

// La barra fija de apoyo del móvil, tras bajar: sus controles y su texto, medidos como el resto (44 px de alto y de ancho; 13 px como suelo, 12 en mono y mayúsculas).
const BARRA_FIJA = `(async () => {
  for (let i = 0; i < 30 && !document.querySelector('.mobile-support-bar'); i++) await new Promise((r) => setTimeout(r, 100))
  await new Promise((r) => setTimeout(r, 300))
  const b = document.querySelector('.mobile-support-bar')
  if (!b) return { existe: false, pequenos: [], bajoSuelo: [] }
  const nombre = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/ +/).slice(0, 2).join('.') : '') + ' «' + (e.textContent || '').trim().slice(0, 24) + '»'
  const pequenos = [], bajoSuelo = []
  for (const c of b.querySelectorAll('a[href], button')) {
    const r = c.getBoundingClientRect()
    if (r.height < 43.5 || r.width < 43.5) pequenos.push(Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + nombre(c))
  }
  for (const e of [b, ...b.querySelectorAll('*')]) {
    if (![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue
    const cs = getComputedStyle(e)
    const fs = parseFloat(cs.fontSize)
    const mono = /mono|jetbrains/i.test(cs.fontFamily) && cs.textTransform === 'uppercase'
    if (fs < 12 || (fs < 13 && !mono)) bajoSuelo.push(fs + 'px ' + nombre(e))
  }
  return { existe: true, alto: Math.round(b.getBoundingClientRect().height), pequenos, bajoSuelo }
})()`

// `.rejilla-par` en el móvil (revisión del lote 0): una pieza ancha (aquí un SVG de 700 px) no debe ensanchar la columna del texto. Con la pista `auto`
// implícita el texto pasaba a medir 700 px en una ventana de 390; con `minmax(0, 1fr)` conserva el ancho del contenedor. No lleva baseline: o cumple o no.
const REJILLA_PAR = `(() => {
  const w = document.createElement('div'); w.className = 'rejilla-par'
  w.innerHTML = '<div class="measure"><p>Texto de ejemplo en la medida de lectura.</p></div><div><svg width="700" height="40" aria-hidden="true"></svg></div>'
  ;(document.querySelector('main') || document.body).appendChild(w)
  const r = { texto: Math.round(w.children[0].getBoundingClientRect().width), ancho: innerWidth, pista: getComputedStyle(w).gridTemplateColumns }
  w.remove()
  return r
})()`

// El cielo de /links desde `lg` (lote 3, A36). El SVG de la constelación usa un viewBox de 100 × 100 con `slice`: en una caja más ancha que alta solo se ve la
// franja central en vertical, y las dos estrellas protagonistas (la coral «tú», y = 7, y la violeta guía, y = 9) quedaban fuera, arriba (a 1920 px, `.cn-you`
// a -57 px del borde de la página). `Constellation.vue` mide su caja y reparte las posiciones por la franja visible. Pero que quepa en la caja no es que se
// vea: la «tú» cae a unos 97 px del borde de arriba y el avatar de /links empieza a 80, así que quedaba detrás de él (entre un 4 y un 7 % de su área a 1024,
// 1280, 1440 y 1920). Por eso aquí se cuenta lo que se ve de verdad: se muestrea el relleno de la estrella (isPointInFill, en su espacio de 20 × 20) y, de
// cada punto, se mira qué hay encima con elementsFromPoint (el SVG lleva pointer-events: none, así que no sale: solo salen los elementos de la página).
// Tapa lo que sea imagen, titular, párrafo, enlace o botón, y cualquier cosa fija o pegada (la cabecera). Sin baseline: o se ve o no. Hay que esperar al cielo:
// es ClientOnly y se redibuja cuando el ResizeObserver le da la caja.
const CIELO = `(async () => {
  for (let i = 0; i < 50 && !document.querySelector('.cn-you'); i++) await new Promise((r) => setTimeout(r, 100))
  await new Promise((r) => setTimeout(r, 500))
  const svg = document.querySelector('svg.constellation')
  if (!svg) return { error: 'la página no pinta el cielo' }
  const caja = svg.getBoundingClientRect()
  const dentro = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= caja.left - 1 && r.right <= caja.right + 1 && r.top >= caja.top - 1 && r.bottom <= caja.bottom + 1 }
  const anclas = [...document.querySelectorAll('.cn-anchor')]
  const tu = document.querySelector('.cn-you')
  const molde = document.querySelector('#cn-star')
  const m = tu.getScreenCTM()
  const N = 24
  let relleno = 0, libres = 0
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    const p = new DOMPoint(1.6 + ((a + 0.5) * 16.8) / N, 1.6 + ((b + 0.5) * 16.8) / N)
    if (!molde.isPointInFill(p)) continue
    relleno++
    const q = p.matrixTransform(m)
    const tapada = document.elementsFromPoint(q.x, q.y).some((e) => e.matches('img, h1, h2, p, a, button') || ['fixed', 'sticky'].includes(getComputedStyle(e).position))
    if (!tapada) libres++
  }
  return { ancho: innerWidth, proporcion: +(caja.width / caja.height).toFixed(2), tu: dentro(tu), guia: dentro(anclas[0]), anclas: anclas.length, visibles: anclas.filter(dentro).length, tuLibre: relleno ? +((libres / relleno) * 100).toFixed(1) : 0 }
})()`
// Anchos de la comprobación: desde `lg` (1024 px). 1024 y 1280 son cajas ALTAS (la página mide ~1390 px), 1440 casi cuadrada y 1920 ancha.
const ANCHOS_CIELO = [1024, 1280, 1440, 1920]
const TU_LIBRE_MIN = 90

// La barra «Lo último» (LatestUpdateBar), T3-CIERRE (26-oct-2026, decisión D). El enlace mide 25 px de alto en una barra de 39: la zona pulsable de 44 px es un `::after`
// absoluto que cubre desde el borde de arriba de la pantalla y sin que la barra crezca. objetivos_pequenos la cuenta por el recuento (el `::after` mide 44), pero eso solo
// dice que el pseudo existe: aquí se mira lo que un dedo toca de verdad. Con `elementFromPoint` a lo largo de la columna central, la zona pulsable (contigua desde el borde de
// arriba) debe medir al menos 44 px; la barra no puede haber crecido (ALTO_BARRA_MAX, 38,7 px medidos antes del cambio); y la zona no puede tapar ningún control de la cabecera
// de debajo (se pulsa a 1,5 px del borde de arriba de cada uno: si lo recibe el enlace de la barra, le ha robado el clic). Sin baseline: o cumple o no. Se mide en una ruta
// cualquiera con barra (/equipo), a los dos anchos.
const ALTO_BARRA_MAX = 39
const BARRA_ULTIMO = `(() => {
  const barra = document.querySelector('.latest-bar')
  const enlace = document.querySelector('.latest-bar__link')
  if (!barra || !enlace) return { error: 'la página no pinta la barra «Lo último»' }
  window.scrollTo(0, 0)
  const rb = barra.getBoundingClientRect()
  const re = enlace.getBoundingClientRect()
  const x = re.left + re.width / 2
  const dentro = (e) => !!e && (e === enlace || enlace.contains(e))
  // Filas de 1 px de la columna central que reciben el toque del enlace, contiguas a la del medio del enlace (desde 0: más arriba no hay pantalla).
  const fila = (k) => dentro(document.elementFromPoint(x, k + 0.5))
  const k0 = Math.floor(re.top + re.height / 2)
  let k1 = k0, k2 = k0
  if (fila(k0)) { while (k1 > 0 && fila(k1 - 1)) k1--; while (k2 < 150 && fila(k2 + 1)) k2++ }
  const pulsable = fila(k0) ? k2 - k1 + 1 : 0
  const robados = []
  for (const c of document.querySelectorAll('header a[href], header button')) {
    const r = c.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || getComputedStyle(c).visibility === 'hidden') continue
    const sobre = document.elementFromPoint(r.left + r.width / 2, r.top + 1.5)
    if (dentro(sobre)) robados.push((c.textContent || c.getAttribute('aria-label') || c.tagName).trim().slice(0, 20))
  }
  return { ancho: innerWidth, barra: Math.round(rb.height * 10) / 10, enlace: Math.round(re.height * 10) / 10, pulsable, robados }
})()`

// Los <h3> de la prosa legal (T3-CIERRE, decisión G). El plugin de tipografía les daba 20 px en Fraunces (el tamaño de los H2 de capítulo a 375 px: no se distinguía el nivel) y márgenes en
// em de su propio tamaño. main.css los lleva al rol `.h4-tarjeta` (Hanken 700, 17 px) con 32 px de aire arriba y 12 abajo. Se compara con un `.h4-tarjeta` de verdad
// (así sigue al token) y se exige que el H2 de capítulo sea mayor. /privacidad es la única legal con <h3> (dos). Sin baseline.
const PROSA_LEGAL = `(() => {
  const art = document.querySelector('.prose-ink')
  const h3 = art ? [...art.querySelectorAll(':scope > h3')] : []
  const h2 = art ? art.querySelector(':scope > h2') : null
  if (!h3.length || !h2) return { error: 'la página no pinta un <h2> y un <h3> directos dentro de .prose-ink' }
  const rol = document.createElement('p')
  rol.className = 'h4-tarjeta'
  rol.textContent = 'x'
  art.parentElement.appendChild(rol)
  const base = getComputedStyle(rol)
  const esperado = { fontSize: base.fontSize, fontWeight: base.fontWeight, lineHeight: base.lineHeight, fontFamily: base.fontFamily }
  rol.remove()
  const px = (n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n))
  const fallos = []
  for (const h of h3) {
    const s = getComputedStyle(h)
    const corto = (k, v) => (k === 'fontFamily' ? v.split(',')[0] : v)
    for (const k of Object.keys(esperado)) if (s[k] !== esperado[k]) fallos.push(k + ' ' + corto(k, s[k]) + ' en vez de ' + corto(k, esperado[k]) + ' («' + h.textContent.trim().slice(0, 24) + '»)')
    if (parseFloat(s.marginTop) !== px('--sp-32')) fallos.push('margin-top ' + s.marginTop + ' en vez de ' + px('--sp-32') + 'px')
    if (parseFloat(s.marginBottom) !== px('--sp-12')) fallos.push('margin-bottom ' + s.marginBottom + ' en vez de ' + px('--sp-12') + 'px')
  }
  const t2 = parseFloat(getComputedStyle(h2).fontSize), t3 = parseFloat(esperado.fontSize)
  if (!(t2 > t3 + 1)) fallos.push('el <h2> de capítulo (' + t2 + ' px) no es mayor que el <h3> (' + t3 + ' px)')
  return { ancho: innerWidth, h2: t2, h3: t3, n: h3.length, fallos }
})()`

// Los controles del visor 3D de /lesiones (BoneTriView), revisión del barrido (26-oct-2026). Las rutas de arriba se miden SIN WebGL, y los controles del visor solo existen
// con WebGL: el reencuadre medía 30 × 30 y el toggle de la diana 27 de alto, y ningún recuento los veía. Aquí se abre /lesiones a 1280 px con ratón y WebGL por software
// (SwiftShader, como test-celula-explorador-html.mjs) y cada control debe tener una zona pulsable de 44 px: su caja, o un ::before o ::after absoluto sin
// `pointer-events: none` (igual que objetivos_pequenos). Con el dedo ya medían 44 (el bloque táctil de BoneTriView) y no se repite. Sin baseline. Si el visor no llega a
// pintarse, FALLA y lo dice: un «no medido» no es un «cumple». Solo corre en la pasada completa (o con `--visor`), porque levanta un segundo Chrome.
// SIN probar en el Chrome de ubuntu-latest de diseno.yml: el precedente es que test-celula-explorador-html.mjs pinta WebGL por software ahí (e2e.yml, mismo flag). Si el primer
// run falla con «sin medir», es el entorno y no el código: mira antes de tocar nada. En el Mac, la pasada completa tardó 3 min 57 s (medido el 26-oct-2026, con el visor incluido).
const VISOR_3D = `(async () => {
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
  for (let i = 0; i < 200 && !document.querySelector('.btv-reframe'); i++) {
    document.querySelector('.btv-tabs')?.scrollIntoView({ block: 'center' })
    await esperar(200)
  }
  await esperar(600)
  const zona = (e) => {
    const r = e.getBoundingClientRect()
    let w = r.width, h = r.height
    for (const p of ['::before', '::after']) {
      const cs = getComputedStyle(e, p)
      if (cs.content !== 'none' && cs.position === 'absolute' && cs.pointerEvents !== 'none') { w = Math.max(w, parseFloat(cs.width) || 0); h = Math.max(h, parseFloat(cs.height) || 0) }
    }
    return { w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10 }
  }
  const controles = []
  for (const sel of ['.btv-reframe', '.btv-target-toggle', '.btv-biopsy-toggle']) {
    const e = document.querySelector(sel)
    if (e) controles.push({ clase: sel, ...zona(e) })
  }
  const hay = (sel) => controles.some((c) => c.clase === sel)
  if (!hay('.btv-reframe') || !hay('.btv-target-toggle')) return { error: 'el visor 3D de /lesiones no pintó el botón de reencuadre y el toggle de la diana (WebGL por software): sin medir' }
  return { controles }
})()`
async function medirVisor3D() {
  const nav = await abrirNavegador({ ancho: 1280, alto: 900, escala: 1, gl: true, chromeArgs: ['--font-render-hinting=none'] })
  try {
    await nav.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await nav.cargar('/lesiones')
    return await nav.evaluate(VISOR_3D)
  } finally {
    await nav.cerrar()
  }
}

// El canario de recorte_1412 (--canario). Siembra siete recortes de verdad en `main`, uno por camino del detector, y
// comprueba que la métrica cuenta los seis que PIERDEN texto, no el que se desliza, y que al quitarlos vuelve a su
// recuento. Sin canario no hay prueba de que la métrica mida algo. Son los dos números que va en el PR.
// Esperado: hidden +1, clip +1 y el de dentro de un <details> cerrado +1 (alto), el recorte horizontal sin elipsis +1
// (ancho), la elipsis +1, el solape +2 (los dos elementos que se pisan) y overflow: auto +0.
// El tercer «alto» es la siembra (g): mide el camino que abre esta métrica, el texto que vive dentro de un desplegable.
const CANARIO_ESPERADO = { alto: 3, ancho: 1, elipsis: 1, solape: 2 }
async function medirCanario(ruta, ancho) {
  const nav = await abrirNavegador({ ancho, alto: 900, escala: 1, chromeArgs: ['--font-render-hinting=none'] })
  await nav.cdp('Page.addScriptToEvaluateOnNewDocument', { source: SIN_WEBGL })
  await nav.cdp('Page.addScriptToEvaluateOnNewDocument', { source: STUB_DONACIONES })
  await nav.cdp('Page.addScriptToEvaluateOnNewDocument', { source: STUB_TURNSTILE })
  // Cada pasada recarga la página: así la siembra de una no deja rastro en la siguiente.
  const pasada = async (sembrar) => {
    await nav.cdp('Emulation.setDeviceMetricsOverride', { width: ancho, height: 900, deviceScaleFactor: 1, mobile: false })
    await nav.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await nav.cargar(ruta)
    await nav.evaluate('document.fonts.ready.then(() => true)')
    await nav.evaluate("(() => { const s = document.createElement('style'); s.textContent = '*{animation:none!important;transition:none!important}'; document.documentElement.appendChild(s) })()")
    await nav.sleep(300)
    return await nav.evaluate(fuenteRecorte(sembrar))
  }
  try {
    return { limpio: await pasada(false), sembrado: await pasada(true), vuelta: await pasada(false) }
  } finally {
    await nav.cerrar()
  }
}

// Capas de marca (dictado de tres capas, 19-nov-2026). helpmiriam.com es el piloto: nuxt.config.ts pone data-capa="piloto" en <html>
// y el canon, sin atributo, es la casa (berenjena). Si el atributo se perdiera, el sitio perdería el violeta en silencio. Por eso, en
// /, /links, /guia-de-estilo y la 404 (error.vue no pasa por el layout), --identidad tiene que resolver a #804fc3 (--color-miriam) en <html> y a
// #ac87e9 (--color-miriam-claro) dentro de una banda oscura (la real de la página si la hay, y siempre una sonda). Y en TODAS las rutas medidas: <html> lleva
// data-capa="piloto" y ningún [data-capa] va dentro de otro que no sea <html> (página + una isla, y nada más).
const RUTAS_CAPA = ['/', '/links', '/guia-de-estilo', '/404']
const ESPERADO_CAPA = { claro: '#804fc3', oscuro: '#ac87e9' }
const CAPAS = `(() => {
  const html = document.documentElement
  const val = (el) => getComputedStyle(el).getPropertyValue('--identidad').trim().toLowerCase()
  const sonda = document.createElement('div')
  sonda.setAttribute('data-tema', 'oscuro')
  document.body.appendChild(sonda)
  const banda = document.querySelector('[data-tema="oscuro"]:not([data-sonda])')
  const r = {
    capa: html.getAttribute('data-capa'),
    claro: val(html),
    oscuroSonda: val(sonda),
    oscuroBanda: banda && banda !== sonda ? val(banda) : null,
    error404: !!document.querySelector('main h1') && /404/.test(document.body.innerText),
  }
  sonda.remove()
  return r
})()`
const CAPA_ANIDADA = `(() => {
  const html = document.documentElement
  const malos = [...document.querySelectorAll('[data-capa]')].filter((el) => el !== html && el.parentElement.closest('[data-capa]') && el.parentElement.closest('[data-capa]') !== html)
  return { capa: html.getAttribute('data-capa'), anidados: malos.map((el) => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '')) }
})()`

async function medir(rutas) {
  // `--font-render-hinting=none`: el avance de cada letra no se redondea al píxel según la plataforma. `linea_larga` cuenta caracteres por línea
  // pintada y el corte de línea depende de ese avance; sin el flag, un Chrome de Linux con hinting podría partir una línea una palabra antes o
  // después que el del Mac. Es endurecimiento: en el Chromium de Linux que probé (ver la cabecera) daba lo mismo con y sin él.
  const nav = await abrirNavegador({ ancho: ANCHO_MOVIL, alto: 900, escala: 1, chromeArgs: ['--font-render-hinting=none'] })
  await nav.cdp('Page.addScriptToEvaluateOnNewDocument', { source: SIN_WEBGL })
  await nav.cdp('Page.addScriptToEvaluateOnNewDocument', { source: STUB_DONACIONES })
  await nav.cdp('Page.addScriptToEvaluateOnNewDocument', { source: STUB_TURNSTILE })
  const res = {}
  const ejemplos = {}
  const tipos = { alto: 0, ancho: 0, elipsis: 0, solape: 0 }
  let rejilla
  let cielo
  let barra
  let prosa
  let capas
  const capaPorRuta = {}
  try {
    for (const ruta of rutas) {
      for (const ancho of ANCHOS) {
        const clave = `${ruta}:${ancho}`
        try {
          await nav.cdp('Emulation.setDeviceMetricsOverride', { width: ancho, height: 900, deviceScaleFactor: 1, mobile: false })
          await nav.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
          await nav.cargar(ruta)
          // Las fuentes son propias con `font-display: swap`: hasta que cargan, el texto se pinta con la de reserva y sus líneas cortan en otro sitio.
          await nav.evaluate('document.fonts.ready.then(() => true)')
          await nav.evaluate("(() => { const s = document.createElement('style'); s.textContent = '*{animation:none!important;transition:none!important}'; document.documentElement.appendChild(s) })()")
          await nav.sleep(300)
          if (!(ruta in capaPorRuta)) capaPorRuta[ruta] = await nav.evaluate(CAPA_ANIDADA)
          const { cuenta, ej } = await nav.evaluate(MEDIR)
          // axe, con la página tal cual la mide MEDIR: scroll 0, sin animaciones, antes de pulsar Tab ni de bajar a la barra fija.
          const axe = await nav.evaluate(`${AXE_FUENTE};${AXE_CORRER}`)
          Object.assign(ej, axe.ej)
          const f = await focoTapado(nav)
          if (ancho < 1024) {
            // La barra fija solo existe tras pasar el hero (480 px) y si ningún botón coral está a la vista: se baja a 700 px y se espera a que entre.
            await nav.evaluate('window.scrollTo(0, 700)')
            const barra = await nav.evaluate(BARRA_FIJA)
            cuenta.objetivos_pequenos += barra.pequenos.length
            cuenta.texto_bajo_suelo += barra.bajoSuelo.length
            ej.objetivos_pequenos.push(...barra.pequenos.map((x) => 'barra fija: ' + x))
            ej.texto_bajo_suelo.push(...barra.bajoSuelo.map((x) => 'barra fija: ' + x))
            if (barra.existe) console.log(`    (barra fija de ${clave}: ${barra.alto} px de alto)`)
          }
          // Lo ÚLTIMO de cada clave y en su propia llamada: inyecta 1.4.12, mide y deshace, así ninguna otra métrica
          // ve esos estilos (y deja la página en scroll 0, donde BARRA_FIJA la había bajado a 700).
          const rec = await nav.evaluate(fuenteRecorte(false))
          cuenta.recorte_1412 = rec.cuenta
          ej.recorte_1412 = rec.ej
          for (const k of Object.keys(tipos)) tipos[k] += rec.tipos[k]
          res[clave] = { ...cuenta, foco_tapado: f.tapados, axe: axe.por }
          ejemplos[clave] = { ...ej, foco_tapado: f.ej }
          const axeTxt = Object.entries(axe.por).map(([r, n]) => `${r} ${n}`).join(', ')
          console.log(`  ${clave.padEnd(34)} ${METRICAS.map((m) => `${ETIQUETA[m]} ${res[clave][m]}`).join('  ')}  axe ${Object.values(axe.por).reduce((a, b) => a + b, 0)}${axeTxt ? ` (${axeTxt})` : ''}`)
        } catch (e) {
          res[clave] = { error: String(e.message || e) }
          console.log(`✘ ${clave}  ${e.message || e}`)
        }
      }
    }
    capas = []
    for (const ruta of RUTAS_CAPA) {
      await nav.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
      await nav.cargar(ruta)
      capas.push({ ruta, ...(await nav.evaluate(CAPAS)) })
    }
    await nav.cdp('Emulation.setDeviceMetricsOverride', { width: ANCHO_MOVIL, height: 900, deviceScaleFactor: 1, mobile: false })
    await nav.cargar('/guia-de-estilo')
    rejilla = await nav.evaluate(REJILLA_PAR)
    cielo = []
    for (const ancho of ANCHOS_CIELO) {
      await nav.cdp('Emulation.setDeviceMetricsOverride', { width: ancho, height: 900, deviceScaleFactor: 1, mobile: false })
      await nav.cargar('/links')
      cielo.push(await nav.evaluate(CIELO))
    }
    // T3-CIERRE: la barra «Lo último» y los <h3> de la prosa legal, a los dos anchos de las rutas.
    barra = []
    prosa = []
    for (const ancho of ANCHOS_AUX) {
      await nav.cdp('Emulation.setDeviceMetricsOverride', { width: ancho, height: 900, deviceScaleFactor: 1, mobile: false })
      await nav.cargar('/equipo')
      barra.push(await nav.evaluate(BARRA_ULTIMO))
      await nav.cargar('/privacidad')
      prosa.push(await nav.evaluate(PROSA_LEGAL))
    }
  } finally {
    await nav.cerrar()
  }
  return { res, ejemplos, tipos, rejilla, cielo, barra, prosa, capas, capaPorRuta }
}

const args = process.argv.slice(2)
const arg = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)

if (!existsSync(ROOT)) {
  console.error('No existe .output/public: corre antes `pnpm exec nuxt generate`.')
  process.exit(2)
}
if (args.includes('--canario')) {
  const ruta = arg('--rutas') ? arg('--rutas').split(',')[0] : '/'
  const ancho = arg('--ancho') ? Number(arg('--ancho')) : 1280
  const { limpio, sembrado, vuelta } = await medirCanario(ruta, ancho)
  const linea = (x) => `${x.cuenta} (${Object.entries(x.tipos).map(([k, v]) => `${k} ${v}`).join(', ')})`
  console.log(`\ncanario de recorte_1412 en ${ruta} a ${ancho} px`)
  console.log(`  sin sembrar:          ${linea(limpio)}`)
  console.log(`  con las 7 siembras:   ${linea(sembrado)}`)
  console.log(`  al quitarlas:         ${linea(vuelta)}`)
  for (const e of sembrado.ej) console.log(`   ${e}`)
  const esperado = Object.values(CANARIO_ESPERADO).reduce((a, b) => a + b, 0)
  const fallos = []
  // Autotest del propio canario: cada motivo que la métrica sabe contar tiene que tener una siembra que lo pruebe. Sin
  // esto, quitar una siembra (o añadir un motivo nuevo sin la suya) deja ese camino sin vigilar y el canario sigue en
  // verde diciendo que todo bien, que es exactamente el agujero que el canario viene a tapar. Le pasó al motivo
  // «ancho», que estuvo a 0 hasta que se le puso la siembra (f).
  const sinSiembra = Object.keys(CANARIO_ESPERADO).filter((k) => !(CANARIO_ESPERADO[k] > 0))
  if (sinSiembra.length) fallos.push(`sin siembra que lo pruebe: ${sinSiembra.join(', ')} (CANARIO_ESPERADO los deja en 0, así que ese camino del detector no lo vigila nadie)`)
  if (vuelta.cuenta !== limpio.cuenta) fallos.push(`al quitar la siembra el recuento no vuelve: ${limpio.cuenta} → ${vuelta.cuenta}`)
  for (const [k, v] of Object.entries(CANARIO_ESPERADO)) {
    const d = sembrado.tipos[k] - limpio.tipos[k]
    if (d !== v) fallos.push(`${k}: la siembra suma ${d} y no ${v}`)
  }
  if (sembrado.cuenta - limpio.cuenta !== esperado) fallos.push(`la siembra suma ${sembrado.cuenta - limpio.cuenta} elementos y no ${esperado} (la caja con overflow: auto se desliza y no debe contar)`)
  if (fallos.length) {
    console.log(`\n✘ canario de recorte_1412:\n   ${fallos.join('\n   ')}`)
    process.exit(1)
  }
  console.log(`\n✔ canario: la métrica cuenta las seis siembras que pierden texto (+${esperado} elementos), no la que se desliza, y vuelve a ${limpio.cuenta} al quitarlos.`)
  process.exit(0)
}
const rutas = arg('--rutas') ? arg('--rutas').split(',') : RUTAS
const { res, ejemplos, tipos, rejilla, cielo, barra, prosa, capas, capaPorRuta } = await medir(rutas)
const errores = Object.entries(res).filter(([, v]) => v.error)
if (errores.length) {
  console.log(`\n✘ ${errores.length} medición(es) con error: ${errores.map(([k]) => k).join(', ')}`)
  process.exit(1)
}
const fallosCapa = []
for (const c of capas) {
  if (c.ruta === '/404' && !c.error404) fallosCapa.push('/404: no se pintó error.vue (sin <main h1> ni «404»): la comprobación no vale sobre una página vacía')
  if (c.capa !== 'piloto') fallosCapa.push(`${c.ruta}: <html data-capa="${c.capa}"> y no "piloto"`)
  if (c.claro !== ESPERADO_CAPA.claro) fallosCapa.push(`${c.ruta}: --identidad en <html> = ${c.claro} (esperado ${ESPERADO_CAPA.claro})`)
  if (c.oscuroSonda !== ESPERADO_CAPA.oscuro) fallosCapa.push(`${c.ruta}: --identidad en una banda oscura (sonda) = ${c.oscuroSonda} (esperado ${ESPERADO_CAPA.oscuro})`)
  if (c.oscuroBanda !== null && c.oscuroBanda !== ESPERADO_CAPA.oscuro) fallosCapa.push(`${c.ruta}: --identidad en la banda oscura de la página = ${c.oscuroBanda} (esperado ${ESPERADO_CAPA.oscuro})`)
}
for (const [ruta, c] of Object.entries(capaPorRuta)) {
  if (c.capa !== 'piloto') fallosCapa.push(`${ruta}: <html data-capa="${c.capa}"> y no "piloto"`)
  if (c.anidados.length) fallosCapa.push(`${ruta}: data-capa dentro de otro data-capa (${c.anidados.join(', ')}): página + una isla, y nada más`)
}
if (fallosCapa.length) {
  console.log(`\n✘ Capas de marca:\n   ${fallosCapa.join('\n   ')}`)
  process.exit(1)
}
console.log(`  capas: ${capas.map((c) => `${c.ruta} ${c.claro} / banda ${c.oscuroBanda ?? '—'} / sonda ${c.oscuroSonda}`).join(' · ')} · ${Object.keys(capaPorRuta).length} rutas con <html data-capa="piloto"> y sin anidar`)
if (rejilla.texto > rejilla.ancho) {
  console.log(`\n✘ .rejilla-par a ${ANCHO_MOVIL} px: el texto mide ${rejilla.texto} px en una ventana de ${rejilla.ancho} (pista «${rejilla.pista}»). Una pieza ancha ensancha la columna: la pista de la pila debe ser minmax(0, 1fr).`)
  process.exit(1)
}
const fallosCielo = []
for (const c of cielo) {
  if (c.error) { fallosCielo.push(`a ${c.ancho ?? '?'} px: ${c.error}`); continue }
  if (!c.tu || !c.guia) fallosCielo.push(`a ${c.ancho} px (proporción ${c.proporcion}): la estrella «tú» ${c.tu ? 'cabe' : 'NO cabe'} y la guía ${c.guia ? 'cabe' : 'NO cabe'} dentro de su caja`)
  if (c.tuLibre < TU_LIBRE_MIN) fallosCielo.push(`a ${c.ancho} px (proporción ${c.proporcion}): de la estrella «tú» se ve solo el ${c.tuLibre} % (mínimo ${TU_LIBRE_MIN} %): hay algo encima, y en /links es el avatar. Constellation.vue debe anclarla a unos px del borde de arriba, por encima de él`)
  if (c.proporcion > 1 && c.visibles !== c.anclas) fallosCielo.push(`a ${c.ancho} px (proporción ${c.proporcion}): caben ${c.visibles} de ${c.anclas} ancladas dentro de la caja. En una caja ancha, Constellation.vue debe repartir las posiciones por la franja que \`slice\` deja ver`)
}
if (fallosCielo.length) {
  console.log(`\n✘ El cielo de /links:\n   ${fallosCielo.join('\n   ')}`)
  process.exit(1)
}
const fallosBarra = []
for (const b of barra) {
  if (b.error) { fallosBarra.push(b.error); continue }
  if (b.barra > ALTO_BARRA_MAX) fallosBarra.push(`a ${b.ancho} px la barra mide ${b.barra} px de alto (tope ${ALTO_BARRA_MAX}): la zona pulsable de 44 px va en un ::after absoluto y no puede hacerla crecer`)
  if (b.pulsable < 44) fallosBarra.push(`a ${b.ancho} px lo que un dedo toca de la barra mide ${b.pulsable} px de alto (mínimo 44; el enlace mide ${b.enlace}): falta el ::after de 44 px de .latest-bar__link`)
  if (b.robados.length) fallosBarra.push(`a ${b.ancho} px la zona de la barra tapa el borde de arriba de ${b.robados.length} control(es) de la cabecera: ${b.robados.join(', ')}`)
}
if (fallosBarra.length) console.log(`\n✘ La barra «Lo último» (/equipo):\n   ${fallosBarra.join('\n   ')}`)
const fallosProsa = []
for (const p of prosa) {
  if (p.error) { fallosProsa.push(p.error); continue }
  for (const f of p.fallos) fallosProsa.push(`a ${p.ancho} px: ${f}`)
}
if (fallosProsa.length) console.log(`\n✘ Los <h3> de la prosa legal (/privacidad):\n   ${fallosProsa.join('\n   ')}\n   Deben ser el rol .h4-tarjeta con 32 px de aire arriba y 12 abajo: \`.prose-ink > h3\` en main.css.`)
if (fallosBarra.length || fallosProsa.length) process.exit(1)
console.log(`  barra «Lo último» (/equipo): ${barra.map((b) => `${b.ancho} px: barra ${b.barra}, enlace ${b.enlace}, pulsable ${b.pulsable}`).join(' · ')}`)
console.log(`  <h3> legales (/privacidad): ${prosa.map((p) => `${p.ancho} px: H2 ${p.h2} · h3 ${p.h3} (${p.n})`).join(' · ')}`)
if (!arg('--rutas') || args.includes('--visor')) {
  const v = await medirVisor3D()
  const fallosVisor = v.error ? [v.error] : v.controles.filter((c) => c.w < 43.5 || c.h < 43.5).map((c) => `${c.clase}: zona pulsable de ${c.w} × ${c.h} px, mínimo 44 × 44 (WCAG 2.5.8 pide 24; la vara de marca, 44)`)
  if (fallosVisor.length) {
    console.log(`\n✘ El visor 3D de /lesiones a 1280 px, con ratón:\n   ${fallosVisor.join('\n   ')}`)
    process.exit(1)
  }
  console.log(`  visor 3D (/lesiones:1280, WebGL por software): ${v.controles.map((c) => `${c.clase} ${c.w} × ${c.h}`).join(' · ')}`)
}
if (args.includes('--detalle')) {
  for (const [clave, por] of Object.entries(ejemplos)) for (const [m, lista] of Object.entries(por)) if (lista.length) console.log(`\n${clave} ${m}:\n   ${lista.join('\n   ')}`)
}
if (arg('--rutas')) process.exit(0)

const previa = existsSync(RUTA_BASELINE) ? JSON.parse(readFileSync(RUTA_BASELINE, 'utf8')) : null
const total = (m) => Object.values(res).reduce((a, v) => a + v[m], 0)
// axe: un recuento por regla, `axe_<regla>` = nodos que la incumplen. En la baseline van dentro de `axe` y solo las reglas con algo;
// una regla que no está vale 0, así que una regla que aparece por primera vez en una ruta SUBE y el ratchet la para.
const axeTotal = {}
for (const v of Object.values(res)) for (const [r, n] of Object.entries(v.axe ?? {})) axeTotal[r] = (axeTotal[r] ?? 0) + n
const resumen = [...METRICAS.map((m) => `${m} ${total(m)}`), ...Object.entries(axeTotal).sort().map(([r, n]) => `axe_${r} ${n}`)].join(' · ')
/** Pares [métrica, ahora, baseline] de una clave: las fijas y una por regla de axe que salga en cualquiera de los dos lados. */
function pares(k, absorber = false) {
  const v = res[k], b = previa?.rutas[k]
  const fijas = METRICAS.filter((m) => !(absorber && b && !(m in b))).map((m) => [m, v?.[m] ?? 0, b?.[m] ?? 0])
  if (absorber && b && !b.axe) return fijas // la baseline aún no mide axe en esta ruta: entra con lo que trae
  const reglas = new Set([...Object.keys(v?.axe ?? {}), ...Object.keys(b?.axe ?? {})])
  return [...fijas, ...[...reglas].sort().map((r) => [`axe_${r}`, v?.axe?.[r] ?? 0, b?.axe?.[r] ?? 0])]
}
// El reparto de recorte_1412 por motivo. El ratchet guarda UN número por clave; esto es lo que hace falta para decidir si
// la métrica tiene demasiados falsos positivos para ser ratchet (y para escribirlo en el PR con cifras).
console.log(`  recorte_1412 por motivo: ${Object.entries(tipos).map(([k, v]) => `${k} ${v}`).join(' · ')}`)

if (args.includes('--actualizar')) {
  if (previa) {
    const sube = []
    const absorber = args.includes('--absorber')
    for (const k of Object.keys(res)) {
      if (absorber && !previa.rutas[k]) continue // ruta nueva: entra con lo que trae
      // métrica nueva (la baseline no la conoce): entra con lo que trae; `pares` se salta las fijas que faltan y axe entero si falta `axe`
      for (const [m, a, b] of pares(k, absorber)) if (a > b) sube.push(`${k} ${m}: ${b} → ${a}`)
    }
    if (sube.length) {
      console.log(`✘ La baseline no se actualiza: solo puede bajar.\n   ${sube.join('\n   ')}`)
      process.exit(1)
    }
  }
  const nota = 'Generado por scripts/test-diseno-render.mjs (pnpm test:diseno-render --actualizar). Un recuento puede bajar, nunca subir. No se edita a mano.'
  writeFileSync(RUTA_BASELINE, JSON.stringify({ version: 1, nota, rutas: res }, null, 2) + '\n')
  console.log(`Baseline de render actualizada. ${resumen}`)
  process.exit(0)
}

if (!previa) {
  console.log('✘ No existe scripts/diseno-render-baseline.json. Créala con: pnpm test:diseno-render --actualizar')
  process.exit(1)
}
const fallos = []
for (const k of new Set([...Object.keys(res), ...Object.keys(previa.rutas)])) {
  for (const [m, a, b] of pares(k)) {
    if (a > b) fallos.push(`${k} ${m}: ${b} → ${a} (SUBE)`)
    else if (a < b) fallos.push(`${k} ${m}: ${b} → ${a} (BAJA: bien; regenera con pnpm test:diseno-render --actualizar)`)
  }
}
if (fallos.length) {
  console.log(fallos.map((f) => `✘ ${f}`).join('\n'))
  console.log(`\n${fallos.length} fallo(s). ${resumen}`)
  process.exit(1)
}
console.log(`✔ test:diseno-render  ${resumen}`)
