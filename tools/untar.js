// 解开 registry 上的 tgz（gzip + tar），列出内容，便于比对补丁与自举逻辑。
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const src = process.argv[2]
const dest = process.argv[3]
const buf = zlib.gunzipSync(fs.readFileSync(src))

const out = []
let offset = 0
while (offset + 512 <= buf.length) {
  const header = buf.subarray(offset, offset + 512)
  if (header.every(b => b === 0)) break
  const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
  const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
  const sizeField = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim()
  const size = parseInt(sizeField, 8) || 0
  const type = String.fromCharCode(header[156])
  offset += 512
  const full = prefix ? `${prefix}/${name}` : name
  const body = buf.subarray(offset, offset + size)
  offset += Math.ceil(size / 512) * 512
  if (type === '0' || type === '\0') {
    const target = path.join(dest, full)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, body)
    out.push({ full, size })
  } else if (type === '5') {
    out.push({ full, size, dir: true })
  }
}

out.sort((a, b) => a.full.localeCompare(b.full))
console.log(`entries: ${out.length}, files: ${out.filter(o => !o.dir).length}`)
for (const item of out) {
  if (item.dir) continue
  console.log(`${String(item.size).padStart(9)}  ${item.full}`)
}
