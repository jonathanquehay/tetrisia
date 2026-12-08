# 002 — Efectos visuales

**Estado:** implementado y verificado

**Objetivo:** añadir una capa de efectos visuales al Tetris existente —partículas al bloquear, destello y disolución de líneas, temblor de pantalla, brillo de la pieza fantasma y estela de hard drop— sin tocar la simulación ni comprometer los 60 fps.

**Fuera de alcance:** sonido, flashes de pantalla completa, screenshake persistente, efectos 3D/WebGL, explosiones con sprites externos, cambios en reglas, puntuación o controles.

## 1. Principios

1.1. `js/effects.js` es una capa **solo visual**. No crea, mueve, rota, bloquea ni elimina piezas; no lee ni escribe `game.board.grid`; no cambia `score`, `level`, `lines`, `queue`, `holdType`, `status` ni ninguna otra propiedad del juego. Solo consume eventos y dibuja.

1.2. La simulación sigue siendo la única fuente de verdad. `board`, `pieces` y `game` continúan sin depender del DOM, del canvas ni de `effects.js`.

1.3. Los efectos observan el juego mediante eventos emitidos por `Game` después de que la lógica ya se ejecutó. Un fallo en un efecto nunca debe alterar el resultado de una partida.

1.4. Todo el presupuesto de render se define antes de implementar: máximo de partículas, duración de cada efecto, tamaño del canvas y trabajo por frame. Nada de listas sin límite.

1.5. Si el usuario pide `prefers-reduced-motion: reduce`, se eliminan temblores, estelas y partículas; la información de juego se conserva con un destello breve y el brillo estático de la fantasma.

## 2. Contrato de la capa de efectos

2.1. `js/effects.js` exporta `createEffects(canvas, options)`.

2.2. Opciones: `width` (300), `height` (600), `columns` (10), `rows` (20), `cellSize` (30), `container` (elemento que recibe el temblor, opcional) y `maxParticles` (420).

2.3. El objeto devuelto expone:
- `handle(name, payload)`: recibe los eventos del juego.
- `syncGhost(game)`: lee la pieza activa y su fantasma para dibujar el brillo; no muta el juego.
- `update(dt)`: avanza partículas, destellos, estelas y temblor en milisegundos.
- `draw()`: limpia y redibuja solo el canvas de efectos.
- `reset()`: vacía todos los efectos y restaura el transform del contenedor.
- `getParticleCount()` y `getQuality()`: introspección para pruebas.

2.4. Eventos consumidos, emitidos por `Game`:
- `lock` → `{ type, cells }` después de fijar la pieza.
- `lines` → `{ rows, colors, count }` con las filas y colores **antes** de compactar el tablero.
- `harddrop` → `{ type, cells, distance }` con la posición inicial y las filas descendidas.
- `gameover` → fin de partida.
- `reset` → reinicio de partida; limpia todos los efectos.

2.5. Los eventos se emiten después de aplicar la lógica. Si no hay oyentes, el juego se comporta exactamente igual que antes.

2.6. `effects.js` no incluye reglas de Tetris, no importa `game.js` y no llama a métodos mutadores del juego.

## 3. Efectos requeridos

### 3.1 Partículas al bloquear

3.1.1. Al fijar una pieza se emiten 3 partículas por celda desde el borde de aterrizaje de la pieza, con color de la pieza y duración de 260–520 ms, más una chispa ascendente por pieza.

3.1.2. La emisión usa la normal del borde inferior y de los laterales; las partículas nacen con velocidad hacia fuera, componente ascendente y gravedad; deben leerse como polvo de impacto, no como confeti.

3.1.3. El número total por bloqueo está limitado a 32 partículas.

### 3.2 Destello y disolución de líneas

3.2.1. Cada fila limpiada produce un destello blanco/cian que cubre la fila completa durante 160–220 ms.

3.2.2. Las celdas de las filas limpiadas se disuelven en partículas con el color real de cada celda. Cada celda emite 3 partículas, con un máximo de 120 partículas por limpieza (4 líneas).

3.2.3. Las partículas de línea salen hacia arriba y hacia los lados y caen con gravedad; la disolución debe durar 380–700 ms.

3.2.4. El destello y la disolución usan las filas y colores capturados antes de que el tablero se compacte.

### 3.3 Temblor de pantalla

3.3.1. El hard drop produce un temblor visible de 3–7 px de amplitud y 180 ms, escalado con la distancia caída.

3.3.2. Limpiar 4 líneas (Tetris) produce un temblor visible de ~15 px y 480 ms.

3.3.3. Limpiar 1–3 líneas produce un temblor de 5–8 px y 220 ms; nunca debe tapar el destello.

3.3.4. La envolvente decae como `(1 - t/duración)^1,5` y la oscilación es de ~9 Hz, pensada para que los picos caigan en fotogramas consecutivos y el golpe se perciba también a 60 Hz. El temblor se aplica con `transform: translate3d(...)` al contenedor del tablero, decae hasta cero y se restaura a `''` al terminar, al reiniciar y en game over.

3.3.5. El temblor nunca desplaza el layout ni cambia el tamaño del canvas.

3.3.6. En punteros gruesos (móvil y tablet) el desplazamiento horizontal se multiplica por 1,8, el vertical por 1,35 y la duración por 1,15, para que la sacudida se perciba a la distancia de uso del teléfono. En escritorio con puntero fino se mantienen los valores base.

### 3.4 Pieza fantasma con brillo

3.4.1. La fantasma existente en `render.js` se mantiene, pero la capa de efectos añade un halo exterior suave y pulsante alrededor de las celdas de la posición de caída, sin duplicar su contorno interior.

3.4.2. El pulso usa un periodo de 1,5–2,5 s y una opacidad máxima del 60 %; no debe competir con la pieza activa.

3.4.3. El brillo desaparece en game over, hold inválido o cuando no hay fantasma visible.

3.4.4. Con movimiento reducido, el brillo es estático y tenue.

### 3.5 Estela corta de hard drop

3.5.1. El hard drop deja una estela vertical semitransparente en las columnas que ocupaba la pieza, desde la fila inicial hasta la fila final.

3.5.2. La estela dura 150–260 ms, se desvanece de arriba hacia abajo y no cubre más de 500 ms en total.

3.5.3. Si la distancia es 0, no hay estela ni temblor.

3.5.4. Con movimiento reducido, la estela no se dibuja.

### 3.6 Game over y reinicio

3.6.1. En game over se cancelan temblores, estelas y partículas pendientes; la fantasma deja de dibujarse.

3.6.2. En reinicio se vacían partículas, destellos, estelas y temblor, y el transform del contenedor vuelve a `''`.

3.6.3. Ningún efecto sobrevive al reinicio ni reaparece en la partida siguiente.

## 4. Rendimiento y 60 fps

4.1. Un solo canvas de efectos superpuesto al tablero, con `pointer-events: none`, resolución lógica 300×600 y `devicePixelRatio` limitado a 2.

4.2. Pool fijo de partículas (máximo 420) reutilizadas mediante free-list O(1) y reciclado circular del más antiguo cuando el pool se llena; nunca se crean objetos por partícula en el bucle de render.

4.3. Listas acotadas: máximo 8 destellos y 6 estelas simultáneas. Al superar el límite se reutiliza el más antiguo.

4.4. `update` y `draw` reciben delta time y no asumen 60 Hz. El delta se limita a 50 ms para evitar saltos tras una pestaña oculta.

4.5. El canvas de efectos solo se limpia y redibuja una vez por frame, después de `boardRenderer.draw`, y solo cuando el bucle del juego sigue vivo.

4.6. No se usan `shadowBlur` ni filtros CSS. Las partículas de polvo se dibujan con sprites radiales cacheados por color (uno por color y variante, creados una sola vez) en `source-over`; solo las chispas usan `globalCompositeOperation = 'lighter'`, en una pasada separada para no cambiar el modo por partícula.

4.7. Las partículas inactivas no se dibujan ni se actualizan. El número de operaciones por frame debe ser O(partículas activas).

4.8. Objetivo medible: con 200 partículas activas, el frame medio debe mantenerse por debajo de 16,7 ms en un navegador de escritorio moderno. La verificación incluye una muestra de FPS durante hard drops y limpiezas de línea.

4.9. Con la pestaña oculta, el juego ya entrega `dt = 0`; los efectos no acumulan tiempo y no generan trabajo de simulación.

4.10. Cada evento tiene un presupuesto de emisión que se reinicia en `handle`: 32 para bloqueo, 120 para líneas y 12 para hard drop. Ningún evento puede saturar el pool por sí solo.

4.11. El reloj de animación (`elapsed`) se mantiene acotado y la escritura de `transform` se omite cuando el valor cuantizado no cambia.

## 5. Integración

5.1. `index.html` añade `<canvas id="effects" aria-hidden="true"></canvas>` dentro de `.playfield`, después del tablero y antes del overlay.

5.2. `style.css` posiciona el canvas de efectos en `absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;`.

5.3. `main.js`:
- crea la capa de efectos con las mismas dimensiones que el tablero;
- suscribe `game.on('lock' | 'lines' | 'harddrop' | 'gameover' | 'reset')` a `effects.handle`;
- llama a `effects.syncGhost(game)`, `effects.update(dt)` y `effects.draw()` en cada frame, después de dibujar el tablero;
- llama a `effects.reset()` al reiniciar.

5.4. `game.js` añade un emisor de eventos mínimo (`on`, `off`, `emit`) y emite los eventos del punto 2.4. No cambia ninguna regla ni firma existente.

5.5. `board.js` añade `getFullRows()` para que `game.js` capture las filas completas antes de compactar. No cambia `clearLines()`.

5.6. `render.js` no cambia su contrato; el brillo de la fantasma se dibuja encima desde `effects.js`.

## 6. Casos límite

- Hard drop con distancia 0: sin estela, sin temblor y sin partículas de caída.
- Bloqueo por gravedad o lock delay: partículas de bloqueo, pero sin estela ni temblor de hard drop.
- Limpieza de 1, 2, 3 o 4 líneas simultáneas: destello y disolución de todas las filas; el temblor escala con el número.
- Tetris durante un hard drop: se suman la estela y el temblor de hard drop al temblor de Tetris; gana la sacudida más fuerte y no se duplica el transform.
- Game over durante un temblor: el transform se restaura y no queda vibración residual.
- Reinicio inmediato tras game over: no quedan partículas, destellos ni estelas de la partida anterior.
- Muchas piezas bloqueadas seguidas: el pool recicla las partículas más antiguas y nunca crece.
- Pestaña oculta y de vuelta: no se acumulan partículas ni temblores atrasados.
- `prefers-reduced-motion`: sin temblor, sin estela y sin partículas; el destello de líneas y el brillo estático de la fantasma siguen comunicando el estado.
- Ventana redimensionada o zoom del navegador: el canvas de efectos sigue cubriendo el tablero porque usa coordenadas lógicas y CSS al 100 %.

## 7. Criterios de aceptación

| ID | Criterio verificable |
| --- | --- |
| CA-01 | `effects.js` no modifica ninguna propiedad del juego; bloqueo, líneas, hold, puntuación y game over siguen pasando las pruebas del núcleo. |
| CA-02 | Al bloquear una pieza aparecen partículas del color de la pieza y desaparecen en menos de 600 ms. |
| CA-03 | Al limpiar líneas se ve un destello por fila y partículas con los colores originales de las celdas. |
| CA-04 | El hard drop produce estela y temblor proporcionales a la distancia; con distancia 0 no hay ninguno. |
| CA-05 | Un Tetris produce un temblor claramente mayor que una limpieza simple. |
| CA-06 | La pieza fantasma tiene un brillo pulsante y tenue que no tapa la pieza activa. |
| CA-07 | El temblor termina siempre en `transform: ''`; game over y reinicio no dejan residuos. |
| CA-08 | Con `prefers-reduced-motion` no hay temblor, estela ni partículas, pero sí destello y fantasma estática. |
| CA-09 | El canvas de efectos cubre exactamente el tablero, no captura el ratón y no provoca scroll ni cambios de layout. |
| CA-10 | El juego mantiene una media cercana a 60 fps durante hard drops y Tetris; el pool usa free-list, respeta el presupuesto por evento y no crea objetos por frame. |
| CA-11 | La consola queda sin errores y las pruebas existentes siguen pasando, más las nuevas de eventos y efectos. |
| CA-12 | Los sprites de partículas se crean una sola vez por color y variante; solo las chispas usan composición aditiva. |

## 8. Verificación

8.1. Pruebas Node:
```powershell
node --experimental-default-type=module --test tests/core.test.js tests/input.test.js tests/effects.test.js
```

8.2. Pruebas nuevas en `tests/core.test.js`:
- `hardDrop` emite `harddrop` con la distancia y luego `lock`.
- una limpieza emite `lines` con las filas y colores previos a la compactación.
- `endGame` emite `gameover` una sola vez y `restart` emite `reset`.

8.2.1. Pruebas nuevas en `tests/effects.test.js`:
- el bloqueo respeta el presupuesto y no muta el juego;
- hard drop sin distancia no emite nada;
- el halo de la fantasma traza las cuatro celdas en un solo path;
- el pool recicla, se vacía y se reconstruye tras `reset`;
- las partículas muertas liberan su hueco;
- con movimiento reducido no hay partículas pero el destello sigue dibujándose.

8.3. Navegador (servir por HTTP y abrir `http://localhost:8000/`):
- hard drop repetido: estela visible, temblor corto y partículas de bloqueo;
- completar una línea: destello y disolución;
- completar cuatro líneas: sacudida mayor;
- observar la fantasma con pulso;
- reiniciar tras game over y confirmar que no quedan efectos;
- consola sin errores.

8.4. Rendimiento: muestrear intervalos de `requestAnimationFrame` durante una secuencia automatizada de hard drops y comparar el percentil 95 con 16,7 ms.

8.5. Medición registrada (Edge headless, DPR 1, Tetris sintético repetido):

| Carga | Pico de partículas | p95 |
| --- | ---: | ---: |
| Tetris cada 1200 ms | 120 | 16,7 ms |
| Tetris cada 600 ms | 155 | 16,8 ms |
| Tetris cada 300 ms | 278 | 16,8 ms |
| Tetris cada 180 ms (extremo irreal) | 417 | 33,2 ms |

Con DPR 2 el p95 es 33,4 ms también sin efectos: el límite es el render software del headless, no la capa de efectos.
