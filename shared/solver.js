// 5×5 空幕驱动盘自动拼装求解器（纯函数，无 DOM）
// 目标：在角色的可用格子上，满足卡带所需的 4 个样式，并尽量多放角色特化型号驱动块
// 残虹可用格来自实际驱动盘截图：20 个可用格 + 5 个禁用格

import { DRIVE_SHAPES } from './data.js';

export const GRID_SIZE = 5;

// 残虹 5×5 驱动盘：-1 禁用，0 可用（共 20 格）
export const ZANKOU_GRID = [
  [-1, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 0, -1, 0],
  [0, 0, -1, -1, 0],
  [0, 0, 0, 0, -1],
];

// 12 种样式的相对格坐标（与 DRIVE_SHAPES id 对应）
export const SHAPE_CELLS = {
  0: [[0, 0], [0, 1]],                         // Ⅱ型·横2格
  1: [[0, 0], [1, 0]],                         // Ⅱ型·竖2格
  2: [[0, 0], [0, 1], [0, 2]],                 // Ⅲ型·横3格
  3: [[0, 0], [1, 0], [2, 0]],                 // Ⅲ型·竖3格
  4: [[0, 0], [1, 0], [1, 1]],                 // Ⅲ型·L形左上
  5: [[0, 1], [1, 0], [1, 1]],                 // Ⅲ型·L形右上
  6: [[0, 0], [0, 1], [1, 0]],                 // Ⅲ型·L形左下
  7: [[0, 0], [0, 1], [1, 1]],                 // Ⅲ型·L形右下
  8: [[0, 0], [0, 1], [0, 2], [0, 3]],         // Ⅳ型·横4格
  9: [[0, 0], [1, 0], [2, 0], [3, 0]],         // Ⅳ型·竖4格
  10: [[0, 0], [0, 1], [1, 1], [1, 2]],        // Ⅳ型·Z形横向
  11: [[0, 1], [1, 0], [1, 1], [2, 0]],        // Ⅳ型·Z形竖向
};

function usableCount(grid) {
  return grid.flat().filter((v) => v === 0).length;
}

/**
 * 自动填充：精确覆盖 20 个可用格，满足全部必需样式，最大化 Ⅲ型块数
 * @param {number[]} requiredShapes 卡带所需的 4 个样式 id
 * @param {number[][]} grid 5×5 掩码（-1 禁用，0 可用）
 * @returns {{blocks: Array, shapeCounts: Object, type3Count: number, setPieces: number, cellsFilled: number, gridView: number[][]}}
 */
export function solveDriveLayout(requiredShapes = [], grid = ZANKOU_GRID, specialType = 3) {
  const required = new Set(requiredShapes);
  const totalCells = usableCount(grid);
  const occupied = grid.map((row) => row.map((v) => v !== 0));
  const placements = [];

  // 预生成每个样式在每个位置的所有合法摆放
  const candidates = DRIVE_SHAPES.map((shape) => {
    const offsets = SHAPE_CELLS[shape.id];
    const list = [];
    for (let r = 0; r < GRID_SIZE; r += 1) {
      for (let c = 0; c < GRID_SIZE; c += 1) {
        const cells = offsets.map(([dr, dc]) => [r + dr, c + dc]);
        if (cells.every(([rr, cc]) => rr < GRID_SIZE && cc < GRID_SIZE && !occupied[rr][cc])) {
          list.push({ shapeId: shape.id, type: shape.type, cells });
        }
      }
    }
    return list;
  });

  let best = null;
  let nodes = 0;
  const NODE_LIMIT = 120000;

  function firstEmpty() {
    for (let r = 0; r < GRID_SIZE; r += 1) {
      for (let c = 0; c < GRID_SIZE; c += 1) {
        if (!occupied[r][c]) return [r, c];
      }
    }
    return null;
  }

  const score = (blocks) => blocks.filter((b) => b.type === specialType).length;

  function dfs(remainingRequired, blocks, filled) {
    nodes += 1;
    if (nodes > NODE_LIMIT) return;
    if (filled === totalCells) {
      if (remainingRequired.size > 0) return;
      const s = score(blocks);
      if (!best || s > best.score) best = { score: s, blocks: blocks.slice() };
      return;
    }
    if (best && blocks.length >= best.blocks.length) return;
    const cell = firstEmpty();
    if (!cell) return;
    const [r, c] = cell;

    // 优先尝试仍缺的必需样式，其次优先特化型号（最大化特化），再按样式顺序
    const tried = new Set();
    for (const shapeId of [...remainingRequired, ...DRIVE_SHAPES.filter((s) => s.type === specialType).map((s) => s.id), ...DRIVE_SHAPES.map((s) => s.id)]) {
      if (tried.has(shapeId)) continue;
      tried.add(shapeId);
      for (const p of candidates[shapeId]) {
        if (!p.cells.some(([rr, cc]) => rr === r && cc === c)) continue;
        if (p.cells.some(([rr, cc]) => occupied[rr][cc])) continue;
        for (const [rr, cc] of p.cells) occupied[rr][cc] = true;
        const nextReq = new Set(remainingRequired);
        nextReq.delete(p.shapeId);
        dfs(nextReq, [...blocks, p], filled + p.cells.length);
        for (const [rr, cc] of p.cells) occupied[rr][cc] = false;
        if (nodes > NODE_LIMIT) return;
      }
    }
  }

  dfs(required, [], 0);

  const blocks = best ? best.blocks : [];
  const shapeCounts = Object.fromEntries(DRIVE_SHAPES.map((s) => [s.id, 0]));
  for (const b of blocks) shapeCounts[b.shapeId] += 1;
  const gridView = grid.map((row) => row.map((v) => (v === -1 ? -1 : 0)));
  blocks.forEach((b, idx) => {
    for (const [r, c] of b.cells) gridView[r][c] = idx + 1;
  });

  return {
    blocks,
    shapeCounts,
    type3Count: blocks.filter((b) => b.type === 3).length,
    specialType,
    setPieces: requiredShapes.filter((sid) => shapeCounts[sid] > 0).length,
    cellsFilled: blocks.reduce((s, b) => s + b.cells.length, 0),
    gridView,
    nodes,
  };
}
