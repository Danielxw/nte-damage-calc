// 纯状态 → 计算配置转换（不依赖 DOM，可直接用 Node 单测）
import {
  CHARACTER, ARCS, MODULE_SETS, CASSETTE_MAIN_STATS,
  DRIVE_SHAPES, DRIVE_MAIN_STATS_BY_TYPE, AWAKENINGS, RESONANCES, arcStatsAtLevel,
  pukaBonusAtLevel, PUKA_STAT_LABELS, ANOMALY_FURNITURE,
  EXTINGUISH_MAX_DOT_STACKS, characterStatsAtLevel,
  MULTIPLIER_MODIFIERS,
} from './data.js';
import { solveDriveLayout, ZANKOU_GRID } from './solver.js';

export function awakeningLevel(state) { return state.awakeningSelected.length; }
export function resonanceLevel(state) {
  return state.resonanceSelected.includes(6) ? 6 : (state.resonanceSelected.includes(3) ? 3 : 0);
}
export function effectiveSkillLevel(state, category) {
  return Math.min(11, (state.skillLevels[category] || 10) + (resonanceLevel(state) >= 3 ? 1 : 0));
}
export function segmentCategory(seg) {
  if (seg.category === '普通攻击') return 'normal';
  if (seg.category === '极轨终结') return 'ultimate';
  return 'skill';
}
export function driveCellsUsed(driveShapes) {
  return DRIVE_SHAPES.reduce((sum, s) => sum + (Number(driveShapes[s.id]) || 0) * s.cells, 0);
}

export function resolveDriveLayout(state) {
  if (state.manualDriveShapes) {
    const shapeCounts = Object.fromEntries(DRIVE_SHAPES.map((s) => [s.id, Number(state.driveShapes[s.id]) || 0]));
    return {
      shapeCounts,
      blocks: DRIVE_SHAPES.flatMap((s) => Array.from({ length: shapeCounts[s.id] }, () => ({ shapeId: s.id, type: s.type, cells: [] }))),
      type3Count: DRIVE_SHAPES.filter((s) => s.type === 3).reduce((sum, s) => sum + shapeCounts[s.id], 0),
      setPieces: (state.targetSet?.requiredShapes || []).filter((sid) => shapeCounts[sid] > 0).length,
      cellsFilled: driveCellsUsed(shapeCounts),
      gridView: ZANKOU_GRID.map((row) => row.map((v) => (v === -1 ? -1 : 0))),
    };
  }
  return solveDriveLayout(state.targetSet?.requiredShapes || [], state.gridMask || ZANKOU_GRID, CHARACTER.driveSpecial?.type || 3);
}

/** 按公式组把 {0}%+{1}% 占位符解析为当前技能等级的真实倍率，并去掉 GE 名 */
export function resolveSkillOptions(segments, level) {
  const levelOf = (category, name) => (typeof level === 'function' ? level(category, name) : level);
  const groups = new Map();
  for (const s of segments) {
    if (!groups.has(s.formulaGroup)) groups.set(s.formulaGroup, []);
    groups.get(s.formulaGroup).push(s);
  }
  const out = [];
  for (const [key, list] of groups.entries()) {
    const rep = list[0];
    let multiplier = 0;
    const components = [];
    const formulaText = (rep.displayFormula || '').replace(/\{(\d+)\}%(?:\*(\d+))?/g, (_, idx, repeat) => {
      const part = list.find((s) => s.index === Number(idx)) || rep;
      const catLevel = levelOf(rep.category, rep.skillName);
      const hits = Number(repeat) || 1;
      const val = (part.levelMultipliers[Math.min(12, catLevel - 1)] || 0) * 100;
      multiplier += val * hits;
      for (let i = 0; i < hits; i += 1) components.push({ label: `${Number(val.toFixed(2))}%`, multiplier: val / 100 });
      return `${Number(val.toFixed(2))}%${hits > 1 ? `×${hits}` : ''}`;
    });
    multiplier /= 100; // 转为小数倍率供引擎使用
    out.push({
      key, category: rep.category, skillName: rep.skillName,
      description: rep.description, formulaText,
        multiplier, components, level: levelOf(rep.category, rep.skillName), attribute: rep.attribute,
    });
  }
  return out;
}

export function buildConfig(state) {
  const arc = ARCS.find((a) => a.id === state.arcId) || ARCS[0];
  const arcResolved = arcStatsAtLevel(arc, state.arcLevel, state.arcRefinement);
  const set = MODULE_SETS.find((s) => s.id === state.moduleSetId) || MODULE_SETS[0];
  const charTemplate = characterStatsAtLevel(state.characterLevel);
  const character = {
    ...CHARACTER,
    level: state.characterLevel,
    baseStats: { hp: charTemplate.hp, atk: charTemplate.atk, def: charTemplate.def },
    baseAttack: charTemplate.atk,
    defaultPanel: CHARACTER.defaultPanel,
    baseFusionStrength: CHARACTER.defaultPanel.baseFusionStrength,
    driveSpecial: CHARACTER.driveSpecial,
  };
  const awLevel = awakeningLevel(state);
  const reLevel = resonanceLevel(state);
  const awakening = {
    level: awLevel,
    selected: [...state.awakeningSelected],
    effects: AWAKENINGS.find((a) => a.level === awLevel)?.effects || [],
  };
  const resonance = {
    level: reLevel,
    effects: RESONANCES.find((r) => r.level === reLevel)?.effects || [],
  };

  // 共鸣 3：封锁 / 诱发恐惧 / 心渊的囚兽是三大技能分类，覆盖全部倍率段 → 全技能 +1 级
  const skillLevelFor = (category) => effectiveSkillLevel(state, category);
  const options = resolveSkillOptions(state.segments, skillLevelFor);
  const current = options.find((o) => o.key === state.selectedSegmentId) || options[0];
  const category = current ? segmentCategory(current) : 'normal';
  const level = skillLevelFor(category, current?.skillName);
  const selected = resolveSkillOptions(state.segments, level).find((o) => o.key === current?.key) || current;
  const isUltimateSkill = /焚天烬灭舞|血宴入梦时/.test(selected?.description || '');
  const charMechanics = { ...(state.charMechanics || {}) };
  charMechanics.flashBonusStacks = charMechanics.flashEnabled === false ? 0 : Math.min(2, Math.max(0, Number(charMechanics.flashStacks ?? 2) || 0));
  charMechanics.flashGeneral = charMechanics.flashBonusStacks > 0;
  charMechanics.resourceTotal = (Number(charMechanics.reforgedSelf) || 0) + (Number(charMechanics.renewedResolve) || 0); // 两侧层数可超 5；4 觉/共鸣 6 的增益各自在规则里封顶 5 层
  charMechanics.hasResources = charMechanics.resourceTotal > 0;
  charMechanics.ultimate = /心渊的囚兽/.test(selected?.description || '');
  const cm = Math.min(3, Math.max(0, Number(charMechanics.condensedEmotion) || 0));
  // 战斗阶段决定「将军后 / 心灵的破绽后」的 25 秒持续减抗与已消耗层数增益
  const phase = charMechanics.phase || 'pre';
  const consumed = phase === 'pre' ? 0 : cm;
  charMechanics.consumedStacks = consumed;
  charMechanics.phaseMentalResIgnore = phase === 'post_checkmate' ? consumed * 0.04 : 0;
  charMechanics.phasePsycheResIgnore = phase === 'post_fracture' ? consumed * 0.04 : 0;
  const isUltimateStack = ['nitsa-20', 'nitsa-23', 'nitsa-24'].includes(selected?.key);
  charMechanics.ultimateReforgedResIgnore = isUltimateStack ? (Number(charMechanics.reforgedSelf) || 0) * 0.04 : 0;
  charMechanics.ultimateResolveResIgnore = isUltimateStack ? (Number(charMechanics.renewedResolve) || 0) * 0.04 : 0;
  charMechanics.singleTarget = Boolean(charMechanics.singleTarget);
  // 「心灵的破绽」额外伤害倍率按当前凝实情感层数结算（至多 3 层）
  // 3 觉：将军/心灵的破绽「每层凝实情感造成的伤害倍率」×1.5；单目标再追加 1 段当前倍率 ×36%
  const awaken3 = awakening.selected.includes(3);
  const condensedExtraScale = (selected?.key === 'nitsa-22' || selected?.key === 'nitsa-19') && awaken3 ? 1.5 : 1;
  const singleExtraRatio = charMechanics.singleTarget && (selected?.key === 'nitsa-22' || selected?.key === 'nitsa-19')
    && awaken3 ? 0.36 * condensedExtraScale : 0;
  const stacked = (selected?.key === 'nitsa-19' || selected?.key === 'nitsa-22') ? Math.max(1, cm) * condensedExtraScale
    : selected?.key === 'nitsa-23' ? Math.max(1, Number(charMechanics.reforgedSelf) || 0)
      : selected?.key === 'nitsa-24' ? Math.max(1, Number(charMechanics.renewedResolve) || 0) : 1;
  charMechanics.checkmateAtk = cm >= 1 ? 0.075 : 0; // 游戏内实测 7.5%（everness 表显示 7% 为取整）
  charMechanics.checkmateCritDamage = cm >= 2 ? 0.10 : 0;
  charMechanics.checkmateMental = cm >= 3 ? 0.12 : 0;
  const isBloodfeast = /血宴入梦时/.test(selected?.description || '');
  const flameApplies = isUltimateSkill && (isBloodfeast ? awakening.selected.includes(4) : awakening.selected.includes(2));
  const resonance3Mod = MULTIPLIER_MODIFIERS.find((m) => m.id === 'resonance3' && m.skills.some((s) => selected?.description?.includes(s)));

  // 驱动块：5×5 自动拼装结果决定套装件数与角色特化
  const layout = resolveDriveLayout(state);
  const setPieces = layout.setPieces;
  const specialType = CHARACTER.driveSpecial.type;
  const driveSpecialCount = specialType === 3 ? layout.type3Count
    : DRIVE_SHAPES.filter((s) => s.type === specialType)
      .reduce((sum, s) => sum + (layout.shapeCounts[s.id] || 0), 0);

  const extraStats = [];
  const main = CASSETTE_MAIN_STATS.find((m) => m.id === state.cassetteMainId);
  const mainValue = main?.percent ? Number(state.cassetteMainValue) / 100 : Number(state.cassetteMainValue);
  // 空幕「属性详情」总值只含与自身同名的 7 类主词条（生命/攻击/防御/暴击率/暴击伤害/环合/倾陷）；
  // 其余任何主词条（属性伤害、治疗加成等）都不在详情中，一律单独计入
  const IN_DETAIL_MAIN_IDS = new Set(['hpPercent', 'attackPercent', 'defPercent', 'critRate', 'critDamage', 'fusionFlat', 'inclinationFlat']);
  if (main && mainValue && !IN_DETAIL_MAIN_IDS.has(main.id)) extraStats.push({ stat: main.id, value: mainValue, source: '卡带主词条', group: 'cassette' });
  for (const a of state.affixTotals || []) {
    const value = a.percent ? Number(a.value) / 100 : Number(a.value);
    if (a.enabled && value) extraStats.push({ stat: a.stat, value, source: '空幕', group: 'cassette' });
  }
  for (const b of state.otherBuffs || []) {
    if (!b.enabled || !Number(b.value)) continue;
    const percent = ['generalBonus', 'elementalBonus', 'sourceBonus', 'attackPercent', 'critRate', 'critDamage',
      'dotCritDamage', 'defenseShred', 'defenseIgnore', 'resistanceShred', 'resistanceIgnore', 'finalBonus'].includes(b.stat);
    extraStats.push({ stat: b.stat, value: percent ? Number(b.value) / 100 : Number(b.value), source: `其他增益·${b.name}` });
  }
  // 满级好感：角色内置固定加成（残虹暴击率 +4%），勾选即生效，不可改数值
  const maxBondBonus = state.maxBond ? CHARACTER.maxBondBonus : null;
  if (maxBondBonus) extraStats.push({ stat: maxBondBonus.stat, value: maxBondBonus.value, source: maxBondBonus.label });
  // 噗卡特训：勾选后自动累加 1~N 级所有加成
  const pukaBonus = state.puka?.enabled ? pukaBonusAtLevel(state.puka.level) : {};
  for (const [stat, value] of Object.entries(pukaBonus)) {
    if (value) extraStats.push({ stat, value, source: '噗卡特训' });
  }
  // 异象家具：勾选后按等级计入
  const furnitureBonuses = [];
  for (const f of state.furniture || []) {
    if (!f.enabled || !Number(f.value)) continue;
    extraStats.push({ stat: f.stat, value: f.value, source: '异象家具' });
    furnitureBonuses.push({ name: f.name, stat: f.stat, value: f.value, level: f.level });
  }
  // 驱动块主词条固定：攻击力 + 生命值（按型号 Lv.20 金色满级）
  const driveMain = { attackFlat: 0, hpFlat: 0, blocks: layout.blocks.length };
  for (const b of layout.blocks) {
    const m = DRIVE_MAIN_STATS_BY_TYPE[b.type];
    if (m) { driveMain.attackFlat += m.attackFlat; driveMain.hpFlat += m.hpFlat; }
  }
  // 驱动块主词条（攻击力/生命值）已包含在游戏「属性详情」总值中，不重复计入

  return {
    character,
    panelTotalsMode: Boolean(state.panelTotalsMode),
    cassetteAttackMode: true,
    cassetteAttackBonus: Number((state.affixTotals || []).find((a) => a.stat === 'attackFlat' && a.enabled)?.value) || 0,
    attackCalibration: Number(state.attackCalibration) || 0,
    driveSpecialInPanel: Boolean(state.driveSpecialInPanel ?? character.driveSpecialInPanel ?? true),
    resonance3Multiplier: resonance3Mod?.multiplier || 1.20,
    target: state.target,
    arc: {
      ...arc,
      baseAttack: arcResolved.baseAttack,
      effects: arcResolved.effects,
      subStat: arcResolved.subStat,
      subStatName: arcResolved.subStatName,
      note: arcResolved.note,
    },
    modules: {
      set, setPieces, layout, affixes: [], extraStats,
      driveSpecial: CHARACTER.driveSpecial,
      driveSpecialCount,
      driveShapes: { ...layout.shapeCounts },
      driveCells: layout.cellsFilled,
      driveMain,
      pukaBonus,
      pukaLevel: state.puka?.enabled ? Number(state.puka.level) || 0 : 0,
      pukaStatLabels: PUKA_STAT_LABELS,
      furnitureBonuses,
      maxBondBonus,
    },
    awakening,
    resonance,
    fusionEnabled: state.fusionEnabled,
    mechanics: {
      hunt: state.hunt,
      delusion: state.delusion,
      storedFlame: state.storedFlame,
      ringTriggered: Boolean(state.ringTriggered),
      ...(state.charMechanics || {}),
      ...charMechanics,
      flameApplies,
      flameIsBloodfeast: isBloodfeast,
      turbidTriggered: state.turbidTriggered,
      extinguishApplies: awakening.selected.includes(6) && /强化「离魂错」/.test(selected?.description || ''),
      extinguishDotStacks: awakening.selected.includes(6) ? EXTINGUISH_MAX_DOT_STACKS : 0,
    },
    customBuffs: state.customBuffs,
    skill: {
      name: selected?.description || '未选择技能',
      attribute: selected?.attribute || CHARACTER.element, // 每段技能自带属性（魂/心灵/咒），弱点自动判定
      category,
      level,
      formulaText: selected?.formulaText || '',
      multiplier: (selected?.multiplier || 0) * stacked + singleExtraRatio * (selected?.multiplier || 0) * (cm || 1),
      components: (selected?.components || []).map((c) => ({ ...c, multiplier: c.multiplier * stacked })).concat(
        singleExtraRatio > 0 ? [{ multiplier: singleExtraRatio * (selected?.multiplier || 0) * (cm || 1), label: '3 觉单目标额外' }] : []
      ),
      resonance3Bonus: Boolean(resonance3Mod),
      critical: state.critical,
      observed: state.observed,
      isDot: /蚀心|鸩火|浊燃|持续伤害/.test(selected?.description || ''),
      extraFlatDamage: 0,
    },
    roundMode: state.roundMode,
    charTemplateNote: charTemplate.note,
  };
}
