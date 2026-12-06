# Gladys SETRAM Le Mans

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-setram-le-mans?sort=semver)](https://github.com/William-De71/gladys-setram-le-mans/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-setram-le-mans/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-setram-le-mans/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![SETRAM Le Mans para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para la **red SETRAM**, los tranvías y autobuses de Le Mans Métropole: las próximas salidas en tus paradas, corregidas en tiempo real, con su retraso, los servicios suprimidos y las paradas no servidas, con escenas y un widget de panel. Lee los datos abiertos oficiales de la SETRAM (GTFS y GTFS-RT), sin cuenta que crear.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, no afiliada ni respaldada por la SETRAM ni por Le Mans Métropole.

## Funciones

- **Un dispositivo por parada seguida** (tres en el formulario, hasta 10 más con el botón **Añadir una parada**), escrita por su nombre o un identificador de andén, y filtrada por **línea** y **dirección**: próxima salida, espera de las dos próximas salidas, retraso de la próxima.
- **Tiempo real**: la hora estimada y el retraso que la SETRAM da para la próxima hora y media, el horario teórico si no (marcado como tal), los servicios suprimidos y las paradas no servidas (desvíos); un vehículo que ya pasó deja de anunciarse.
- **2 disparadores de escena**, **1 acción de escena** y **1 widget de panel** (abajo).
- **Una sola petición para todas las paradas seguidas**: el tiempo real de toda la red cada minuto por defecto (30 s a 5 min, cada 10 min de noche cuando nada se anuncia), el horario una vez al día, releído solo si cambió (guardado en `/data`).
- Botones de configuración: probar la conexión, buscar una parada (identificadores de andenes, líneas), añadir / quitar / listar paradas, diagnóstico.
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.
- Sin avisos de tráfico: la SETRAM no publica avisos en sus datos abiertos (siguen en setram.fr). Las líneas nocturnas Flex-Soir (un servicio por parada de bajada en los datos abiertos) no se ofrecen.

## Funcionamiento

![Arquitectura: Gladys dialoga con el contenedor de la integración, que lee los datos abiertos de SETRAM en internet (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-setram-le-mans container]
  I -->|HTTPS, public key of the dataset| A[eur.mecatran.com<br/>GTFS zip, trip updates]
  I --- D[(/data<br/>timetable zip, lines, stops, events seen)]
```

Al arrancar, la integración descarga el horario (el zip GTFS, 2,6 MB, de la plataforma Mecatran, con la clave pública del conjunto de datos) y lo guarda en `/data`. Los días siguientes, lo vuelve a pedir con `If-None-Match` (el servidor envía un ETag): no se descarga nada mientras no cambie. Lee las líneas (`routes.txt`, en el orden de la SETRAM: los tranvías T1 y T2, el tempo T3, la chronoligne C4, las líneas urbanas, las escolares, La Mancelle; las Flex-Soir descartadas) y reúne los andenes de un mismo nombre en un mismo lugar en una parada (`stops.txt`: «Gares» reúne los andenes de los dos tranvías, del tempo y de los autobuses; los andenes «Gare routière Quai K» van con «Gare routière»). Después resuelve lo que escribiste: «tram 1» o «1» es la línea `T1`, «ligne 5» la línea 5, «republique» la parada République, «1032» la parada de ese andén. Del zip, extrae las salidas de las paradas seguidas durante ocho días (`stop_times.txt` se descomprime en flujo y se lee línea a línea, sin guardar nunca sus 19 MB en memoria; una parada con reserva nunca es una salida). Con su propio temporizador, lee las actualizaciones de servicios de toda la red (una petición sea cual sea el número de paradas) y corrige cada salida de su servicio con la estimación del andén (la SETRAM envía los servicios de la próxima hora y media, con una hora y un retraso por andén, y su día de servicio). Cada lectura se compara con la anterior para lanzar los disparadores de escena.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant A as Open data of SETRAM
  I->>A: GTFS zip (once a day, If-None-Match)
  I->>G: discovered devices (stops)
  U->>G: creates "SETRAM Gares (T1 → Université)"
  G->>I: device-created
  loop every minute
    I->>A: trip updates (whole network)
    A-->>I: GTFS-RT feed
    I->>G: states (next departure, waits, delay)
    I->>G: scene events (leaving soon, cancelled)
  end
  G->>I: widget-get / scene action
  I-->>G: content from the last reading (read again if older than 90 s)
```

### Transporte

Solo cloud (`"transports": ["cloud"]`): el catálogo muestra la insignia cloud. La integración solo contacta `eur.mecatran.com` (horario y tiempo real). No hay acceso local, así que no hay botón «Preferir la conexión local».

## Dispositivos y funciones

| Dispositivo       | Función                      | Categoría / tipo       | Valores                                       |
| ----------------- | ---------------------------- | ---------------------- | --------------------------------------------- |
| SETRAM \<parada\> | Próximo paso                 | `text` / `text`        | «T1 → Université · 3 min (+1 min de retraso)» |
| SETRAM \<parada\> | Espera, espera del siguiente | `duration` / `integer` | 0 … 180 min                                   |
| SETRAM \<parada\> | Retraso del próximo paso     | `duration` / `integer` | 0 … 120 min                                   |

Sin salida en las tres próximas horas, la parada da la primera salida de la mañana, con su día («T1 → Université · mañana 05:16 (teórico)»); el retraso solo se publica para una salida seguida en tiempo real.

## Disparadores, acciones y widget

![El widget de las próximas salidas en la parada Gares (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

**Disparadores de escena** (una vez por transición; la primera lectura sirve de referencia y no dispara nada):

- **Salida en breve**: una salida de una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos, sobre su estimación en tiempo real. Filtros: parada, minutos.
- **Salida suprimida**: un servicio de la próxima hora en una parada seguida se suprime o no la sirve. Filtro: parada.

**Acción de escena**: **próximas salidas** de una parada (línea, destino, espera, hora, tiempo real o no, retraso, la siguiente, una frase).

**Widget**: **Salidas en Le Mans** (una parada seguida, varias en una lista, o cualquier parada escrita en los ajustes).

Ejemplos:

- Cuando **el T1 hacia Université sale de Gares dentro de 10 minutos** → encender en verde la lámpara de la entrada.
- Cuando **se suprime una salida de tu parada** → enviar `{{triggerEvent.data.summary}}` a tu teléfono.
- Cada día laborable a las 7:30 → **leer las próximas salidas** de tu parada y hacer que el altavoz de la cocina diga el `summary`.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (widgets y disparadores de escena de las integraciones externas, palabras clave y países del catálogo de Gladys 5.3). Las instancias más antiguas no pueden instalar la integración.
- Nada más: los datos abiertos de la SETRAM no piden cuenta.

## Instalación

- **Desde la tienda** de Gladys (Integraciones → Integraciones externas), en un clic, una vez indexada.
- **Desde la URL del repositorio**: `https://github.com/William-De71/gladys-setram-le-mans`.
- **Modo desarrollador**: construye la imagen en local (`docker build -t gladys-setram-le-mans .`) e instálala desde Gladys.

## Configuración

| Campo                   | Descripción                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------- |
| Parada (1 a 3)          | Un nombre tal como aparece en la parada («Gares», «République») o un identificador de andén («1032»). |
| Línea                   | «T1», «T2», «T3», «C4», «5» o «10A». Vacío: todas las líneas de la parada.                            |
| Dirección               | Palabras del destino: «Université», «Espal \| Bellevue». Vacío: ambos.                                |
| Lectura del tiempo real | 30 s, 1 min (por defecto), 2 min o 5 min.                                                             |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas.                                      |

Botones: **Probar la conexión**, **Buscar una parada** (identificadores de andenes y líneas de cada parada encontrada), **Añadir una parada**, **Quitar una parada**, **Listar las paradas** (las paradas además de las tres del formulario, guardadas en la configuración de Gladys) y **Diagnóstico** (escribe las paradas, el horario guardado, las últimas salidas, errores y peticiones en la pestaña Registros).

## Uso

1. Escribe de una a tres paradas — más con **Añadir una parada** — (con su línea y su dirección si quieres) y guarda.
2. En la pestaña **Descubrir**, crea los dispositivos «SETRAM …».
3. Añade el widget **Salidas en Le Mans** a un panel y construye escenas con los disparadores de arriba.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg desde docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR`; `SETRAM_GTFS_URL` y `SETRAM_TRIP_UPDATES_URL` dirigen la integración hacia otras fuentes (un simulador), `SETRAM_API_KEY` sustituye la clave pública del conjunto de datos si la SETRAM la cambia; `DEBUG=gladys-integration-sdk` muestra los registros del SDK y comprueba cada contenido de widget. Las pruebas usan datos abiertos reales de la SETRAM, reducidos (`test/fixtures/`, Licence Ouverte 2.0): el zip lo construye y los flujos los codifica `test/helpers/fixtures.js`. Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Proceso de release

![Pipeline de release (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y luego calcula la versión según los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor antes de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de release, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título del pull request se convierte en el commit squash y luego en la línea del changelog: escríbelo en inglés, para el usuario (`pr-title.yml` lo comprueba). No edites nunca `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: unos rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación hace push con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución lanzada desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o lánzelos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera release, haz público el paquete `ghcr.io` (Package settings → Change visibility); si no, Gladys no puede descargarlo.

## Solución de problemas

Consulta [docs/es.md](docs/es.md#solución-de-problemas). Informa de los problemas con las versiones de Gladys y de la integración, la parada afectada y las líneas del botón **Diagnóstico**.

## Contribuir

Issues y pull requests bienvenidos. Ejecuta `npm run format:check && npm run lint && npm test` antes de abrir un pull request, y mantén sin cambios todos los identificadores externos y claves guardadas (ver [CLAUDE.md](CLAUDE.md)).

## Seguridad

Consulta [SECURITY.md](SECURITY.md): informa de las vulnerabilidades en privado. La integración no necesita ningún secreto: solo lee datos abiertos públicos, y se ejecuta en solo lectura, con un usuario sin privilegios de root, en su contenedor.

## Capturas por venir

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licencia

[Licencia Apache 2.0](LICENSE) — ver también [NOTICE](NOTICE). El horario y el tiempo real son datos abiertos de la SETRAM (Le Mans Métropole, servidos por la plataforma Mecatran) bajo la [Licence Ouverte 2.0 (Etalab)](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): los widgets muestran la fuente y la hora de cada lectura. Gracias a la documentación y al SDK de Gladys, y a la SETRAM y Le Mans Métropole por publicar estos datos en tiempo real.
