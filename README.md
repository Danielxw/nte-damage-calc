# 角色伤害计算器

非官方、纯前端的《异环（Neverness to Everness）》单角色伤害状态评估工具。全部计算在浏览器本地完成，不联网、不收集任何个人信息。当前已实装**残虹**与**妮夏**两个角色页，入口页可切换。

## 1. 使用方式

- **在线（主链接，Netlify）**：<https://nte-damage-calc.netlify.app/>（公开、无密码，手机/电脑可直接打开）
- **在线（备用，GitHub Pages）**：<https://danielxw.github.io/nte-damage-calc/>
- **本地多页入口**：双击 `index.html` 显示角色卡片，点卡片进入 `characters/canhong.html` 或 `characters/nitsa.html`。每个角色页在构建时已内联其数据、公共数据与共享运行时（无 ES 模块、无 `fetch`），**双击即可完整运行，无需服务器**；右下角悬浮导航可「← 角色选择 / ↑ 返回顶部」
- **离线单文件**：`角色伤害计算器.html` 内置全部残虹数据与运行时，双击即用
- **默认目标**：所有角色页默认「通用 80 级敌人（大世界）」`generic_80`（防御 1080、全属性 20% 抗性、无弱点、倾陷值上限按 70）；可在「目标预设」下拉切换塞润尼缇、高危 6、通用 90 级敌人、轨外之境
- **角色总览与觉醒立绘**：`assets/characters/<id>-awaken.webp`（原图完整画面，内联进角色页）作为总览**左侧独立展示区**，与右侧数据卡片左右各占一半（`grid-template-columns:minmax(0,1fr) minmax(0,1fr)`、顶部对齐），不被任何卡片遮挡。立绘容器固定 `aspect-ratio:3/2`、`object-fit:contain` 完整显示并镜像，桌面端 `position:sticky` 吸顶；右侧卡片「来源」展开只会撑高右列，不会改变图片高度。总览基础栅格统一为 3 列（竖格最小高 150px，与左侧立绘等高）：妮夏 9 张卡排成 3×3（自动加 `nine` 类）；残虹保持 8 张卡（基础值一张卡内仍是生命值 + 防御力两行），排成 3+3+2，右下角自然留空。`≤1100px` 时残虹恢复 4 列（8 张排 4+4）、妮夏保持 3 列；手机 `≤640px` 两者均为 2 列。`≤1100px` 时单列、立绘置顶（高 `clamp(240px,34vw,400px)`），手机 `≤640px` 时立绘 220px 高、卡片 2 列，绝不隐藏。`layout-check.mjs` 对这些约束均有断言。

右上角「档案导入 / 导出当前配置」读写完整 JSON 状态，导出文件名按角色自动命名「残虹属性.json / 妮夏属性.json」。优先使用 File System Access API：首次导出或点「另存为…」时用系统保存对话框选位置，并把 `FileSystemFileHandle` 按角色存入 IndexedDB；之后点「导出当前配置」直接覆写上次同一文件。不支持该 API 的浏览器退回普通下载，由浏览器处理重名 `(1)/(2)`。

## 2. 目录职责与数据流

```text
D:\Deepseek\异环伤害计算\
├─ README.md                  # 唯一文档：对外说明 + 工作手册
├─ index.html                 # 角色选择入口页（卡片构建时内联）
├─ characters/                # canhong.html / nitsa.html（各自内联完整 bundle 与运行时）
├─ shared/                    # 共享运行时唯一副本（boot.js / nav.js / styles.css / *.js）
├─ assets/characters/         # 卡片头像（canhong.webp / nitsa.webp，由高清原图裁切）
├─ 角色伤害计算器.html         # 残虹单文件离线成品（内置全部 JSON）
├─ dist/                      # 完整多页发布包（上传此目录里的内容到两个静态托管）
├─ profiles/                  # 玩家角色导出存档（schemaVersion:2）
├─ json/                      # 唯一静态数据源（根目录 9 份为权威源）
│  ├─ characters.json arcs.json cassettes.json affixes.json
│  ├─ monsters.json furniture.json puka.json skills.json reactions.json
│  ├─ common/                 # 脚本生成的公共只读引用（6 份）
│  └─ characters/             # index.json（角色清单）+ canhong.json + nitsa.json
└─ CanhongPrototype/          # 唯一源码、构建脚本与测试
   ├─ index.html app.js config.js engine.js solver.js data.js
   ├─ build-pages.mjs / build-nitsa-json.mjs / build-standalone.mjs / build-github.mjs / build-data.mjs
   └─ test.mjs / ui-smoke.mjs / standalone-smoke.mjs / layout-check.mjs / pages-smoke.mjs
```

**单向数据流**：

```text
json/*.json（权威源；妮夏倍率由 build-nitsa-json.mjs 写入官方逐表）
  ├─ build-pages.mjs      → json/common/、json/characters/、index.html、characters/*、shared/*
  ├─ build-standalone.mjs → 角色伤害计算器.html（注入 window.__DSH_EMBEDDED_BUNDLE__）
  └─ build-github.mjs     → dist/（完整多页发布包）
                              ▼
                     data.js initData() → config.js buildConfig(state)
                              → engine.js evaluate(config) → app.js（DOM / 导入导出）
```

计算内核、配置组装、求解器均不依赖 DOM；数值或联动异常先用 `node CanhongPrototype\test.mjs` 复现，不打开浏览器。

## 3. 多角色架构与引用设计

- 采用**每角色一个自包含页面 + 唯一共享源码**：`json/characters/index.json` 是角色清单与引用描述表（`id / name / element / arcType / color / image / page / data / common`），新增角色 = 加一条记录 + 一份角色 JSON + 一条构建配置。
- `build-pages.mjs` 从唯一一份 `CanhongPrototype/*` 与角色 JSON + `json/common/*.json` 生成每个角色页：内联 bundle 与运行时，因此 `file://` 双击也能完整渲染所有下拉框；目录里的 `shared/` 保留唯一源码副本供引用与维护。
- 卡片图片走 `image` 字段 → `assets/characters/<id>.webp`（透明背景、方形裁切），颜色走 `color` 字段；入口页卡片构建时内联，双击 `file://` 也能直接点进对应角色页。

**经验**：静态站点做多角色，自包含角色页 + 共享源码比单页内切换更干净（URL 独立、可直接分享、缓存互不干扰、逻辑不重复）；根目录 `json/*.json` 保持权威源，`common/` 与 `characters/` 由脚本生成，避免手工漂移。

**当前抽象程度**：通用机制规则已由角色 JSON 的 `mechanicsRules` 驱动（按觉醒/共鸣/资源层/技能条件向乘区贡献属性），妮夏的闪将、黯星、将军、共鸣 3/6、双属性均用该机制实现；残虹的部分专属机制（狩/惑/蓄焰/灭、Ⅲ型特化、5×5 网格）仍在引擎与界面中，尚待进一步数据驱动化。

### 新增角色步骤

1. **角色数据**：按现有结构准备 `json/characters/<id>.json`（`characters` 基础属性/等级模板/觉醒/共鸣、`arcs` 弧盘、`skills` 技能段与倍率、`verification` 来源与待核对项）。妮夏的倍率由 `CanhongPrototype/build-nitsa-json.mjs` 从 ntestation 官方逐表生成，可作为模板。
2. **入口卡片与引用**：在 `CanhongPrototype/build-pages.mjs` 的 `index` 数组加一条记录（`id / name / element / arcType / color / image / page / data / common`）；脚本会自动生成 `json/characters/index.json`、`index.html` 的角色卡片和 `characters/<id>.html`。`color` 为该角色名字/kicker 的主题色（残虹 `#e45786`，妮夏 `rgb(51, 102, 204)`）。
3. **图片**：`assets/characters/<id>.webp` 为入口卡片方形头像（透明背景、上半身裁切）；可选 `assets/characters/<id>-awaken.webp` 为角色页总览的觉醒立绘（构建时内联进角色页，建议保留完整原图）。`pages-smoke.mjs` 会校验卡片图片存在。
4. **机制适配**：通用机制写进该角色 JSON 的 `mechanicsRules`；若新角色有引擎尚未实现的专属机制，需在 `CanhongPrototype/engine.js / config.js / app.js` 中扩展并在 `test.mjs` 加回归断言。
5. **重建与校验**：`node CanhongPrototype\build-nitsa-json.mjs`（若用了生成脚本）→ `build-pages.mjs` → `build-standalone.mjs` → `build-github.mjs`，再跑全套测试（`test.mjs / ui-smoke.mjs / standalone-smoke.mjs / layout-check.mjs / pages-smoke.mjs`）。

## 4. 数据与公式口径（来源指针）

| 内容 | 权威来源 |
|---|---|
| 残虹基础属性 / 技能倍率 / 觉醒共鸣 | [yuanaruru 残虹](https://yuanaruru.com/nte-wiki/zh-cn/characters/zankou.md)（游戏资料 1.5.4）、[mysqil 残虹](https://wiki.mysqil.com/characters/canhong)、[BitTopup](https://wiki.bittopup.com/zh-CN/nte/characters/1036) |
| 妮夏技能逐级倍率（Lv.1~11，零推算） | [ntestation 微件原始数组](https://www.ntestation.com/api.php?action=query&titles=%E5%BE%AE%E4%BB%B6%3ASliderTable%2F%E5%A6%AE%E5%A4%8F%2F%E6%99%AE%E9%80%9A%E6%94%BB%E5%87%BB%7C%E5%8F%98%E8%BD%A8%E6%8A%80%E8%83%BD%7C%E6%9E%81%E8%BD%A8%E7%BB%88%E7%BB%93%7C%E6%8F%B4%E6%8A%A4%E6%8A%80&prop=revisions&rvprop=content&format=json)（GA_Nitsa_Melee / Skill / UltraSkill / QTE） |
| 妮夏属性 / 觉醒共鸣 / 弧盘与替代 | [ntestation 妮夏](https://www.ntestation.com/%E5%A6%AE%E5%A4%8F)、[everness 妮夏](https://everness.info/zh-Hans/espers/1078)、[Prydwen](https://www.prydwen.gg/neverness-to-everness/characters/nitsa)、[Game8](https://game8.co/games/Neverness-to-Everness/archives/653563)、[NTE Akademiya](https://nte.akademiya.app/en/characters/1078) |
| 弧盘等级与精炼（残虹专武） | [mysqil 噬心诡刃](https://wiki.mysqil.com/weapons/shixin-guiren)、[BitTopup](https://wiki.bittopup.com/zh-CN/nte/weapons/fork_DemonBlade) |
| 妮夏替代弧盘 | [海特洛的安宁 · Icy Veins](https://www.icy-veins.com/neverness-to-everness/weapons/hethereaus-keeper)、[GameWith](https://gamewith.net/nte/74447)；[引爆全场 · Mobalytics](https://mobalytics.gg/neverness-to-everness/weapons)、[GameWith AI](https://gamewith.ai/nte/en/arc/blow-up-the-crowd) |
| 12 套卡带 2/4 件文本与必需样式 | **游戏内实拍截图逐套确认**；结构对照 [suits.json](https://github.com/Tsukimisaka/NTE-Cassette-Tuner/blob/main/suits.json)、[mysqil 卡带](https://wiki.mysqil.com/cassettes) |
| 卡带/驱动块金色满级数值与 12 样式 | [NTE-Cassette-Tuner `data_loader.py`](https://github.com/Tsukimisaka/NTE-Cassette-Tuner/blob/main/data_loader.py)、[mysqil 驱动块图鉴](https://wiki.mysqil.com/drivers/) |
| 噗卡特训 0~20 级 / 异象家具 | 用户游戏内截图；家具对照 [mysqil 异象家具](https://wiki.mysqil.com/guides/house-or-car/) |
| 怪物防御 / 弱点 / 抗性 / 倾陷上限 | 游戏资料 1.5.4 [Boss_07_BP.json](https://static.nanoka.cc/nte/1.5.4/zh/monster/Boss_07_BP.json)、[yuanaruru 战斗数值](https://yuanaruru.com/nte-wiki/zh-cn/systems/combat/) |
| 伤害公式 / 异能环合 | [NGA 666bj《异环数据机制导论》](https://bbs.nga.cn/read.php?tid=46659382) 与 [yuanaruru 战斗数值](https://yuanaruru.com/nte-wiki/zh-cn/systems/combat/)、[异能环合](https://yuanaruru.com/nte-wiki/zh-cn/systems/esper-cycles/) |
| 角色高清立绘 / 觉醒原画 | [异环信息站 ntestation.com](https://www.ntestation.com/%E9%A6%96%E9%A1%B5)（卡片头像由此裁切） |

**核心公式**：`伤害 = 倍率×战斗攻击 × 增伤区 × 暴击区 × 防御区 × 抗性区 × 浸染易伤区（仅目标处于浸染时）× 最终伤害区`；战斗攻击 `= (角色基础 + 弧盘基础)×(1+非面板攻击%) + 空幕攻击力 + 非面板固定攻击 + 反推补正`；防御区 `(600+6×角色等级)/(敌人有效防御+600+6×角色等级)`，心灵伤害防御区恒为 1；抗性区三段式 `R = 基础 − 无视 − 削减`，`R>0.6 → 1/(6.25R−1.25)`、`0≤R≤0.6 → 1−R`、`R<0 → 1−R/(1−R)`；显示向下取整，计算保留小数。

**关键口径**：
- **弱点判定**：伤害属性取自每段技能的 `attribute`，与 `monsters.json` 的 `weakness` 自动比对，命中取 16%（弱点抗），否则 20%；心灵伤害按非弱点抗性判定。
- **按属性拆分增伤区**：`elementalBonus` 咒、`psycheBonus` 魂、`cosmosBonus` 光、`natureBonus` 灵、`chaosBonus` 暗、`animaBonus` 相、`mentalBonus` 心灵，`generalBonus` 通用；每段按各自属性取对应键 + 通用。
- **满级好感（羁遇之心，按角色不同）**：[异环信息站「羁遇」全角色表](https://www.ntestation.com/%E7%BE%81%E9%81%87) —— 残虹 **暴击率 +4%**，妮夏 **暴击伤害 +8%**；由各角色 JSON 的 `maxBondBonus` 驱动。
- **妮夏基础值**：Lv.80 角色白字 `15,756 / 652 / 897`，弧盘 e8=Q# 基础攻击 570 → **角色+弧盘基础攻击合计 1,222**（游戏内实测；NTE Akademiya 652/15756/897 正确，Prydwen/yuanaruru 的 676 错误）。`levelTable.tiers` 记录 0~80 每 10 级档，仅 Lv.80 有数，其余 `null`（不推定）。
- **替代弧盘**：专武 `e8=Q#` 之外提供「海特洛的安宁」「引爆全场」，静态计入基础攻击/副词条与无条件攻击/魂伤档，条件叠层与召唤物在效果说明与来源链接中注明未计入静态乘区。
- **实测反推精确攻击力**：游戏只显示整数攻击力；逐段填「实测跳字」后点「反推真实角色攻击力」，按乘区反解补正值并作为「反推补正」写进战斗攻击力来源，随档案保存。

### 计算规则（防重复计入）

1. **空幕「属性详情」是空幕的最终汇总**：8 项（生命值、攻击力、防御力、暴击率、暴击伤害、环合强度、倾陷强度、通用伤害增强）已包含卡带主/副词条、驱动块主/副词条与角色驱动特化（残虹每Ⅲ型 +16% 暴伤、妮夏每Ⅱ型 +7.5% 攻击力）。
2. **同名主词条不重复加**：主词条若为「生命值%、攻击力%、防御力%、暴击率、暴击伤害、环合强度、倾陷强度」7 项之一，已体现在空幕详情中，引擎过滤（`config.js` 的 `IN_DETAIL_MAIN_IDS`）。
3. **其余主词条一律单独加**：只要不是上述 7 项，无论属性伤害、治疗加成还是其他主词条，都不在空幕详情里，一律单独计入对应乘区。
4. **战斗条件效果与空幕外来源单独加**：卡带 2/4 件效果标记为 `group==='combat'`；弧盘、噗卡特训、家具、满级好感、共鸣 6、自定义增益、反推补正均独立计入。
5. **条件效果用 `conditionValue` 表达「提升至」**：恶魔之血·诅咒 4 件基础 +18%、满足黯星/浸染时替换为 +36%（不是两条 +18% 叠加），来源显示单条「空幕提升（条件）36%」。迪亚波罗斯 4 件降暗抗 12% 按 NGA 抗性区公式计算。

以上规则只记在文档与引擎注释中，不显示在网页说明区。

### 倾陷与环合反应伤害（`json/reactions.json`）

- 官方 16 档基础伤害表（档位 `floor((角色等级−1)/5)`）：创生花 80→9,000、浊燃每秒 20→2,700、黯星 400→45,000；倾陷等级基础值 1→91、80→3,603（非锚点线性插值）。来源：[yuanaruru 战斗数值](https://yuanaruru.com/nte-wiki/zh-cn/systems/combat/)、[异能环合](https://yuanaruru.com/nte-wiki/zh-cn/systems/esper-cycles/)、[NTE-Drive-Calc 官方表覆盖](https://github.com/ternary-chen/NTE-Drive-Calc/blob/main/docs/reference/damage/coverage.md)、[NGA 666bj](https://bbs.nga.cn/read.php?tid=46659382)。
- **倾陷伤害（单角色份额）** = `等级基础值 × (1 + 倾陷强度/300 + 倾陷伤害加成) × (敌人倾陷值上限/3) × 防御区 × 抗性区`，无暴击区/增伤区/攻击力；上限取目标预设的 `unbalMax`（通用 80 级与塞润尼缇均为 70）。残虹 5 觉「花开见血」由 `unbalanceAwakeningBonus` 驱动，勾选自动 +300% 倾陷伤害。
- **反应伤害**（均不吃增伤区与攻击力）：创生花 `基础×(1+H/600)×防御区×抗性区`；浊燃 `基础×(1+H/600)×暴击期望(固定50%)×防御区×抗性区`；黯星 `基础×(1+H/600)×心灵抗性区`（无防御区/暴击区）；覆纹追加 `该次命中×(20%+24%H/(H+180))`；浸染易伤 `×(1+20%+24%H/(H+180))`（**仅魂+相环合的浸染状态**，黯星/浊燃/覆纹均不触发）。
- 网页右下角反应卡片：残虹（咒）为「倾陷 / 浊燃 / 覆纹」，妮夏（魂）为「倾陷 / ①黯星反应 / ②闪将·黯星追加 / ③闪将 600% 追击 / 浸染易伤区」。一次环合结算顺序：闪将 4 段 600% → 第 1 次黯星爆炸 → 累计伤害 12% 追加 → 妮夏重挂第 2 次黯星 → 第 2 次黯星爆炸（不再追加）。「目标处于浸染」控件仅妮夏页显示。

### 命座与机制实现

**残虹**：1 觉「狩/惑」切 1 觉数值（+40% 增伤 / DOT 暴伤 +50%）；2/4 觉「触发环合 · 积累蓄焰」→ 焚天烬灭舞 / 血宴入梦时 +150% 最终伤害；3 觉生存向；5 觉自动 +300% 倾陷；6 觉「强化离魂错」最后一段按 DOT 层数 ×12%（默认 20 层 +240%）；共鸣 3 技能等级 +1 且两招 ×1.20；共鸣 6 攻击力 +40%。

**妮夏**（全部按官方逐表，零推算）：
- 共鸣 3：三大技能分类覆盖全部倍率段 → 全技能 Lv.11；「心渊的囚兽」基础与两条额外倍率均 **×1.40**；进入战斗获得 3 层「重塑的自我」+ 3 层「焕然的决心」（各上限 5 层）。
- 共鸣 6：释放「诱发恐惧」/「最后的拼图」+1 层焕然决心；队友释放援护技/极轨终结 +1 层重塑；释放「心渊的囚兽」时每层暴伤 +10%、至多 5 层 = **+50%，持续 30 秒且全技能共享**（由「战斗状态」的「已释放心渊的囚兽」开关控制）。
- 1 觉：战斗开始 100 逸散思绪；「将军后」阶段降心灵抗 4%/层（25 秒，至多 3 层）、「心灵的破绽后」阶段降魂抗 4%/层。
- 2 觉：暴击率 +12%。
- 3 觉：「将军」/「心灵的破绽」每层凝实情感额外伤害倍率 **×1.5**；仅命中 1 个目标时独立追加 1 段「提升后当前凝实情感倍率 ×36%」（「战斗状态」勾选）。
- 4 觉：获得重塑/决心时伤害 +4%/层，至多 5 层 = +20%。
- 5 觉：消耗凝实情感后防御力 +10%/层（至多 3 层，生存向）；抗打断/回血仅说明。
- 6 觉 + 双将：进入超共感 +20% 攻击力 + 双将 +7.5% 攻击力（由「超共感状态」开关控制）。
- 「将军」：招式开始时按凝实情感层数获得 1 层攻击 **+7.5%**、2 层暴伤 **+10%**、3 层心灵伤 **+12%**（20 秒），结束后消耗全部凝实情感并获得等量焕然决心；每层凝实情感额外心灵伤害 Lv.11 **462.98%** × 层数。
- 「心渊的囚兽」（Lv.11 官方）：基础 `73.4%×6+441.1%`；重塑每层额外魂伤 **599.1%**、每层无视魂抗 4%；焕然每层额外心灵伤 **432.84%**、每层无视心灵抗 4%。

## 5. 校验基线（默认目标 `generic_80`，20% 抗性）

- 残虹 Lv.11 血宴入梦时 `130.2%×3+1120.5%` ×共鸣3 `1.20`（战斗攻击 3039.05）→ `13057×3` 与 **112368**；强化焚天烬灭舞 Lv.11 → 暴击 **35460**、非暴击 **25968**。
- 妮夏「将军」6 个实测跳字（对 20% 心灵抗目标、将军 1 层攻击 +7.5%）：`6075 / 2943 / 297 / 978 / 6543 / 139800` 逐值零误差。
- 妮夏总环合强度 19：黯星反应 `45000×(1+19/600)×0.80 = 37140`；闪将 12% 追加 `82015×12%=9841`、`155877×12%=18705`。
- 妮夏六觉 + 共鸣 3/6 + 5/5 层 + 全增益（含共鸣 6 全技能 +50% 暴伤、无浸染）：大招三段非暴击 **367,818**、暴击 **1,394,034**（基础 141,064 + 重塑 479,364 + 焕然 773,606）。

## 6. 构建、校验与发布

```powershell
cd "D:\Deepseek\异环伤害计算"
node CanhongPrototype\build-nitsa-json.mjs   # → json/characters/nitsa.json（官方微件逐表）
node CanhongPrototype\build-pages.mjs        # → 角色选择页 + 角色页 + shared/ + json/common,characters/
node CanhongPrototype\build-standalone.mjs   # → 根目录 角色伤害计算器.html（发文件）
node CanhongPrototype\build-github.mjs       # → dist/ 完整多页发布包（发链接）
node CanhongPrototype\build-data.mjs         # 校验 JSON 并同步 skills.json
node CanhongPrototype\test.mjs               # 公式 / JSON 一致性 / 实测跳字回归
node CanhongPrototype\ui-smoke.mjs           # DOM 桩：整轮渲染完整性
node CanhongPrototype\standalone-smoke.mjs   # 单文件 HTML 无服务冒烟
node CanhongPrototype\layout-check.mjs       # 选项框与总览竖格溢出核算
node CanhongPrototype\pages-smoke.mjs        # 多页入口、引用表、角色页校验
```

**维护纪律**：静态数值进 `json/`（妮夏倍率改 `build-nitsa-json.mjs` 官方表映射），不确定标「推定」，拿到游戏实拍改「确认」；卡带 2/4 件文本以游戏内截图为准；每次改数据/源码跑全套校验后再同步上线。

**上线**：`dist/` 是完整多页发布包（入口页 + 残虹/妮夏角色页 + 共享运行时 + 数据 + 头像 + 离线单文件）。两个平台都只需把 `dist/` **里的内容**（不是 `dist` 文件夹本身）拖进去覆盖：
- **Netlify**：项目页 `Drop new files` → 拖入 `dist/` 全部内容覆盖；网址 `https://nte-damage-calc.netlify.app/`（若站点名仍是 `nte-canhong-calc.netlify.app`，需在 `Site configuration → Name and address → Change site name` 改名）
- **GitHub Pages**：仓库 `Add file → Upload files` → 拖入 `dist/` 全部内容覆盖提交；网址 `https://danielxw.github.io/nte-damage-calc/`

## 免责声明

本工具为非官方玩家项目，数据来自公开游戏资料与社区整理，仅供数值验算与机制研究；如有出入以游戏内实际表现为准。与游戏官方及任何第三方无关。
