# 007 — Colapso de filas

**Estado:** propuesto

**Objetivo:** que la pila no salte de golpe al limpiar líneas. Las filas que
estaban por encima de la línea eliminada caen a su nueva posición en 140 ms
(180 ms en un Tetris) con frenado final, mientras el hueco de la línea se cierra
bajo el destello. Solo cambia el dibujo: la simulación sigue limpiando,
puntuando y generando la siguiente pieza en el mismo instante que hoy.

**Fuera de alcance:** cambiar el destello, las partículas, los textos flotantes
o el temblor de la limpieza; animar el descenso de la pieza activa (eso es la
spec 006); mover el HUD, las previews o el hold; añadir sonidos; pausar el juego
durante la animación; suavizar el movimiento horizontal o la rotación.

## 1. Principios

1.1. `js/game.js`, `js/board.js` y `js/pieces.js` no cambian. `board.clearLines()`
sigue limpiando de forma inmediata y `Game` sigue siendo la única fuente de
verdad. El evento `lines` ya lleva `rows` con los índices de las filas
eliminadas en coordenadas de antes de limpiar, que es todo lo que hace falta.

1.2. `js/line-collapse.js` es lógica pura: no conoce el DOM, ni el canvas, ni
`effects.js`, ni `Game`. Recibe la lista de filas eliminadas y devuelve, para
cada fila del tablero, cuántas filas se dibuja por encima de su posición real.

1.3. El tablero ya está limpio cuando empieza la animación; lo que se dibuja son
las filas supervivientes en su posición antigua y se deslizan hacia la nueva.
Como cada celda se dibuja siempre entre su fila de origen y su fila final, la
pila nunca se pinta dentro del suelo ni por debajo de su posición definitiva.

1.4. Las filas conservan su orden y su separación durante todo el recorrido: dos
filas contiguas pueden juntarse visualmente con el hueco que se cierra, pero
nunca se solapan ni se cruzan.

1.5. La animación es solo estética: la siguiente pieza se genera al instante y
colisiona contra la cuadrícula ya limpia. El jugador puede seguir jugando
mientras la pila termina de asentarse.

## 2. Comportamiento

2.1. Al limpiar 1, 2 o 3 líneas el colapso dura `COLLAPSE_MS = 140` ms. Un
Tetris dura `TETRIS_COLLAPSE_MS = 180` ms, porque la pila baja hasta cuatro
filas y un recorrido tan largo con la misma duración se leería como un salto.
La curva es `easeOutQuad`, la misma de `fall-motion.js`: arranca rápido y frena
al asentarse.

2.2. Cada fila final se dibuja en `y - drop * (1 - eased)`, donde `drop` es el
número de filas eliminadas que tenía por debajo en la cuadrícula anterior y
`eased` va de 0 a 1. Al empezar, la fila se ve en su sitio viejo; al terminar,
en el nuevo. Las filas por debajo de todas las líneas eliminadas tienen
`drop = 0` y no se mueven.

2.3. El reparto se calcula una sola vez al empezar, recorriendo las filas de
antes de limpiar: `final = origen + líneasEliminadasPorDebajo(origen)`. Cuesta
20 × 4 comparaciones como mucho y no se repite por frame.

2.4. El hueco de la línea se cierra bajo el destello existente
(`dissolveLines`, 190 ms), que sigue dibujándose en la fila original. No se
añade una segunda capa: el destello tapa el hueco desde el primer frame y se
apaga mientras las filas de arriba lo ocupan.

2.5. Con `prefers-reduced-motion: reduce` el tablero se dibuja directamente en
su posición final, como hoy: sin colapso y sin retraso.

2.6. El dt se limita a 50 ms por frame, igual que en `effects.js` y
`fall-motion.js`, para que una pestaña en segundo plano no se salte la
animación ni deje el estado a medias.

2.7. Si llega otra limpieza durante la animación (no debería: el lock delay es
de 500 ms y el colapso máximo de 180 ms), la nueva sustituye a la anterior.
`reset()` la cancela y deja todas las filas en su sitio.

2.8. Coste: un array de 20 posiciones recalculado por frame (o ninguno, si se
guardan los `drop` y se multiplican al dibujar), sin partículas ni trabajo por
celda. El bucle de dibujo del tablero ya recorre 20 × 10 celdas; solo cambia la
`y` de cada fila.

## 3. Integración

3.1. `js/line-collapse.js` exporta `COLLAPSE_MS`, `TETRIS_COLLAPSE_MS`,
`MAX_DELTA_MS` y `createLineCollapse({ height = 20 } = {})`, que devuelve:

- `start(rows)`: arranca el colapso con los índices de las filas eliminadas;
- `update(dt, { reducedMotion })`: avanza el reloj y devuelve si sigue activo;
- `shiftFor(row)`: filas que esa fila final se dibuja por encima (0–4);
- `isActive()`, `getState()` y `reset()`.

3.2. Reutiliza `easeOutQuad` importado de `js/fall-motion.js` para que ambas
animaciones frenen igual y haya una sola curva en el proyecto.

3.3. `render.js` acepta `draw(game, { pulse, reducedMotion, offsetY, collapse })`.
Al pintar cada fila del tablero usa `collapse.shiftFor(y)` (0 si no hay
colapso) y dibuja la fila en `(y - shift) * cellSize`. La pieza activa, el ghost
y las previews no cambian.

3.4. `main.js` crea `lineCollapse`, escucha `game.on('lines', ({ rows }) =>
lineCollapse.start(rows))`, lo actualiza en `renderFrame(dt)` con el mismo
`reducedMotion` que el pulso y el descenso, se lo pasa a `boardRenderer.draw`,
lo reinicia en `afterRestart()` y con `gameover`/`reset`, y lo expone en
`globalThis.__tetris.lineCollapse`.

3.5. El cache-bust sube a `?v=017` en todos los imports de `js/` y en el
`<script>` de `index.html`; `style.css` no cambia.

3.6. Al implementarla, `AGENTS.md` documenta el módulo, la integración, la
regla de "el colapso solo se interpola en el dibujo" y el comando de pruebas.

## 4. Casos límite

- Limpiar la fila inferior: todas las filas de arriba bajan una posición y la
  inferior no se mueve.
- Limpiar dos o más filas contiguas: las de arriba bajan tantas posiciones como
  líneas había debajo; las de abajo no se mueven.
- Limpiar filas no contiguas: las filas entre ambas bajan una, las de arriba
  bajan dos.
- Tetris: `drop` máximo 4 y duración 180 ms.
- Limpieza que además provoca game over: el colapso se reinicia y el tablero
  queda quieto detrás del overlay.
- Limpieza sin filas: `start([])` no hace nada y no altera una animación en
  curso (no se emite `lines`).
- Pestaña en segundo plano: el dt acotado evita saltos y el estado termina
  siempre en offset 0.
- Movimiento reducido activado a mitad de animación: se detiene y se dibuja en
  la posición final.

## 5. Pruebas

`tests/line-collapse.test.js` (unos 14 casos):

- una fila limpiada desplaza 1 a las de arriba y 0 a las de abajo;
- dos filas contiguas desplazan 2 a la pila superior;
- dos filas separadas desplazan 1 entre ellas y 2 por encima;
- la fila inferior nunca cambia;
- `shiftFor` devuelve 0 fuera de rango y 0 con el módulo inactivo;
- el progreso es monótono y termina en 0 exacto;
- duración 140 ms (1–3 líneas) y 180 ms (4 líneas);
- `dt` mayor de 50 ms se acota;
- movimiento reducido desactiva el colapso desde el primer frame;
- `reset()` a mitad deja todo en 0;
- un segundo `start()` sustituye al primero;
- `getState()` expone `active`, `progress`, `rows` y `duration`;
- ninguna fila se dibuja por debajo de su posición final ni por encima de la 0.

## 6. Criterios de aceptación

- [ ] Al limpiar 1, 2 o 3 líneas la pila cae en 140 ms; un Tetris en 180 ms,
      con curva ease-out y sin saltos.
- [ ] El hueco se cierra bajo el destello existente, sin costuras ni celdas
      superpuestas.
- [ ] La fila inferior y las filas por debajo de la limpieza no se mueven.
- [ ] La simulación no cambia: spawn, colisión, lock delay, puntuación y
      eventos ocurren como antes.
- [ ] Con movimiento reducido el resultado es el de hoy (corte instantáneo).
- [ ] Reinicio y game over limpian la animación.
- [ ] Los 119 tests actuales pasan sin cambios y los nuevos también.
- [ ] En el navegador: 0 errores de consola, 60 fps con música y efectos, y el
      canvas sigue nítido en móvil (backing store = CSS × `min(DPR, 2)`).
- [ ] Verificado a mano con una limpieza sencilla y un Tetris: capturas a 0, 70
      y 140/180 ms muestran la pila en posición vieja, intermedia y final.
