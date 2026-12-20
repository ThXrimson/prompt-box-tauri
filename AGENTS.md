# AGENTS.md

AI 提示词管理桌面应用。本仓库是旧 Electron + Vue 3 版 `prompt-box` 的重写：
Rust/Tauri 2 后端 + React 19 前端。旧版仅作行为参照，**不要修改它**。

## 命令

```bash
npm run tauri dev                          # 开发（Vite 1420 + 窗口）
npm run build                              # tauri build（前端 + Rust + MSI）
npm run build:frontend                     # tsc -b && vite build（前端改动验证）
npm test                                   # Vitest
cargo test --manifest-path src-tauri/Cargo.toml
npx oxlint                                 # 目标：0 error
npm run build:release                      # MSI + portable zip（src-tauri/target/release/bundle/{msi,portable}/）
```

只 Windows 版验证过（`msvc`、WebView2）。`dist/`、`node_modules/`、`target/`、`data/` 均已被忽略，不要提交。

## 目录地图

| 路径 | 职责 |
| --- | --- |
| `src-tauri/src/models.rs` | 所有 serde 结构体，`rename_all = "camelCase"`；`PromptKind` 为 lowercase |
| `src-tauri/src/storage.rs` | `AppState`/`Data`、数据目录解析、读写、一致性清理、**18 个单元测试** |
| `src-tauri/src/service.rs` | 纯领域逻辑（增删改、重复校验、级联），只吃 `&mut Data`，无 Tauri 依赖 → 测试入口 |
| `src-tauri/src/thumbnail.rs` | 图片列表缩略图生成与磁盘缓存（`images/.thumbs/`） |
| `src-tauri/src/commands/` | 极薄的 `#[tauri::command]` 包装：取锁 → 调 service → `persist()` → 返回 |
| `src-tauri/src/lib.rs` | builder、插件、`image://` 协议、`generate_handler!` 注册表 |
| `src/lib/prompt-tag.ts` | 提示词脚本的解析 / 序列化契约（唯一真源，见下） |
| `src/lib/prompt-source.ts` | PTS v1 源码解析 / 序列化；`SourceParseError` 带行号 |
| `src/lib/prompt-editor.ts` | `directionPatch()`：只更新 positive 或 negative 单侧 |
| `src/components/prompt-source-editor.tsx` | 源码面板：行号、错误行、PTS 语法高亮、滚动同步 |
| `src/lib/models.ts` | 与 `models.rs` 一一对应的 TS 类型 |
| `src/lib/invoke.ts` · `errors.ts` | `call<T>()` 封装 + `ApiError { code }` / `isCode()` |
| `src/lib/history.ts` | `EditorHistory`（纯类，可测）+ `useEditorHistory` 钩子 |
| `src/store/data.ts` | 唯一数据源（zustand）：`initialize/setDataDir/useDefaultDataDir` + 六个命名空间 |
| `src/store/theme.ts` · `store/dialog.ts` | 主题、Promise 化的 `confirm()` / `prompt()` |
| `src/components/ui/` | shadcn 生成件（Base UI），**不要手改风格**，改令牌去 `src/index.css` |
| `src/components/` | 业务组件（见下） |
| `scripts/` | 一次性数据迁移脚本（不参与构建） |
| `src/pages/` | 五个页面：`prompt-collection` / `workspace-list` / `workspace` / `example-list` / `model-list` |

业务组件分工：`app-shell`（左导航栏）、`prompt-detail`（提示词全字段）、`tag-editor`、`tag-list`、
`tag-collection`、`prompt-card`、`workspace-editor`（工具栏 + 高度拖拽 + 画布/源码切换）、
`draggable-tags`（标签画布 + 检查器 + dnd-kit 拖拽）、`prompt-source-editor`（PTS 源码高亮编辑）、
`example-view`、`example-manager`、`gallery`、`lightbox`、`multi-select`、`combobox`、`image-source-dialog`、
`image-metadata-tool`、`model-detail`、`model-browser`、`dialog-host`、`shortcut-help`。

`docs/reference/` 是现行规范；`docs/archive/` 是已完成的设计 / 演示，仅追溯用，不参与构建。

## 数据层

**存储**：数据目录内 `prompt.json` / `tag.json` / `example.json` / `image.json` / `workspace.json` / `model.json` +
`images/`。逐集合读取（文件缺失 = 空数组），写入 `to_string_pretty` → `<file>.tmp` → `rename`（原子）。
`images/.thumbs/<原文件名>/<宽度>.png` 是可删除的缩略图缓存。
每次变更立即落盘，前端**没有**自动保存定时器。

**目录解析优先级**：`PROMPT_BOX_DATA_DIR` 环境变量 > `<exe_dir>/config.json` 的 `{ "dataDir": "..." }` >
`<exe_dir>/data`。exe 目录不可写（如 MSI 安装在 `Program Files`）时，配置与默认数据目录分别回退
`<app_config_dir>/config.json` 与 `<app_data_dir>/data`。配置的目录不存在时记 warn 并回退默认目录（不崩溃、不改写配置）。
`first_run` = 配置文件不存在 **且** 环境变量未设置。展示/写回路径前用 `display_path()` 去掉 Windows 的 `\\?\` 前缀。

**命令**（共 27 个，新增必须同时登记到 `lib.rs::generate_handler!` 与前端 `call()`）：

`get_snapshot` `set_data_dir` `use_default_data_dir` `translate_by_deeplx` `file_sha256` `hash_cancel` `read_png_metadata`
`create|update|delete_prompts` `create_tags|update_tags|delete_tags`
`create|update|delete_examples` `create_images` `create_image_data_url` `update_images` `delete_images` `save_image`
`create|update|delete_workspaces`
`create|update|delete_models`

写命令只返回受影响的集合；**删除一律返回完整 `Snapshot`**（级联会跨集合）。

**错误码**（`ApiError.code`，前端用 `isCode(e, 'EXISTS')` 判断，禁止字符串匹配 message）：
`EXISTS` `NOT_FOUND` `INVALID_PARAM` `STORE_ERROR` `INVALID_DATA_DIR`
`TRANSLATE_TIMEOUT` `TRANSLATE_SERVICE_ERROR` `TRANSLATE_NETWORK_ERROR` `TRANSLATE_PARSE_ERROR`

**不变式**
- 提示词 `text` 全局唯一、标签 `text` 全局唯一、模型 `name` 全局唯一；冲突返回 `EXISTS` 且**不做任何修改**。
- 提示词/工作区的 `tagIds` 元素唯一：加载清理与所有写路径都会按首次出现去重，左侧标签列表因此不会出现重复的「未分类」。
- 级联删除：示例 → 清 `prompt.exampleIds` / `model.exampleIds` + 删其图片记录与文件；图片 → 清 `example.imageIds` + 删文件；
  标签 → 清 `prompt.tagIds` / `workspace.tagIds`；提示词/模型/工作区无下游。
- 模型库与 `prompt.baseModels` **完全独立**：提示词的「适用模型」是普通字符串数组，候选由前端从全部提示词在线汇总；
  模库的 `tags` 同理，从全部模型在线汇总，两者不共享集合。
- `Model` 的 `source` 与提示词来源相同：保存文本，前端仅对 `http(s)` 链接提供打开按钮。
- `scripts/migrate-model-prompts.mjs` 把指定提示词标签（默认「模型」）下的提示词迁移为模型记录；
  默认预演，`--apply` 才写入并备份。运行前必须关闭应用。
- 短命的 `prompt.modelIds`（曾把提示词链接到 Model 实体）在加载时由 `run_consistency_cleanup` 反向回填为
  `prompt.baseModels` 中的模型名并清空，之后不再序列化。
- `"uncategorized"` 是虚拟标签（未分类），清理时永远视为合法，不要落库成真标签。
- `workspace.positive/negative` 在 Rust 里是 `Vec<serde_json::Value>`：标签 schema 由前端拥有，旧数据必须原样往返。
- 图片只接受 `infer` 判定为 `image/*` 的字节；文件名 `<uuid>.<ext>`；原图 URL 用 `convertFileSrc(name, 'image')`。
- 列表/卡片使用 `getThumbnailUrl(name, width)`（即 `image://...?w=`），Rust 端按需生成并缓存缩略图；
  灯箱/Gallery 才加载原图。删除图片会同时删除 `.thumbs` 下对应缓存。
- `image://` 响应带 `Cache-Control: private, max-age=31536000, immutable`；文件名不可变。
- `image://` 处理器拒绝含 `/`、`\`、`..` 的路径。

## 前端约定

- **状态**：只用 `useDataStore`。`create/update` 会合并返回实体；`delete*` 用 Snapshot 整体替换六个集合。
  组件内派生数据用 `useMemo`（如 `new Map(prompts.map(...))`），不要新建第二个 store。
- **IPC**：`await call<T>('create_prompts', { prompts: [input] })`；参数名用 camelCase（Tauri 自动转 snake_case）。
- **错误**：`catch (e) { if (isCode(e, 'EXISTS')) toast.warning('提示词已存在') ... }`。旧版中文提示文案是合同，照搬。
- **对话框**：`confirm({ title, description, confirmText, danger })` / `prompt({ title, defaultValue })` 返回 Promise，
  由 `DialogHost` 统一渲染。不要引入 ElMessageBox / window.confirm。
- **提示**：`sonner` 的 `toast.success/warning/error/info`；`<Toaster position="bottom-right" theme={mode} />` 已挂载。
- **主题**：`useThemeStore`（`theme-mode`，缺省 **dark**）；`applyStoredTheme()` 在 `main.tsx` 首帧前执行。
- **路由**：`HashRouter` + KeepAlive——五个页面**同时挂载**，靠 `<div data-page hidden>` 切换。
  新页面必须：包 `data-page`、搜索框外层加 `data-search-input`（Ctrl+F 的定位选择器是
  `[data-page]:not([hidden]) [data-search-input] input`）。
- **快捷键**：全局在 `hooks/use-global-shortcuts.ts`（Ctrl+1/2/3/4、Ctrl+F、Ctrl+/）；工作区的 Ctrl+Z/Y 在
  `pages/workspace.tsx` 内监听；快捷键清单在 `components/shortcut-help.tsx` 的 `SHORTCUTS`，新增要同步这里。

## prompt-tag 契约

`src/lib/prompt-tag.ts` 是编辑器与存储之间的唯一转换层。改它之前先读 `src/lib/prompt-tag.test.ts`：
那里固定了两条**刻意保留**的旧版序列化行为——

- 禁用组重新序列化为 `~~【组】~~a~~, ~~b~~【/】~~`（每个子标签也带 `~~`）；
- EOL 前的普通标签保留分隔符：`a, \nb`。

- `GroupPromptTag` 新增 `collapsed: boolean`；加载时用 `normalizePromptTags()` 补默认值并丢弃非法项。
- 混合括号关闭顺序已修正：`brackets=['round','square']` 输出 `([text])`。
- `clearWeight` 只清权重、保留括号；`clearBrackets` 清括号，非默认权重置空、默认/空权重保留。
- `weightIsDefault('')` 为 true（空权重按默认权重显示）；权重只做数值解析，**没有上下限**。

`prompt-source.ts` 的 `serializeSource` / `parseSource` 只服务源码面板；`editorToString` 仍是标准文本导出，
两者不要混用。

纯函数（`promptTagToString` / `editorToString` / `stringToEditor` / `addWeight` …）不要引入 React 状态。
`PromptTagKind` / `Bracket` 是 const 对象 + 联合类型（esbuild 不支持 `const enum`）。

工作时序：`DraggableTags` 自己持有 `EditorHistory`。任何**绕过它**的编辑器变更（`addPromptTag`、
搜索框确认、EOL）必须先 `tagsRef.current.commit()`，再 `updateEditor(next)`，否则 Ctrl+Z 会跳过这一步。
源码模式只在真正应用修改时 `commit()`；未修改直接退出不得产生历史。

## 工作区编辑器

- **画布**：组不包容器，直接渲染为「虚拟组头 + 子标签 + 虚拟组尾」；`data-group-head` / `data-group-tail` 标识组边界，
  子标签用圆点标记归属。组状态包含 `collapsed`，旧数据缺省为展开。
- **粘贴**：只通过底部工具栏的粘贴按钮触发（源码模式下 `Ctrl+Shift+V` 等价于该按钮）。画布模式用
  `stringToEditor(text, specialTexts)` 解析后
  追加到末尾，必须走 `apply()`（先 `history.commit()`），保证一次粘贴只产生一条历史；源码模式同样解析
  标准文本，再 `serializeSourceFragment` 插入到光标处（有选区则替换选区），并记入源码历史
  （`useEditorHistory`）。`spliceSourceFragment` 需按行边界拼接：光标在行尾时吞掉原换行、行中时补前置换行，
  不得在插入点产生空行。粘贴后恢复 textarea 的 `scrollTop/scrollLeft`，不要跟随光标跳到最后。画布根节点用
  `min-h-full` 铺满可视区，否则空白处点击/拖放会落到滚动容器而不是画布本身。
- **源码撤销**：源码面板有独立历史；输入按 500ms 停顿合并成一条，粘贴/格式化各记一条，Ctrl+Z/Y 与
  工具栏按钮在源码模式下操作源码历史，画布模式下操作标签历史。`PromptSourceEditor` 不得拦截 Ctrl+Z/Y
  的冒泡，否则工作区快捷键收不到。
- **拖拽**：必须用 `@dnd-kit`（Tauri/WebView2 会拦截原生 HTML5 DnD）。抓起浮层通过 portal 固定定位、
  `pointerEvents: 'none'`，按鼠标位置减去按下时的抓取偏移移动，不依赖重排中的原标签位置。
  `document.elementFromPoint` 判断画布范围，落点使用未变换的布局坐标，不能读取邻项动画中的位置。
  组头/组尾用于整体排序，拖到子标签或空组占位才是移入组。实时让位预览不写历史，松手一次提交；
  不显示旧插入条，长按和拖动结束不触发单击或新增选中。
- **检查器**：通过 `createPortal` 渲染，根节点 `data-prompt-inspector`；编辑器根 `onClick` 和 document
  `pointerdown` 都要忽略检查器内部点击。只有焦点在 `input` / `textarea` 时才屏蔽画布快捷键。
- **高度**：拖拽 handle 在编辑框内部顶部；用 Pointer Capture，按「底部 − 指针位置」计算，最大高度取
  工作区容器底部 − Navigator 底部 − flex gaps，最终 clamp 到 `MAX_HEIGHT`。不要退回全局 mousemove 监听。
- **源码模式**：进入时 `serializeSource` 并记录进入前高度，高度设为当前可用最大值；退出时恢复该高度。
  源码未改时不做自动解析、不 `commit()`、不写历史；改动后应用只产生一条历史。源码面板是
  `<pre>` 高亮层 + 透明 `<textarea>` 覆盖层，需保持字体/行高/内边距一致并同步滚动；IME 组合期间显示 textarea 文本。
  源码模式下 `Ctrl+F` 在编辑区右上角打开浮动的搜索/替换面板（大小写不敏感，匹配项在高亮层标记），
  需在 document 监听中 `preventDefault` + `stopPropagation`，不要落到全局搜索。替换走 `onReplaceText`
  （即 `applySourceText`），单次替换/全部替换各记一条源码历史；纯替换逻辑在 `replaceSourceMatches`。
- **权重**：数值输入 + `−` / `+` / 重置，无滑块、无上下限（允许负数、超过 2）；空权重显示为 `1`。

## UI 约定

- Base UI 没有 `asChild`，用 `render={<Element />}`：`<TooltipTrigger render={<Button ... />}>`。
- `cn()` 来自 `@/lib/utils`（背后是 `cn` 包），`tailwind-merge` 语义：后写的类覆盖先写的。
- 设计令牌全部在 `src/index.css`（`:root` / `.dark` + `@theme inline`）。标签色已暴露为 Tailwind 颜色：
  `bg-tag-selected|unselected|new|group|disabled|special`。不要硬编码十六进制色。LoRA 标签与普通标签
  共用同一套配色，类型由 chip 上的 `L` 标记区分。
- 密度：正文 13px，输入/按钮 `h-7`~`h-8`，无卡片阴影，细边框 `border-border`。
- shadcn 组件的 `size="xs|sm|icon-xs"` 已适配紧凑布局，优先复用而不是新写按钮。

## 工具链陷阱

- TypeScript **7**（原生版）：`baseUrl` 已移除，路径别名只能写在 `paths`（`tsconfig.app.json`）。
- `erasableSyntaxOnly`：禁止 `enum`、参数属性（`constructor(private x)`）；用 const 对象 + 联合类型。
- `lib: ["ES2024", "DOM"]` 才能用 `Promise.withResolvers()`——对话框 Promise 依赖它。
- `noUnusedLocals` / `noUnusedParameters` / `verbatimModuleSyntax`：类型导入写 `import type`。
- oxlint 的 `react/rules-of-hooks` 会把**名字以 `use` 开头的 store 动作**当成 hook：`state.useDefaultDataDir`
  要解构成别的名字（如 `resetDataDir`）再调用。
- `reqwest` 锁在 **0.12**：0.13 的 `rustls-tls` 改名 `rustls`，且其 `h2 = ^0.4.14` 在当前索引解析不到。
- Vite 8 + rolldown：配置文件里用 `import.meta.dirname`（`__dirname` 已弃用）。
- 单个 JS chunk ~1.1MB（未做代码分割），构建告警可忽略。

## 常见改动配方

- **加字段**：`models.rs`（`Option<T>` + `#[serde(default)]`）→ `models.ts` → `service.rs` 的 create/update 映射 →
  UI。旧数据缺字段必须能加载，所以用 `Option`/`#[serde(default)]`。
- **加命令**：`service.rs` 写纯函数 + 在 `storage.rs` 加测试 → `commands/` 薄包装（`persist` 对应集合）→
  `generate_handler!` → 前端 `store/data.ts` 加方法。
- **加页面**：`pages/` + `App.tsx` 的 `Pages()`（`data-page` + hidden）+ `app-shell.tsx` 的 `NAV_ITEMS` + Ctrl+数字。
- **测试**：前端 `src/lib/*.test.ts`（jsdom），包括 `prompt-tag` / `prompt-source` / `prompt-editor` 的纯函数测试；
  Rust 只在 `storage.rs` 的 `#[cfg(test)] mod tests` 用 `tempfile`，不要起 Tauri app 去测。

## 手工验证

```bash
mkdir -p target/e2e-data/images            # target/ 被忽略，可放临时数据
cp ../prompt-box/data/{prompt,tag,example,image,workspace}.json target/e2e-data/
# 注意用 Windows 路径形式（Git Bash 的 /d/... 形式 Rust 无法 canonicalize）
PROMPT_BOX_DATA_DIR=D:/work_space/code/prompt-box-tauri/target/e2e-data npm run tauri dev
```

`../prompt-box/data` 是**真实用户数据**：只读浏览可以，但 `set_data_dir` 会执行一致性清理，
发现悬空引用时会改写那里的 JSON——认真核对后再打开，写操作一律用 `target/e2e-data`。
