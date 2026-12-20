import { BLOCK_IDS, getBlockDef } from './BlockRegistry.js';

const B = BLOCK_IDS;
const _ = 0;

function countIngredients(pattern) {
  const counts = {};
  for (const id of pattern) {
    if (id && id !== B.AIR) {
      counts[id] = (counts[id] || 0) + 1;
    }
  }
  return counts;
}

function makeRecipe(id, resultId, resultCount, pattern) {
  const def = getBlockDef(resultId);
  return {
    id,
    name: def.name,
    resultId,
    resultCount,
    pattern,
    ingredients: countIngredients(pattern),
  };
}

export const CRAFTING_RECIPES = [
  makeRecipe('planks', B.PLANKS, 4, [
    _, _, _,
    _, B.WOOD, _,
    _, _, _,
  ]),
  makeRecipe('crafting_table', B.CRAFTING_TABLE, 1, [
    B.PLANKS, B.PLANKS, _,
    B.PLANKS, B.PLANKS, _,
    _, _, _,
  ]),
  makeRecipe('door', B.DOOR_CLOSED, 2, [
    B.PLANKS, B.PLANKS, _,
    B.PLANKS, B.PLANKS, _,
    B.PLANKS, B.PLANKS, _,
  ]),
  makeRecipe('bookshelf', B.BOOKSHELF, 1, [
    B.PLANKS, B.PLANKS, B.PLANKS,
    B.WOOD, B.WOOD, B.WOOD,
    B.PLANKS, B.PLANKS, B.PLANKS,
  ]),
  makeRecipe('glass', B.GLASS, 4, [
    B.SAND, B.SAND, _,
    B.SAND, B.SAND, _,
    _, _, _,
  ]),
  makeRecipe('cobblestone', B.COBBLESTONE, 4, [
    B.STONE, B.STONE, _,
    B.STONE, B.STONE, _,
    _, _, _,
  ]),
  makeRecipe('brick', B.BRICK, 4, [
    B.DIRT, B.DIRT, _,
    B.DIRT, B.DIRT, _,
    _, _, _,
  ]),
  makeRecipe('torch', B.TORCH, 4, [
    _, B.LAMP, _,
    _, B.WOOD, _,
    _, _, _,
  ]),
  makeRecipe('lamp', B.LAMP, 2, [
    _, B.GLASS, _,
    B.GLASS, B.GOLD, B.GLASS,
    _, B.GLASS, _,
  ]),
  makeRecipe('tnt', B.TNT, 2, [
    B.BRICK, B.SAND, B.BRICK,
    B.SAND, B.BRICK, B.SAND,
    B.BRICK, B.SAND, B.BRICK,
  ]),
  makeRecipe('obsidian', B.OBSIDIAN, 4, [
    B.COBBLESTONE, B.STONE, B.COBBLESTONE,
    B.STONE, B.LAMP, B.STONE,
    B.COBBLESTONE, B.STONE, B.COBBLESTONE,
  ]),
  makeRecipe('portal', B.PORTAL, 2, [
    B.OBSIDIAN, B.OBSIDIAN, B.OBSIDIAN,
    B.OBSIDIAN, B.LAMP, B.OBSIDIAN,
    B.OBSIDIAN, B.OBSIDIAN, B.OBSIDIAN,
  ]),
];

function trimPattern(grid9) {
  let minR = 3;
  let maxR = -1;
  let minC = 3;
  let maxC = -1;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      if (grid9[r * 3 + c]) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  if (maxR === -1) return '';
  const rows = [];
  for (let r = minR; r <= maxR; r++) {
    const cols = [];
    for (let c = minC; c <= maxC; c++) {
      cols.push(grid9[r * 3 + c] || 0);
    }
    rows.push(cols.join(','));
  }
  return rows.join('|');
}

function sameIngredients(a, b) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

/**
 * Cocokkan isi grid 3x3 terhadap daftar resep:
 * 1) Cocokkan bentuk pola yang sudah di-trim ke pojok kiri atas.
 * 2) Fallback: cocokkan jumlah bahan (shapeless) agar ramah saat klik manual.
 */
export function matchCraftingGrid(grid9) {
  if (!Array.isArray(grid9) || grid9.length !== 9) return null;
  const trimmed = trimPattern(grid9);
  if (!trimmed) return null;

  for (const recipe of CRAFTING_RECIPES) {
    if (trimPattern(recipe.pattern) === trimmed) {
      return recipe;
    }
  }

  const ing = countIngredients(grid9);
  for (const recipe of CRAFTING_RECIPES) {
    if (sameIngredients(recipe.ingredients, ing)) {
      return recipe;
    }
  }

  return null;
}
