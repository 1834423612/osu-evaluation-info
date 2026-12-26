# 专业录取与选课手续

[English](../../planning/college-entry.md) · [规划器](guide.md) · [参考数据](reference.md)

## 从探索方向选择毕业专业

2026 年 12 月 26 日按 BDP 公开目录 release02 和 [OSU 探索方向](https://exploration.osu.edu/exploring/exploring-your-academic-options/majors-and-minors-by-area-of-focus/) 复核。可以按方向浏览，也可以跨方向检索。切换方向不改动正式学籍。系统分别识别通用探索、六个细分方向、学院内未定专业和预专业。模拟报告中的申报结果不能补足正式报告缺失的录取信息。

| BDP 代码 | 方向 |
| --- | --- |
| EXPLORING | 通用探索 |
| AID-PRE | 艺术、创新与创意 |
| BCC-PRE | 行为、文化与情境 |
| EDUPUB-PRE | 教育与公共服务 |
| HLTHPR-PRE | 健康职业 |
| MIEXPL-PRE | 管理与产业 |
| SCITEC-PRE | 科学、技术与环境 |

206 个学士项目中，168 个有 OSU 官网列名，36 个仅给出领域建议，2 个个性化专业保留在通用方向。174 个具备可用要求树的项目中，76 个横跨多个方向。其余项目保留目录信息供查询。各资料共用一份按版本维护的索引，公开库不增加个人信息字段。

[EXP 期限](https://exploration.osu.edu/student-resources/exp-timeline/) 从实际进入 EXP 的学期起算，只计秋季和春季。普通新生 4 学期，荣誉或校队新生 3 学期，通过转校区、转学或转专业进入 EXP 的学生 2 学期。已在 EXP 期间换校区不会重置期限。[招生处](https://undergrad.osu.edu/majors-and-academics/undecided) 对国际申请人在入学申请阶段选择 EXP 或未定专业有限制。系统不推断签证或身份。

[传统护理本科](https://nursing.osu.edu/degrees-programs/second-year-enrollment) 要求七类先修课每门至少 C+、30 学分及合并 GPA 3.2。2027 秋季申请截止于 2027 年 2 月 1 日，后续轮次不套用该日期。[预护理](https://nursing.osu.edu/academics/undergraduate/pre-nursing) 另有条件，春季首个周五前申报可获优先审核，未获优先资格也能申请。录取后从秋季起在哥伦布修读三年专业课程。可计入护理申请的考试学分不自动计入[转校区门槛](https://campuschange.osu.edu/process.html)。

分校学生未确定转校时间时仍可试排本校有依据的准备课。完成学位的校区、学院申请与竞争性专业录取分开判断。依赖转入的课和后续课会标出条件。[生物医学科学](https://medicine.osu.edu/education/undergraduate/biomedical-science/admissions/faqs) 不接收校内转入，生物医学工程另有申请流程。改变目标或校区后需按新路线核对时间和开课情况。

## 其他学院要求

2026-12-25 核对。规划器按公开目录中的学院、专业、学位和计划校区显示提示。这里不判断个人是否已录取、已完成研讨会或已解除注册锁。转校区、转专业与从外校转学分别办理。[转校区清单](https://campuschange.osu.edu/process.html)还涵盖 Columbus 开设的网课。

## 选择入读路径

请在规划设置中选择 OSU 在校生或外校转入。未确定时展示两个入口。已有转学分或某门课的授课校区都不会改变身份。预览与 v2 使用同一组当前提醒和后续手续，其他路径放入参考区。v1 导出保留原顺序。

[校内申请 Fisher](https://fisher.osu.edu/undergraduate/admissions/current-buckeyes) 的 26 学分可含认可的考试学分和转学分。12 个 OSU 字母计分学分须在高中毕业后修得。OSU 累计 GPA 3.10、写作和数学成绩分别核对。[转入 Columbus](https://campuschange.osu.edu/process.html) 单独要求高中毕业后取得 30 学分（不含考试学分），且 OSU 累计 GPA 达到 2.0。缺少依据的条件保留为待核实。达到门槛不能证明已录取、专业方向已生效或已获注册许可。

日期按预览时间戳换算为 `America/New_York` 当地日期。春季入读的常规申请期在前一年，首尾两日均计入。已过期窗口移入参考区，未来日期须向 OSU 确认。转入商科后请按首学期指引完成手续。只有课程计学分，研讨会日期未定时请等待邮件。

## 自动提取的范围

运行 `node scripts/planning/college-entry.mjs` 可只读比对 [OSU 学院目录](https://oaa.osu.edu/about-office/campuses-and-colleges)、[在校生申报指南](https://exploration.osu.edu/student-resources/declaring-a-major-or-premajor/)、[外校转学条件](https://undergrad.osu.edu/apply/transfer/admission-criteria/enrollment-criteria)、[专业申报分类](https://exploration.osu.edu/exploring/exploring-your-academic-options/majors-by-criteria-to-enter/)、转校区清单和下表中 Fisher 的两个页面。运行时只请求公开页面，不发送个人数据。转校区、在校生申请和外校转学的门槛分别提取。

脚本按官网章节发现学院，提取核对主题，按专业分类提取 GPA、申请、试演、作品集或特别申请，并合并重复条目。此版包含 15 所学院、14 个校内申报章节、16 个转学章节和 164 个专业或方向名称。仅当规范化后的专业名称唯一匹配时才采用分类。学院级关键词不代表名下所有专业均有该要求。Fisher 的课程代码、学分、研讨会时长、邮件时间、GPA、总学分、计分学分和申请窗口直接取自页面，脚本还核对首学期二选一和锁定条件。

发现上游变化时，先核对官网及下方双语解读。用 `node scripts/planning/college-entry.mjs --write` 更新快照并检查差异。网络失败、缺失旧章节或无法识别的 Fisher 锁定条件会阻止写入。页面使用随版本发布的快照。下表与系级细节是另行核对的摘要，不会随抓取自动翻译。新政策、特定年级、方向和限额仍以原文及顾问答复为准。

## 分学院核对

这里只列关键步骤。JD、OD 和 DVM 走专业学位申请，表格中的说明不触发本科规划器自动排课。另见 [Chase 中心课程](https://chasecenter.osu.edu/academics/our-major-and-minor)。

| 学院 | 申请时需核实的事项 |
| --- | --- |
| 文理学院 | [心理学](https://psychology.osu.edu/undergraduate/academic-advising/declare-major)须完成 Carmen 模块、测验满分、问卷与面谈。[传播学和新闻学](https://comm.osu.edu/undergraduate/pre-major/declaring)须完成模块，再申请正式专业。 |
| Fisher 商学院 | [转入商科的在校生](https://fisher.osu.edu/undergraduate/admissions/current-buckeyes)须在 Fisher 首学期选修 BUSADM 1200 或参加两小时线下研讨会。未选课者须参加完研讨会才能解除注册锁。[外校转学生](https://fisher.osu.edu/undergraduate/admissions/future-students)另有直录条件。 |
| 牙医学院 | [口腔卫生](https://undergrad.osu.edu/majors-and-academics/majors/detail/44)须单独申请专业阶段，并至少观摩 20 小时。 |
| 教育与人类生态学院 | 须先[与 EHE 顾问面谈](https://ehe.osu.edu/current-ehe-undergraduate-students/advising-basics/declaring-major-minor)。不同项目分别适用达标自动转入或竞争申请。 |
| 工程学院 | 分校生走[限额专业申请](https://advising.engineering.osu.edu/enroll-engineering-program)时，转校区表与 Request to Enroll 缺一不可。[Knowlton](https://knowlton.osu.edu/campus-change)另有设计课流程。[CSE 系](https://cse.osu.edu/undergraduate/admission-major)与工程学院的路径说明有差异，转入前请核实。 |
| 食品、农业与环境科学学院 | [职业高尔夫管理](https://undergrad.osu.edu/majors-and-academics/majors/detail/136)要求导论课及差点证明。SENR 或 ATI 转入流程须按所在单位核对。 |
| John Glenn 公共事务学院 | [两个本科专业](https://glenn.osu.edu/campus-change)均须在 Columbus 完成。 |
| Moritz 法学院 | [JD](https://gpadmissions.osu.edu/programs/program.aspx?prog=0241)须走专业学位招生。[法学预备路径](https://undergrad.osu.edu/majors-and-academics/majors/detail/132)允许选择不同本科专业。 |
| 医学院 | [生物医学科学](https://medicine.osu.edu/education/undergraduate/biomedical-science/admissions/faqs)只录取即将入学的大一新生。[健康与康复科学学院](https://hrs.osu.edu/future-students/how-to-apply/undergraduate-students)除直录外还有二次申请。 |
| 护理学院 | [护理预专业](https://nursing.osu.edu/academics/undergraduate/pre-nursing)有春季优先审核日期。[BSN 二年级录取](https://nursing.osu.edu/degrees-programs/second-year-enrollment)需另行申请。 |
| 视光学院 | [视光预备路径](https://undergrad.osu.edu/majors-and-academics/majors/detail/134)允许选择不同本科专业。申请 OD 前请核对先修课。 |
| 药学院 | [BSPS](https://pharmacy.osu.edu/education/undergraduate-programs/bachelor-science-pharmaceutical-sciences-bsps/admissions-1)对校内转入和外校转学均要求累计 GPA 达到 2.5。 |
| 公共卫生学院 | 对照[学生手册](https://cph.osu.edu/students/undergraduate/student-handbook/admissions)与[转专业说明](https://cph.osu.edu/future-students/undergraduate-admissions)。口径有差异时，请向学院确认正式专业或预专业身份。 |
| 社会工作学院 | [在线 BSSW](https://online.osu.edu/bachelors-degree/bs-social-work/)要求外校转学生先获大学录取，再交专业申报表。 |
| 兽医学院 | [DVM 先修要求](https://vet.osu.edu/education/programs/dvm/admissions/prerequisites?page=0)须在秋季入读前的夏季学期结束前完成。 |
