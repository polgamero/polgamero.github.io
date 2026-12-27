# Pucho Santillán v3 - Con Pathfinding A* Real + Editor Visual de Escena (Tecla F2)

## Novedades clave en esta versión
1. **Navegación por Grilla con A* (`pathfinding.js`)**: Se acabaron las líneas rectas atravesando el escritorio o las paredes. Pucho ahora busca caminos celda por celda rodeando automáticamente cualquier obstáculo.
2. **Escala corregida de Pucho (`scaleMin: 1.48`, `scaleMax: 1.76`)**: Mucho más acorde a la puerta, el escritorio y las paredes del despacho, y ajustable en vivo con sliders.
3. **Cenicero reubicado al píxel**: Apuntado exactamente sobre el cenicero real del escritorio (`x: 785, y: 438`).
4. **Editor Visual Integrado (Botón `🛠️ DEV` arriba a la derecha o tecla `F2`)**:
   - **Pintar / Borrar Piso Caminable**: Pintá con el mouse en verde por dónde puede caminar Pucho y borrá en rojo los muebles o paredes.
   - **Mover y Redimensionar Hotspots**: Arrastrá cualquier objeto o zona (llave, cenicero, puerta, ventana) con el mouse o ajustá su ancho/alto/escala con números exactos.
   - **Punto amarillo (`Walk X / Walk Y`)**: Arrastrá el círculo amarillo para decidir exactamente dónde se paran los zapatos de Pucho al interactuar con cada objeto.
   - **Guardar y Exportar JSON**: Guardá tus ajustes al instante en el navegador (`localStorage`) o copiá el JSON limpio para pegarlo en `sceneConfig.js`.
