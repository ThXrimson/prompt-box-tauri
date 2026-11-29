# PromptTag Source v1（PTS）源码语法设计

> 目标不是重新设计编辑器交互，而是给 PromptTag 编辑器一套**可读、可自由修改、可复制粘贴、可无损往返**的源码语法。
>
> 演示：`docs/archive/prompt-tag-source-syntax-demo.html`
>
> 命名：PromptTag Source → **PTS**。头部版本标记为 `#!pts 1`。

## 1. 为什么不能继续用“标准 Prompt 文本”当源码

`src/lib/prompt-tag.ts` 现在的 `editorToString` / `stringToEditor` 是**面向外部工具的标准 Prompt 文本**，不是源码格式。它有几个不可逆问题：

| 问题 | 现状 | 后果 |
|---|---|---|
| 组禁用和子标签禁用混在一起 | 标准文本会把禁用组展开成禁用子项 | 复制回来后丢失“组禁用、子项自身启用/禁用”的区别 |
| 默认权重和空权重混在一起 | 标准文本隐藏 `:1` | 无法区分 `weight=''` 与 `weight='1'` |
| 无括号权重无法表达 | 只有存在括号时才输出 `:weight` | `w=1.2, brackets=[]` 会被丢掉 |
| 文本含分隔符会歧义 | `,`、`【】`、`~~`、`:1.2` 都参与解析 | 无法自由写任意标签文本 |
| EOL 与换行分隔混淆 | 标准文本用真实换行表示 EOL | 多行文本/复制粘贴时边界不明确 |
| 特殊词依赖外部配置 | `stringToEditor(text, specialWords)` | 换个工作区可能把特殊词解析成普通标签 |
| 没有版本和错误位置 | 解析失败只有异常 | 无法安全演进语法 |

因此：**标准 Prompt 文本继续作为导出格式；源码使用 PTS。标准文本永远不展示禁用项，因为禁用的语义就是从最终文本中移除；源码保留禁用状态。**

## 2. 设计目标

- **无损**：保留顺序、类型、文本、权重、括号、禁用、组结构、EOL、翻译、正向/负向。
- **少前缀**：普通标签默认就是普通标签（mono）；组用行尾 `{` 识别，不写 `mono` / `group`。
- **可自由编辑**：文本用 JSON 字符串转义，逗号、括号、`~~`、引号、换行都不会破坏结构。
- **可复制粘贴**：不包含内部 id；粘贴到另一个工作区编辑器时重新生成 id。
- **稳定规范**：同一状态序列化结果唯一；格式化和解析可往返。
- **可诊断**：错误带行号；非法源码不覆盖已有标签。
- **纵向布局友好**：源码模式利用编辑区自身可用高度，不改变工作区其他面板。

## 2.1 方案对比

| 方案 | 优点 | 问题 | 结论 |
|---|---|---|---|
| 继续用标准 Prompt 文本 | 与外部工具兼容、输入最快 | 组/子项禁用不可分、无括号权重丢失、分隔符歧义、无版本 | 只保留为导出格式 |
| JSON | 无损、标准解析器、易实现 | 100 个标签非常冗长；手改括号/引号嘈杂；不像“源码” | 不采用 |
| YAML | 比 JSON 可读 | 缩进敏感、需要引入解析依赖、文本转义规则不直观 | 不采用 |
| 行式 DSL（PTS） | 一行一个标签、默认普通标签、组用 `{`、显式字段、易 diff、易报错、无依赖 | 比裸 Prompt 文本多写引号 | **推荐** |

行式 DSL 的关键取舍：**牺牲一点输入速度，换取状态可读、可复制、可往返。** 常用场景仍可在画布上拖拽；源码模式用于精确修改和跨工作区搬运。

## 3. 语法总览

规范示例：

```pts
#!pts 1
# mode: positive

"1girl"
"cinematic lighting" w=1.2 b=round
"legacy weighted" w=1.35
lora "add_detail" w=0.8

"quality" off collapsed {
  "masterpiece" w=1 off
  "best quality" w=1.1 b=round
}

special "BREAK"
eol
"soft rim light" t="柔和轮廓光"
```

规则：

- 以双引号开头的行默认是**普通标签（mono）**，不写 `mono` 前缀。
- 如果双引号字符串 + 属性后面跟 `{`，这一行就是 **group** 的组头，不写 `group` 前缀。
- `lora`、`special`、`eol` 仍保留关键字，因为它们的语义不是普通文本。
- 组内默认也是普通标签；LoRA 仍写 `lora`。
- `off` 表示禁用；组禁用和子项禁用互不改写。
- `eol` 是 EOL 标签，不是源码换行。
- 文本使用 JSON 双引号字符串，因此文本内容不会被误判成关键字、分组或禁用标记。

## 4. 正式语法

```ebnf
document      := header? line*
header        := "#!pts" SP version NEWLINE
version       := digit+
line          := blank | comment | tag
blank         := WS* NEWLINE
comment       := WS* "#" any* NEWLINE

tag           := lora | special | eol | node

node          := string attr* groupBlock?
groupBlock    := SP "{" NEWLINE child* "}" NEWLINE
child         := string attr* | lora

lora          := "lora" SP string attr*
special       := "special" SP string attr*
eol           := "eol" attr*

attr          := SP "w=" number
               | SP "b=" bracket ("," bracket)*
               | SP "off"
               | SP "collapsed"        // 仅组头
               | SP "t=" string

bracket       := "round" | "square"
string        := JSON double-quoted string
number        := 十进制数字字符串，交给 Decimal 校验
```

说明：

- 关键字、属性名区分大小写；建议全部小写。
- 属性顺序不敏感；普通标签规范输出按 `w`、`b`、`off`、`t` 顺序；组头按 `off`、`collapsed` 顺序。
- 缩进不参与语义，只用于可读性；规范输出固定两空格。
- 注释只能整行；字符串里的 `#` 是文本。
- 每个标签一行；组头和组尾各占一行。
- 组头只允许 `off` / `collapsed`；`w` / `b` / `t` 写在子项上。
- 组内出现第二个 `{`（嵌套组）、`special`、`eol` 都是错误。
- `b=` 的顺序是**从外到内**：`b=round,square` 对应标准文本 `([text])`。

## 5. 字段映射

| PromptTag 字段 | PTS | 规范输出 |
|---|---|---|
| `id` | 不出现 | 解析时调用 `newId()` 重新生成 |
| `kind` | 默认普通标签；组由 `{` 识别；LoRA/特殊/EOL 用关键字 | 按语法输出 |
| `text` | JSON 字符串 | 始终输出，`JSON.stringify` |
| `weight` | `w=` | 非空才输出；`''` 省略 |
| `brackets` | `b=round,square` | 非空才输出，外→内 |
| `disabled` | `off` | 仅 true 时输出 |
| `group.collapsed` | `collapsed` | 仅组头、仅 true 时输出；默认 false |
| `translation`（mono） | `t="..."` | 非空才输出 |
| `group.subTags` | `{ ... }` 子行 | 始终块结构 |
| `EOL` | `eol` | 始终输出 |
| 正向/负向 | 头部 `# mode: positive` / `negative` | 输出 |
| 选择、检查器 | 不进入源码 | 临时视图状态 |

### 5.1 权重

- 源码默认 `weight=''`。
- `w=1` 会原样保留，不与 `''` 合并；这是刻意的无损设计。
- 校验交给 `Decimal`；非法数字报错，不静默改成 `1`。
- 标准文本导出时仍按现有规则：默认权重隐藏，无括号权重无法表达（导出侧限制，不污染源码）。

### 5.2 括号

- `b=round` → `(text)`
- `b=square` → `[text]`
- `b=round,square` → `([text])`
- 同类型可重复：`b=round,round` → `((text))`
- 没有 `b` 就是没有括号。
- 权重和括号独立表达，所以 `"legacy" w=1.2` 这种“有权重无括号”的历史数据也能无损保存。

> 现有 `promptTagToString` 对**混合括号**的关闭顺序有缺陷：`brackets=['round','square']` 会输出 `([text)]`，而不是 `([text])`。PTS 侧按外→内保留 `b=round,square`；接入时需单独修正标准序列化并补测试，不能把这个缺陷带进 PTS 解析器。

### 5.3 组

普通组：

```pts
"quality" {
  "masterpiece"
  "best quality" w=1.1 b=round
}
```

组禁用，但子项状态不同：

```pts
"quality" off collapsed {
  "masterpiece" w=1 off
  "best quality" w=1.1 b=round
}
```

组折叠（编辑器状态，和禁用独立）：

```pts
"quality" collapsed {
  "masterpiece"
  "best quality" w=1.1 b=round
}
```

```pts
"quality" off collapsed {
  "masterpiece"
}
```

含义：组整体禁用；`masterpiece` 自身也禁用；`best quality` 自身启用。解析器**不能**因为组禁用就把所有子项改成 `off`。`collapsed` 只影响编辑器展开/折叠，不影响标准文本。

组内只允许 mono / LoRA。组内出现嵌套 `{`、`special`、`eol` 或顶层出现 `}` 都是错误。

`collapsed` 持久化在组标签 JSON 内；旧数据缺失时按 `false` 处理。源码复制保留它，标准文本忽略它。

### 5.4 文本转义

所有文本使用 JSON 字符串：

```pts
"a, b 【场景】 ~~不是禁用~~ \"quoted\""
"line1\nline2"
```

解析后文本是准确的 `a, b 【场景】 ~~不是禁用~~ "quoted"`，不会触发分割或禁用语义。

### 5.5 特殊词 / EOL

```pts
special "BREAK"
eol
```

- 特殊词必须显式声明，复制到另一个工作区不会因为 `specialWords` 配置不同而变成普通标签。
- `eol` 是标签，不是源码换行；源码里真实换行只做行分隔。
- 需要多个 EOL 就写多行 `eol`。

### 5.6 正向 / 负向

```pts
#!pts 1
# mode: negative

"lowres"
```

- 一个源码文档对应**一个方向**；正/负两侧分别复制，各自保存独立的标签数组。
- 最终 Demo 中源码模式与当前方向绑定；切换正/负向需先退出源码模式。
- `mode` 是可选元数据，用于复制整个方向时保留状态。
- 粘贴到另一方向时可提示“源码是 negative，当前是 positive”，由用户确认是否保留。
- 如果只复制片段，可以省略头部和 mode。
- v1 不做“正负两侧打包”的 workspace bundle；如需要一次搬运整个编辑器，放到 v2 的 section 扩展里。

### 5.7 持久化边界

- PTS 源码不写入持久化文件；应用时解析为 `PromptTag[]`，写回 `Workspace.positive/negative`。
- 现有 `Workspace.positive/negative` 是 JSON 数组，已能承载 PTS 的全部标签字段；后端无需改存储格式。
- 组标签新增 `collapsed: boolean`，持久化在组 JSON 内；旧数据缺失时按 `false` 处理。后端仍是 `Value`，不需要迁移工作区文件。
- 组折叠进入源码复制，但不进入标准 Prompt 文本。

## 6. 标准 Prompt 文本与复制语义

PTS 源码和标准 Prompt 文本是两种输出，复制按钮必须区分：

| 操作 | 输出 | 禁用项 | 用途 |
|---|---|---|---|
| **复制标准文本**（编辑器主复制按钮） | `editorToString` 风格 | **全部移除** | 粘贴到外部工具/最终 Prompt |
| 复制源码 | PTS | 保留 `off`、`collapsed` 等状态 | 粘贴到另一个工作区的源码模式 |
| 标准文本面板 | 只读预览 | **全部移除** | 检查最终 Prompt |

关键点：

- 标准 Prompt 文本**永远不展示禁用项**，也不输出 `~~...~~`。禁用的语义就是从最终文本中移除。
- **标准 Prompt 文本不包含组标记**：不输出 `【组名】…【/】`，组只存在于编辑器/PTS；输出时把启用的子项展开。
- 组禁用：整组从标准文本移除，即使组内有启用的子项。
- 组启用、子项禁用：只移除该子项。
- EOL disabled 也从标准文本移除。
- 标准文本不保留翻译、选择；这些不是最终 Prompt。组 `collapsed` 只影响编辑器显示，不进入标准文本。
- 标准文本不保留无括号权重（现有导出限制），也不安全转义含逗号/`【】`的文本，因此只能作为外部工具输出；跨工作区状态搬运必须用源码复制。
- 标准文本面板可以保留“移除 LoRA”开关；禁用项没有开关，因为语义固定为移除。

## 7. 工作区布局

当前画布模式：

```text
Navigator
TagList (176) | TagCollection (flex)
WorkspaceEditor: 底部固定高度 / 可拖拽，默认 220
```

源码模式仍然只在 `WorkspaceEditor` 内部切换，**不改工作区页面布局**：

- 不改 `pages/workspace.tsx` 的 Navigator / TagList / TagCollection / 页面分栏。
- 不隐藏、不移动其他工作区面板。
- 源码编辑器继续放在现有编辑区；利用编辑区自身的高度拖拽/可用高度，不接管主区域。
- 源码模式内部提供：语法状态、格式化、复制源码、复制标准文本、gutter 行号、错误行标记。
- 行号与 textarea 同步滚动；错误行在 gutter 标红。
- 画布 ↔ 源码切换只发生在编辑器内部；模式状态保存在 `WorkspaceEditor`。

最终 UI Demo（`docs/archive/prompt-tag-editor-demo.html`）展示的就是“只改编辑区”的形态；语法演示单独放在 `docs/archive/prompt-tag-source-syntax-demo.html`。

## 8. 语法检查、行号、格式化

源码模式必须内置：

1. **语法检查**：输入时防抖解析；错误显示行号和原因；非法源码不覆盖已有标签。
2. **行号**：与 textarea 同步滚动；错误行在 gutter 中标红。
3. **格式化**：按规范语法重写；保留语义，统一引号、属性顺序、缩进。
4. **往返检查**：解析 → 规范化 → 再解析，比较语义状态（忽略 id）。
5. **撤销**：源码应用作为一条历史记录；应用后焦点离开 textarea，Ctrl+Z/Y 可撤销/重做。源码模式内的文本撤销使用 textarea 原生行为。
6. **复制**：主复制按钮输出标准 Prompt 文本；源码复制是独立操作。

## 9. 解析与序列化实现

新增纯函数建议放在 `src/lib/prompt-source.ts` 或 `prompt-tag.ts`：

```ts
export interface SourceDocument {
  version: 1
  mode: 'positive' | 'negative'
  tags: PromptTag[]
}

export function parseSource(text: string): SourceDocument
export function serializeSource(doc: SourceDocument): string
export function sourceErrorAt(error: unknown): { line: number; column?: number; message: string }
```

- `parseSource` 内部复用 `newId()`、`Decimal`、`Bracket`、`PromptTagKind`。
- 不修改 `editorToString` / `stringToEditor` 的行为；PTS 解析不替代标准文本解析。
- 源码模式 UI 输入过程中实时解析用于预览；应用/失焦时提交；提交前 `commit()`，保证一条 undo。
- 组禁用/子项禁用按字段还原，不做“组禁用即全部子项禁用”的旧解析行为。

## 10. 测试清单

### 往返

- 普通标签、无权重、默认权重、非默认权重、无括号权重。
- 单层/多层/混合括号；同类型重复。
- LoRA 权重、无权重、文本含冒号。
- 特殊词、多个 EOL、EOL disabled。
- 组启用/禁用 × 子项启用/禁用四种组合。
- 组 `collapsed` 默认 false、显式 true；复制源码保留，标准文本忽略。
- 文本包含 `,`、`【】`、`~~`、`"`、`\`、真实换行。
- 空组、translation、positive/negative。

### 解析错误

- 未闭合组、嵌套组、组内 special/eol、未知属性、非法权重、非法括号、非法字符串、重复属性。
- 错误行号准确，失败不覆盖原状态。

### 标准文本

- 禁用项全部移除，且不出现 `~~`。
- 禁用组整组移除；组内启用子项不泄漏。
- 组启用、子项禁用只移除子项。
- `removeLora` 仍然有效。
- 标准文本不保留翻译/选择；组折叠不影响标准文本。

### 规范输出

- `serialize(parse(source)) === source`（对规范示例）。
- `parse(serialize(state))` 与 state 深比较（忽略 id）。

## 11. 版本与演进

- 头部 `#!pts 1` 是版本标记；未知版本报错，不猜测。
- 新增属性向后兼容；删除/改义属性必须升版本。
- 规范输出始终写当前版本。
- 旧版本迁移函数独立，不在解析器里堆条件。

## 12. 非目标

- 不把 PTS 做成标准 Prompt 文本的替代导出格式；导出仍用标准文本。
- 不保留选择、检查器、滚动位置等临时 UI 状态；组 `collapsed` 例外，它作为组字段持久化。
- 不保存 id；复制粘贴后重新生成。
- 不在源码里执行表达式/变量/宏；v1 只描述标签状态。
