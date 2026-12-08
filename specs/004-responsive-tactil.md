# 004 — Diseño responsive y controles táctiles

**Estado:** implementado

**Objetivo:** adaptar el Tetris a móviles y tablets —desde 320 × 568 px CSS— con un layout que quepa sin scroll durante la partida, respete las safe areas de iOS y Android y añada un pad táctil de botones grandes que reproduzca todos los controles del teclado, sin tocar las reglas, la simulación, los efectos ni el audio.

**Fuera de alcance:** controles por inclinación o cámara, vibración/háptica, Gamepad API, teclado virtual, PWA/offline, bloqueo de orientación, temas claro/oscuro, rediseño visual completo, cambios en puntuación, gravedad, SRS, efectos o audio, y soporte de ratón como sustituto del pad en escritorio ancho.

## 1. Principios

1.1. El juego es el mismo en todas las pantallas. El táctil es un **adaptador de entrada**, igual que `input.js`: llama a los métodos públicos de `Game` y no lee ni muta `board`, `score`, `level`, `lines`, `queue`, `holdType` ni `status`.

1.2. En móvil manda el tablero. El HUD y el pad nunca lo tapan, nunca se solapan entre sí y nunca obligan a hacer scroll para jugar.

1.3. El pad de botones es el control táctil principal. Un Tetris necesita repetición fiable, pulsaciones simultáneas y precisión; los gestos chocan con el scroll, el zoom y la selección de texto, y son peores con lector de pantalla. Sobre el tablero se aceptan además tres gestos como atajo complementario: toque para rotar, desliz horizontal para mover por pasos y desliz vertical hacia abajo para hard drop. Ninguna acción depende solo de un gesto.

1.4. Objetivo táctil mínimo 44 × 44 px; recomendado 52 px de alto y 56 px en la fila de movimiento. Separación mínima entre botones: 8 px.

1.5. Paridad funcional con el teclado: mover, soft drop, rotar en ambos sentidos, hard drop, hold y reiniciar. Ninguna acción queda solo en el teclado.

1.6. El teclado sigue siendo de primera clase. Un dispositivo híbrido puede usar teclado y pad; el layout no se rompe y ninguna tecla existente cambia de significado.

1.7. El layout se resuelve con CSS, pero el tamaño del tablero se mide con JavaScript: `syncCanvasSize()` toma el espacio real de `.board-area`, fija `width`/`height` inline con ratio 1:2 (máximo 360 × 720) y el canvas ajusta su backing store a CSS × `min(devicePixelRatio, 2)`. `resize`, `orientationchange`, `load` y `visualViewport` recalculan el tamaño sin reiniciar la partida.

1.8. Sin dependencias, sin build y sin assets externos. Los iconos son SVG en línea y los estilos siguen la paleta actual.

1.9. Se respeta `prefers-reduced-motion`: la pulsación puede cambiar color y borde, pero no anima desplazamientos ni escalas.

## 2. Decisiones de diseño

2.1. **Pad de botones, con gestos de apoyo.** El pad es el control principal porque un swipe horizontal no distingue bien un movimiento de dos columnas, el swipe vertical compite con el scroll y el soft drop mantenido es difícil de expresar con gestos. El pad es visible, accesible y testeable. Los gestos del tablero (toque, desliz horizontal y desliz hacia abajo) se añaden como atajo, nunca como única vía.

2.2. **Siete botones.** Dos rotaciones para conservar la paridad SRS del teclado (`↑`/`X` y `Z`/`Ctrl`), más izquierda, derecha, soft drop, hard drop y hold. No se esconde ninguna acción en un gesto largo.

2.3. **Distribución 4 + 3.** Fila superior de acciones: Guardar, Rotar antihorario, Rotar horario y Soltar. Fila inferior de movimiento: Izquierda, Bajar y Derecha, con botones más anchos. El pulgar derecho alcanza Soltar y Girar; el izquierdo, Izquierda y Guardar.

2.4. **HUD compacto sobre el tablero.** En vertical se muestran puntos, nivel, líneas, siguiente y hold en una franja; la cabecera grande desaparece para ganar altura. El botón de sonido se mantiene visible y sigue siendo el mismo control persistente de la fase 003.

2.5. **Reinicio táctil en el overlay.** El overlay de game over añade un botón `Reiniciar`, porque en móvil no hay tecla `R`. El botón y la tecla comparten la misma función de reinicio.

2.6. **Escritorio intacto.** Con puntero fino y ancho mayor de 600 px se conserva el layout de dos columnas, la tarjeta de controles de teclado y el pad oculto.

## 3. Diseño responsive

### 3.1. Viewport, altura dinámica y safe areas

3.1.1. `index.html` declara `width=device-width, initial-scale=1, viewport-fit=cover`. No se usa `user-scalable=no` ni `maximum-scale=1`: el zoom del navegador debe seguir disponible fuera de las superficies de juego.

3.1.2. La altura de la aplicación usa `100dvh` con respaldo `100vh`. No se usa `100vh` a secas en móvil porque la barra de Safari/Chrome provoca recortes.

3.1.3. Se definen variables CSS para las safe areas:

```css
--safe-top: env(safe-area-inset-top, 0px);
--safe-right: env(safe-area-inset-right, 0px);
--safe-bottom: env(safe-area-inset-bottom, 0px);
--safe-left: env(safe-area-inset-left, 0px);
```

El padding del `body` y del pad usa `max(8px, var(--safe-*))`, de modo que el notch y la barra de gestos de Android no tapen nada.

3.1.4. En los modos compactos, `html`/`body` ocupan el alto del viewport y `overflow: hidden` evita el scroll accidental. Si el alto disponible baja de 540 px, se permite scroll vertical como degradación; el tablero y el pad permanecen juntos y nunca se solapan.

### 3.2. Modos de layout

| Modo | Condición | Resultado |
| --- | --- | --- |
| Escritorio | puntero fino y ancho > 600 px | Layout actual de dos columnas, sin pad, con tarjeta de controles de teclado. |
| Compacto vertical | ancho ≤ 600 px, o puntero grueso en vertical | HUD arriba, tablero en el centro, pad abajo. Sin scroll. |
| Compacto horizontal | puntero grueso y orientación horizontal | Tablero a la izquierda; HUD, pad y sonido a la derecha. Sin scroll. |
| Tablet vertical | puntero grueso, ancho > 600 px y vertical | Tablero y panel a dos columnas; pad debajo del tablero. Sin scroll. |

3.2.1. El pad se muestra solo con `@media (pointer: coarse)`. Un escritorio con puntero fino lo oculta aunque la ventana sea estrecha; para probarlo se usa emulación táctil (Playwright o DevTools) o un dispositivo real.

3.2.2. Cuando el pad está visible, la tarjeta de controles de teclado se oculta: sería información duplicada y robaría altura. El teclado sigue funcionando.

3.2.3. Los breakpoints no dependen del modelo de teléfono. 320, 360, 390, 768 y 844 px son casos de prueba, no constantes de diseño.

### 3.3. Compacto vertical

3.3.1. Estructura visual:

```text
┌──────────────────────────────┐
│ Puntos  Nivel  Líneas  Sonido│  HUD compacto
│ Siguiente   Hold             │
├──────────────────────────────┤
│                              │
│          TABLERO             │  ratio 1:2
│          10 × 20             │
│                              │
├──────────────────────────────┤
│ [Guardar] [↺] [↻] [Soltar]   │
│ [  ←  ]  [ ↓ ]  [  →   ]     │
└──────────────────────────────┘
```

3.3.2. `.layout` usa tres áreas: `panel` (HUD), `board` (tablero) y `pad` (controles). La fila del tablero es la única flexible; HUD y pad conservan su altura.

3.3.3. El tamaño final del tablero lo calcula `main.js` midiendo `.board-area`: toma el ancho disponible y la mitad del alto disponible, aplica el máximo de 360 × 720 (1,2 × el tamaño lógico de 300 × 600), fija `width`/`height` inline y conserva ratio 1:2. Si el espacio baja del mínimo usable, se activa el scroll vertical de degradación.

3.3.4. La cabecera grande (`.masthead`) se oculta visualmente en compacto vertical, pero el `h1` se conserva para lectores de pantalla con una utilidad `.visually-hidden`. La etiqueta `SRS · 7-bag · canvas` no se muestra.

3.3.5. El HUD compacto mide 130 px como máximo: una primera franja de 44–54 px con puntos, nivel, líneas, siguiente, hold y sonido, y debajo la tarjeta de misión. Las miniaturas miden 34–44 px y el botón de sonido 44 × 44 px sin perder `aria-pressed` ni `aria-label`. En anchos menores de 360 px se acortan las etiquetas (`PTS`, `NIV`, `LÍN`) antes que reducir los valores o provocar desbordamiento. El espacio liberado se cede al tablero, que en 390 × 844 mide unos 294 × 588 px (celda ≈ 29,4 px).

3.3.6. El pad ocupa como máximo 360 px de ancho, se centra bajo el tablero y queda por encima de la safe area inferior.

3.3.7. No hay scroll horizontal en 320, 360 ni 390 px. La puntuación usa `font-variant-numeric: tabular-nums` y `overflow-wrap: anywhere`; nunca se recorta.

### 3.4. Compacto horizontal

3.4.1. Estructura visual:

```text
┌──────────────────────────────────────────┐
│ ┌─────────┐  Puntos   Nivel   Líneas     │
│ │         │  Siguiente   Hold            │
│ │ TABLERO │  [Guardar] [↺] [↻] [Soltar]  │
│ │         │  [  ←  ]  [ ↓ ]  [  →   ]    │
│ └─────────┘  Sonido                      │
└──────────────────────────────────────────┘
```

3.4.2. `.layout` usa dos columnas: tablero a la izquierda y una columna de 200–240 px a la derecha con HUD compacto, pad y sonido. La cabecera se oculta.

3.4.3. El tablero se limita por altura: ancho = `min(360px, (100dvh - 2 * gutter) / 2)`. A 390 px de alto mide unos 187 px; a 768 px, 360 px.

3.4.4. El pad se reordena a 3 columnas × 3 filas si la columna derecha no admite la distribución 4 + 3 sin bajar de 44 px por botón. El orden de las acciones no cambia.

3.4.5. Los safe areas izquierdo y derecho se aplican al padding del `body`; en un iPhone con notch el tablero y el pad no quedan bajo la cámara ni bajo la esquina redondeada.

### 3.5. Tablet vertical

3.5.1. Se mantienen dos columnas: tablero a la izquierda y panel completo a la derecha (puntos, siguiente, hold, sonido). El pad se coloca debajo del tablero, dentro de la misma columna.

3.5.2. El tablero se limita a 360 px de ancho y también por altura:

```css
min(360px, (100dvh - cabecera - pad - huecos - padding) / 2)
```

En un iPad de 1024 px de alto mide 360 px; en uno de 768 px se reduce para que el pad quepa sin scroll.

3.5.3. La tarjeta de controles de teclado se oculta en puntero grueso. El panel conserva la jerarquía visual actual.

### 3.6. Escritorio

3.6.1. Con puntero fino y ancho > 600 px no cambia nada: tablero de 300 × 600, panel de 196 px, tarjeta de controles, botón de sonido y sin pad.

3.6.2. Una ventana estrecha de escritorio (≤ 600 px) usa el modo compacto vertical y muestra el pad. El teclado sigue disponible.

### 3.7. HUD, tipografía y legibilidad

3.7.1. Ningún texto informativo baja de 10 px en móvil; los valores del HUD miden al menos 14 px y la puntuación al menos 18 px.

3.7.2. Las etiquetas táctiles miden 10–11 px, en mayúsculas y con `letter-spacing` moderado. Los iconos miden 20–24 px.

3.7.3. Contraste mínimo: 4,5:1 para texto y 3:1 para iconos y bordes. Se reutilizan `--text`, `--muted` y `--accent`; no se introducen colores nuevos sin necesidad.

3.7.4. El HUD no usa `aria-live` para puntuación, nivel o líneas: cambiarían en cada bloqueo y saturarían al lector de pantalla. El game over sí se anuncia una vez mediante `role="alert"` en el overlay.

### 3.8. Scroll, zoom y gestos del navegador

3.8.1. `.playfield`, `.overlay` y `.touch-controls` usan `touch-action: none`; `.touch-btn` añade `touch-action: none` y `-webkit-tap-highlight-color: transparent`. Así un dedo sobre el tablero o el pad no desplaza la página, no hace doble toque de zoom y no abre el menú contextual.

3.8.2. El resto de la página conserva el zoom por pellizco y el scroll normal. No se bloquea la accesibilidad global para evitar un gesto accidental.

3.8.3. En las superficies de juego se aplica `user-select: none`, `-webkit-user-select: none` y `-webkit-touch-callout: none`. El pad cancela `contextmenu` y `dragstart`.

3.8.4. `overscroll-behavior: contain` en el contenedor evita el rebote elástico de iOS al llegar al borde.

3.8.5. El canvas de efectos sigue en `pointer-events: none`; el tablero y el pad son las únicas superficies que capturan punteros.

### 3.9. Rotación, zoom y texto grande

3.9.1. Al girar el dispositivo, el layout se recompone por CSS y `main.js` recalcula el tamaño del tablero y el backing store con `syncCanvasSize()` en `resize`/`orientationchange`. La partida no se reinicia, no se pausa y no se pierde la pieza activa.

3.9.2. Con zoom de navegador al 200 % o texto ampliado, el HUD puede envolver y el tablero se reduce. No debe aparecer scroll horizontal ni solaparse el pad con el tablero.

3.9.3. Si el espacio es tan reducido que el tablero bajaría de 180 px de ancho, se permite scroll vertical y el pad se mantiene inmediatamente debajo del tablero, nunca flotando ni tapándolo.

## 4. Controles táctiles

### 4.1. Catálogo de acciones

| Acción | Método de `Game` | Repetición | Etiqueta visible | `aria-label` |
| --- | --- | --- | --- | --- |
| Izquierda | `move(-1)` | DAS 150 ms, ARR 40 ms | `←` | Mover a la izquierda |
| Derecha | `move(1)` | DAS 150 ms, ARR 40 ms | `→` | Mover a la derecha |
| Soft drop | `softDropStep()` | DAS 150 ms, ARR 40 ms | `↓` | Bajar suave |
| Rotar horario | `rotate(1)` | Una vez por pulsación | `↻` | Rotar en sentido horario |
| Rotar antihorario | `rotate(-1)` | Una vez por pulsación | `↺` | Rotar en sentido antihorario |
| Hard drop | `hardDrop()` | Una vez por pulsación | `Soltar` | Caída rápida |
| Hold | `hold()` | Una vez por pulsación | `Guardar` | Guardar pieza |
| Reiniciar | `restart()` | Una vez, solo en game over | `Reiniciar` | Reiniciar partida |

4.1.1. Las acciones que fallen en el juego (rotación bloqueada, hold ya usado, movimiento contra la pared) no producen sonido, partículas ni estado táctil adicional: el juego ya ignora la llamada y no emite evento.

4.1.2. El pad no reproduce audio ni efectos directamente. Solo llama a `Game`; los eventos existentes siguen alimentando `effects` y `audio`.

### 4.2. Pad y ergonomía

4.2.1. El pad se compone de dos filas:

- Fila superior, cuatro botones: Guardar, Rotar antihorario, Rotar horario, Soltar.
- Fila inferior, tres botones más anchos: Izquierda, Bajar, Derecha.

4.2.2. Alturas mínimas: 48 px en la fila superior y 56 px en la inferior. En pantallas con espacio, 52 px y 60 px. El ancho mínimo efectivo es 44 px; con 320 px de viewport los botones superiores miden unos 70 px y los inferiores unos 95 px.

4.2.3. El botón `Soltar` tiene un borde o fondo de acento suave para distinguirlo sin gritar. `Guardar` refleja el bloqueo de hold con opacidad 0,42 y `aria-disabled="true"`.

4.2.4. Los botones usan superficie tipo tarjeta: fondo `rgba(15, 23, 42, 0.9)`, borde `var(--panel-border)`, radio 12–14 px. No se usa `backdrop-filter` en el pad para no cargar la GPU móvil.

4.2.5. Estado pulsado: borde y texto en `--accent`, fondo `--accent-soft`, `transform: translateY(1px) scale(0.98)`. La transición dura 80 ms como máximo. Con movimiento reducido no hay transform ni transición; el color y el borde siguen comunicando la pulsación.

### 4.3. Marcado y accesibilidad

4.3.1. El pad es un `<section>` con `aria-label="Controles táctiles"` y siete `<button type="button">`. Nunca se usan `div` con `onclick`.

4.3.2. Cada botón lleva `data-action` (`left`, `right`, `softdrop`, `rotate-cw`, `rotate-ccw`, `harddrop`, `hold`), un icono SVG `aria-hidden="true"` y una etiqueta visible. El nombre accesible completo va en `aria-label`.

4.3.3. El foco por teclado dibuja un contorno de 2 px con `--accent` y `outline-offset: 2px`. El foco no se elimina con `outline: none`.

4.3.4. El botón de hold en estado bloqueado usa `aria-disabled="true"`, no el atributo `disabled`, para conservar el foco y que el lector de pantalla anuncie el estado. El módulo ignora la acción mientras esté bloqueado.

4.3.5. El overlay de game over lleva `role="alert"`, muestra la puntuación final y contiene un botón `Reiniciar` de al menos 48 px. El texto de ayuda pasa a “Pulsa `R` o toca Reiniciar”.

4.3.6. Las etiquetas de las acciones son textuales y en español; los iconos no son la única fuente de significado. Nada depende del color únicamente.

### 4.4. Comportamiento pointer

4.4.1. `js/touch.js` escucha `pointerdown`, `pointerup`, `pointercancel` y `lostpointercapture` en cada botón. En `pointerdown` llama a `preventDefault()`, marca el botón como pulsado y captura el puntero con `setPointerCapture(pointerId)` cuando esté disponible.

4.4.2. Se ignoran los botones secundarios del ratón (`event.button !== 0`). No se filtra por `event.isPrimary`: el segundo pulgar de un toque múltiple no es primario y debe funcionar.

4.4.3. Un mismo botón admite un solo puntero propietario. Un segundo dedo sobre el mismo botón se ignora hasta que se suelte el primero. Botones distintos funcionan a la vez.

4.4.4. Las acciones puntuales se disparan en `pointerdown`, no en `pointerup`: la respuesta es inmediata y no depende de que el dedo se levante. El estado pulsado se retira al soltar, cancelar o perder la captura.

4.4.5. Para teclado y tecnologías de apoyo, un `click` con `event.detail === 0` ejecuta la acción una vez (o un paso de movimiento en las acciones repetibles). Un `click` con `detail > 0`, posterior a un pointer, se ignora para no duplicar la acción.

4.4.6. `contextmenu`, `dragstart` y `selectstart` se cancelan dentro del pad y del tablero. Un toque largo no abre menú ni selecciona texto.

### 4.5. Repetición y soft drop

4.5.1. Izquierda y derecha ejecutan un movimiento inmediato al pulsar. Después esperan `DAS_MS = 150` y repiten cada `ARR_MS = 40`, reutilizando las constantes exportadas por `input.js`. El temporizador se reinicia al cambiar de dirección y se detiene al soltar.

4.5.2. Si se mantienen izquierda y derecha, la última dirección pulsada manda. Al soltarla, si la otra sigue pulsada, se reanuda esa dirección. Es la misma semántica que el teclado.

4.5.3. `update(dt)` limita la repetición a 12 movimientos por frame, igual que `input.js`, para no teletransportar la pieza tras una pestaña oculta o un frame largo.

4.5.4. Soft drop llama a `softDropStep()` al pulsar y repite con DAS 150 ms y ARR 40 ms mientras se mantiene; se detiene al soltar o cancelar. No hay `setInterval`: la gravedad sigue viviendo en `Game.update(dt)`.

4.5.5. Rotaciones, hard drop y hold no se repiten mientras el dedo está apoyado. Cada nueva pulsación es una acción.

### 4.6. Multi-touch y liberación

4.6.1. Se puede mantener izquierda con el pulgar izquierdo y rotar con el derecho al mismo tiempo; ambas acciones se ejecutan sin bloquearse.

4.6.2. `releaseAll()` detiene direcciones, apaga soft drop y limpia el estado visual de todos los botones. Se llama al perder el foco de la ventana, al ocultar la pestaña, al girar el dispositivo si el navegador cancela punteros, al entrar en game over y al reiniciar.

4.6.3. `destroy()` elimina todos los listeners y llama a `releaseAll()`. No quedan temporizadores ni referencias al DOM.

### 4.7. Hold, game over y reinicio

4.7.1. `syncHud` actualiza el estado del pad en la misma firma que ya usa para el HUD: si cambian `canHold` o `status`, se ajustan `aria-disabled` y la clase visual. No hay escrituras DOM por frame.

4.7.2. En game over, todos los botones de acción quedan `aria-disabled="true"` y el pad se atenúa. El overlay cubre el tablero y ofrece `Reiniciar`; el pad sigue visible para que el layout no salte.

4.7.3. `main.js` extrae una función `restartGame()` que usan la tecla `R`, el botón del overlay y cualquier otro camino. La función comprueba `game.status === 'gameover'`, llama a `game.restart()`, `effects.reset()`, `input.releaseAll()`, `touch.releaseAll()` y `game.startLoop({ onFrame: renderFrame })`.

4.7.4. Tras reiniciar, el overlay se oculta, el hold vuelve a estar disponible y no queda ningún botón marcado como pulsado.

### 4.8. Convivencia con teclado

4.8.1. `input.js` no cambia de contrato. Sus teclas siguen funcionando con el pad visible y con el foco en cualquier botón.

4.8.2. `input.js` sigue llamando a `preventDefault()` para flechas y espacio. Por eso, pulsar espacio con el foco en un botón no activa el botón y hace hard drop, como siempre. `Enter` sí activa el botón enfocado para tecnologías de apoyo.

4.8.3. La tecla `M` sigue funcionando aunque el foco esté en un botón del pad; la guarda actual solo excluye campos editables.

4.8.4. Mezclar teclado y pad al mismo tiempo no es un caso soportado. Cada adaptador mantiene su propio estado de dirección y soft drop; si se usan a la vez, las llamadas se suman. No se añade sincronización entre ambos para no acoplar módulos.

### 4.9. Gestos sobre el tablero

4.9.1. `js/touch.js` escucha `pointerdown`, `pointermove`, `pointerup` y `pointercancel` sobre `.playfield`. Los gestos son un atajo del pad: la acción es la misma llamada al `Game` y no muta estado por su cuenta.

4.9.2. Toque vertical (`|dx| < 24 px` y `|dy| < 48 px` entre inicio y fin) ejecuta rotación horaria, la misma que el botón `↻`.

4.9.3. Desliz horizontal: cada 24 px desplazados se llama `move(-1)` o `move(1)` según la dirección acumulada; el resto se acumula para el siguiente paso y `pointercancel` lo descarta.

4.9.4. Desliz vertical hacia abajo con `|dy| > 48 px` ejecuta `hardDrop()`. Un desliz hacia arriba no hace nada.

4.9.5. Los gestos solo se interceptan mientras `game.status === 'playing'`; en game over el toque pasa al overlay para pulsar `Reiniciar`.

4.9.6. `.playfield` usa `touch-action: none`, así el gesto no desplaza la página ni hace zoom. El resto de la página conserva scroll y zoom por pellizco.

### 5. Arquitectura e integración

5.1. Nuevo módulo `js/touch.js`:

```js
export function createTouchControls(game, {
  pad,
  buttons,
  onRestart,
  document: doc = globalThis.document,
  window: win = globalThis.window,
} = {}) { ... }
```

Devuelve `{ update(dt), releaseAll(), sync(), getState(), destroy() }`. No importa `audio.js`, `effects.js` ni `board.js`; solo usa los métodos públicos de `Game`. Además gestiona los gestos sobre el bloque `playfield` con el mismo contrato.

5.2. `js/input.js` no cambia su comportamiento. Se reutilizan `DAS_MS` y `ARR_MS` ya exportados. Si se necesita limpiar el estado desde `restartGame()`, se añade al objeto devuelto un método `releaseAll()` que haga lo mismo que el `blur` actual; no se altera ninguna tecla.

5.3. `js/main.js`:

- localiza `#touch-controls`, sus `[data-action]` y `.playfield`;
- crea `touch` después de `input` y antes de arrancar el loop;
- llama a `touch.update(dt)` en `renderFrame`, después de `input.update(dt)`;
- extrae `restartGame()` y lo comparte con `input`, el overlay y `touch`;
- implementa `syncCanvasSize()`/`requestCanvasSync()` y la registra en `resize`, `orientationchange`, `load` y `visualViewport`;
- sincroniza `aria-disabled` del hold, el estado del pad y el tamaño del canvas desde `syncHud()`;
- libera entradas en `visibilitychange` y `blur`;
- destruye el pad en `pagehide`;
- expone `touch` y `syncCanvasSize` en `globalThis.__tetris` para depuración y pruebas.

5.4. `index.html`:

- añade `viewport-fit=cover`;
- añade el pad dentro de `.layout`, después del panel, con los siete botones;
- envuelve las tarjetas de siguiente y hold en un contenedor `.previews` para poder compactarlas en una fila;
- añade el botón `Reiniciar` al overlay;
- conserva todos los `id`, `data-*` y canvas existentes para no romper render, efectos ni audio.

5.5. `style.css`:

- define variables de safe area y huecos;
- implementa los modos compacto vertical, compacto horizontal y tablet;
- estiliza el pad, el estado pulsado, el estado bloqueado y el foco;
- oculta la cabecera grande y la tarjeta de controles cuando corresponde;
- conserva el layout de escritorio sin cambios;
- añade reglas de `prefers-reduced-motion` para las transiciones del pad.

5.6. `game.js`, `board.js` y `pieces.js` no se modifican: la lógica sigue siendo la única fuente de verdad. `render.js` y `effects.js` solo añaden `resize(cssWidth, cssHeight)` para mantener el backing store y la transformación alineados al tamaño CSS del tablero; `input.js` solo añade `releaseAll()` y reutiliza `DAS_MS`/`ARR_MS`.

5.7. Al cerrar la fase se actualizan `AGENTS.md` y este documento con el estado implementado, los comandos de prueba y la tabla de dispositivos verificados.

## 6. Casos límite

- **320 × 568 px:** el layout cabe sin scroll, el tablero no baja de 180 px de ancho, el pad conserva 44 px por botón y no hay scroll horizontal.
- **390 × 844 px con notch:** el HUD respeta la safe area superior, el pad queda por encima de la barra de gestos y nada queda bajo la cámara.
- **iPhone en horizontal:** el notch izquierdo/derecho no tapa el tablero ni el pad; el layout usa dos columnas.
- **iPad 768 × 1024:** tablero de hasta 360 px, panel a la derecha, pad debajo; todo visible sin scroll.
- **iPad 1024 × 768 en horizontal:** el tablero se limita por altura y no empuja el pad fuera de la pantalla.
- **Ventana de escritorio estrecha:** aparece el pad y se oculta la tarjeta de controles; el teclado sigue funcionando.
- **Portátil táctil con ratón:** el pad aparece si el puntero principal es grueso; si es fino, se oculta y el teclado manda.
- **Girar el móvil durante un soft drop:** se liberan las direcciones y el soft drop, la partida continúa y no queda movimiento atascado.
- **Pestaña oculta mientras se mantiene izquierda:** al volver no hay repetición atrasada ni pieza desplazada varias columnas.
- **Dedo que se desliza fuera del botón:** la captura de puntero mantiene la acción hasta soltar; si el navegador cancela, se libera.
- **Dos pulgares:** izquierda + rotar, o izquierda + derecha, funcionan a la vez; el segundo dedo sobre el mismo botón se ignora.
- **Toques rápidos:** una acción por `pointerdown`; el `click` posterior no la duplica.
- **Toque largo:** no hay menú contextual, selección de texto ni zoom por doble toque.
- **Game over mientras se mantiene una dirección:** se libera todo, el pad se atenúa y el overlay permite reiniciar.
- **Reinicio inmediato:** no quedan botones pulsados, direcciones activas ni soft drop encendido.
- **Hold bloqueado:** el botón se ve atenuado, anuncia `aria-disabled` y no hace nada.
- **Zoom al 200 % o texto grande:** el HUD envuelve, el tablero se reduce y no hay solapamientos ni scroll horizontal.
- **Alto menor de 540 px:** se permite scroll vertical; el tablero y el pad permanecen juntos.
- **Movimiento reducido:** no hay animación de escala; el estado pulsado se sigue viendo por color y borde.
- **Lector de pantalla:** cada botón anuncia su acción; el game over se anuncia una vez y el botón de reinicio es alcanzable.

## 7. Rendimiento

7.1. `touch.update(dt)` es O(1): solo hace aritmética cuando hay una dirección mantenida y, como máximo, 12 movimientos por frame.

7.2. No hay escrituras DOM por frame. Las clases de pulsación se escriben en `pointerdown`/`pointerup`, no en el bucle. `syncHud` ya está protegido por firma.

7.3. Los siete botones usan SVG en línea; no hay canvas, imágenes ni fuentes adicionales.

7.4. El feedback táctil usa `transform` y `opacity`/color, nunca `width`, `height`, `top` ni `box-shadow` animado.

7.5. No se usa `backdrop-filter` en el pad. El tablero conserva su canvas y su DPR limitado a 2.

7.6. Los listeners se registran una sola vez y se eliminan en `destroy()`. No hay `setInterval` ni listeners por frame.

7.7. Objetivo medible: con el tablero, efectos, audio y pad activos, el p95 del frame se mantiene ≤ 16,8 ms a DPR 1 en Edge headless, igual que en las fases 002 y 003. Con una dirección mantenida no debe aparecer jank ni drops de frames.

7.8. En un móvil real, el objetivo es 60 fps estables durante hard drops y rotaciones; el render software de un headless con DPR alto no es una medida válida de GPU móvil.

## 8. Pruebas

### 8.1. Pruebas Node

Nuevo `tests/touch.test.js` con un `Game` falso y botones falsos que registren eventos y llamadas:

- `pointerdown` en izquierda llama a `move(-1)` una vez;
- tras `DAS_MS` no hay repetición y tras `ARR_MS` sí;
- soltar detiene la repetición;
- cambiar de dirección reinicia el DAS;
- mantener izquierda y derecha aplica la última pulsada y reanuda la anterior al soltar;
- soft drop llama a `softDropStep()` al pulsar y repite con DAS/ARR mientras se mantiene;
- rotar horario, rotar antihorario, hard drop y hold llaman al método correcto una sola vez;
- dos punteros en botones distintos funcionan a la vez;
- un segundo puntero en el mismo botón se ignora;
- `pointercancel` y `lostpointercapture` liberan la acción;
- `releaseAll()` apaga direcciones, soft drop y estados visuales;
- `click` con `detail === 0` ejecuta la acción y `detail > 0` no la duplica;
- hold bloqueado ignora la acción y refleja `aria-disabled`;
- game over deshabilita el pad;
- gesto de toque sobre el tablero rota una vez;
- desliz horizontal mueve una celda por cada 24 px y acumula el resto;
- desliz hacia abajo más de 48 px hace hard drop y hacia arriba no hace nada;
- en game over los gestos no se interceptan (el overlay recibe el toque);
- `destroy()` elimina listeners y libera el estado.

### 8.2. Pruebas de navegador

Matriz mínima (Playwright/Edge con `channel: 'msedge'`, `hasTouch`, `deviceScaleFactor` indicado; el pad exige `pointer: coarse`, por lo que la emulación táctil es obligatoria en la matriz):

| Viewport | DPR | Modo esperado |
| --- | ---: | --- |
| 320 × 568 | 2 | Compacto vertical |
| 360 × 640 | 3 | Compacto vertical |
| 390 × 844 | 3 | Compacto vertical |
| 768 × 1024 | 2 | Tablet vertical |
| 844 × 390 | 3 | Compacto horizontal |
| 1024 × 768 | 2 | Compacto horizontal |
| 1280 × 860 | 1 | Escritorio |

Comprobaciones:

- no hay scroll horizontal en ningún caso;
- en compacto vertical, HUD, tablero y pad están dentro del viewport y no se solapan;
- el tablero mantiene ratio 1:2 y un ancho entre 180 y 360 px;
- cada botón mide al menos 44 × 44 px y el pad no se sale de la pantalla;
- el pad aparece con emulación táctil y se oculta en escritorio ancho con puntero fino;
- `touch-action` calculado es `none` en tablero y pad;
- los siete botones existen, tienen `aria-label` y un icono;
- un toque en cada botón produce la acción esperada;
- mantener izquierda repite tras el DAS y se detiene al soltar;
- dos toques simultáneos (izquierda + rotar) funcionan;
- `aria-disabled` del hold cambia con `canHold`;
- el overlay de game over muestra `Reiniciar`, el toque reinicia y `R` sigue funcionando;
- girar el viewport no reinicia la partida ni deja direcciones atascadas;
- con `prefers-reduced-motion` no hay transición de escala;
- la consola queda sin errores.

La emulación táctil se activa con `Emulation.setDeviceMetricsOverride` y `Emulation.setTouchEmulationEnabled`; los toques se envían con `Input.dispatchTouchEvent`. Si la emulación no aplica `pointer: coarse`, se valida también el modo compacto por ancho, que muestra el pad igualmente.

### 8.3. Pruebas manuales en dispositivo

- iPhone con Safari: jugar una partida completa, rotar en ambos sentidos, hard drop, hold, reiniciar y silenciar; comprobar notch y barra inferior.
- Android con Chrome: lo mismo, con barra de gestos y sin zoom accidental.
- Tablet: comprobar dos columnas, pad bajo el tablero y panel lateral.
- Girar el dispositivo en mitad de una pieza y confirmar que no se pierde el estado.
- Usar lector de pantalla (VoiceOver/TalkBack) para recorrer los botones y el overlay.

### 8.4. Regresión

Siguen pasando las 48 pruebas Node de las fases 001–003 más las 13 de `tests/touch.test.js` (61 en total). No se elimina ninguna comprobación; las que dependan de `.panel` o `.layout` se actualizan a la nueva estructura.

### 8.5. Rendimiento

Repetir la medición de p95 con música, efectos y pad activos, manteniendo izquierda y lanzando hard drops. Comparar con el p95 de 16,8 ms a DPR 1 de la fase 003.

## 9. Criterios de aceptación

| ID | Criterio verificable |
| --- | --- |
| CA-01 | El viewport incluye `viewport-fit=cover` y no hay scroll horizontal en 320, 360, 390, 768 ni en horizontal. |
| CA-02 | En 320 × 568 y 390 × 844 el HUD, el tablero y el pad caben sin scroll; el tablero mantiene 1:2 y mide entre 180 y 360 px de ancho. |
| CA-03 | En horizontal el tablero queda a la izquierda y el HUD, pad y sonido a la derecha, sin solaparse ni salirse de la pantalla. |
| CA-04 | En tablet vertical el tablero, el panel y el pad caben sin scroll; el tablero no supera 360 px. |
| CA-05 | En escritorio ancho con puntero fino se conserva el layout actual, el pad está oculto y la tarjeta de controles visible. |
| CA-06 | El pad tiene siete botones de al menos 44 × 44 px, con etiqueta, `aria-label`, icono, foco visible y estado pulsado. |
| CA-07 | Izquierda y derecha repiten con DAS 150 ms y ARR 40 ms, la última dirección manda y soltar detiene la repetición. |
| CA-08 | Soft drop se mantiene mientras se pulsa y se corta al soltar; ambas rotaciones, hard drop y hold ejecutan una sola acción por pulsación. |
| CA-09 | Dos dedos pueden mover y rotar a la vez; cancelar, perder foco u ocultar la pestaña libera todo sin movimientos atascados. |
| CA-10 | El hold bloqueado se ve atenuado y anuncia `aria-disabled`; en game over el pad se deshabilita y el botón `Reiniciar` funciona igual que `R`. |
| CA-11 | El tablero y el pad no provocan scroll, zoom por doble toque, selección ni menú contextual; el zoom por pellizco sigue disponible fuera de ellos. |
| CA-12 | Las safe areas se respetan en notch y barra de gestos; nada queda cortado por arriba ni por abajo. |
| CA-13 | Girar el dispositivo recompone el layout sin reiniciar ni perder la partida. |
| CA-14 | Con zoom al 200 % o texto grande no hay scroll horizontal ni solapamientos; por debajo de 540 px de alto se permite scroll vertical con tablero y pad juntos. |
| CA-15 | Cada botón tiene nombre accesible, el game over se anuncia una vez y `prefers-reduced-motion` elimina la animación de pulsación sin perder el estado visual. |
| CA-16 | Con pad, efectos y audio activos el p95 se mantiene ≤ 16,8 ms a DPR 1 y `touch.update` no hace trabajo DOM por frame. |
| CA-17 | Pasan las 61 pruebas Node y las comprobaciones de navegador; la consola queda limpia. |

## 10. Verificación

10.1. Pruebas Node:

```powershell
node --experimental-default-type=module --test tests/core.test.js tests/input.test.js tests/effects.test.js tests/audio.test.js tests/touch.test.js
```

10.2. Un solo grupo: añadir `--test-name-pattern="touch"` o el patrón correspondiente antes de las rutas.

10.3. Navegador: servir la raíz por HTTP y abrir `http://localhost:8000/`.

```powershell
python -m http.server 8000
```

10.4. Comprobar en DevTools/Edge:

- 320 × 568, 390 × 844, 768 × 1024, 844 × 390 y 1280 × 860;
- ausencia de scroll horizontal;
- pad visible/oculto según el modo;
- los siete botones y sus acciones;
- DAS/ARR con un toque mantenido;
- dos toques simultáneos;
- game over y reinicio táctil;
- `aria-disabled`, foco y lector de pantalla;
- consola sin errores.

10.5. Rendimiento: medir p95 con pad, música y efectos activos y comparar con 16,8 ms a DPR 1.

10.6. Al cerrar la fase, actualizar `AGENTS.md` con `js/touch.js`, los modos responsive, `tests/touch.test.js`, el comando de pruebas y la referencia a `specs/004-responsive-tactil.md`.
