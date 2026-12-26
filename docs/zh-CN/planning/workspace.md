# 迁移课表、模拟排课与导出

[English](../../planning/workspace.md) · [规划指南](guide.md) · [多学期排课](degree-search.md)

## 把整理好的课表放到另一份资料

浏览器会按账号记住最近选择的资料。带有资料或学期的链接优先。未选择资料或资料已删除时，打开“我的学业规划”。

有两份以上资料时，从当前资料、学年或学期旁打开迁移，选定目标后核对预览。来源资料始终保留，默认资料可以作为来源或目标。

- **整份资料**会替换目标内的资料和已保存的课表，包括导入的 BDP。目标资料的身份、其他方案和个人日历保留。先下载备份，再勾选确认。临时试排和浏览器里的求解结果不会复制。
- **仅课表**合入已安排的课程、可用的班次选择、备选组和模拟偏好。目标的成绩、BDP 和已有安排保留。学年或学期入口可缩小这个范围，课程留在原来的学期。
- **检查跳过项**。同课冲突、校区不相容或不完整的备选组会在预览中标明。另一窗口修改了资料时请重新预览。成功后还没有其他修改时，可撤回这次迁移。

## 比较模拟课表

优先选有余位、上课时间相容的组合。没有这样的完整课表时，智能模式先减少需要候补的班次，再依次比较最长队列和合计排队人数。同等条件下可以比较到校日、空档、最晚开始或最早结束的方案。相同组合会去重，最多保留 24 种。搜索受限时只展示找到的方案。

缺上课日期、余位过期或候补已满的班次不会进入智能推荐。可用只看时间的模式排查问题。已导入的注册班次保留，手动固定班次仍要检查余位。候补人数不等于录取概率，保存课表不会加入候补。已选同课其他班次、时间冲突和学分限制都会影响入选。详见 [OSU 候补规则](https://registrar.osu.edu/student-hub/course-enrollment-information/waitlist/)。

## 继续上次排课

在课表上方切换检查、比较、校区、毕业要求、班次和保存等分栏。可用左右键切换，Home 和 End 跳到首尾。点负荷柱会切到对应的两学期并聚焦目标学期。链接中的 `studyTab` 和 `studyPage` 只记录分栏和位置序号。

同一标签页刷新或返回时，先重新读取课程目录和开课依据。资料、选项、校区、课程证据、版本都相符时可复用结果。修改条件会清除旧结果，手动重新生成也会重新计算。临时缓存不含原始报告、注册确认和班次核验。存储受限时仍可重新计算。应用前会再次核对，预览不等于已保存。

## 导出给自己或顾问

在学期规划或排课结果中选择导出。语言只用于文件和预览。选择 PDF、PNG 或 JSON 后，核对预览再下载。

- 勾选完整课表可把有明确学期的已修课程放回原学期，覆盖从入学到毕业的已知安排。每次打开都需主动勾选。未注明学期的课程不推测日期。
- PDF 可搜索，PNG 按预览页保存。课程按学期分组，转校和学院手续等须知另起页。估计学分与未知学分分开标记。
- 学期规划和完整课表使用 `waho.semester-plan.v1`，不附成绩、个人报告或班次选择。专业排课仍可按原范围导出详细版 v2 和兼容版 v1。下载前请查看文件包含的课程。

## 设计参考与落点

下表列出本次查阅的产品功能及对应实现。选课规则以学校为准。

| 产品功能 | 在规划中的应用 |
| --- | --- |
| [IBM Carbon · 分栏](https://carbondesignsystem.com/components/tabs/usage/) | 同时只显示一个结果面板，左右方向键切换。 |
| [IBM Carbon · 数据表](https://carbondesignsystem.com/components/data-table/usage/) | 各学期导出的学分列对齐。 |
| [IBM Carbon · 步骤提示](https://carbondesignsystem.com/components/progress-indicator/usage/) | 迁移确认前保留选定的范围。 |
| [IBM Carbon · 对话框](https://carbondesignsystem.com/components/modal/usage/) | 覆盖前先核对目标和后果。 |
| [IBM Carbon · 局部加载](https://carbondesignsystem.com/components/inline-loading/usage/) | 后台计算时仍可编辑设置。 |
| [IBM Carbon · 操作通知](https://carbondesignsystem.com/components/notification/usage/) | 保存失败时在原处提供恢复路径。 |
| [IBM Carbon · 结构化列表](https://carbondesignsystem.com/components/structured-list/usage/) | 分开呈现学期、课号和学分。 |
| [IBM Carbon · 卡片](https://carbondesignsystem.com/components/tile/usage/) | 每种排法和它的取舍放在一起。 |
| [IBM Carbon · 内容切换](https://carbondesignsystem.com/components/content-switcher/usage/) | 预览时直接切换文件格式。 |
| [IBM Carbon · 分页](https://carbondesignsystem.com/components/pagination/usage/) | 保留全部负荷柱，每次只展开两个学期。 |
| [IBM Carbon · 下拉选择](https://carbondesignsystem.com/components/dropdown/usage/) | 按名字选择目标资料。 |
| [AWS Cloudscape · 标签页](https://cloudscape.design/components/tabs/) | 结果各栏共用同一导出按钮。 |
| [AWS Cloudscape · 对照面板](https://cloudscape.design/components/split-panel/) | 写入前对照目标与即将加入的内容。 |
| [AWS Cloudscape · 引导操作](https://cloudscape.design/components/wizard/) | 先定范围和目标，再执行。 |
| [AWS Cloudscape · 内容容器](https://cloudscape.design/components/container/) | 预计学分和负荷共用一块区域。 |
| [AWS Cloudscape · 反馈条](https://cloudscape.design/components/flashbar/) | 迁移成功后就地撤回。 |
| [AWS Cloudscape · 表格](https://cloudscape.design/components/table/) | 超长学期跨页时重复表头。 |
| [AWS Cloudscape · 方案卡片](https://cloudscape.design/components/cards/) | 把不同排法的差异放到扫一眼能看到的位置。 |
| [AWS Cloudscape · 分段选择](https://cloudscape.design/components/segmented-control/) | 明确当前文件格式。 |
| [AWS Cloudscape · 折叠详情](https://cloudscape.design/components/expandable-section/) | 把课程依据留在详情里。 |
| [Microsoft · Excel 工作表](https://support.microsoft.com/en-us/office/move-or-copy-worksheets-or-worksheet-data-47207967-bbb2-4e95-9b5c-3c174aa69328) | 保留来源，用户自行选定目标。 |
| [Microsoft · 多标签视图](https://learn.microsoft.com/en-us/windows/apps/design/controls/tab-view) | 切换视图不修改资料。 |
| [Microsoft · 导航](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview) | 把页面选择和针对资料的操作分开。 |
| [Microsoft · 命令栏](https://learn.microsoft.com/en-us/windows/apps/design/controls/command-bar) | 在学期和学年旁直接提供迁移。 |
| [Microsoft · 对话框](https://learn.microsoft.com/en-us/windows/apps/design/controls/dialogs-and-flyouts/dialogs) | 整份替换需要明确确认。 |
| [Microsoft · 行内消息](https://learn.microsoft.com/en-us/windows/apps/design/controls/infobar) | 列明跳过的课程，其他课程仍可迁移。 |
| [Microsoft · 进度反馈](https://learn.microsoft.com/en-us/windows/apps/design/controls/progress-controls) | 在当前操作旁显示处理状态。 |
| [Google · 表格打印](https://support.google.com/docs/answer/143346?hl=en) | 下载前选择导出范围。 |
| [Google · 日历事件](https://support.google.com/calendar/answer/37113?hl=en) | 区分本学期和整个学年。 |
| [Google · 日历导出](https://support.google.com/calendar/answer/37111?hl=en) | 只导出所选资料。 |
| [Google · 日历导入](https://support.google.com/calendar/answer/37118?hl=en) | 清楚标出哪个目标会收到数据。 |
| [Google · 文件下载](https://support.google.com/docs/answer/49114?hl=en) | 同一份课表可选多种下载格式。 |
| [GitHub · 项目视图](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/managing-your-views) | 刷新后按网址恢复结果栏。 |
| [GitHub · 路线图](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-roadmap-layout) | 翻看学期时仍有完整时间跨度的负荷总览。 |
| [GitHub · 项目导出](https://docs.github.com/en/issues/planning-and-tracking-with-projects/managing-your-project/exporting-your-projects-data) | 除打印版外提供结构化数据。 |
| [GitHub · 表格布局](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-table-layout) | 同类课程字段保持固定顺序。 |
| [Notion · 数据库视图](https://www.notion.com/help/views-filters-and-sorts) | 各栏查看同一份结果，无需反复求解。 |
| [Notion · 文档导出](https://www.notion.com/help/export-your-content) | 导出语言与网站语言独立。 |
| [Notion · 时间线](https://www.notion.com/help/timelines) | 课程按学期排列，不按导入先后排列。 |
| [Notion · 日历](https://www.notion.com/help/calendars) | 从总览直达某学期。 |
| [Notion · 按钮](https://www.notion.com/help/buttons) | 按钮附近写明影响范围。 |
| [Notion · 页面布局](https://www.notion.com/help/layouts) | 毕业要求另设分栏，转校须知另起页。 |
