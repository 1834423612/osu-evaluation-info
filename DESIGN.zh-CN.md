---
name: WahO!
description: 清晰的双语 OSU 选课工作区。
colors:
  scarlet: "#ba0c2f"
  navigation: "#232326"
  canvas: "#f6f6f7"
  surface: "#ffffff"
  ink: "#202024"
  muted: "#53535c"
  line: "#d9d9df"
  accent-soft: "#fff1f3"
  success: "#286347"
typography:
  page-title:
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: "2.25rem"
  section-title:
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  card-title:
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  course-title:
    fontSize: "1.125rem"
    lineHeight: "1.625rem"
  body:
    fontSize: "1rem"
    lineHeight: "1.625rem"
  control:
    fontSize: "0.875rem"
    lineHeight: "1.375rem"
  meta:
    fontSize: "0.8125rem"
    lineHeight: "1.125rem"
  chart-code:
    fontSize: "0.5rem"
    lineHeight: 1
  chart-code-dense:
    fontSize: "0.4375rem"
    lineHeight: 1
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
spacing:
  unit: "4px"
  small: "8px"
  medium: "16px"
  large: "24px"
---

# WahO! 设计系统

[English](DESIGN.md) · 简体中文 · [产品事实](PRODUCT.zh-CN.md) · [文档目录](docs/zh-CN/README.md)

## Overview

WahO! 帮助读者搜索、比较和整理课程信息。工作界面以清晰数据、熟悉控件和稳定布局为先。Scarlet 提供统一强调色，吉祥物服务于任务。产品事实与来源边界见 [PRODUCT.zh-CN.md](PRODUCT.zh-CN.md)。本指南约束新增与修改的界面；[globals.css](src/app/globals.css) 中的运行时令牌是实现依据，修改时同步维护两种语言。

## Colors

使用 `bg-background`、`bg-card`、`text-foreground`、`text-muted-foreground`、`border-border` 等 Tailwind 主题工具类。画布为中性灰 `#f6f6f7`，表面为白色，主文字 `#202024`、次要文字 `#53535c`、边框 `#d9d9df`。内容区主操作与焦点使用深红 `#ba0c2f`，炭灰导航使用浅色高对比度焦点，浅强调底色 `#fff1f3`。成功绿 `#286347`、警告色与危险色只表达有意义的状态，同时提供文字或图标，不能仅用颜色暗示教师身份已确认。

## Typography

使用 `--font-sans` 的系统字体栈：`-apple-system`、`BlinkMacSystemFont`、`Segoe UI`、`Noto Sans SC`、`Microsoft YaHei`、Arial、sans-serif。不要另加展示字体。官方大纲与导出文档保留来源和打印规则。

| 层级 | 工具类 | 大小 | 用途 |
| --- | --- | --- | --- |
| 页面标题 | `text-page-title` | 28/36 px；640 px 以下 24/32 px | 每页一个主要 `h1` |
| 区块标题 | `text-section-title` | 20/28 px | `h2` 与主要工作区分区 |
| 卡片标题 | `text-card-title` | 16/24 px | `h3`、卡片与更小标题 |
| 课程长标题 | `text-course-title` | 18/26 px | 标题触发器继承字号，可左对齐换行 |
| 阅读正文 | `text-body` | 16/26 px | 长文与来源正文 |
| 界面正文 | `text-control` | 桌面 14/22 px，手机 15/24 px | 列表内容与短段落 |
| 普通操作与字段 | `text-control` | 桌面 14/22 px，手机操作 13/18 px、输入文字 14/20 px | 单行按钮、菜单、选择器和文本字段，标题触发器继承标题字号 |
| 元信息 | `text-meta` | 13/18 px | 日期、数量与次要事实 |
| 受限图表课程代码 | `text-chart-code`、`text-chart-code-dense` | 8 px；双列重叠时 7 px | 仅用于按真实时长绘制的周图单元格完整课程代码 |

使用共享字号层级，不要靠任意缩小文字压缩拥挤页面。数字比较使用等宽数字，双语标签优先换行。

受限图表字号只用于空间数据标签。周图同时提供可读的 13 px 课程图例、完整的可访问事件名称与详情。不得用于控件、阅读正文，或作为事件身份的唯一展示。

## Layout

采用 4 px 间距节奏，常用 8、12、16、24、32 px。标题、工具栏与主内容保持对齐。宽屏时操作位于标题旁，手机上换行至下方。复用工作区容器，不为每个区块各选最大宽度。

使用弹性网格、`min-w-0`、可换行控件与有界溢出容纳长数据。窄屏保留核心身份和操作，通过可访问对话框或抽屉展示详情。表格、比较、日历和来源文档可在自己的有限区域滚动，避免整页横向溢出。空状态、加载与错误状态放在结果原位置，并给出相关下一步操作。

## Elevation & Depth

表面主要靠边框与底色区分。面板和浮层阴影用于重叠的抽屉、菜单与对话框，不将每行数据都做成悬浮卡片。需要运动解释状态变化时使用共享的 120/180/220 ms 时长。尊重减少动态效果偏好并保留原生滚动。

## Shapes

使用共享的 6/8/12/16 px 圆角，控件通常 8 px，面板 12–16 px。胶囊用于紧凑状态或分组，不替代标题；边框保持克制一致。

## Components

- 使用 [PageHeader 与 SectionHeading](src/components/ui/page-header.tsx) 统一标题语义和间距；可选说明必须补充有效信息。
- 使用 [Button](src/components/ui/button.tsx) 和现有输入、选择、对话框、抽屉组件。变体在组件自身实现内统一状态、焦点、禁用行为与尺寸。
- 在[类名合并器](src/lib/utils.ts)把语义字号注册为字体大小，前景色不能移除 `text-control`、`text-meta` 等字号角色。
- 使用 [Iconify](src/components/ui/icons.tsx)，常用图标随应用打包，额外的 `collection:name` 可按需加载。装饰图标对辅助技术隐藏；仅靠图标表达意义的控件提供可访问名称。
- 来源、时间与不确定性影响判断时要显示。翻译设置保留服务商选择，摘要优先保留可读内容、实际失败和恢复操作。
- 冲突审核显示变化字段、两侧值与明确选择，长比较限制在可滚动区域。
- 同一公共目的地在可见页头链接和展开菜单中只出现一次；规划与日历通过互补断点在直达链接和菜单之间切换。各尺寸均从结果工具栏打开课程筛选，详情面板保留受视口约束的阅读宽度。

## Do's and Don'ts

- Tailwind 工具类直接写在渲染元素的 `className`，条件工具类也在该处组合。共享组件变体保留在组件自身实现中。
- 不创建 `*.styles.ts`、导出的样式字典、跨文件类名映射、CSS Modules 或组件外观功能样式表，不用语义 CSS 选择器隐藏组件样式。
- 全局 CSS 仅保留 `@theme` 令牌、基础/reset 规则，以及关键帧、滚动、打印／文档输出等 CSS 需求。测试或交互钩子不能成为第二套样式系统。
- 双语使用简短具体的事实、状态与操作标签，避免装饰性眉题、重复来源解释、实现术语与常规宣传段落；保留必要运行状态和可采取行动的错误。
- 提供可见标签、语义标题、键盘操作、焦点提示、关联错误与足够对比度。翻译失败保留原文，未完成表单受到保护。
- 在桌面和手机宽度检查修改页面，覆盖键盘焦点、双语长文本与加载／错误状态。见[测试说明](docs/zh-CN/testing.md)与[界面动效](docs/zh-CN/design/interface-motion.md)。

## 组件采用表

文件路径相对于 `src/components/`。daisyUI 5 使用 `d-` 前缀，关闭主题，只加载 `stat` 与 `radialprogress`。展示组件的表面、边界、文字与项目令牌共用。使用 `npx skills install --frozen-lockfile -a codex` 可从项目锁文件复原官方技能。

| 控件 | 共享实现 | 实际页面 | 变体与例外 |
| --- | --- | --- | --- |
| 主内容与页标题 | `layout/app-shell.tsx`、`ui/page-header.tsx` | 课程、规划、日历、账号、管理、法律、指南、404 | 工作区、表单与阅读宽度。教师与登录账号的身份头部保留人物信息与专属操作。 |
| 筛选与字段 | `ui/workspace-panel.tsx`、`ui/search-field.tsx`、`ui/choice-select.tsx`、`ui/select.tsx` | 教师库、课程更新、课程查询和热门学科 | 筛选表单提交或选项即时生效。课程筛选面板还显示已选条件，手机使用 Sheet。 |
| 按钮与菜单 | `ui/button.tsx`、`layout/resources-menu.tsx` | 主导航、账号、收藏与管理 | 主次操作、描边、透明、危险操作和链接。菜单行支持 Radix 键盘导航。 |
| 弹层与标签页 | `ui/workspace-dialog.tsx`、`ui/sheet.tsx`、`ui/drawer.tsx`、`ui/tabs.tsx` | 课程详情、收藏分类、分享、转存、规划与账号 | 按任务和视口选择对话框、侧栏或底部抽屉。分享 Popover 与翻译菜单保留业务操作。转存草稿比较已选项目键与有效期。 |
| 课程摘要 | `catalog/course-summary.tsx`、`catalog/course-card.tsx`、`evaluations/rating-summary.tsx`、`rmp/rmp-course-preview.tsx`、`translation/translate-text.tsx` | 课程探索和已收藏课程 | 分区展示课程、反馈、排课。保留同一班次的多段 meeting 和日期范围，官方评价与 RMP 各自注明口径，展开后可查阅来源详情。 |
| 日程与规划进度 | `calendar/calendar-agenda-row.tsx`、`planning/planning-workspace.tsx` | 日程清单与规划概览 | 日程行按内容增高。带前缀的 daisyUI 环形进度对应已完成课程数，旁边有文字数值。周课表按真实时长绘制。 |
| 统计数值 | `ui/workspace-panel.tsx` | 教师档案与后台统计 | 带前缀的 daisyUI stat 包含标签、数值与可选单位。未知评分显示缺失，事件统计允许实际零值。 |
| 内容与状态 | `ui/workspace-panel.tsx`、`ui/page-status.tsx`、`brand/empty-result.tsx`、`ui/skeleton.tsx` | 诊断、管理、转存、404、页面错误、课程与教师搜索 | 行内状态和失败、结果列表空态、整页恢复或加载骨架。权限不足、链接不完整与过期使用对应业务文案。 |

### 课程与翻译控件

预览最多展示两组真实上课安排。优先选择已公布星期和起止时间的班次，再按班次号、class number 和 ID 排序。每行标明所属班次。同一班次、星期、时间和地点相同时才合并额外日期。其余安排可在卡内展开。三个课程详情标签整体居中。翻译设置标题使用控件字号，说明为 12/18。Bilibili 模型名称与图标共用品红色，并满足文字对比度要求。

### 课程名录、日历和阅读页

横向顶栏保留课程、收藏、个人与资料菜单。页面操作与标题并排，手机上可以换行。页脚保留项目标识、来源与法律链接。每张课程卡顶部展示课程名、编号、学生类型及相关操作。中部并列显示两组信息，一侧是官方评价与 RMP，另一侧分别展示教师和班次。卡片宽度小于 640px 时纵向排列。列表和网格视图都在卡片底部展示真实上课安排。

教师区最多叠放四张目录头像。缺少照片时显示姓名首字母，其余教师以人数表示。一个余位色块对应一个已加载班次。部分名单明确标注，各状态有文字计数。已核验的余位使用对应颜色，尚未核验的班次使用灰色斜纹。官方评分与量表、样本量和学期相邻。RMP 质量和难度各自对应实际样本。

高级搜索在关键词输入框旁展开，保留已有搜索词。桌面筛选在结果区内展开，窄屏采用共享 Sheet。每类筛选有独立标题，并以可选的行展示选项。桌面筛选面板与手机 Sheet 在切换类别时保持高度。手机先展示分组目录，选择后显示选项，返回时焦点回到原类别。分类标题首行保留官方名称，中文界面在第二行以较小、较灰的文字说明含义。选项沿用官方原文，如 Daytime 和 Evening。

日历将来源列表和活动日程放在同一工作区。手机规划先显示学期看板，再显示要求与工具。长文页在正文旁提供目录，手机课程说明使用主题选择器。账号权限与角色审计采用表格参考中的 shadcn Table，共用滚动容器、表头、行和单元格；数值列沿用等宽数字。[表格实现](src/components/ui/table.tsx)。进度环使用 daisyUI 前缀变量 `--d-value` 表示百分比。

| 控件 | 共享文件 | 实际页面 | 样式与业务例外 |
| --- | --- | --- | --- |
| 内容标签 | `ui/tabs.tsx` | 课程及规划详情、RMP 教师分区、收藏、大纲、热门和管理报告 | shadcn New York Radix Tabs。课程导航整体居中，来源项为样本量保留第二行，课程弹层保留滑动手势。 |
| 单选及多选组 | `ui/toggle-group.tsx`、`ui/toggle.tsx` | RMP 目录与管理、班次筛选、登录方式、收藏图标、分享、规划、历史和大纲 | 单选与多选分别使用一个值和一组值。单选分类条让标签与计数保持一行，可横向滚动，多选筛选可换行。接收页使用 outline 和间距 variant。 |
| 开关与单选设置 | `ui/switch.tsx`、`ui/radio-group.tsx` | 日历全天事件、排课偏好、日历图标与颜色 | 使用共享键盘、焦点及禁用状态。颜色选择同时给出名称和选中标志。 |
| 班次七日条 | `catalog/meeting-strip.tsx`、`catalog/sections-panel.tsx` | 课程摘要、课程详情、规划内课程详情 | 七个连续只读格，标签 12px，读屏使用完整星期。中英文条宽适配各自标签，筛选控件保留独立触摸区域。 |
| 翻译模型菜单 | `translation/translate-text.tsx` | 顶部翻译菜单、课程与词云 | 桌面和触屏共用 Radix 二级模型菜单。用键盘打开时聚焦当前模型，Escape 返回上级。Bilibili 保留标志与品牌文字颜色。 |

真实时长课表、拖放排序、词云权重、大纲定位与翻译保留各自的业务组件。教师统计和培养要求进度沿用带前缀的 daisyUI stat、radial-progress。

课程描述下方单列翻译操作。标题旁提供详情入口，点击卡片空白也能打开同一详情。两组来源的评分分别标注样本量。反馈图例区分肯定、提醒、褒贬并存和描述类标签的提及次数。展开的课表每页显示六组安排，可直接选择范围。下拉箭头紧邻当前值。页脚的更新浮层入口以 daisyUI 徽章显示短版本号，并列展示更新时间。关闭置顶导航菜单后，焦点返回触发按钮并保留阅读位置。

模拟排课的学期、校区和课程数在同一行对齐。生成前，每周课表提示与课程、班次偏好位于同一工作区。生成后，窄屏可以切换设置和课表。规划工作区的控件共用悬停、键盘焦点和禁用样式。

各尺寸的页眉都显示上下排列的站名和标语，窄屏标语随可用空间缩小。手机上的课程更新筛选两两并排。共享 Select 按当前值确定宽度，箭头紧邻文字。校区选择器用图标区分各分校、哥伦布主校区及全部校区。学期图标同时出现在当前值和选项中。历史记录按天分组，时间、标题和操作排在同一行，长标题保留完整无障碍名称。最近搜索和历史行展示学期、校区、筛选和排序，长行可横向滚动。收藏冲突逐字段并列展示本机与云端的值。

生成分享链接后先展示可选择的地址，复制成功时显示提示。支持系统分享的手机另提供分享按钮。弹窗内也可以操作网站更新通知。日历列表展示实际周预览，手机将操作排在预览下方。学期规划和账号分区直接使用页面内容宽度。
