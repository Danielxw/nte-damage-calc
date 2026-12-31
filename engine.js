// 纯计算内核：只吃 JSON、吐 JSON，不依赖 DOM。
// 公式口径：NGA 666bj《异环数据机制导论》1.1~1.7（含更新后的三段抗性区）
// https://bbs.nga.cn/read.php?tid=46659382

export const roundMode = {
  floor: (x) => Math.floor(x),
  round: (x) => Math.round(x),
};

/** 防御区（NGA 1.4） */
export function defenseZone({ attackerLevel, enemyLevel, enemyBaseDef, defenseShred = 0, defenseIgnore = 0, isMental = false }) {
  if (isMental) {
    return { value: 1, effectiveDefense: 0, attackerLevelBase: 600 + 6 * attackerLevel, isMental: true };
  }
  const attackerLevelBase = 600 + 6 * attackerLevel;
  const baseDef = Number.isFinite(enemyBaseDef) && enemyBaseDef !== null && enemyBaseDef !== ''
    ? Number(enemyBaseDef)
    : 600 + 6 * enemyLevel;
  const effectiveDefense = baseDef * (1 - defenseShred) * (1 - defenseIgnore);
  return {
    value: attackerLevelBase / (effectiveDefense + attackerLevelBase),
    effectiveDefense,
    attackerLevelBase,
    baseDefense: baseDef,
    isMental: false,
  };
}

/** 抗性区（NGA 1.5，三段式） */
export function resistanceZone(baseResistance, resistanceIgnore = 0, resistanceShred = 0) {
  const effective = baseResistance - resistanceIgnore - resistanceShred;
  let value;
  if (effective > 0.6) value = 1 / (6.25 * effective - 1.25);
  else if (effective >= 0) value = 1 - effective;
  else value = 1 - effective / (1 - effective);
  return { value, effectiveResistance: effective, baseResistance, resistanceIgnore, resistanceShred };
}

/** 环合系数 C(H) 与浸染易伤区（NGA 1.6） */
export function fusionCoefficient(fusionStrength) {
  return 1 + (0.2 * fusionStrength) / (180 + fusionStrength);
}
export function infusionZone(fusionStrength, baseMultiplier = 1.2) {
  return baseMultiplier * fusionCoefficient(fusionStrength);
}

/**
 * 主求值函数
 * @param {object} config 完整配置（角色、目标、弧盘解析结果、空幕、命座、机制开关、自定义增益、技能）
 */
export function evaluate(config) {
  const char = config.character;
  const target = config.target;
  const arc = config.arc;
  const modules = config.modules;
  const awakening = config.awakening;
  const resonance = config.resonance;
  const mechanics = config.mechanics || {};
  const customBuffs = (config.customBuffs || []).filter((b) => b.enabled);
  const fusionEnabled = Boolean(config.fusionEnabled);

  const contributions = {
    attackPercent: [], attackFlat: [],
    critRate: [], critDamage: [], dotCritDamage: [],
    generalBonus: [], elementalBonus: [], sourceBonus: [], finalBonus: [],
    defenseShred: [], defenseIgnore: [], resistanceShred: [], resistanceIgnore: [],
    fusionFlat: [],
    inclinationFlat: [],
    hpPercent: [], hpFlat: [],
    defPercent: [], defFlat: [],
    chargeEfficiency: [], healBonus: [], mentalBonus: [],
  };
  const PERCENT_KEYS = new Set([
    'attackPercent', 'critRate', 'critDamage', 'dotCritDamage',
    'generalBonus', 'elementalBonus', 'sourceBonus', 'finalBonus',
    'defenseShred', 'defenseIgnore', 'resistanceShred', 'resistanceIgnore',
    'hpPercent', 'defPercent', 'chargeEfficiency', 'healBonus', 'mentalBonus',
  ]);
  const add = (key, value, source, group = 'other') => {
    if (!value) return;
    if (!Object.hasOwn(contributions, key)) throw new Error(`未知属性键: ${key} (${source})`);
    contributions[key].push({ source, value, percent: PERCENT_KEYS.has(key), group });
  };
  const sum = (key) => (contributions[key] || []).reduce((s, x) => s + x.value, 0);
  const sumGroup = (key, group) => (contributions[key] || []).filter((x) => x.group === group).reduce((s, x) => s + x.value, 0);

  // 角色基础双爆（NGA 1.3）
  add('critRate', char.defaultPanel?.critRate ?? 0.05, '角色基础');
  add('critDamage', char.defaultPanel?.critDamage ?? 0.50, '角色基础');

  // 弧盘（等级 + 精炼解析后的固定效果与副词条）
  if (arc?.subStat && arc?.subStatName) add(arc.subStatName, arc.subStat, `${arc.name} 副词条`);
  for (const eff of arc?.effects || []) add(eff.stat, eff.value, eff.source || `弧盘·${arc.name}`);

  // 空幕（随机词条）
  for (const a of modules.affixes || []) {
    if (a.enabled) add(a.stat, a.value, `空幕词条·${a.name}`, 'cassette');
  }
  // 卡带主词条 / 副词条 / 驱动块总值与特殊效果（由界面扁平化后传入）
  for (const s of modules.extraStats || []) {
    add(s.stat, s.value, s.source, s.group || 'other');
  }
  // 空幕套装（2 件 + 4 件按层数 / 条件）
  if (modules.set?.effects) {
    for (const eff of modules.set.effects) {
      if (eff.piece && (modules.setPieces || 0) < eff.piece) continue;
      if (eff.condition === 'infusionOrDarkstar' && !(fusionEnabled || mechanics.darkstarTriggered)) continue;
      if (eff.condition === 'darkstarOrTurbid' && !(mechanics.darkstarTriggered || mechanics.turbidTriggered)) continue;
      if (eff.condition === 'delayOrInfusion' && !mechanics.delayOrInfusion) continue;
      if (!eff.stat) continue; // 护盾/治疗/全队增益等不进入单人伤害乘区
      const stacks = eff.perStack ? (modules.setStacks ?? eff.maxStackValue ?? 1) : 1;
      if (!stacks) continue;
      add(eff.stat, eff.value * stacks, `空幕套装·${modules.set.name}${eff.perStack ? `×${stacks}层` : ''}`, 'combat');
    }
  }
  // 角色驱动块特化：已包含在游戏「属性详情」的暴击伤害中，不重复计入
  if (!config.driveSpecialInPanel && modules.driveSpecial && modules.driveSpecialCount > 0) {
    add(modules.driveSpecial.stat, modules.driveSpecial.value * modules.driveSpecialCount,
      `${modules.driveSpecial.label} ×${modules.driveSpecialCount}`);
  }

  // 命座 / 被动（固定）
  for (const eff of awakening?.effects || []) add(eff.stat, eff.value, `觉醒${awakening.level}·${awakening.name}`);
  for (const eff of resonance?.effects || []) add(eff.stat, eff.value, `共鸣${resonance.level}`);
  for (const eff of char.passiveEffects || []) add(eff.stat, eff.value, `被动·${eff.name}`);

  // 残虹形态与觉醒机制（Wiki 口径）
  const hasAwaken = (lv) => (Array.isArray(awakening?.selected)
    ? awakening.selected.includes(lv)
    : (awakening?.level || 0) >= lv);
  if (mechanics.hunt) {
    const value = hasAwaken(1) ? char.hunt.awakenedDamageBonus : char.hunt.damageBonus;
    add('generalBonus', value, `「狩」${hasAwaken(1) ? '（1觉常驻）' : ''}`);
  }
  if (mechanics.delusion) {
    const value = hasAwaken(1) ? char.delusion.awakenedDotCritDamage : char.delusion.dotCritDamage;
    add('dotCritDamage', value, `「惑」${hasAwaken(1) ? '（1觉常驻）' : ''}`);
  }
  if (mechanics.ringTriggered && hasAwaken(2) && mechanics.flameApplies) {
    const label = mechanics.flameIsBloodfeast
      ? '2 觉 + 4 觉·蓄焰（+150% 最终伤害）'
      : '2 觉·蓄焰（+150% 最终伤害）';
    add('finalBonus', 1.5, label);
  }
  // 觉醒 6「血染双瞳」：默认按满 DOT 20 层计（每层 +12%，上限 +240%）
  if (hasAwaken(6) && mechanics.extinguishApplies) {
    const stacks = Math.min(20, Math.max(0, Number(mechanics.extinguishDotStacks) || 20));
    add('finalBonus', 0.12 * stacks, `6 觉·「灭」满 DOT ${stacks} 层 ×12%`);
  }

  // 自定义增益
  for (const buff of customBuffs) {
    add(buff.stat, buff.value, `自定义·${buff.name}`);
    if (buff.defenseShred) add('defenseShred', buff.defenseShred, `自定义·${buff.name}`);
    if (buff.defenseIgnore) add('defenseIgnore', buff.defenseIgnore, `自定义·${buff.name}`);
    if (buff.resistanceShred) add('resistanceShred', buff.resistanceShred, `自定义·${buff.name}`);
    if (buff.resistanceIgnore) add('resistanceIgnore', buff.resistanceIgnore, `自定义·${buff.name}`);
  }

  // 战斗攻击（NGA 1.1.1）
  const baseAttack = char.baseAttack + (arc?.baseAttack || 0);
  const cassetteAttackMode = Boolean(config.cassetteAttackMode);
  const cassetteAttackBonus = Number(config.cassetteAttackBonus) || 0;
  const sumNonCassette = (key) => (contributions[key] || []).filter((x) => x.group !== 'cassette').reduce((s, x) => s + x.value, 0);
  const attackPercent = cassetteAttackMode ? sumNonCassette('attackPercent') : sum('attackPercent');
  let attackFlat = cassetteAttackMode
    ? cassetteAttackBonus + sumNonCassette('attackFlat')
    : sum('attackFlat');
  const attackCalibration = Number(config.attackCalibration) || 0;
  if (cassetteAttackMode && cassetteAttackBonus) {
    contributions.attackPercent = contributions.attackPercent.filter((x) => x.group !== 'cassette');
    contributions.attackFlat = contributions.attackFlat.filter((x) => x.group !== 'cassette');
    contributions.attackFlat.push({ source: '空幕·攻击力（属性详情总值）', value: cassetteAttackBonus, percent: false, group: 'cassette' });
  }
  attackFlat += attackCalibration;
  if (attackCalibration) contributions.attackFlat.push({ source: `已更新角色真实攻击力 · 反推补正 ${attackCalibration > 0 ? '+' : ''}${attackCalibration}`, value: attackCalibration, percent: false, group: 'other' });
  const combatAttack = baseAttack * (1 + attackPercent) + attackFlat;

  // 基础伤害区
  const skill = config.skill;
  const resonanceMultiplierBonus = (resonance?.level >= 3 && skill.resonance3Bonus) ? 1.20 : 1;
  const multiplier = skill.multiplier * resonanceMultiplierBonus;
  const extraFlatDamage = skill.extraFlatDamage || 0;
  const baseDamageZone = combatAttack * multiplier + extraFlatDamage;

  // 增伤区（NGA 1.2）
  const damageBonusZone = 1 + sum('generalBonus') + sum('elementalBonus') + sum('sourceBonus');

  // 暴击区（NGA 1.3）
  const dotCritDamage = skill.isDot ? sum('dotCritDamage') : 0;
  const critDamage = sum('critDamage') + dotCritDamage;
  const critZone = skill.critical ? 1 + critDamage : 1;

  // 防御区（NGA 1.4）
  const def = defenseZone({
    attackerLevel: char.level,
    enemyLevel: target.level,
    enemyBaseDef: target.baseDefense,
    defenseShred: sum('defenseShred'),
    defenseIgnore: sum('defenseIgnore'),
    isMental: skill.attribute === '心灵',
  });

  // 抗性区（NGA 1.5 / yuanaruru）：按角色伤害属性与怪物弱点自动判定
  const attr = skill.attribute || char.element;
  const weaknessTriggered = Boolean(target.weakness && target.weakness === attr);
  const baseResistance = weaknessTriggered
    ? (target.weaknessResistance ?? 0.16)
    : (target.normalResistance ?? 0.20);
  const res = resistanceZone(baseResistance, sum('resistanceIgnore'), sum('resistanceShred'));

  // 环合强度始终汇总所有来源；「有环合」开关仅决定浸染易伤区是否生效
  const fusionStrength = (Number(char.baseFusionStrength) || 0) + sum('fusionFlat');
  const infusion = fusionEnabled ? infusionZone(fusionStrength) : 1;

  // 最终伤害区（NGA 1.7）
  const finalBonusZone = 1 + sum('finalBonus');

  const exact = baseDamageZone * damageBonusZone * critZone * def.value * res.value * infusion * finalBonusZone;
  const displayed = (roundMode[config.roundMode] || roundMode.floor)(exact);

  const critRate = sum('critRate');
  const totalCritDamage = sum('critDamage');
  const finalHp = char.baseStats.hp * (1 + sum('hpPercent')) + sum('hpFlat');
  const finalDef = char.baseStats.def * (1 + sum('defPercent')) + sum('defFlat');

  return {
    exact,
    displayed,
    contributions,
    stats: {
      baseHp: char.baseStats.hp,
      baseDef: char.baseStats.def,
      finalHp,
      finalDef,
      hpPercent: sum('hpPercent'),
      hpFlat: sum('hpFlat'),
      defPercent: sum('defPercent'),
      defFlat: sum('defFlat'),
      characterBaseAttack: char.baseAttack,
      arcBaseAttack: arc?.baseAttack || 0,
      baseAttackTotal: baseAttack,
      combatAttack,
      critRate,
      critDamage: totalCritDamage,
      expectedCritMultiplier: 1 + critRate * totalCritDamage,
      attackPercent,
      attackFlat,
      generalBonus: sum('generalBonus'),
      elementalBonus: sum('elementalBonus'),
      sourceBonus: sum('sourceBonus'),
      finalBonus: sum('finalBonus'),
      fusionStrength,
      inclinationStrength: sum('inclinationFlat'),
    },
    zones: {
      combatAttack: { value: combatAttack, baseAttack, attackPercent, attackFlat },
      baseDamage: { value: baseDamageZone, multiplier, resonanceMultiplierBonus, extraFlatDamage },
      damageBonus: { value: damageBonusZone },
      crit: { value: critZone, critDamage, critical: Boolean(skill.critical), dotCritDamage },
      defense: def,
      resistance: { ...res, attribute: attr, weaknessTriggered },
      infusion: { value: infusion, fusionEnabled, fusionStrength, coefficient: fusionCoefficient(fusionStrength) },
      finalBonus: { value: finalBonusZone },
    },
    observed: skill.observed,
    error: Number.isFinite(skill.observed) ? displayed - skill.observed : null,
  };
}
