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

/** 浸染易伤区（NGA 1.6）：仅目标处于「浸染」（魂+相）时对魂/相伤害生效 = 1 + 20% + 24%×H/(H+180) */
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
    generalBonus: [], elementalBonus: [], mentalBonus: [],
    psycheBonus: [], cosmosBonus: [], natureBonus: [], chaosBonus: [], animaBonus: [],
    sourceBonus: [], finalBonus: [], multiplierBonus: [],
    mentalResistanceIgnore: [], psycheResistanceIgnore: [],
    defenseShred: [], defenseIgnore: [], resistanceShred: [], resistanceIgnore: [],
    fusionFlat: [],
    inclinationFlat: [],
    hpPercent: [], hpFlat: [],
    defPercent: [], defFlat: [],
    chargeEfficiency: [], healBonus: [], mentalBonus: [],
  };
  const PERCENT_KEYS = new Set([
    'attackPercent', 'critRate', 'critDamage', 'dotCritDamage',
    'generalBonus', 'elementalBonus', 'mentalBonus',
    'psycheBonus', 'cosmosBonus', 'natureBonus', 'chaosBonus', 'animaBonus',
    'sourceBonus', 'finalBonus', 'multiplierBonus',
    'mentalResistanceIgnore', 'psycheResistanceIgnore',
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
  if (arc?.subStat && arc?.subStatName) add(arc.subStatName, arc.subStat, '武器 副词条');
  for (const eff of arc?.effects || []) add(eff.stat, eff.value, eff.source ? '武器' : '武器');

  // 空幕（随机词条）
  for (const a of modules.affixes || []) {
    if (a.enabled) add(a.stat, a.value, '空幕', 'cassette');
  }
  // 卡带主词条 / 副词条 / 驱动块总值与特殊效果（由界面扁平化后传入）
  for (const s of modules.extraStats || []) {
    add(s.stat, s.value, s.source, s.group || 'other');
  }
  // 空幕套装（2 件 + 4 件按层数 / 条件）
  if (modules.set?.effects) {
    for (const eff of modules.set.effects) {
      if (eff.piece && (modules.setPieces || 0) < eff.piece) continue;
      const condMet = eff.condition === 'infusionOrDarkstar' ? Boolean(fusionEnabled || mechanics.darkstarTriggered)
        : eff.condition === 'darkstarOrTurbid' ? Boolean(mechanics.darkstarTriggered || mechanics.turbidTriggered)
          : eff.condition === 'delayOrInfusion' ? Boolean(mechanics.delayOrInfusion)
            : !eff.condition;
      if (eff.condition && !condMet && eff.conditionValue === undefined) continue;
      if (!eff.stat) continue; // 护盾/治疗/全队增益等不进入单人伤害乘区
      const stacks = eff.perStack ? (modules.setStacks ?? eff.maxStackValue ?? 1) : 1;
      if (!stacks) continue;
      // conditionValue：条件满足时「提升至」该值（替换 base，而非叠加）
      const value = eff.conditionValue !== undefined ? (condMet ? eff.conditionValue : eff.value) : eff.value;
      const tag = eff.conditionValue !== undefined && condMet ? '空幕提升（条件）' : '空幕';
      add(eff.stat, value * stacks, `${tag}${eff.perStack ? `×${stacks}层` : ''}`, 'combat');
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

  // 角色通用机制规则（JSON 驱动：觉醒/共鸣/资源层条件 → 属性贡献）
  for (const rule of char.mechanicsRules || []) {
    if (rule.awaken && !hasAwaken(rule.awaken)) continue;
    if (rule.resonance && (resonance?.level || 0) < rule.resonance) continue;
    if (rule.flag && !mechanics[rule.flag]) continue;
    if (rule.skillIncludes && !String(config.skill?.name || '').includes(rule.skillIncludes)) continue;
    let value = rule.fromMechanics !== undefined ? (Number(mechanics[rule.fromMechanics]) || 0) : (Number(rule.value) || 0);
    if (rule.perStack) {
      const stacks = Math.min(rule.maxStacks || 99, Math.max(0, Number(mechanics[rule.perStack]) || 0));
      value *= stacks;
    }
    if (value) add(rule.stat, value, rule.source || '角色机制');
  }

  // 战斗攻击（NGA 1.1.1）
  // 【空幕口径】空幕「属性详情」总值（用户手填的 8 项）已包含：
  //   1) 卡带主/副词条、驱动块主词条（攻击力 / 生命值）与全部驱动块副词条；
  //   2) 角色驱动特化：残虹每Ⅲ型 +16% 暴击伤害、妮夏每Ⅱ型 +7.5% 攻击力。
  // 因此 cassetteAttackMode 下过滤 group==='cassette' 的攻击来源，只保留空幕总值 + 非空幕来源
  // （弧盘、噗卡特训、家具、共鸣 6、自定义增益、实测反推补正）；driveSpecialInPanel=true 时
  // 也不再叠加 driveSpecial。卡带 2/4 件效果属战斗条件，标记为 group==='combat' 独立计入。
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
    contributions.attackFlat.push({ source: '空幕', value: cassetteAttackBonus, percent: false, group: 'cassette' });
  }
  attackFlat += attackCalibration;
  if (attackCalibration) contributions.attackFlat.push({ source: '反推补正', value: attackCalibration, percent: false, group: 'other' });
  const combatAttack = baseAttack * (1 + attackPercent) + attackFlat;

  // 基础伤害区
  const skill = config.skill;
  const resonanceMultiplierBonus = (resonance?.level >= 3 && skill.resonance3Bonus) ? (Number(config.resonance3Multiplier) || 1.20) : 1;
  const multiplier = skill.multiplier * resonanceMultiplierBonus;
  const extraFlatDamage = skill.extraFlatDamage || 0;
  const baseDamageZone = combatAttack * multiplier * (1 + sum('multiplierBonus')) + extraFlatDamage;

  // 增伤区（NGA 1.2）：魂/咒等属性伤害吃 elementalBonus，心灵伤害吃 mentalBonus
  const attr = skill.attribute || char.element;
  const isMental = attr === '心灵';
  const ATTR_BONUS_KEY = {
    '咒': 'elementalBonus', '心灵': 'mentalBonus', '魂': 'psycheBonus',
    '光': 'cosmosBonus', '灵': 'natureBonus', '暗': 'chaosBonus', '相': 'animaBonus',
  };
  const damageBonusZone = 1 + sum('generalBonus') + sum(ATTR_BONUS_KEY[attr] || 'elementalBonus') + sum('sourceBonus');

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
    isMental,
  });

  // 抗性区（NGA 1.5 / yuanaruru）：按角色伤害属性与怪物弱点自动判定
  const weaknessTriggered = Boolean(target.weakness && target.weakness === attr);
  const baseResistance = weaknessTriggered
    ? (target.weaknessResistance ?? 0.16)
    : (target.normalResistance ?? 0.20);
  const attrResIgnore = attr === '心灵' ? sum('mentalResistanceIgnore') : (attr === '魂' ? sum('psycheResistanceIgnore') : 0);
  const res = resistanceZone(baseResistance, sum('resistanceIgnore') + attrResIgnore, sum('resistanceShred'));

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
      mentalBonus: sum('mentalBonus'),
      psycheBonus: sum('psycheBonus'), cosmosBonus: sum('cosmosBonus'),
      natureBonus: sum('natureBonus'), chaosBonus: sum('chaosBonus'), animaBonus: sum('animaBonus'),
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
    contributions,
  };
}
