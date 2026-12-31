# 角色伤害计算器

非官方、纯前端的数值验算工具，用于《异环（Neverness to Everness）》的单角色伤害状态评估（当前内置角色数据见 `json/characters.json`）。全部数据在浏览器本地计算，不联网、不收集任何个人信息。

## 使用方式

- **在线（当前可用）**：<https://nte-damage-calc.netlify.app/>（公开、无密码，手机/电脑均可直接打开）。
- **在线（备用，GitHub Pages）**：<https://danielxw.github.io/nte-damage-calc/>（Pages 构建完成后生效）。
- **离线**：下载单文件 `角色伤害计算器.html` 双击打开即可，无需服务器，所有 JSON 已内置。

右上角可「档案导入 / 导出当前配置」，导出的是完整 JSON 状态（含空幕勾选、噗卡特训、家具、命座、自定义增益等），可随时再导入恢复。

## 目录结构

```text
index.html              # 入口（运行时读取 ./json/*.json）
app.js / config.js / engine.js / solver.js / data.js
json/                   # 唯一静态数据源（8 个 JSON）
├─ characters.json      # 角色基础属性、等级模板、觉醒与共鸣
├─ arcs.json            # 弧盘等级与精炼效果
├─ cassettes.json       # 12 套卡带 2/4 件效果与必需样式
├─ affixes.json         # 卡带/驱动块词条与 12 种驱动块样式
├─ monsters.json        # 敌人预设（弱点/抗性/防御/来源/置信度）
├─ furniture.json       # 异象家具战斗三件套
├─ puka.json            # 噗卡特训 0~20 级
└─ skills.json          # 50 段 1~13 级官方技能倍率
```

## 公式与数据来源

- 伤害公式：[NGA 666bj《异环数据机制导论》](https://bbs.nga.cn/read.php?tid=46659382) 与 [yuanaruru 战斗数值](https://yuanaruru.com/nte-wiki/zh-cn/systems/combat/)（两者一致）
- 角色 / 卡带 / 驱动块 / 怪物数值：游戏资料 1.5.4 与社区 Wiki（mysqil、BitTopup、ntegame），12 套卡带文本均已用游戏内截图逐套核对
- 实测校准：Lv.80 对大世界 Lv.80 塞润尼缇（防御 1080、咒抗 16%）普攻一段对应非暴击 `1010 / 1753`、暴击 `3253 / 5647`；Lv.11 血宴入梦时 `130.2%×3+1120.5%` 对应 `13709×3` 与 `117986`

## 更新数据与发布

1. 只改 `json/*.json`；若改了源码则改 `CanhongPrototype/` 下对应文件。
2. 重建两种产物：
   ```powershell
   node CanhongPrototype\build-standalone.mjs   # → 根目录 角色伤害计算器.html（发文件）
   node CanhongPrototype\build-github.mjs       # → dist/（发链接）
   ```
3. 全量校验：`node CanhongPrototype\test.mjs` / `ui-smoke.mjs` / `standalone-smoke.mjs` / `layout-check.mjs`。
4. 同步上线：
   - **Netlify**：项目页 `Drop new files` → 拖入新 `dist/` 内容覆盖（网址 `https://nte-canhong-calc.netlify.app/` 不变）；
   - **GitHub Pages**：仓库 `Add file → Upload files` → 覆盖 `index.html`、`*.js`、`json/` 提交（Pages 网址不变）。
   - 静态托管版运行时读取 `./json/*.json`，刷新即生效；单文件版需重新打开新文件。

## 免责声明

本工具为非官方玩家项目，数据来自公开游戏资料与社区整理，仅供数值验算与机制研究；如有出入以游戏内实际表现为准。与游戏官方及任何第三方无关。
