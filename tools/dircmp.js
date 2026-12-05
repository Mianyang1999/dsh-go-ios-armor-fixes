// 比较两个目录，列出内容不同的文件（macOS 的 diff 没有 -r）。
import fs from 'node:fs'
import path from 'node:path'

const [a, b] = process.argv.slice(2)

function walk(dir, rel = '', out = new Map()) {
  for (const item of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${item.name}` : item.name
    if (item.isDirectory()) walk(dir, r, out)
    else out.set(r, item.name)
  }
  return out
}

const left = walk(a)
const right = walk(b)
const onlyA = [...left.keys()].filter((k) => !right.has(k))
const onlyB = [...right.keys()].filter((k) => !left.has(k))
const changed = [...left.keys()].filter((k) => right.has(k) && !fs.readFileSync(path.join(a, k)).equals(fs.readFileSync(path.join(b, k))))

if (onlyA.length) console.log('只在原版:', onlyA.join(', '))
if (onlyB.length) console.log('只在修好版:', onlyB.join(', '))
if (changed.length) console.log('内容不同:\n  ' + changed.join('\n  '))
console.log(`\n统计：原版 ${left.size} 个文件，修好版 ${right.size} 个文件，差异 ${changed.length} 个`)
