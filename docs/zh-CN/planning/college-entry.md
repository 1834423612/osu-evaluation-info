# 专业录取与选课手续

[English](../../planning/college-entry.md) · [规划器](guide.md) · [参考数据](reference.md)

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
