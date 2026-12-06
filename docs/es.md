# SETRAM Le Mans

## Presentación

Esta integración trae la **red SETRAM** a Gladys: los tranvías y autobuses de Le Mans Métropole. Da las **próximas salidas, corregidas en tiempo real, con su retraso**, en las paradas que elijas (tres en el formulario, hasta 10 más con un botón), filtradas por línea y por dirección. Cada parada se convierte en un dispositivo para mostrar en un panel y usar en escenas.

Los datos proceden de los **datos abiertos oficiales de la SETRAM** (Le Mans Métropole, publicados en la plataforma Mecatran) bajo la Licence Ouverte 2.0 (Etalab): sin cuenta ni clave que crear, la integración usa la clave pública del conjunto de datos. El **horario** (GTFS) se vuelve a pedir una vez al día, solo se descarga si cambió, y la integración lo guarda. El **tiempo real** (GTFS-RT) de toda la red se lee en **una sola petición para todas las paradas seguidas**, cada minuto por defecto (cada 10 minutos cuando ninguna parada anuncia nada en la próxima media hora, de noche).

La SETRAM da la **hora estimada de sus tranvías y autobuses para la próxima hora y media**: esas salidas tienen su hora estimada y su retraso. Las demás son el **horario teórico**, marcado «(teórico)». Los **servicios suprimidos** y las **paradas no servidas** (desvíos, frecuentes en algunas líneas) se indican; un tranvía o autobús que ya pasó deja de anunciarse, aunque fuera adelantado.

La SETRAM **no publica avisos de tráfico** en sus datos abiertos (su flujo de avisos siempre está vacío): por eso la integración no muestra ninguno. Los mensajes de incidencias siguen en [setram.fr](https://www.setram.fr/).

Es una integración **cloud**: solo contacta `eur.mecatran.com` (horario y tiempo real). Nada más sale de tu red.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- Nada más: los datos abiertos de la SETRAM no piden cuenta.

## Configuración

| Campo                   | Qué escribir                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Parada 1, 2, 3          | El nombre de la parada tal como aparece en ella («Gares», «République») o el identificador de un andén («1032»).          |
| Línea                   | Solo esta línea: «T1», «T2», «T3», «C4», «5» o «10A». Vacío: todas las líneas de la parada.                               |
| Dirección               | Solo los destinos que contienen estas palabras: «Université», «Espal \| Bellevue». Vacío: ambos sentidos.                 |
| Lectura del tiempo real | Cada 30 segundos, cada minuto, cada 2 minutos o cada 5 minutos.                                                           |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas. Los nombres de paradas y los destinos quedan en francés. |

Una parada reúne los andenes de un mismo nombre en un mismo lugar: «Gares» da los dos tranvías, el tempo T3 y los autobuses de todos los andenes; los andenes de la estación de autobuses («Gare routière Quai K») van con «Gare routière». El botón **Buscar una parada** da las paradas que contienen unas palabras, con los identificadores de sus andenes y sus líneas («Bollée [2107, 2108, 2109] → 5, 6, 25»). Unas palabras bastan cuando una sola parada las contiene. **Probar la conexión** vuelve a pedir el horario y lee al momento cada parada.

Una línea se escribe como en el vehículo: «T1» y «T2» (los tranvías; «tram 1» o «1» también sirven), «T3» (el tempo, una línea de autobús de alto nivel de servicio), «C4» (la chronoligne), «5» a «35», «10A» y «10B», las líneas escolares («100» a «163») y «M» (La Mancelle). Las líneas nocturnas **Flex-Soir** (el autobús deja a cada uno en la parada que elige) no se ofrecen: los datos abiertos las describen como un servicio por parada posible, todos a la misma hora, lo que llenaría el widget de autobuses que son uno solo. Las paradas **con reserva** (transporte a la demanda, por ejemplo algunas líneas los domingos) nunca se anuncian como salidas.

Más paradas que las tres del formulario (casa, trabajo, colegio…): **Añadir una parada** usa los mismos tres campos — parada, línea, dirección — y sigue hasta 10 paradas más. **Listar las paradas** muestra todas las paradas seguidas, numeradas; **Quitar una parada** usa ese número (o el nombre). Las paradas añadidas se guardan en la configuración de Gladys, y por tanto en sus copias de seguridad.

## Uso

### Dispositivos

En la pestaña **Descubrir**, crea los dispositivos que quieras: **SETRAM \<parada\>**, con la próxima salida en texto («T1 → Université · 3 min (+1 min de retraso)»), la espera de la próxima salida y de la siguiente (minutos), y el retraso de la próxima (minutos, publicado solo cuando se sigue en tiempo real).

De noche, sin salida en las tres próximas horas, el dispositivo da la primera salida de la mañana.

### Widget del panel

![El widget de las salidas SETRAM en Gares (ilustración generada, no una captura de pantalla)](https://raw.githubusercontent.com/William-De71/gladys-setram-le-mans/main/docs/assets/widgets.es.png)

**Salidas en Le Mans**: las próximas salidas de una parada, en compacto. Una fila por línea y destino, con sus dos próximas salidas, cada una con su unidad («2 min · 17 min»; la hora a partir de una hora de espera: «23:55 · 00:05»). Una salida de otro día indica su día («mañana 05:30») y se muestra entonces sola. Los servicios suprimidos en la hora y las paradas no servidas se muestran («7 min · suprimido 18:58 · 22 min») y ponen la fila en naranja, como un retraso de 5 minutos o más. Cuando una fila es demasiado larga, primero se quita la salida siguiente a la próxima, luego las supresiones: la próxima salida siempre queda. El ajuste **Trayectos mostrados** fija el número de filas. Elige una parada seguida, o escribe cualquier parada (y una línea) en los ajustes del widget. Con **Varias paradas**, un widget muestra varios dispositivos de parada: los de una misma parada se reúnen bajo su nombre; para paradas distintas, cada parada empieza con una fila con su nombre.

### Escenas

Disparadores, una vez por cambio (la primera lectura sirve solo de referencia):

- **SETRAM: salida próxima**: una salida de una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos, contados sobre su estimación en tiempo real.
- **SETRAM: salida suprimida**: un servicio de la próxima hora en una parada seguida se suprime, o no sirve la parada (desvío).

Cada uno da una frase lista, `{{triggerEvent.data.summary}}`, y sus valores (línea, destino, hora, retraso…). La acción **SETRAM: próximas salidas** devuelve el mismo tipo de valores, para ponerlos en un mensaje o probarlos en una condición.

Ejemplos:

- Cuando el T1 hacia Université sale de Gares dentro de 10 minutos → poner en verde la lámpara de la entrada.
- Cuando se suprime una salida de tu parada → enviar el resumen a tu teléfono antes de salir.
- Cada día laborable a las 7:30 → leer las próximas salidas de tu parada y hacer que las anuncie el altavoz de la cocina.

### Transporte

Solo cloud: los datos vienen de internet. El horario una vez al día, el tiempo real de toda la red en una petición.

## Solución de problemas

- **«Desconocido o ambiguo»**: usa **Buscar una parada** y copia el nombre exacto o un identificador de andén; para una línea, su nombre como en el vehículo («T1», «C4», «5», «10A»).
- **«(teórico)» tras una salida**: el servicio todavía no se sigue en tiempo real (la SETRAM envía la próxima hora y media); la hora es la del horario.
- **Ninguna salida en la dirección escrita**: los destinos son las últimas paradas de los servicios («Université», «Antarès-Stade Marie Marvingt», «Espal-Arche de la Nature», «Bellevue-Hauts de Coulaines»); vacía la dirección para verlos todos.
- **Falta una línea Flex-Soir**: no se ofrece, ver Configuración.
- **Sin avisos de tráfico**: la SETRAM no los publica en sus datos abiertos; consulta setram.fr.
- **«Los datos abiertos de SETRAM no responden»**: la integración lo vuelve a intentar en cada lectura; mientras tanto, las salidas vienen del horario guardado.
- **Para avisar de un problema**: pulsa **Diagnóstico** y copia las líneas que empiezan por «SETRAM diagnostic» de la pestaña Registros en una issue de GitHub o una respuesta en el foro, con las versiones de Gladys y de la integración.
