// 把一个目录打成 tar.gz（ustar 格式），可选 gzip。
// 用法: node pack.js <目录> <输出.tgz> [顶层前缀]
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const dir = process.argv[2]
const out = process.argv[3]
const prefix = process.argv[4] || ''

function header(name, size, mtime, type) {
  const buf = Buffer.alloc(512)
  buf.write(name.slice(0, 100), 0, 'utf8')
  buf.write('000644 \0', 100, 'utf8')
  buf.write('000000 \0', 108, 'utf8')
  buf.write('000000 \0', 116, 'utf8')
  buf.write(size.toString(8).padStart(11, '0') + '\0', 124, 'ascii')
  buf.write(Math.floor(mtime).toString(8).padStart(11, '0') + '\0', 136, 'ascii')
  buf.write('        ', 148, 'ascii')
  buf.write(type, 156, 'ascii')
  buf.write('ustar\0', 257, 'ascii')
  buf.write('00', 263, 'ascii')
  buf.write('dsh', 265, 'utf8')
  buf.write('dsh', 297, 'utf8')
  let sum = 0
  for (const byte of buf) sum += byte
  buf.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii')
  return buf
}

function walk(base, rel, files) {
  for (const item of fs.readdirSync(path.join(base, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const childRel = rel ? `${rel}/${item.name}` : item.name
    if (item.isDirectory()) walk(base, childRel, files)
    else if (item.isFile()) files.push(childRel)
  }
  return files
}

const files = walk(dir, '', [])
const chunks = []
for (const rel of files) {
  const data = fs.readFileSync(path.join(dir, rel))
  const st = fs.statSync(path.join(dir, rel))
  chunks.push(header(prefix ? `${prefix}/${rel}` : rel, data.length, st.mtimeMs / 1000, '0'))
  chunks.push(data)
  const pad = (512 - (data.length % 512)) % 512
  if (pad) chunks.push(Buffer.alloc(pad))
}
chunks.push(Buffer.alloc(1024))
const tar = Buffer.concat(chunks)
fs.writeFileSync(out, zlib.gzipSync(tar, { level: 9 }))
console.log(`${out}: ${files.length} 个文件, ${fs.statSync(out).size} 字节`)
