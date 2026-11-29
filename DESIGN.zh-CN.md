---
name: WahO!
description: 清晰的双语 OSU 选课工作区。
colors:
  scarlet: "#ba0c2f"
  canvas: "#f5f7fa"
  surface: "#ffffff"
  ink: "#1e293b"
  muted: "#566477"
  line: "#dce2e9"
  accent-soft: "#fff1f3"
  success: "#286347"
typography:
  page-title:
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.25
  section-title:
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  card-title:
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontSize: "1rem"
    lineHeight: 1.65
  control:
    fontSize: "0.875rem"
    lineHeight: 1.5
  meta:
    fontSize: "0.8125rem"
    lineHeight: 1.5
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

使用 `bg-background`、`bg-card`、`text-foreground`、`text-muted-foreground`、`border-border` 等 Tailwind 主题工具类。画布为冷灰 `#f5f7fa`，表面为白色，主文字 `#1e293b`、次要文字 `#566477`、边框 `#dce2e9`。主要操作、当前导航与焦点环使用 Scarlet `#ba0c2f`，浅强调底色 `#fff1f3`。成功绿 `#286347`、警告色与危险色只表达有意义的状态，同时提供文字或图标，不能仅用颜色暗示教师身份已确认。

## Typography

使用 `--font-sans` 的系统字体栈：`-apple-system`、`BlinkMacSystemFont`、`Segoe UI`、`Noto Sans SC`、`Microsoft YaHei`、Arial、sans-serif。不要另加展示字体。官方大纲与导出文档保留来源和打印规则。

| 层级 | 工具类 | 大小 | 用途 |
| --- | --- | --- | --- |
| 页面标题 | `text-page-title` | 30 px；宽度不超过 640 px 时 28 px | 每页一个主要 `h1` |
| 区块标题 | `text-section-title` | 20 px | `h2` 与主要工作区分区 |
| 卡片标题 | `text-card-title` | 16 px | `h3`、卡片与更小标题 |
| 阅读正文 | `text-body` | 16 px | 解释、来源正文与表单内容 |
| 控件 | `text-control` | 14 px | 按钮、导航与紧凑标签 |
| 元信息 | `text-meta` | 13 px | 日期、数量与次要事实 |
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
- 来源、时间与不确定性影响判断时要显示。翻译控件显示真正返回结果的提供方，包括自动回退后的来源。
- 冲突审核显示变化字段、两侧值与明确选择，长比较限制在可滚动区域。
- 同一公共目的地在可见页头链接和展开菜单中只出现一次；规划与日历通过互补断点在直达链接和菜单之间切换。课程筛选桌面栏与移动入口使用同一断点，详情面板保留受视口约束的阅读宽度。

## Do's and Don'ts

- Tailwind 工具类直接写在渲染元素的 `className`，条件工具类也在该处组合。共享组件变体保留在组件自身实现中。
- 不创建 `*.styles.ts`、导出的样式字典、跨文件类名映射、CSS Modules 或组件外观功能样式表，不用语义 CSS 选择器隐藏组件样式。
- 全局 CSS 仅保留 `@theme` 令牌、基础/reset 规则，以及关键帧、滚动、打印／文档输出等 CSS 需求。测试或交互钩子不能成为第二套样式系统。
- 双语使用简短具体的事实、状态与操作标签，避免装饰性眉题、重复来源解释、实现术语与常规宣传段落；保留必要运行状态和可采取行动的错误。
- 提供可见标签、语义标题、键盘操作、焦点提示、关联错误与足够对比度。翻译失败保留原文，未完成表单受到保护。
- 在桌面和手机宽度检查修改页面，覆盖键盘焦点、双语长文本与加载／错误状态。见[测试说明](docs/zh-CN/testing.md)与[界面动效](docs/zh-CN/design/interface-motion.md)。
