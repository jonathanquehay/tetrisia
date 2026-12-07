# 003 — Sonido: efectos y música

**Estado:** implementado y verificado

**Objetivo:** añadir audio al Tetris existente —efectos para cada acción del jugador y una música de fondo generada en tiempo real— con un botón de silencio accesible, persistente y sin afectar a la jugabilidad ni a los 60 fps.

**Fuera de alcance:** archivos de audio externos, librerías de audio, voz o narrador, texto a voz, audio espacial, música con licencia, selección de pistas, controles de volumen por bus, visualizador de espectro, háptica y AudioWorklets.

## 1. Principios

1.1. Todo el audio es **sintetizado con Web Audio API** en el navegador. No se añaden `.mp3`, `.wav`, `.ogg`, fuentes ni dependencias: el proyecto sigue sin build y sin assets.

1.2. El audio es una capa **solo de salida**. No crea, mueve ni bloquea piezas; no lee ni escribe `board.grid`; no altera `score`, `level`, `lines`, `queue`, `holdType`, `status` ni los controles. Un fallo de audio nunca puede romper una partida.

1.3. Nada suena antes de un gesto del usuario. El `AudioContext` se crea o se reanuda en el primer `pointerdown`/`keydown`, cumpliendo las políticas de autoplay.

1.4. El silencio es un estado de primera clase: un botón visible, accesible y persistente que silencia **efectos y música** a la vez, sin dejar notas ni clics residuales.

1.5. La música no compite con los efectos: buses separados, música por debajo de los efectos y un ducking breve cuando suena un Tetris o un game over.

1.6. El audio no se ejecuta en `requestAnimationFrame`. La música usa un planificador con lookahead fuera del bucle de render.

## 2. Arquitectura

2.1. Nuevo módulo `js/audio.js` que exporta `createAudio(options)`.

2.2. Opciones inyectables para pruebas:
- `contextFactory` (por defecto crea `globalThis.AudioContext` o `webkitAudioContext` de forma perezosa);
- `storage` (por defecto `globalThis.localStorage` con acceso protegido);
- `scheduler` (`setTimeout`/`clearTimeout`) y `now` (`performance.now`);
- `random` (para variación de ruido);
- `document`/`window` opcionales para listeners de gesto y visibilidad.

2.3. El objeto devuelto expone:
- `unlock()`: crea o reanuda el contexto tras un gesto; idempotente.
- `handle(name, payload)`: consume eventos del juego y dispara el efecto correspondiente.
- `setMuted(muted)` / `toggleMute()` / `isMuted()`: estado de silencio.
- `setMusicState(state)`: `'idle' | 'playing' | 'danger' | 'gameover'`.
- `update(dt)`: opcional, solo para pruebas de reloj; el planificador real no depende del frame.
- `getState()`: introspección (`unlocked`, `muted`, `contextState`, `voices`, `musicState`, `musicGain`).
- `destroy()`: detiene el planificador, desconecta nodos y elimina listeners.

2.4. Grafo de audio, creado una sola vez:
`voz → sfxBus → master → compressor → destination` y `música → musicBus → master`. `master` aplica el mute con una rampa corta; el compresor evita clipping cuando se solapan varios efectos.

2.5. Niveles de referencia: `sfxBus` 0.55, `musicBus` 0.3, `master` 0.9. Pico objetivo por efecto ≤ −10 dBFS; la suma con música nunca satura.

2.6. No hay nodos por frame. Cada efecto crea sus nodos al sonar y los libera con `stop()` y `disconnect()` al terminar (`onended` o temporizador equivalente).

## 3. Efectos

### 3.1. Catálogo y disparadores

Los efectos se disparan con eventos del juego, después de aplicar la lógica:

| Cue | Evento / condición | Carácter | Duración | Prioridad |
| --- | --- | --- | ---: | ---: |
| `move` | `move` con éxito | clic tonal corto | 40 ms | 1 |
| `rotate` | `rotate` con éxito | blip ascendente | 60 ms | 2 |
| `hold` | `hold` con éxito | blip de dos tonos | 90 ms | 3 |
| `lock` | `lock` sin limpieza | golpe sordo + polvo | 90 ms | 4 |
| `harddrop` | `harddrop` con `distance > 0` | caída de tono + aire | 140 ms | 5 |
| `lines1` | `lines` con `count = 1` | arpegio de 2 notas | 120 ms | 6 |
| `lines2` | `count = 2` | arpegio de 3 notas | 160 ms | 7 |
| `lines3` | `count = 3` | arpegio de 4 notas | 200 ms | 8 |
| `lines4` | `count = 4` | acorde ascendente + brillo | 320 ms | 10 |
| `levelup` | `levelup` | escala corta ascendente | 260 ms | 9 |
| `gameover` | `gameover` | descenso menor + cola | 700 ms | 11 |
| `restart` | `reset` tras game over | blip de reinicio | 80 ms | 3 |

3.1.1. Si una jugada limpia líneas, no se reproduce `lock`; el golpe queda integrado en el cue de líneas. Si el hard drop limpia líneas, sí se reproduce `harddrop` y después el cue de líneas.

3.1.2. `gameover` y `restart` no se solapan: el reinicio corta la cola del game over.

3.1.3. La variación de tono es determinista con la semilla inyectada, para que las pruebas puedan comprobarla.

### 3.2. Receta de síntesis

Cada cue se define con osciladores y ruido, sin muestras:

- **Tonal**: `OscillatorNode` (triángulo o cuadrada) con envolvente de amplitud `attack 4 ms → decay → 0` y un `BiquadFilterNode` lowpass entre 900 y 3000 Hz.
- **Ruido**: buffer de ruido blanco corto generado una sola vez (0.2 s) y reutilizado con `AudioBufferSourceNode`, filtrado y con envolvente corta.
- **Golpes**: seno descendente (110 → 70 Hz) sumado a un burst de ruido filtrado; es lo que da la sensación de "polvo" del bloqueo.
- **Arpegios**: notas de la escala de La menor, empezando en Do5; el número de notas coincide con las líneas limpiadas.
- **Hard drop**: sierra descendente 520 → 110 Hz más aire filtrado, 140 ms.

3.2.1. Cada voz usa `gain` propio con `setValueAtTime`/`linearRampToValueAtTime`, nunca `setValueCurveAtTime` por frame.

3.2.2. El ruido blanco se genera **una sola vez** por contexto y se reutiliza; no se crean buffers por efecto.

3.2.3. Los nodos se liberan al terminar. Un efecto cancelado por mute se detiene y se desconecta en el mismo tick.

### 3.3. Límites y prioridad

3.3.1. Máximo 16 voces simultáneas globales y 3 por tipo de cue. Al superar el límite se descarta la voz nueva de menor prioridad o, a igual prioridad, la más antigua.

3.3.2. Límites de repetición para que las acciones mantenidas no ametrallen: `move` ≥ 55 ms entre disparos (DAS 150 ms / ARR 40 ms), `rotate` ≥ 45 ms, `lines` ≥ 120 ms, `lock` ≥ 40 ms.

3.3.3. En un mismo frame no se crean más de 4 voces; el resto se descarta sin error.

3.3.4. El mute detiene todas las voces activas con una rampa de 30 ms y libera sus nodos.

## 4. Música

4.1. Música **original** de estilo chiptune, generada por código. No se reproduce la melodía de Korobéiniki ni ninguna grabación con derechos.

4.2. Estructura: bucle de 8 compases en La menor, 112 BPM, con bajo, arpegio y percusión de ruido. Duración aproximada 17 s por vuelta y sin clics en el empalme (la última nota termina antes del siguiente compás).

4.3. Capas según estado:
- `idle`: bajo y pad muy tenues (ganancia 0.5 de la música).
- `playing`: bucle completo con arpegio.
- `danger`: añade charles y sube el arpegio una octava cuando el tablero supera el 70 % de altura ocupada; es opcional y no cambia el tempo.
- `gameover`: la música se detiene con un fade de 200 ms y deja sonar el cue de game over.

4.4. Cambios de estado con cross-fade de 300 ms como máximo. Nunca se reinicia el bucle por silenciar o desilenciar.

4.5. Planificador con lookahead: tick de 25 ms que programa notas hasta 100 ms por delante usando `context.currentTime` como reloj. No usa `requestAnimationFrame` ni acumula retraso.

4.6. Con la pestaña oculta (`document.visibilityState === 'hidden'`) o con mute, el planificador se pausa y **no se programan notas atrasadas** al volver: se reanuda en el compás actual, sin ráfaga de catch-up.

4.7. Con mute activo no se crean nodos de música; al desilenciar, la música entra con la misma rampa que el resto del audio.

4.8. Ducking: `lines4` y `gameover` bajan el bus de música 4 dB durante 350 ms y lo recuperan con una rampa.

4.9. La música arranca solo tras el primer gesto y solo si el estado es `playing`; nunca antes de `unlock()`.

## 5. Botón de silencio

5.1. La UI añade un botón en el panel lateral, encima de la tarjeta de controles:

```html
<button type="button" class="sound-toggle" id="sound-toggle"
        aria-pressed="false" aria-label="Silenciar sonido">
  <span class="sound-toggle__icon" aria-hidden="true">…</span>
  <span class="sound-toggle__label">Sonido</span>
</button>
```

5.2. Requisitos del botón:
- Alterna entre silenciado y activo con ratón, teclado (`Enter`/`Espacio` con foco) y toque.
- `aria-pressed` refleja el estado (`false` = suena, `true` = silenciado) y `aria-label` cambia entre "Silenciar sonido" y "Activar sonido".
- El icono muestra altavoz con ondas o altavoz tachado; no se usan emojis ni imágenes externas.
- Objetivo táctil mínimo 44 × 44 px, foco visible con `--accent` y sin cambios de layout al alternar.
- Estado inicial: activo (sin sonido hasta el primer gesto).

5.3. Atajo `M` que hace lo mismo que el botón. `M` no forma parte de las teclas de juego, no se previene el scroll y no interfiere con `R`, hold ni rotaciones. El atajo se ignora si el foco está en un campo editable (no hay ninguno hoy, pero se deja la guarda).

5.4. Persistencia: `localStorage` con clave `tetris:muted` y valores `'1'`/`'0'`. Si el almacenamiento no está disponible o lanza, el audio funciona igual y el estado vive solo en memoria. Reiniciar la partida con `R` no cambia el mute.

5.5. El botón es la única superficie de control de audio. No hay sliders de volumen en esta fase.

## 6. Integración

6.1. `js/audio.js` es el único módulo nuevo. `main.js` lo crea, lo conecta a los eventos y lo destruye al descargar la página.

6.2. `game.js` añade eventos nuevos, emitidos **solo cuando la acción tiene éxito** y después de aplicar la lógica:
- `move` → `{ direction, x }`;
- `rotate` → `{ direction, rotation }`;
- `hold` → `{ type }`;
- `levelup` → `{ level }`.

No se emite `move`/`rotate` si la pieza no se movió o la rotación falló. `reset` ya existe y se reutiliza para `restart`.

6.3. `main.js` suscribe `audio.handle` a `move`, `rotate`, `hold`, `lock`, `lines`, `harddrop`, `levelup`, `gameover` y `reset`, igual que hace con `effects`.

6.4. `setMusicState` se actualiza desde `main.js`: `playing` al arrancar y al reiniciar, `gameover` en game over, `danger` cuando la altura ocupada supera el 70 % (consulta de solo lectura) y `idle` antes del primer gesto.

6.5. El primer `pointerdown` o `keydown` en `window` llama a `audio.unlock()` una sola vez. El botón de silencio también desbloquea al pulsarse.

6.6. `visibilitychange` pausa y reanuda la música. Un fallo de audio se captura y se registra como máximo una vez, sin spam de consola.

6.7. `input.js` no cambia su contrato de juego: no reproduce sonidos ni conoce el audio.

## 7. Casos límite

- Autoplay bloqueado: no suena nada hasta el primer gesto; no hay errores en consola.
- `AudioContext` en estado `suspended` o `interrupted` (Safari/iOS): `unlock()` reanuda; si falla, el juego sigue mudo y jugable.
- Mute antes del primer gesto: no se crea contexto hasta que el usuario interactúe; el botón refleja el estado persistido.
- Alternar mute rápidamente: sin clics ni voces huérfanas; el estado final manda.
- Mute durante un Tetris: el cue se corta y la música no vuelve a sonar hasta desilenciar.
- Reinicio inmediato tras game over: el cue de game over se corta y arranca el bucle desde el principio del compás.
- Pestaña oculta varios minutos: sin notas acumuladas, sin salto de tempo al volver.
- `localStorage` deshabilitado: sin excepciones; mute solo en memoria.
- DAS/ARR mantenidos: el sonido de movimiento no supera un disparo cada 55 ms.
- Tetris + game over en el mismo frame: gana game over; no se solapan dos colas largas.
- Ventana redimensionada o zoom: el audio no depende del layout; el botón conserva su tamaño táctil.
- `prefers-reduced-motion`: no afecta al audio; el respeto al usuario se expresa con el mute.

## 8. Rendimiento

8.1. La música se planifica fuera del bucle de render; `effects` y `render` no ganan trabajo por frame.

8.2. Cero asignaciones por frame en `audio.js`. Los buffers de ruido y las tablas de notas se crean una vez.

8.3. Con mute activo el coste de CPU es ~0: no se programan notas ni se crean nodos.

8.4. Objetivo: el p95 del frame se mantiene en ≤ 16,8 ms con efectos y audio activos en Edge headless a DPR 1, igual que la medición de la fase 002.

8.5. Se liberan nodos al terminar y al silenciar. Tras 5 minutos de partida la memoria no debe crecer de forma monótona.

## 9. Pruebas

9.1. `tests/audio.test.js` con un `AudioContext` falso que registre nodos, ganancias y tiempos:
- no se crea contexto antes de `unlock()`;
- `unlock()` es idempotente y reanuda un contexto suspendido;
- `M`/botón alternan `aria-pressed`, mute y persistencia;
- el mute aplica rampa a 0 y detiene voces; desilenciar restaura el nivel;
- el límite de 16 voces y 3 por cue descarta por prioridad;
- `move` respeta el intervalo mínimo de 55 ms;
- una limpieza no dispara `lock` además del cue de líneas;
- con mute no se programan notas de música;
- game over detiene la música; restart la reinicia;
- `visibilitychange` pausa y reanuda sin notas atrasadas;
- `storage` que lanza no rompe `createAudio`;
- `destroy()` cancela el planificador y desconecta nodos.

9.2. Pruebas de navegador (CDP), con la misma mecánica que las fases anteriores:
- el botón existe, mide al menos 44 × 44 px y tiene `aria-pressed`;
- un clic alterna el icono, `aria-pressed` y `localStorage`;
- recargar conserva el estado silenciado;
- `M` alterna el mute;
- el primer `keydown` crea el contexto y la música arranca en estado `playing`;
- pestaña oculta: `context.state === 'suspended'` o planificador pausado;
- sin errores en consola;
- el HUD, los controles y los efectos siguen pasando sus pruebas.

9.3. Comprobación auditiva manual: cada acción suena distinta, los efectos no tapan la música, el Tetris se reconoce y el mute deja silencio absoluto.

## 10. Criterios de aceptación

| ID | Criterio verificable |
| --- | --- |
| CA-01 | Antes del primer gesto no suena nada y no se crea `AudioContext`. |
| CA-02 | El botón alterna el mute, actualiza `aria-pressed`, el icono y `aria-label`, y es usable con teclado y toque. |
| CA-03 | El estado de mute persiste en `localStorage` y sobrevive a recargas y a `R`. |
| CA-04 | Silenciar corta efectos y música en ≤ 120 ms sin clics; desilenciar los reanuda. |
| CA-05 | Cada acción con éxito tiene su cue y ninguna acción fallida suena. |
| CA-06 | DAS/ARR no producen un ametrallado: `move` respeta 55 ms. |
| CA-07 | Nunca hay más de 16 voces ni más de 3 por cue; el descarte respeta la prioridad. |
| CA-08 | La música cambia de estado con cross-fade ≤ 300 ms, se detiene en game over y vuelve en restart sin reiniciar por mute. |
| CA-09 | Pestaña oculta pausa la música y al volver no hay ráfaga de notas atrasadas. |
| CA-10 | Con `localStorage` deshabilitado no hay excepciones y el juego sigue sonando o callado según el botón. |
| CA-11 | La consola queda limpia y las 32 pruebas existentes más las de audio pasan. |
| CA-12 | El p95 del frame se mantiene ≤ 16,8 ms con efectos y audio activos a DPR 1. |

## 11. Verificación

11.1. Pruebas Node:

```powershell
node --experimental-default-type=module --test tests/core.test.js tests/input.test.js tests/effects.test.js tests/audio.test.js
```

11.2. Un solo grupo: añadir `--test-name-pattern="mute"` antes de las rutas.

11.3. Navegador: servir la raíz por HTTP y abrir `http://localhost:8000/`; comprobar el botón, `M`, la persistencia tras recargar, el silencio real y la consola sin errores.

11.4. Rendimiento: repetir la medición de la fase 002 con audio activo y comparar el p95 (16,8 ms a DPR 1).

11.5. Al cerrar la fase, actualizar `AGENTS.md` con `js/audio.js`, los eventos nuevos, el botón de silencio y el comando de pruebas con `tests/audio.test.js`.

## 12. Implementación

12.1. `js/audio.js` expone `play(name, payload)` con los ocho nombres pedidos (`move`, `rotate`, `lock`, `harddrop`, `line`, `tetris`, `levelup`, `gameover`) más `hold` y `restart`; `handle(name, payload)` traduce los eventos del juego y decide `line`/`tetris` según `count` y suprime `lock` cuando `cleared > 0`.

12.2. La API pública final es `unlock`, `handle`, `play`, `setMuted`, `toggleMute`, `isMuted`, `setMusicState`, `getState` y `destroy`. No se expone `update(dt)`: la música vive en un planificador con `setTimeout` de 25 ms y lookahead de 100 ms, fuera de `requestAnimationFrame`.

12.3. `game.js` emite `move`, `rotate`, `hold` y `levelup` solo tras aplicar la lógica; `lock` incluye `cleared`. `main.js` conecta estos eventos, actualiza `danger` con la altura ocupada (≥ 70 %) y conserva los efectos intactos.

12.4. El botón `#sound-toggle` usa SVG (altavoz con ondas / tachado), mide 44 px de alto, persiste en `tetris:muted` y la tecla `M` lo replica. `input.js` solo recibe el callback `onMute`; no conoce el audio.

12.5. Verificación: 48 pruebas Node, 35 comprobaciones CDP de audio, las 32 comprobaciones funcionales previas y p95 = 16,8 ms a DPR 1 con música y efectos activos.
