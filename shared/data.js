// 静态数据入口：唯一数据源是工作区 ../json/*.json。
// 通过 initData() 支持三种模式：单文件离线版注入 global、Node 测试预置 global、静态托管 fetch ./json/*.json

export let CHARACTER, CHARACTER_LEVEL_TABLE, AWAKENINGS, RESONANCES, EXTINGUISH_MAX_DOT_STACKS;
export let ARCS, MODULE_SETS, EQUIP_MAX_LEVEL;
export let CASSETTE_MAIN_STATS, ALL_AFFIX_STATS, CASSETTE_SUB_STATS;
export let DRIVE_GRID_CELLS, DRIVE_TYPES, DRIVE_SHAPES, DRIVE_MAIN_STATS_BY_TYPE;
export let DRIVE_SUB_MAX_GOLD_3, DRIVE_SPECIAL_EFFECTS, DRIVE_TOTAL_STATS;
export let OTHER_BUFF_PRESETS, ANOMALY_FURNITURE, PUKA_TRAINING_LEVELS, PUKA_STAT_LABELS;
export let TARGET_PRESETS, SKILL_SEGMENTS;
export let MULTIPLIER_MODIFIERS;
export let REACTIONS;

export async function initData() {
  let bundle;
  if (typeof window !== 'undefined' && window.__DSH_EMBEDDED_BUNDLE__) {
    bundle = window.__DSH_EMBEDDED_BUNDLE__;
  } else if (typeof globalThis !== 'undefined' && globalThis.__DSH_JSON_BUNDLE__) {
    bundle = globalThis.__DSH_JSON_BUNDLE__;
  } else {
    const files = {
      characters: './json/characters.json', arcs: './json/arcs.json',
      cassettes: './json/cassettes.json', affixes: './json/affixes.json',
      furniture: './json/furniture.json', puka: './json/puka.json',
      monsters: './json/monsters.json', skills: './json/skills.json', reactions: './json/reactions.json',
    };
    const entries = await Promise.all(Object.entries(files).map(async ([k, url]) => [k, await (await fetch(url)).json()]));
    bundle = Object.fromEntries(entries);
  }
  CHARACTER = bundle.characters.character;
  CHARACTER_LEVEL_TABLE = bundle.characters.levelTable;
  AWAKENINGS = bundle.characters.awakening;
  RESONANCES = bundle.characters.resonance;
  EXTINGUISH_MAX_DOT_STACKS = bundle.characters.extinguishMaxDotStacks;
  ARCS = bundle.arcs.arcs;
  MODULE_SETS = bundle.cassettes.sets;
  EQUIP_MAX_LEVEL = bundle.cassettes.equipMaxLevel;
  CASSETTE_MAIN_STATS = bundle.affixes.cassetteMain;
  ALL_AFFIX_STATS = bundle.affixes.affixPool;
  CASSETTE_SUB_STATS = ALL_AFFIX_STATS;
  DRIVE_GRID_CELLS = bundle.affixes.driveGridCells;
  DRIVE_TYPES = bundle.affixes.driveTypes;
  DRIVE_SHAPES = bundle.affixes.driveShapes;
  DRIVE_MAIN_STATS_BY_TYPE = bundle.affixes.driveMainByType;
  DRIVE_SUB_MAX_GOLD_3 = bundle.affixes.driveSubMaxGold3;
  DRIVE_SPECIAL_EFFECTS = bundle.affixes.driveSpecialEffects;
  DRIVE_TOTAL_STATS = bundle.affixes.driveTotalStats;
  OTHER_BUFF_PRESETS = bundle.furniture.otherBuffPresets;
  ANOMALY_FURNITURE = bundle.furniture.anomalyFurniture;
  PUKA_TRAINING_LEVELS = bundle.puka.levels;
  PUKA_STAT_LABELS = bundle.puka.statLabels;
  TARGET_PRESETS = bundle.monsters.presets;
  SKILL_SEGMENTS = bundle.skills;
  MULTIPLIER_MODIFIERS = bundle.skills.multiplierModifiers || [];
  REACTIONS = bundle.reactions;
}

export const CUSTOM_STAT_OPTIONS = [
  { id: 'generalBonus', label: '通用增伤', percent: true },
  { id: 'elementalBonus', label: '咒属性增伤', percent: true },
  { id: 'sourceBonus', label: '伤害来源增伤', percent: true },
  { id: 'attackPercent', label: '攻击力%', percent: true },
  { id: 'attackFlat', label: '固定攻击力', percent: false },
  { id: 'critRate', label: '暴击率', percent: true },
  { id: 'critDamage', label: '暴击伤害', percent: true },
  { id: 'dotCritDamage', label: '持续伤害暴击伤害', percent: true },
  { id: 'defenseShred', label: '敌人防御削弱', percent: true },
  { id: 'defenseIgnore', label: '无视防御', percent: true },
  { id: 'resistanceShred', label: '抗性削弱', percent: true },
  { id: 'resistanceIgnore', label: '无视抗性', percent: true },
  { id: 'fusionFlat', label: '环合强度固定值', percent: false },
  { id: 'finalBonus', label: '最终伤害区', percent: true },
];

export const STAT_LABELS = {
  critRate: '暴击率', critDamage: '暴击伤害', dotCritDamage: '持续伤害暴伤',
  attackPercent: '攻击力%', attackFlat: '固定攻击力',
  generalBonus: '通用增伤', elementalBonus: '咒属性增伤', sourceBonus: '伤害来源增伤',
  mentalBonus: '心灵伤害', psycheBonus: '魂属性伤害', cosmosBonus: '光属性伤害',
  natureBonus: '灵属性伤害', chaosBonus: '暗属性伤害', animaBonus: '相属性伤害',
  finalBonus: '最终伤害', defenseShred: '防御削弱', defenseIgnore: '无视防御',
  resistanceShred: '抗性削弱', resistanceIgnore: '无视抗性', fusionFlat: '环合强度',
};

export const SKILL_CATEGORIES = [
  { id: 'normal', label: '普通攻击', prefix: '普通攻击' },
  { id: 'skill', label: '角色技能（变轨）', prefix: '变轨技能' },
  { id: 'ultimate', label: '大招（极轨终结）', prefix: '极轨终结' },
];

function lerp(points, level) {
  if (level <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i += 1) {
    if (level <= points[i][0]) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      return y0 + (y1 - y0) * (level - x0) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

export function characterStatsAtLevel(level) {
  const lv = Math.max(0, Math.min(80, Number(level) || 0));
  const t = CHARACTER_LEVEL_TABLE;
  if (t?.tiers) {
    const exact = t.tiers.find((x) => x.level === lv);
    if (exact && exact.hp !== null) return { hp: exact.hp, atk: exact.atk, def: exact.def, note: `Lv.${lv} 游戏内实测` };
    const lower = [...t.tiers].reverse().find((x) => x.level < lv && x.hp !== null);
    const upper = t.tiers.find((x) => x.level > lv && x.hp !== null);
    if (lower && upper) {
      const r = (lv - lower.level) / (upper.level - lower.level);
      return {
        hp: Math.round(lower.hp + (upper.hp - lower.hp) * r),
        atk: Math.round(lower.atk + (upper.atk - lower.atk) * r),
        def: Math.round(lower.def + (upper.def - lower.def) * r),
        note: `Lv.${lower.level}~${upper.level} 间线性插值`,
      };
    }
    return { hp: 0, atk: 0, def: 0, note: t.note || '该等级尚未核对，不推定' };
  }
  if (!t?.hp) return lv === 80
    ? { ...t.max, note: 'Lv.80 已核对' }
    : { hp: 0, atk: 0, def: 0, note: t?.note || '该角色仅 Lv.80 已核对，其他等级无数据' };
  if (lv === 0) return { hp: t.hp[0], atk: t.atk[0], def: t.def[0], note: 'Lv.0（未养成，按 Lv.1 初始模板）' };
  if (lv <= 20) return { hp: t.hp[lv - 1], atk: t.atk[lv - 1], def: t.def[lv - 1], note: 'Lv.1–20 逐级模板' };
  const ratio = (lv - 20) / 60;
  return {
    hp: Math.round(t.hp[19] + (t.max.hp - t.hp[19]) * ratio),
    atk: Math.round(t.atk[19] + (t.max.atk - t.atk[19]) * ratio),
    def: Math.round(t.def[19] + (t.max.def - t.def[19]) * ratio),
    note: '按 Lv.20→80 线性插值，80 级对齐官方模板',
  };
}

export function arcStatsAtLevel(arc, level, refinement) {
  const lv = Math.max(0, Math.min(80, Number(level) || 0));
  const r = Math.max(1, Math.min(5, Number(refinement) || 1));
  if (lv === 0) return { baseAttack: 0, subStat: 0, subStatName: null, effects: [], note: 'Lv.0 · 未装备 / 未升级，不提供属性' };
  if (arc.levelTable) {
    const t = arc.levelTable;
    const baseAttack = lv <= 20 && t.earlyAtk ? t.earlyAtk[lv - 1] : lerp(t.atk, lv);
    const subStat = lerp(t.subStat, lv);
    const ref = arc.refinements[r];
    return {
      baseAttack: Math.round(baseAttack), subStat, subStatName: t.subStatName,
      effects: ref.effects.map((e) => ({ ...e, source: `${arc.name} R${r}` })),
      note: `Lv.${lv} · R${r} · 基础攻击 ${Math.round(baseAttack)} · 副词条 ${arc.subStatLabel} ${(subStat * 100).toFixed(1)}%`,
    };
  }
  return { baseAttack: arc.baseAttack, subStat: 0, subStatName: null, effects: arc.effects, note: arc.note };
}

export function pukaBonusAtLevel(level) {
  const total = {};
  for (const entry of PUKA_TRAINING_LEVELS.slice(1, Math.max(0, Math.min(20, Number(level) || 0)) + 1)) {
    for (const [stat, value] of Object.entries(entry.stats)) total[stat] = (total[stat] || 0) + value;
  }
  return total;
}
