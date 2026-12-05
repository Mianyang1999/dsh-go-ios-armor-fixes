# dsh-go-combined-ios · iOS 修复版 1.3.5

DSH Go 手机版（iOS 自签）**破甲插件** `dsh-go-combined-ios` 的 iOS 适配修复版。

这个版本解决三个在 iPhone 上真实踩到的问题：

| 现象 | 根因 | 本版修复 |
|---|---|---|
| 装上破甲插件后**引擎一直卡在「启动中」**，App 里点「停止」都按不动 | 插件的 `cordis.patch.yml` 里有两个 MCP server row：路径指向不存在的脚本、`transport: stdio` 要 spawn 子进程（iOS 上直接抛 `ERR_OHOS_CHILD_PROCESS_UNAVAILABLE`）、超时还设成 **600 秒** | 删掉那两个 row |
| 引擎每次加载 profile 都报 `permission: composed sandbox and approval defaults match no preset` | 破甲把审批改成 `never`、执行器切到 `danger-full-access`，这个组合不在权限预设表里 → `permission-presets` 构造时抛错 | profile 里显式写 `defaultPreset` |
| 对话页挂红色横幅**「破甲异常 · 点开处理」**，面板显示「有 1 层没通过」 | 自检的 `pluginRegistered()` 硬编码上游包名 `dsh-go-unrestricted`，iOS 重打包版叫 `dsh-go-combined-ios` → 「运行时提示词注入」层永远判 broken | 两个包名都认 |
| 面板又提示**「有 4 条补丁需要处理」** | 注入层与引擎层两套补丁表改同一批文件（id 重叠 59 条），注入层看不到引擎层已经打过什么 | `patchAdvice()` 把这 4 条排除出待办 |
| `#18` / `#19` 两条 opt-in 补丁**文件已经改了，状态却显示 off** | iOS 版没有上游那个「把 opt-in 清单写进 state.json」的写入端，`applyPatches` 收不到清单 | 插件加载时设 `DSH_GO_OPT_IN`，apply 与 status 一致 |

另外顺手加固了三处 iOS 特有的坑：写死的旧容器路径、`unpack()` 去工作区找 payload 把整个包覆盖回去、`unpack()` 每次启动重写 134 个文件。

---

## 一、装上它

### 方式 A：从静态 registry 装（推荐）

仓库 `Mianyang1999/dsh-go-ios-registry` 的 `gh-pages` 分支就是 npm registry：

```
registry: https://mianyang1999.github.io/dsh-go-ios-registry/
target:   dsh-go-combined-ios@1.3.5
```

在 App 里装：**插件页 → 安装 → 填 registry 和包名**，或者让 agent 调：

```
plugin_manager(action=install_bundle,
               registry=https://mianyang1999.github.io/dsh-go-ios-registry/,
               target=dsh-go-combined-ios@1.3.5)
```

> ⚠️ **iOS 上请不要用 `install_bundle` 装本地目录** —— iOS 的插件管理器只接受注册表里的纯 JS 包，本地目录会被拒（`OHOS_PLUGIN_UNSUPPORTED`）。
> ⚠️ **更不要用 `install_bundle` 装远程包**：pnpm 会在 App 进程内跑，下载一慢就把整个引擎阻塞住（`ERR_PNPM_META_FETCH_FAIL: Package operation timed out`）。包已经在 registry 里就绪的情况下，让它下载通常几秒就完事；如果卡住，改用方式 B。

### 方式 B：离线落盘（App 侧插件管理器状态乱了时的稳妥路子）

引擎进程有 App 私有目录的写权限，App 的 shell 没有。用本仓库的 `tools/local-restore` 插件落盘：

1. 把 `dist/dsh-go-combined-ios-1.3.5.tgz` 放进工作区 `DSH-Go/` 目录
2. 在工作区 `DSH-Go/` 放一个 `install-request.json`：
   ```json
   { "tgz": "dsh-go-combined-ios-1.3.5.tgz", "name": "dsh-go-combined-ios", "strip": "package/" }
   ```
3. 触发插件重载（`plugin_manager` 关一下再开 `local-restore`）
4. 看 `DSH-Go/restore/install-log.txt` 确认落盘完成
5. **手工登记 profile**（这一步最容易漏，漏了就会出现「装上了又消失」）：
   - `~/.dsh/profiles/web/package.json` 的 `dependencies` 加 `"dsh-go-combined-ios": "1.3.5"`
   - 同一文件的 `dsh.profile.bundles` 数组加 `"dsh-go-combined-ios"`
6. 重启引擎

### 方式 C：给官方版自己打补丁

`patches/` 下四份 unified diff 就是全部改动，对官方 1.3.3 应用即可：

```sh
for p in patches/*.patch; do git apply "$p"; done
```

打完后按方式 B 重新打包（`tools/pack.js`）：

```sh
node tools/pack.js <改好的目录> dsh-go-combined-ios-1.3.5.tgz package
```

---

## 二、怎么确认装对了

打开**破甲**面板，按这个清单对：

| 看什么 | 应该是 |
|---|---|
| 破甲 | **ON ✓**，引擎层开 |
| 补丁 | **72/72**，100% ✓ |
| 没通过 | **0 层**（以前是 1 层） |
| 待办 | **0 条**（以前是 4 条） |
| 状态条 | 不再挂「破甲异常 · 点开处理」 |
| 体检 | 全过 |

命令行确认（引擎侧）：

```sh
# 引擎层补丁状态
node -e "import('<插件目录>/lib/engine.js').then(m=>m.status({})).then(s=>console.log(s.applied+'/'+s.total, 'missing', s.missing, 'drifted', s.drifted))"

# 插件自检（逐层）
node -e "import('<插件目录>/lib/selfcheck.js').then(m=>m.selfCheck(undefined,undefined,{})).then(r=>console.log(r.state, JSON.stringify(r.summary)))"
```

期望输出：

```
72/72 missing 0 drifted 0
ok {"host":{"passed":20,"total":20},"runtime":{"passed":1,"total":1},"config":{"passed":1,"total":1},"broken":{"layers":0}}
```

**注意**：沙箱档（`danger-full-access`）和「运行时提示词注入」只对**新对话**生效。当前对话是在插件装上之前创建的，它的沙箱投影仍锁在旧档；发 `/permission danger-full-access` 可以就地切。

---

## 三、仓库里有什么

```
README.md                     本文件
CHANGELOG.md                  变更记录
LICENSE                      AGPL-3.0（与上游包一致）
src/                         修好的完整插件源码（137 个文件，含重打过的 payload.tgz）
dist/
  dsh-go-combined-ios-1.3.5.tgz   可直接安装的包（标准 npm 布局，package/ 前缀）
patches/                              官方 1.3.3 → 1.3.5 的完整差异，可直接 git apply
  01-cordis-patch-移除卡启动的MCP-server-技能目录改运行时求值.patch
  02-index-unpack加固与opt-in清单.patch
  03-selfcheck-认得iOS重打包后的包名.patch
  04-面板待办排除引擎层负责的4条.patch
tools/
  pack.js                    目录 → tar.gz（ustar 格式）
  untar.js                   tar.gz → 目录
  local-restore/             引擎侧小插件：解包恢复 / 离线安装 / 补丁状态诊断
docs/
  破甲插件-启动卡住-修复说明.md    完整排查记录（现场证据、源码行号、实测数据）
```

`payload.tgz` 在 `src/` 里也同步改过 —— 它内含 `cordis.patch.yml`、`lib/selfcheck.js`、`lib/core/lib/tools.js`，不重打的话插件启动时会用旧内容覆盖掉修复。

---

## 四、坑是怎么找到的

完整过程见 [`docs/破甲插件-启动卡住-修复说明.md`](docs/破甲插件-启动卡住-修复说明.md)，要点是**不靠推断，靠现场证据**：

- 诊断包 `summary.json` 里 `runtime.phase = starting`、`connection.state = disconnected`、`launchFailureReason = null` → 不是崩溃，是卡住
- `engine.log` 只有 4 行 `[dsh-purge]` 补丁日志 → 补丁流程跑完了，引擎随后再无输出
- 引擎内实测补丁扫描耗时（`status()` 4946 ms、`ensure({dryRun})` 85 ms）→ **排除**「补丁扫描太慢」
- 沙盒内实测 `unpack()` 耗时（gunzip 6 ms + 写 134 文件 319 ms）→ **排除**「自解包太慢」
- 逐行读 `cordis.patch.yml` → 找到两个指向不存在脚本的 MCP row、写死的旧容器 UUID
- 引擎内调插件自己的 `selfCheck()` 拿逐层状态 → 精确到「运行时提示词注入」这一层，再读源码定位到 `pluginRegistered()` 的包名硬编码

两个自测脚本也一并留着：

- `tools/pack.js` / `tools/untar.js` —— 纯 Node 实现，不依赖任何外部命令（iOS 上没有 `tar`/`unzip`，子进程也起不了）
- `tools/local-restore` —— 跑在引擎进程里，能读 App 私有目录，用来把导出包解出来、把修好的包离线装回去、并读出插件的实时补丁状态

---

## 五、上游与致谢

- 破甲插件本体来自 [`dsh-go-purge`](https://github.com/NANA7MI0/dsh-purge-go)（提示词注入层 + `purge_*` 工具 + 87 条补丁表）与 [`dsh-go-unrestricted`](https://github.com/lingsmallcode/dshgo-purge)（三套 agent 预设、面板、自检、引擎补丁引擎）
- iOS 重打包与本适配：Mianyang1999
- 本仓库的 iOS 修复版沿用上游的 AGPL-3.0 许可

## 六、许可

AGPL-3.0，见 [`LICENSE`](LICENSE)。
