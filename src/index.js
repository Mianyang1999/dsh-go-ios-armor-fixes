// dsh-go-combined-ios 1.3.2 —— iOS 自签版破甲合并包
//
//   lib/core/   dsh-go-purge 0.7.7：提示词注入层 + purge_* 工具 + 87 条补丁表
//   lib/        dsh-go-unrestricted 1.7.75：三套 agent 预设、面板、自检、引擎补丁引擎
//
// 默认只有 core 的补丁表会被 apply；unrestricted 的补丁走它自己的面板/CLI，不自动跑。
// iOS 自签版适配：
//   · 无子进程 —— 补丁在进程内跑，execFile 相关调用走兜底
//   · 引擎树探测 —— 引擎在 <App>/Library/Application Support/dsh-runtime/tree/node_modules/@deepseek-ai
//   · DSH_HOME 字面量 —— 上游写死的 /root/.dsh 全部换成这台机器的真实路径
//   · anchor-gate 移除 —— iOS 上没有该文件，留着整条红队预设会 broken
//   · 补丁表相对路径 —— core.mjs 与 patches.json 的相对层级按本布局对齐
//
// 装载：宿主把本包以 npm 包形式安装到 profile 的 node_modules/ 下。
// 随包文件（lib/、presets/、assets/、cordis.patch.yml 等）随安装落盘。
// 若其中有文件缺失或版本偏旧，入口在 import 时从 payload.tgz 自解包覆盖补齐 ——
// 解包是幂等的：每次 import 都按 payload 的内容重写一遍，保证磁盘上的代码与 payload 一致。
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

/**
 * payload.tgz 的候选位置。
 *
 * [iOS-fix] 只认包内那一份。上游还会退而去找「当前工作目录」和「DSH_HOME 同级的 workspace」，
 * 那是危险来源：引擎启动时 cwd 就是工作区，工作区里若留着一份旧的 payload.tgz，插件会在
 * import 阶段把整个包覆盖成那份旧内容 —— 自我改写、版本漂移、补丁表与代码对不上。
 */
function payloadCandidates() {
  return [path.join(here, 'payload.tgz')]
}

/** payload 指纹：大小 + mtimeMs，用于判断是否需要重新解包。 */
function payloadStamp(file) {
  try {
    const st = fs.statSync(file)
    return `${st.size}:${st.mtimeMs}`
  } catch {
    return ''
  }
}

/**
 * 从 payload.tgz 解出全部随包文件到包根目录（覆盖同名的旧文件）。
 * 幂等：payload 没变就整段跳过，不在引擎启动路径上反复重写 130+ 个文件。
 */
function unpack() {
  for (const candidate of payloadCandidates()) {
    const stamp = payloadStamp(candidate)
    if (!stamp) continue
    const marker = path.join(here, '.payload.stamp')
    try {
      if (fs.readFileSync(marker, 'utf8').trim() === stamp) return true
    } catch { /* 没标记就照常解一次 */ }
    let tgz
    try { tgz = zlib.gunzipSync(fs.readFileSync(candidate)) } catch { continue }
    let off = 0
    while (off + 512 <= tgz.length) {
      const h = tgz.subarray(off, off + 512)
      if (h.every((b) => b === 0)) break
      let name = h.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
      const prefix = h.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
      if (prefix) name = prefix + '/' + name
      const size = parseInt(h.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8)
      const type = String.fromCharCode(h[156])
      const data = tgz.subarray(off + 512, off + 512 + size)
      off += 512 + Math.ceil(size / 512) * 512
      if (type !== '0' && type !== '\0') continue
      // 入口自己不被 payload 覆盖：否则这次修复会被下一次 import 抹掉。
      if (name === 'index.js') continue
      const target = path.join(here, name)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, data)
    }
    try { fs.writeFileSync(marker, stamp + '\n') } catch { /* 标记写不进去就下次再解一次 */ }
    return true
  }
  return false
}

unpack()

// [iOS-fix] #18 / #19 这类 opt-in 补丁要「点名才打」：引擎层的 inspectPatches /
// applyPatches 都从 DSH_GO_OPT_IN 读这份清单（见 lib/purge/apply.mjs 的 optInIds()）。
// 上游桌面版由面板写进 state.json 再透传，iOS 这边没有那个写入端 —— 于是
// applyPatches 收不到 optInIds，这两条永远停在 off，状态和实际打没打上对不上。
// 在插件加载时把清单设进环境变量，apply 和 status 就一致了。
if (!process.env.DSH_GO_OPT_IN) process.env.DSH_GO_OPT_IN = '18,19'

const core = await import('./lib/core/index.js')
const panel = await import('./lib/index.js')

export const name = 'dsh-go-combined-ios'

const union = (a = [], b = []) => [...new Set([...(a || []), ...(b || [])])]
export const inject = union(core.inject, panel.inject)
export const reusable = false

export function apply(ctx, config = {}) {
  const cfg = config || {}
  const jobs = []
  if (typeof core.apply === 'function') jobs.push(core.apply(ctx, cfg.purge && typeof cfg.purge === 'object' ? cfg.purge : cfg))
  if (typeof panel.apply === 'function') jobs.push(panel.apply(ctx, cfg.panel && typeof cfg.panel === 'object' ? cfg.panel : cfg))
  return Promise.all(jobs)
}
