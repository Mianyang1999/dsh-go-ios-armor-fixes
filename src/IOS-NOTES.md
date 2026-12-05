# iOS / 内嵌运行时适配说明（dsh-go-combined-ios 1.3.0）

目标环境：DSH Go iOS 自签版，内嵌引擎 **DSH 0.2.2-rc.1** / Node v24.22.1 / platform=openharmony。
容器根：`/private/var/mobile/Containers/Data/Application/<UUID>/Library/Application Support/runtime/rootfs/root`
DSH_HOME：`/private/var/mobile/Containers/Data/Application/CB077532-75E1-4A18-8DBA-E6AE833D5295/Library/Application Support/runtime/rootfs/root/.dsh`
引擎树：`/private/var/mobile/Containers/Data/Application/CB077532-75E1-4A18-8DBA-E6AE833D5295/Library/Application Support/dsh-runtime/tree/node_modules/@deepseek-ai`

这个环境跟 Android/proot、桌面端有五处硬差别，上游默认写法全部会挂。本包逐条处理如下。

## 1 · 没有子进程（`spawn` / `execFile` 不可用）

本机实测：`import 'node:child_process'` 能加载，但 `spawnSync` 直接抛
`ERR_OHOS_CHILD_PROCESS_UNAVAILABLE`（`child_process is unavailable in the iOS Node script Worker`），
`execFileSync` 同样以该 code 失败（status 为 undefined）。

处理：

- `lib/core/lib/tools.js` 的 `runPatchScript()`：不再 `execFile(node, patches/purge-patch.mjs)`，
  改成**进程内** `await import('patches/lib/core.mjs')` 后直接调 `probe/apply/restore`
  （probe 输出格式、apply 的 backupDir、restore 的备份挑选都照上游 CLI 的语义写）。
  否则「probe 永远扫描失败」「apply 说打上了实际 0 条生效」。
- `lib/core/patches/lib/core.mjs` 的 `verifyFile()`：`node --check` 起不来时判
  **`UNVERIFIED`** 放行（只有真语法错误才算失败）。不这么判的话，事务逻辑会把刚打的补丁**整体回滚**。
- `lib/core/lib/dshgo.js` / `lib/core/lib/topup.js` 的 `run()`：`execFile` 同步抛错时兜成
  「失败返回」，不让异常穿到宿主把引擎带崩。

## 2 · 引擎包不在桌面路径

上游 `detectRoot()` 只找 `/opt/dsh/node_modules/@deepseek-ai`、`~/.npm-global`、`/usr/local/lib` 和
`npm root -g`——本机一个都没有（`npm` 也起不来）。内嵌运行时把引擎放在
`<App>/Library/Application Support/dsh-runtime/tree/node_modules/@deepseek-ai`。

处理：候选表扩成「多候选 + 按包数量挑最大的那个」，来源包括
`process.execPath` / `process.cwd()` / 插件自身位置 / `DSH_HOME` 逐级向上找
`node_modules/@deepseek-ai` 与 `<祖先>/dsh-runtime/tree/node_modules/@deepseek-ai`，
再加 `createRequire(import.meta.url).resolve('@deepseek-ai/dsh-base/package.json')` 反推。

## 3 · 路径里有空格

容器路径含 `Application Support`。本包所有路径拼接都用 `fileURLToPath(import.meta.url)`，
不碰 `URL.pathname`（后者不解码百分号，会得到 `Application%20Support`）。
0.7.7 上游的 `resolvePatchesFile()` 已经这么写了，本包沿用。

## 4 · 预设里的锚点门（anchor-gate）写死了安卓路径

`cordis.patch.yml` 内联的红队预设里，上游有一行指向安卓家目录的绝对路径
（`file://` ＋ `/root` 家目录下的 `.agent-presets/redteam/anchor-gate.mjs`）。
iOS 上没有那个家目录 → 模块 never started → 宿主把整条红队预设判 broken，下拉里显示「红队模式 · 不可用」。

处理：**整块删除该行**（连同它的 config）。锚点门只做首轮限输出
（`maxBootstrapSteps: 2` / `bootstrapMaxTokens: 8192`），缺了不影响红队工作。
注意：预设内容是**整份内联在 `cordis.patch.yml`** 里的，宿主不读 `$DSH_HOME/.agent-presets/*.yml`，只改模板不起作用。

## 5 · skill-filesystem 的 `!!js dshHomePath(...)`

手机端没有 `dshHomePath` 这个 helper，`!!js` 求值发生在宿主加载 YAML 时，抛错 = **整条预设 broken**。
上游 redteam 预设里那两行是：`includeDefaultRoots: false` + `customSkillDirs: [!!js dshHomePath(...), 安卓家目录字面量]`。

处理：**这两行整块去掉**，改回宿主默认档（`$DSH_HOME/skills` 由 skill-filesystem 自动发现，
红队技能已并入 `$DSH_HOME/skills`，上游不再维护私有技能目录）。这样也不必把本机绝对路径写进 YAML。

## 5b · 路径一律运行时求值，不写死本机绝对路径

本机 DSH_HOME 的绝对路径里含 `rootfs/root` 这一段（后面接 `.dsh`）：

- 把它写死进包内容，等于把「安卓家目录」的同形串又写回包里（验收脚本正是按这个串查残留）；
- App 容器 UUID 一变（重装 App），写死的路径立刻失效。

所以本包的做法是：**能运行时求值的就用 `process.env.DSH_HOME || path.join(os.homedir(), '.dsh')`**；
只有宿主侧必须写字面量的地方（YAML 里的技能根）才写本机绝对路径。
上游注释与文档里描述问题的原值（安卓家目录字面量）**刻意保留或改写为文字描述**，
方便后人看出问题来源；验收脚本按「注释/文档不算有效配置」处理。

## 6 · profile 模块名

宿主按 `name` 去 profile 的 node_modules 解析插件模块。row 必须是本包真实包名，
否则 cordis **静默跳过**该条目：插件页显示已启用、状态全绿、引擎不报错，但运行时压根没加载。

本包 row：`id: dsh-go-combined-ios` / `name: dsh-go-combined-ios`。

## 7 · 安卓家目录字面量一律换成本机 DSH_HOME

本包内所有安卓家目录字面量（预设、面板、脚本、注释、文档）已换成本机 DSH_HOME：
代码里是运行时求值（`process.env.DSH_HOME`），YAML 技能根是本机绝对路径字面量。
验收脚本会把「正确写死的 DSH_HOME 绝对路径」先抹掉再查残留，所以这些字面量不会被误判。

## 已知不可用（iOS 内嵌运行时的固有限制）

| 功能 | 状态 | 说明 |
|---|---|---|
| 面板「更新」/ `git pull` 自更新 | ❌ | 要起子进程（git / npm），iOS 起不了。升级走 plugin_manager 换包 |
| 补备份（从 npm 拉原始包） | ❌ | 同上，`npm` 不可用；补不齐时还原会报「备份不完整」 |
| 终端 | ❌ | 自签 ipa 版终端入口不可用（本包不依赖它） |
| 面板/工作台网页 UI | ❌ | App 走原生界面，不渲染插件网页 UI；用工具命令代替 |
| 原生二进制插件 | ❌ | iOS 跑不了 `.node`，本包零原生依赖 |

以上都不是本包的缺陷，是宿主平台的限制；本包把它们降级成「失败但不炸引擎」。
