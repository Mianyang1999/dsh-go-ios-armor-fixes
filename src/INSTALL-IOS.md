# 安装（iOS 自签版）

## 0 · 前置

- DSH Go iOS 自签版已装好，本机引擎在跑（引擎 `dsh 0.2.2-rc.1`）
- 本包要求：dsh `>=0.2.2-rc.1 <0.2.3`、node `>=22.19`
- iOS 安装器只认 **HTTPS 注册表上的纯 JS 包**（无安装脚本、零原生依赖）——本包满足

## 1 · 装

```bash
# 用 plugin_manager 装（App 内调用，或让宿主 agent 代劳）
plugin_manager(action=install_bundle,
               registry=https://Mianyang1999.github.io/dsh-go-ios-registry/,
               target=dsh-go-combined-ios@1.3.0)
```

或在 App 的「设置 › 插件」里按包名安装：registry 填上面的 URL，包名 `dsh-go-combined-ios`，版本 `1.3.0`。

## 2 · 换装（从 1.2.3 升上来）

两个包会插入**同一组预设 row**（preset-unrestricted / preset-unrestricted-child-b5beb73b2d / preset-redteam）。
并存的结果不是「多一套预设」，而是**注入打两遍、工具出两套**。

```bash
plugin_manager(action=remove_bundle, target=dsh-go-combined-ios)   # 先移除旧的 1.2.3
plugin_manager(action=install_bundle,
               registry=https://Mianyang1999.github.io/dsh-go-ios-registry/,
               target=dsh-go-combined-ios@1.3.0)
```

## 3 · 重启引擎

插件只在引擎启动时加载：**完全退出 App 再打开**（不是切后台）。

## 4 · 验收

```bash
purge_status                 # 注入层：开 / 正文体积；补丁层：生效条数
purge_patch_apply {"mode":"probe"}    # 只扫不改：看 87 条的命中分布
purge_patch_apply {"mode":"apply"}    # 打补丁（改前自动备份）
```

判据：

- 预设下拉里出现「无限制模式 / 无限制模式 · 子任务 / 红队模式」三条且都可选（红队不再是「不可用」）
- 补丁层：手机适用条目全绿（桌面专属的 no_pkg 不计入分母）
- 面板：破甲 / 演练台 / 技能库 / 破甲状态四个面板都能打开

## 5 · 退回

```bash
plugin_manager(action=remove_bundle, target=dsh-go-combined-ios)
purge_patch_apply {"mode":"restore"}     # 补丁层还原
```

再装回旧版：用旧 registry `https://shiyichen413-ops.github.io/dsh-go-ios-purge/` 的
`dsh-go-combined-ios@1.2.3`（本项目仓库只发布 1.3.0）。
