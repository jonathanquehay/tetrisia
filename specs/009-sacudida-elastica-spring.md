# 009 — Sacudida elástica con resorte-amortiguador

**Estado:** implementado

**Objetivo:** sustituir el temblor sinusoidal con envolvente decaída por una
respuesta física de resorte amortiguado. El tablero recibe un impulso, rebota y
vuelve exacto a su sitio; la intensidad y la duración emergen de la masa, la
rigidez y el amortiguamiento, no de una duración fija. Render-only: no cambia
reglas, puntuación, colisión, simulación, layout ni hit-testing.

**Fuera de alcance:** rotación o escala del tablero, inclinación 3D, háptica,
audio nuevo, partículas nuevas, cambios en `lock-settle`, `line-collapse` o
`fall-motion`.

## 1. Principios

1.1. La sacudida es solo visual. `Game`, `Board` y los relojes de simulación no
se leen ni se mutan; solo se consumen los eventos que ya ocurrieron.

1.2. El `transform` es exclusivo del efecto y se aplica a
`.board-render-layer`, la capa que envuelve únicamente los canvas. `.playfield`
es la superficie de entrada y nunca se transforma: sus dimensiones,
`getBoundingClientRect`, captura de puntero y coordenadas de los gestos no
cambian.

1.3. `js/spring-shake.js` es lógica pura: no conoce el DOM, el juego ni el
canvas. Devuelve un desplazamiento en píxeles que `effects.js` escribe como
`translate3d(x, y, 0)`.

1.4. Al asentarse, el estado vuelve exacto a cero y `style.transform` a la
cadena vacía. Nunca queda `translate3d(0px, 0px, 0)` ni un clamp exterior.

## 2. Modelo

Por eje, con masa `m`, rigidez `k` y amortiguamiento `c`:

`m·x'' + c·x' + k·x = 0`

`a = (−k·x − c·v) / m`

Se integra con **RK4** y substeps de 4 ms; el `dt` de cada frame se acota a
50 ms. Es un sistema subamortiguado (`0 < ζ < 1`): rebota, pierde energía en
cada rebote y se asienta.

Constantes finales (`js/spring-shake.js`):

| Constante | Valor |
| --- | ---: |
| `MASS` | 1 |
| `STIFFNESS` | 1400 |
| `DAMPING` | 14 |
| `POWER` | 1,9 |
| `MAX_VELOCITY` | 3200 px/s |
| `MAX_DELTA_MS` | 50 |
| `SUBSTEP_MS` | 4 |
| `EPSILON_PX` | 0,01 |
| `EPSILON_VELOCITY` | 0,05 |

Derivadas: `ω₀ ≈ 37,4 rad/s`, `ζ ≈ 0,187`, `ω_d ≈ 36,7 rad/s`,
`f ≈ 5,8 Hz`. La frecuencia baja y el rebote largo hacen el golpe más pesado
que la propuesta inicial de 8 Hz; la sacudida tarda ~1,2 s en asentarse, con la
mayor parte de la energía gastada en los primeros 400 ms.

## 3. Impulsos

`kick = amplitud · ω_d · POWER`; el impulso se reparte con la dirección
normalizada `(dirX, dirY)` y se suma a la velocidad, acotada a
`±MAX_VELOCITY`.

- **Hard drop** (`distance > 0`): `amplitud = min(18, 5 + distance·0,4)`,
  `dirY = 1` y `dirX` según la columna media de la pieza, acotado a ±0,45.
- **Líneas**: 1 → 12, 2 → 16, 3 → 20, 4 (Tetris) → 30, multiplicado por
  `1 + 0,09·min(combo − 1, 5)` (hasta ×1,45). `dirX = 1`, `dirY = 0,25`,
  conservando el carácter lateral dominante del temblor previo.
- **Coalescencia**: dos impactos a menos de 40 ms (la misma jugada) no suman
  dos sacudidas completas: gana el más fuerte. Fuera de esa ventana los
  impulsos se acumulan con tope.

## 4. Clamps y salida

- Posición interna acotada por `maxX / scaleX` y `maxY / scaleY`.
- Salida: `renderX = clamp(x·scaleX, ±maxX)`, `renderY = clamp(y·scaleY, ±maxY)`.
- Escritorio: `maxX = 44`, `maxY = 30`. Puntero grueso: `maxX = 64`,
  `maxY = 40`, con `scaleX = 1,8` y `scaleY = 1,35`.
- Velocidad acotada; amplitudes no finitas o negativas se ignoran; nunca se
  propaga `NaN` ni `Infinity`.

En la primera propuesta el pico visible de una línea era ~3 px y el de un
Tetris ~8 px; ahora el pico es ~17 px y ~38 px en escritorio, hasta ~64 px de
Tetris y ~34 px verticales de hard drop en móvil, y el rebote se aprecia
durante más de medio segundo.

## 5. Integración

5.1. `js/spring-shake.js` exporta `SPRING_SHAKE`, `OMEGA0`, `ZETA`, `OMEGA_D`,
`FREQ_HZ` y `createSpringShake({...})`, que devuelve `impulse`, `update`, `stop`,
`isActive`, `getRenderOffset` y `getState`.

5.2. `effects.js` usa el resorte para los disparadores existentes (`lines` y
`harddrop`), conserva partículas, destellos, estelas y textos, y llama
`stopShake()` en `reset`, `gameover`, `reset` de partida y movimiento reducido.
`updateShake(dt)` escribe el transform solo si cambió y lo limpia al terminar.

5.3. `main.js` pasa `document.querySelector('.board-render-layer')` como
contenedor de efectos. `index.html` envuelve los canvas en esa capa y `style.css`
le da `position: relative; width/height: 100%; will-change: transform`, retirando
`will-change` de `.playfield`.

5.4. Cache-bust: `?v=019` en JS, `style.css?v=016`.

## 6. Casos límite

- Impulso enorme: posición, velocidad y salida acotadas.
- `dt` 0, negativo, `NaN`, `Infinity` o 1000: no avanza o se acota a 50 ms.
- Hard drop con distancia 0: sin sacudida.
- Tetris + hard drop en la misma jugada: un solo impacto, el más fuerte.
- Reinicio o game over a mitad: transform vacío y estado a cero.
- Movimiento reducido activado a mitad: se detiene.
- Pestaña oculta: sin tiempo acumulado.
- `mass`, `stiffness` o `damping` inválidos: se usan valores seguros.

## 7. Pruebas

`tests/spring-shake.test.js` (16 casos): subamortiguamiento y frecuencia,
reposo sin impulso, dirección del impulso, rebote con picos decrecientes,
retorno exacto, clamp de `dt`, amplitudes inválidas o enormes, clamp de la
escala móvil, impulso nulo, `stop`, hard drop con y sin distancia, no mutación
del juego, Tetris mayor que una línea, game over/reset, movimiento reducido,
limpieza final del transform y pico visible al nivel de la amplitud.

## 8. Criterios de aceptación

- [x] La sacudida sigue `m·x'' + c·x' + k·x = 0` con RK4 y substeps.
- [x] Rebote real, picos decrecientes y retorno exacto a cero.
- [x] Hard drop, líneas y Tetris con amplitudes y clamps.
- [x] `dt` acotado y sin `NaN`/`Infinity`.
- [x] Solo se transforma `.board-render-layer`; `.playfield` no se mueve.
- [x] Game over, reset y movimiento reducido cancelan y limpian.
- [x] 166 pruebas pasan (150 previas + 16 de la sacudida).
- [ ] Verificación visual en navegador: pendiente de una pasada manual.
