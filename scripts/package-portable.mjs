#!/usr/bin/env node
/**
 * Pack the release executable into a portable zip.
 * Run after `npm run tauri build -- --bundles msi` (or use `npm run build:release`).
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

function dosTimestamp(date) {
  const year = Math.max(date.getFullYear(), 1980)
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

function buildZip(entries) {
  const { time: dosTime, day: dosDate } = dosTimestamp(new Date())
  const localParts = []
  const centralParts = []
  let offset = 0

  for (const { name, data } of entries) {
    const nameBuffer = Buffer.from(name, 'utf8')
    const compressed = zlib.deflateRawSync(data, { level: 9 })
    const crc = zlib.crc32(data)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(dosTime, 10)
    local.writeUInt16LE(dosDate, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuffer.length, 26)
    local.writeUInt16LE(0, 28)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(dosTime, 12)
    central.writeUInt16LE(dosDate, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuffer.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)

    localParts.push(local, nameBuffer, compressed)
    centralParts.push(central, nameBuffer)
    offset += local.length + nameBuffer.length + compressed.length
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, ...centralParts, eocd])
}

const root = path.resolve(import.meta.dirname, '..')
const tauriConfigPath = path.join(root, 'src-tauri', 'tauri.conf.json')
const tauriConfig = JSON.parse(fs.readFileSync(tauriConfigPath, 'utf8'))
const cargoToml = fs.readFileSync(path.join(root, 'src-tauri', 'Cargo.toml'), 'utf8')
const binaryName = cargoToml.match(/^name\s*=\s*"([^"]+)"/m)?.[1] ?? 'prompt-box'

const version = tauriConfig.version
const exePath = path.join(root, 'src-tauri', 'target', 'release', `${binaryName}.exe`)
if (!fs.existsSync(exePath)) {
  console.error(`未找到可执行文件 ${exePath}，请先运行 npm run tauri build -- --bundles msi`)
  process.exit(1)
}

const outDir = path.join(root, 'src-tauri', 'target', 'release', 'bundle', 'portable')
const zipPath = path.join(outDir, `${tauriConfig.productName}_${version}_x64_portable.zip`)
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(zipPath, buildZip([{ name: `${binaryName}.exe`, data: fs.readFileSync(exePath) }]))

console.log(`Portable zip: ${zipPath}`)
