# 011 — Iluminación de piezas y tablero

**Estado:** implementado

**Objetivo:** que las piezas parezcan bloques iluminados de verdad y el tablero
se lea como una escena con luz, no como una cuadrícula plana. Tres capas:

- **A** iluminación por celda con bisel, brillo especular y sombra de contacto,
  cacheada por color y tamaño;
- **B** luz ambiental del tablero: haz superior, viñeta y profundidad;
- **C** emisión en la pieza activa y en las celdas recién bloqueadas.

**Fuera de alcance:** WebGL, sombras proyectadas reales, luces dinámicas por
pieza, assets externos, cambios en la simulación, el HUD o los controles.

## 1. Principios

1.1. `render.js` sigue dibujando solo canvas y no muta el juego. `board`,
`pieces` y `game` no cambian.

1.2. La luz es consistente: una única luz clave desde arriba-izquierda para
todas las celdas, del tablero y de las previews.

1.3. Sin trabajo por celda en el bucle: cada combinación de color y tamaño se
pinta una vez en un canvas offscreen y se dibuja con `drawImage`. El sprite se
genera a 2× y se dibuja al tamaño lógico, así que sigue nítido con
`min(DPR, 2)`.

1.4. Si `document` no existe (pruebas Node) o el contexto no acepta
`drawImage`, se pinta directamente con gradientes: el resultado es el mismo,
solo más lento.

1.5. Nada de `shadowBlur` por celda ni filtros CSS. Solo gradientes, trazos y
composición aditiva acotada.

1.6. Los estados transitorios (glow de bloqueo) se limpian en game over,
reinicio y resize, y respetan `prefers-reduced-motion`.

## 2. A — Celda iluminada

2.1. Cada celda se dibuja con:

- sombra de contacto desplazada hacia abajo, translúcida, para despegarla de la
  celda inferior;
- cuerpo con gradiente diagonal `lighten(color, 0.46) → color →
  darken(color, 0.42)`;
- bisel: trazo con gradiente blanco arriba-izquierda → transparente →
  negro abajo-derecha;
- brillo especular radial en la esquina superior izquierda, recortado a la
  forma redondeada;
- sombra interior en la base para dar volumen.

2.2. La geometría conserva el inset (`size · 0,055`), el radio
(`size · 0,16`) y el tamaño de celda actual; no cambia el tablero lógico.

2.3. La caché es un `Map` por `size|color`, acotada a 64 entradas: al
desbordarse se vacía. Se comparte entre tablero y previews.

## 3. B — Luz ambiental del tablero

3.1. `drawBackground` añade:

- un haz vertical desde el borde superior, blanco-azulado y muy tenue, que se
  apaga hacia la mitad del tablero;
- una viñeta radial que oscurece las esquinas y deja el centro limpio;
- el pulso BPM existente sigue modulando el resplandor de acento.

3.2. La viñeta se dibuja en el fondo, antes de la cuadrícula y las piezas, para
no ensuciar sus colores.

## 4. C — Emisión

4.1. Pieza activa: tras dibujar sus celdas, un contorno aditivo del color de la
pieza con opacidad `0,16 + pulse·0,22`, en un solo path. No tapa la información
y desaparece en game over (no hay pieza activa).

4.2. Celdas recién bloqueadas: `addGlow(cells, type)` guarda hasta 8 entradas de
300 ms. Cada frame `draw(game, { dt })` descuenta el tiempo y dibuja las celdas
con un velo aditivo que se apaga de 0,45 a 0. `resetGlow()` lo vacía en
gameover, reinicio y resize.

4.3. El glow solo se registra cuando el bloqueo no limpió líneas (con limpieza
manda el colapso y el destello de la 007).

4.4. Con movimiento reducido no hay contorno pulsante ni glow de bloqueo.

## 5. Integración

5.1. `render.js` exporta las mismas funciones; añade
`addGlow`, `resetGlow` y `getGlowCount` al renderer del tablero.

5.2. `main.js`:

- pasa `dt` a `boardRenderer.draw`;
- en el listener de `lock`, si `cleared === 0`, llama `boardRenderer.addGlow`;
- llama `resetGlow` en `afterRestart` y en `gameover`;
- `syncCanvasSize` llama `resetGlow` al cambiar el tamaño (los sprites se
  recalculan solos por la clave de tamaño).

5.3. Cache-bust: `?v=022` en JS e `index.html`; `style.css` no cambia.

5.4. `AGENTS.md` documenta la caché de sprites, el glow y el comando de
pruebas.

## 6. Casos límite

- Sin `document`: dibujo directo, pruebas verdes.
- `cellSize` cambia por resize: nuevos sprites, glow limpiado.
- Muchos bloqueos seguidos: la lista de glow se recorta a 8.
- Game over o reinicio: glow vacío y transform limpio.
- Pestaña oculta: `dt` acotado; el glow no se acumula.
- Movimiento reducido: sin glow ni contorno pulsante; la celda iluminada y el
  fondo siguen.
- Previews y hold: misma iluminación, sin glow.
- DPR 1 y 2: sprite a 2× dibujado al tamaño lógico, nítido.

## 7. Pruebas

`tests/render.test.js` (unos 8 casos):

- el tablero se dibuja sin `document` usando el camino directo;
- una celda usa los gradientes lineal y radial y recorta la forma;
- `addGlow` guarda las celdas y `getGlowCount` lo refleja;
- el glow se apaga tras 300 ms de `dt` acumulado;
- la lista se recorta a 8 entradas;
- `resetGlow` la vacía;
- `dt` inválido no rompe ni acumula glow;
- las previews se dibujan con el mismo camino;
- con movimiento reducido el glow no se dibuja;
- `resize` mantiene el renderer operativo y limpia el glow.

## 8. Criterios de aceptación

- [x] Las celdas se ven biseladas, con brillo especular y sombra de contacto.
- [x] El tablero tiene haz superior y viñeta sin perder legibilidad.
- [x] La pieza activa emite un contorno pulsante y las celdas recién
      bloqueadas brillan y se apagan en 300 ms.
- [x] Sin `document` el render funciona igual y los tests pasan.
- [x] El sprite se cachea por color y tamaño; no hay trabajo por celda nuevo en
      el bucle del navegador.
- [x] Resize, game over y reinicio limpian glow y caché de forma segura.
- [x] Movimiento reducido desactiva emisión, no la iluminación.
- [x] Los 180 tests anteriores pasan y los 8 nuevos también (188).
- [ ] En el navegador: consola limpia, 60 fps y canvas nítido en móvil.
