# 001 — Núcleo de Tetris

**Estado:** borrador revisado

**Objetivo:** implementar un Tetris jugable con HTML, CSS y JavaScript puro (módulos ES), sin librerías ni build, que incluya tablero 10x20, las 7 piezas, SRS con wall kicks, soft/hard drop, gravedad por nivel, lock delay, limpieza de líneas, puntuación, niveles, siguiente pieza, hold y game over.

**Fuera de alcance:** T-spins, combos, back-to-back, perfect clears, rotación 180°, sonido, multijugador, persistencia, controles táctiles y bundler.

## 1. Requisitos

### 1.1 Tablero y piezas

1.1.1 El tablero lógico es una matriz de 10 columnas × 20 filas visibles. No hay filas ocultas ni buffer de spawn.

1.1.2 Coordenadas: columna 0 = borde izquierdo, columna 9 = borde derecho; fila 0 = superior, fila 19 = inferior.

1.1.3 Existen exactamente 7 tipos de pieza: I, O, T, S, Z, J y L, con sus formas estándar. Colores: I cian, O amarillo, T violeta, S verde, Z rojo, J azul, L naranja.

1.1.4 Cada pieza se representa por tipo, rotación (0–3), posición `(x, y)` y celdas ocupadas derivadas de su forma.

1.1.5 Spawn con orientación inicial SRS y centrado horizontal:
- I: fila 1, columnas 3–6.
- O: filas 0–1, columnas 4–5.
- T, S, Z, J, L: caja de 3×3 en columnas 3–5, filas 0–1.

1.1.6 Una celda es válida si está dentro del tablero y vacía. La pieza activa no puede solaparse con celdas bloqueadas.

1.1.7 El tablero no envuelve: salir por un borde no aparece por el borde opuesto.

1.1.8 Al bloquear una pieza, sus celdas pasan al tablero con su color.

### 1.2 Generación de piezas

1.2.1 Usar un randomizer 7-bag: cada bolsa contiene las 7 piezas exactamente una vez, en orden aleatorio.

1.2.2 Al agotarse una bolsa se genera una nueva; la cola de próximas se llena desde la bolsa.

1.2.3 La primera pieza de la partida sale de la primera bolsa.

1.2.4 El HUD muestra siempre la siguiente pieza de la cola.

### 1.3 Movimiento, rotación y drops

1.3.1 `←` y `→` mueven la pieza una columna si la posición resultante es válida; si no, no hay cambio.

1.3.2 Soft drop: mientras `↓` está mantenida, la pieza baja una fila cada 50 ms si puede. Cada fila descendida suma 1 punto. Si está bloqueada, no se mueve ni suma.

1.3.3 Hard drop: `Espacio` lleva la pieza a la fila válida más baja, suma 2 puntos por fila descendida y la bloquea inmediatamente.

1.3.4 Rotación con SRS en ambos sentidos. Aplicar las tablas estándar de 5 posiciones de prueba (wall kicks) para JLSTZ y para I. La pieza O no cambia de orientación.

1.3.5 Si ninguna posición de kick es válida, la rotación falla y la pieza queda exactamente igual.

1.3.6 Controles: `←`/`→` mover, `↓` soft drop, `↑` o `X` rotar horario, `Z` o `Ctrl` rotar antihorario, `Espacio` hard drop, `C` o `Shift` hold, `R` reiniciar tras game over.

1.3.7 Prevenir el scroll de la página con flechas y espacio mientras el juego tenga foco.

### 1.4 Gravedad

1.4.1 La pieza baja automáticamente una fila cuando se acumula el intervalo correspondiente a su nivel.

1.4.2 Intervalo por nivel: `max(50, round(1000 * 0.8^(nivel - 1)))` ms. El nivel inicial es 1.

1.4.3 Usar `requestAnimationFrame` con delta time. No usar `setInterval` ni asumir 60 FPS.

1.4.4 No acumular tiempo mientras la pestaña está oculta; al volver, la pieza no debe teletransportarse varias filas.

1.4.5 El soft drop no modifica el intervalo de gravedad. Si el descenso por gravedad y el soft drop coinciden en el mismo frame, se aplica como máximo un descenso y se puntúa como soft drop.

1.4.6 La gravedad se detiene durante game over.

### 1.5 Lock delay

1.5.1 Cuando la pieza no puede bajar, se inicia un temporizador de bloqueo de 500 ms.

1.5.2 Si la pieza vuelve a poder bajar, por ejemplo tras moverse lateralmente fuera de un saliente, el temporizador se cancela, el contador de reinicios se conserva y la gravedad continúa.

1.5.3 Cada movimiento lateral o rotación exitosa reinicia el temporizador, hasta un máximo de 15 reinicios por pieza.

1.5.4 Tras 15 reinicios, el temporizador sigue corriendo y no se reinicia; los movimientos laterales y rotaciones siguen permitidos.

1.5.5 El soft drop no reinicia el temporizador. El hard drop bloquea inmediatamente.

1.5.6 Al vencer el temporizador: fijar la pieza en el tablero, limpiar líneas, actualizar puntuación y nivel, y generar la siguiente pieza.

### 1.6 Limpieza de líneas, puntuación y niveles

1.6.1 Después de bloquear, detectar todas las filas completas.

1.6.2 Eliminar todas las filas completas simultáneamente, desplazar las filas superiores hacia abajo e insertar filas vacías en la parte superior.

1.6.3 Puntuación por limpieza: 1 línea = 100 × nivel, 2 líneas = 300 × nivel, 3 líneas = 500 × nivel, 4 líneas = 800 × nivel.

1.6.4 Soft drop suma 1 punto por fila realmente descendida; hard drop suma 2 puntos por fila realmente descendida. Si no hay descenso, no hay puntos.

1.6.5 Nivel: `floor(lineasTotales / 10) + 1`, comenzando en 1 y sin límite máximo.

1.6.6 La puntuación de una limpieza usa el nivel vigente antes de actualizar el nivel. Después se actualizan las líneas totales y el nivel.

1.6.7 No hay bonus por T-spin, combos, back-to-back ni perfect clear.

1.6.8 El HUD muestra puntuación, nivel y líneas totales.

### 1.7 Siguiente pieza, hold y game over

1.7.1 La siguiente pieza mostrada debe coincidir con la cabeza de la cola de próximas.

1.7.2 Hold: si la reserva está vacía, guarda la pieza actual y toma la siguiente; si no está vacía, intercambia ambas.

1.7.3 La pieza que entra desde el hold aparece en orientación inicial y posición de spawn, no en la posición donde fue guardada.

1.7.4 Solo se puede usar hold una vez por pieza activa; no se puede volver a usar hasta que la pieza actual se bloquee.

1.7.5 El hold no consume una pieza adicional de la bolsa cuando ya hay una pieza guardada.

1.7.6 Game over si la pieza recién generada no puede colocarse en su posición de spawn, o si la pieza extraída del hold no puede colocarse.

1.7.7 En game over: detener gravedad y entradas de juego, mostrar “Game Over” y la puntuación final.

1.7.8 `R` reinicia la partida: tablero vacío, puntuación 0, nivel 1, líneas 0, bolsa nueva, hold vacío y siguiente pieza generada.

1.7.9 Después de una limpieza se genera la siguiente pieza; si no cabe, se declara game over.

### 1.8 Presentación y arquitectura

1.8.1 Renderizar en canvas 2D: tablero, pieza activa, siguiente pieza, hold, puntuación, nivel y líneas.

1.8.2 La lógica de `board`, `pieces` y `game` no debe depender del DOM ni del canvas; debe poder probarse fuera del navegador.

1.8.3 `main.js` orquesta el loop y el render; `input.js` traduce el teclado; `effects.js` contiene solo efectos visuales.

1.8.4 Sin librerías, sin build y sin peticiones de red; usar módulos ES locales.

1.8.5 El loop principal usa `requestAnimationFrame` y delta time.

1.8.6 Verificar sirviendo la raíz por HTTP, por ejemplo con `python -m http.server 8000` y abriendo `http://localhost:8000/`; no abrir `index.html` con `file://` porque los módulos ES no cargan.

1.8.7 La consola del navegador debe quedar sin errores.

## 2. Casos límite

- Pieza en el borde izquierdo o derecho rota y el wall kick la desplaza hacia dentro; si no hay kick válido, no rota.
- Pieza I contra pared o suelo rota con el kick correspondiente.
- Pieza O intenta rotar: no cambia de forma ni posición.
- Rotación bloqueada por la pila: la pieza no cambia de estado.
- Movimiento lateral contra pared o pila: no hay desplazamiento ni wrap.
- Soft drop bloqueado: no baja y no suma puntos.
- Hard drop con 0 filas de descenso: suma 0 y bloquea la pieza.
- Pieza apoyada que se mueve lateralmente fuera del saliente: se cancela el lock delay y vuelve a caer.
- Lock delay con 15 reinicios: el siguiente movimiento no reinicia el temporizador.
- Hard drop durante el lock delay: bloquea inmediatamente.
- Limpieza de 4 líneas simultáneas: las filas superiores bajan correctamente y se insertan filas vacías arriba.
- Subida de nivel en la misma limpieza: la puntuación usa el nivel anterior.
- Bolsa agotada: se crea una nueva sin repetir pieza dentro de la bolsa anterior.
- Hold usado dos veces seguidas: el segundo intento se ignora hasta que la pieza actual se bloquee.
- Hold con la pila alta: si la pieza guardada no cabe en el spawn, game over.
- Spawn bloqueado por la pila: game over inmediato.
- Pestaña inactiva: al volver no se aplican varias filas de gravedad de golpe.
- Limpieza de una línea en la fila superior: se elimina y se inserta una fila vacía arriba.

## 3. Criterios de aceptación

| ID | Criterio verificable |
| --- | --- |
| CA-01 | El tablero tiene 10×20 celdas visibles y existen las 7 piezas con formas y colores distintos. |
| CA-02 | Cada bolsa contiene las 7 piezas sin repetición; al agotarse se genera otra bolsa. |
| CA-03 | Mover izquierda/derecha no atraviesa paredes ni celdas ocupadas, y no hay wrap. |
| CA-04 | Las rotaciones SRS aplican wall kicks en pared, suelo y pila; O no rota; una rotación sin kick válido no altera la pieza. |
| CA-05 | Soft drop suma 1 por fila; hard drop suma 2 por fila y bloquea; si no hay descenso, no hay puntos. |
| CA-06 | La gravedad usa el intervalo por nivel (1000 ms en nivel 1, 800 ms en nivel 2, mínimo 50 ms) y no depende de los FPS. |
| CA-07 | El lock delay es de 500 ms, se cancela al quedar la pieza en el aire, se reinicia con movimiento/rotación hasta 15 veces y el hard drop bloquea de inmediato. |
| CA-08 | Limpiar 1/2/3/4 líneas puntúa 100/300/500/800 × nivel, desplaza las filas y actualiza líneas y nivel. |
| CA-09 | El nivel sube cada 10 líneas y la puntuación de la limpieza usa el nivel anterior a la subida. |
| CA-10 | La siguiente pieza coincide con la cola; hold funciona una vez por pieza, devuelve la pieza al spawn y no consume bolsa extra. |
| CA-11 | Hay game over si una pieza nueva o de hold no cabe; el juego se detiene, muestra la puntuación final y `R` reinicia todo. |
| CA-12 | La lógica funciona sin DOM, el juego se sirve por HTTP y no produce errores de consola ni peticiones externas. |
| CA-13 | Los controles responden según 1.3.6 y las flechas/espacio no hacen scroll en la página. |
