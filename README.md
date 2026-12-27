# CoachTT

Analizador de vídeo para entrenadores de tenis de mesa. Eliges un vídeo grabado con el móvil y la app calcula sola los puntos, la trayectoria de la bola, dónde bota y la postura de los jugadores. No hay que rellenar datos.

Todo se calcula en el navegador: **el vídeo no se sube a ningún sitio**.

## Qué hace

- Encuentra la mesa y sigue la bola, también con el móvil en la mano o con zoom.
- Cuenta puntos y golpes, y propone el ganador de cada punto.
- Sitúa los botes en un mapa de la mesa: todos a la vez o en directo, según avanza el vídeo.
- Calcula la velocidad de los golpes y la altura sobre la red.
- Reconoce los entrenamientos de un solo jugador, también con panel de rebote.
- **Mecánica del jugador:** dibuja las articulaciones y extremidades sobre el vídeo y da los ángulos de codo, hombro, rodilla y tronco.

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

- Las velocidades y los ángulos son aproximados, porque salen de una sola cámara.
- A 25 o 30 fps se pierden botes y el ganador del punto es dudoso.
- Con la cámara detrás de un jugador falla más que de lado.
- No mide el efecto ni distingue derecha de revés.
- Se ha probado en Chrome de ordenador. Falta comprobarlo en móviles y con más partidos reales.

## Ficheros

| Fichero | Función |
|---|---|
| `index.html`, `app.js` | Interfaz, resultados, mapa y dibujo sobre el vídeo |
| `worker.js` | Lanza el análisis en segundo plano |
| `decode.js` | Lee el MP4 y extrae los fotogramas |
| `vision.js` | Busca la bola y une sus posiciones |
| `geom.js` | Encuentra la mesa, calcula la cámara y la física del vuelo |
| `stab.js` | Compensa el movimiento de la cámara |
| `rally.js` | Convierte la trayectoria en botes, golpes y puntos |
| `postura.js` | Detecta la postura de los jugadores |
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

El código propio de CoachTT todavía no tiene licencia elegida.
