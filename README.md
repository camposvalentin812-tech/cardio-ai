# Cardio AI — Entrenador cardiovascular inteligente

Aplicación web (React + TypeScript + Vite) para hacer ejercicios cardiovasculares con peso corporal y con silla, con:

- **Instructor virtual 3D** (Three.js): personaje humano articulado sobre un esqueleto digital, con una animación propia para cada uno de los 20 ejercicios, vista de frente/costado/360°, reproducir/pausar/repetir, velocidad, subtítulos, narración por voz, versión suave y variante sentada.
- **Visión por computadora** (MediaPipe Pose Landmarker): 33 puntos corporales, varias personas a la vez con identificador estable, selección de la persona que entrena, esqueleto y ángulos articulares, vista frontal o lateral, calibración inicial por persona.
- **Reconocimiento específico por ejercicio**: señal propia, máquina de estados (reposo → subida → pico → regreso), umbrales adaptados a la calibración, reglas que invalidan repeticiones, filtrado de movimientos ajenos y pausa automática cuando la detección no es confiable.
- **Sesión diaria de 10 repeticiones correctas** por ejercicio, con finalización automática (se puede terminar antes).
- **Barra vertical de progreso** de cada repetición, con porcentaje.
- **Profesor digital con voz** (Web Speech API): cuenta cada repetición, corrige la técnica con mensajes específicos, felicita y evita mensajes repetidos o superpuestos.
- **Historial y estadísticas** (guardados en el dispositivo, exportables a CSV/JSON). No se estiman calorías.
- **Seguridad**: declaración de salud, autorización profesional obligatoria para personas con afecciones cardíacas, señales de alarma, botón de detención inmediata (y tecla Esc).

El video **se procesa localmente** en el navegador: no se envían imágenes a ningún servidor. Solo se descarga el modelo `.task` de MediaPipe desde el repositorio oficial de Google.

## Desarrollo

```bash
npm install
npm run dev      # copia el WASM de MediaPipe a public/ y levanta Vite
npm test         # 208 pruebas de reconocimiento
npm run build    # compilación de producción en dist/
```

## Cómo se verifican los reconocedores

`tests/recognition.test.ts` genera landmarks sintéticos (formato MediaPipe) proyectando el esqueleto del instructor 3D. Se comprueba que:

1. cada reconocedor cuenta la demostración de su propio ejercicio (vista frontal y lateral, versión normal y suave);
2. no cuenta las demostraciones de los otros 19 ejercicios;
3. ignora movimientos ajenos (acomodarse el pelo, saludar, girar, balancearse, rascarse);
4. pausa el conteo cuando se pierde la visibilidad;
5. la calibración rechaza la postura u orientación equivocada y se adapta a distintas escalas corporales.

El mismo generador alimenta el **modo simulación** de la pantalla de entrenamiento, para probar todo el flujo sin cámara.

## Limitaciones conocidas

- El instructor es un humano 3D procedural (sin assets externos con licencia): tiene proporciones y movimientos humanos, pero no es fotorrealista. La arquitectura (esqueleto + poses por articulación) permite reemplazarlo por un modelo GLB riggeado.
- Algunos movimientos pequeños (tobillos, hombros) dependen de que los pies u hombros se vean bien; ciertos ejercicios solo admiten la vista donde el movimiento es observable (se indica en cada uno).
- La profundidad (vista frontal para pasos adelante/atrás, golpes, balanceos) se estima con la coordenada z de MediaPipe, menos precisa: se recomienda la vista lateral.
- Las pruebas automáticas usan datos sintéticos; la precisión con cámara real depende de luz, encuadre y distancia.

> Cardio AI es un acompañamiento de actividad física. No reemplaza a profesionales de la salud ni diagnostica enfermedades.
