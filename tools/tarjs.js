// tar.gz 打包 / 解包（纯 Node，无外部命令、无子进程）。
// 用法：node untar.js <tgz> <目录>   或   import { untar } from './untar.js'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** 解开 tar.gz 到目录，返回文件数。 */
export function untar(tgzPath, destDir) {
  const tgz = zlib.gunzipSync(fs.readFileSync(tgzPath))
  let off = 0
  let count = 0
  while (off + 512 <= tgz.length) {
    const head = tgz.subarray(off, off + 512)
    if (head.every((b) => b === 0)) break
    let name = head.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
    const prefix = head.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
    if (prefix) name = prefix + '/' + name
    const size = parseInt(head.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8)
    const type = String.fromCharCode(head[156])
    const data = tgz.subarray(off + 512, off + 512 + size)
    off += 512 + Math.ceil(size / 512) * 512
    if (type !== '0' && type !== '\0') continue
    const target = path.join(destDir, name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, data)
    count++
  }
  return count
}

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

function walk(dir, rel = '', out = []) {
  for (const item of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${item.name}` : item.name
    if (item.isDirectory()) walk(dir, r, out)
    else if (item.isFile()) out.push(r)
  }
  return out
}

/** 把目录打成 tar.gz（ustar），可选加顶层前缀，返回 {files, bytes}。 */
export function pack(dir, outPath, prefix = '') {
  const files = walk(dir).sort()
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
  const gz = zlib.gzipSync(Buffer.concat(chunks), { level: 9 })
  fs.writeFileSync(outPath, gz)
  return { files: files.length, bytes: gz.length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...args] = process.argv.slice(2)
  if (cmd === 'untar') {
    const n = untar(args[0], args[1])
    console.log(`entries: ${n}`)
  } else if (cmd === 'pack') {
    const r = pack(args[0], args[1], args[2] || '')
    console.log(`${args[1]}: ${r.files} 个文件, ${r.bytes} 字节`)
  } else {
    console.error('用法: node untar.js <tgz> <目录> | node pack.js <目录> <输出.tgz> [前缀]')
    process.exit(1)
  }
}
