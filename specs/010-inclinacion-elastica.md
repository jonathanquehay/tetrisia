# 010 — Inclinación elástica 3D del tablero

**Estado:** implementado

**Objetivo:** dar profundidad al tablero con una inclinación 3D mínima
(`perspective` + `rotateX`/`rotateY`) gobernada por un resorte amortiguado:
el hard drop produce retroceso, el Tetris oscilación lateral y la misión un
balanceo leve. La inclinación se compone con la sacudida de traslación en un
único `transform`, sin tocar canvas, layout, HUD ni eventos.

**Fuera de alcance:** rotar piezas o el canvas por dentro, escalar el tablero,
mover el HUD, el overlay o el toast, inclinar en `z`, añadir sombras o luces
nuevas, háptica, audio nuevo, cambios en `render.js`, `touch.js`,
`viewport-lock.js` o la simulación.

## 1. Principios

1.1. Es render-only. No muta `Game`, `Board`, relojes, scoring ni eventos; solo
consume los eventos visuales que ya existen (`harddrop`, `lines`, `mission`).

1.2. **Una sola salida de transform.** La traslación y la inclinación se
componen en `effects.js` y se escriben juntas en `.board-render-layer`:

`perspective(900px) translate3d(x px, y px, 0) rotateX(rx deg) rotateY(ry deg)`

Nunca se aplica `transform` por separado a `.playfield`, al HUD, al overlay, al
toast ni a los canvas. `.playfield` sigue siendo la superficie de entrada y no
se mueve.

1.3. Mismo principio de limpieza que la sacudida: al asentarse, el estado
angular vuelve exacto a cero y `style.transform` a `''`. Nunca queda
`perspective(900px) translate3d(0px, 0px, 0) rotateX(0deg) rotateY(0deg)`.

1.4. Con `prefers-reduced-motion: reduce` no hay inclinación: se detiene y se
dibuja identidad.

## 2. Modelo

Cada ángulo sigue su propio resorte amortiguador:

`I·θ'' + c·θ' + k·θ = 0`

con integración RK4 en substeps de 4 ms, igual que la traslación. Es
subamortiguado: inclina, rebota y vuelve.

Constantes propuestas, separadas de las de traslación para no cambiar el
temblor ya afinado:

| Constante | Valor |
| --- | ---: |
| `TILT_MASS` | 1 |
| `TILT_STIFFNESS` | 700 |
| `TILT_DAMPING` | 10 |
| `TILT_POWER` | 1,5 |
| `MAX_TILT_DEG` | 3,5 |
| `MAX_TILT_DEG_COARSE` | 5 |
| `TILT_MAX_VELOCITY` | 220 °/s |
| `PERSPECTIVE_PX` | 650 |

Derivadas: `ω₀ ≈ 26,5 rad/s`, `ζ ≈ 0,19`, `ω_d ≈ 26 rad/s`, `f ≈ 4,1 Hz`.
Es más lento que la traslación a propósito: la inclinación debe leerse como
peso, no como vibración. Con las amplitudes actuales, una línea inclina ~1,1°
de pico, un Tetris ~3,4° y el móvil llega al clamp de 5°.

## 3. Impulsos

El impulso angular es `θ' += amplitud · ω_d · TILT_POWER`, con la dirección
normalizada y acotada.

- **Hard drop** (`distance > 0`): retroceso sobre X. Amplitud
  `min(2, 0,8 + distance · 0,07)`; el borde superior se aleja y vuelve. Si hay
  celdas, el signo de Y puede seguir la columna media para un leve giro lateral.
- **Líneas**: 1 → 1, 2 → 1,5, 3 → 2, Tetris → 3. Oscilación lateral
  (`rotateY`) con signo alternado por limpieza para que dos Tetris seguidos no
  se sumen siempre en el mismo sentido; el Tetris domina. El combo multiplica
  hasta ×1,45.
- **Misión**: balanceo de 1,2 en `rotateY` y `rotateX`, sin tapar la
  celebración de partículas existente.
- **Coalescencia**: dentro de la misma jugada (ventana de 40 ms) gana el ángulo
  más fuerte, igual que en la traslación. Fuera de ella los impulsos se suman
  con tope.

## 4. Clamps y composición

- Ángulo interno acotado a `±MAX_TILT_DEG` (o `COARSE` en puntero grueso).
- Velocidad angular acotada a `±TILT_MAX_VELOCITY`.
- Valores no finitos se ignoran; nunca se propaga `NaN` ni `Infinity`.
- `getRenderTransform()` devuelve la cadena compuesta con los valores ya
  redondeados a 3 decimales; `lastTransform` evita reescribir si no cambió.
- El orden es fijo: `perspective` → `translate3d` → `rotateX` → `rotateY`.
  Invertirlo cambia el centro de rotación percibido.
- `transform-origin: center` en `.board-render-layer` (por defecto ya lo es).
- No se añade `scale`, `skew` ni `translateZ`.

## 5. Integración

5.1. `js/spring-shake.js` amplía su estado con `rx`, `ry`, `vrx`, `vry` y sus
funciones: `tiltImpulse(amplitudeDeg, { dirX, dirY })`, `getTilt()`,
`getRenderTransform()` y `stop()` (que limpia ambos). `getRenderOffset()` se
mantiene para compatibilidad de pruebas.

5.2. `effects.js` sustituye la construcción manual del transform por
`springShake.getRenderTransform()` en `updateShake`. Añade disparadores:
`hardDropTrail` (retroceso), `dissolveLines` (lateral según líneas/combo) y
`missionBurst` (balanceo).

5.3. Sin cambios en `index.html`, `main.js`, `style.css` (la capa ya existe de
la spec 009) salvo el cache-bust.

5.4. Cache-bust: `?v=021` en todos los imports de `js/` y en `index.html`.
`style.css` no cambia.

5.5. Al implementarla, `AGENTS.md` documenta el módulo, la regla de salida
única y el comando de pruebas.

## 6. Casos límite

- Hard drop con distancia 0: sin inclinación.
- Tetris + hard drop en la misma jugada: un solo impacto angular, el más
  fuerte; no se duplica la inclinación.
- Combo alto: el multiplicador de líneas también inclina más, pero nunca pasa
  del clamp.
- Game over o reinicio a mitad: transform vacío y ángulo a cero.
- Movimiento reducido activado a mitad: se detiene en identidad.
- Pestaña oculta: `dt` acotado, sin salto angular acumulado.
- Móvil: clamp de 2° y `perspective` fijo; no se altera el tamaño del canvas.
- Overlay de game over visible: el tablero puede inclinarse detrás, pero el
  overlay y sus botones no se mueven ni cambian su hit-testing.
- Muchos impulsos seguidos: ángulo y velocidad acotados; el tablero vuelve.

## 7. Pruebas

`tests/spring-shake.test.js` (14 casos nuevos):

- sin impulso angular no hay rotación ni transform 3D;
- el hard drop inclina en X y el Tetris en Y;
- el signo lateral alterna entre limpiezas;
- la misión añade un balanceo leve;
- el ángulo arranca, cruza cero, rebota y termina en 0 exacto;
- el clamp respeta 1,5° en escritorio y 2° en puntero grueso;
- la velocidad angular está acotada;
- amplitudes negativas, `NaN` o enormes no rompen;
- `dt` se acota a 50 ms;
- `getRenderTransform()` compone `perspective` + `translate3d` + `rotateX` + `rotateY` en ese orden y redondea;
- al reposar devuelve `''` tras `stop()`;
- movimiento reducido no inclina;
- no muta el juego ni retrasa sus métodos (integración con `effects.js`).

## 8. Criterios de aceptación

- [x] Hard drop, Tetris y misión inclinan con intensidad creciente y vuelven.
- [x] La inclinación y la traslación se escriben en un único transform sobre
      `.board-render-layer`.
- [x] Amplitud ≤ 3,5° (5° en móvil), sin tapar margen ni mover HUD/overlay.
- [x] `.playfield` no se transforma y los gestos siguen funcionando.
- [x] Reinicio, game over y movimiento reducido limpian todo a identidad.
- [x] `dt` acotado, sin `NaN`/`Infinity` y con clamps.
- [x] Los 166 tests de entonces pasan y los 14 nuevos también (180 en total).
- [ ] En el navegador: consola limpia, 60 fps y sin regresión táctil.
- [ ] Verificado a mano con hard drop, Tetris y misión: la inclinación se
      percibe como profundidad, no como mareo.
