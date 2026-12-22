# WahO! 2.0 界面设计参考

[English](../../design/interaction-patterns.md) · 简体中文 · [设计系统](../../../DESIGN.zh-CN.md) · [测试方法](../testing.md)

按任务选择交互模式，再用本站的数据、权限和版式实现。产品帮助和设计系统提供交互依据，课程含义、身份确认和可见范围以本站规则为准。新增页面或改变流程前，先核查对应模式，再检查桌面、手机、键盘、中英文和失败恢复。

## 全站导航与编辑

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 导航栏 | [Carbon UI shell](https://www.carbondesignsystem.com/building-blocks/core/components/ui-shell-header/specifications) · [Atlassian Navigation](https://atlassian.design/components/navigation-system/layout/usage) | 课程、收藏和个人工具始终可达。规划和日历根据宽度在直达链接与菜单间切换，同一入口只出现一次。 |
| 返回顶部 | [NN/g Back to Top](https://www.nngroup.com/articles/back-to-top/) · [Ant Design FloatButton](https://ant.design/components/float-button/) | 长页面保留一个位置稳定且有名称的入口。只避让可见的固定控件和已经吸附的粘性控件。滚动文字、卡片和页脚时保持原位。保留缩放，模态窗口打开时隐藏入口。 |
| 页脚 | [USWDS Footer](https://designsystem.digital.gov/components/footers/) · [W3C Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum) | 按项目、数据、条款和版本组织链接。为短链接留出足够空间显示键盘焦点。 |
| 搜索与筛选 | [Linear Search](https://linear.app/docs/search) · [Carbon Search](https://carbondesignsystem.com/components/search/usage/) · [Apple Text Fields](https://developer.apple.com/design/human-interface-guidelines/text-fields) | 用清晰的输入框、放大镜和示例提示标出可搜索区域。搜索范围与查询相邻，结果附近展示生效条件和清除操作。 |
| 编辑和只读值 | [Atlassian Inline Edit](https://atlassian.design/components/inline-edit/inline-editable-textfield/usage) · [Carbon Read-only](https://www.carbondesignsystem.com/building-blocks/core/patterns/read-only-states) · [W3C Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast) | 字段用常驻标签或编辑图标配合可见边界。填入后仍能辨认编辑入口，可选中的只读链接另设复制操作。 |
| 候选项和标签 | [WAI-ARIA Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) · [Apple Token Fields](https://developer.apple.com/design/human-interface-guidelines/token-fields) | 先给常用项，输入时筛选，单独列出自定义选项。保留方向键、回车、退出和输入法组词。 |
| 操作名称 | [W3C Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name) · [Carbon Buttons](https://www.carbondesignsystem.com/building-blocks/core/components/button/accessibility) | 操作名称沿用屏幕上的文字。添加首个标签后，命令名称随按钮文字一起变化，方便语音操作。 |
| 弹窗与焦点 | [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog) · [W3C Dialog](https://www.w3.org/WAI/WCAG22/Techniques/html/H102) · [W3C Focus Visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum) | 焦点留在当前层，被选中的控件需滚出固定栏的遮挡范围，关闭后焦点回到触发按钮。 |
| 选择与确认控件 | [ChoiceSelect](../../../src/components/ui/choice-select.tsx) · [Checkbox](../../../src/components/ui/checkbox.tsx) · [Confirmation](../../../src/components/ui/confirmation.tsx) | 复用站内选择组件与确认弹窗，保留标签、键盘操作和焦点回退。半选用短横线表示。 |
| 列表与批量操作 | [Carbon Data Table](https://carbondesignsystem.com/components/data-table/usage/) · [Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui) | 同类数据纵向对齐，单行操作紧邻对应对象。选中后显示所选范围和批量操作。 |
| 语言、翻译和撤销 | [Chrome Languages](https://support.google.com/chrome/answer/173424/change-chrome-languages-and-translate-web-pages-computer) · [Apple TipKit](https://developer.apple.com/documentation/tipkit/highlightingappfeatureswithtipkit) · [Carbon Notifications](https://www.carbondesignsystem.com/building-blocks/core/components/notification/guidelines) | 保留原文，允许切回。首次引导等到翻译按钮进入屏幕后再出现，在工具行内为可关闭的提示预留位置。 |
| 页面不存在或加载失败 | [GOV.UK 404](https://design-system.service.gov.uk/patterns/page-not-found-pages/) · [GOV.UK Service Errors](https://design-system.service.gov.uk/patterns/problem-with-the-service-pages/) · [Atlassian Illustrations](https://atlassian.design/foundations/illustrations) | 折叠校园地图用不同标记说明状态。链接失效可返回课程查询，加载失败可重试，两种页面都能原地反馈。 |

## 课程发现与详情

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 首页课程检索 | [Linear Search](https://linear.app/docs/search) · [Apple Search Fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) | 学期和校区紧邻搜索框。Ctrl 或 Command 加 K 聚焦查询，回车提交。重新选中搜索字段能继续修改已有条件。 |
| 搜索字段提示 | [Gmail Search](https://support.google.com/mail/answer/7190) · [Atlassian Text Field](https://atlassian.design/components/textfield/usage/) · [GitHub Primer Forms](https://primer.style/product/ui-patterns/forms/) | 输入后仍显示所选字段的规则。教师姓名解释通配符，课程号提醒保留小数与后缀。联想不可用时，仍可直接提交。 |
| 高级搜索和筛选 | [Airbnb Filters](https://www.airbnb.com/help/article/479) · [Carbon Dropdown](https://carbondesignsystem.com/components/dropdown/usage/) | 一次编辑一个带名称的条件，按需打开低频筛选，重试时保留检索内容。 |
| 最近查询 | [Jira Quick Find](https://confluence.atlassian.com/cloud/blog/2025/10/atlassian-cloud-changes-sep-29-to-oct-6-2025) · [Google Search History](https://support.google.com/websearch/answer/17024959) | 搜索框下方保留一行最近记录，长组合横向查看，能进入完整历史。 |
| 课程卡片 | [Fluent Cards](https://fluent2.microsoft.design/components/web/react/core/card/usage) · [Fluent Avatar Group](https://fluent2.microsoft.design/components/web/react/core/avatargroup/usage) · [Google Calendar](https://support.google.com/calendar/answer/7638168) · [Carbon Filtering](https://carbondesignsystem.com/patterns/filtering/) | 课程代码与学期占首行，下一行展示完整课名。学分、日期、时段、地点保持可读。班次筛选按分组显示独立标题，讨论和反馈各有不同图标及文字。 |
| 余位方格和状态 | [GitHub Contribution Graph](https://github.blog/changelog/2023-03-02-accessibility-improvements-for-the-contribution-graph/) | 方格提供统一的键盘入口，方向键移动到具体班次并可直接打开。余位和核验时间有文字说明。 |
| 详情抽屉和班次表 | [Fluent Drawer](https://fluent2.microsoft.design/components/web/react/core/drawer/usage) · [Carbon Tabs](https://carbondesignsystem.com/components/tabs/usage/) · [Carbon Data Table](https://carbondesignsystem.com/components/data-table/usage/) | 查询与规划共用侧栏或手机底部抽屉。顶部并列放课号、学分、课程编码和紧凑操作。复用班次、评价和大纲页签。班次表在可视范围内滚动，定位班次后让焦点露在页签下方。 |
| 官方与 RMP 评分 | [Carbon Content Switcher](https://carbondesignsystem.com/components/content-switcher/usage/) · [Excel Sparklines](https://support.microsoft.com/en-us/excel/analyze-trends-in-data-using-sparklines) | 教师姓名、核验状态、范围、邮箱与外部档案分行，允许自然换行。标签提及明确标为积极、负面、中立。外部赞踩使用带来源说明的只读文本，同时标明统计时段。 |
| 大纲阅读器 | [Drive Preview](https://support.google.com/drive/answer/2423485) · [Carbon Accordion](https://carbondesignsystem.com/components/accordion/usage/) | 在当前课程内选择、排序和预览文档，原文和翻译操作跟随大纲。 |
| 发现好课 | [GitHub Trending](https://github.com/trending) · [Android Insets](https://developer.android.com/develop/ui/views/layout/edge-to-edge) | 在同一列表对齐科目和评分，按内容切换，避免暗示官方排名。整行可点的列表在右侧为反馈入口留出空间。 |
| 课程更新 | [GitHub Activity](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/using-the-activity-view-to-see-changes-to-a-repository) | 先显示变更对象与类型，再按需筛选、对比具体字段。 |

## 推荐课单与讨论

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 专业课单发现 | [Linear Filters](https://linear.app/docs/filters) | 按专业、情景、课程或外校筛选，返回后保留筛选条件。标明备选命中，换课需另行操作。更换入学年会平移日期，开课情况仍需复核。 |
| 学期负荷 | [IBM Carbon axes](https://carbondesignsystem.com/data-visualization/axes-and-labels/) · [Carbon color](https://carbondesignsystem.com/data-visualization/color-palettes/) · [Apple Charts](https://developer.apple.com/videos/play/wwdc2023/10037/) · [Carbon legends](https://carbondesignsystem.com/data-visualization/legends/) | 柱高从零起算，按学年分组。标出季节与学分，点击直达对应课程。分清已发布、推算、外修待审与预留学分。图例紧邻学年导航。 |
| 课单版本与对比 | [Apple Compare](https://www.apple.com/iphone/compare/) · [Fluent Cards](https://fluent2.microsoft.design/components/web/react/core/card/usage) · [WAI Carousel](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/) · [NN/g Comparison Tables](https://www.nngroup.com/articles/comparison-tables/) | 每种情景标明一项可核对的差异。进入对比时，页头导航下方的对比条显示 0/2。从卡片或对比条选择两项，点击“对比”后查看结果。按实际学期对齐，保留空暑期，比较总学分、单期最高和暑期学分。 |
| 与个人规划对比 | [NN/g Comparison Tables](https://www.nngroup.com/articles/comparison-tables/) | 可私下对比主规划或已保存方案。同学期相同课程只列一次，学分待核或预留位用问号标记。网址不含个人规划数据。 |
| 课程与学位核对 | [Fluent Drawers](https://fluent2.microsoft.design/components/web/react/core/drawer/usage) · [Google Calendar](https://support.google.com/calendar/answer/6110849) | 用示例解释培养计划（BDP）和通识（GE）代码，就近展示编排前提与依据。课程面板将先修条件、评教与外校对应分开，关闭后回到原课。 |
| 学期编辑 | [Linear Boards](https://linear.app/docs/board-layout) · [WCAG Dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) | 用图标和学期名补充季节色。只读与可编辑课程共用学科标记，拖动操作另有按钮入口。 |
| 课单发现与详情 | [Apple Music](https://support.apple.com/guide/iphone/create-edit-and-delete-playlists-iph21addc265/ios) · [Spotify Playlists](https://support.spotify.com/us/article/create-playlists/) · [Spotify Library](https://support.spotify.com/ph-en/article/sort-and-filter/) | 用笔记本封面或紧凑列表浏览。分区编号和课程顺序分层，评分就地显示。点课程查看完整批注与班次。 |
| 课单名称与封面 | [Apple Music](https://support.apple.com/guide/iphone/create-edit-and-delete-playlists-iph21addc265/ios) · [Spotify Covers](https://newsroom.spotify.com/2020-12-08/how-to-upload-a-custom-playlist-image-using-your-phone/) · [Atlassian Inline Edit](https://atlassian.design/components/inline-edit/inline-editable-textfield/usage) · [Notion Icons](https://www.notion.com/help/guides/page-icons-and-covers) | 封面旁以大标题引导命名，保留输入线和铅笔。支持图片网址或可配色的图标封面，书脊和书签只出现在图标封面上。 |
| 署名、可见性与富文本 | [YouTube Music](https://support.google.com/youtubemusic/answer/7205933) · [Notion Editing](https://www.notion.com/help/writing-and-editing-basics) | 标题下保留可编辑的署名和当前可见性。点开可见性才选择权限，简介在原位编辑，格式工具随编辑状态出现。 |
| 适用人群和标签 | [Apple Token Fields](https://developer.apple.com/design/human-interface-guidelines/token-fields) · [QQ Music walkthrough](https://jingyan.baidu.com/article/ed2a5d1f6497a448f6be17a3.html) · [WAI-ARIA Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) | 专业、学历、年级、学期、时段和主题先提供候选，可按别名联想、展开更多或创建自定义标签。 |
| 添加课程和分区 | [Spotify Folders](https://support.spotify.com/az-en/article/playlist-folders/) · [Google Drive Selection](https://support.google.com/drive/answer/2563044) | 可从课程目录或自己的收藏中选课，支持按收藏夹筛选和批量添加，也可查看未分类条目。长文件夹名与数量分开显示，跨文件夹重复的课程和班次只添加一次。 |
| 分学期编排 | [Fluent Toolbar](https://fluent2.microsoft.design/components/web/react/core/toolbar/usage) | 从空白或专业模板开始，可复制、重命名版本。课程安排、版本与要求、共用信息分区编辑。发布前校验课号、学分、备选和来源。预览复用阅读页。 |
| 比较改动 | [GitHub Change Review](https://docs.github.com/en/pull-requests/get-started/reviewing-pull-requests-quickstart) · [Word Track Changes](https://support.microsoft.com/en-us/word/training/track-changes-in-word) | 在课程号、班号和变动字段上方保留所属分区。两个版本就地对照，每一处冲突都显示处理状态。 |
| 追踪、建立副本和合并 | [GitHub Sync Fork](https://docs.github.com/en/pull-requests/how-tos/work-with-forks/syncing-a-fork) · [GitHub Pull Requests](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-a-pull-request-from-a-fork) · [GitHub Conflicts](https://docs.github.com/en/pull-requests/reference/merge-conflicts) · [GitHub Pull Request Review](https://docs.github.com/en/pull-requests/reference/pull-requests) | 区分关注、独立副本和贡献。原课单下方只列出有实质变化的公开独立副本。比较版本时参照共同基线，逐项处理冲突。应用前重新核对两端版本，隐藏私有修改与账号信息。 |
| 评论、投票与举报 | [Reddit Voting](https://support.reddithelp.com/hc/en-us/articles/7419626610708-What-are-upvotes-and-downvotes) · [Google Maps Reviews](https://support.google.com/maps/answer/6230175) · [GitHub Reports](https://docs.github.com/en/communities/moderating-comments-and-conversations/managing-reported-content-in-your-organizations-repository) | 同校区同一课程跨学期共用讨论和赞踩。发言前可以选填学期标签，标签不会拆分讨论。班次保留开课学期与班号。查看翻译时可随时返回原文。投票操作、举报和外部统计各自独立。 |

## 教师库与档案

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 教师库检索 | [Carbon Search](https://carbondesignsystem.com/components/search/usage/) · [Google Search](https://support.google.com/websearch/answer/142143) · [Carbon Filters](https://carbondesignsystem.com/patterns/filtering/) | 搜索旁保留校区和身份筛选，提供提交、清空与重置，服务失败时保留查询。 |
| 结果视图与对比 | [Finder Views](https://support.apple.com/en-euro/guide/mac-help/mchldaafb302/mac) · [Apple Compare](https://www.apple.com/iphone/compare/) · [Carbon Modal](https://carbondesignsystem.com/components/modal/usage/) | 切换视图保留选中教师。每位教师占一列，按相同指标对照，横向滚动限制在表内，关闭后恢复焦点。 |
| 教师档案与任课 | [Spotify for Artists](https://artists.spotify.com/blog/making-the-most-of-your-artist-profile-on-spotify) · [Carbon Accordion](https://carbondesignsystem.com/building-blocks/core/components/accordion/guidelines) | 先展示教师身份与来源，能从具体课程跳到评价。在手机上按需展开附加信息。 |
| 分布图 | [Apple Charts](https://developer.apple.com/videos/play/wwdc2022/110340/) | 采用共同基线，直接标出档位、数量，保留来源量表。 |
| 主题、评价与教师回复 | [Maps Place Topics](https://support.google.com/business/answer/6088158) · [Maps Reviews](https://support.google.com/maps/answer/6230175) · [Carbon Pagination](https://carbondesignsystem.com/components/pagination/usage/) | 区分归纳主题和原始评价。日期、翻译、回复、票数来源和翻页操作靠近正文。 |
| 空结果和加载状态 | [Carbon Loading](https://carbondesignsystem.com/patterns/loading-pattern/) · [Carbon Empty States](https://carbondesignsystem.com/patterns/empty-states-pattern/) | 加载时保留上下文，无结果时允许清除筛选，来源不可用时可以重试。 |

## 学期规划、日历与 SSLE

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 学期工作区 | [Buckeye Degree Planner](https://registrar.osu.edu/buckeye-degree-planner/student-guide/) · [Degree Works](https://registrar.wwu.edu/degree-works/plans) · [Linear Boards](https://linear.app/docs/board-layout) · [Atlassian Accessibility](https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines/) | 已获、在修、计划学分分别展示。保留重修和冲突记录。无学期的在修记录仅在能唯一对应已结课记录时合并展示。待安排条目可隐藏、恢复，保留原始依据。 |
| 筛选、移动和修改 | [Linear Filters](https://linear.app/docs/filters) · [Trello Move](https://support.atlassian.com/trello/docs/moving-cards-or-lists/) · [Atlassian Drag and Drop](https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines/) | 筛选时保留完整学期总学分。拖柄旁提供移动菜单，移动时保留校区。分段学期名称保持完整。紧凑展示期末成绩和撤销入口，区分手动与导入值，备注选填。 |
| 毕业要求与课程组 | [Trello Checklists](https://support.atlassian.com/trello/docs/adding-checklists-to-cards/) · [Degree Works Audit](https://www.winthrop.edu/uploadedFiles/recandreg/degree-works/degree-works-student-educational-planner-sep-student-instructions.pdf#page=15) · [Atlassian Panels](https://atlassian.design/components/panel/usage/) | 宽屏并排查看选课助手、毕业要求与计划。针对选中目标搜索，手机按需展开对应任务。 |
| 多方案、样表与推荐 | [Degree Works Templates](https://academics.umw.edu/registrar/degree-completion-requirements/babs-and-bls/tips-for-degree-works/) · [Atlassian Text Field](https://atlassian.design/components/textfield/usage/) · [Google CP-SAT](https://developers.google.com/optimization/cp/cp_solver) · [Google Re-ranking](https://developers.google.com/machine-learning/recommendation/dnn/re-ranking) | 展示审核版本与来源，示例学期和学业要求各自标识。保存建议前列明排序依据、缺失的先修条件、负担上限与待核实信息。未来预测不计入已获学分。 |
| 模拟排课 | [College Scheduler](https://www.calstatela.edu/registrar/enrollment-step-3-plan-your-schedule/) · [Schedule Planner](https://www.csueastbay.edu/aps/academic-services/schedule-planner---step-by-step-guide.pdf#page=1) · [Apple Calendar](https://support.apple.com/guide/calendar/set-up-or-delete-a-repeating-event-icl1018/mac) | 按星期避开全天或指定时段，锁定班次，保存前核对冲突。美东时间周课表配日程列表和教学周选择器。区分自主学习与时间待定班次。支持调整班次，保存时明确选择新建或替换课表。 |
| 报告导入和备份 | [BDP Progress](https://registrar.osu.edu/buckeye-degree-planner/advisor-guide/progress-tab/) · [Dropbox Upload](https://help.dropbox.com/create-upload/add-files) · [Linear Export](https://linear.app/docs/exporting-data) | 文件操作按报告来源区分，在本地读取 PDF，下载前标明导出范围。 |
| 方案分享与接收 | [Notion Publish](https://www.notion.com/en-gb/help/guides/publish-notion-pages-to-the-web) · [Notion Duplicate](https://www.notion.com/help/duplicate-public-pages) | 分享前核对范围。在 `/planning/share/[id]` 先只读预览，再决定是否复制到自己的方案。 |
| 个人日历 | [Google Calendar Views](https://support.google.com/calendar/answer/6110849) · [Calendar Density](https://support.google.com/calendar/answer/15619910) | 集中放置日期导航和视图入口。日程按天分组，时间紧邻事件。已选日历以勾选状态与浅色底标识，并保留清晰的来源名称。 |
| 事件编辑与提醒 | [Google Calendar Events](https://support.google.com/calendar/answer/72143) · [Calendar Notifications](https://support.google.com/calendar/answer/37242) · [Holidays](https://support.google.com/calendar/answer/13748345) · [Fluent Drawer](https://fluent2.microsoft.design/components/web/react/core/drawer/usage) | 通过侧栏从摘要直接切换到编辑，返回时保留当前事件、日期和焦点。标明只读来源，分别呈现默认提醒、例外和停课日。 |
| 日历分享与订阅 | [Google Calendar Share](https://support.google.com/calendar/answer/37083) · [Outlook Subscription](https://support.microsoft.com/en-gb/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web) | 区分网页链接、订阅与单次下载，在 `/calendar/shared` 预览后再订阅或复制。 |
| SSLE 日程和倒计时 | [Google Classroom](https://support.google.com/edu/classroom/answer/6020284) · [SharePoint Countdown](https://support.microsoft.com/en-us/sharepoint/sites-pages/use-the-countdown-timer-web-part) · [Carbon Progress](https://carbondesignsystem.com/components/progress-indicator/usage/) | 临近任务与截止时间、时区相邻。开放、截止和报告日期关联到月历。 |
| 问卷开放与选课余位 | [OSU Registrar](https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp) · [OSU Schedule Planner](https://it.osu.edu/student-information-system-sis/sis-my-buckeye-link-reference-guide/how-to-plan-your-schedule-using-schedule-planner) | 问卷开放状态单独标明。多名教师合授的同一班次计一次。选课余位在班次方格里查看。 |
| 课程问卷提示 | [Atlassian Section Message](https://atlassian.design/components/section-message/usage) · [Apple Typography](https://developer.apple.com/design/human-interface-guidelines/typography) | 截止日期、时间、时区和截止说明保持同一行。课程抽屉变窄时，评价和日程操作一起换行。 |
| SSLE 月历与班次 | [Calendar Shortcuts](https://support.google.com/calendar/answer/37034) · [Adobe Calendar](https://react-aria.adobe.com/Calendar) · [Carbon Data Table](https://carbondesignsystem.com/components/data-table/usage/) | 键盘可选择日期并回到今天。手机上将日期和截止说明保持在同一行。查找教师或班次，按行展开，下载时标明日历文件类型。 |

## 收藏、历史、分享与转存

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 收藏夹与收藏入口 | [Notion Sidebar](https://www.notion.com/help/navigate-with-the-sidebar) · [Drive Organize](https://support.google.com/drive/answer/2375091) · [Firefox Bookmarks](https://support.mozilla.org/en-US/kb/bookmarks-firefox) | 收藏浮层跟随当前按钮。并列展示文件夹名称、图标、归属与数量。按 Escape、切换页面或锚点消失时收起。持久化结果同步到同一项目的每个收藏按钮。 |
| 资料库与多选 | [Spotify Library](https://support.spotify.com/ph-en/article/sort-and-filter/) · [Drive Selection](https://support.google.com/drive/answer/2563044) · [Notion Library](https://www.notion.com/help/manage-your-library) · [Drive Sharing](https://support.google.com/drive/answer/7166529?hl=en) | 按科目分组显示紧凑条目。移动、分享或删除前展示数量和目标位置。预览分类变化、冲突与导入范围。重复导入保护本机修改，失败时允许重试。 |
| 更新提醒和备份 | [Sheets Notifications](https://support.google.com/docs/answer/91588) · [Drive Versions](https://support.google.com/drive/answer/2409045) · [Google Export](https://support.google.com/accounts/answer/3024190) | 班次旁设置余位提醒，大纲保留版本。区分按范围导出与完整私人备份，导入前先预览。 |
| 最近记录固定列 | [USWDS Table](https://designsystem.digital.gov/components/table/) · [Atlassian Overflow](https://atlassian.design/foundations/elevation/) | 横向查看较长课程名称时，时间、选择框和删除操作始终可见。只在有内容被遮住的一侧显示阴影。 |
| 最近记录 | [Chrome History](https://support.google.com/chrome/answer/95589) · [Google Activity](https://support.google.com/accounts/answer/465) | 按天归组，可先搜索再勾选和删除。暂停记录、清空历史和导出本机数据分别操作。 |
| 页面与收藏分享 | [Chrome Share](https://support.google.com/chrome/answer/10051760) · [Drive Search](https://support.google.com/drive/answer/2375114) · [Drive Sharing](https://support.google.com/drive/answer/7166529) | 先确认页面或收藏对象，再选择条目、核对目录范围与权限，复制链接或使用系统分享。 |
| 链接管理与公开码 | [Dropbox Activity](https://help.dropbox.com/share/sent-received-transfers) · [Drive Access](https://support.google.com/drive/answer/7166529) · [Google Meet](https://support.google.com/meet/answer/9303069) | 标题旁展示有效状态与期限，区分更换和撤销。公开码有独立输入、提交和恢复入口。 |
| 接收预览 | [Drive Shared Items](https://support.google.com/drive/answer/2375057) · [Drive Filters](https://support.google.com/drive/answer/2375114) | 区分来源、选中条目和目标位置。按类型搜索，复制前选择是否保留文件夹结构。 |
| 设备转存与批准 | [Dropbox Transfer](https://help.dropbox.com/share/create-dropbox-transfer) · [AirDrop Code](https://support.apple.com/en-la/119857) · [Google Messages](https://support.google.com/messages/answer/7611075) | 区分六位配对码、发件端确认、接收端导入与回执。按阶段提供重试和撤销。 |

## 账号、反馈与诊断

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 登录与注册 | [Apple Accounts](https://developer.apple.com/design/human-interface-guidelines/managing-accounts) · [Google Passkeys](https://developers.google.com/identity/passkeys/ux/user-interface-design) | 密码、验证码和通行密钥各自对应明确的登录方式。就近校验，保留找回入口。 |
| 六位数字输入 | [Google OTP Forms](https://web.dev/articles/sms-otp-form) · [shadcn Input OTP](https://ui.shadcn.com/docs/components/base/input-otp) · [MDN Selection Change](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/selectionchange_event) | 验证码、分享码和配对码各使用单个数字文本输入框。高亮格跟随真实光标和选区，点选一位可以直接替换。 |
| 个人资料、邮箱与设备 | [Google Profile](https://support.google.com/accounts/answer/27442) · [GitHub Email](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/changing-your-primary-email-address) · [Google Devices](https://support.google.com/accounts/answer/3067630) | 区分可编辑昵称、学校认证、登录邮箱和登录设备，撤销操作紧邻对应会话。 |
| 同步与冲突 | [OneDrive Status](https://support.microsoft.com/en-us/onedrive/what-do-the-onedrive-icons-mean) · [GitHub Compare](https://docs.github.com/en/pull-requests/how-tos/commit-changes/comparing-commits) | 按数据类型显示状态与最近结果，先核对本机与云端差异，再决定保留的记录。 |
| 点选和定位 | [Vercel Comments](https://vercel.com/docs/comments) · [Chrome Inspect Mode](https://developer.chrome.com/docs/devtools/inspect-mode) · [TalkBack Controls](https://support.google.com/accessibility/android/answer/6007066) | 按标题、按钮等类型标注，配合序号和布局示意。名称从元素类型生成，不采集页面文字。管理员展开快照后可核对滚动坐标。 |
| 反馈入口和元素标注 | [Intercom Messenger](https://www.intercom.com/help/en/articles/6612589-set-up-and-customize-the-messenger) · [Apple Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Figma Comments](https://help.figma.com/hc/en-us/articles/360041068574-Add-comments-to-files) · [Vercel Comments](https://vercel.com/docs/comments/using-comments) | 拖动或按方向键移动悬浮入口，按 Esc 取消。滚动时保留用户选定的位置。多次标注时保留草稿，布局快照与文字说明分别展示。 |
| 错误上报、可选信息与回执 | [Sentry Issues](https://docs.sentry.io/product/issues/issue-details/) · [Edge Diagnostics](https://support.microsoft.com/en-us/edge/learn-more-about-diagnostic-data-collection-in-microsoft-edge) · [GOV.UK Confirmation](https://design-system.service.gov.uk/patterns/confirmation-pages/) | 运行异常时邀请检查报告。先在本地预览，勾选后才随反馈发送。失败时保留草稿，成功后可选择和复制编号。 |
| 浏览器诊断 | [Firefox Troubleshooting](https://support.mozilla.org/en-US/kb/use-troubleshooting-information-page-fix-firefox) · [Atlassian Progress](https://atlassian.design/components/progress-bar/usage) · [GOV.UK Check Answers](https://design-system.service.gov.uk/patterns/check-answers/) | 显示检测范围、进度与分组结果，敏感检测需主动开启，发送前核对所选字段。 |
| 模拟账号与权限 | [Firebase Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth) · [Supabase Local Tests](https://supabase.com/docs/guides/local-development/testing/overview) · [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) | 每种角色均使用独立测试库里的真实会话。管理员操作时显示开发数据库标识，游客和学生用同一套数据验证权限边界。 |
| 最近记录样例 | [Power BI Samples](https://learn.microsoft.com/en-us/power-bi/create-reports/sample-datasets) · [Chrome Session Storage](https://developer.chrome.com/docs/devtools/storage/sessionstorage/) | 刷新时重新生成样例，关闭样例后恢复原有记录。验证切换样例、删除样例和暂停记录都不会改变原有浏览器历史和标签页位置。 |
| 模拟账号登录限流 | [Better Auth](https://better-auth.com/docs/concepts/rate-limit) · [MDN Retry-After](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After) · [GOV.UK Error Message](https://design-system.service.gov.uk/components/error-message/) | 标明当前账号，避免重复登录。触发限流时显示可再次登录的本地时间，到时恢复切换。等待期间仍可进入只读预览。 |
| 开发工具 | [Vercel Toolbar](https://vercel.com/docs/vercel-toolbar) · [Chrome DevTools](https://developer.chrome.com/docs/devtools/customize) · [Firebase Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth) | DEV 内显示当前模拟身份与数据来源。只读预览沿用同一私网主机，打开弹窗时工具保留在弹窗的焦点范围内。 |

## 指南与条款

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 说明与术语 | [MDN Glossary](https://developer.mozilla.org/en-US/docs/Glossary) · [Carbon Search](https://carbondesignsystem.com/components/search/usage/) · [Carbon Toggletip](https://carbondesignsystem.com/building-blocks/core/components/toggletip/guidelines) | 可查字段代码、解释或问卷条目。在课程内按需解释术语，并链接到完整说明。 |
| 量表、公式和方法 | [SurveyMonkey Rating Scales](https://help.surveymonkey.com/en/surveymonkey/create/matrix-rating-scale/) · [Excel Average](https://support.microsoft.com/en-us/excel/average-function) · [GitHub Anchors](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax) | 数值与量表含义对齐。文章按章节组织，保留直达锚点，公式和变量可展开查阅。 |
| 条款、隐私与安全 | [GitHub Policies](https://docs.github.com/en/site-policy) · [Google Privacy](https://policies.google.com/privacy) · [Microsoft Agreement](https://www.microsoft.com/en-us/servicesagreement) | 平行导航显示文档与语言，目录标出当前章节，手机可收起目录，保留文档全文。 |

## 管理端

| 页面与功能 | 查证来源 | 本站交互 |
| --- | --- | --- |
| 管理导航与权限变更 | [Carbon Menu Buttons](https://carbondesignsystem.com/building-blocks/core/components/menu-buttons/guidelines) · [Workspace Directory](https://support.google.com/a/users/answer/33324) · [GitHub Audit Log](https://docs.github.com/en/enterprise-cloud%40latest/organizations/keeping-your-organization-secure/managing-security-settings-for-your-organization/reviewing-the-audit-log-for-your-organization) | 账号与角色同行。变更前核对用户和理由，审计记录注明操作者与时间。 |
| 课程关联表格 | [Shopify Bulk Editor](https://help.shopify.com/en/manual/inventory-and-locations/adjusting-inventory/bulk-editing-inventory) · [Linear Filters](https://linear.app/docs/filters) · [Carbon Modal](https://carbondesignsystem.com/building-blocks/core/components/modal/guidelines) | 区分来源数据和可改列。保留多选、排序、多行粘贴、草稿和提交前对比。 |
| 证据与历史课号 | [GitHub Review](https://docs.github.com/en/pull-requests/get-started/reviewing-pull-requests-quickstart) · [Google Books](https://support.google.com/websearch/answer/9523832) | 候选值与已有值并排核查，历史课号命中保留上下文与来源页码。 |
| 辅助任务与授权 | [Linear Triage](https://linear.app/docs/triage) · [GitHub Access](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) · [Carbon Radio Buttons](https://carbondesignsystem.com/building-blocks/core/components/radio-button/guidelines) | 人工复核建议。创建前显示权限范围与期限，敏感字段默认隐藏，撤销前确认。 |
| 网站统计与报告 | [Shopify Analytics](https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/overview-dashboard/) · [Apple Charting Data](https://developer.apple.com/design/human-interface-guidelines/charting-data) · [Sentry Details](https://docs.sentry.io/product/issues/issue-details/) | 先显示时间范围与总量，再展示趋势和排行。行末数字留出边距。报告按来源查找字段，可查看原始数据。 |
| 反馈收件箱 | [Linear Inbox](https://linear.app/docs/inbox) · [Linear Triage](https://linear.app/docs/triage) · [Sentry Details](https://docs.sentry.io/product/issues/issue-details/) | 保留当前选中项，宽屏并排读报告，手机打开详情。可查看原文、标注、诊断来源与处理状态。 |
| 评论管理 | [Reddit Moderation](https://support.reddithelp.com/hc/en-us/articles/15484440494356-Moderation-Queue) · [GitHub Moderation](https://docs.github.com/en/communities/moderating-comments-and-conversations/managing-disruptive-comments) | 可定位被举报的评论，核对原始对象和上次决定，隐藏或恢复时记录理由。 |
