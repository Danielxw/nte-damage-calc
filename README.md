# 异环伤害计算器（残虹 · 单角色伤害状态评估器）

非官方、纯前端的数值验算工具，用于《异环（Neverness to Everness）》残虹的单角色伤害状态评估。全部数据在浏览器本地计算，不联网、不收集任何个人信息。

## 使用方式

- **在线**：打开本仓库 GitHub Pages 地址（Settings → Pages 开启后为 `https://<用户名>.github.io/<仓库名>/`）。
- **离线**：下载单文件 `残虹伤害计算器.html` 双击打开即可，无需服务器。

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
- 残虹 Lv.80 对大世界 Lv.80 塞润尼缇（防御 1080、咒抗 16%）实测校准：普攻「燎原」一段 `34.1% + 59.2%` 对应非暴击 `1010 / 1753`、暴击 `3253 / 5647`

## 更新数据

只改 `json/*.json`，刷新页面即可生效（无需构建步骤）。若修改 `app.js` 等源码，同步更新根目录的单文件版。

## 免责声明

本工具为非官方玩家项目，数据来自公开游戏资料与社区整理，仅供数值验算与机制研究；如有出入以游戏内实际表现为准。与游戏官方及任何第三方无关。
