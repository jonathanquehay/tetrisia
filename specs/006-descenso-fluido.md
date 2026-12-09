# 006 — Descenso fluido

**Estado:** implementado y verificado

**Objetivo:** que la pieza no salte de fila en fila. El descenso vertical se
dibuja como un deslizamiento corto de 60 ms con frenado final, sin tocar la
simulación: la colisión, el lock delay, la puntuación y los eventos ocurren
exactamente cuando ocurrían antes.

**Fuera de alcance:** suavizar el movimiento horizontal, la rotación o la
entrada de piezas nuevas; cambiar la gravedad, el soft drop o el lock delay;
efectos de partículas nuevos.

## 1. Principios

1.1. `js/game.js`, `js/board.js` y `js/pieces.js` no cambian. El descenso sigue
siendo discreto y `Game` sigue siendo la única fuente de verdad.

1.2. `js/fall-motion.js` es lógica pura: no conoce el DOM, ni el canvas, ni
`effects.js`. Solo lee `game.status` y `game.active.y` y devuelve un offset en
filas para el render.

1.3. La pieza se dibuja entre su posición anterior y la actual, ambas válidas.
Como el offset siempre está en `[0, 1]` y solo se mueve hacia arriba en el
dibujo, la pieza nunca puede pintarse dentro del stack.

## 2. Comportamiento

2.1. Cada fila recorrida se dibuja como un deslizamiento de 60 ms con
`easeOutQuad`: arranca rápido y frena al llegar, para que el apoyo se note sin
alargar la caída.

2.2. Si llega otra fila mientras se está deslizando, el movimiento continúa
desde lo que ya se estaba dibujando, sin saltos, y el retraso nunca supera una
fila (`MAX_LAG_ROWS = 1`). Con soft drop a 50 ms por fila no se acumula retraso:
al soltar, la pieza se asienta en menos de 70 ms.

2.3. Se dibuja en su sitio, sin interpolar, cuando:

- la pieza es nueva (spawn, reinicio o hold): cambia la referencia del objeto;
- se rota (la rotación valida una silueta nueva, que podría recortar un techo
  si se dibujara en una fila intermedia);
- la pieza sube (wall kick hacia arriba);
- el salto es mayor de `SNAP_ROWS = 2.5` filas (un hard drop largo);
- el estado no es `playing` o no hay pieza activa;
- el jugador tiene `prefers-reduced-motion: reduce`.

2.4. El dt se limita a 50 ms por frame, igual que en `effects.js`, para que una
pestaña en segundo plano no se salte la animación ni descoloque el estado.

2.5. La pieza fantasma no se interpola: sigue dibujándose exacta en su fila de
aterrizaje, que es la información que el jugador necesita.

2.6. Coste: una multiplicación y dos acotaciones por frame. Sin asignaciones,
sin trabajo por celda y sin partículas.

## 3. Integración

3.1. `js/fall-motion.js` exporta `GLIDE_MS`, `MAX_LAG_ROWS`, `SNAP_ROWS`,
`MAX_DELTA_MS`, `easeOutQuad` y `createFallMotion({ glideMs })`, que devuelve
`update(game, dt, { reducedMotion })`, `reset()`, `getOffset()` y
`getState()`.

3.2. `render.js` acepta `draw(game, { offsetY })` además de `pulse` y
`reducedMotion`; `offsetY` son las filas que la pieza activa se dibuja por
encima de su posición real (0 a 1).

3.3. `main.js` crea la instancia, la actualiza en `renderFrame(dt)` con el mismo
`reducedMotion` que usa el pulso, la reinicia en `afterRestart()` y la expone en
`globalThis.__tetris.fallMotion`.

## 4. Criterios de aceptación

- [x] Una fila tarda 60 ms en dibujarse, con curva ease-out.
- [x] El offset nunca es negativo ni mayor que una fila.
- [x] Soft drop encadenado no acumula retraso.
- [x] Hard drop largo, rotación, hold, spawn y game over se dibujan sin deslizar.
- [x] Con movimiento reducido el comportamiento es el de antes.
- [x] Los 104 tests previos siguen pasando sin cambios (`tests/fall-motion.test.js`
      añade 15).
