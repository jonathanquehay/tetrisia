# Tetris

## Estado actual
- Núcleo lógico en `js/{pieces,board,game}.js`, render en `js/render.js`, teclado en `js/input.js`, controles táctiles en `js/touch.js`, efectos en `js/effects.js` y orquestación en `js/main.js`.
- UI completa en `index.html` y `style.css`: tablero canvas 10x20, HUD de puntos/nivel/líneas, previews de siguiente pieza y hold, overlay de game over con botón táctil de reinicio.
- Efectos visuales (spec `specs/002-efectos.md`): partículas al bloquear, destello/disolución de líneas, temblor de pantalla, brillo de la pieza fantasma y estela de hard drop.
- Audio (spec `specs/003-sonido.md`): `js/audio.js` sintetiza efectos y una música chiptune original con Web Audio API; botón de silencio persistente y atajo `M`.
- Responsive y táctil (spec `specs/004-responsive-tactil.md`): `100dvh` con safe areas, panel compacto sobre el tablero en pantallas estrechas, canvas nítido con backing store = CSS × `min(DPR, 2)` y pad táctil de 7 botones visible solo con `@media (pointer: coarse)`.
- Pruebas en `tests/core.test.js`, `tests/input.test.js`, `tests/effects.test.js`, `tests/audio.test.js` y `tests/touch.test.js` (61 pruebas).
- No hay `package.json`, build ni lint.
- Las skills en `.agents/skills/` (`game-engine`, `threejs`, `create-game-vfx`, `vfx`) son material de consulta, no código del juego.

## Stack y estructura
- HTML, CSS y JavaScript puro (módulos ES). Sin librerías ni build.
- `main.js` es el entrypoint; `index.html` lo carga con `<script type="module">`.
- `board`/`pieces`/`game` no dependen del DOM. `Game.update(dt)` contiene la simulación; `startLoop()` envuelve `requestAnimationFrame` con delta time y acepta rAF/visibilidad inyectables para tests.
- `render.js` solo dibuja canvas (tablero, pieza activa, ghost y previews) y expone `resize(cssWidth, cssHeight)` para fijar el backing store al tamaño CSS; `input.js` traduce teclado, aplica DAS/ARR, evita el scroll con flechas/espacio y avisa del atajo de mute con `onMute`; no conoce el audio.
- `touch.js` traduce Pointer Events a las mismas acciones del juego (`move`, `rotate`, `hardDrop`, `hold`, `softDropStep`) con DAS/ARR propios, y añade gestos sobre el tablero: toque = rotar, desliz horizontal = mover por pasos de 24 px, desliz abajo = hard drop. No muta el estado ni conoce el audio; `releaseAll()` corta repeticiones y `destroy()` retira listeners.
- `effects.js` es solo visual: consume eventos (`lock`, `lines`, `harddrop`, `gameover`, `reset`) emitidos por `Game` y nunca muta el estado del juego. Usa pools acotados (420 partículas con free-list, 8 destellos, 6 estelas) y un presupuesto de emisión por evento (32 bloqueo, 120 líneas, 12 hard drop).
- Las partículas se dibujan con sprites radiales cacheados por color; solo las chispas usan composición aditiva. El temblor escribe `transform` cuantizado y lo restaura a `''`.
- `audio.js` es solo de salida: `createAudio()` devuelve `unlock`, `handle`, `play`, `setMuted`, `toggleMute`, `isMuted`, `setMusicState`, `getState` y `destroy`. Un único `AudioContext` perezoso, buses `sfx`/`music`, compresor, ruido cacheado, límite de 16 voces (3 por cue) y planificador de música con lookahead fuera de rAF. No lee ni muta el juego.
- `main.js` crea el audio, lo desbloquea en el primer gesto, conecta los eventos, actualiza la música (`playing`/`danger`/`gameover`), sincroniza el botón `#sound-toggle`, destruye el audio en `pagehide`, ajusta el tablero al espacio disponible (`syncCanvasSize`), comparte el flujo de reinicio entre teclado y botón, integra `touch.update(dt)` en el bucle y expone `globalThis.__tetris = { game, effects, audio, boardRenderer, touch, syncCanvasSize }` como handle de depuración.
- `game.js` emite además `move`, `rotate`, `hold` y `levelup` solo tras una acción con éxito; `lock` incluye `cleared` para que el audio suprima el golpe cuando hay limpieza.
- Las tablas SRS usan coordenadas `y` hacia abajo; no invertirlas al añadir render o nuevas rotaciones.

## Reglas y controles
- Tablero 10x20, rotación SRS con wall kicks, randomizer 7-bag, gravedad por nivel, lock delay de 500 ms y limpieza de líneas.
- Controles: `←`/`→` mover (DAS 150 ms, ARR 40 ms), `↓` soft drop, `↑`/`X` rotar horario, `Z`/`Ctrl` antihorario, `Espacio` hard drop, `C`/`Shift` hold, `M` silenciar/activar sonido, `R` reiniciar tras game over.
- Táctil: pad de 7 botones (hold, anti, horario, soltar, izq, bajar, der) bajo el tablero, solo visible con `@media (pointer: coarse)`. Mantener izquierda/derecha/bajar repite con DAS 150 ms y ARR 40 ms. Gestos sobre el tablero: toque rota, desliz horizontal mueve, desliz abajo hace hard drop. El overlay de game over incluye botón `Reiniciar`.
- El tablero mantiene proporción 1:2. En pantallas estrechas el panel (puntos/nivel/líneas/siguiente/hold/sonido) va encima en fila compacta; en horizontal el panel y el pad quedan a la derecha. `body` usa `100dvh` con `env(safe-area-inset-*)`.
- El canvas de tablero/efectos fija su backing store a CSS × `min(devicePixelRatio, 2)` y se recalcula en `resize`/`orientationchange`; no volver a fijar 300×600 como tamaño interno.
- El audio nunca debe bloquear una jugada. Un fallo de `AudioContext` o `localStorage` deja el juego mudo y jugable.
- Separa la lógica (`board`, `pieces`, `game`) del render en canvas.
- No añadir efectos que muten el juego ni trabajo por partícula en el bucle: reutilizar pools y respetar `prefers-reduced-motion`.

## Verificación
- Ejecutar todas las pruebas: `node --experimental-default-type=module --test tests/core.test.js tests/input.test.js tests/effects.test.js tests/audio.test.js tests/touch.test.js`.
- Una sola prueba: añadir `--test-name-pattern="hard drop"` antes de las rutas.
- El flag es necesario porque no hay `package.json` y Node trataría los `.js` como CommonJS.
- Los módulos ES no cargan desde `file://`. Sirve la raíz por HTTP con cualquier servidor estático y abre `http://localhost:8000/`.
- Comprobar en el navegador: la consola debe quedar sin errores, el HUD debe actualizarse, los efectos deben verse, el overlay de game over debe permitir reiniciar con `R` o con el botón y el botón `#sound-toggle`/`M` debe alternar `aria-pressed` y `tetris:muted`.
- Comprobar responsive/táctil (Playwright o DevTools con emulación móvil): `@media (pointer: coarse)` muestra el pad de 7 botones (≥48 px), el tablero conserva 1:2 sin scroll, el panel queda encima (vertical) o a la derecha (horizontal), el canvas interno mide CSS × `min(DPR, 2)`, mantener izquierda/bajar repite y los gestos del tablero funcionan.
- `globalThis.__tetris` expone `{ game, effects, audio, boardRenderer, touch, syncCanvasSize }` para inspeccionar estado y forzar game over/reinicio en la verificación.
- Rendimiento medido en Edge headless con música y efectos activos: DPR 1 mantiene 60 fps (p95 = 16,8 ms); en headless con DPR 2 el render software del navegador es el cuello de botella, no `effects.js` ni `audio.js`.
