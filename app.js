import { evaluate } from './engine.js';
import { buildConfig, awakeningLevel, resonanceLevel, resolveDriveLayout, resolveSkillOptions, effectiveSkillLevel, segmentCategory } from './config.js';
import { solveDriveLayout, ZANKOU_GRID } from './solver.js';
import {
  CHARACTER, ARCS, MODULE_SETS, CASSETTE_MAIN_STATS, ALL_AFFIX_STATS,
  DRIVE_TYPES, DRIVE_SHAPES, DRIVE_GRID_CELLS, DRIVE_TOTAL_STATS, DRIVE_SUB_MAX_GOLD_3,
  DRIVE_MAIN_STATS_BY_TYPE, arcStatsAtLevel, characterStatsAtLevel, AWAKENINGS, RESONANCES, TARGET_PRESETS, CUSTOM_STAT_OPTIONS,
  STAT_LABELS, SKILL_CATEGORIES, OTHER_BUFF_PRESETS,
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
  target: { ...TARGET_PRESETS[0] },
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
  const layout = solveDriveLayout(state.targetSet.requiredShapes || [], state.gridMask);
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
  $('target-note').textContent = `Lv.${t.level} · ${t.note}`
    + ` 当前角色属性「${attr}」${weak ? '命中弱点' : '未命中弱点'} → 基础抗性 ${pct(res)}`;
}

function renderArc() {
  const arc = ARCS.find((a) => a.id === state.arcId) || ARCS[0];
  const resolved = arcStatsAtLevel(arc, state.arcLevel, state.arcRefinement);
  $('arc-level').value = String(state.arcLevel);
  $('arc-note').textContent = `${arc.note} ${resolved.note}`;
  $('arc-effects').innerHTML = resolved.effects
    .map((e) => `<span class="chip arc">${STAT_LABELS[e.stat] || e.stat} ${pct(e.value)} · ${e.note}</span>`)
    .join('') || '<span class="note">无效果</span>';
}

function renderSet() {
  const set = getSet();
  $('set-effects').innerHTML = (set.effects || []).map((e) => `<div class="set-effect-line">${e.note}</div>`).join('')
    || '<div class="note">无套装效果</div>';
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
  const summaryHtml = `已填 <b>${layout.cellsFilled}/${DRIVE_GRID_CELLS}</b> 格`
    + (layout.cellsFilled > DRIVE_GRID_CELLS ? ' <b style="color:var(--warn)">（超出 20 格）</b>' : '')
    + ` · ${getSet().name} 必需样式 <b>${setPieces}/4</b> 件`
    + ` · Ⅲ型驱动 <b>${layout.type3Count}</b> 个 → 残虹特化 <b style="color:var(--ok)">${pct(special.value * layout.type3Count)}</b> 暴击伤害`;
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
  $('awakening-list').innerHTML = '<span class="chip on">被动 · 暮落残阳</span><span class="chip on">被动 · 殷红幻景（环合强度 +100）</span>';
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
  const text = `${bonus.label}（${STAT_LABELS[bonus.stat]} +${(bonus.value * 100).toFixed(0)}%，内置固定）`;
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
  const ch = cfg.character;
  const s = r.stats;
  const c = r.contributions;
  const attr = cfg.character.attributes?.[0] || cfg.character.element;
  const baseCard = `<div class="zone">
    <div class="zname">基础值 · 角色等级 Lv.${ch.level}</div>
    <div class="base-lines">
      <div><span>生命值</span><b>${num(s.finalHp)}</b></div>
      <div class="zsrc">${chips([...c.hpPercent, ...c.hpFlat])}</div>
      <div><span>防御力</span><b>${num(s.finalDef)}</b></div>
      <div class="zsrc">${chips([...c.defPercent, ...c.defFlat])}</div>
    </div>
  </div>`;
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
    statCard(`${attr}属性伤害`, pct(s.elementalBonus), c.elementalBonus),
    statCard('环合强度', num(s.fusionStrength), c.fusionFlat, `环合相关词条 · ${cfg.fusionEnabled ? '有环合' : '未开启环合'}`),
    statCard('倾陷强度', num(s.inclinationStrength), c.inclinationFlat, '倾陷相关词条'),
  ].join('');
  $('level-template-note').textContent = cfg.charTemplateNote;
}

const zoneCard = (name, valueText, contributions = [], note = '') => statCard(name, valueText, contributions, note, false);

function renderResult() {
  const cfg = buildConfig(state);
  const setEffects = getSet().effects || [];
  const show = (id, visible) => { const el = $(id); if (el?.style) el.style.display = visible ? '' : 'none'; };
  $('ring-triggered').checked = Boolean(state.ringTriggered);
  show('mech-fusion-wrap', state.fusionEnabled || setEffects.some((e) => e.condition === 'infusionOrDarkstar' || e.condition === 'delayOrInfusion'));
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
  const modNote = cfg.skill.resonance3Bonus && cfg.resonance.level >= 3
    ? ' · 共鸣 3「猩红盛宴」倍率 ×1.20' : '';
  $('segment-note').textContent = `${cfg.skill.name} · ${cfg.skill.formulaText} · Lv.${cfg.skill.level} 原始倍率 · 共 ${results.length} 段伤害${modNote}`;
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
  fillSelect($('target-preset'), TARGET_PRESETS, 'id', 'name', TARGET_PRESETS[0].id);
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
  $('ring-triggered').onchange = (e) => { state.ringTriggered = e.target.checked; renderResult(); };
  $('hit-results').addEventListener('change', (e) => {
    const i = e.target.dataset.hitObs;
    if (i === undefined) return;
    state.hitObserved[Number(i)] = e.target.value === '' ? '' : Number(e.target.value);
    renderResult();
  });
  $('hit-results').addEventListener('click', (e) => {
    if (e.target.id === 'calibrate-btn') calibrateAttack();
  });
  $('mech-turbid').onchange = (e) => { state.turbidTriggered = e.target.checked; renderResult(); };

  $('segment-select').onchange = (e) => { state.selectedSegmentId = e.target.value; state.hitObserved = []; renderResult(); };
  $('skill-critical').onchange = (e) => { state.critical = e.target.checked; renderResult(); };
  $('skill-observed').oninput = (e) => { state.observed = e.target.value === '' ? null : Number(e.target.value); renderResult(); };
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

  $('export-btn').onclick = () => {
    const { segments, ...exported } = state;
    const blob = new Blob([JSON.stringify({ schemaVersion: 2, ...exported }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'zankou-config.json'; a.click();
    URL.revokeObjectURL(url);
  };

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
