# CoachTT

Analizador de vídeo para entrenadores de tenis de mesa. Eliges un vídeo grabado con el móvil y la app calcula sola los puntos, la trayectoria de la bola, dónde bota y la postura de los jugadores. No hay que rellenar datos.

Todo se calcula en el navegador: **el vídeo no se sube a ningún sitio**.

## Dos modos

### Entrenamiento

Se elige qué medir (velocidad, precisión o mecánica) y se puede cambiar después sin repetir el análisis.

- **Velocidad:** en cada golpe sube una pelota con los km/h máximos, justo al salir de la pala. La naranja es la del golpe más rápido. Gráfico golpe a golpe, media, regularidad y los cinco mejores.
- **Precisión:** botes dentro de la diana, desvío a lo largo y a lo ancho. La diana la marca el entrenador en el mapa o, si no, es el punto donde más coloca el jugador.
- **Mecánica al golpear:** velocidad y aceleración de la mano, codo, hombro, rodilla y tronco, con cuánto varían de un golpe a otro.
- **Práctica de saque:** sigue la bola desde que sale de la mano hasta que la golpea y mide el punto más alto que alcanza (sobre la mesa y sobre el suelo), cuánto sube desde la mano (con la marca de 16 cm del reglamento) y cuánto se desvía de la vertical. Vale grabar de lado, de frente o desde detrás. La escala sale de la gravedad, así que no hace falta que la mesa se vea entera: basta con su borde, y si no lo encuentra se marca con un toque.
- Golpes que se salen de su gesto habitual, con acceso directo al vídeo.
- Ritmo y altura sobre la red.
- La velocidad de cada golpe se ajusta con la bola que llega y la que sale, y con el sonido de la pala y del bote si el vídeo lo tiene.
- Con panel de rebote sigue cada bola de ida y vuelta, también a 30 fps.
- Comparación entre el principio y el final del entrenamiento.

### Partido

- **Cómo jugar contra cada jugador:** dónde falla más, qué evitar y qué suele hacer (saques, restos, direcciones).
- Cada consejo dice con cuántas jugadas cuenta, si es claro o solo un indicio, y deja verlas seguidas en vídeo.
- Marcador, sets, mapa de botes y datos técnicos.
- Reconoce a cada jugador por el color de la ropa, también tras el cambio de campo, si la cámara está quieta y visten distinto.

Se pueden elegir varios vídeos de golpe: se analizan en cola (dos a la vez si el dispositivo tiene 8 núcleos y 8 GB) mientras se usa el resto de la app.

En los dos modos se ve la trayectoria de la bola sobre el vídeo, el mapa de botes en directo y el esqueleto del jugador. Al parar el vídeo aparece la velocidad de la bola en ese instante, y con «Velocidad en directo» se ve también con el vídeo en marcha.

## Descargar el vídeo

Con el botón de la flecha se crea un MP4 con la trayectoria, la burbuja, la velocidad, la diana o el esqueleto dibujados encima. Puede ser entero, solo las series o puntos, o un trozo, a velocidad normal o a cámara lenta. Se crea en el propio móvil, copia el sonido original (a cámara lenta va sin él) y necesita un navegador con WebCodecs, como Chrome.

## Cómo usarlo

Abre <https://juanfm90.github.io/coachTT/> en Chrome.

Para probarlo en tu ordenador: es una web estática, sin instalación ni compilación, pero necesita un servidor: no funciona abriendo `index.html` directamente.

```bash
python3 -m http.server 8000
```

Después abre `http://localhost:8000` en Chrome.

## Cómo grabar

- Móvil quieto, mejor en un trípode.
- De lado y por encima de la mesa, a 3 o 4 metros.
- Toda la mesa dentro y un metro libre a cada lado.
- 60 fps o más y buena luz.

## Limitaciones

- Las velocidades y los ángulos son aproximados, porque salen de una sola cámara. Con vídeo real, la velocidad de la bola puede desviarse alrededor de un 10 %.
- A 25 o 30 fps se pierden botes y el ganador del punto es dudoso. En un partido real de 640×360 a 25 fps, contado a mano en dos trozos, encuentra 56 de 61 botes.
- Con la cámara detrás de un jugador falla más que de lado.
- No mide el efecto. Distinguir derecha de revés es experimental y solo se muestra en entrenamiento.
- Los patrones de un partido necesitan unos 40 puntos como mínimo. Con partidos simulados de 80 puntos encuentra la mayoría de las debilidades reales y rara vez da por claro un patrón que no existe; con partidos reales completos está por comprobar.
- Se ha probado en Chrome de ordenador. Falta comprobarlo en móviles y con más partidos reales.

## Ficheros

| Fichero | Función |
|---|---|
| `index.html`, `app.js` | Interfaz, resultados, mapa y dibujo sobre el vídeo |
| `worker.js` | Lanza el análisis en segundo plano |
| `decode.js` | Lee MP4, MOV, WebM y MKV y extrae los fotogramas |
| `vision.js` | Busca la bola y une sus posiciones |
| `geom.js` | Encuentra la mesa, calcula la cámara y la física del vuelo |
| `stab.js` | Compensa el movimiento de la cámara |
| `saque.js` | Sigue el lanzamiento del saque y mide su altura y desviación |
| `rally.js` | Convierte la trayectoria en botes, golpes y puntos |
| `cadena.js` | Enlaza cada golpe con el anterior para afinar velocidades |
| `sonido.js` | Busca en el audio los golpes de pala, mesa y panel |
| `exporta.js` | Crea el MP4 con los dibujos encima |
| `gesto.js` | Mecánica de cada golpe a partir de la postura |
| `tactica.js` | Patrones del rival y consejos |
| `postura.js` | Detecta la postura de los jugadores |
| `archivo.woff2` | Tipografía Archivo |
| `vision_bundle.mjs`, `vision_wasm_internal.*` | Librería MediaPipe Tasks Vision 0.10.21 |
| `modelo-persona.txt`, `modelo-postura.txt` | Modelos de MediaPipe Pose, en base64 |

## Dentro y fuera de claude.ai

La app nació como artefacto de claude.ai. En otra web cambian dos cosas:

- Los análisis se guardan solo en el navegador donde se hacen. Si se borran sus datos, se pierden.
- No aparece el informe del entrenador escrito por Claude.

## Privacidad

No subas al repositorio vídeos en los que se reconozca a jugadores. El `.gitignore` ya excluye los formatos habituales.

## Licencias

MediaPipe, tanto la librería como los modelos, es de Google y usa la licencia Apache 2.0, incluida en `LICENSE-mediapipe.txt`. Los modelos se han convertido a base64 y se les han añadido metadatos de normalización.

La tipografía Archivo usa la licencia SIL Open Font 1.1, incluida en `LICENSE-archivo.txt`.

El código propio de CoachTT todavía no tiene licencia elegida.
