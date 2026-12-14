import { randomUUID } from "node:crypto";
import { requireInstitutionalIdentity } from "../../src/lib/auth/institution.ts";
import { mutationSchema } from "../../src/lib/lists/model.ts";
import { writeSnapshot } from "../../src/lib/lists/snapshots.ts";
import {
  browseLists,
  readList,
  mutateList,
} from "../../src/lib/lists/store.ts";
import { userDataTable as table } from "../../src/lib/user-data/namespace.ts";
import { sampleId, validateSandbox } from "./environment.mjs";

// Keep discussion targets stable across sandbox rebuilds.
const guideId = "12345678-1234-4234-8234-123456789abc";
const calculusId = "42345678-1234-4234-8234-123456789abc";
const softwareId = "52345678-1234-4234-8234-123456789abc";
const alex = sampleId("alex"),
  jordan = sampleId("jordan"),
  sam = sampleId("sam");
const names = new Map([
  [alex, "Alex"],
  [jordan, "Jordan"],
  [sam, "夏禾"],
]);

async function library(db) {
  // Use the same archived offering and section keys as catalog detail links.
  const { rows } = await db.query(`
    SELECT c.term_code,c.campus_code,c.subject,c.catalog_number,c.title,array_agg(s.class_number) AS classes
    FROM osu_catalog.term_archives a
    JOIN osu_catalog.course_snapshots c ON c.term_code=a.term_code AND c.last_seen_run=a.run_id
    JOIN osu_catalog.section_snapshots s ON s.last_seen_run=a.run_id AND s.term_code=c.term_code
      AND s.campus_code=c.campus_code AND s.course_id=c.course_id
    GROUP BY c.term_code,c.campus_code,c.subject,c.catalog_number,c.title`);
  const lookup = new Map(
    rows.map((c) => [
      [c.term_code, c.campus_code, c.subject, c.catalog_number].join("-"),
      c,
    ]),
  );
  function item(code, note, score = null, options = {}) {
    const {
      id = randomUUID(),
      term = "1268",
      campus = "COL",
      classNumber = "",
    } = options;
    const [subject, catalogNumber] = code.split(" ");
    const row = lookup.get([term, campus, subject, catalogNumber].join("-"));
    if (!row || (classNumber && !row.classes.includes(classNumber)))
      throw Error("Missing catalog entry for " + code);
    return {
      id,
      term,
      campus,
      subject,
      catalogNumber,
      classNumber,
      title: row.title,
      note,
      score,
    };
  }
  function group(title, ...items) {
    return { id: randomUUID(), title, items };
  }
  function book(
    title,
    major,
    icon,
    background,
    color,
    description,
    groups,
    scope = {},
  ) {
    return {
      title,
      major,
      description,
      groups,
      tags:
        icon === "book-open"
          ? ["新生指南", "理科基础", "实验课"]
          : icon === "palette"
            ? ["工作室", "作品集"]
            : icon === "terminal"
              ? ["编程", "项目实践"]
              : icon === "leaf"
                ? ["户外", "实验课"]
                : undefined,
      cover: { kind: "icon", icon: "lucide:" + icon, background, color },
      term: "Autumn 2026",
      career: "本科",
      year: "1",
      session: "",
      ...scope,
    };
  }
  const guide = book(
    "大一理科选课指南",
    "理科",
    "book-open",
    "#ba0c2f",
    "#fff1dc",
    "**先定一门主课，再安排实验和写作。**\n- 课表里给每门实验课单独留出写报告的时间。\n- 两门课都在周五交作业时，我会把其中一门提前到周三完成。\n*评分代表个人体验。*",
    [
      group(
        "理科基础",
        item("MATH 1151", "每周有小测，周末先整理一页错题。", 4, {
          id: calculusId,
          classNumber: "12345",
        }),
        item("CSE 2221", "先熟悉单元测试，做项目时能少走很多弯路。", 5, {
          id: softwareId,
          classNumber: "22345",
        }),
      ),
      group(
        "实验课 · 二选一",
        item("CHEM 1210", "预习题放在实验前一天完成，记得带护目镜。", 4),
        item("PHYSICS 1250", "画受力图很重要，建议和微积分一起复习。", 3),
      ),
      group(
        "写作与表达",
        item(
          "ENGLISH 1110.01",
          "保留每次同伴互评的意见，期末可以直接拿来做反思。",
          5,
        ),
      ),
    ],
  );
  const studio = book(
    "给设计新生的工作室清单",
    "Design",
    "palette",
    "#164e50",
    "#99eadb",
    "**从速写本到第一份作品集。**\n给每个项目拍过程照，期末整理起来会轻松很多。",
    [
      group(
        "构图与造型",
        item(
          "DESIGN 2110",
          "课堂讲评前把两个版本都打印出来，比较留白和动线。",
          5,
        ),
        item("ART 2100", "短时间速写很有用，工具尽量先借后买。", 4),
      ),
      group(
        "观察与叙事",
        item("PSYCH 1100", "注意力和知觉那几周可以直接拿来分析海报。", 4),
        item("ENGLISH 1110.01", "把设计过程写成一段别人读得懂的说明。", 3),
      ),
    ],
  );
  const data = book(
    "统计与编程入门",
    "Data Analytics",
    "terminal",
    "#ffc263",
    "#302144",
    "**适合想自己做第一个数据项目的同学。**\n先能写小程序，再学怎么判断结果是否可信。",
    [
      group(
        "先写出能跑的程序",
        item("CSE 1223", "循环和数组多动手，给每道练习加一个边界情况。", 5, {
          term: "1262",
        }),
        item("CSE 2221", "有编程基础再选。提前熟悉接口和测试。", 4),
      ),
      group(
        "再解释数据",
        item("STAT 3470", "把条件概率画成树状图，期中复习会省不少时间。", 5),
        item("BUSOBA 2320", "偏应用，适合想做业务分析的同学。", 4, {
          term: "1272",
        }),
      ),
    ],
    { year: "", term: "" },
  );
  const music = book(
    "从摇滚乐到电影配乐",
    "Music",
    "headphones",
    "#6548a0",
    "#eddcff",
    "用一周做一张声音地图。先听一段音乐，再查它出现的年代与视觉文化。",
    [
      group(
        "听一听",
        item("MUSIC 2252", "从节奏、乐器和歌词主题整理听辨笔记。", 5),
      ),
      group(
        "补足画面",
        item("ART 2100", "试着给喜欢的音乐画一幅分镜。", 4),
        item("HISTORY 1151", "练习把声音放回时代背景里。", 3),
      ),
    ],
    { year: "", term: "", career: "" },
  );
  const field = book(
    "周三下午的野外实验",
    "环境科学",
    "leaf",
    "#527e39",
    "#f8ffbc",
    "喜欢出门观察的同学可以从一份校园自然笔记开始。**集合地点和天气预案请提前确认。**",
    [
      group(
        "从校园出发",
        item("ENR 2100", "每周固定观察同一块绿地，记录变化。", 5),
        item("BIOLOGY 1113", "实验前先读流程，标本名称单独整理一张表。", 4),
      ),
      group(
        "读懂天气",
        item("GEOG 1900", "把一周天气图放在一起看，冷锋很容易辨认。", 5),
      ),
    ],
    { year: "2" },
  );
  const books = [
    [jordan, guide],
    [sam, studio],
    [alex, data],
    [jordan, music],
    [sam, field],
    [
      alex,
      book(
        "写作课怎么选",
        "English",
        "pen-tool",
        "#2e3d69",
        "#cfe5ff",
        "**一篇文章的两种练习。**\n从选题、初稿到用史料支持论点。",
        [
          group(
            "写作工作坊",
            item("ENGLISH 1110.01", "喜欢有多轮反馈的课，可以优先考虑。", 5),
          ),
          group(
            "史料与论证",
            item("HISTORY 1151", "阅读量适中，但每次讨论都得带着证据去。", 4),
          ),
        ],
      ),
    ],
    [
      sam,
      book(
        "工程基础：避开项目扎堆",
        "Engineering",
        "cpu",
        "#d96045",
        "#fff3de",
        "**我的踩坑记录**\n- 两门项目课加一门带实验的课，期中那周几乎没有空档。\n- 晚课和早八尽量别排在相邻两天。",
        [
          group(
            "项目密集",
            item("CSE 2231", "每次提交都要测多种输入，和系统课同修时很赶。", 2),
            item("CSE 2421", "调试低层代码很花时间，建议给实验留完整下午。", 3),
          ),
          group(
            "搭配建议",
            item("CSE 2321", "以推导和证明为主，适合和一门项目课搭配。", 4),
            item("MATH 1172", "作业较规律，部分内容需要提前复习向量。", 4),
          ),
        ],
        { year: "2", term: "" },
      ),
    ],
    [
      jordan,
      book(
        "城市影像与摄影",
        "Visual Arts",
        "camera",
        "#9bd7d4",
        "#103e51",
        "把设计课学到的取景方法带到校园街角。",
        [
          group(
            "从一张照片开始",
            item("DESIGN 2110", "每周用不同焦距拍同一个地点，训练取舍。", 5),
            item("ART 2100", "黑白练习能帮助理解光影。", 4),
          ),
          group(
            "观察人群",
            item("ANTHROP 2200", "适合想了解环境和人类行为关系的人。", 3),
          ),
        ],
        { term: "", year: "" },
      ),
    ],
    [
      alex,
      book(
        "生物实验室生存手册",
        "Biology",
        "microscope",
        "#542638",
        "#ffcee4",
        "实验前写好目标，结束后趁记忆清楚整理数据。",
        [
          group(
            "实验基础",
            item("BIOLOGY 1113", "实验前小测和正式报告分开复习。", 4),
            item("CHEM 1210", "两次实验之间至少隔一天。", 3),
          ),
          group(
            "数据处理",
            item("STAT 3470", "用自己的实验记录练习置信区间。", 5),
          ),
        ],
      ),
    ],
    [
      sam,
      book(
        "通识课里的自然与气候",
        "GE",
        "mountain",
        "#527622",
        "#fff3ba",
        "想学自然科学又喜欢图像和案例，可以先试这些方向。",
        [
          group(
            "天气与气候",
            item("GEOG 1900", "能从天气预报里辨认很多课堂概念。", 5),
            item("ENR 2100", "每周保留一点时间做阅读。", 4),
          ),
          group(
            "从物种看环境",
            item("ANTHROP 2200", "适合作为人类演化的起点。", 4),
          ),
        ],
        { year: "", term: "" },
      ),
    ],
  ];

  // Short thematic lists exercise filtering, decimal course numbers,
  // different locations and the second page of the public gallery.
  const pairs = [
    [
      "选课前的编程热身",
      "CSE",
      "terminal",
      "CSE 1223",
      "先用一周时间写小程序。",
      "CSE 2221",
      "熟悉接口和测试后再选。",
      { term: "", year: "" },
    ],
    [
      "气候与环境记录",
      "Environment",
      "leaf",
      "ENR 2100",
      "观察固定地点，记录每周的变化。",
      "GEOG 1900",
      "把天气图和观察日记放在一起。",
      { term: "", year: "" },
    ],
    [
      "从实验到写作",
      "Science",
      "book-open",
      "CHEM 1210",
      "给实验报告预留一个晚上。",
      "ENGLISH 1110.01",
      "同伴互评也能帮你写好实验报告。",
    ],

    [
      "数学进阶路线",
      "Mathematics",
      "sigma",
      "MATH 1152",
      "积分技巧要经常回头练。",
      "MATH 1172",
      "工程方向优先比较这门课的覆盖范围。",
    ],
    [
      "费雪新生第一学期",
      "Business",
      "briefcase",
      "ACCTMIS 2200",
      "每周练一张简短资产负债表。",
      "ECON 2001.01",
      "结合校园商店的价格变化理解供需。",
    ],
    [
      "七周短课避雷笔记",
      "CSE",
      "clock",
      "CSE 2221",
      "短时段的项目截止日很密，别等到最后两周。",
      "CSE 2231",
      "先修和项目进度都要核对。",
      { session: "7W2", year: "2" },
    ],
    [
      "曼斯菲尔德校区起步",
      "Exploration",
      "map-pin",
      "PSYCH 1100",
      "适合第一次参加研讨的同学。",
      "BUSOBA 2320",
      "想试试商业分析，可以从案例作业开始。",
      { term: "Spring 2027" },
    ],
    [
      "春季编程进阶",
      "CSE",
      "code",
      "CSE 2231",
      "先复习递归和接口契约。",
      "CSE 2321",
      "每周留一晚和同学互看证明。",
      { term: "Spring 2027", year: "2" },
    ],
    [
      "课堂外的独立研究",
      "Mathematics",
      "atom",
      "MATH 4998",
      "先和老师确认研究题目和学分。",
      "STAT 3470",
      "整理实验误差和检验方法。",
      { year: "3", term: "" },
    ],
    [
      "研究生算法预备书单",
      "Computer Science",
      "database",
      "CSE 6331",
      "预先熟悉图算法的复杂度分析。",
      "CSE 2321",
      "用离散数学查漏补缺。",
      { year: "", career: "研究生", term: "" },
    ],
    [
      "夏季两门轻量选修",
      "GE",
      "sun",
      "MUSIC 2252",
      "听辨作业可以分几次完成。",
      "ART 2100",
      "课外练习有弹性，但作品集要尽早开始。",
      { term: "Summer 2026", year: "" },
    ],
    [
      "经济学的图表与数据",
      "Economics",
      "chart-no-axes-combined",
      "ECON 2001.01",
      "先画曲线再背结论。",
      "BUSOBA 2320",
      "用回归分析验证直觉。",
      { year: "2" },
    ],
    [
      "物理与微积分同步学",
      "Physics",
      "rocket",
      "MATH 1151",
      "导数和积分两章反复练。",
      "PHYSICS 1250",
      "先用图画出运动方向，再列方程。",
    ],
    [
      "实验报告怎么写",
      "Chemistry",
      "flask-conical",
      "CHEM 1210",
      "先列出数据表的单位和误差范围。",
      "ENGLISH 1110.01",
      "在写作中心练习改摘要。",
    ],
    [
      "零基础转码路线",
      "Exploration",
      "laptop",
      "CSE 1223",
      "先学会读懂编译器的提示。",
      "CSE 2221",
      "掌握基础之后再安排下一学期。",
      { year: "", term: "" },
    ],
    [
      "跨专业看行为科学",
      "Psychology",
      "brain",
      "PSYCH 1100",
      "先从注意力和记忆的实验入手。",
      "ANTHROP 2200",
      "用演化视角比较不同解释。",
      { career: "", year: "", term: "" },
    ],
  ];
  for (const [
    i,
    [title, major, icon, a, first, b, second, scope],
  ] of pairs.entries()) {
    const term =
      { "Spring 2027": "1272", "Summer 2026": "1264" }[scope?.term] ?? "1268";
    const options = {
      term,
      campus: title === "曼斯菲尔德校区起步" ? "MNS" : "COL",
    };
    const short = scope?.session === "7W2";
    const groups = [
      group(
        "选课建议",
        item(a, first, short ? 2 : 5, {
          ...options,
          classNumber: short ? "22346" : "",
        }),
        item(b, second, short ? 3 : null, {
          ...options,
          classNumber: short ? "40501" : "",
        }),
      ),
    ];
    const color = books[(i + 4) % 10][1].cover;
    books.push([
      [sam, jordan, alex][i % 3],
      book(
        title,
        major,
        icon,
        color.background,
        color.color,
        "**" + major + "**\n" + a + " · " + b,
        groups,
        scope,
      ),
    ]);
  }

  books.push([
    jordan,
    book(
      "Spring 2026 · Calculus notebook",
      "Mathematics",
      "book-open",
      "#466856",
      "#fff1dc",
      "Compare two recitations from the same term. Choose one to fit your week.",
      [
        group(
          "Recitation options",
          item(
            "MATH 1151",
            "Bring one question from the lecture to work through with a partner.",
            5,
            { term: "1262", classNumber: "12345" },
          ),
          item(
            "MATH 1151",
            "Leave time after class to check your solutions.",
            4,
            { term: "1262", classNumber: "12346" },
          ),
        ),
      ],
      { term: "Spring 2026", tags: ["Calculus", "Recitation"] },
    ),
  ]);
  return books;
}

async function populate(db) {
  const books = await library(db);
  const verified = await db.query(
    `SELECT id,email,"emailVerified" FROM ${table("user")} WHERE id=ANY($1::text[])`,
    [[...names.keys()]],
  );
  const authorize = (owner) =>
    requireInstitutionalIdentity(
      verified.rows.find((u) => u.id === owner),
      db,
    );
  const act = (owner, mutation) =>
    mutateList(db, owner, mutationSchema.parse(mutation), () =>
      authorize(owner),
    );
  const create = (
    owner,
    content,
    visibility = "public",
    author = names.get(owner),
  ) => act(owner, { action: "create", content, visibility, author });
  const follow = (owner, id) =>
    act(owner, { action: "follow", id, follow: true });
  const edit = (owner, id, version, content, visibility = "public") =>
    act(owner, {
      action: "edit",
      id,
      version,
      content,
      visibility,
      author: names.get(owner),
    });
  const fork = async (owner, id, content, visibility, customize) => {
    const copy = await act(owner, { action: "fork", id, version: 1 });
    const revised = structuredClone(content);
    customize(revised);
    await edit(owner, copy.id, 1, revised, visibility);
    return copy.id;
  };

  // Create the discussion anchor with a known UUID. All revisions, forks,
  // proposals, saves and removals go through the normal mutation handlers.
  const guide = books[0][1];
  await authorize(jordan);
  const head = await writeSnapshot(db, guide);
  await db.query(
    `INSERT INTO ${table("course_list")}(id,owner_id,author,visibility,head) VALUES($1,$2,$3,'public',$4)`,
    [guideId, jordan, names.get(jordan), head],
  );
  await db.query(
    `INSERT INTO ${table("list_revision")}(list_id,version,snapshot,kind) VALUES($1,1,$2,'create')`,
    [guideId, head],
  );
  const order = [guideId];
  for (const [owner, content] of books.slice(1)) {
    const { id } = await create(
      owner,
      content,
      "public",
      order.length === 7 ? "" : names.get(owner),
    );
    order.push(id);
  }
  for (const [index, [owner]] of books.entries()) {
    for (const follower of names.keys()) {
      if (
        follower !== owner &&
        (index < 5 || index % 3 === [...names.keys()].indexOf(follower))
      )
        await follow(follower, order[index]);
    }
  }

  // Alex can pull an upstream edit into a private draft without making it visible to Jordan.
  const draft = await fork(alex, guideId, guide, "private", (copy) => {
    copy.title = "大一秋季 · 理科选课笔记";
    copy.groups[0].items[0].note = "周一先做预习题，周四约同学一起复盘错题。";
  });
  const independent = await fork(sam, guideId, guide, "public", (copy) => {
    copy.title = "走读生的理科排课法";
    copy.description = "把到校时间集中在三天，留一天在家整理实验报告。";
    copy.cover = { ...books[7][1].cover, icon: "lucide:bus" };
    copy.groups[0].items[1].note = "优先看能否把讨论课和讲座安排在同一天。";
  });
  const upstream = structuredClone(guide);
  upstream.groups[0].items[0].note =
    "建议课前预习，给每周习题留足时间。周四前带着错题去答疑。";
  upstream.groups[1].items[1].score = 4;
  await edit(jordan, guideId, 1, upstream);

  // Alex has one outstanding proposal to review and a separate outgoing one.
  const data = books[2][1],
    dataId = order[2];
  const incoming = await fork(sam, dataId, data, "public", (copy) => {
    copy.title = "统计与编程 · 商科实践版";
    copy.major = "Business Analytics";
    copy.cover = { ...books[8][1].cover, icon: "lucide:calculator" };
    copy.groups[0].items[0].note =
      "用一份模拟销售表练习数组，比较不同门店的周均销量。";
    copy.groups[1].items[1].score = 5;
    copy.groups[1].title = "用门店数据练习分析";
    copy.groups[1].items.push(copy.groups[0].items.pop());
  });
  const updated = structuredClone(data);
  updated.groups[0].items[0].note =
    "先用一周气温练习数组，再自己写一个计算均值的方法。";
  updated.groups[1].title = "用气温记录检验假设";
  updated.groups[0].items[1].note =
    "保留一组已知平均值的输入，改动接口时用它做回归测试。";
  await edit(alex, dataId, 1, updated);
  await act(sam, {
    action: "propose",
    id: incoming,
    version: 2,
    message: "补充商科数据练习和选课体会，请对照原课单中的编程建议。",
  });
  const outgoing = await fork(alex, order[1], books[1][1], "public", (copy) => {
    copy.title = "工作室清单 · 作品集批注版";
    copy.cover = { ...books[3][1].cover, icon: "lucide:brush" };
    copy.groups[0].items[1].note =
      "每次练习保留两张不同阶段的草图，展示修改过程。";
  });
  await act(alex, {
    action: "propose",
    id: outgoing,
    version: 2,
    message: "补充作品集的过程记录方法。",
  });

  // A published, unchanged copy and a merged contribution both stay out of discovery.
  const unchanged = await fork(alex, order[3], books[3][1], "public", () => {});
  const accepted = await act(alex, {
    action: "fork",
    id: order[4],
    version: 1,
    author: names.get(alex),
  });
  const revised = structuredClone(books[4][1]);
  revised.groups[0].items[0].note = "固定每周的观察时间，便于比较光照变化。";
  await act(alex, {
    action: "edit",
    id: accepted.id,
    version: 1,
    content: revised,
    visibility: "public",
    author: names.get(alex),
    forkMode: "contribution",
    message: "增加自然观察笔记",
  });
  await act(alex, {
    action: "propose",
    id: accepted.id,
    version: 2,
    message: "增加观察记录的时间建议。",
  });
  await act(sam, {
    action: "merge",
    id: order[4],
    sourceId: accepted.id,
    version: 1,
    sourceVersion: 3,
    choices: {},
  });
  const restored = await create(
    alex,
    { ...data, title: "编程自学清单" },
    "private",
  );
  await edit(alex, restored.id, 1, { ...data, title: "进阶计划" }, "private");
  await act(alex, {
    action: "restore",
    id: restored.id,
    version: 2,
    revision: 1,
  });

  const gallery = await browseLists(db, null, {
    scope: "public",
    q: "",
    offset: 0,
  });
  if (!gallery.more || gallery.lists.some((list) => !order.includes(list.id)))
    throw Error("Discovery must paginate originals only");
  const primary = await readList(db, null, guideId);
  if (primary.children.length !== 1 || primary.children[0].id !== independent)
    throw Error("Expected one independent fork");
  if (
    (await readList(db, null, order[3])).children.length ||
    (await readList(db, null, order[4])).children.length
  )
    throw Error("Unchanged or accepted fork listed");
  if (
    (await readList(db, alex, accepted.id)).forkMode !== "contribution" ||
    (await readList(db, alex, dataId)).proposals[0]?.id !== incoming
  )
    throw Error("Missing proposal fixture");

  const old = await create(sam, {
    ...books[9][1],
    title: "往期收藏 · 气候与自然",
  });
  await follow(alex, old.id);
  await act(sam, {
    action: "delete",
    id: old.id,
    version: 1,
    confirmKind: "original",
  });
  // An identical, independently recoverable copy is the case most easily
  // mistaken for its source. Do not change the source or its open proposal.
  const trial = await act(alex, {
    action: "fork",
    id: dataId,
    version: 2,
    author: "Alex",
  });
  await act(alex, {
    action: "delete",
    id: trial.id,
    version: 1,
    confirmKind: "fork",
  });
  const binned = await create(
    jordan,
    { ...books[3][1], title: "音乐与文化 · 恢复练习" },
    "private",
  );
  await act(jordan, {
    action: "delete",
    id: binned.id,
    version: 1,
    confirmKind: "original",
  });
  const personal = await create(
    alex,
    {
      ...books[4][1],
      title: "夏季考察备选",
      description: "",
      groups: [],
      term: "Summer 2026",
    },
    "private",
  );

  // A private worksheet includes one true duplicate, a different section,
  // a previous term and an empty group for the editor's optional checks.
  const practice = structuredClone(guide);
  practice.title = "班次对照 · 编辑练习";
  practice.description = "检查重复课程，补写推荐理由，再整理春季班次和空组。";
  const [math] = practice.groups[0].items;
  practice.groups[0].items = [
    math,
    { ...math, id: randomUUID(), classNumber: "12346", note: "" },
    { ...math, id: randomUUID(), note: "周四提前把小测错题整理出来。" },
    {
      ...math,
      id: randomUUID(),
      term: "1262",
      note: "春季的旧记录，留作对照。",
    },
  ];
  practice.groups[1].items = [];
  const worksheet = await create(alex, practice, "private");
  const firstDraft = await create(
    sampleId("guest"),
    { ...books.at(-1)[1], title: "My first course draft" },
    "private",
    "",
  );
  // SQL now() is constant within this transaction. Stagger timestamps so the
  // public gallery and private library have reproducible initial order.
  // Preserve the gallery's five distinct lead subjects.
  const sequence = [
    draft,
    personal.id,
    worksheet.id,
    firstDraft.id,
    ...order,
    outgoing,
    independent,
    incoming,
    old.id,
    unchanged,
    accepted.id,
    restored.id,
  ];
  await db.query(
    `UPDATE ${table("course_list")} l SET updated_at=now()-ordinality*interval '2 hours'
    FROM unnest($1::uuid[]) WITH ORDINALITY AS seeded(id,ordinality) WHERE l.id=seeded.id`,
    [sequence],
  );
  await db.query(
    `UPDATE ${table("list_revision")} r SET created_at=l.updated_at-(l.version-r.version)*interval '1 hour'
    FROM ${table("course_list")} l WHERE r.list_id=l.id AND l.id=ANY($1::uuid[])`,
    [sequence],
  );
}

export async function seed(db) {
  validateSandbox(process.env);
  await db.query("BEGIN");
  try {
    await populate(db);
    const topics = await db.query(
      `SELECT count(*)::int AS n FROM ${table("list_snapshot")} WHERE jsonb_array_length(metadata->'tags')>0`,
    );
    if (topics.rows[0].n < 3) throw Error("Missing list topic fixtures");
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}
