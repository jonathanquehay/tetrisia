# Tetris

## Estado actual
- Núcleo lógico en `js/{pieces,board,game,missions}.js`, render en `js/render.js`, teclado en `js/input.js`, controles táctiles en `js/touch.js`, efectos en `js/effects.js` y orquestación en `js/main.js`.
- UI completa en `index.html` y `style.css`: tablero canvas 10x20, HUD de puntos/nivel/líneas, tarjeta de misión con barra de progreso, previews de siguiente pieza y hold, overlay de game over con botón táctil de reinicio.
- Efectos visuales (specs `specs/002-efectos.md` y `specs/005-combos-y-misiones.md`): partículas al bloquear, destello/disolución de líneas, temblor de pantalla (5 px por una línea, ~15 px por Tetris; en móvil ×1,8), brillo de la pieza fantasma, estela de hard drop, textos flotantes de líneas/combo y celebración al cumplir una misión.
- Audio (spec `specs/003-sonido.md`): `js/audio.js` sintetiza efectos y una música chiptune original con Web Audio API; botón de silencio persistente y atajo `M`; cue propio `mission`.
- Responsive y táctil (spec `specs/004-responsive-tactil.md`): `100dvh` con safe areas, panel compacto sobre el tablero en pantallas estrechas, tablero de hasta 360 × 720 (1,2 × el tamaño lógico) cuando hay espacio, canvas nítido con backing store = CSS × `min(DPR, 2)` y pad táctil de 7 botones visible solo con `@media (pointer: coarse)`.
- Combos y misiones (spec `specs/005-combos-y-misiones.md`): el nivel avanza solo al cumplir la misión; los textos flotantes y el combo se dibujan en el canvas de efectos.
- Pruebas en `tests/core.test.js`, `tests/input.test.js`, `tests/effects.test.js`, `tests/audio.test.js`, `tests/touch.test.js` y `tests/missions.test.js` (82 pruebas).
- No hay `package.json`, build ni lint.
- Las skills en `.agents/skills/` (`game-engine`, `threejs`, `create-game-vfx`, `vfx`) son material de consulta, no código del juego.

## Stack y estructura
- HTML, CSS y JavaScript puro (módulos ES). Sin librerías ni build.
- `main.js` es el entrypoint; `index.html` lo carga con `<script type="module">`.
- `board`/`pieces`/`game` no dependen del DOM. `Game.update(dt)` contiene la simulación; `startLoop()` envuelve `requestAnimationFrame` con delta time y acepta rAF/visibilidad inyectables para tests.
- `render.js` solo dibuja canvas (tablero, pieza activa, ghost y previews) y expone `resize(cssWidth, cssHeight)` para fijar el backing store al tamaño CSS; `input.js` traduce teclado, aplica DAS/ARR, evita el scroll con flechas/espacio y avisa del atajo de mute con `onMute`; no conoce el audio.
- `touch.js` traduce Pointer Events a las mismas acciones del juego (`move`, `rotate`, `hardDrop`, `hold`, `softDropStep`) con DAS/ARR propios, y añade gestos sobre el tablero: toque = rotar, desliz horizontal = mover por pasos de 24 px, desliz abajo = hard drop. No muta el estado ni conoce el audio; `releaseAll()` corta repeticiones y `destroy()` retira listeners.
- `effects.js` es solo visual: consume eventos (`lock`, `lines`, `linesCleared`, `harddrop`, `mission`, `gameover`, `reset`) emitidos por `Game` y nunca muta el estado del juego. Usa pools acotados (420 partículas con free-list, 8 destellos, 6 estelas, 8 textos flotantes) y un presupuesto de emisión por evento (32 bloqueo, 120 líneas, 12 hard drop, 90 misión).
- Los textos flotantes escalan con las líneas (`x1`/`x2`/`x3`/`x4` + `TETRIS!`), añaden `COMBO xN` desde combo 2, son grandes (46–70 px; la `x4` y `TETRIS!` se dibujan en dos textos para no cortarse), suben 84 px, crecen y se desvanecen en 800 ms. Se reducen solo si no caben en el ancho del tablero. Con movimiento reducido se dibujan sin desplazamiento ni crecimiento.
- Las partículas se dibujan con sprites radiales cacheados por color; solo las chispas usan composición aditiva. El temblor escribe `transform` cuantizado y lo restaura a `''`.
- `audio.js` es solo de salida: `createAudio()` devuelve `unlock`, `handle`, `play`, `setMuted`, `toggleMute`, `isMuted`, `setMusicState`, `getState` y `destroy`. Un único `AudioContext` perezoso, buses `sfx`/`music`, compresor, ruido cacheado, límite de 16 voces (3 por cue) y planificador de música con lookahead fuera de rAF. No lee ni muta el juego.
- `missions.js` es data-driven y no conoce el DOM ni el motor: exporta `MISSION_TYPES`, `FIXED_MISSIONS` (5 niveles; el nivel 1 pide 5 líneas sencillas, no 5 líneas acumuladas), `randomMission`, `missionForLevel` y `createMissionTracker`. El tracker expone `start(level)`, `reset(level)`, `handle(event, payload)` y `getProgress()`; consume `linesCleared`, `lock`, `tick` y `rotate` y devuelve `{ mission, progress, target, ratio, finished, rotations, limit, completed }`.
- `main.js` crea el audio y el tracker de misiones, lo desbloquea en el primer gesto, conecta los eventos, actualiza la música (`playing`/`danger`/`gameover`), sincroniza el botón `#sound-toggle`, destruye el audio en `pagehide`, ajusta el tablero al espacio disponible (`syncCanvasSize`), comparte el flujo de reinicio entre teclado y botón, integra `touch.update(dt)` en el bucle, completa misiones (`audio.play('mission')`, aviso, partículas, `game.setLevel`, siguiente misión) y expone `globalThis.__tetris = { game, effects, audio, boardRenderer, missions, touch, syncCanvasSize }` como handle de depuración.
- El fondo cambia de tinte al pasar de misión: `syncLevelTint()` escribe `body.dataset.tint` (0–5, cicla cada 6 niveles) y `style.css` pinta `body::before` con `--tint-rgb`/`--tint-alpha` (muy tenue, transición de 900 ms, desactivada con movimiento reducido).
- `game.js` emite además `move`, `rotate`, `hold`, `linesCleared` y `tick` solo tras una acción con éxito; `lock` y `linesCleared` incluyen `cleared`/`count`, `combo`, `score` y `totalLines`, y `setLevel(n)` emite `levelup`. El nivel ya no sube por cada 10 líneas: lo decide `main.js` al completar la misión.
- Una jugada puede emitir `lock` y `linesCleared`; al completar una misión `main.js` bloquea los eventos restantes de esa jugada hasta el siguiente `tick` para descartar el excedente.
- Las tablas SRS usan coordenadas `y` hacia abajo; no invertirlas al añadir render o nuevas rotaciones.

## Reglas y controles
- Tablero 10x20, rotación SRS con wall kicks, randomizer 7-bag, gravedad por nivel, lock delay de 500 ms y limpieza de líneas. El nivel avanza al cumplir la misión, nunca solo por líneas.
- Combos: cada bloqueo que limpia líneas sube el combo, un bloqueo sin limpiar lo reinicia. La misión de combo usa el máximo alcanzado; un Tetris cuenta como 1 Tetris y como 4 líneas, no como 4 misiones.
- Controles: `←`/`→` mover (DAS 150 ms, ARR 40 ms), `↓` soft drop, `↑`/`X` rotar horario, `Z`/`Ctrl` antihorario, `Espacio` hard drop, `C`/`Shift` hold, `M` silenciar/activar sonido, `R` reiniciar tras game over.
- Táctil: pad de 7 botones (hold, anti, horario, soltar, izq, bajar, der) bajo el tablero, solo visible con `@media (pointer: coarse)`. Mantener izquierda/derecha/bajar repite con DAS 150 ms y ARR 40 ms. Gestos sobre el tablero: toque rota, desliz horizontal mueve, desliz abajo hace hard drop. El overlay de game over incluye botón `Reiniciar`.
- El tablero mantiene proporción 1:2 y puede crecer hasta 360 px de ancho (`MAX_BOARD_WIDTH = boardRenderer.width * 1.2` en `main.js`). En pantallas estrechas el panel (puntos/nivel/líneas/siguiente/hold/sonido en una fila y misión debajo, ≤ 130 px) va encima; en horizontal el panel y el pad quedan a la derecha. `body` usa `100dvh` con `env(safe-area-inset-*)`. En 390 × 844 el tablero mide ≈294 × 588 (celda ≈29,4 px) y en tablet vertical llega a 360 × 720.
- La misión se muestra en `#mission-card` con `role="progressbar"` y `aria-valuenow`/`aria-valuemax` sincronizados; el aviso `#mission-toast` (`role="status"`, `aria-live="polite"`) aparece al completarla y se oculta a los 1,6 s.
- El canvas de tablero/efectos fija su backing store a CSS × `min(devicePixelRatio, 2)` y se recalcula en `resize`/`orientationchange`; no volver a fijar 300×600 como tamaño interno.
- El audio nunca debe bloquear una jugada. Un fallo de `AudioContext` o `localStorage` deja el juego mudo y jugable.
- Separa la lógica (`board`, `pieces`, `game`) del render en canvas.
- No añadir efectos que muten el juego ni trabajo por partícula en el bucle: reutilizar pools y respetar `prefers-reduced-motion`.

## Verificación
- Ejecutar todas las pruebas: `node --experimental-default-type=module --test tests/core.test.js tests/input.test.js tests/effects.test.js tests/audio.test.js tests/touch.test.js tests/missions.test.js`.
- Una sola prueba: añadir `--test-name-pattern="hard drop"` antes de las rutas.
- El flag es necesario porque no hay `package.json` y Node trataría los `.js` como CommonJS.
- Los módulos ES no cargan desde `file://`. Sirve la raíz por HTTP con cualquier servidor estático y abre `http://localhost:8000/`.
- Comprobar en el navegador: la consola debe quedar sin errores, el HUD y la misión deben actualizarse, los textos flotantes y las partículas deben verse, el overlay de game over debe limpiar los textos y permitir reiniciar con `R` o con el botón y el botón `#sound-toggle`/`M` debe alternar `aria-pressed` y `tetris:muted`.
- Comprobar misiones en el navegador: cinco limpiezas sencillas completan el nivel 1 (un doble o un Tetris no cuentan), el nivel 2 muestra "Haz 2 dobles", una jugada que completa una misión no avanza la siguiente y un Tetris cuenta como 1 Tetris.
- Los imports de módulos llevan sufijo `?v=NNN` (`main.js` → módulos → `pieces.js`); al publicar cambios en `js/` hay que subir ese número en todos los imports para evitar que GitHub Pages mezcle HTML nuevo con JS cacheado.
- Comprobar responsive/táctil (Playwright o DevTools con emulación móvil): `@media (pointer: coarse)` muestra el pad de 7 botones (≥48 px), el tablero conserva 1:2 sin scroll, el panel queda encima (vertical) o a la derecha (horizontal), el canvas interno mide CSS × `min(DPR, 2)`, mantener izquierda/bajar repite y los gestos del tablero funcionan.
- `globalThis.__tetris` expone `{ game, effects, audio, boardRenderer, missions, touch, syncCanvasSize }` para inspeccionar estado y forzar game over/reinicio en la verificación.
- Rendimiento medido en Edge headless con música y efectos activos: DPR 1 mantiene 60 fps (p95 = 16,8 ms); en headless con DPR 2 el render software del navegador es el cuello de botella, no `effects.js` ni `audio.js`.
