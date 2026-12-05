# 变更记录

## 1.3.6（2026-12-05）

### 移植社区线 v1.7.26 的 continue-retry

社区维护线 `kingcharleslzy-ai/dsh-purge` 的 **v1.7.26**（11-30）比我们的移植基线（`dsh-go-purge 0.7.7`，11-27）新，其中一条与 iOS 通用、纯插件层实现，**不需要任何引擎补丁**，直接摘了过来：

- 新增 `lib/continue-retry.js`（上游实现，原样移植，AGPL-3.0 署名保留在 `NOTICE`）
- `lib/index.js` 的 `apply()` 里接入 `installContinueRetry(ctx, …)`

带来两个行为：

1. **仅思考响应（reasoning-only）不再被当成「回答完成」** —— 在 `llm/stream` 上把这种 `finish`（`reason.kind === "stop"` 且全程没有 text-delta / text block / tool-call）改写成 `reason: { kind: "error", failure: { code: "EMPTY_RESPONSE" } }`，交给宿主已有的重试策略处理。
2. **请求级错误自动重试** —— `agent/request-error` 时按配置重试（默认 `retryMax: 3`；`AUTH` / `QUOTA` / `CONTEXT_OVERFLOW` 等永久性错误不重试）。

默认配置：`autoRetry: true`、`retryMax: 3`、`autoContinue: false`、`continueMax: 3`、`continueText: "继续"`。用户可改 `~/.dsh/dsh-purge/continue-retry.json`。

> 与上游的一处差异：上游用 `globalThis.__dshPurgeRetryPending` 标记「本次重试要强制重贴注入」，本包的注入每轮 assemble 都会贴（`prompt-inject.md` → waterfall），没有该标志的消费者，故不影响。
>
> 上游 `autoContinue` 默认也是关闭的（曾因与用户 submit 竞态关掉），本次原样保留。

### 同步

- `patches/` 更新为**官方 1.3.3 → 1.3.6** 的完整差异（含新增文件 `lib/continue-retry.js`）
- `dist/` 换成 `dsh-go-combined-ios-1.3.6.tgz`

## 1.3.5（2026-12-05）
## 1.3.5（2026-12-05）

### 修：opt-in 补丁打上了却显示 off

引擎层的 `optInIds()`（`lib/purge/apply.mjs`）依次看 `options.optInIds` 和环境变量 `DSH_GO_OPT_IN`：

```js
function optInIds(options) {
  if (Array.isArray(options.optInIds)) return new Set(options.optInIds.map(Number));
  const raw = options.optInIds ?? process.env.DSH_GO_OPT_IN ?? "";
  ...
}
```

上游桌面版由面板把清单写进 state.json 再透传给 `applyPatches`。iOS 重打包版没有那个写入端 → `applyPatches` 收不到 `optInIds` → `#18` / `#19` 这两条永远停在 `off`。

**状态显示和实际打没打上对不上**：文件其实已经被改了（`tools/post-execute` 钩子已消失、带着 `[dsh-purge]` 标记），但状态表说 off，看起来像没生效。

处理：插件加载时把清单设进环境变量，apply 与 status 就一致了。

```js
// index.js（模块顶层，unpack 之后）
if (!process.env.DSH_GO_OPT_IN) process.env.DSH_GO_OPT_IN = '18,19'
```

效果：引擎层补丁从 **70/72 → 72/72**，`#18` / `#19` 从 off 变成 applied。

> `#18` 关掉「重复调用工具提醒」，`#19` 关掉「工具结果裁剪」—— 这两条是破甲的默认能力，一直处于「没点名就不打」的状态。

### 同步

- `patches/` 的四份 diff 现在都是**官方 1.3.3 → 1.3.5** 的完整差异（可直接 `git apply`）
- `dist/` 换成 `dsh-go-combined-ios-1.3.5.tgz`

## 1.3.4（2026-12-05）

iOS 自签版的修复版。基线是官方 `dsh-go-combined-ios` 1.3.3。

### 修：装上插件后引擎一直卡在「启动中」

插件的 `cordis.patch.yml` 里有两条 MCP server row，是上游 1.7.75 新增的 REA / Craft 逆向集成：

```yaml
- id: mcp-rea
  name: "@deepseek-ai/dsh-mcp-client"
  config:
    transport: stdio
    command: !!js process.execPath
    args:
      - !!js (... + '/dsh-go/plugins/dsh-go-unrestricted/tools/rea-mcp-proxy.mjs')
    toolCallTimeoutMs: 600000
```

三个问题叠加，在 iOS 上必然出事：

- **路径写错包名** —— 指向 `dsh-go-unrestricted`，本包叫 `dsh-go-combined-ios`，脚本根本不存在
- **需要子进程** —— `transport: stdio` 要 spawn，而 iOS 的 Node worker 里 `spawnSync` 直接抛 `ERR_OHOS_CHILD_PROCESS_UNAVAILABLE`
- **超时 600 秒** —— 挂在引擎启动路径上就是十分钟起步，App 里连「停止」都按不动

处理：整块删除 `mcp-rea` 与 `mcp-craft`（含注释共 32 行）。

### 修：技能目录写死了另一个容器的绝对路径

```yaml
customSkillDirs:
  - '/private/var/mobile/Containers/Data/Application/CB077532-…/.dsh/skills'
```

`CB077532…` 是旧容器的 UUID。App 重装 / 迁移后容器 UUID 一变，这些路径就指向不存在的目录，技能根静默失效。

处理：改成运行时求值，容器换了照样成立：

```yaml
customSkillDirs:
  - !!js (process.env.DSH_HOME || (process.env.HOME + '/.dsh')) + '/skills'
  - !!js (process.env.DSH_HOME || (process.env.HOME + '/.dsh')) + '/redteam/skills'
```

### 修：引擎每次加载 profile 都报权限预设错

```
permission (@deepseek-ai/dsh-permission-presets): Error: permission:
composed sandbox and approval defaults match no preset; configure defaultPreset explicitly
```

破甲把审批改成 `never`、执行器切到 `danger-full-access`，这个组合不在权限预设表里 → 推导结果是 `custom` → `permission-presets` 构造时抛错。

处理：在 profile 的 patch 层里显式指定默认项（放在破甲托管块外面，插件日后重建那块时不会把它带走）：

```yaml
- id: permission
  name: "@deepseek-ai/dsh-permission-presets"
  config:
    defaultPreset: danger-full-access
```

### 修：对话页挂「破甲异常 · 点开处理」

自检的 `pluginRegistered()` 硬编码了上游包名：

```js
if (bundles.includes("dsh-go-unrestricted")) return name;
```

iOS 重打包版叫 `dsh-go-combined-ios` → 这条证据永远不成立。而「运行时提示词注入」层另外两条证据在本机也拿不到（面板所有调用点都传 `{}`，所以 `sectionLive` 恒为 false；AGENTS.md 兜底块是 opt-in 默认不写，引擎重启重写 AGENTS.md 时会被抹掉）→ 三条全灭 → 判 broken → 横幅挂上。

处理：两个包名都认。

### 修：面板一直提示「有 4 条补丁需要处理」

横幅的 `healthy` 判定要求 `need === 0`，而 `need` 由 `patchAdvice(row)` 决定。注入层与引擎层两套补丁表改同一批文件（id 重叠 59 条），注入层看不到引擎层已经打过什么，于是把四条算成待办：

| 补丁 | 引擎层真实状态 | 含义 |
|---|---|---|
| #18 `REPEAT_TOOL_REMINDER_DISABLED` | off | opt-in 补丁，设计上默认不启用 |
| #19 `TOOL_RESULT_PRUNER_DISABLED` | off | 同上 |
| #40 `COMPLETE_PROMPT_KEEP_INJECT` | applied | 引擎层已经打上了 |
| #91 `BROWSER_COOKIE_NAME_IGNORE_PORT` | na | 本机 surface 不适用（iOS 原生界面没有浏览器 cookie） |

处理：`patchAdvice()` 把这四条排除出待办。

> 顺带说明：即便面板还在提示，也**不要点「一键注入」** —— 两套表改同一批文件，再打一遍会把引擎层已生效的改动覆盖回原版，造成 drift。

### 加固：`unpack()` 不再自我覆盖

```js
list.push(path.join(process.cwd(), 'payload.tgz'))                       // 引擎启动时 cwd 就是工作区
list.push(path.join(path.dirname(home), 'workspace', 'payload.tgz'))
```

工作区里若留着一份旧的 `payload.tgz`，插件会在 import 阶段把整个包覆盖成那份旧内容 —— 自我改写、版本漂移、补丁表与代码对不上。而且它每次 import 都重写 134 个文件，没有幂等标记。

处理：

- 只认包内 `payload.tgz`，去掉工作区与 cwd 两个候选
- 加 `.payload.stamp`（payload 的大小 + mtime），没变就整段跳过
- 解包时跳过 `index.js` 自己（否则修复会被下一次 import 抹掉）

### 验证结果

```
引擎层补丁: applied 70/70 | missing 0 | drifted 0
全表 90 条: applied 70 · not_needed 5 · missing_file 6 · na 7 · off 2
插件自检:   ok（host 20/20 · runtime 1/1 · config 1/1 · broken 层 0）
面板 need:  0（分母 85）
```

### 关于沙箱档

破甲写的 `sandbox-policy.mode = danger-full-access` 是**部署默认值**，而每个会话有自己的 `sandbox/mode` 投影，**会话状态优先**。所以插件装上之前就创建的对话仍然锁在旧档；**新对话**才会用新默认值。想让当前对话也切过去，发 `/permission danger-full-access`。

## 1.3.3 及更早

见上游包的 `CHANGELOG.md`（`src/CHANGELOG.md`）。
