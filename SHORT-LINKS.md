# Enlaces cortos · helpmiriam.com

Links cortos de **marca** (en nuestro propio dominio) para repartir en redes,
prensa y mensajes. Redirigen al destino real **con UTM**, así que se ven limpios
y además medimos el canal en **Umami**. Mejor que un Bitly: es tu dominio, tu
control y tu analítica.

> Se definen como `routeRules` en **`nuxt.config.ts`** (no en `netlify.toml`).
> Cambios → requieren deploy.
>
> **¿Por qué no en `netlify.toml`?** `nuxt generate` produce un `dist/_redirects`
> que acaba con un catch-all `/* /404.html 404`. Netlify procesa el fichero
> `_redirects` **antes** que `netlify.toml`, así que ese catch-all interceptaba
> los enlaces cortos y devolvía **404** (ni `force=true` lo arreglaba: `force`
> solo gana a un fichero del mismo nombre, no a una regla previa del propio
> `_redirects`). Como `routeRules`, nitro escribe las reglas 302 en `_redirects`
> **antes** del catch-all, así que ganan. Además se **excluyen del prerender**
> (`nitro.prerender.ignore`) para que no se genere un `.html` de meta-refresh que
> «sombrearía» el 302 (regla de _shadowing_ de Netlify). Detalle en los
> comentarios de `nuxt.config.ts`.

## Cómo funciona

`helpmiriam.com/3d-x` → redirige (302) a
`helpmiriam.com/lesiones?utm_source=twitter&utm_medium=post&utm_campaign=lanzamiento-herramienta`

- **302 (temporal)** a propósito: permite repuntar o re-etiquetar un link sin que
  quede cacheado de forma permanente en los navegadores.
- El UTM viaja en el destino → **Umami** lo registra (Campañas / UTM).

> **Los `/3d*` llevan a `/lesiones` desde el 23-oct-2026** (rediseño de arquitectura, fase F4): «Mama, hígado y hueso»
> ya incluye el mapa de hueso, y `/mapa-metastasis` pasó a archivo («Histórico · junio 2026», `noindex`, sin enlaces
> internos). Siguen en 302 y con los **mismos UTM** (`lanzamiento-herramienta`), así que la serie en Umami no se rompe.

## Convención de nombres

```
/<slug>        → versión genérica (utm_source=short&utm_medium=link)
/<slug>-x      → X / Twitter   (utm_source=twitter&utm_medium=post)
/<slug>-in     → LinkedIn      (utm_source=linkedin&utm_medium=post)
/<slug>-ig     → Instagram     (utm_source=instagram&utm_medium=bio)
/<slug>-tt     → TikTok         (utm_source=tiktok&utm_medium=bio)
/<slug>-yt     → YouTube       (utm_source=youtube&utm_medium=bio)
```

- ⚠️ **Un corto NUNCA puede ser prefijo de su destino ni de otra página.** `nitro.prerender.ignore`
  hace match por prefijo: `/biopsia` en esa lista dejó sin prerenderizar `/biopsia-osea` y tiró
  la página entera a un 404 en producción (20-sep-2026). Por eso la biopsia no tiene genérico.
  Desde el 20-oct-2026 los `/biopsia-*` llevan a `/laminillas` (y `/biopsia-osea` redirige con 301).
- `slug` = corto y memorable (`3d`, `caso`, `marcas`…). Si el slug coincide con una
  página existente (`/lesiones`), NO se crea el genérico: la propia URL hace de enlace
  genérico y solo se crean los `-x`, `-in`, `-ig`, `-tt`, `-yt`.
- `-yt` usa `utm_medium=bio` por coherencia con `-ig` y `-tt` (el enlace de YouTube que
  hoy trae tráfico vive en la bio del canal). `utm_source=youtube` ya separa la red.
- `utm_campaign` = la ola/acción (p. ej. `lanzamiento-herramienta`).
- Todo en **minúsculas, sin acentos ni espacios** (igual que `UTM-convention.md`;
  Umami agrupa por coincidencia exacta).

## Enlaces activos

| Link corto | Destino | Campaña |
|---|---|---|
| `/3d` | `/lesiones` | `lanzamiento-herramienta` (genérico) |
| `/3d-x` | `/lesiones` | `lanzamiento-herramienta` (X) |
| `/3d-in` | `/lesiones` | `lanzamiento-herramienta` (LinkedIn) |
| `/3d-ig` | `/lesiones` | `lanzamiento-herramienta` (Instagram/bio) |
| `/3d-tt` | `/lesiones` | `lanzamiento-herramienta` (TikTok/bio) |
| `/3d-yt` | `/lesiones` | `lanzamiento-herramienta` (YouTube/bio) |
| `/lesiones-x` | `/lesiones` | `lanzamiento-lesiones` (X) |
| `/lesiones-in` | `/lesiones` | `lanzamiento-lesiones` (LinkedIn) |
| `/lesiones-ig` | `/lesiones` | `lanzamiento-lesiones` (Instagram/bio) |
| `/lesiones-tt` | `/lesiones` | `lanzamiento-lesiones` (TikTok/bio) |
| `/lesiones-yt` | `/lesiones` | `lanzamiento-lesiones` (YouTube/bio) |
| `/biopsia-x` | `/laminillas` | `lanzamiento-biopsia` (X) |
| `/biopsia-in` | `/laminillas` | `lanzamiento-biopsia` (LinkedIn) |
| `/biopsia-ig` | `/laminillas` | `lanzamiento-biopsia` (Instagram/bio) |
| `/biopsia-tt` | `/laminillas` | `lanzamiento-biopsia` (TikTok/bio) |
| `/biopsia-yt` | `/laminillas` | `lanzamiento-biopsia` (YouTube/bio) |
| `/caso` | `/datos#que-buscamos` | `equipo-clinico` (reenvío a médicos, no redes) |
| `/en/caso` | `/en/data#que-buscamos` | `equipo-clinico` (el mismo, en inglés) |
| `/donar` | GoFundMe (externo) | — (sin UTM: salto externo, no medible en Umami) |
| `/en/donar` | GoFundMe (externo) | — (el mismo destino que `/donar`) |
| `/polaris` | repo público de Polaris en GitHub (externo) | medido vía Link de Umami `cloud.umami.is/q/polaris-repo` («General → Repo Polaris», en Umami → Links) |
| `/tl` | GoFundMe (externo), QR de la pantalla de Talent Land España 2026 | medido vía Link de Umami `cloud.umami.is/q/TLDONA26` («Talent Land 2026 · pantalla donar», en Umami → Links) |

## Páginas fusionadas y redirecciones de i18n (redirecciones permanentes, no son cortos de campaña)

Desde el 23-oct-2026 (rediseño, fase F4) algunas páginas se plegaron en otras con una redirección, sin query ni UTM. El 24-oct-2026
(tanda 2, T2a) **`/herramientas`, `/reservorio` e `/historia` volvieron a ser páginas vivas**: ya no tienen redirect de ES ni de EN, y
salieron de `nitro.prerender.ignore` (que casa por **prefijo**: dejarlas habría dejado la página viva sin prerenderizar). Solo queda
lo que i18n inventa (la variante `/en/<slug-es>`, que apunta a la ruta inglesa de verdad), el capítulo borrado de `/historia` y
`/videos`. Cada redirección que existe son las reglas que dice la tabla en `routeRules` y las mismas rutas en `nitro.prerender.ignore`.
`pnpm test:short-links` comprueba la tabla entera, con su código de estado.

| Ruta | Destino | Código | Por qué |
|---|---|---|---|
| `/en/herramientas` | `/en/tools` | 301 | i18n crea la variante `/en/<slug-es>` de `/herramientas`; apunta a la ruta inglesa de verdad |
| `/en/historia` | `/en/story` | 301 | lo mismo para `/historia` |
| `/historia/01-el-comienzo`, `/en/story/01-the-beginning`, `/en/historia/01-el-comienzo` | `/timeline` · `/en/timeline` | 301 | el capítulo 1 se borró (estaba vacío) |
| `/videos`, `/en/videos` | `/prensa#video` · `/en/press#video` | 301 | el promo de Polaris vive en `/prensa#video`; el ADC, en el hito del 7-oct de `/timeline` (T2c, 24-oct-2026; antes llevaba a `/ciencia`) |

## Cómo añadir uno nuevo

1. En `nuxt.config.ts`, añade la regla dentro de `routeRules`:

   ```ts
   routeRules: {
     // …
     '/caso-x': { redirect: { to: '/ciencia?utm_source=twitter&utm_medium=post&utm_campaign=actualizacion-jun', statusCode: 302 } },
   },
   ```

2. Añade la **misma ruta** a `nitro.prerender.ignore` (para que no se genere su
   `.html` y gane el 302 limpio):

   ```ts
   ignore: [ /* … */ '/caso-x' ],
   ```

3. Añádelo a la tabla de arriba.
4. Verifica local: `pnpm generate` y comprueba que en `dist/_redirects` la regla
   `/caso-x … 302` aparece **antes** del catch-all `/*` y que **no** existe
   `dist/caso-x.html`.
5. Push + deploy (Netlify). Listo: ya funciona `helpmiriam.com/caso-x`.

## Cómo leerlo en Umami

Panel de Umami → filtra por **UTM Source · UTM Medium · UTM Campaign**. Cruza con
el evento `Apoyar` para ver qué canal no solo trae más visitas, sino que mejor
convierte. (Ver también `UTM-convention.md`.)
