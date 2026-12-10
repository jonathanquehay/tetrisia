# SPEC — SISTEMA DE TRANSFORMACIÓN VISUAL POR ERAS
## Tetris: Arcade Original → Neon Overdrive → 8-Bit Retro

**Versión:** 1.1  
**Tipo:** Feature Specification  
**Prioridad:** Alta  
**Plataforma:** Web / Mobile / Desktop  
**Tecnología:** HTML5, CSS3, JavaScript ES Modules, Canvas 2D

---

# 1. VISIÓN GENERAL

Implementar un sistema de evolución visual dinámica que transforme completamente la apariencia del videojuego conforme el jugador alcanza determinados umbrales de puntuación.

El jugador experimentará tres eras visuales dentro de una misma partida:

- ERA 1: ARCADE ORIGINAL.
- ERA 2: NEON OVERDRIVE.
- ERA 3: 8-BIT RETRO.

Cada transformación debe sentirse como el desbloqueo de una nueva generación de videojuegos.

El cambio debe afectar al tablero, tetrominós, iluminación, fondos, cuadrícula, HUD, efectos visuales, animaciones y sonidos.

**REGLA FUNDAMENTAL:** las tres eras utilizan exactamente el mismo motor de Tetris. Solamente cambia la presentación visual y sonora.

**REGLA DE PROGRESO:** al cruzar el umbral válido de la era actual, se ejecuta la transformación (si corresponde) y se reinicia la ronda/progreso de puntuación. Esto hace que cada era se juegue como un nuevo reto.

# 2. UMBRALES DE ACTIVACIÓN

| Era actual | Puntuación alcanzada | Resultado |
|---|---:|---|
| Era 1 (Arcade Original) | 70.000 | Activa Era 2 (Neon Overdrive), ejecuta transición y reinicia ronda/progreso |
| Era 2 (Neon Overdrive) | 70.000 | No pasa nada |
| Era 2 (Neon Overdrive) | 90.000 | Activa Era 3 (8-Bit Retro), ejecuta transición y reinicia ronda/progreso |
| Era 3 (8-Bit Retro) | 90.000 | No cambia de era (nuevas interfaces se implementarán después); reinicia ronda/progreso y continúa en 8-Bit |

Los umbrales deben ser configurables mediante constantes centralizadas.

Constantes mínimas:
- `ARCADE_TO_NEON_SCORE = 70000`
- `NEON_TO_RETRO_SCORE = 90000`
- `RETRO_CYCLE_SCORE = 90000` (umbral de reinicio de ronda mientras no exista una Era 4)


# 3. ERA 1 — ARCADE ORIGINAL

**Condición:** era inicial de la partida; se mantiene mientras el puntaje sea inferior a 70.000.

Mantener la identidad visual actual del videojuego.

No debe sufrir modificaciones funcionales por la incorporación del nuevo sistema.

# 4. ERA 2 — NEON OVERDRIVE

**Activación:** al alcanzar o superar los 70.000 puntos por primera vez en la partida, estando en Era 1 (Arcade Original).

Si el jugador ya está en Neon Overdrive y vuelve a alcanzar 70.000 puntos, **no debe ocurrir ninguna transición ni cambio de era**.

## 4.1 Identidad visual

La interfaz debe transformarse en una experiencia arcade futurista con colores neón intensos. 
### Paleta oficial

| Elemento | Color |
|---|---|
| Fondo principal | #050816 |
| Fondo secundario | #0B1024 |
| Cyan | #00E5FF |
| Pink | #FF3CAC |
| Purple | #A855F7 |
| Green | #39FF88 |
| Yellow | #FFE45E |
| Orange | #FF8A3D |
| Blue | #4D7CFE |
| Grid | #18334A |

### 4.2 Apariencia de los tetrominós

Asignar los colores:

- I: Cyan.
- O: Yellow.
- T: Purple.
- S: Green.
- Z: Pink.
- J: Blue.
- L: Orange.

Cada bloque debe incluir:

- Degradado interno.
- Bordes luminosos.
- Glow exterior.
- Reflejo superior.
- Profundidad tridimensional simulada.
- Sombras suaves.
- Efectos de iluminación.

El brillo debe ser claramente perceptible, pero no debe dificultar la identificación de las celdas.

### 4.3 Apariencia del tablero

- Fondo oscuro profundo.
- Cuadrícula con iluminación cyan tenue.
- Bordes exteriores luminosos.
- Efectos de profundidad.
- Partículas ambientales opcionales.
- Ghost Piece con transparencia y contorno neón.
- Efectos de luz al completar líneas.

### 4.4 Efectos especiales

Implementar:

- Glow dinámico.
- Destellos eléctricos.
- Partículas al eliminar líneas.
- Ondas luminosas.
- Animaciones de combos.
- Efectos de aparición de piezas.
- Iluminación especial al conseguir cuatro líneas simultáneas.

# 5. TRANSFORMACIÓN CINEMATOGRÁFICA A NEON OVERDRIVE

Cuando el sistema detecte que la puntuación alcanza 70.000 puntos estando en Era 1:

### Secuencia de transformación

**FASE 1 — Detección**

- Detectar el cruce del umbral de 70.000 en Era 1.
- Bloquear nuevas activaciones.
- Pausar temporalmente el game loop/jugabilidad.
- Evitar que se procesen movimientos durante la transición.

**FASE 2 — Suspensión**

- Congelar temporalmente el tablero.
- Mantener visible la última situación de juego.
- Aplicar una breve reducción de iluminación.

**FASE 3 — Efecto eléctrico**

- Generar una onda de energía cyan.
- Extender destellos por el tablero.
- Iluminar progresivamente las celdas.
- Activar partículas y efectos eléctricos.

**FASE 4 — Limpieza / Reinicio de ronda**

- Eliminar los bloques fijados del tablero.
- Descartar la pieza activa anterior.
- Limpiar la pieza ghost anterior.
- Vaciar cualquier animación/efecto temporal pendiente.
- Reiniciar el estado temporal de la ronda.
- Reiniciar `score` a `0`.
- Reiniciar `lines` a `0`.
- Reiniciar `level` a `1`.
- Reiniciar `combo` a `0`.
- Reiniciar la misión al estado inicial del nivel 1.

**FASE 5 — Desbloqueo**

Mostrar un mensaje central:

NEON OVERDRIVE

NEW ERA UNLOCKED

Incluir una animación de entrada y salida.

**FASE 6 — Aplicación del tema**

- Cambiar el tema global a Neon Overdrive.
- Actualizar colores de piezas.
- Actualizar tablero y cuadrícula.
- Actualizar HUD.
- Activar efectos visuales.
- Activar identidad sonora neón.

**FASE 7 — Nueva ronda**

- Generar una nueva pieza.
- Generar/normalizar la cola de piezas según el sistema actual (sin romper 7-bag).
- Reanudar el game loop/jugabilidad.
- Mostrar HUD actualizado con score/líneas/nivel/misión reiniciados.

Duración objetivo de la transición: entre 2 y 3 segundos.

# 6. ERA 3 — 8-BIT RETRO

**Activación:** al alcanzar o superar los 90.000 puntos estando en Era 2 (Neon Overdrive).

Si el jugador ya está en 8-Bit Retro y vuelve a alcanzar 90.000 puntos, **no debe cambiar de era** (porque aún no hay una Era 4). En ese caso debe reiniciar la ronda/progreso y continuar en 8-Bit Retro.

Esta transformación debe representar un cambio radical de identidad visual.

## 6.1 Identidad visual

Convertir la interfaz en una experiencia inspirada en las máquinas recreativas clásicas de 8 bits.

### Paleta de colores

| Elemento | Color |
|---|---|
| Fondo | #101018 |
| Superficie | #19192A |
| Azul | #2855A6 |
| Cyan | #42D9F5 |
| Magenta | #D946EF |
| Amarillo | #FDE047 |
| Verde | #4ADE80 |
| Naranja | #FB923C |
| Blanco | #F8FAFC |

## 6.2 Apariencia de los bloques

Los tetrominós deben tener:

- Apariencia pixel art.
- Bordes cuadrados.
- Ausencia de esquinas redondeadas.
- Sin degradados modernos.
- Texturas pixeladas.
- Colores retro sólidos.
- Sombras pixeladas.
- Contraste definido.

Los bloques deben parecer construidos con píxeles de una consola clásica.

## 6.3 Apariencia del tablero

- Cuadrícula pixelada.
- Fondo oscuro retro.
- Bordes cuadrados.
- Texturas de píxeles.
- Efecto CRT opcional.
- Líneas de exploración opcionales.
- Animaciones retro.
- Tipografía pixelada en títulos y estadísticas.

## 6.4 Efectos especiales

Implementar:

- Transiciones pixeladas.
- Fragmentación visual.
- Destellos cuadrados.
- Partículas pixel art.
- Animaciones de eliminación de líneas estilo arcade.
- Efectos retro de puntuación.
- Sonidos electrónicos de 8 bits.

Evitar filtros CRT intensos que reduzcan la legibilidad.

# 7. TRANSFORMACIÓN CINEMATOGRÁFICA A 8-BIT RETRO

Al alcanzar 90.000 puntos estando en Era 2:

### FASE 1 — Detección

- Detectar el cruce de 90.000 puntos en Era 2.
- Pausar el motor/jugabilidad.
- Bloquear nuevas acciones.

### FASE 2 — Distorsión

- Oscurecer brevemente el tablero.
- Aplicar fragmentación pixelada.
- Generar una transición de píxeles.
- Activar un efecto sonoro retro.

### FASE 3 — Conversión visual

- Transformar la cuadrícula.
- Cambiar la apariencia de los bloques.
- Cambiar los bordes.
- Cambiar la tipografía.
- Cambiar la iluminación.
- Aplicar el tema 8-BIT RETRO.

### FASE 4 — Mensaje

Mostrar:

8-BIT RETRO MODE

NEW ERA UNLOCKED

### FASE 5 — Limpieza / Reinicio de ronda

- Limpiar el tablero.
- Eliminar los bloques anteriores.
- Descartar la pieza activa anterior.
- Limpiar la pieza ghost anterior.
- Vaciar cualquier animación/efecto temporal pendiente.
- Reiniciar `score` a `0`.
- Reiniciar `lines` a `0`.
- Reiniciar `level` a `1`.
- Reiniciar `combo` a `0`.
- Reiniciar la misión al estado inicial del nivel 1.

### FASE 6 — Nueva ronda

- Generar una nueva pieza.
- Reanudar el juego.
- Mostrar HUD actualizado con score/líneas/nivel/misión reiniciados.

Duración objetivo: entre 2 y 3 segundos.

# 7.1 REINICIO DE RONDA EN 8-BIT (SIN NUEVA ERA)

Al alcanzar 90.000 puntos estando en Era 3 (8-Bit Retro), mientras no exista una nueva era:

- No cambiar de era.
- No mostrar transición de desbloqueo de nueva era (reinicio limpio, sin cambio de tema).
- Reiniciar `score`, `lines`, `level`, `combo` y misión.
- Limpiar tablero y estado temporal de ronda.
- Generar una nueva pieza y continuar en 8-Bit Retro.

Este comportamiento es temporal hasta implementar nuevas interfaces/eras.

# 8. REGLAS DE REINICIO Y CONSERVACIÓN

Cada vez que se aplica un umbral válido de la era actual, el juego reinicia la ronda/progreso de esa partida para comenzar el nuevo reto.

## Datos que deben reiniciarse al aplicar el umbral

- Puntuación (`score`) a `0`.
- Líneas (`lines`) a `0`.
- Nivel (`level`) a `1`.
- Combo a `0`.
- Misión (volver al estado inicial de la misión/nivel 1).
- Bloques fijados en el tablero.
- Pieza activa.
- Ghost Piece anterior.
- Estado temporal de la ronda.
- Animaciones pendientes.
- Datos transitorios de eliminación de líneas.
- Timers/estado de lock/drop activos de la ronda.

## Datos que deben conservarse

- La era visual actual desbloqueada (salvo cuando corresponda subir de era).
- Configuración de audio/controles del jugador.
- El sistema de entrada (teclado/táctil) y la capacidad de seguir jugando.
- La lógica de generación 7-bag/SRS sin corrupción de estado.

## Datos que NO deben conservarse al aplicar el umbral

- No conservar score.
- No conservar líneas.
- No conservar nivel.
- No conservar combo.
- No conservar progreso de misión.

La puntuación sí vuelve a cero cuando se aplica el umbral válido.

# 9. ARQUITECTURA DEL SISTEMA

Implementar un administrador centralizado de eras visuales.

Adaptar esta estructura a la arquitectura existente.

## Responsabilidades

### VisualEraManager

- Consultar puntuación.
- Identificar era actual.
- Identificar el umbral válido para la era actual.
- Detectar cambios de umbral válidos.
- Evitar activaciones duplicadas.
- Ignorar umbrales que no correspondan a la era actual (ej. 70.000 cuando ya está en Neon).
- Comunicar el cambio/reinicio al sistema de presentación.

### TransitionManager

- Pausar el juego.
- Ejecutar animaciones.
- Coordinar efectos.
- Aplicar el nuevo tema (cuando haya cambio de era).
- Reiniciar el tablero y progreso (`score`, `lines`, `level`, `combo`, `mission`).
- Reanudar la partida.

### Theme Manager

- Administrar clases CSS/variables por era.
- Aplicar variables de color.
- Cambiar estilos.
- Activar y desactivar efectos.
- Mantener consistencia visual.

El motor de Tetris no debe depender directamente de los estilos CSS.

# 10. REGLAS TÉCNICAS CRÍTICAS

1. No duplicar el motor para cada era.
2. No modificar las reglas de Tetris.
3. No alterar las rotaciones SRS.
4. No modificar las colisiones.
5. No modificar la gravedad base.
6. No modificar Hold.
7. No modificar Ghost Piece.
8. No alterar DAS y ARR.
9. No modificar la generación de piezas salvo la inicialización de una nueva ronda.
10. Reiniciar `score`, `lines`, `level`, `combo` y `mission` al aplicar un umbral válido.
11. No permitir dos transiciones simultáneas.
12. No permitir movimientos durante la transición.
13. Evitar fugas de memoria en partículas y animaciones.
14. Utilizar `requestAnimationFrame` para efectos visuales.
15. Respetar `prefers-reduced-motion`.
16. Mantener compatibilidad con Safari iOS y Android Chrome.

# 11. SISTEMA DE AUDIO

Cada era debe tener una identidad sonora, con efectos de audio sincronizados.

### Arcade Original
Mantener sonidos actuales.

### Neon Overdrive
- Sonido de desbloqueo futurista.
- Efectos electrónicos.
- Sonido eléctrico durante la transformación.
- Sonidos diferenciados al completar líneas.

### 8-Bit Retro
- Sonido de desbloqueo arcade.
- Efectos sintetizados de 8 bits.
- Sonidos pixelados.
- Efectos retro para combos.

El sonido debe respetar la configuración de audio del jugador.

No reproducir audio automáticamente antes de la interacción permitida por el navegador.

# 12. ACCESIBILIDAD Y RENDIMIENTO

- Mantener contraste suficiente.
- Evitar destellos rápidos o parpadeos intensos.
- Respetar las preferencias de movimiento reducido.
- Reducir partículas en dispositivos de bajo rendimiento.
- Evitar filtros costosos sobre todo el tablero en cada frame.
- Mantener una tasa de renderizado fluida.
- No bloquear el hilo principal.
- Optimizar el renderizado en dispositivos móviles.

# 13. CRITERIOS DE ACEPTACIÓN

La implementación será considerada correcta cuando:

[ ] La Era 1 funcione sin cambios de mecánicas.

[ ] Al llegar a 70.000 puntos en Era 1 se active Neon Overdrive.

[ ] La transición a Neon se ejecute una sola vez por desbloqueo.

[ ] Al aplicar el umbral se reinicie `score`, `lines`, `level`, `combo` y `mission`.

[ ] El tablero se limpie completamente y se genere una nueva ronda.

[ ] El HUD muestre los valores reiniciados correctamente.

[ ] El nuevo tema se aplique a toda la interfaz.

[ ] Las piezas tengan colores neón brillantes en Era 2.

[ ] Los efectos luminosos funcionen correctamente.

[ ] Si el jugador ya está en Neon y llega a 70.000, no ocurra ningún cambio de era.

[ ] Al llegar a 90.000 puntos en Neon se active 8-Bit Retro.

[ ] La transformación retro sea claramente diferente.

[ ] Los bloques tengan apariencia pixel art en Era 3.

[ ] Si el jugador está en 8-Bit y llega a 90.000, no cambie de era, pero sí reinicie score/líneas/nivel/combo/misión y continúe en 8-Bit.

[ ] Las mecánicas permanezcan intactas.

[ ] Los controles táctiles sigan funcionando.

[ ] No existan errores en consola.

[ ] El juego funcione correctamente en Safari iOS.

[ ] Las transiciones no se repitan ni se solapen.

# 14. METODOLOGÍA DE IMPLEMENTACIÓN

Antes de modificar código:

1. Inspeccionar el proyecto existente.
2. Leer AGENTS.md y las especificaciones relacionadas.
3. Identificar el motor de puntuación.
4. Identificar el ciclo de juego.
5. Identificar el sistema actual de renderizado.
6. Identificar el sistema de temas.
7. Presentar un plan de implementación.

Implementar por etapas.

Primero crear y probar el administrador de eras.

Después implementar Neon Overdrive.

Posteriormente implementar 8-Bit Retro.

Finalmente integrar las animaciones, efectos de sonido y pruebas.

No modificar funcionalidades existentes que no estén relacionadas con esta característica.

Al finalizar, documentar todos los archivos modificados y presentar los resultados de las pruebas.

# 15. RESULTADO ESPERADO

Un único videojuego Tetris con tres identidades visuales evolutivas.

El jugador comienza en Arcade Original, desbloquea Neon Overdrive a los 70.000 puntos y alcanza la era 8-Bit Retro al llegar a los 90.000 puntos.

Cada vez que se alcanza el umbral válido de la era actual, la ronda/progreso se reinicia (score, líneas, nivel, combo y misión) para iniciar el siguiente reto.

En 8-Bit Retro, al llegar a 90.000 puntos todavía no habrá una nueva interfaz; el juego reiniciará la ronda/progreso y continuará en 8-Bit hasta que se implementen nuevas eras en el futuro.

La evolución visual debe sentirse como un premio por el progreso del jugador, sin alterar las reglas fundamentales del videojuego.
