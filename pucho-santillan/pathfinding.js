// Buscador de rutas A* sobre grilla 2D para que Pucho rodee muebles y paredes automáticamente
export function findGridPath(grid, startCol, startRow, endCol, endRow) {
  const rows = grid.length;
  const cols = grid[0].length;

  const clampCol = c => Math.max(0, Math.min(cols - 1, c));
  const clampRow = r => Math.max(0, Math.min(rows - 1, r));

  startCol = clampCol(startCol);
  startRow = clampRow(startRow);
  endCol = clampCol(endCol);
  endRow = clampRow(endRow);

  // Si el destino no es caminable, buscar la celda caminable más cercana
  if (grid[endRow][endCol] === 0) {
    let bestDist = Infinity;
    let bestCell = null;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === 1) {
          const d = Math.hypot(c - endCol, r - endRow);
          if (d < bestDist) {
            bestDist = d;
            bestCell = { c, r };
          }
        }
      }
    }
    if (!bestCell) return [];
    endCol = bestCell.c;
    endRow = bestCell.r;
  }

  const key = (c, r) => `${c},${r}`;
  const open = [{ c: startCol, r: startRow, g: 0, f: Math.hypot(endCol - startCol, endRow - startRow) }];
  const cameFrom = new Map();
  const gScore = new Map([[key(startCol, startRow), 0]]);
  const closed = new Set();

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]
  ];

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const current = open.shift();
    const cKey = key(current.c, current.r);

    if (current.c === endCol && current.r === endRow) {
      const path = [];
      let curr = { c: endCol, r: endRow };
      while (curr) {
        path.unshift(curr);
        curr = cameFrom.get(key(curr.c, curr.r));
      }
      return path;
    }

    closed.add(cKey);

    for (const [dc, dr, cost] of dirs) {
      const nc = current.c + dc;
      const nr = current.r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      if (grid[nr][nc] === 0) continue;

      // Evitar cortar esquinas diagonales atravesando un bloque sólido
      if (dc !== 0 && dr !== 0) {
        if (grid[current.r][nc] === 0 || grid[nr][current.c] === 0) continue;
      }

      const nKey = key(nc, nr);
      if (closed.has(nKey)) continue;

      const tentativeG = current.g + cost;
      if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
        cameFrom.set(nKey, { c: current.c, r: current.r });
        gScore.set(nKey, tentativeG);
        const f = tentativeG + Math.hypot(endCol - nc, endRow - nr);
        if (!open.some(n => n.c === nc && n.r === nr)) {
          open.push({ c: nc, r: nr, g: tentativeG, f });
        }
      }
    }
  }

  return [];
}
