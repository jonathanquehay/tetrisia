# 008 — Asentamiento elástico al bloquear

**Estado:** propuesto

**Objetivo:** que una pieza no aparezca clavada en la pila como si se hubiera
teletransportado. Al bloquear, sus celdas se dibujan durante 220 ms con un
rebote elástico corto: caen desde unas décimas de fila por encima, se asientan y
hacen uno o dos rebotes cada vez menores hasta quedar exactas. Solo cambia el
dibujo: el bloqueo, la limpieza de líneas, la puntuación y el spawn siguiente
ocurren en el mismo instante que hoy.

**Fuera de alcance:** cambiar el lock delay, la detección de aterrizaje o el
spawn; deformar las celdas (squash/stretch de su escala o de sus esquinas);
animar el colapso de filas (spec 007) ni el descenso de la pieza activa (spec
006); partículas, sonidos, temblor o textos nuevos; animar las piezas que ya
estaban en la pila.

## 1. Principios

1.1. `js/game.js`, `js/board.js` y `js/pieces.js` no cambian. `board.lock()`
sigue escribiendo las celdas en la cuadrícula y `Game` sigue siendo la única
fuente de verdad.

1.2. `js/lock-settle.js` es lógica pura: no conoce el DOM, ni el canvas, ni
`effects.js`, ni `Game`. Recibe las celdas y el tipo que ya emite el evento
`lock` y devuelve cuántas filas se dibuja cada celda por encima de su posición
real, más qué celdas de la cuadrícula deben ocultarse durante la animación.

1.3. La cuadrícula ya contiene la pieza cuando empieza la animación. Para que no
se dibuje dos veces, el render salta esas celdas del bucle normal y las pinta
desde el módulo. Como la animación solo las dibuja **por encima** de su fila
final (nunca por debajo), jamás se solapan con el bloque que tienen debajo.

1.4. El desplazamiento es una oscilación amortiguada acotada a `[0, 0.18]` filas
y termina exactamente en 0. Aunque el `dt` llegue tarde, la última muestra es
siempre la posición final: no quedan celdas flotando.

1.5. Es solo estética: el jugador puede mover la pieza siguiente al instante y
una nueva pieza puede bloquearse mientras dura el asentamiento (en ese caso
sustituye al anterior).

## 2. Comportamiento

2.1. Al recibir `lock` con `cleared === 0`, se guardan sus celdas (x, y, tipo) y
arranca una animación de `SETTLE_MS = 220` ms.

2.2. El desplazamiento en filas es una curva elástica con frenado:

`offset(p) = MAX_LIFT_ROWS * (1 - p)^2 * cos(3π p)`, acotada a `[0, MAX]` con
`MAX_LIFT_ROWS = 0.18` y `p ∈ [0, 1]`.

En `p = 0` vale `MAX` (la pieza se ve ligeramente alta), cruza cero, rebota una
vez hacia arriba con mucha menos amplitud y muere en `p = 1` con `offset = 0`.
La caída inicial se percibe como el golpe y el rebote como la elasticidad; la
amortiguación `(1 - p)^2` evita que el rebote parezca una vibración.

2.3. Con `cleared > 0` no hay asentamiento: la limpieza ya la anima el colapso
de la spec 007 y dos animaciones sobre las mismas filas se estorbarían. Si
llega `lines` con el asentamiento en curso, se cancela y el tablero vuelve a su
posición final.

2.4. Con `prefers-reduced-motion: reduce` no se anima: las celdas se dibujan en
su sitio desde el primer frame.

2.5. El `dt` se limita a 50 ms por frame, igual que en `effects.js`,
`fall-motion.js` y `line-collapse.js`.

2.6. `gameover` y `reset` cancelan la animación; `afterRestart()` también.

2.7. Coste: cuatro celdas por pieza y una comprobación de máscara por celda del
tablero (20 × 10) durante 220 ms. Sin asignaciones por frame más allá de los
valores que devuelve `getCells()`.

## 3. Integración

3.1. `js/lock-settle.js` exporta `SETTLE_MS`, `MAX_LIFT_ROWS`, `MAX_DELTA_MS`,
`elasticOffset(progress)` y `createLockSettle({ columns = 10, rows = 20 } = {})`,
que devuelve:

- `start({ cells, type })`: arranca el asentamiento (ignora celdas inválidas y
  fuera del tablero);
- `update(dt, { reducedMotion })`: avanza el reloj;
- `isActive()`: si hay animación en curso;
- `hides(x, y)`: si esa celda de la cuadrícula debe omitirse del bucle normal;
- `getCells()`: celdas visibles con su tipo y su desplazamiento actual;
- `getState()` y `reset()`.

3.2. La máscara se guarda como un `Set` de índices `y * columns + x`
reconstruido solo en `start()`, no por frame.

3.3. `render.js` acepta `draw(game, { pulse, reducedMotion, offsetY, collapse,
settle })`. En el bucle de la cuadrícula omite las celdas con `settle.hides(x,
y)` y, después de la cuadrícula y antes de la pieza activa, dibuja
`settle.getCells()` con `drawCell` en `(y - offset) * cellSize`. El ghost y las
previews no cambian.

3.4. `main.js` crea `lockSettle`, lo arranca en el listener de `lock` (solo si
`cleared === 0`), lo actualiza en `renderFrame(dt)` con el mismo
`reducedMotion` que el pulso, el descenso y el colapso, lo pasa a
`boardRenderer.draw`, lo reinicia en `afterRestart()`, en `gameover` y en
`lines`, y lo expone en `globalThis.__tetris.lockSettle`.

3.5. El cache-bust sube a `?v=018` en todos los imports de `js/` y en el
`<script>` de `index.html`; `style.css` no cambia.

3.6. Al implementarla, `AGENTS.md` documenta el módulo, la integración, la
regla de "el asentamiento solo se interpola en el dibujo" y el comando de
pruebas.

## 4. Casos límite

- Pieza que bloquea limpiando líneas: sin asentamiento; manda el colapso.
- Segunda pieza que bloquea durante el asentamiento: la nueva sustituye a la
  anterior; las celdas viejas vuelven a dibujarse desde la cuadrícula, sin
  huecos ni duplicados.
- Game over o reinicio a mitad: se cancela y todo queda en su sitio.
- Pieza cuya celda superior queda en `y = 0`: el desplazamiento se acota para
  no dibujar por encima del tablero (`y - offset >= 0`); el render lo recorta.
- Celdas con `y < 0` o `y >= rows`: se ignoran al arrancar.
- `start()` sin celdas, con `cells` no array o con todas inválidas: no hace
  nada y no cancela una animación en curso.
- Pestaña en segundo plano: el `dt` acotado evita saltos y el estado termina
  siempre en 0.
- Movimiento reducido activado a mitad de animación: se detiene y se dibuja en
  la posición final.

## 5. Pruebas

`tests/lock-settle.test.js` (unos 13 casos):

- `start` con celdas válidas activa la animación y la máscara contiene exactamente
  esas celdas;
- `start` sin celdas, con `null` o con celdas fuera del tablero es un no-op;
- el desplazamiento arranca en `MAX_LIFT_ROWS` y termina en 0 exacto;
- nunca es negativo ni mayor que `MAX_LIFT_ROWS` en todo el recorrido;
- hay al menos un rebote (el desplazamiento vuelve a subir tras cruzar cero);
- la duración es 220 ms;
- `dt` mayor de 50 ms se acota;
- movimiento reducido desactiva la animación desde el primer frame;
- `reset()` a mitad deja `hides` en falso y `getCells()` vacío;
- un segundo `start()` sustituye al primero;
- `hides` devuelve false al terminar;
- `getCells()` copia el tipo y expone `offset` por celda;
- `getState()` expone `active`, `progress`, `elapsed`, `duration`, `count`.

## 6. Criterios de aceptación

- [ ] Al bloquear sin limpiar, la pieza se asienta con un rebote corto de 220 ms
      y termina exacta sobre la pila, sin huecos ni celdas duplicadas.
- [ ] Nunca se dibuja por debajo de su fila final ni por encima del tablero.
- [ ] Bloquear con limpieza no añade asentamiento: solo se ve el colapso.
- [ ] La simulación no cambia: lock, spawn, colisión, puntuación y eventos
      ocurren como antes.
- [ ] Con movimiento reducido el resultado es el de hoy (sin animación).
- [ ] Reinicio, game over y limpieza cancelan la animación.
- [ ] Los 135 tests actuales pasan sin cambios y los nuevos también.
- [ ] Sin errores en consola y 60 fps con música y efectos.
- [ ] Verificado a mano con una pieza aislada y una que aterriza encima de
      otra: capturas a 0, 80, 140 y 220 ms muestran el rebote y el reposo.
