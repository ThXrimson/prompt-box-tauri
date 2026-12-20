#!/usr/bin/env node
/**
 * Migrate prompts filed under one prompt tag (default: 模型) into Model records.
 *
 * Defaults to a dry run. Close Prompt Box before using --apply: the app keeps
 * the whole data directory in memory and would overwrite these files on save.
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

function usage() {
  console.log(`用法:
  node scripts/migrate-model-prompts.mjs [选项]

选项:
  --data <目录>        数据目录；默认取 PROMPT_BOX_DATA_DIR 或应用 config.json
  --tag <名称>         来源提示词标签，默认「模型」
  --apply              写入文件；不加时只预演
  --delete-prompts     迁移成功后删除这些提示词（示例会保留）
  --update-existing    同名模型已存在时，补全空来源、合并标签与示例
  -h, --help           显示帮助

示例:
  npm run migrate:models
  npm run migrate:models -- --apply
  npm run migrate:models -- --apply --delete-prompts

字段映射:
  模型名        <- prompt.text
  来源          <- prompt.source
  示例          <- prompt.exampleIds
  标签          <- prompt 的其它标签（排除作为迁移入口的标签）
  推荐推理参数  <- 留空，迁移后手动填写`)
}

function parseArgs(argv) {
  const options = {
    dataDir: process.env.PROMPT_BOX_DATA_DIR ?? '',
    tagName: '模型',
    apply: false,
    deletePrompts: false,
    updateExisting: false,
  }

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--data') {
      options.dataDir = argv[++index] ?? ''
    } else if (arg.startsWith('--data=')) {
      options.dataDir = arg.slice('--data='.length)
    } else if (arg === '--tag') {
      options.tagName = argv[++index] ?? ''
    } else if (arg.startsWith('--tag=')) {
      options.tagName = arg.slice('--tag='.length)
    } else if (arg === '--apply') {
      options.apply = true
    } else if (arg === '--delete-prompts') {
      options.deletePrompts = true
    } else if (arg === '--update-existing') {
      options.updateExisting = true
    } else if (arg === '--help' || arg === '-h') {
      usage()
      process.exit(0)
    } else {
      console.error(`未知参数: ${arg}`)
      usage()
      process.exit(2)
    }
  }

  if (!options.dataDir) {
    const repoRoot = path.resolve(import.meta.dirname, '..')
    const configCandidates = [
      path.join(repoRoot, 'src-tauri', 'target', 'release', 'config.json'),
      path.join(repoRoot, 'src-tauri', 'target', 'debug', 'config.json'),
      process.env.APPDATA
        ? path.join(process.env.APPDATA, 'com.thxrimson.prompt-box', 'config.json')
        : '',
    ]
    const configPath = configCandidates.find((candidate) => candidate && fs.existsSync(candidate))
    if (configPath) {
      try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
        options.dataDir = config.dataDir ?? ''
      } catch (error) {
        console.error(`读取配置失败 ${configPath}: ${error.message}`)
      }
    }
  }

  if (!options.dataDir) {
    console.error('未找到数据目录。请用 --data 指定，或设置 PROMPT_BOX_DATA_DIR。')
    process.exit(2)
  }
  if (!options.tagName.trim()) {
    console.error('--tag 不能为空。')
    process.exit(2)
  }
  options.dataDir = path.resolve(options.dataDir)
  options.tagName = options.tagName.trim()
  return options
}

function readJson(file, fallback) {
  if (!fs.existsSync(file)) {
    if (fallback !== undefined) {
      return fallback
    }
    throw new Error(`文件不存在: ${file}`)
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`解析失败 ${file}: ${error.message}`)
  }
}

function writeJson(file, value) {
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

function unique(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.length > 0))]
}

function formatModels(models) {
  return models
    .map((model) => {
      const tags = model.tags.length > 0 ? model.tags.join(', ') : '-'
      const source = model.source ? model.source : '-'
      return `  + ${model.name}  tags=${tags}  examples=${model.exampleIds.length}  source=${source}`
    })
    .join('\n')
}

function main() {
  const options = parseArgs(process.argv.slice(2))
  const promptFile = path.join(options.dataDir, 'prompt.json')
  const tagFile = path.join(options.dataDir, 'tag.json')
  const modelFile = path.join(options.dataDir, 'model.json')

  const prompts = readJson(promptFile)
  const tags = readJson(tagFile)
  const models = readJson(modelFile, [])
  if (!Array.isArray(prompts) || !Array.isArray(tags) || !Array.isArray(models)) {
    throw new Error('prompt.json / tag.json / model.json 需要是 JSON 数组。')
  }

  const containerTag = tags.find((tag) => tag.text === options.tagName)
  if (!containerTag) {
    console.error(`没有找到标签「${options.tagName}」。现有标签:`)
    console.error(tags.map((tag) => `  - ${tag.text}`).join('\n'))
    process.exit(1)
  }

  const tagById = new Map(tags.map((tag) => [tag.id, tag]))
  const modelByName = new Map(models.map((model) => [model.name, model]))
  const selected = prompts.filter(
    (prompt) => Array.isArray(prompt.tagIds) && prompt.tagIds.includes(containerTag.id),
  )

  const now = Date.now()
  const created = []
  const updated = []
  const skippedExisting = []
  const skippedEmpty = []
  const migratedPromptIds = new Set()

  for (const prompt of selected) {
    const name = typeof prompt.text === 'string' ? prompt.text.trim() : ''
    if (!name) {
      skippedEmpty.push(prompt.id)
      continue
    }

    const promptTags = unique(
      (Array.isArray(prompt.tagIds) ? prompt.tagIds : [])
        .map((id) => tagById.get(id)?.text)
        .filter((text) => text !== undefined && text !== options.tagName),
    )
    const exampleIds = unique(Array.isArray(prompt.exampleIds) ? prompt.exampleIds : [])
    const source = typeof prompt.source === 'string' ? prompt.source.trim() : ''
    const existing = modelByName.get(name)

    if (existing) {
      if (!options.updateExisting) {
        skippedExisting.push(name)
        continue
      }
      const nextTags = unique([...(Array.isArray(existing.tags) ? existing.tags : []), ...promptTags])
      const nextExamples = unique([
        ...(Array.isArray(existing.exampleIds) ? existing.exampleIds : []),
        ...exampleIds,
      ])
      const nextSource = existing.source || source
      const changed =
        nextTags.length !== (existing.tags?.length ?? 0) ||
        nextExamples.length !== (existing.exampleIds?.length ?? 0) ||
        nextSource !== (existing.source ?? '')
      if (!changed) {
        skippedExisting.push(name)
        continue
      }
      existing.tags = nextTags
      existing.exampleIds = nextExamples
      existing.source = nextSource
      existing.updateTime = now
      updated.push(existing)
      migratedPromptIds.add(prompt.id)
      continue
    }

    const model = {
      id: randomUUID(),
      name,
      source,
      tags: promptTags,
      exampleIds,
      inferenceParams: '',
      createTime: typeof prompt.createTime === 'number' ? prompt.createTime : now,
      updateTime: typeof prompt.updateTime === 'number' ? prompt.updateTime : now,
    }
    models.push(model)
    modelByName.set(name, model)
    created.push(model)
    migratedPromptIds.add(prompt.id)
  }

  console.log(`数据目录: ${options.dataDir}`)
  console.log(`入口标签: ${options.tagName} (${containerTag.id})`)
  console.log(`命中提示词: ${selected.length}`)
  console.log(`将新建模型: ${created.length}`)
  console.log(`将更新模型: ${updated.length}`)
  console.log(`已存在跳过: ${skippedExisting.length}`)
  if (skippedEmpty.length > 0) {
    console.log(`空名称跳过: ${skippedEmpty.length}`)
  }
  if (created.length > 0) {
    console.log('新建:')
    console.log(formatModels(created))
  }
  if (updated.length > 0) {
    console.log('更新:')
    console.log(formatModels(updated))
  }
  if (skippedExisting.length > 0) {
    console.log(`同名模型已存在，未覆盖: ${skippedExisting.join(', ')}`)
  }

  const toDelete = options.deletePrompts ? migratedPromptIds.size : 0
  if (options.deletePrompts) {
    console.log(`将删除提示词: ${toDelete}`)
  }

  if (!options.apply) {
    console.log('\n预演完成，未写入。确认无误后加 --apply。')
    console.log('运行前请关闭 Prompt Box，避免应用内存中的数据覆盖迁移结果。')
    return
  }

  if (created.length === 0 && updated.length === 0 && toDelete === 0) {
    console.log('\n没有需要写入的变更。')
    return
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backup = (file) => {
    if (fs.existsSync(file)) {
      fs.copyFileSync(file, `${file}.bak-${stamp}`)
      console.log(`备份: ${path.basename(file)}.bak-${stamp}`)
    }
  }

  backup(promptFile)
  if (fs.existsSync(modelFile)) {
    backup(modelFile)
  }

  if (created.length > 0 || updated.length > 0) {
    writeJson(modelFile, models)
    console.log(`已写入 ${models.length} 个模型到 ${modelFile}`)
  }

  if (options.deletePrompts && migratedPromptIds.size > 0) {
    const remaining = prompts.filter((prompt) => !migratedPromptIds.has(prompt.id))
    writeJson(promptFile, remaining)
    console.log(`已删除 ${prompts.length - remaining.length} 个提示词 (${remaining.length} 个保留)`)
    console.log(`入口标签「${options.tagName}」未删除；可在应用的标签管理中清理。`)
  }

  console.log('迁移完成。请重启 Prompt Box。')
}

try {
  main()
} catch (error) {
  console.error(`迁移失败: ${error.message}`)
  process.exit(1)
}
