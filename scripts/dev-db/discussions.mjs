import { randomUUID } from "node:crypto";
import { fixtureRecorder } from "./publication.mjs";
import { Pool } from "pg";
import { mutationSchema } from "../../src/lib/community/model.ts";
import {
  canReadCommunityTarget,
  discussionTerms,
} from "../../src/lib/community/resolve-target.ts";
import { moderate, setVote } from "../../src/lib/community/store.ts";
import { voterFor } from "../../src/lib/community/voter.ts";
import {
  saveFeedback,
  updateFeedback,
} from "../../src/lib/feedback/reports.ts";
import { userDataTable } from "../../src/lib/user-data/namespace.ts";
import { sampleId, validateSandbox } from "./environment.mjs";

const guide = "12345678-1234-4234-8234-123456789abc";
const calculus = "MATH:1151:COL";
const accounts = [sampleId("jordan"), sampleId("sam"), sampleId("alex")];

// Leave other sections empty for first-comment and first-vote flows.
// Calculus spans the page boundary for both students and moderators.
const pendingNote = [
  "caution",
  "小测和实验报告经常在同一天截止，搭配化学实验课时建议预留周四晚上。",
];
const topics = [
  [
    "course",
    calculus,
    [
      [
        "recommend",
        "每周先做两道极限题，再看讲义。期中前复习错题比刷整套题更有效。",
      ],
      ["note", "把习题课和讲座都放进日历，考前的答疑时间有时会调整。"],
      pendingNote,
      [
        "recommend",
        "Study groups made the difference for me. We took turns explaining each solution on the whiteboard.",
        "1268",
      ],
      [
        "note",
        "期中前整理一张常见求导方法表，做练习时先尝试自己推一遍。",
        "1264",
      ],
      [
        "caution",
        "如果高中毕业后隔了一年再学数学，建议开学前补一下三角函数和对数。",
        "1268",
      ],
      ["note", "讲义里的定义和例题分开记，回看时找知识点会更快。"],
      [
        "recommend",
        "Recitations helped me move from memorizing rules to recognizing when to use them.",
        "1262",
      ],
      ["note", "上课前先下载当周习题，地铁或公交上也能离线复习。"],
      [
        "caution",
        "作业平台和课堂测验的可用工具可能不同，记得先查看当学期大纲。",
      ],
      ["recommend", "习题课的同伴讨论很适合练习如何完整写出证明过程。"],
      [
        "note",
        "Office hours were quieter at the start of the week. Bring the exact step where you got stuck.",
      ],
      ["note", "复习积分时试试画出函数曲线，先理解面积再计算。"],
      ["recommend", "每单元保留一道典型错题，期末串起来复习很方便。"],
    ],
  ],
  [
    "course",
    "CSE:2221:COL",
    [
      ["recommend", "先把组件契约看懂再写代码，单元测试会简单很多。"],
      ["caution", "搭档实验需要提前商量时间，别等到截止前一天再开始。"],
      [
        "note",
        "My favorite lab was implementing a queue. Draw the state after every operation.",
      ],
    ],
  ],
  [
    "course",
    "PSYCH:1100:COL",
    [["note", "研究参与和课堂作业分开计分，开学第一周先看看可选的场次。"]],
  ],
  [
    "course",
    "PSYCH:1100:MNS",
    [["recommend", "曼斯菲尔德的小班讨论很有参与感，适合喜欢当面提问的同学。"]],
  ],
  [
    "section",
    "1268:12345",
    [
      ["note", "秋季早课，楼门到教室还要走几分钟。建议第一次上课早点出门。"],
      ["recommend", "The morning section leaves time for the afternoon lab."],
    ],
  ],
  [
    "section",
    "1268:22345",
    [["caution", "这班和同一时段的微积分冲突，计划一起修的话记得换班。"]],
  ],
  [
    "instructor",
    "riverstone.101",
    [
      ["recommend", "Alex 讲链式法则时会从图像开始，再推公式。"],
      ["note", "带上自己的演算过程去答疑，老师能更快指出出错的地方。"],
    ],
  ],
  [
    "instructor",
    "oakvale.102",
    [["recommend", "Jamie 给的实验反馈很具体，尤其是边界条件和命名。"]],
  ],
  [
    "rmp-profile",
    "123",
    [
      ["note", "这里有两门课的评价，选微积分一时可以先筛选 MATH 1151。"],
      [
        "recommend",
        "Examples are worked through line by line, with time to ask questions.",
      ],
    ],
  ],
  [
    "rmp-profile",
    "124",
    [["caution", "评价里提到的项目安排随课程而变，先核对课号。"]],
  ],
  [
    "rmp-review",
    "12301",
    [
      ["recommend", "这条提到的图像练习很有用，纸笔画一遍比只看答案有效。"],
      ["note", "这个学期还增加了课前练习，和这条评价写的不完全一样。"],
    ],
  ],
  [
    "rmp-review",
    "12401",
    [["note", "补充一点，课程示例也包含了空输入的测试方法。"]],
  ],
  [
    "list",
    guide,
    [
      [
        "recommend",
        "把数学、编程和写作分开列很方便。第一学期可以只选其中两门核心课。",
      ],
      [
        "note",
        "Would you add an alternative for students with AP Calculus credit?",
      ],
    ],
  ],
  [
    "list-item",
    guide + ":42345678-1234-4234-8234-123456789abc",
    [["caution", "如果也选下面的 CSE 2221，注意两个早班的上课时间。"]],
  ],
  [
    "list-item",
    guide + ":52345678-1234-4234-8234-123456789abc",
    [
      [
        "recommend",
        "适合已经写过 Java 的同学，完全零基础可以先看看 CSE 1223。",
      ],
    ],
  ],
  [
    "section",
    "1262:12345",
    [
      ["note", "春季的习题课上，我们轮流讲解上周的错题。"],
      [
        "recommend",
        "The spring recitation was a good place to check my steps before the quiz.",
      ],
    ],
  ],
];

async function vote(db, target, commentId, amount, offset) {
  // Use the same per-target HMACs as real votes. Guest credentials live
  // only in this initializer and never enter a browser or an exported file.
  const topic = target.kind + ":" + target.id;
  await db.query("BEGIN");
  try {
    for (let i = 0; i < amount; i++) {
      const actor = voterFor(
        new Headers(),
        target,
        i === 0
          ? accounts[(offset + (commentId ? 1 : 0)) % accounts.length]
          : null,
        true,
      );
      const value = (i + offset) % 5 === 4 ? -1 : 1;
      await setVote(db.query.bind(db), target, actor, {
        action: "vote",
        target,
        device: randomUUID(),
        commentId,
        value,
      });
      // Only the creator of the ballot knows the account behind its HMAC.
      await fixtureRecorder(actor.accountId, offset + i, actor.browserKey)(
        db,
        value === 1 ? "community.up" : "community.down",
        commentId ?? topic,
        commentId ? topic : null,
      );
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

export async function seed(db) {
  validateSandbox(process.env);
  const pendingId = randomUUID();
  const comments = userDataTable("community_comment");
  for (const [index, [kind, id, notes]] of topics.entries()) {
    const target = { kind, id };
    if (!(await canReadCommunityTarget(target, null, db)))
      throw Error("Missing local discussion target " + kind + " " + id);
    await vote(db, target, null, 6 + (index % 9), index);
    const terms = await discussionTerms(target, db);
    for (const [position, note] of notes.entries()) {
      const [tag, body, semester] = note;
      // Sections already have a term in their key. Keep some other comments
      // untagged so the archive also exercises general recommendations.
      const termCode =
        kind === "section"
          ? undefined
          : (semester ?? ["1268", "1262"][position]);
      if (termCode && !terms.includes(termCode))
        throw Error("Unavailable discussion term for " + id);
      const input = mutationSchema.parse({
        action: "comment",
        target,
        body,
        tag,
        termCode,
        nonce: randomUUID(),
      });
      const commentId = note === pendingNote ? pendingId : randomUUID();
      await db.query(
        `INSERT INTO ${comments}(id,kind,target_id,account_id,nonce,body,tag,created_at,term_code)
        VALUES ($1,$2,$3,$4,$5,$6,$7,now()-$8::int*interval '1 minute',$9)`,
        [
          commentId,
          kind,
          id,
          accounts[(index + position) % accounts.length],
          input.nonce,
          input.body,
          input.tag,
          45 + index * 43 + position * 617,
          input.termCode ?? null,
        ],
      );
      await vote(
        db,
        target,
        commentId,
        2 + ((index + position) % 5),
        index + position,
      );
    }
  }
  // This item is visible only in moderation. Its UUID links the abuse report.
  const hiddenId = randomUUID();
  await db.query(
    `INSERT INTO ${comments}(id,kind,target_id,account_id,nonce,body,tag,created_at)
    VALUES($1,'course',$2,$3,gen_random_uuid(),'转让旧书，欢迎联系。','note',now()-interval '22 hours')`,
    [hiddenId, calculus, sampleId("sam")],
  );
  await moderate(db.query.bind(db), sampleId("alex"), {
    id: hiddenId,
    hidden: true,
    reason: "与课程体验无关的交易信息。",
  });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await reports(pool, hiddenId, pendingId);
  } finally {
    await pool.end();
  }
}

const viewport = [390, 844];
const neighbors = [
  [12, 16, 350, 44],
  [20, 115, 205, 33],
  [20, 164, 320, 25],
  [20, 337, 350, 68],
  [20, 417, 350, 68],
  [20, 502, 350, 68],
];
function mark(tag, trail, box, detail) {
  return {
    route: "/lists/[id]",
    tag,
    trail: "html:1/body:1/main:1/" + trail,
    detail,
    viewport,
    scroll: [0, 180],
    box,
    neighbors,
  };
}
async function reports(db, commentId, pendingId) {
  const at = new Date(Date.now() - 12 * 60_000).toISOString();
  const diagnostics = {
    consent: "feedback-v1",
    at,
    userAgent: "Local demo mobile browser",
    languages: ["zh-CN", "en-US"],
    timeZone: "America/New_York",
    release: "local-demo",
    context: {
      screen: { width: 390, height: 844, ratio: 3, depth: 24 },
      viewport: { width: 390, height: 844 },
      platform: "iOS",
      cores: 6,
      touch: 5,
      cookies: true,
      online: true,
      colorScheme: "light",
      reducedMotion: false,
      connection: { type: "4g", downlink: 8, rtt: 55, saveData: false },
    },
    logs: [
      {
        at,
        level: "warn",
        text: "Course data was delayed. Retrying the request.",
      },
      {
        at,
        level: "rejection",
        text: "TypeError: failed to fetch the course list revision.",
      },
      {
        at,
        level: "boundary",
        text: "The list view recovered after reloading.",
      },
    ],
    umami: {
      sessionId: randomUUID(),
      visitId: randomUUID(),
      replayId: randomUUID(),
    },
  };
  const examples = [
    [
      "new",
      {
        category: "bug",
        route: "/lists/[id]",
        message:
          "手机切换网络后，点收藏按钮没有反应，课程列表也没有更新。刷新以后恢复。",
        contact: "student@example.invalid",
        target: { kind: "list", id: guide, label: "大一理科选课指南" },
        diagnostics,
        annotations: [
          mark(
            "button",
            "header:1/button:1",
            [20, 210, 132, 44],
            "点收藏按钮后一直显示加载中。",
          ),
          mark(
            "section",
            "section:1",
            [20, 290, 350, 290],
            "列表没有显示作者新加的分区。",
          ),
        ],
      },
    ],
    [
      "reviewing",
      {
        category: "correction",
        route: "/",
        message:
          "请核对秋季班次的教室信息，课程详情和本周通知给出的上课地点不同。",
        target: {
          kind: "section",
          id: "1268:12345",
          label: "MATH 1151 · 1268 #12345",
        },
      },
    ],
    [
      "new",
      {
        category: "feature",
        route: "/planning",
        message:
          "Can the planner highlight two sections in different buildings with less than ten minutes between them?",
        contact: "planner@example.invalid",
      },
    ],
    [
      "resolved",
      {
        category: "report",
        route: "/",
        message: "这条评论只有旧书转让信息，与课程评价无关。",
        target: { kind: "comment", id: commentId, label: "MATH 1151 · COL" },
      },
    ],
    [
      "reviewing",
      {
        category: "other",
        route: "/rmp/[id]",
        message: "希望在原站评价和本站投票旁提供英文说明。",
        target: {
          kind: "rmp-review",
          id: "12301",
          label: "MATH 1151 · RMP #12301",
        },
      },
    ],
    [
      "resolved",
      {
        category: "bug",
        route: "/calendar",
        message: "在日历周视图里切换到周一时滚动位置会跳到凌晨。",
      },
    ],
    [
      "new",
      {
        category: "report",
        route: "/",
        message:
          "Please check whether the quiz and lab deadlines apply to every section or only one group.",
        target: { kind: "comment", id: pendingId, label: "MATH 1151 · COL" },
      },
    ],
  ];
  for (const [index, [status, example]] of examples.entries()) {
    const id = randomUUID();
    const headers = new Headers({
      "user-agent": diagnostics.userAgent,
      "accept-language": "zh-CN,en-US",
      "sec-ch-ua-platform": "iOS",
    });
    await saveFeedback(
      { id, annotations: [], ...example },
      "demo:" + index,
      headers,
      db,
      fixtureRecorder(
        index === 0 ? null : accounts[index % accounts.length],
        index,
      ),
    );
    if (status !== "new") await updateFeedback({ id, status, revision: 0 }, db);
    const age = example.target?.id === pendingId ? 26 : index * 360 + 12;
    await db.query(
      `UPDATE ${userDataTable("diagnostic_feedback")}
      SET created_at=now()-$2::int*interval '1 minute',
          updated_at=now()-$3::int*interval '1 minute'
      WHERE id=$1`,
      [id, age, status === "new" ? age : index * 250],
    );
  }
}
