// 生成 registry 的包索引 JSON：在现有索引上加新版本条目。
// 用法: node publish-index.js <现有索引.json> <tgz路径> <版本号> <说明>
import fs from 'node:fs'
import crypto from 'node:crypto'

const [indexPath, tgzPath, version, note] = process.argv.slice(2)

const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
const tgz = fs.readFileSync(tgzPath)
const pkg = JSON.parse(fs.readFileSync('armor-fixed/package.json', 'utf8'))

const shasum = crypto.createHash('sha1').update(tgz).digest('hex')
const integrity = 'sha512-' + crypto.createHash('sha512').update(tgz).digest('base64')

const entry = { ...pkg }
delete entry.version
entry.version = version
entry.dist = {
  tarball: `https://mianyang1999.github.io/dsh-go-ios-registry/-/dsh-go-combined-ios-${version}.tgz`,
  shasum,
  integrity,
}
if (note) entry.dshIosFix = note

index.versions = index.versions || {}
index.versions[version] = entry
index['dist-tags'] = index['dist-tags'] || {}
index['dist-tags'].latest = version
index.time = index.time || {}
index.time[version] = new Date().toISOString()

fs.writeFileSync('registry-index.json', JSON.stringify(index, null, 2) + '\n')
console.log('版本:', version)
console.log('shasum:', shasum)
console.log('integrity:', integrity)
console.log('tarball:', entry.dist.tarball)
console.log('现有版本:', Object.keys(index.versions).join(', '))
console.log('最新:', index['dist-tags'].latest)
