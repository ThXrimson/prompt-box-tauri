# Prompt Box

AI 提示词管理桌面应用：提示词库、模型库、标签、示例图片、工作区组合编辑。

Tauri 2 (Rust) + React 19 + TypeScript + shadcn/ui (Base UI) + Tailwind v4。

## 开发

```bash
npm install
npm run tauri dev
```

## 构建

```bash
npm run build            # Tauri 构建：前端 + Rust + MSI
npm run build:release    # Tauri 构建后额外生成便携版 zip
```

产物：

- MSI 安装包：`src-tauri/target/release/bundle/msi/Prompt Box_<version>_x64_en-US.msi`
- 便携版：`src-tauri/target/release/bundle/portable/Prompt Box_<version>_x64_portable.zip`
  （内含 `prompt-box.exe`，解压到任意目录即可使用；每个副本目录独立保存配置与数据）

`npm run build:frontend` 仅执行 TypeScript 检查与 Vite 构建，也是 Tauri 的构建前置命令。
`npm run package:portable` 可在已有 release exe 时单独重打便携包。

## 测试

```bash
npm test                                  # 前端单元测试 (Vitest)
cargo test --manifest-path src-tauri/Cargo.toml
```

## 数据目录

应用直接读写所选目录中的 `prompt.json` / `tag.json` / `example.json` / `image.json` /
`workspace.json` / `model.json` 与 `images/`，不做复制。

- 首次启动会提示选择旧版 prompt-box 的 `data` 目录，或使用空库。
- 选择结果记录在 `<exe_dir>/config.json`：`{ "dataDir": "..." }`，便携版每个副本目录互相独立。
- 可执行文件目录不可写时（如 MSI 安装到 `Program Files`）回退到 `<app_config_dir>/config.json`，默认数据目录回退到 `<app_data_dir>/data`。
- 环境变量 `PROMPT_BOX_DATA_DIR` 优先级最高，会覆盖界面中的选择。
- 设置面板可随时切换目录或恢复默认目录（默认可执行文件同目录下的 `data/`）。
- 示例/模型网格使用 `images/.thumbs/` 中的缩略图缓存；缩略图可随时删除，会自动重建。

## 外观

在「设置 → 外观」中独立选择配色和材质，选择立即生效并自动保存：

- **主题**：石墨、靛蓝、海蓝、青绿，每套均支持浅色和深色。
- **材质**：平面（实色、紧凑圆角）、柔和（微染色、圆润边缘、轻量弹层阴影）、毛玻璃（半透明面板与弹层、局部模糊）。
- 侧栏的明暗切换保留当前主题和材质；「恢复默认外观」回到深色 / 靛蓝 / 平面。
- 毛玻璃只作用于应用内部，不启用系统级透明窗口。

## 示例库

- 卡片显示封面、文本摘要与图片数量，按最近更新排序；每页 12 项，打开详情不改变分页。
- 底部分页显示当前结果范围与总页数，支持上一页／下一页；超过 7 页时可输入页码，按 Enter 或「前往」跳转。
- 搜索覆盖正面、负面和额外文本，可按有无图片筛选。
- 点击卡片在详情区编辑；宽窗口左右排列，小窗口上下排列。文本离开输入框时保存。
- 详情中的「管理图片」打开画廊，点击封面预览原图；「清理空示例」仍需确认后删除。

## 右键快捷操作

- 文本输入框：剪切、复制、粘贴、全选，以及可用时的撤销／重做；只读文本不允许修改。
- 工作区提示词卡片：添加到编辑区、复制、预览图片、从当前标签移除；无图片时预览不可用。
- 画廊图片：预览、保存、删除；删除仍需确认。
- 可用 `Shift+F10` 或菜单键打开菜单，方向键选择、Enter 执行、Esc 关闭。原有按钮入口保留。
- 文本菜单不抢走编辑器焦点，源码始终使用原生选区；点击外部收起菜单后保留选区，下一次点击才正常定位光标。
- Ctrl+F 打开源码查找面板，替换区可展开，Enter／Shift+Enter 切换匹配。

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| Ctrl+1 / Ctrl+2 / Ctrl+3 / Ctrl+4 | 提示词库 / 工作区 / 示例 / 模型 |
| Ctrl+F | 聚焦当前页面搜索框 |
| Ctrl+/ | 快捷键帮助 |
| Ctrl+Z / Ctrl+Y | 工作区编辑器撤回 / 重做 |
| Ctrl+Shift+C | 复制工作区编辑器标准 Prompt 文本（选中标签/组时仅复制选中项） |

工作区编辑器中的标签支持单击（编辑 / 折叠组）、双击（切换禁用）、右键（复制）、
中键（删除）、悬停（操作菜单）；底部工具栏的粘贴按钮可把标准 Prompt 文本解析为标签，源码模式下则解析为 PTS 源码并替换当前源码（可撤回）。
拖动标签时，长按会显示抓起反馈且不触发单击，浮层保持鼠标抓取位置，其他标签实时让位，不额外显示插入条；松手后落到预览位置，一次有效拖动只产生一条撤销记录。
按 Esc 取消拖动并恢复原序；系统开启「减少动态效果」时会缩减拖动动画。

## 小工具

- **文件哈希**：流式计算大文件 SHA256，取前 10 位搜索 Civitai。
- **图片元数据**：拖入 Stable Diffusion WebUI（A1111/Forge）生成的 PNG，解析 `parameters`
  文本块，显示正面/负面提示词与生成参数，并保留原始元数据可复制。

## 迁移「模型」标签下的提示词

旧数据中归档在提示词标签「模型」下的提示词可以一次性迁移成模型库记录（模型名、来源、
示例、其它标签），推荐推理参数留空。

```bash
# 先关闭 Prompt Box（应用会把数据目录整体保存在内存中）
npm run migrate:models                 # 预演，不写入
npm run migrate:models -- --apply      # 写入 model.json，并备份原文件
npm run migrate:models -- --apply --delete-prompts  # 迁移后删除这些提示词
```

默认读取 `PROMPT_BOX_DATA_DIR` 或应用 `config.json` 中的数据目录；也可用 `--data <目录>`
指定，用 `--tag <名称>` 换入口标签。同名模型默认跳过，`--update-existing` 可补全空来源、
合并标签与示例。标签「模型」本身不会删除，可在标签管理中清理。
