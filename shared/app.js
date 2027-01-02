import { evaluate, defenseZone, resistanceZone } from './engine.js';
import { buildConfig, awakeningLevel, resonanceLevel, resolveDriveLayout, resolveSkillOptions, effectiveSkillLevel, segmentCategory } from './config.js';
import { solveDriveLayout, ZANKOU_GRID } from './solver.js';
import {
  CHARACTER, ARCS, MODULE_SETS, CASSETTE_MAIN_STATS, ALL_AFFIX_STATS,
  DRIVE_TYPES, DRIVE_SHAPES, DRIVE_GRID_CELLS, DRIVE_TOTAL_STATS, DRIVE_SUB_MAX_GOLD_3,
  DRIVE_MAIN_STATS_BY_TYPE, arcStatsAtLevel, characterStatsAtLevel, AWAKENINGS, RESONANCES, TARGET_PRESETS, CUSTOM_STAT_OPTIONS,
  STAT_LABELS, SKILL_CATEGORIES, OTHER_BUFF_PRESETS,
  REACTIONS,
  PUKA_TRAINING_LEVELS, PUKA_STAT_LABELS, pukaBonusAtLevel,
  ANOMALY_FURNITURE,
  SKILL_SEGMENTS,
  initData,
} from './data.js';

const $ = (id) => document.getElementById(id);
const pct = (v) => `${(v * 100).toFixed(2)}%`;
const num = (v) => (Number.isFinite(Number(v))
  ? Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 4 })
  : '—');
const chips = (list, formatter) => ((list || []).length
  ? list.map((x) => `<small>${x.source} ${formatter ? formatter(x) : (x.percent === false ? num(x.value) : pct(x.value))}</small>`).join('')
  : '<small>无</small>');

let d; // 在 initData() 后赋值
let state;
function createInitialState() {
return {
  characterLevel: 80,
  target: { ...(TARGET_PRESETS.find((t) => t.id === 'generic_80') || TARGET_PRESETS[0]) }, // 所有角色页默认通用 80 级大世界敌人
  arcId: d.arcId, arcLevel: d.arcLevel, arcRefinement: d.arcRefinement,
  moduleSetId: d.moduleSetId,
  cassetteMainId: d.cassetteMainId,
  cassetteMainValue: CASSETTE_MAIN_STATS.find((m) => m.id === d.cassetteMainId)?.default ?? 0, // 百分比显示值：37.5 = 37.5%
  affixTotals: ALL_AFFIX_STATS.map((a) => ({ ...a, enabled: false, value: a.default })),
  manualDriveShapes: false,
  panelTotalsMode: false,
  greenAttackMode: false,
  greenAttackBonus: 0,
  driveShapes: {},
  targetSet: null,
  gridMask: ZANKOU_GRID,
  awakeningSelected: [], // 任意自选
  resonanceSelected: [], // [3] 或 [3,6]
  skillLevels: { normal: 10, skill: 10, ultimate: 10 },
  fusionEnabled: false,
  hunt: false,
  delusion: false,
  storedFlame: false,
  ringTriggered: false,
  turbidTriggered: false,
  customBuffs: [],
  otherBuffs: OTHER_BUFF_PRESETS.map((b) => ({ ...b, enabled: false })),
  puka: { enabled: false, level: 0 },
  maxBond: true, // 残虹默认满级好感（暴击率 +4%）
  furniture: ANOMALY_FURNITURE.map((f) => ({ ...f, enabled: false, level: f.defaultLevel, value: f.perLevel * f.defaultLevel })),
  selectedSegmentId: null,
  critical: true,
  observed: null,
  hitObserved: [],
  attackCalibration: 0,
  darkstarAccum: 0,
  phase: 'pre',
  singleTarget: false,
  resonance6Active: false,
  frontAttack: 2041,
  frontCrit: 115,
  frontGeneral: 0,
  frontMental: 0,
  frontFlashStacks: 1,
  charMechanics: { flashEnabled: true, flashStacks: 2, hyperempathy: false, darkstarTriggered: false, condensedEmotion: 0, reforgedSelf: 0, renewedResolve: 0 },
  roundMode: 'floor',
  segments: [],
};
}

function fillSelect(el, items, valueKey = 'id', labelKey = 'name', selected = null) {
  el.innerHTML = items.map((item) => `<option value="${item[valueKey]}">${item[labelKey]}</option>`).join('');
  if (selected !== null) el.value = String(selected);
}
function getSet() {
  return MODULE_SETS.find((s) => s.id === state.moduleSetId) || MODULE_SETS[0];
}
function resetAutoLayout() {
  state.manualDriveShapes = false;
  state.targetSet = getSet();
  const layout = solveDriveLayout(state.targetSet.requiredShapes || [], state.gridMask, CHARACTER.driveSpecial?.type || 3);
  state.driveShapes = { ...layout.shapeCounts };
}

function renderCharacter() {
  $('overview-char').textContent = CHARACTER.name;
  $('char-level').value = String(state.characterLevel);
  $('awakening-count').textContent = `${awakeningLevel(state)} 觉`;
  $('resonance-level').value = String(resonanceLevel(state));
  $('passive-desc').innerHTML = CHARACTER.passives
    .map((p) => `<div><b>${p.name}</b>：${p.desc}</div>`).join('');
  const hasRe3 = resonanceLevel(state) >= 3;
  for (const c of SKILL_CATEGORIES) {
    const base = state.skillLevels[c.id];
    $(`bonus-${c.id}`).textContent = hasRe3 ? `基础 ${base} 级 + 共鸣3 +1 → 实际 ${base + 1} 级` : '';
    $(`level-${c.id}`).value = String(state.skillLevels[c.id]);
  }
}

function renderTargets() {
  const t = state.target;
  const attr = CHARACTER.element;
  const weak = t.weakness === attr;
  const res = weak ? t.weaknessResistance : t.normalResistance;
  $('target-note').textContent = `Lv.${t.level}${t.note ? ' · ' + t.note : ''}${t.unbalMax ? ` · 敌人倾陷值上限 ${t.unbalMax}` : ''}`
    + ` 当前角色属性「${attr}」${weak ? '命中弱点' : '未命中弱点'} → 基础抗性 ${pct(res)}`;
}

function renderArc() {
  const arc = ARCS.find((a) => a.id === state.arcId) || ARCS[0];
  const resolved = arcStatsAtLevel(arc, state.arcLevel, state.arcRefinement);
  $('arc-level').value = String(state.arcLevel);
  $('arc-note').innerHTML = `<b>${resolved.note}</b>${arc.note ? ' ' + arc.note : ''}`;
  $('arc-effects').innerHTML = resolved.effects
    .map((e) => `<span class="chip arc">${STAT_LABELS[e.stat] || e.stat} ${pct(e.value)} · ${e.note}</span>`)
    .join('') || '<span class="note">无效果</span>';
  if (arc.source) {
    $('arc-effects').innerHTML += `<div class="note" style="margin-top:4px">来源：${arc.source.split(' ; ').map((u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${new URL(u).hostname}</a>`).join('、')}</div>`;
  }
}

function renderSet() {
  const set = getSet();
  $('set-effects').innerHTML = (set.effects || []).map((e) => `<div class="set-effect-line">${e.note}</div>`).join('')
    || '<div class="note">无套装效果</div>';
  const hasInfusionDarkstar = (set.effects || []).some((e) => e.condition === 'infusionOrDarkstar');
  $('set4-toggle-wrap').style.display = hasInfusionDarkstar ? '' : 'none';
  const condLabels = { infusionOrDarkstar: '黯星 / 浸染', darkstarOrTurbid: '黯星 / 浊燃', delayOrInfusion: '延迟 / 浸染' };
  const conds = [...new Set((set.effects || []).filter((e) => e.piece === 4 && e.condition).map((e) => e.condition))];
  $('set4-toggle-wrap').style.display = conds.length ? '' : 'none';
  if (conds.length) $('set4-toggle-label').textContent = `四件效果 · 满足「${conds.map((c) => condLabels[c] || c).join(' / ')}」条件`;
}

function renderCassetteMain() {
  $('cassette-main').value = state.cassetteMainId;
  $('cassette-main-value').value = state.cassetteMainValue;
  const m = CASSETTE_MAIN_STATS.find((x) => x.id === state.cassetteMainId);
  $('cassette-main-value').step = m?.percent ? 0.1 : 10;
}

function renderAffixTotals() {
  $('affix-totals').innerHTML = state.affixTotals.map((a, i) => `
    <label class="check-item">
      <input type="checkbox" data-affix-total="${i}" ${a.enabled ? 'checked' : ''}>
      <span>${a.label}</span>
      <input type="number" data-affix-value="${i}" value="${a.value}" step="0.01" ${a.enabled ? '' : 'disabled'}>
      <span class="sub">${a.percent ? '%' : ''}</span>
      ${a.stat === 'attackFlat' && state.attackCalibration ? `<span class="bonus-tag">反推 ${(Number(a.value) + state.attackCalibration).toFixed(2)}</span>` : ''}
    </label>`).join('');
}

function renderDriveGrid() {
  const layout = resolveDriveLayout(state);
  const required = new Set(getSet().requiredShapes || []);
  const shapeById = new Map(DRIVE_SHAPES.map((s) => [s.id, s]));
  const cellBlock = new Map();
  layout.blocks.forEach((b, idx) => b.cells.forEach(([r, c]) => cellBlock.set(`${r},${c}`, idx)));
  // 低饱和淡色半透明背景，无边框；相邻块用不同底色区分
  const palette = [
    'rgba(120,190,255,0.55)', 'rgba(255,180,115,0.52)', 'rgba(125,220,180,0.52)',
    'rgba(200,155,255,0.52)', 'rgba(255,145,185,0.50)', 'rgba(255,225,115,0.55)',
    'rgba(120,215,235,0.52)', 'rgba(225,225,225,0.72)',
  ];
  $('drive-grid').innerHTML = layout.gridView.map((row, r) => row.map((v, c) => {
    if (v < 0) return '<div class="grid-cell disabled">×</div>';
    if (v === 0) return '<div class="grid-cell empty"></div>';
    const idx = v - 1;
    const block = layout.blocks[idx];
    const shape = shapeById.get(block.shapeId);
    const req = required.has(block.shapeId) ? ' required' : '';
    const isFirst = block.cells[0][0] === r && block.cells[0][1] === c;
    const bg = palette[idx % palette.length];
    return `<div class="grid-cell block${req}" style="background:${bg}" title="${shape.label}">${isFirst ? `${shape.type}型${req ? '★' : ''}` : ''}</div>`;
  }).join('')).join('');

  const special = CHARACTER.driveSpecial;
  const setPieces = layout.setPieces;
  const specialCount = special.type === 3 ? layout.type3Count
    : DRIVE_SHAPES.filter((s) => s.type === special.type).reduce((sum, s) => sum + (layout.shapeCounts[s.id] || 0), 0);
  const summaryHtml = `已填 <b>${layout.cellsFilled}/${DRIVE_GRID_CELLS}</b> 格`
    + (layout.cellsFilled > DRIVE_GRID_CELLS ? ' <b style="color:var(--warn)">（超出 20 格）</b>' : '')
    + ` · ${getSet().name} 必需样式 <b>${setPieces}/4</b> 件`
    + ` · ${special.type}型驱动 <b>${specialCount}</b> 个 → ${CHARACTER.name}特化 <b style="color:var(--ok)">${pct(special.value * specialCount)}</b> ${STAT_LABELS[special.stat] || special.stat}`;
  $('drive-summary').innerHTML = summaryHtml;
  $('drive-grid-note').innerHTML = summaryHtml;

  const currentRequired = new Set(getSet().requiredShapes || []);
  $('drive-type-counts').innerHTML = DRIVE_TYPES.map((t) => `
    <div style="grid-column:1 / -1">
      <label>${t.label}（每块 ${t.cells} 格）</label>
      <div class="check-list">
        ${DRIVE_SHAPES.filter((s) => s.type === t.id).map((s) => `
          <label class="check-item" style="${currentRequired.has(s.id) ? 'border-color:var(--ok)' : ''}">
            <span>${s.label}${currentRequired.has(s.id) ? ' <b style="color:var(--ok)">★必需</b>' : ''}</span>
            <input type="number" data-drive-shape="${s.id}" min="0" max="10" value="${state.driveShapes[s.id] || 0}">
          </label>`).join('')}
      </div>
    </div>`).join('');
}

function renderAwakening() {
  const isNitsa = CHARACTER.mechanicsUi === 'nitsa';
  const zm = $('zankou-mechanics'), nm = $('nitsa-mechanics');
  if (zm?.style) zm.style.display = isNitsa ? 'none' : '';
  if (nm?.style) nm.style.display = isNitsa ? '' : 'none';
  if ($('nitsa-passives')?.style) $('nitsa-passives').style.display = isNitsa ? '' : 'none';
  if ($('combat-state')?.style) $('combat-state').style.display = isNitsa ? '' : 'none';
  if ($('ring-triggered-wrap')?.style) $('ring-triggered-wrap').style.display = isNitsa ? 'none' : '';
  if (!isNitsa) $('ring-triggered').checked = Boolean(state.ringTriggered);
  if (isNitsa) {
    $('np-flash').checked = state.charMechanics.flashEnabled !== false;
    $('np-flash-stacks').value = String(state.charMechanics.flashStacks ?? 2);
    $('nm-hyperempathy').checked = Boolean(state.charMechanics.hyperempathy);
    $('set4-toggle').checked = Boolean(state.charMechanics.darkstarTriggered);
    $('nm-phase').value = state.charMechanics.phase || 'pre';
    $('nm-single-target').checked = Boolean(state.charMechanics.singleTarget);
    $('nm-resonance6-active').checked = Boolean(state.charMechanics.resonance6Active);
    $('nm-condensed').value = state.charMechanics.condensedEmotion || 0;
    $('nm-reforged').value = state.charMechanics.reforgedSelf || 0;
    $('nm-resolve').value = state.charMechanics.renewedResolve || 0;
  }
  $('mech-hunt').checked = state.hunt;
  $('mech-delusion').checked = state.delusion;
  $('mech-fusion').checked = state.fusionEnabled;
  $('mech-turbid').checked = state.turbidTriggered;
  $('awakening-toggles').innerHTML = AWAKENINGS.map((a) => `
    <div class="check-item" style="align-items:flex-start;flex-wrap:wrap">
      <label class="check-item" style="border:0;padding:0;margin:0"><input type="checkbox" data-awaken="${a.level}" ${state.awakeningSelected.includes(a.level) ? 'checked' : ''}><span><b>${a.level}觉 · ${a.name}</b></span></label>
      <details style="flex-basis:100%"><summary>效果说明</summary><small class="sub">${a.extra}</small></details>
    </div>`).join('');
  $('resonance-toggles').innerHTML = RESONANCES.map((r) => `
    <div class="check-item" style="align-items:flex-start;flex-wrap:wrap">
      <label class="check-item" style="border:0;padding:0;margin:0"><input type="checkbox" data-resonance="${r.level}" ${state.resonanceSelected.includes(r.level) ? 'checked' : ''}><span><b>${r.name}</b></span></label>
      <details style="flex-basis:100%"><summary>效果说明</summary><small class="sub">${r.extra}</small></details>
    </div>`).join('');
  $('awakening-list').innerHTML = CHARACTER.mechanicsUi === 'nitsa' ? '' : (CHARACTER.passives || [])
    .map((p) => `<span class="chip on" title="${p.desc || ''}">被动 · ${p.name}</span>`).join('');
  $('passive-desc').innerHTML = (CHARACTER.passives || []).map((p) => `<b>被动 · ${p.name}</b>：${p.desc || ''}`).join('<br>');
  $('awakening-count').textContent = `${awakeningLevel(state)} 觉`;
}

function renderCustomBuffs() {
  $('custom-list').innerHTML = state.customBuffs.length
    ? state.customBuffs.map((b, i) => `
      <label class="check-item">
        <input type="checkbox" data-custom="${i}" ${b.enabled ? 'checked' : ''}>
        <span>${b.name}</span>
        <span class="sub">${STAT_LABELS[b.stat] || b.stat} ${b.value}${CUSTOM_STAT_OPTIONS.find((o) => o.id === b.stat)?.percent ? '%' : ''}</span>
        <button type="button" class="ghost" data-custom-remove="${i}" title="删除">×</button>
      </label>`).join('')
    : '<span class="note">暂无自定义增益；点击右上角「＋ 新增自定义增益」补充官方库没有的效果。</span>';
}

function renderOtherBuffs() {
  $('other-buffs').innerHTML = state.otherBuffs.map((b, i) => `
    <label class="check-item">
      <input type="checkbox" data-other="${i}" ${b.enabled ? 'checked' : ''}>
      <span>${b.name}</span>
      <select data-other-stat="${i}" ${b.enabled ? '' : 'disabled'}>
        ${CUSTOM_STAT_OPTIONS.map((o) => `<option value="${o.id}" ${o.id === b.stat ? 'selected' : ''}>${o.label}</option>`).join('')}
      </select>
      <input type="number" data-other-value="${i}" value="${b.value}" step="${CUSTOM_STAT_OPTIONS.find((o) => o.id === b.stat)?.percent ? 0.1 : 10}" ${b.enabled ? '' : 'disabled'}>
      <span class="sub">${CUSTOM_STAT_OPTIONS.find((o) => o.id === b.stat)?.percent ? '%' : ''}</span>
    </label>`).join('');
}

function renderMaxBond() {
  const bonus = CHARACTER.maxBondBonus;
  const text = `${bonus.label}（${STAT_LABELS[bonus.stat] || bonus.stat} +${(bonus.value * 100).toFixed(0)}%，内置固定）`;
  $('max-bond-text').textContent = text;
  $('max-bond').checked = state.maxBond;
}

function renderPuka() {
  $('puka-enabled').checked = state.puka.enabled;
  const bonus = state.puka.enabled ? pukaBonusAtLevel(state.puka.level) : {};
  const parts = Object.entries(bonus).map(([stat, value]) => {
    const pctStat = ['critRate', 'critDamage'].includes(stat);
    return `${PUKA_STAT_LABELS[stat]} +${pctStat ? `${(value * 100).toFixed(2)}%` : value}`;
  });
  $('puka-level-chips').innerHTML = PUKA_TRAINING_LEVELS.map((e) => `
    <button type="button" class="puka-chip ${state.puka.level === e.level && state.puka.enabled ? 'active' : ''}"
      data-puka-level="${e.level}" ${state.puka.enabled ? '' : 'disabled'}>${e.level}</button>`).join('');
  $('puka-level-title').textContent = `等级 ${state.puka.level}`;
  const order = ['attackFlat', 'defFlat', 'hpFlat', 'critRate', 'critDamage', 'fusionFlat', 'inclinationFlat'];
  $('puka-bonus-grid').innerHTML = order.map((stat) => {
    const pctStat = ['critRate', 'critDamage'].includes(stat);
    const v = bonus[stat] || 0;
    return `<div class="puka-bonus-item"><span>${PUKA_STAT_LABELS[stat]}</span><b>+${pctStat ? `${(v * 100).toFixed(2)}%` : v}</b></div>`;
  }).join('');
  $('puka-summary').textContent = state.puka.enabled
    ? `1~${state.puka.level} 级累计共 ${parts.length} 项加成`
    : '勾选后点选噗卡等级，自动累加 1~该级的全部加成';
}

function renderFurniture() {
  $('furniture-list').innerHTML = state.furniture.map((f, i) => `
    <label class="check-item">
      <input type="checkbox" data-furniture="${i}" ${f.enabled ? 'checked' : ''}>
      <span>${f.name}</span>
      <select data-furniture-level="${i}" ${f.enabled ? '' : 'disabled'}>
        ${Array.from({ length: f.maxLevel + 1 }, (_, lv) => `<option value="${lv}" ${lv === f.level ? 'selected' : ''}>Lv.${lv}</option>`).join('')}
      </select>
      <span class="sub">${f.note}</span>
    </label>`).join('');
}

function renderSegments() {
  const opts = resolveSkillOptions(state.segments, (rawCat) => effectiveSkillLevel(state, segmentCategory({ category: rawCat })));
  const groups = new Map();
  opts.forEach((o) => {
    const key = `${o.category} / ${o.skillName}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  $('segment-count').textContent = `共 ${opts.length} 条官方倍率（随技能等级与共鸣等级变化）`;
  $('segment-select').innerHTML = Array.from(groups.entries()).map(([group, list]) => `
    <optgroup label="${group}">
      ${list.map((o) => `<option value="${o.key}">${o.description.replace(/伤害倍率$/, '')}</option>`).join('')}
    </optgroup>`).join('');
  if (state.selectedSegmentId) $('segment-select').value = state.selectedSegmentId;
}

function statCard(name, valueText, contributions = [], note = '', collapsible = true) {
  return `<div class="zone"><div class="zname">${name}</div><div class="zval">${valueText}</div>`
    + (note ? `<div class="sub" style="font-size:11px">${note}</div>` : '')
    + (contributions.length
      ? (collapsible
        ? `<details class="src-details"><summary>来源（${contributions.length}）</summary><div class="zsrc">${chips(contributions)}</div></details>`
        : `<div class="zsrc">${chips(contributions)}</div>`)
      : '')
    + `</div>`;
}

function renderBaseStats(cfg, r) {
  const art = $('overview-portrait');
  if (art) {
    const data = window.__DSH_EMBEDDED_BUNDLE__?.artData;
    if (data) art.src = data;
    else art.style.display = 'none';
  }
  const ch = cfg.character;
  const s = r.stats;
  const c = r.contributions;
  const attrs = cfg.character.attributes || [cfg.character.element];
  const baseCard = `<div class="zone">
    <div class="zname">基础值 · 角色等级 Lv.${ch.level}</div>
    <div class="base-lines">
      <div><span>生命值</span><b>${num(s.finalHp)}</b></div>
      <div class="zsrc">${chips([...c.hpPercent, ...c.hpFlat])}</div>
      <div><span>防御力</span><b>${num(s.finalDef)}</b></div>
      <div class="zsrc">${chips([...c.defPercent, ...c.defFlat])}</div>
    </div>
  </div>`;
  // 基础值保持一张卡（生命值 + 防御力）。残虹共 8 张卡：按 3 列栅格排成 3+3+2，右下角自然留空，仍与左侧立绘等高。
  $('overview-cards').innerHTML = [
    baseCard,
    statCard('战斗攻击力', num(s.combatAttack), [
      { source: `角色 ${num(s.characterBaseAttack)} + 弧盘 ${num(s.arcBaseAttack)}`, value: s.baseAttackTotal, percent: false },
      ...c.attackPercent, ...c.attackFlat,
    ],
      `${num(s.baseAttackTotal)} × (1 + ${pct(s.attackPercent)}) + ${num(s.attackFlat - (state.attackCalibration || 0))}${state.attackCalibration ? ` + 反推 ${state.attackCalibration > 0 ? '+' : ''}${state.attackCalibration}` : ''}`),
    statCard('暴击率', pct(s.critRate), c.critRate),
    statCard('暴击伤害', pct(s.critDamage), c.critDamage),
    statCard('通用伤害', pct(s.generalBonus), c.generalBonus),
    ...attrs.map((attr) => {
      const key = { '咒': 'elementalBonus', '心灵': 'mentalBonus', '魂': 'psycheBonus',
        '光': 'cosmosBonus', '灵': 'natureBonus', '暗': 'chaosBonus', '相': 'animaBonus' }[attr] || 'elementalBonus';
      return statCard(`${attr}伤害`, pct(s[key]), c[key]);
    }),
    statCard('环合强度', num(s.fusionStrength), c.fusionFlat, `环合相关词条 · ${cfg.fusionEnabled ? '有环合' : '未开启环合'}`),
    statCard('倾陷强度', num(s.inclinationStrength), c.inclinationFlat, '倾陷相关词条'),
  ].join('');
  $('overview-cards').classList.toggle('nine', ($('overview-cards').innerHTML.match(/class="zone"/g) || []).length === 9);
  $('level-template-note').textContent = cfg.charTemplateNote;
}

const zoneCard = (name, valueText, contributions = [], note = '') => statCard(name, valueText, contributions, note, false);

// 单角色倾陷 / 环合反应伤害（按官方 16 档基础表 + NGA 抗性公式）
function unbalanceBaseAtLevel(lv) {
  const anchors = REACTIONS?.unbalanceBaseByLevel || {};
  const levels = Object.keys(anchors).filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b);
  if (!levels.length) return 3603;
  if (lv <= levels[0]) return anchors[levels[0]];
  if (lv >= levels[levels.length - 1]) return anchors[levels[levels.length - 1]];
  for (let i = 0; i < levels.length - 1; i += 1) {
    const lo = levels[i], hi = levels[i + 1];
    if (lv >= lo && lv <= hi) return Math.round(anchors[lo] + (anchors[hi] - anchors[lo]) * (lv - lo) / (hi - lo));
  }
  return anchors[levels[levels.length - 1]];
}

function renderReactionDamage(cfg, r, results) {
  const el = $('reaction-damage');
  if (!el || !REACTIONS) return;
  const lv = Number(state.characterLevel) || 80;
  const tier = Math.max(0, Math.min(15, Math.floor((lv - 1) / 5)));
  const c = r.contributions;
  const sumC = (k) => (c[k] || []).reduce((s, x) => s + x.value, 0);
  const target = cfg.target;
  const def = defenseZone({
    attackerLevel: lv, enemyLevel: target.level, enemyBaseDef: target.baseDefense,
    defenseShred: sumC('defenseShred'), defenseIgnore: sumC('defenseIgnore'),
  }).value;
  const resZoneFor = (attr) => {
    const base = target.weakness === attr ? (target.weaknessResistance ?? 0.16) : (target.normalResistance ?? 0.20);
    return resistanceZone(base, sumC('resistanceIgnore'), sumC('resistanceShred')).value;
  };
  const H = r.stats.fusionStrength;
  const fusionCoef = 1 + H / REACTIONS.coefficient.fusionStrengthDivisor;
  const bases = REACTIONS.reactionBaseTiers16;
  const unbalMax = target.unbalMax || 70; // 未标注上限的目标暂按塞润尼缇 70
  const unbalAw = cfg.character.unbalanceAwakeningBonus;
  const awakenBonus = unbalAw && cfg.awakening.selected.includes(unbalAw.awaken) ? Number(unbalAw.value) || 0 : 0;
  const unbal = unbalanceBaseAtLevel(lv)
    * (1 + r.stats.inclinationStrength / REACTIONS.coefficient.inclinationStrengthDivisor + awakenBonus)
    * (unbalMax / REACTIONS.coefficient.unbalanceMaxDivisor)
    * def * resZoneFor(cfg.character.element);
  const bonusDesc = [
    `倾陷强度 ${r.stats.inclinationStrength}/300`,
    awakenBonus ? unbalAw.label : '',
  ].filter(Boolean).join(' + ');
  const cards = [{
    name: '倾陷伤害（单角色份额）',
    value: num(Math.floor(unbal)),
    desc: `${unbalanceBaseAtLevel(lv)} × (1 + ${bonusDesc}) × (敌人倾陷值上限 ${unbalMax} ÷ 3) × 防御区 ${pct(def)} × 抗性区 ${pct(resZoneFor(cfg.character.element))}`
      + (awakenBonus ? `\n${unbalAw.label}；5 觉另含强化绯影闪首次命中必定倾陷` : ''),
  }];
  if (cfg.character.element === '咒') {
    const ignition = bases.ignition[tier] * fusionCoef * (1 + 0.5 * r.stats.critDamage) * def * resZoneFor('咒');
    const overlay = REACTIONS.coefficient.overlayBase
      + REACTIONS.coefficient.overlayFusionFactor * H / (H + REACTIONS.coefficient.overlayFusionDivisor);
    cards.push({
      name: '浊燃（每秒期望）',
      value: num(Math.floor(ignition)),
      desc: `Lv.${lv} 基础 ${bases.ignition[tier]} × (1 + ${H}/600 = ${fusionCoef.toFixed(3)}) × 暴击期望(固定50%) × 防御区 × 咒抗区`,
    });
    // 与「单角色伤害状态」一致：相同倍率的连续段合并为「第 1~3 段」
    const groups = [];
    results.forEach((x, i) => {
      const last = groups[groups.length - 1];
      if (last && last.label === x.label) last.items.push({ ...x, index: i });
      else groups.push({ label: x.label, items: [{ ...x, index: i }] });
    });
    const rows = groups.map((g) => {
      const first = g.items[0];
      const title = g.items.length > 1
        ? `第 ${g.items[0].index + 1}~${g.items[g.items.length - 1].index + 1} 段 · 倍率 ${g.label} ×${g.items.length}`
        : `第 ${first.index + 1} 段 · 倍率 ${g.label}`;
      return `<div style="display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-top:1px solid #eee">`
        + `<span class="sub">${title}</span>`
        + `<span class="sub">非暴击 <b>${num(Math.floor((first.normal?.exact || 0) * overlay))}</b> ／ 暴击 <b>${num(Math.floor((first.crit?.exact || 0) * overlay))}</b></span>`
        + `</div>`;
    }).join('');
    cards.push({
      name: `覆纹追加（额外伤害 ${pct(overlay)}）`,
      value: pct(overlay),
      desc: `额外伤害百分比 = 20% + 24%×${H}/(${H}+180)；下列为该次命中伤害 × ${pct(overlay)} 的追加值`,
      rows,
    });
  } else if (cfg.character.element === '魂') {
    const darkstar = bases.darkstar[tier] * fusionCoef * resZoneFor('心灵');
    const infusion = 1 + REACTIONS.coefficient.overlayBase
      + REACTIONS.coefficient.overlayFusionFactor * H / (H + REACTIONS.coefficient.overlayFusionDivisor);
    cards.push({
      name: '① 黯星反应伤害（双人取较高环合强度，一次环合爆炸 2 次）',
      value: num(Math.floor(darkstar)),
      desc: `Lv.${lv} 基础 ${bases.darkstar[tier]} × (1 + 采用者环合强度 ${H}/600 = ${fusionCoef.toFixed(5)}) × 心灵抗性区 ${pct(resZoneFor('心灵'))}；无防御区/暴击区/增伤区；取双方环合强度较高者；黯星（暗+魂）不触发浸染易伤区。第 1 次 = 环合挂的黯星，第 2 次 = 闪将追加后妮夏重挂的黯星（合计 ${num(Math.floor(darkstar * 2))}）`,
    });
    cards.push({
      name: '② 闪将·黯星追加（黯星结束按期间累计伤害 12%，不受增减益影响）',
      value: num(Math.floor(Math.min((Number(state.darkstarAccum) || 0) * 0.12, 800 * Number(cfg.character.baseStats?.atk || cfg.character.baseAttack || 652)))),
      desc: `min(黯星期间累计伤害 ${num(Number(state.darkstarAccum) || 0)} × 12%, 800 × 角色基础攻击 ${num(cfg.character.baseAttack || 652)} = ${num(800 * (cfg.character.baseAttack || 652))})；累计不含触发该黯星的援护技伤害；心灵伤害，不受其他伤害增减益影响；追加后由妮夏再施加 1 次黯星（该次不再触发追加）`,
    });
    const frontAttack = Number(state.frontAttack) || 0;
    const frontCrit = (Number(state.frontCrit) || 0) / 100;
    const frontBonus = ((Number(state.frontGeneral) || 0) + (Number(state.frontMental) || 0)) / 100
      + Math.min(2, Math.max(0, Number(state.frontFlashStacks) || 0)) * 0.10;
    const mentalRes = resZoneFor('心灵');
    // 心灵追击固定吃「心灵增伤区」，不能套用当前所选技能段（可能是魂/咒）的属性增伤区
    const mentalBonusZone = 1 + sumC('generalBonus') + sumC('mentalBonus') + sumC('sourceBonus');
    const nitsaBase = r.stats.combatAttack * 6 * mentalBonusZone * mentalRes;
    const frontBase = frontAttack * 6 * (1 + frontBonus) * mentalRes;
    const nitsaNormal = Math.floor(nitsaBase);
    const nitsaCrit = Math.floor(nitsaBase * (1 + r.stats.critDamage));
    const frontNormal = Math.floor(frontBase);
    const frontCritDmg = Math.floor(frontBase * (1 + frontCrit));
    cards.push({
      name: '③ 闪将·环合触发时各 2 次 600% 心灵追击（前台 2 段 + 妮夏 2 段，非暴击 / 暴击）',
      value: `妮夏 ${num(nitsaNormal)} / ${num(nitsaCrit)}　前台 ${num(frontNormal)} / ${num(frontCritDmg)}`,
      desc: '单段 = 600% × 各自战斗攻击力 × 各自心灵增伤区 × 心灵抗性区 × 暴击区；前台与妮夏各 2 段共 4 段，视为变轨技能心灵伤害，18 秒冷却。前台若有不显示于面板的临时攻击力（如安魂曲「恶魔的礼物」15 秒），请填实际生效值',
    });
    cards.push({
      name: '浸染易伤区（魂/相）',
      value: pct(infusion),
      desc: `1 + 20% + 24%×${H}/(${H}+180)`,
    });
  }
  el.innerHTML = '<div class="section-sub">倾陷与环合反应伤害（单角色）</div>'
    + cards.map((k) => `<div class="zone" style="margin-bottom:6px"><div class="zname">${k.name}</div><div class="zbig">${k.value}</div><small class="sub">${k.desc.replace(/\n/g, '<br>')}</small>${k.rows || ''}</div>`).join('');
  el.innerHTML += `<div class="note">「敌人倾陷值上限 ${unbalMax}」取自当前目标预设「${target.name}」的 <code>unbalMax</code>（游戏资料 1.5.4 <code>DT_MonsterPackData/UnbalMax</code>）；倾陷值归零时敌人进入倾陷并结算一次伤害，全队四名角色各自算一份相加。</div>`;
  el.innerHTML += '<div class="note">一次环合结算顺序：闪将触发各 2 次 600% 心灵追击（4 段，前台与妮夏各自增伤/暴击）→ 5 秒后第 1 次黯星爆炸 ① → 按期间累计伤害追加 ② → 妮夏重挂第 2 个黯星 → 5 秒后第 2 次黯星爆炸 ①（不再追加）。黯星不触发浸染易伤区；「目标处于浸染」仅在魂+相环合时勾选。</div>';
}

function renderResult() {
  const cfg = buildConfig(state);
  const setEffects = getSet().effects || [];
  const show = (id, visible) => { const el = $(id); if (el?.style) el.style.display = visible ? '' : 'none'; };
  // 浸染易伤区只对魂/相属性伤害生效，仅妮夏（魂）页显示；残虹（咒）不触发浸染
  show('mech-fusion-wrap', ['魂', '相'].includes(CHARACTER.element));
  show('mech-turbid-wrap', state.turbidTriggered || setEffects.some((e) => e.condition === 'darkstarOrTurbid'));
  const components = cfg.skill.components.length ? cfg.skill.components : [{ label: pct(cfg.skill.multiplier), multiplier: cfg.skill.multiplier }];
  const results = components.map((comp) => ({
    label: comp.label,
    normal: evaluate({ ...cfg, skill: { ...cfg.skill, multiplier: comp.multiplier, critical: false } }),
    crit: evaluate({ ...cfg, skill: { ...cfg.skill, multiplier: comp.multiplier, critical: true } }),
  }));
  const r = evaluate(cfg);
  const c = r.contributions;
  renderBaseStats(cfg, r);
  renderReactionDamage(cfg, r, results);
  const modNote = cfg.skill.resonance3Bonus && cfg.resonance.level >= 3
    ? ` · 共鸣 3 倍率 ×${cfg.resonance3Multiplier}` : '';
  $('segment-note').textContent = `${cfg.skill.name} · ${cfg.skill.formulaText} · Lv.${cfg.skill.level} 原始倍率 · 共 ${results.length} 段伤害${modNote}`;
  if (['nitsa-20', 'nitsa-23', 'nitsa-24'].includes(state.selectedSegmentId)) {
    $('segment-note').textContent += '；释放后请在「战斗状态」勾选「共鸣 6 · 已释放心渊的囚兽」，让 +50% 暴伤在 30 秒内作用于后续全部技能';
  }
  const m = cfg.mechanics;
  const has2 = cfg.awakening.selected.includes(2);
  const has4 = cfg.awakening.selected.includes(4);
  $('trigger-note').textContent = m.ringTriggered
    ? (m.flameApplies && has2 && m.flameIsBloodfeast && has4
      ? '「血宴入梦时」触发了 2 觉与 4 觉效果（蓄焰 +150% 最终伤害）'
      : m.flameApplies && has2
        ? '触发了 2 觉「渊底之吻」效果（蓄焰 +150% 最终伤害）'
        : '已勾选触发环合；当前技能或命座下不产生蓄焰加成')
    : '';

  // 相同倍率连续段合并为一张卡，标题只写一次，但每段仍保留独立实测跳字输入
  const groups = [];
  results.forEach((item, i) => {
    const last = groups[groups.length - 1];
    if (last && last.label === item.label) last.items.push({ ...item, index: i });
    else groups.push({ label: item.label, items: [{ ...item, index: i }] });
  });
  $('hit-results').innerHTML = groups.map((g) => {
    const first = g.items[0];
    const title = g.items.length > 1
      ? `第 ${g.items[0].index + 1}~${g.items[g.items.length - 1].index + 1} 段 · 倍率 ${g.label} ×${g.items.length}`
      : `第 ${first.index + 1} 段 · 倍率 ${g.label}`;
    const matchAny = (v) => g.items.some((it) => {
      const obs = Number(state.hitObserved[it.index]);
      return Number.isFinite(obs) && obs > 0 && Math.abs(v.displayed - obs) <= 20;
    });
    return `<div class="hit-card">
      <div class="hit-title">${title}</div>
      <div class="hit-row"><span>非暴击</span><b>${num(first.normal.displayed)}${matchAny(first.normal) ? ' ✓' : ''}</b><small>${num(first.normal.exact)}</small></div>
      <div class="hit-row"><span>暴击</span><b>${num(first.crit.displayed)}${matchAny(first.crit) ? ' ✓' : ''}</b><small>${num(first.crit.exact)}</small></div>
      ${g.items.map((it) => {
        const obs = Number(state.hitObserved[it.index]);
        const hit = Number.isFinite(obs) && obs > 0 && (Math.abs(it.normal.displayed - obs) <= 20 || Math.abs(it.crit.displayed - obs) <= 20);
        return `<div class="hit-row"><span>实测跳字${g.items.length > 1 ? ` ${it.index + 1}` : ''}</span><input type="number" data-hit-obs="${it.index}" min="0" step="1" placeholder="游戏内实际伤害" value="${state.hitObserved[it.index] ?? ''}" style="max-width:170px;margin-left:0"><small>${hit ? '✓ 命中' : ''}</small></div>`;
      }).join('')}
    </div>`;
  }).join('')
    + (results.length > 1
      ? `<div class="note" style="margin-top:6px">合计：非暴击 ${num(results.reduce((s, x) => s + x.normal.displayed, 0))} ／ 暴击 ${num(results.reduce((s, x) => s + x.crit.displayed, 0))}</div>`
      : '')
    + `<div style="margin:8px 0"><button id="calibrate-btn" class="ghost" type="button">反推真实角色攻击力</button></div>`;

  const z = r.zones;
  $('calibrate-feedback').textContent = state.attackCalibration
    ? `已含实测反推补正 ${state.attackCalibration > 0 ? '+' : ''}${state.attackCalibration}（真实战斗攻击力 ${num(r.stats.combatAttack)}），请导出保存`
    : '';
  $('zones').innerHTML = [
    zoneCard('基础伤害区', num(z.baseDamage.value), [], `战斗攻击 ${num(z.combatAttack.value)} × 倍率 ${pct(z.baseDamage.multiplier)}`),
    zoneCard('增伤区', num(z.damageBonus.value), [...c.generalBonus, ...c.elementalBonus, ...c.sourceBonus]),
    zoneCard('暴击区', num(z.crit.value), [...c.critDamage, ...c.dotCritDamage], z.crit.critical ? `暴击伤害 ${pct(z.crit.critDamage)}` : '非暴击'),
    zoneCard('防御区', num(z.defense.value), [...c.defenseShred, ...c.defenseIgnore],
      `有效防御 ${num(z.defense.effectiveDefense)} / 等级基数 ${num(z.defense.attackerLevelBase)}${z.defense.isMental ? '（心灵伤害无视防御）' : ''}`),
    zoneCard('抗性区', num(z.resistance.value), [...c.resistanceShred, ...c.resistanceIgnore],
      `原始 ${pct(z.resistance.baseResistance)} → 有效 ${pct(z.resistance.effectiveResistance)}`),
    zoneCard('浸染易伤区', num(z.infusion.value), [], z.infusion.fusionEnabled
      ? `有环合 · 环合强度 ${num(z.infusion.fusionStrength)} · C(H)=${num(z.infusion.coefficient)}`
      : '无环合（=1）'),
    zoneCard('最终伤害区', num(z.finalBonus.value), [...c.finalBonus]),
  ].join('');
}

function renderAll() {
  renderCharacter();
  renderTargets();
  renderArc();
  renderSet();
  renderCassetteMain();
  renderAffixTotals();
  renderDriveGrid();
  renderAwakening();
  renderPuka();
  renderFurniture();
  renderMaxBond();
  renderOtherBuffs();
  renderCustomBuffs();
  renderSegments();
  renderResult();
}

function calibrateAttack() {
  const obs = (state.hitObserved || []).map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
  if (!obs.length) { $('calibrate-feedback').textContent = '请先在上方各段填入游戏内实际伤害'; return; }
  const cfg = buildConfig(state);
  const r0 = evaluate(cfg);
  const comps = cfg.skill.components.length ? cfg.skill.components : [{ multiplier: cfg.skill.multiplier }];
  // 每段实测跳字只匹配对应段的 K（暴击/非暴击均可）
  const ksByIndex = comps.map((comp) => [false, true].map((critical) => {
    const r = evaluate({ ...cfg, attackCalibration: 0, skill: { ...cfg.skill, multiplier: comp.multiplier, critical } });
    return r.exact / r.stats.combatAttack;
  }));
  const baseCur = r0.stats.combatAttack - (Number(state.attackCalibration) || 0);
  let best = null;
  for (let a = Math.max(1, baseCur - 4); a <= baseCur + 4; a += 0.005) {
    const hits = (state.hitObserved || []).reduce((s, v, i) => {
      const d = Number(v);
      if (!Number.isFinite(d) || d <= 0 || !ksByIndex[i]) return s;
      return s + (ksByIndex[i].some((k) => Math.floor(a * k + 1e-9) === d) ? 1 : 0);
    }, 0);
    const dist = Math.abs(a - baseCur);
    if (!best || hits > best.hits || (hits === best.hits && dist < best.dist)) best = { a, hits, dist };
  }
  const filled = (state.hitObserved || []).filter((v) => Number(v) > 0).length;
  if (!best || best.hits === 0) {
    $('calibrate-feedback').textContent = `未匹配到跳字（0/${filled}），请核对暴击与技能段是否对应`;
    return;
  }
  const delta = Number((best.a - baseCur).toFixed(2));
  state.attackCalibration = delta;
  renderAffixTotals();
  renderResult();
  $('calibrate-feedback').textContent = `已更新角色真实攻击力：战斗攻击力 ${num(best.a)}，反推补正 ${delta > 0 ? '+' : ''}${delta} 已加入「战斗攻击力」来源，请导出保存（命中 ${best.hits}/${filled} 段）`;
}

function bindEvents() {
  const levelOptions = Array.from({ length: 9 }, (_, i) => ({ id: i * 10, name: i === 0 ? '0（未养成）' : `Lv. ${i * 10}` }));
  fillSelect($('char-level'), levelOptions, 'id', 'name', state.characterLevel);
  fillSelect($('arc-level'), levelOptions, 'id', 'name', state.arcLevel);
  fillSelect($('resonance-level'), [0, 3, 6].map((l) => ({ id: l, name: l === 0 ? '无共鸣' : `${l} 命共鸣` })), 'id', 'name', 0);
  for (const c of SKILL_CATEGORIES) {
    fillSelect($(`level-${c.id}`), Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: `${i + 1} 级` })), 'id', 'name', 10);
  }
  fillSelect($('target-preset'), TARGET_PRESETS, 'id', 'name', state.target.id);
  fillSelect($('arc-select'), ARCS, 'id', 'name', state.arcId);
  fillSelect($('module-set'), MODULE_SETS, 'id', 'name', state.moduleSetId);
  fillSelect($('cassette-main'), CASSETTE_MAIN_STATS, 'id', 'label', state.cassetteMainId);
  fillSelect($('cf-stat'), CUSTOM_STAT_OPTIONS, 'id', 'label');

  $('char-level').onchange = (e) => { state.characterLevel = Number(e.target.value); renderResult(); };
  $('awakening-toggles').addEventListener('change', (e) => {
    const lv = Number(e.target.dataset.awaken);
    if (!lv) return;
    state.awakeningSelected = e.target.checked
      ? [...new Set([...state.awakeningSelected, lv])].sort((a, b) => a - b)
      : state.awakeningSelected.filter((x) => x !== lv);
    renderAwakening(); renderResult();
  });
  $('resonance-toggles').addEventListener('change', (e) => {
    const lv = Number(e.target.dataset.resonance);
    if (!lv) return;
    if (e.target.checked) state.resonanceSelected = lv === 6 ? [3, 6] : [3];
    else state.resonanceSelected = state.resonanceSelected.filter((x) => (lv === 6 ? x < 6 : false));
    renderCharacter(); renderAwakening(); renderSegments(); renderResult();
  });
  $('resonance-level').onchange = (e) => {
    const lv = Number(e.target.value);
    state.resonanceSelected = lv === 6 ? [3, 6] : (lv === 3 ? [3] : []);
    renderCharacter(); renderAwakening(); renderSegments(); renderResult();
  };
  for (const c of SKILL_CATEGORIES) {
    $(`level-${c.id}`).onchange = (e) => { state.skillLevels[c.id] = Number(e.target.value); renderSegments(); renderResult(); };
  }
  $('target-preset').onchange = (e) => {
    const preset = TARGET_PRESETS.find((t) => t.id === e.target.value);
    state.target = { ...preset };
    renderTargets(); renderResult();
  };
  window.addEventListener?.('scroll', () => {
    $('back-to-top').classList.toggle('show', window.scrollY > 400);
  });
  $('back-to-top').onclick = () => window.scrollTo?.({ top: 0, behavior: 'smooth' });

  $('arc-select').onchange = (e) => { state.arcId = e.target.value; renderArc(); renderResult(); };
  $('arc-level').onchange = (e) => { state.arcLevel = Number(e.target.value); renderArc(); renderResult(); };
  $('arc-refinement').oninput = (e) => { state.arcRefinement = Math.max(1, Math.min(5, Number(e.target.value) || 1)); renderArc(); renderResult(); };

  $('module-set').onchange = (e) => {
    state.moduleSetId = e.target.value;
    resetAutoLayout();
    renderSet(); renderDriveGrid(); renderResult();
  };
  $('cassette-main').onchange = (e) => {
    state.cassetteMainId = e.target.value;
    const m = CASSETTE_MAIN_STATS.find((x) => x.id === state.cassetteMainId);
    state.cassetteMainValue = m?.default ?? 0;
    renderCassetteMain(); renderResult();
  };
  $('cassette-main-value').oninput = (e) => { state.cassetteMainValue = Number(e.target.value) || 0; renderResult(); };

  $('affix-totals').addEventListener('change', (e) => {
    if (e.target.dataset.affixTotal !== undefined) {
      state.affixTotals[Number(e.target.dataset.affixTotal)].enabled = e.target.checked;
      renderAffixTotals(); renderResult();
    }
  });
  $('affix-totals').addEventListener('input', (e) => {
    if (e.target.dataset.affixValue !== undefined) {
      state.affixTotals[Number(e.target.dataset.affixValue)].value = Number(e.target.value) || 0;
      renderResult();
    }
  });

  $('drive-refill-btn').onclick = () => { resetAutoLayout(); renderDriveGrid(); renderResult(); };
  $('drive-type-counts').addEventListener('input', (e) => {
    const sid = e.target.dataset.driveShape;
    if (sid !== undefined) {
      state.manualDriveShapes = true;
      state.driveShapes[sid] = Math.max(0, Math.min(10, Number(e.target.value) || 0));
      renderDriveGrid(); renderResult();
    }
  });

  $('mech-hunt').onchange = (e) => { state.hunt = e.target.checked; renderResult(); };
  $('mech-delusion').onchange = (e) => { state.delusion = e.target.checked; renderResult(); };
  $('mech-fusion').onchange = (e) => { state.fusionEnabled = e.target.checked; renderResult(); };
  $('nm-hyperempathy').onchange = (e) => { state.charMechanics.hyperempathy = e.target.checked; renderResult(); };
  const onDarkstar = (e) => {
    const on = e.target.checked;
    state.charMechanics.darkstarTriggered = on;
    state.charMechanics.turbidTriggered = on;
    state.charMechanics.delayOrInfusion = on;
    state.fusionEnabled = on;
    $('set4-toggle').checked = e.target.checked;
    renderResult();
  };
  $('set4-toggle').onchange = onDarkstar;
  $('np-flash').onchange = (e) => { state.charMechanics.flashEnabled = e.target.checked; renderResult(); };
  $('np-flash-stacks').onchange = (e) => { state.charMechanics.flashStacks = Number(e.target.value) || 0; renderResult(); };
  $('ring-triggered').onchange = (e) => { state.ringTriggered = e.target.checked; renderResult(); };
  $('darkstar-accum').oninput = (e) => { state.darkstarAccum = Number(e.target.value) || 0; renderResult(); };
  $('front-attack').oninput = (e) => { state.frontAttack = Number(e.target.value) || 0; renderResult(); };
  $('front-crit').oninput = (e) => { state.frontCrit = Number(e.target.value) || 0; renderResult(); };
  $('front-general').oninput = (e) => { state.frontGeneral = Number(e.target.value) || 0; renderResult(); };
  $('front-mental').oninput = (e) => { state.frontMental = Number(e.target.value) || 0; renderResult(); };
  $('front-flash-stacks').onchange = (e) => { state.frontFlashStacks = Number(e.target.value) || 0; renderResult(); };
  $('nm-phase').onchange = (e) => { state.charMechanics.phase = e.target.value; renderResult(); };
  $('nm-single-target').onchange = (e) => { state.charMechanics.singleTarget = e.target.checked; renderResult(); };
  $('nm-resonance6-active').onchange = (e) => { state.charMechanics.resonance6Active = e.target.checked; renderResult(); };
  for (const [id, key] of [['nm-condensed', 'condensedEmotion'], ['nm-reforged', 'reforgedSelf'], ['nm-resolve', 'renewedResolve']]) {
    $(id).onchange = (e) => { state.charMechanics[key] = Number(e.target.value) || 0; renderResult(); };
  }
  // 用 input 实时记录实测跳字，且不重建 #hit-results：
  // 否则点击「反推真实角色攻击力」时失焦触发重绘会在 click 完成前删掉按钮，导致要点两次
  $('hit-results').addEventListener('input', (e) => {
    const i = e.target.dataset.hitObs;
    if (i === undefined) return;
    state.hitObserved[Number(i)] = e.target.value === '' ? '' : Number(e.target.value);
  });
  $('hit-results').addEventListener('click', (e) => {
    if (e.target.id === 'calibrate-btn') calibrateAttack();
  });
  $('mech-turbid').onchange = (e) => { state.turbidTriggered = e.target.checked; renderResult(); };

  $('segment-select').onchange = (e) => { state.selectedSegmentId = e.target.value; state.hitObserved = []; renderResult(); };
  $('round-mode').onchange = (e) => { state.roundMode = e.target.value; renderResult(); };

  $('custom-list').addEventListener('change', (e) => {
    const i = e.target.dataset.custom;
    if (i !== undefined) { state.customBuffs[Number(i)].enabled = e.target.checked; renderResult(); }
  });

  $('other-buffs').addEventListener('change', (e) => {
    if (e.target.dataset.other !== undefined) {
      state.otherBuffs[Number(e.target.dataset.other)].enabled = e.target.checked;
      renderOtherBuffs(); renderResult();
    } else if (e.target.dataset.otherStat !== undefined) {
      const b = state.otherBuffs[Number(e.target.dataset.otherStat)];
      b.stat = e.target.value;
      renderOtherBuffs(); renderResult();
    }
  });
  $('other-buffs').addEventListener('input', (e) => {
    if (e.target.dataset.otherValue !== undefined) {
      state.otherBuffs[Number(e.target.dataset.otherValue)].value = Number(e.target.value) || 0;
      renderResult();
    }
  });

  $('puka-enabled').onchange = (e) => { state.puka.enabled = e.target.checked; renderPuka(); renderResult(); };
  $('puka-level-chips').addEventListener('click', (e) => {
    const lv = e.target.dataset.pukaLevel;
    if (lv === undefined || !state.puka.enabled) return;
    state.puka.level = Number(lv);
    renderPuka(); renderResult();
  });
  $('max-bond').onchange = (e) => { state.maxBond = e.target.checked; renderResult(); };
  $('furniture-list').addEventListener('change', (e) => {
    if (e.target.dataset.furniture !== undefined) {
      const f = state.furniture[Number(e.target.dataset.furniture)];
      f.enabled = e.target.checked;
      renderFurniture(); renderResult();
    } else if (e.target.dataset.furnitureLevel !== undefined) {
      const f = state.furniture[Number(e.target.dataset.furnitureLevel)];
      f.level = Number(e.target.value);
      f.value = f.perLevel * f.level;
      renderResult();
    }
  });
  $('custom-list').addEventListener('click', (e) => {
    const i = e.target.dataset.customRemove;
    if (i !== undefined) { state.customBuffs.splice(Number(i), 1); renderCustomBuffs(); renderResult(); }
  });

  $('add-custom-btn').onclick = () => $('custom-dialog').showModal();
  $('cf-cancel').onclick = () => $('custom-dialog').close();
  $('custom-form').onsubmit = (e) => {
    e.preventDefault();
    state.customBuffs.push({
      name: $('cf-name').value.trim() || '自定义增益',
      stat: $('cf-stat').value,
      value: Number($('cf-value').value) || 0,
      scope: $('cf-scope').value,
      enabled: true,
    });
    $('cf-name').value = ''; $('cf-value').value = '';
    renderCustomBuffs(); renderResult();
    $('custom-dialog').close();
  };

  // 上次导出位置记忆：FileSystemFileHandle 存入 IndexedDB（按角色分别记忆）
  const handleDb = () => new Promise((resolve) => {
    if (!window.indexedDB) return resolve(null);
    const req = window.indexedDB.open('nte-calc-handles', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  const getSavedHandle = async (key) => {
    const db = await handleDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const req = db.transaction('handles', 'readonly').objectStore('handles').get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
  };
  const saveHandle = async (key, handle) => {
    const db = await handleDb();
    if (!db) return;
    try { db.transaction('handles', 'readwrite').objectStore('handles').put(handle, key); } catch {}
  };
  const exportConfig = async (forceSaveAs) => {
    const { segments, ...exported } = state;
    const text = JSON.stringify({ schemaVersion: 2, character: CHARACTER.name, ...exported }, null, 2);
    const fileName = `${CHARACTER.name}属性.json`;
    const key = `export:${CHARACTER.name}`;
    if (typeof window.showSaveFilePicker === 'function') {
      let handle = forceSaveAs ? null : await getSavedHandle(key);
      if (handle) {
        try {
          const writable = await handle.createWritable();
          await writable.write(text);
          await writable.close();
          return;
        } catch { /* 权限失效或文件已删：重新选位置 */ }
      }
      try {
        handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: [{ description: '角色属性配置', accept: { 'application/json': ['.json'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(text);
        await writable.close();
        await saveHandle(key, handle);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    // 不支持 File System Access API：浏览器下载到默认下载目录，重名由浏览器自动 (1)/(2)
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fileName; a.click();
    URL.revokeObjectURL(url);
  };
  $('export-btn').onclick = () => exportConfig(false);
  $('export-as-btn').onclick = () => exportConfig(true);

  $('import-file').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const { segments: _s, schemaVersion: _v, ...rest } = data;
      Object.assign(state, rest);
      // 兼容旧版导出（仅含 buildConfig 计算结果）
      if (data.character?.level !== undefined) state.characterLevel = Number(data.character.level);
      if (data.arc?.name) state.arcId = ARCS.find((a) => a.name === data.arc.name)?.id || state.arcId;
      if (Array.isArray(data.awakening?.selected)) state.awakeningSelected = [...data.awakening.selected];
      if (data.resonance?.level !== undefined) {
        const lv = Number(data.resonance.level);
        state.resonanceSelected = lv === 6 ? [3, 6] : (lv === 3 ? [3] : []);
      }
      // 兼容旧存档：把旧的「攻击力% + 固定攻击 + 驱动块主词条」换算为属性详情总值，并把 Ⅲ型特化暴伤并入暴击伤害
      if (Array.isArray(state.affixTotals) && state.affixTotals.some((a) => a.stat === 'attackPercent')) {
        const old = state.affixTotals;
        const atkP = old.find((a) => a.stat === 'attackPercent' && a.enabled)?.value || 0;
        const atkF = old.find((a) => a.stat === 'attackFlat' && a.enabled)?.value || 0;
        const drives = state.driveShapes ? resolveDriveLayout(state) : null;
        const driveAtk = drives ? (DRIVE_MAIN_STATS_BY_TYPE[3]?.attackFlat || 0) * (drives.layout?.blocks?.length || 0) : 0;
        const cdOld = old.find((a) => a.stat === 'critDamage' && a.enabled)?.value || 0;
        const type3 = drives?.layout?.type3Count || 0;
        const byStat = Object.fromEntries(old.map((a) => [a.stat, a]));
        state.affixTotals = ALL_AFFIX_STATS.map((a) => {
          const o = byStat[a.stat];
          if (o) return { ...a, enabled: o.enabled, value: o.value };
          return { ...a, enabled: false, value: a.default };
        });
        const atk = state.affixTotals.find((a) => a.stat === 'attackFlat');
        atk.enabled = atkP > 0 || atkF > 0 || driveAtk > 0;
        const baseAtk = characterStatsAtLevel(state.characterLevel).atk + (ARCS.find((a) => a.id === state.arcId)?.baseAttack || 0);
        atk.value = Math.round(baseAtk * atkP / 100 + atkF + driveAtk);
        const cd = state.affixTotals.find((a) => a.stat === 'critDamage');
        cd.value = cdOld + type3 * 16;
      } else {
        state.affixTotals = Array.isArray(state.affixTotals)
          ? ALL_AFFIX_STATS.map((a) => {
            const o = state.affixTotals.find((x) => x.stat === a.stat);
            return o ? { ...a, enabled: Boolean(o.enabled), value: Number(o.value) || 0 } : { ...a, enabled: false, value: a.default };
          })
          : ALL_AFFIX_STATS.map((a) => ({ ...a, enabled: false, value: a.default }));
      }
      state.furniture = Array.isArray(state.furniture) ? state.furniture : ANOMALY_FURNITURE.map((f) => ({ ...f, enabled: false, level: f.defaultLevel, value: f.perLevel * f.defaultLevel }));
      state.otherBuffs = Array.isArray(state.otherBuffs) ? state.otherBuffs : OTHER_BUFF_PRESETS.map((b) => ({ ...b, enabled: false }));
      state.puka = state.puka || { enabled: false, level: 0 };
      state.driveShapes = state.driveShapes || {};
      state.skillLevels = state.skillLevels || { normal: 10, skill: 10, ultimate: 10 };
      renderAll();
      alert('档案导入成功');
    } catch (err) {
      alert(`档案解析失败：${err.message}`);
    }
  };
}

async function init() {
  await initData();
  d = CHARACTER.defaultBuild;
  state = createInitialState();
  const db = SKILL_SEGMENTS;
  state.segments = db.segments;
  state.selectedSegmentId = resolveSkillOptions(state.segments, 10)[0]?.key || null;
  resetAutoLayout();
  bindEvents();
  renderAll();
}

init();
