# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.7.0] - 2026-12-29

### Added

- **插件页设置里的同一份人设面板。** 通过官方 `plugins.bundle.config` 槽位（以包名
  `dsh-persona-switcher` 为 key）注册，插件详情页「设置」标签在组件列表之前直接渲染与设置页
  相同的「常规 / 角色库」面板；面板在插件页隐藏重复的标题头，保留「常规」标签下的 Star 页脚。
- **入口展示位置。** 新增 Host Config 的 volatile 字段 `entryLocation`
  （`both` | `settings` | `plugins`，默认 `both`）：两边显示 / 仅设置页 / 仅插件页，改完立即生效
  并写入插件配置（跨浏览器共享）。控件独立成卡片，固定放在设置页与插件页的最上方；插件页的
  `plugins.bundle.config` 注册始终保留，选「仅设置页」只隐藏面板正文，卡片仍在顶部可随时改回。
  关掉设置页入口时撤掉 `settings.section`（含导航图标）注册，不会出现两边都关掉；
  写失败会保留已接受的值并提示错误。

### Compatibility

- 依赖 DSH `>=0.4.0-rc.1` 的 `plugins.bundle.config` 槽位。旧 profile 未写 `entryLocation`
  时默认两边显示。选「仅设置页」时，DSH 对组件行的官方认领规则仍可能让该行打开同一面板。

### Fixed

- **默认角色保存等待真实写入并反馈失败。** `SettingsFormModel.save()` 改为返回 `{ ok, error }`，
  宿主拒绝或抛错时保留列表并显示原因，「保存中」期间禁用保存按钮。
- **输入框角色弹层恢复 portal 到 `document.body`。** 有内容的会话里 `.composerSeat` 的
  `will-change: transform` 会成为 fixed 包含块，portal 后弹层重新锚定到触发按钮。
- **「仅插件页」模式下的「添加人设」改为打开插件详情页。** 通过
  `pluginNavigation.openBundle('dsh-persona-switcher')` 进入角色库，并同步更新中英文提示。
- **设置页与插件页共存时 DOM id 按实例隔离。** tab、tabpanel 与滑块 id 改用 `useId()` 前缀，
  方向键焦点改为本实例 ref 聚焦。
- **吉祥物位置钳制按缩放后的视觉尺寸计算。** `getBoundingClientRect()` 替代忽略 transform 的
  `offsetWidth/offsetHeight`，0.5× 与 2.5× 下边界正确。
- **吉祥物区分 HTTP 失败与「当前无角色」。** 非 2xx 不再折叠成成功空答案，读取失败时保留现有
  立绘/角色表并进入退避。
- **`/role none` 的提示段在 agent 重建后重新安装。** `noneBindings` 记录所属 prompt 作用域，
  陈旧条目释放后在新作用域重装。
- **图片映射的上传、清除、孤儿回收与重载纳入同一串行队列。** 原子写入成功后才提交内存表，
  并发上传与 `GET /roles` 重载不再互相覆盖丢条目。
- **编辑角色写回真实来源文件；重复 id 删除全部同 id 来源。** 不同目录名/平铺文件的角色不再
  派生重复目录，`createOnly` 会拒绝已由其它文件声明的 id，`DELETE` 按扫描来源删除。
- **`session-state.remove()` 先刷新磁盘再保存。** 不再用陈旧内存表覆盖其它实例或手工写入。
- **角色库顶部展示服务端扫描 `warnings`。** 以可折叠摘要渲染重复 id、不可读文件等提醒。

### Removed

- 清理残留 CSS（`.ps-btn--toolbar`、`.ps-form`）、无效保存分支、未消费的
  `available/dirty/invalid` 状态与 6 个未使用的字典键。

### Tests

- 新增 `scripts/verify-entry-location.mjs`（Host 枚举 / 默认值 / volatile、客户端三种取值切换、
  拒绝写入、非法值回退、两挂载面渲染与卸载清理），并纳入 `npm test` 与 `prepublishOnly`。
- 新增 `scripts/verify-role-sources.mjs` 与 `scripts/verify-form-save.mjs`，并扩展
  host-binding、session-state、mascot-client、entry-location 与 Playwright 浏览器测试，
  覆盖角色写回/重复 id 删除、保存失败 UI、弹层定位、实例 id 隔离与三入口导航。

## [0.6.0] - 2026-12-27

### Compatibility

- **适配 DSH 0.4.0-rc.1 的父子会话形状。** 委派深度改为同时读取
  `session.header.delegationDepth` 与 `options.subagentDepth` 并取最大值；
  `markBlank` 改从 `session.header` 识别 `parentSession`、`delegationDepth` 与
  `origin: 'subagent'`。原先所有 0.4 子代理都会被当成根会话，可能被套上默认角色或
  “无人设”提示；`session/created` 也可能把带血缘的会话误记为空白。
- **支持范围收紧为 `engines.dsh: >=0.4.0-rc.1 <0.5.0-0`**，可选 `dsh-tools` peer
  同步收紧到同一范围；不再声明支持 0.2.x / 0.3.x；
  Client 开发依赖对齐到 `0.4.0-rc.1`（测试用 `cordis` 对齐到 `4.3.0`）。

### Changed

- **设置页不再依赖宿主 UI primitives 模块。** 新增 `src/client/ui-controls.jsx`
  与 `src/client/form-model.js`，在插件自己的命名空间下提供原有 Button / Switch
  和同语义的 staged form model；`publish()` 改为插件自己的公开方法，不再调用宿主
  的私有实现。外观与交互保持原样。
- **遵循 slot-only UI 规范。** 吉祥物改为 `shell.overlay` 槽位组件，不再自建 React
  root 或向 `<body>` 追加节点；输入框角色菜单改为组件内渲染，不再 portal 到
  `document.body`；样式由对应组件持有并随组件卸载。

### Fixed

- 单会话人设 section 注册改为 `agent.ctx.effect` 拥有，并在插件卸载时一并清理，
  热重载/禁用后不再残留旧人设。
- `exposeTool` 开关写入返回 `false` 时保留宿主已接受的值并显示失败，不再静默当作成功。

### Removed

- 移除对 DSH 0.2 / 0.3 旧形状的兼容分支：`agent.depth`、顶层
  `session.parentSession`、`slots.entries` 回退、无 `settings.section.icon` 宿主的异常兜底、
  `/session` 缺少 `liveRoleId` 时的 `roleId` 回退，以及无 `/revision` 端点的慢速轮询回退。
  测试夹具同步改用 0.4 的 header / `liveRoleId` / counter 形状，并删除只测旧宿主的回归。
- 删除已无调用方的 `scripts/simulate-primitives.mjs`、输入框 fixture 的旧 primitives 注入
  与模拟器中的旧 React root 替身；移除不再被导入的 `dsh-client-ui-primitives`、
  `dsh-client-locale`、`dsh-client-ui-settings` 与 `clsx` 开发依赖。
- 保留升级保护：已持久化的 `sessions.json`、角色目录、配置键、旧空白标记与默认角色
  对账逻辑不变，旧版本写下的用户数据仍可读取和迁移。

## [0.5.0] - 2026-12-13

### Changed

- **`role_probe` 的「registered commands」改读公开发现接口，不再碰私有成员。** 该行原来用
  `ctx.commands.view(agent).keys()`；`view()` 在 0.3.x 是 TS `private`
  （`interaction/commands/src/index.ts:470`），`list()` 才是带 `@Remote` 的公开面。两者在 0.3.0-rc.1 里同源
  ——`list()` 本身就是 `view()` 的 descriptor 投影（同文件 `:315-319`），而注册时 Map 的键与 descriptor 的
  `name` 同源（`:212`、`:289`），所以输出集合恒等，只换了取值方式。这一处是 `role_probe` 唯一的私有依赖，
  而该行不在 `try/catch` 内：私有面若被删，挂掉的是整个诊断工具。保留 `.sort()` 是防御性的——`list()` 的
  排序口径若变，输出也不漂。

### Compatibility

- **`engines.dsh` 补上 0.4 上限。** 原声明 `>=0.2.0-rc.1 || >=0.2.1-rc.1 || >=0.2.2-rc.1` 是三个互相包含的
  从句，并集等于最松的那一条，即实际无上限、且声称支持 0.2.0 那一代。改为 `>=0.2.0-rc.1 <0.4.0-0`：0.4.0
  及其预发布会被拒载（安装与激活都校验 `engines.dsh`），避免未经评估的新版本静默加载；0.3.x 全系列照常
  通过。已在 DSH 0.3.0-rc.1 上验证：`role_probe` 正常输出命令名数组
  （`["compact","export","feedback","find-plugin","goal","permission","plan","role"]`）。
- **`engines.node` 对齐 DSH 0.3.0-rc.1 的运行时要求**：`^22.19.0 || >=24.0.0` → `^24.22.3 || >=26.13.1`
  （内置 undici 含 2026-11 安全修复）。原范围比宿主宽松，永远拦不住，但宣称支持 Node 22 并不成立。

### Build

- 重建 `lib/client.js`：设置页显示的版本号由构建期 `__PS_VERSION__` 注入
  （`scripts/build-client.mjs:67`），随 `package.json` 升到 0.5.0，界面上的 `v0.4.9` 因此同步。

## [0.4.9] - 2026-11-28

### Fixed

- **"这个会话是空的吗"不再拿记录条数或文件大小猜，而是看记录类型。** 两处老判据在这版里一起废掉：
  - `isPristineSession(session.seq <= 1)`：`seq` 是**记录条数**，而一个会话创建时就写 4 条
    （`session` + `permission/preset` + `sandbox/mode` + `approval/policy`），所以这个判据在任何真实
    会话上恒为假——`session/created` 那条"标记空会话"的路径实际上从未生效，全靠 `GET /session`
    的顺带回写补位（一次轮询之后才补上）。现在 `markBlank`、`restoreRole`、`resettleBlankAgents`
    三处都改成问日志内容，测试夹具也跟着改成写真实的四条创建记录（此前夹具写的是 `seq: 1` + 不落盘，
    锁住的是一个在真机上不会出现的形状）。
  - 日志探测的 `> 64 KiB ⇒ 有对话` 短路：空会话里跑过几百条 `/role`（每次两条记录）就能越过任何
    这类阈值，于是被判成"有对话"，默认角色永远到不了它。现在逐帧走到**命中第一条对话记录就收手**，
    所以大日志该便宜的仍然便宜（会话一旦说过话，第一条对话记录必在前几帧），而"只有命令记录的空会话"
    会被正确判空。
- **`/role none` 的空会话不再被默认角色回答。** `GET /session` 对"空会话"一律回答默认角色，连
  显式退订的会话也算在内——`/role none` 说的是"这里不要角色"，默认角色没资格替它发言。现在空会话
  分支多一道 `NO_ROLE` 围栏。
- **会话日志是多帧 zstd，只解第一帧等于把有对话的会话读成空会话——界面上的人格胶囊与立绘因此一直停在
  默认角色。** `lib/session-blank.js` 用 `zstdDecompressSync(file)` 判断"这段日志里是不是只有那一条
  `session` 头记录"，而 DSH 的 `session.v4.jsonl.zstd` 是**每次写入追加一个 zstd 帧**：单次解码在
  第一帧末尾就停，无论用同步 API 还是 `createZstdDecompress()` 流式解码都一样。于是 64 KiB 以下
  的会话全部被判定为"空"，`GET /session` 随即用 `fallbackRoleId` 回答界面——`/role` 明明已经生效
  （系统提示词换成了新角色），胶囊和立绘却还显示默认角色。本机实测 207 个会话日志**全部**是多帧，
  其中 72 个在 64 KiB 以下、实际有 4~40 条记录，全都被误判成空。
  现在逐帧切分（按帧魔数 `28 b5 2f fd`）解码并在数到第二条记录时收手；切分失败时退回整文件单帧
  解码，解不出来则回答"不知道"（保持现有角色，绝不当作空）。
- **空会话里显式选的角色被当成"继承来的"，说完第一句话就被默认角色顶掉。** `sessions.json` 的记忆
  新增 `chosen: true` 标记，只由显式操作写入：`/role <id>` → `state.set(id, role, { chosen: true })`、
  `/role none` → `state.set(id, NO_ROLE, { chosen: true })`。四处认它：
  - `GET /session`：`blank = !chosen && (marked || 日志为空)`，自动回写 `blank` 的条件也加 `!chosen`；
  - `restoreRole`：`pristine = !chosen && (...) && !optedOut`，第一个模型步不再重置选择；
  - `markBlank`（`session/created`）：已 `chosen` 的条目不再被追加 `blank`；
  - `resettleBlankAgents`：改了默认角色也不会去动显式选过的空会话。

  配套：`switchTo` 增加 `{ chosen }` 选项，恢复路径应用"配置的默认角色"时传 `false`——那是继承，
  必须仍能被下一次默认值替换，否则 0.4.7 修好的"改默认值后空会话立刻跟上"会退回去。
- 测试：`verify-blank-default` 增加"多帧日志读到最后一帧"与"第一个消息之前选的角色活过第一句话"
  两个用例（测试夹具原先一律用 `zstdCompressSync` 写单帧，所以从来没有复现过真实日志的形状）；
  `verify-session-state` 增加 `chosen` 的落盘、重启、与 `blank` 互斥的用例。
- **"空会话"的判据原本数的是记录条数，而真实创建会话会写 4 条记录**（`session`、`permission/preset`、
  `sandbox/mode`、`approval/policy`）。于是每个"点开过一次但没说话"的会话都被判成"有对话"，去读它
  记忆里那条**创建当天的默认角色**——在设置页改完默认角色，回到工作区那个空会话，它还是旧角色。
  判据改成"日志里有没有对话记录"（`user/` `assistant/` `turn/` `step/` `tool/` `request/`
  `session/title`），创建记录不算。本机实测：37 个空会话里 24 个还钉着旧角色（`amiya`），
  修复后全部与真值一致（236 条记忆逐条比对，0 处不一致）。
- **改默认角色时，把所有空会话的记忆一起改写。** 工作区只会保留一个"新会话"，再次点"新会话"是复用
  它而不是新建，所以设置改完之后，这个会话往往既没有 agent、也没有人再碰它，`/session` 之外的路径
  永远不会看它第二眼。现在 `defaultRole` 一变就扫描整份记忆：带 `blank` 标记的直接改，没标记的先用
  日志证明它确实没说过话再改。**空会话里显式选过的角色（`chosen`）也一起改**——实测七个工作区里有
  四个正是因为这个标记停在旧角色上；空会话没有对话内容，"选过"只是对还没开始的一段对话的临时偏好，
  而刚改完默认角色的人期望每一个空会话都跟着走。唯一不动的是 `/role none`（`null`）：它说的是
  "这里不要角色"，默认角色不能回答这个。插件启动时也做一次同样的对账，所以升级前留下的钉子会当场
  被拔掉。实测 236 条记忆的对账耗时约 250 ms，在启动路径之外异步完成。
- **这次对账不再只靠 `loader/volatile-update` 触发，而是比对值。** 该事件由宿主的
  `cordis-plugin-loader` 在 volatile 配置变化时发出（payload 是 `[[键...]]`），但实测出现过
  "只有一个工作区的新会话跟着默认角色变、其余不动"且存储里看不到第二次对账的痕迹：事件漏了，
  对账就没跑。现在每次 `GET /session`（浏览器本来就在轮询）比对一次当前默认值与"上次对过账的值"，
  不同才起一次对账；事件路径保留并放宽了形状匹配（`[['k']]`、`['k']`、`[['a','b','k']]` 都认）。
  轮询路径上只多一次字符串比较。新增用例：**不触发任何事件**，只改默认值再读 `/session`，
  空会话的记忆也必须跟上。
- **`GET /session` 的"顺手记一笔"写错了角色，把刚换上的默认角色改回旧值。** 这条路由在判定一个会话
  为空时会把它记住的角色标成 `blank`（继承态），但它写的是 `remembered`（记忆里的旧值），而不是它
  刚刚回答给界面的 `fallbackRoleId`（当前默认角色）。于是改完默认角色之后，**只要浏览器还在轮询那个
  空会话**，每一次轮询都会把旧角色连同 `blank` 标记写回去，把对账刚写好的新默认覆盖掉——这正是
  "七个工作区只有一个会变、而且是没被打开过的那个"的原因。现在写的是它回答的那个角色。
  回归用例连跑 8 次稳定通过（此前 5 次里挂 2~3 次，症状就是这个竞态）。

## [0.4.8] - 2026-11-19

### Changed

- 设置页底部的「顺手留颗 Star」按钮只保留在「常规」页；切到「角色库」后不再显示（角色库本身已经有
  一整屏操作按钮，页脚那颗 Star 在窄窗口里会挤在新卡片下面）。文档里对应两张截图也裁掉了这枚药丸。
- 文档：`settings-general-mascot.png` 与 `settings-role-library.png` 裁掉底部 Star 药丸，只保留卡片内容。

## [0.4.7] - 2026-11-19

### Added

- **空会话（还没有任何对话内容）永远等于「当下的」默认角色——显示是它，说话也是它，且不改写任
  何已有选择。** 症状：把默认角色改成 A，点「新会话」出来的空会话仍是改之前的 B。根因不在「默认
  值没生效」，而是**旧版本在会话出现时就把当时的默认值抄进了会话记忆与 live 绑定**——记忆比设置
  活得久，之后怎么改默认都改不动它（实测：`sessions.json` 里 182 条有 178 条属于从未说过话的空
  会话，全是这种钉子）。四条规则合起来解决，且**一个字节的旧记忆都不删、不改**：
  1. 会话出现时（`session/created`，DSH 对每个新建/恢复/打开的会话都会发），若日志里只有它自
     己那条 `session` 头记录（`seq ≤ 1`），就给它那条记忆加上 `blank: true` 标记，**角色值原样
     保留**；`/role none`（`null`）和说过话的会话一律不标记。
  2. `GET /session` 遇到空会话（带标记，或磁盘上日志只有那一条头记录）**先回答 live 默认角色**，
     再考虑 live 绑定与记忆——顺序很关键：空会话的绑定是在它被打开那一刻按当时默认装上的，让绑定
     优先就等于让旧默认继续生效（这正是「日志已判定为空、界面却仍是旧角色」的原因）。有对话的会
     话照旧回答自己的角色。
  3. `restoreRole` 对带标记或日志为空（`seq ≤ 1`）的会话强制改绑当下的默认，所以它下一个 prompt
     用的就是新角色；会话一说第一句话，标记自动消失，角色从那一刻起固定。
  4. 默认角色被改的那一刻（`loader/volatile-update`）让 `GET /revision` 前进一格（浏览器立刻重
     读），并把还空着的 live 会话重新结算，包括正开着的那个。
  明确不碰：说过话的会话、`/role none`、带 `parentSession` 的子会话、无法证明是空的宿主（`seq`
  缺失按「已用」处理）。
  「新建」的判据是日志长度 ≤ 1：实测一个建好从未使用过的会话，日志里正好只有它自己的 `session`
  头记录一条事件（解压 `sessions/<ws>/<id>/session.v4.jsonl.zstd` 得到），所以「日志必须为空」
  会永远不触发，而「日志仅此一条」既覆盖创建时序的两种先后、又排除了所有说过话的会话。
- **会话记忆以文件为准，内存只是缓存。** 每次读取（`GET /session`、`restoreRole`、标记）前比对
  文件的 `mtime:size`，有人在外部改过 `sessions.json` 就重新加载，下一次保存也不会再把旧表写回
  去覆盖它。
- **设置页的「默认角色」改成折叠式列表选择**（与输入框的「人设」入口同一套交互）：收起时只显示当前
  选中的角色一行，点击才展开；展开后有搜索框（角色多时直接过滤名字/id/描述）、列表与勾选。保存、
  取消两个按钮挪到这一块的右上角，且只在列表展开时出现：保存提交草稿并收起，取消（红字）丢弃草稿
  并收起。此前是自由文本输入框：要记得住角色 id、拼写不能错，拼错了要等保存返回 400 才知道；
  「留空」这种隐性表达也分不清「还没选」和「选错了」。`SettingsValueField` / `SettingsForm` 与
  两个 locale 键随之移除，这块卡片不再有底部保存条。
- `scripts/verify-blank-default.mjs`：22 条用例覆盖上面每一条规则（含「空会话带旧角色仍跟随当
  下默认」「有过绑定的空会话也跟随默认」「说过话的会话不被改写」「`/role none` 不被收回」「日志
  损坏不乱猜」「标记在开口后转成决定」），已进 `npm test` 与 `prepublishOnly`。
- 设置页版本号改为构建时从 `package.json` 注入（`__PS_VERSION__`），不再手写：此前它一直停在
  上一次构建的版本上，改了 `package.json` 也还是显示旧号。

### Fixed

- **未配置默认角色时，空会话的「显示」和「说话」不再分叉。** `defaultRole` 为空、空会话上又还留着旧
  绑定（例如上一版按当时默认装上的角色）时，`restoreRole` 的 `planRestore` 会判定「无事可做」，于是
  界面答「无人设」、模型却继续以旧角色说话。现在这种情形会清掉绑定、并让模型收到明确的「本会话无
  角色」声明（缺了它模型会自己从角色目录里挑一个身份）；若该会话此后已经说过话，标记会转成显式的
  `/role none` 记录，避免它被将来配置的默认角色重新收回。空会话本身的记录仍保留，等下一个默认角色。
- **空会话的标记不再只认「日志为空」。** `resettleBlankAgents`（改默认时的重结算）此前只用
  `isPristineSession(seq ≤ 1)`，而现实里空会话的 agent 可能带着 `seq=3`（头记录 + `request/header`）：
  结果改默认后界面变了、下一句话却还是旧角色。现在它与 `restoreRole`、路由同样接受 `blank` 标记。
- **`state.set` 写入前先读文件。** 之前用可能过期的内存表整份覆盖 `sessions.json`，会抹掉别处（手工
  编辑、另一进程）刚做的修改；现在写入与读取一样以文件为准。
- **`GET /session` 对「已创建但还没有 agent」的会话不再答 `null`。** `liveRoleId` 先读 live
  绑定，没有绑定时回落会话记忆。这同时修掉一个旧症状：重启后、还没走到第一步的会话，选择器
  会短暂显示「无人设」，而它下一步其实会以记忆里的角色说话。
- **`verify-created-bind.mjs` 的两处竞态。** 它用 `role library` 子串等「首次扫描完成」，可
  收尾那行 `mounted; role library resolved to …` 也含这个子串、且早于异步扫描发出，于是计数
  可能把装配日志当成一次扫描（本机稳定复现 `2 !== 1`）。现在只认扫描行（`role(s)`）。

## [0.4.6] - 2026-11-14

### Fixed

- **发布包漏了 `lib/atomic-file.js`，0.4.4 与 0.4.5 从 npm 装进去都是坏的。** 这个模块是
  0.4.4 引入的（把「先删再改名」换成原子写），但 `package.json` 的 `files` 白名单没跟上。
  npm 和 pnpm 的 `file:` 安装都按 `files` 打包，于是发出去的 tarball 里根本没有它，而
  `lib/index.js` 与 `lib/session-state.js` 都静态 import 它——插件一加载就
  `ERR_MODULE_NOT_FOUND`，整行挂掉：设置页的「角色」分区、输入框旁的人设按钮、立绘一起
  消失，宿主只当「这一行没挂上」，不报任何提示。本地目录安装是整目录复制、不经过
  `files`，所以这个洞一直躲过了全部测试，直到一次 pnpm 重装把它带进 profile、重启后才现形。
- **`npm run verify` 新增一道守卫。** 现在从 `lib/index.js` 出发走一遍相对 import，要求每个
  解析出来的文件都必须在打包载荷里；`files` 里写了却不存在的条目也直接失败。写这条检查时
  先在 0.4.5 的 `package.json` 上跑，确认它会红（3 条 problem：缺清单项 + 两处 import），
  再补上 `files`，然后才绿。

## [0.4.5] - 2026-11-14

这一版没有功能变化：新增插件页图标，并在 DSH **0.2.2-rc.3** 上完成复测与开发依赖对齐。

### Added

- **插件页专属图标。** 按 `cordis-plugin-development` 规范（§Display metadata and icon）新增
  `assets/icon.svg`（人设卡堆叠 + 切换徽章，1.4 KB 纯矢量），并在 `package.json` 里同时用
  两种受支持的声明方式接入：顶层 `"icon": "assets/icon.svg"`（优先级更高）与
  `exports["./icon"]`；`files` 增加 `assets`，确认已在 `npm pack` 收包清单内。
  此前该插件在插件页只能显示面板的通用图标。
- `assets/icon-mask.svg`：备选面具版图标，替换顶层 `icon` 与 `exports["./icon"]` 的路径即可切换。

### Changed

- **已在 DSH 0.2.2-rc.3 上复测，无需改代码。** rc1→rc3 的升级指南只有
  `v0.2.2-rc.1` 一节（rc2→rc3 没有指南），19 条里没有一条触及本插件使用的面；插件
  用的 `ctx.systemPrompt.section()`、`ctx.commands.register()`、`defineTool`、
  `webServer.register({kind:'prefix'})`、`settings.configure()`，以及 Client 侧的
  `conversation.input.left`、`settings.section`(.icon)、`commandUi`、`configForms`、
  `sidebarRight`、`session.command(line)` 在 rc.3 里形状不变。实机复测：`/role`、
  `role_probe`、角色库 HTTP 路由与事务文件全部正常。
- **开发依赖对齐 rc.3。** `@deepseek-ai/dsh-client-{locale,ui-primitives,ui-settings,ui-slots}`
  的 devDependencies 从 `^0.2.0-rc.2 || ^0.2.1-rc.1` 改为 `^0.2.2-rc.3`：`^0.2.x-rc`
  这类预发布范围覆盖不到 rc.3，不改的话重装开发依赖会退回旧 SDK。锁文件随之刷新
  （cordis 4.1.0、cosmokit 1.9.0、schemastery 3.19.0）。`engines.dsh` 与
  `peerDependencies` 保持不动——`>=0.2.2-rc.1` / `^0.2.2-rc.1` 本来就覆盖 rc.3。
- `docs/composer-compatibility.md` 补充 rc.3 的复测记录，并记下两处与 rc.1 说明的差
  异：`dsh-client-ui-primitives` / `dsh-client-ui-slots` 已并入 Web 前端共享模块表；
  macOS 浮层的 `data-window-drag-exclude` 要求不影响 Windows。

## [0.4.4] - 2026-11-08

这一版是一次完整审计后的修补：没有新功能，全部是「会丢数据、会假成功、会误报」的边界。
每条修复都先写成失败的用例，再改实现（`npm test` 现在 5 + 30 + 10 + 8 + 4 + 60 条断言）。

### Fixed

- **写文件不再先删后改名。** 状态文件、立绘 map、`ROLE.md` 三处原来都是
  「删掉目标 → `rename`」，中间存在目标文件不存在的窗口；改名一旦失败，文件就永久消失，
  而两个加载器都把「文件不存在」读成「从来没有存过」——所有角色同时丢掉立绘记忆或人设记忆。
  现在统一走 `lib/atomic-file.js`：只改名（失败重试一次）或回退成复制，**没有任何一步会删除目标**。
- **立绘 map 读不出来时不再清空内存表。** 上一条的失败窗口正好落在这里：map 一消失，
  下一次读就把整张表清成空，再写盘就把空表固化了。现在保留内存里的条目并让下一次写盘自愈。
- **孤儿立绘回收不再误删活角色的图。** 以前用 `<角色目录>/<id>` 反推「角色还在不在」，
  于是「文件夹名与 frontmatter id 不同」的角色、以及正文写坏而暂时读不出来的角色，
  都会被判成已删除。现在扫描会统计读不出来的条目，只要有一个就整轮跳过回收。
- **`POST /mascot` 补上 id 校验。** 这是唯一一处把未校验的 id 拼进文件名的路由
  （`DELETE /role` 和回收器都校验），`id: ../..` 能写出立绘目录以外。
- **`DELETE /role` 不再假成功。** 以前只删按 id 推出来的三条路径，角色不在那三条路径上时
  什么都没删却回 `200 {deleted}`；现在删扫描真正读到的文件，删完再扫一遍，仍在库里就回 409。
- **`readBody` 超限不再断开连接**（客户端原本看到 `ECONNRESET`，拿不到那句 400），
  并且非对象的 JSON 体（`null`、数组）按 400 拒绝，不再一路撞成 500。
- **角色名/描述不再能破坏角色文件。** 名字里带换行或 `---` 会把 front matter 提前闭合，
  名字后面那截变成人设正文；现在这类值按 JSON 字符串写出（仍是合法 YAML），读回时正确反转义。
- **与 `/role` 命令词同名的角色 id 在创建时拒绝**（`none` / `off` / `list` / `default`）——
  这类角色在列表里看得见、点下去却是命令，永远选不中。
- **同 id 改完正文重切会真正生效。** 去重原来只比 id，于是「改角色文件 → 再选一次」是空操作。
- **新 agent 会重新装一次人设。** 绑定表按 session id 存，但人设装在 agent 的 prompt scope 里；
  resume/重建 agent 后新 scope 里什么都没有，而恢复逻辑看表以为「已经绑好」。
  现在 `isLive()` 判断这一份 scope 是否真的装了，没装就补装。
- **`/role none` 的退出决定不会再被老化掉**，常用角色也不会因为「值没变就不写」而在 180 天后过期。
- **`/role` 选择器在读取失败时不再宣称「当前没有角色」**（失败不是答案），空着才是。
- **切换标签页不再丢掉未保存的默认角色草稿**（设置表单保持挂载，只做隐藏）。
- **清除立绘改成两步确认**，和删除角色一致——它是单次点击、不可撤销的删文件操作。
- **后端与前端共用同一套 id 规则**：长度 64、人设上限 16000、命令词保留，
  表单不再允许一个必然被后端 400 拒绝的保存。
- **`engines.dsh` 补上 `>=0.2.2-rc.1`**：原来的区间按 semver 不覆盖 `0.2.2-rc.1`
  （同文件 `peerDependencies` 早就写了），换机器重装会被安装闸门挡住。
- **`GET /roles` 的 `warnings` 不再是硬编码空数组**，扫描告警现在真的会送到客户端。

### Changed

- 客户端的两份重复实现合并到 `src/client/shared.js`：`API_BASE` 原来在设置页和立绘各写一遍
  （前缀一旦漂移就是其中一边静默 404），样式注入函数原来是逐字节相同的两份。现在各只有一份。
- 状态文件的隔离失败不再沉默：文件挪不到 `.corrupt` 时（同名目录占位、权限被拒）会写明原因，
  而不是留一句「已保留为 .corrupt」却什么都没保留。

### Removed

- 死代码：`SESSION_POLL_MS`（从未被引用，早已被 `REVISION_SLOW_MS` 取代）、
  `onContextMenu: undefined` 这个空属性、以及没有任何元素使用的 `.ps-head__meta` 样式。

## [0.4.3] - 2026-11-08

### Changed

- README 与 README.en.md 里「写一个角色」的示范人设，由原来那两行「深海来的鲸」换成完整的鲸鱼娘版本：
  称呼、气质、说话、梗、被叫「胖」时的抗议、底线和结尾都写全了，示范正文从两行变成八段。
  中英文两版内容对齐。改的只是文档里的示例文本（用来演示 `ROLE.md` 的格式），插件行为没有任何变化。

## [0.4.2] - 2026-11-07

### Fixed

- 立绘清理的两条边界（都会删文件，所以特意收紧）：**前缀相同的角色互不牵连**——一个 id 是另一个的
  前缀时（如 `amiya` 与 `amiya-x`），删掉前者不再连带删掉后者的立绘；**文件读不出来不等于角色被删**
  ——手改 `ROLE.md` 写坏了、或正在写入的半截文件，扫描时虽然缺席，立绘也不会被当成孤儿清掉。
- **删掉的角色不再把立绘留给下一个同 id 的角色。** 立绘按角色 id 存放（`mascot-map.json` 加
  `mascot/<id>-<戳>.<ext>`），而删除角色时只删了角色文件，图目录一动不动；id 又是会被回收的
  （`nextRoleId` 取最小空闲的 `charNNN`），所以删掉 `char001` 后再新建一个留空 id 的角色，
  它一出生就顶着上一个角色的画。现在扫到「角色库里没有的 id」时，会连同映射条目和图片文件
  一起清掉——手动删掉角色目录（不经过本插件）也同样会被清理。清扫只在角色库目录确实存在且
  可读时进行：库路径写错、磁盘没挂上这种「所有 id 都像是不存在」的情况下，它选择什么都不做。
- 设置页输入框点开「人设」按钮时，面板会先闪一下「加载中」再到列表。现在最近一次的角色列表
  会被缓存下来，再次点开直接就是最终画面，后台静默刷新；鼠标移上去或键盘聚焦时也会提前读取，
  所以第一次点开通常也是瞬间的。

### Changed

- 设置页新建角色时，**人设正文也成了必填项**（此前只拦名称）。正文空着的角色文件宿主会直接忽略，
  允许保存等于让人白建一个自己的角色：现在正文框会标红、保存按钮保持不可用，并说明原因。
- 新增角色时，**id 输入框不再预填 `char001`**。id 是文件夹名，创建后不能改，预填等于替人做了
  一个改不掉的决定，角色库里很快就会攒出一串没有意义的 `char001`、`char002`。现在输入框默认
  空着，只用一个灰色占位符提示下一个可用 id；不想取名字的人直接点保存，仍然会自动用那个建议值，
  所以「填个名字就能存」这条路径没有变慢。

## [0.4.1] - 2026-11-07

### Fixed

- README 的三张截图在 **DSH 插件页里不显示**：宿主用 `X-Content-Type-Options: nosniff`
  提供包内文件，`.webp` 的 MIME 对不上，浏览器拒绝把它当图片渲染——同目录的
  `how-it-works.svg` 因为 `image/svg+xml` 正确，一直正常。三张图改为 PNG
  （109 / 158 / 118 KB）。
- README 里的**原始 HTML `<img>` 标签被渲染器丢弃**：DSH 的 README 渲染管线不启用
  `rehype-raw`，原始 HTML 一律不渲染，只有 Markdown 图片语法生效。三处改为 `![](...)`，
  并把图缩到 780 px 宽（Markdown 无法设置宽度，只能让文件本身带上显示尺寸）。
- **CI 徽章在插件页显示不出来**：原地址是 GitHub 原生的 `ci.yml/badge.svg`，改用
  shields.io 的 workflow status 端点——同一页上 npm 与 license 徽章都是 shields.io，
  一直正常，这是两者唯一的差别。
- `package.json` 的 `files` 里没有 `docs`，**npm 装出来的包不带 README 引用的图片**；
  补上 `docs`，并补上此前遗漏的 `README.en.md`。

## [0.4.0] - 2026-11-06

### Fixed

- 会话记忆与会话立绘的写盘队列在**一次失败后永久失效**：队列尾接的是上一次尝试的
  promise，一旦某次写入被拒（Windows 上最典型的是目标路径被占用 / 杀毒软件持有），
  后续每次写入都直接重放**第一次的旧错误**，连障碍已经消失也不会再尝试，直到重启 DSH。
  现在失败只属于那一次尝试，队列尾部吞掉拒绝、调用方仍收到错误。
  两条链路都补了回归测试（失败一次 → 排除障碍 → 下一次写入必须真的落盘）。
- 手改 `mascot-map.json` 后画面不更新：`GET /roles` 会重新读盘，但重载后没有推进
  revision 计数器，浏览器唯一能听到"立绘变了"的通道因此保持沉默。现在重载发现内容变化
  就 bump。同时删掉从未被调用的 `refreshMascotMap`（按 `mtimeMs:size` 比较的方案已被
  `/roles` 无条件重读取代，因为同毫秒编辑会被时间戳漏掉）及其残留的 `mascotMapStamp`。
- 「暴露 role_probe 工具」开关关掉后不生效，直到重启 DSH：该字段是 volatile，宿主把新值
  直接提交进正在运行的 fiber、**不重挂插件**，只在属主 fiber 上派发 `loader/volatile-update`，
  而注册代码只在 `apply` 时读一次值。现在监听该事件，开/关立即重挂，无关字段的变更不会误伤。
- `POST /role` 的 `persona` 原先没有长度上限（只受 1 MiB body 约束），且撞 id 会**静默覆盖**
  已有角色——设置页的存在性检查基于打开页面时的快照，第二个标签页或任何其它客户端都能覆盖
  它没见过的角色。现在 persona 超过 16000 字符返回 400；新增角色时客户端带 `createOnly: true`，
  宿主发现磁盘上已有同 id 则返回 409，编辑路径不受影响。
- `/role none` 的会话**每一步**都整库重扫：扫描条件只排除了"以有人设"，没排除"明确选择无人设"，
  而 `planRestore` 对这种会话在咨询 `has()` 之前就返回 idle。现在不再扫描。

### Changed

- 设置页标题「人设切换」旁的角标不再显示角色数，改为显示**当前插件的版本号**（小字，
  由 `scripts/build-client.mjs` 在构建时注入，因此它永远是正在运行的那个 bundle 的版本，
  而不是请求发生时 `package.json` 恰好写着什么）。角色数移到「角色库」标签页里
  「角色库」卡片的标题旁。
- README 拆成两份同构的文档：`README.md` 中文、`README.en.md` 英文，顶部一行互链（同
  `dsh-mycost` 的做法）。原本塞在中文版末尾的英文摘要随之删除——两份结构独立才不会再漂。
  另把「自查工具」那条从「我有哪些工具」改为它实际报告的内容：绑定了哪个人设、还有哪些
  人设可选、切换有没有动过别的配置。
- 设置页标题右侧新增 **GitHub** / **问题反馈** 两个按钮，分别打开仓库与 issue 列表
  （沿用宿主的 `outline` / `sm` 按钮规格与 `window.open(..., '_blank', 'noreferrer')`）；
  页面最底部新增一个「留个 Star」按钮，右端带一枚圆形头像——图片以 data URL 内联进
  bundle（客户端半没有自己的静态资源路由），由 `scripts/make-star-avatar.py` 从立绘生成，
  64×64、约 3 KB。
- `scripts/install-desktop.mjs` 覆盖只读文件时不再直接抛 `EPERM`：先清掉目标文件的只读位
  再重试一次。从附件目录拷来的图片会带着只读属性，pnpm 又把它原样带进 profile。
- `peerDependencies` 的 `@deepseek-ai/dsh-tools` 区间补上 `^0.2.2-rc.1`：原区间在纯
  semver 语义下不含 `0.2.2-rc.1`（预发布只在同 tuple 下参与比较），DSH 因优先使用
  `engines.dsh` 而忽略 peer，但声明本身应当覆盖实际验证过的版本。
- `docs/composer-compatibility.md` 补充 0.2.2-rc.1 的复核记录。

### Changed（既有条目）

- 设置页左栏的导航图标改为注册在官方的 `settings.section.icon` 槽位（与 `settings.section` 同一
  id：`persona-switcher`），由宿主按 `size` / `active` 渲染；不再用 `MutationObserver` 查找导航
  按钮、替换其子节点的 DOM 改写方式。宿主未声明该槽位时保留宿主自带字形，不报错、不影响设置页。

## [0.3.4] - 2026-10-29

### Added

- 人设按钮未绑定时显示「人设」，绑定后显示名称（无名称时显示 id）；随当前对话、恢复的绑定
  及 `/role` 修改同步。长名称省略并提供完整名称提示，读取失败保留上次确认的名称。
- 输入框底部新增「人设」按钮，独立注册在原生 `conversation.input.left` 列表槽，排在
  `dsh-meme` 表情按钮后、模型选择器前，不替换其他插件控件。支持名称 / id / 描述搜索、
  当前角色标记、键盘操作、失败重试与空库提示；通过既有 `/role` 命令切换当前对话。
- 菜单「添加人设」直接打开原设置页的角色库新增表单；保留未完成的编辑。
  新角色默认填入首个未使用的 `char001`、`char002`……，允许修改；保存新角色前重新检查 ID 冲突。
- 设置页「常规」新增「输入框」卡片，可开关输入框底部的「人设」选择器；这是本机偏好，
  关闭时注销 `conversation.input.left` 的对应条目，`/role` 命令与已绑定人设不受影响，
  跨窗口 / 标签页同步，刷新后保持。
- 增加真实 React / 浏览器回归测试和原生 SlotCore 共存检查，覆盖会话隔离、草稿保留、
  设置页 CRUD、卸载清理、窄窗口布局及错误恢复。

### Fixed

- 当前生效角色明确为 `null` 时，不再错误地用旧记忆中的角色标记选中状态。
- 修复 `/role none` 后立绘有时不消失、切到其他对话再切回才消失：revision 计数触发角色读取
  重启时，首次读到 `null` 曾被误判为「没有变化」；现在每次重启后的首个结果都会发布。
- 立绘改为读取当前生效的 `liveRoleId`，而不是记忆中的 `roleId`：继承配置默认角色的会话也能
  显示立绘，旧记忆也不会在 `/role none` 后继续保留立绘。
- `/role none` 不再只把人设段留空，而是换成一个明确的「当前无人设」段落：说明部署人设才是
  当前身份、角色目录只是菜单，不能从目录里挑一个角色来扮演。修复切到 `none` 后模型有时自称
  阿米娅、有时自称鲸鱼娘的问题；重启恢复、显式 opt-out 和没有默认角色的新会话也会补上该段落。

## [0.3.1] - 2026-10-21

### Added

- **`/role` 可以从菜单点选了。** 输入框打出 `/` 后的命令列表里点 **role**，会弹出角色选择器：
  顶部搜索框（按 label 与 detail 做不区分大小写的子串匹配，所以角色名、id、描述片段都能搜到），
  当前生效的角色带勾并标「当前」，第一行固定是 `none`（回到部署人设），点一下就执行
  `/role <id>`。列表每次打开都向宿主重读角色库，设置页里新增/删除的角色立刻出现或消失。
- **实现方式是装饰宿主命令，不是替换它。** 客户端走 `commandUi.decorate()`：`/role list`、
  `/role <id>`、`/role default <id>`、`/role none` 仍然原样落到宿主 handler（目录行、描述、参数
  提示、生命周期日志都不变），只有「裸 /role」这一种触发改由弹窗回答——总览仍可用 `/role list`
  查看。点选本身就是一次宿主命令执行，所以切换的角色变更提示、`sessions.json` 记忆写入和转录里
  的命令节点全部照旧，浏览器侧没有复制任何切换逻辑。
- **`GET /session` 多返回一个 `liveRoleId`。** `roleId` 仍是「记忆里的选择」，`liveRoleId` 是
  「此刻绑定的角色」——两者可能不同（例如会话继承配置的 `defaultRole` 时，记忆里什么都没有）。
  列表的勾读后者，所以默认角色、`/role` 切换、`/role none` 三种状态都显示正确。
- **弹窗只在真正执行后才关闭。** 宿主「收了命令但没匹配上」（`value.matched === false`）时，
  选择器不会静默关闭假装切好了，而是保留列表和搜索词、把原因显示出来，回车即可重试；
  判断用 `=== false` 而非 `!== true`，所以旧宿主返回结构里没有 `matched` 字段时不会被误判成失败。

## [0.3.0] - 2026-10-18

### Added

- **Replacing a role's mascot now turns a card instead of hard-cutting.** A `/role` switch (or an artwork
  replacement from the settings page) used to swap the `<img>` `src` the instant the client noticed it — one
  frame of the old art, then the new one, with nothing in between. The mascot now keeps the OLD artwork on
  screen as the front face of a card and turns the NEW one into view as the back face: the card rotates 180°
  about its own vertical mid-line over ~1s, eased in-out so it moves fastest through the edge-on 90°, where
  the axis reads as the picture's own centre. The card stays flat throughout — no lift, no shadow. Detection
  is untouched: the `/revision` counter still notices a switch in about a quarter of a second and the turn
  starts then — this is a presentation layer over it, not a change to it.
- **The turn is self-healing and never gets stuck.** The new artwork is decoded BEFORE the turn starts (so the
  back face is never an empty box), the turn commits on the card's own `animationend`, and a fallback timer
  commits it `FLIP_TOTAL_MS + 200ms` after the newest back face is set — a hidden tab pausing CSS animations
  can no longer leave the mascot mid-turn showing two half-faded faces. A URL that will not decode skips the
  turn and settles directly, letting the settled image's own `onError` drop a truly broken role. Switches that
  arrive mid-turn retarget the back face (latest wins); a superseded preload never commits.
- **Only a REPLACEMENT turns.** A first appearance (nothing → art) and an unbind (art → nothing) keep the plain
  opacity fade the wrapper already had — there is no card to turn when nothing is on screen. Under
  `prefers-reduced-motion` the swap happens in place, same as the hover growth: the feedback survives, the 1s
  turn does not (Chromium infers this from Windows' own animation setting, so "reduce" is not rare — see the
  0.2.1 note on the hover lesson). A new settings control overrides that reading per-plugin, described next.
- **A per-plugin animation switch: 跟随系统 / 始终开 / 始终关 (System / Always / Never).** The reduced-motion
  reading above is a system-wide accessibility preference, and a machine whose Windows animation switch is off
  (Chromium then reports `prefers-reduced-motion: reduce`) would lose the turn with no way to keep it short of
  flipping a global setting. The mascot card on the settings page now carries a three-way choice stored under
  `dsh-persona-switcher:mascot-motion`: `always` turns even under system reduce, `never` swaps in place even
  where the system allows animation, and the default `system` follows the OS exactly as before. A corrupt or
  hand-edited value folds back onto `system` — it can never force a choice in either direction.
- **None of it costs the coexistence rules.** No CSS `filter` anywhere (nor any shadow — the turn is a plain
  rotation), the turn
  animates a new inner stage/card/face layer so the wrapper's `transform: scale()` stays the size multiplier and
  the drag maths never sees it, the faces are `pointer-events: none` so they never eat the drag, and hovering
  keeps growing the settled artwork exactly as before — but never a face mid-turn, where a hover scale would
  fight the rotation.

### Changed

- **The mascot client checks ask a different question about a switch.** A replacement is on screen (as the back
  face) before the turn commits, so the switch-detection polls now ask "is this art painted by any face"
  (`paintsSrc`) rather than "is it the first `<img>`" — the old question conflated detection latency with the
  animation. The flip itself is verified by a new section (the pure `planFlip` state machine, a first show
  rendering no card, a replacement rendering front=old/back=new with the box already sized to the incoming art,
  the `animationend` commit, the fallback-timer commit, and reduced motion swapping in place) plus stylesheet
  assertions pinning the axis, the duration, and the absence of `filter`.

## [0.2.1] - 2026-10-16

### Added

- **The mascot now follows `/role` immediately.** Switching a role used to change the artwork only after you
  left the session and came back, because the client read the bound role once, when the on-screen session
  changed. It now asks a new counter endpoint, `GET /persona-switcher/revision` — one integer, no disk read —
  every 250 ms, and re-reads the role only when the number moves. A switch therefore reaches the screen in
  about a quarter of a second. The endpoint is described under Fixed below.
- **The mascot reacts to the pointer.** Hovering the artwork scales it to `1.06` over a 120 ms ease — a small
  confirmation that it is interactive, on the image only, never on the dragged box.

### Fixed

- **A configuration value can no longer take the Web GUI down.** `routePrefix` was normalized but never validated,
  so `""` or `"/"` registered a PREFIX route with an empty path. The Host matches a prefix route with
  `pathname.startsWith(prefix + '/')`, which an empty prefix satisfies for every URL the app does not otherwise
  claim — this plugin then answered `404` for the frontend's own assets and shadowed the SPA fallback, and a second
  plugin registering the same path would have failed. An unusable prefix is now refused (one path segment, or
  nothing is mounted) with a warning saying so.
- **`mascot.image` URLs now follow the mounted prefix instead of a hardcoded one.** The route was mounted at the
  configured prefix while every artwork URL was built as `/persona-switcher/...`, so any other prefix served every
  thumbnail as a 404. Both the host half and the client half are pinned to the same default by a test, so the two
  cannot drift apart silently again.
- **The session memory is written atomically on Windows.** `save()` claimed "temp file plus rename", but `rename`
  does not replace an existing file on Windows (typically EPERM/EACCES, more often while a scanner or an editor
  holds it) and the temp name was a fixed `${file}.tmp` shared by concurrent writers. Two sessions switching at
  nearly the same moment could therefore lose the write, surfacing as `Role switch failed` or "could not be
  remembered" with the persona already installed. The destination is removed first, the temp name is unique, the
  file is cleaned up on failure, and writes are serialized.
- **The artwork map is written atomically as well, and its writers are serialized.** It was written straight to the
  map file: two concurrent imports truncated the same path, so one of them returned `200` for an entry that was
  gone — and a torn file degrades to "empty map", which would hide every role's mascot at once.
- **`GET /role` and `DELETE /role` wait for the first library scan.** Both used the synchronous lookup while every
  other role route used the async one, so a request landing before the initial scan reported a role that IS on
  disk as unknown.
- **Destructive routes re-validate a role id before it is joined onto a path.** The catalogue is built from files a
  person can place by hand and `DELETE /role` removes RECURSIVELY, so a role file declaring `id: ../..` aimed that
  removal outside the role library. Such an id is now dropped while the library is scanned, and the delete and
  artwork-pruning paths refuse anything that is not a single path segment.
- **`GET /mascot-file/<name>` validates the RESOLVED path, not the string.** `..%2F..%2Fsessions.json` passed the
  string test; it was only harmless because no layer decoded the request and the extension map rejected `.json`.
  The guard now survives any future decoding.
- **A hand-edited box is normalized or reported, never silently dropped.** `"9999x9999"` (out of range) used to
  read as "this role has no artwork" with no warning at all, which is indistinguishable from a missing file; a
  padded `"0080x0120"` is now normalized to `80x120` rather than discarded.
- **A blank `DSH_HOME` no longer scatters data next to the app.** `??` only guards null/undefined, so `DSH_HOME=''`
  made every path relative to the working directory.
- **The request wrapper contains every failure.** A route that throws now answers `500` JSON instead of relying on
  the Host's own catch (which answers a bodiless `400`), and no request can be left hanging. The wrapper is driven
  directly with a throwing handler in the tests, because no route is reachable in a state that throws.
- **The mascot's role read backs off when the Host stops answering.** A failed read was collapsed into "the answer
  is null", so the retry branch was unreachable: a Host that went away while the fast cadence was live was asked
  four times a second, indefinitely. Failures are now reported as failures, the cadence is read from a ref rather
  than a captured value (so an old Host really does slow down), and a hidden tab is slow for the session read too.
- **Each artwork import no longer adds a permanent poll loop.** Every `CHANGED_EVENT` broadcast started a second
  `/roles` chain while the previous timer was still pending, and the orphaned timer was unreachable from cleanup —
  ten imports meant ten concurrent loops. A broadcast now cancels the queued read first, and only one chain exists.
- **A `visibilitychange` no longer doubles the revision poll.** The timer id was left in place while its callback
  awaited a response, so returning to the tab armed a second chain that grew with every hide/show.
- **The master switch reacts to its own in-window broadcast.** Its listeners guarded on `event.key`, which a
  `CustomEvent` does not have, so the plugin's own event was rejected as "a storage event for another key" and a
  second settings surface kept a stale toggle until the page was reloaded.
- **The settings screen cannot be taken down by a hand-edited role file.** A role with no `name` threw
  `editing.name.trim()` during render, and a non-array `/roles` response would have thrown in `roles.map`. Both
  are guarded now, like the mascot half already was.
- **The mascot no longer disappears when its host effect is run twice.** Symptom on a real machine: no mascot at
  all, no error anywhere, settings page perfectly fine. The dock element was created and then removed. Cause: the
  disposer returned by `installMascot` deleted the dock node, so a second install (a reload, a re-apply, any host
  that re-runs effects) created a NEW React root on the SAME node while the first root's deferred unmount was still
  queued — and that stale teardown then removed the shared node.
  The dock and its root are now owned by the MODULE: an install reuses them, and disposal unmounts the CONTENT
  without removing the node. A synchronous render failure still cleans both up.
  This slipped through because nothing in the suite ran the built bundle through install → dispose → install, and
  the first guard written for it checked "does `getElementById` know the id" — which a detaching `removeChild`
  leaves true, so the guard proved nothing until it was rewritten to test `parentNode`.
  `scripts/simulate-client.mjs` now applies `lib/client.js` the way the host does and asserts the dock survives
  that cycle; `scripts/verify-mascot-client.mjs` asserts the disposer empties the dock but keeps the node.

- **The artwork read keeps retrying after a failure, instead of stopping for good.** The `/roles` poll set its
  next timer AFTER the `await`, so a single failed read (a restarting host, a transient error) ended the loop
  permanently — it could only come back if the on-screen session changed. The visible symptom would have been
  "I imported artwork for this role and the mascot never appeared". The loop now reschedules from its outcome
  (5 s after success, 8 s after a failure), ignores a second read while one is in flight, and stops on unmount.
  `scripts/verify-mascot-client.mjs` fails the artwork read once and asserts both the retry and that the backoff
  is not a hot loop.

- **The mascot now follows a `/role` switch immediately, without re-entering the conversation.** `/role <id>`
  rebinds a session inside the Host process and broadcasts nothing to the browser, so the client can only ask.
  It now asks a new counter endpoint, `GET /persona-switcher/revision` — one integer, no disk read — every
  250 ms, and re-reads the role only when the number MOVES. The counter is bumped in exactly the two places the
  mascot draws from: a session's role binding (the `/role` path, `/role none` included) and the artwork map
  (import, clear, or a hand-edited `mascot-map.json`). A switch therefore reaches the screen in about a quarter
  of a second, and the previous behaviour — read the role once, when the seat changed — is gone. Only a CHANGE
  republishes, so an identical answer every cycle neither re-renders the mascot nor restarts the artwork's fade.
  Nothing is scheduled while the tab is hidden.
- **A host without the counter endpoint still works.** An older build answers 404, which the client treats as a
  normal outcome rather than an error: it falls back to re-reading the role every 1.5 s (backing off to 8 s when
  a read fails) and still catches a live switch within a few seconds. No configuration, no version negotiation.
- **The mascot grows slightly under the pointer.** The artwork uses `transform: scale(1.06)` on a 120 ms
  ease, so the pointer gets a small, immediate confirmation that the mascot is interactive. The growth stays on
  the IMAGE, never on the dragged box, so the box keeps the size the drag gave it, the position maths never sees
  the growth, and the element does not move. `scripts/verify-mascot-client.mjs` pins the value, the animation,
  and "the growth is not on the box".
- **Reduced motion no longer switches the growth OFF.** The `prefers-reduced-motion: reduce` branch also set
  `transform: none` on the hover rule, which cancelled the effect entirely for every such user. `reduce` is not
  the rare case it sounds like: Chromium infers it from Windows' own animation setting, so a machine with
  "show animations" off reported `reduce` and the mascot never responded to the pointer at all. Living proof from
  the real page: `matchMedia('(prefers-reduced-motion: reduce)').matches` was `true` and the artwork's computed
  `transform` stayed `none` even while `matches(':hover')` was `true`. The branch now only drops the 120 ms
  easing (the growth becomes instant) and never the growth itself — which is also all the image does.
  `scripts/verify-mascot-client.mjs` asserts both halves, so the cancellation cannot come back.

  Found on a real machine (DSH 0.2.0-rc.2 + Windows desktop, 2026-10-16) after 0.2.0 was installed; the host side
  was already correct (`GET /session?session=` returned the new role), so the first fix was client-only. The
  counter endpoint was added afterwards, once polling the role itself proved too coarse to feel instant.

  `scripts/verify-mascot-client.mjs` covers both paths: a switch that changes only the host's answer, with the
  seat untouched, must change the artwork and the accessible label; with a counter it must land within one
  counter cycle, and without one it must still land. `scripts/verify-mascot.mjs` covers the bump itself by
  running the real `/role` handler: a switch moves the revision, `/role none` moves it, re-applying the role
  already bound does NOT, an unknown role does not, and reading the counter touches no file.

## [0.2.0] - 2026-10-16

### Added

- **A per-role mascot on screen.** Import artwork for a role from the settings page (角色库 → 导入立绘) and
  the role of the session you are looking at shows up as a draggable mascot in the interface. It is shown
  only when all three conditions hold: a session screen is on screen, that session has a role (not `none`),
  and that role has artwork bound. A role without artwork shows nothing at all — no placeholder, no gap.
  The image is stored under `<DSH_HOME>/persona-switcher/mascot/<roleId>-<stamp>.<ext>` with the map in
  `mascot-map.json` beside it, never under the role directory, so a role's prose and its artwork stay
  independent files. Uploads are limited to png/jpeg/webp, 1 MB decoded and 4096 px per side; three versions
  per role are kept and older ones pruned.
- **A master switch, a size slider and a position reset** in 常规 → 屏幕吉祥物. The switch's only effect is
  mascot visibility — with it off the mascot is not mounted at all, so it sends no requests and costs no
  decode. The size is a 0.5×–2.5× multiplier that scales the artwork without changing its proportions, and
  "回到默认位置" sends the mascot back to its corner. The switch and the size are client-side values, stored in
  `localStorage` under this plugin's own namespace, and the settings page and the mascot stay in step through
  a broadcast (`persona-switcher:mascot-shown` / `:mascot-size-changed` / `:mascot-pos-reset`) so the switch
  takes effect on screen immediately, without a reload.
- **`GET /persona-switcher/session?session=`** answers "which role is this session bound to" (with an explicit
  `roleId: null` when it is none), and `GET /persona-switcher/roles` now carries `mascot: { image, box } | null`
  per role, so the settings page and the on-screen mascot read one source of truth for "who has artwork, and
  how big is it".
- `scripts/verify-mascot-client.mjs`: 114 checks over the mascot and the settings-side controls, run by
  `npm test` with no browser. The components are driven through a purpose-built hooks host (React's own hook
  state is not reachable from a test in a stubbed DOM), and the mount wiring is checked against a real React
  root. It has already earned its keep — see the three fixes below, all of which it found.

### Fixed

- **A blank session id is no longer treated as a seat.** A seat whose id was `''` or whitespace reached
  `GET /session?session=`, which the Host can only answer with a 404, so the mascot stayed permanently blank
  on a screen that did have a role. A non-string or blank id now means "no seat on screen".
- **A role whose artwork box is unreadable counts as having no artwork.** `mascot-map.json` is a file a human
  can hand-edit, and the client used to fall back to a default width for a broken `box`, which rendered the
  artwork at the wrong size instead of leaving the role unbound. The client re-validates the `WxH` spelling:
  strictly what the Host publishes, nothing else.
- **A mascot the user has placed is never moved by anything but the user.** The resting position was re-read
  from `localStorage` whenever the artwork width changed, so importing new artwork (or a size change) yanked a
  mascot the user had just dragged back to the last persisted spot. The position is now read once, when the
  mascot mounts; after a drop, only a drop or an explicit reset moves it.
- **Disposing the plugin no longer unmounts the mascot's React root mid-render.** `root.unmount()` called
  synchronously during React's own commit is refused by React ("Attempted to synchronously unmount a root
  while React was already rendering") and leaves the root half-torn, which a plugin reload or disable could
  hit. The teardown is deferred by one task instead.

### Changed

- The client bundle now keeps `react-dom/client` external (the desktop runtime registers it), and the mascot
  mounts through `createRoot` rather than the deprecated `react-dom` root export.

### Notes

- Coexists with other on-screen plugins: distinct dock and stylesheet ids, a distinct `localStorage`
  namespace, its own z-index band, no CSS `filter`, no `keydown`/`contextmenu` handlers, and no
  registration into `sidebarRight` — the seat snapshot is read, never written.

## [0.1.9] - 2026-10-13

### Fixed

- **A role no longer deletes the deployment's own identity line.** A persona was installed as a per-agent
  `deployment:persona-prefix` prompt section — the same name and order as the deployment's own registration —
  which *shadows* it for that session. That section carries the deployment's `personaPrefix`
  (`You are a coding agent powered by the {{model}} model.`), so every switched session lost the line and the
  model could no longer say which model it was running on; only `/role none`, which disposes the override,
  brought it back. A role now registers this plugin's own section, `persona-switcher:persona`, at order 137 —
  after the deployment persona prefix (`DEPLOYMENT_PERSONA_PREFIX`, 0) and before the first-party guidance
  (`PLAN_POLICY`, 500) — so the deployment prefix stays in force for every session and a switch *adds* persona
  prose after it instead of replacing it. `/role none` now means an empty persona rather than an empty
  identity: nothing is registered for the session, and the deployment's line is still there. `role_probe`'s
  report, the README, the diagram and the guards follow suit, and `npm run verify` now fails the build if the
  deployment persona prefix is registered from here again.

## [0.1.8] - 2026-10-09

### Fixed

- **`/role none` now announces the change, like every other persona transition.** The notice was
  wired into the switch path alone, so it covered role-to-role switches and nothing else: the clear
  path dropped the binding and wrote the opt-out without ever queueing a notice, and the notice
  builder itself returned an empty string whenever the `from` side was unknown, which made the
  omission structural rather than accidental. The symptom was precisely what the notice exists to
  prevent — the prompt goes back to the deployment persona while the reply keeps arriving in the
  dismissed role's voice, because this conversation's own earlier assistant turns still demonstrate
  that voice far more concretely than a system prefix establishes the new one. The notice is now
  built from *both* sides of the transition (`null` standing for the deployment persona), and every
  deliberate change queues one: role → role, deployment persona → role, role → `/role none`, and a
  remembered role that vanished from the library handing the session to another one. The cases that
  must stay quiet still do: an automatic rebind that leaves the session's role unchanged (the same
  role restored after a restart, or a configured default applied to a session that never chose one)
  changes nothing the model can read, so announcing it would put a bogus "role change" message in
  front of every resumed session.

### Added

- **`scripts/verify-role-notice.mjs`, a behavioural guard for the notice contract.** Seven checks: the
  `/role none` notice and its one-shot nature, the deployment-persona → role direction, the
  role-to-role notice naming both roles, silence when the session already ran the deployment persona
  (no-op opt-out), silence under `announceRoleChange: false`, silence for a same-role restore, and
  the vanished-role hand-over. Run against the 0.1.7 code it fails exactly three of them, which is what makes
  it a regression guard rather than a description. Wired into `npm test` and `prepublishOnly`.

## [0.1.7] - 2026-10-07

### Changed

- **`announceRoleChange` now defaults to `true`.** The role-change notice used to
  be off by default, on the assumption that replacing the head system node is
  enough: the superseded persona text does leave the prompt, so the model cannot
  read it again. A measured switch shows that assumption is only half right. On a
  session switched from `whale-girl` to `amiya`, the next step's system prompt
  already carried the new persona — zero occurrences of the old persona prose;
  the single hit for the old role's name was the role catalogue listing — and the
  reply still came back in the old role's voice. The transcript's own earlier
  assistant turns demonstrate that voice far more concretely than a system prefix
  establishes the new one, so the model follows the evidence closest to the
  conversation. The notice is the in-band statement that resolves the conflict in
  favour of the current role, which makes it the right default; set
  `announceRoleChange: false` only where the prompt swap alone is trusted and the
  extra message is unwanted weight. A profile that already pinned the old default
  explicitly is unaffected. Verified end-to-end afterwards in a headless profile that pins nothing:
  a real `/role troll-helper` switch produced exactly one notice in the transcript
  (`source: {kind: "persona-switcher", form: "role-change", from: "whale-girl", to: "troll-helper"}`)
  and the next reply came back in the new role's voice.

### Added

- **A "what it touches on disk" boundary section in the README** (Chinese and English). It names the
  four write locations — the session state file, a role's `ROLE.md`, a role directory on delete, and
  the profile patch file that the host writes on the plugin's behalf — plus the read-only surfaces,
  the inbound loopback route and its four endpoints, the fact that the route carries no auth of its
  own, the extra capability `role_probe` holds (its `command` argument executes any registered slash
  command, not just `/role`), and how to tighten or fully undo all of it. The point is that the
  plugin's reach can be audited from the README before someone decides to trust it.

### Fixed

- Removed a duplicated sentence in the middle of the switching walkthrough.

## [0.1.6] - 2026-10-07

### Fixed

- **The plugin inventory now shows this plugin's own title and description.** The
  Settings plugin inventory, the Plugin Manager card and the bundle details read
  that text from `locale/en.json` and `locale/zh.json` without activating the
  plugin, resolving every file through the package's `exports` map
  (`<name>/locale/en.json`). `./locale/*.json` was not an exported subpath, so
  that lookup failed and the row silently fell back to `package.json` `name` and
  `description` — it read `dsh-persona-switcher` with the bilingual npm
  description instead of `人设切换` / `Persona Switcher`. The subpath is exported
  now, so the row reads `人设切换` in Chinese and `Persona Switcher` in English.
  Nothing in the runtime code changed: this release is the manifest plus locale
  data.

### Added

- `scripts/verify-bundle.mjs` hard rule 5: `package.json` must export
  `./locale/*.json` and `./package.json`, both locale files must carry a
  non-empty `meta.title` and `meta.description`, and `files` must ship `locale/`.
  The fallback to `package.json` happens without any diagnostic, so this
  invariant is what turns the same regression into a red build instead of a row
  that quietly shows the package name.

### Changed

- The 0.1.3, 0.1.4 and 0.1.5 headings are dated `2026-10-07`, the day those
  versions were released; they had been dated one day ahead.

## [0.1.5] - 2026-10-07

### Fixed

- **A remembered role is in force from the first step after a restart.** The
  harness assembles a model step's prompt *before* it runs `agent/pre-step`, so a
  role restored on that seam only reached the second reply: the first one after a
  DSH restart still ran on the deployment persona, which made a durable switch
  look half-applied. Roles are now installed from `agent/created` as well — the
  harness awaits those listeners inside the session-creation transaction, before
  it releases the input queued for that agent — so the persona is already in the
  prompt of the very first step. `agent/pre-step` keeps its job: it reconciles
  the session on every later step and still persists a role that an older build
  had bound in memory only.

### Added

- The row also sweeps the agents that are already live when it loads
  (`ctx.agents.list()`), so a session resumed before the plugin loaded is bound
  the same way as one created after.
- `scripts/verify-created-bind.mjs`, run by `npm test`: drives the real
  `lib/index.js` over a fake host and checks the whole creation-time policy — the
  remembered role, the configured default, the `/role none` opt-out, a remembered
  role that left the library, and the delegated-child guard — with no
  `agent/pre-step` involved, that a later step does not churn the prompt section,
  and that the creation listener never rejects (a throwing `agent/created`
  listener rolls the session-creation transaction back).
- `scripts/verify-bundle.mjs` hard rule 4 now also fails when the creation seam
  or the live-agent sweep is removed.

## [0.1.4] - 2026-10-07

### Fixed

- **A role switch now survives a DSH restart.** The persona is registered in the
  session's own prompt scope, and the harness tears that scope down together with
  the agent, so every binding used to be lost when DSH restarted and the affected
  sessions silently fell back to the deployment persona — the switch looked like
  it had never reached the prompt. A switch is now written to
  `~/.dsh/persona-switcher/sessions.json` and re-applied on the session's next
  model step, including after a restart.
- A role that a running session already had before this upgrade is persisted on
  its next model step, so upgrading does not mean typing `/role` again.
- `/role none` (alias `/role off`) finally means what it says. The choice is now
  recorded in the same file as `null` instead of being erased, so it survives a
  restart *and* is no longer overridden by a configured `defaultRole`: any
  unbound session used to be re-bound to the default on its very next model step,
  which made the documented "back to the deployment persona" a one-step illusion.

### Added

- `lib/session-state.js`: a dependency-free store for per-session role choices.
  Writes are atomic (temporary file plus rename), a missing file is an empty
  memory, and an unreadable one is moved to `sessions.json.corrupt` instead of
  being deleted. Entries older than 180 days are dropped on write, because they
  belong to sessions that no longer exist.
- `scripts/verify-session-state.mjs`, run by `npm test`: round-trips a choice
  across processes against a real file and checks the whole restore policy —
  including that a stored role which has left the library is forgotten rather
  than resurrected, and that a role already in force is never replaced by a
  stale entry.
- `scripts/verify-bundle.mjs` hard rule 4: verification fails if either half of
  the durability path (the state module, or its pre-step wiring) is removed.

### Changed

- `/role` lists the choice remembered for the session, spelling out an explicit
  "deployment persona" choice rather than showing it as nothing, and `role_probe`
  reports that choice plus the state file. A switch whose choice could not be
  stored says so in its own output instead of being passed off as durable.

## [0.1.3] - 2026-10-07

### Fixed

- **The role persona now reaches the model.** Applying a role registers the
  deployment persona prefix section (`deployment:persona-prefix`) through the
  agent's own scoped prompt registry, which is the override the registry
  documents for a per-agent persona: the registration belongs to that session's
  scope and shadows the deployment persona for it alone. Until now the persona
  prose only reached sessions that had gone through the old preset route; the
  identity line in the prompt (`- <id>: <name> — <description>`) was the listing,
  not the persona.
- **Switching a role no longer costs the session its tools and commands.** The
  old route asked the agent-preset registry to `recompose()` the session, which
  rebinds the agent's entire plugin composition. Measured while switching: the
  model-facing tool set went from 33 to 7 and the command set from 10 to 7,
  losing `/compact`, `/goal` and `/plan` — the opposite of what this plugin
  promises. Roles are no longer registered as agent presets at all, so nothing
  about a switch can touch tools, commands, skills or model routing.
- A refused switch is now loud and non-destructive: if the registry rejects the
  new persona, the superseded one is restored and the command reports the
  failure instead of leaving the session with no identity.

### Added

- `/role none` (alias `/role off`) reverts the session to the deployment persona.
- `scripts/verify-host-binding.mjs`, run by `npm test`: behavioural checks over
  fake prompt registries covering scoped registration, replacement without
  stacking, two independent sessions, the refusal paths, restore-on-failure, and
  the fact that the agent-preset registry is never consulted.
- `scripts/verify-bundle.mjs` hard rule 3: the package fails verification if
  `lib/index.js` ever calls `recompose()` or registers with, selects through, or
  recomposes the agent-preset registry again.

### Changed

- Roles no longer appear in the harness's agent-preset picker. A persona-only
  entry there was misleading: choosing it looks like a composition change, and
  applying one after a session started was exactly the tool-losing path above.
  Roles live in the role library and in `/role`.
- `defaultRole` is applied as an agent-scoped persona section on the first step
  of a root session instead of by mounting a preset, so a session that was never
  switched and a session switched back with `/role none` both run on the
  deployment persona.
- `role_probe` reports the bound role, whether the deployment persona is still
  in force, the session's composition (as evidence that a switch left it alone),
  the registered commands and the tool list from the last request header.
- The role library API's `GET /persona-switcher/roles` reports `sessionsWithRole`
  instead of preset diagnostics.

## [0.1.2] - 2026-10-07

Packaging-only release: the plugin code is identical to 0.1.1.

### Changed

- `@deepseek-ai/cordis` is declared as `^4.0.4` instead of `~4.0.4`, matching the
  range style used by published DSH plugins and keeping the plugin installable
  when the host moves to a later 4.x line.

## [0.1.1] - 2026-10-07

Packaging-only release: the plugin code is identical to 0.1.0. It exists to
publish through the new CI path and prove it end to end.

### Changed

- npm releases are authenticated with OIDC trusted publishing
  (`permissions: id-token: write`) instead of a long-lived `NPM_TOKEN` secret.
  Provenance is attached automatically and the workflow no longer reads any
  credential from the environment.
- `actions/setup-node` no longer receives `registry-url`, so no `.npmrc`
  containing a token placeholder is generated.

## [0.1.0] - 2026-10-07

First public release.

### Added

- Persona-only role switching: swaps the model's identity and speaking style
  without touching tools, skills, or model selection.
- Role library at `<rolesDir>/<role-id>/ROLE.md` (frontmatter `id` / `name` /
  `description` plus a Markdown persona body). Only persona fields are read;
  capability fields such as `tools`, `denyTools`, `skillsDir` and `model` are
  ignored by design.
- Every role is registered as an ordinary `@deepseek-ai/dsh-agent-preset`
  declaration, so switching goes through the host preset registry.
- `/role`, `/role <id>` and `/role default <id>` slash commands.
- `defaultRole` binding applied to new sessions.
- Settings page (Settings → Persona Switcher) for creating, editing and
  deleting roles, plus a dedicated navigation icon in the settings sidebar.
- `role_probe` diagnostic tool, switchable off with `exposeTool: false`.
- English and Chinese UI strings via the host locale service.
- `scripts/simulate-client.mjs` and `scripts/simulate-primitives.mjs`: a
  dependency-free harness that loads the built client bundle against a stub
  host and asserts registration, slot injection and CRUD behaviour.

### Notes

- The browser module identity of the client bundle must equal the resolved
  package name. `scripts/build-client.mjs` derives it from `package.json`, and
  `scripts/verify-bundle.mjs` fails the build if it ever drifts.

[0.1.4]: https://github.com/yupaoa/dsh-persona-switcher/releases/tag/v0.1.4
[0.1.3]: https://github.com/yupaoa/dsh-persona-switcher/releases/tag/v0.1.3
[0.1.2]: https://github.com/yupaoa/dsh-persona-switcher/releases/tag/v0.1.2
[0.1.1]: https://github.com/yupaoa/dsh-persona-switcher/releases/tag/v0.1.1
[0.1.0]: https://github.com/yupaoa/dsh-persona-switcher/releases/tag/v0.1.0
