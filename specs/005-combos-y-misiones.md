# Spec 005: Indicador de líneas y misiones

## Objetivo
Mostrar en pantalla cuántas líneas se eliminaron en cada jugada y obligar al
jugador a cumplir misiones para avanzar de nivel.

## Parte A: Indicador de líneas
1. Al limpiar líneas aparece un texto flotante sobre el tablero:
   - 1 línea: "x1"; 2 líneas: "x2"; 3 líneas: "x3"; 4 líneas: "x4 TETRIS!".
2. El texto aparece en el centro de las filas eliminadas, sube unos 60 px,
   crece ligeramente y se desvanece en 800 ms.
3. Tamaño y color escalan con la cantidad (x1 blanco, x2 amarillo, x3 naranja, x4 rojo con brillo).
4. Si limpias líneas en jugadas consecutivas, se muestra además "COMBO x2", "COMBO x3", etc.
   El combo se reinicia cuando una pieza se bloquea sin limpiar líneas.
5. Varios textos pueden coexistir sin taparse.
6. Se actualiza el contador acumulado de líneas del HUD.

## Parte B: Misiones
1. Cada nivel tiene una misión principal que hay que cumplir para pasar al siguiente.
2. Tipos de misión:
   - Limpiar N líneas.
   - Limpiar N líneas sencillas (solo cuentan las limpiezas de una línea).
   - Hacer N dobles, triples o Tetris.
   - Alcanzar N puntos.
   - Lograr un combo de N.
   - Sobrevivir N segundos.
   - Limpiar N líneas sin rotar más de X veces (misión especial).
3. Lista inicial (data-driven, en `js/missions.js`):
   - Nivel 1: limpiar 5 líneas sencillas (un doble o un Tetris no cuenta). Nivel 2: hacer 2 dobles. Nivel 3: alcanzar 2000 puntos.
   - Nivel 4: lograr un combo x3. Nivel 5: hacer 1 Tetris. Del nivel 6 en adelante: misiones aleatorias con dificultad creciente.
4. El HUD muestra la misión actual, una barra de progreso y el texto "2/5".
5. Al completarla: mensaje "MISIÓN CUMPLIDA", sonido, partículas, cambio de tinte de fondo y paso al siguiente nivel con su nueva misión.
6. Si no se cumple, el nivel no avanza: se puede seguir jugando hasta cumplirla o perder.
7. Opcional: misiones secundarias con bonus de puntos.
8. El progreso se reinicia al empezar una partida nueva.

## Casos límite
- Limpiar 4 líneas cuenta como un Tetris, no como 4 de una.
- Una jugada que cumple dos misiones cuenta para la actual y se descarta el excedente.
- Pausa: el temporizador de misiones también se pausa.
- Game over durante un texto flotante: los textos se limpian.
- Móvil: los textos y el HUD de misión no tapan los botones.

## Criterios de aceptación
- Limpiar 1, 2, 3 y 4 líneas muestra x1, x2, x3 y x4 correctos.
- El combo sube y se reinicia como se describe.
- Una misión completada avanza el nivel, carga la siguiente y cambia el tinte de fondo a otro color tenue.
- En el nivel 1 solo suman las limpiezas sencillas: dobles, triples y Tetris dejan el contador igual.
- No se avanza de nivel si la misión no se cumple.
- Sin errores en consola; los 60 fps se mantienen.