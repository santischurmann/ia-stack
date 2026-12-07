# Estado del proyecto

<!-- Máximo 60 líneas. Lo que sobra va a historial.md. Lo leen `scripts/arranque.mjs`, `scripts/inicio.mjs`, `scripts/pretooluse-red.mjs`, `scripts/tamano.mjs` y, por el slug, `scripts/aprobar.mjs`, `scripts/metricas.mjs`, `scripts/verify-aprobacion-humana.mjs` y `scripts/verify-egm-convergencia.mjs`. Secciones: Fase, Tamaño, Recorrido, Plan de Claude, Cola, Pruebas, Preview y Cómo retomar. -->

## Fase

**Feature slug:** <nombre corto de la función, en minúsculas y con guiones; ej.: login-google>
0 · Arranque

## Tamaño

<chico | medio | grande>

## Recorrido

<qué fases se corren según el tamaño; lo anota la fase 1>

## Plan de Claude

<!-- free | pro | max | team | api (contracts/planes.json); lo anota la fase 0 si la app de Claude no lo informa: cupo «desconocido» y la sección está vacía -->

## Cola

<!-- Una línea por tarea: - [estado] tarea — dueño
     estado: pendiente | en curso | en pausa | hecha
     dueño = área de contracts/sesiones.json u orquestador -->

## Pruebas

<!-- el comando de cada suite, uno por línea -->

## Preview

<!-- versión aprobada del preview (v1, v2...); la anota la fase 6 -->
<!-- pantallas recorridas en la fase 6 (paso 2), separadas por comas -->

## Cómo retomar

<qué hacer primero al abrir una sesión nueva: archivo, comando, decisión pendiente>
