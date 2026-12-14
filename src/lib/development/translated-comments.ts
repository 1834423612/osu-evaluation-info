// Loaded only on demand by the local sandbox. Match entire seeded comments
// and their destination language so edits can never inherit a stale translation.
const examples = new Map<string, string>([
  [
    "en|每周先做两道极限题，再看讲义。期中前复习错题比刷整套题更有效。",
    "Try two limit problems each week before reading the notes. Reviewing past mistakes helped me more than doing another full practice exam.",
  ],
  [
    "en|把习题课和讲座都放进日历，考前的答疑时间有时会调整。",
    "Put both lectures and recitations on your calendar. Office hours sometimes change before exams.",
  ],
  [
    "zh-CN|Study groups made the difference for me. We took turns explaining each solution on the whiteboard.",
    "对我帮助最大的是学习小组。我们轮流在白板上讲解每一道题的解法。",
  ],
  [
    "en|期中前整理一张常见求导方法表，做练习时先尝试自己推一遍。",
    "Before the midterm, make a reference sheet of common differentiation methods. Try deriving them yourself first.",
  ],
  [
    "en|如果高中毕业后隔了一年再学数学，建议开学前补一下三角函数和对数。",
    "If you took a year off after high school, review trigonometry and logarithms before classes start.",
  ],
  [
    "en|讲义里的定义和例题分开记，回看时找知识点会更快。",
    "Keep definitions and examples separate in your notes so you can find concepts quickly during review.",
  ],
  [
    "zh-CN|Recitations helped me move from memorizing rules to recognizing when to use them.",
    "习题课让我从背公式进步到知道什么时候该用哪个公式。",
  ],
  [
    "en|上课前先下载当周习题，地铁或公交上也能离线复习。",
    "Download the week's practice problems before class so you can review offline on the subway or bus.",
  ],
  [
    "en|作业平台和课堂测验的可用工具可能不同，记得先查看当学期大纲。",
    "Tools allowed for homework may differ from those allowed on quizzes. Check the syllabus for your semester first.",
  ],
  [
    "en|习题课的同伴讨论很适合练习如何完整写出证明过程。",
    "Peer discussions in recitation are a good way to practice writing complete proofs.",
  ],
  [
    "zh-CN|Office hours were quieter at the start of the week. Bring the exact step where you got stuck.",
    "每周刚开始时答疑人少些。去的时候把具体卡在哪一步带上。",
  ],
  [
    "en|复习积分时试试画出函数曲线，先理解面积再计算。",
    "Sketch the function when reviewing integrals. Think about the area before calculating it.",
  ],
  [
    "en|每单元保留一道典型错题，期末串起来复习很方便。",
    "Save one typical mistake from each unit. They make a useful review set for finals.",
  ],
  [
    "en|先把组件契约看懂再写代码，单元测试会简单很多。",
    "Read the component contracts before writing code. Unit tests will be much easier.",
  ],
  [
    "en|搭档实验需要提前商量时间，别等到截止前一天再开始。",
    "Set up a time with your lab partner early. Don't wait until the day before the deadline.",
  ],
  [
    "zh-CN|My favorite lab was implementing a queue. Draw the state after every operation.",
    "我最喜欢的实验是实现队列。每次操作后都可以把队列的状态画出来。",
  ],
  [
    "en|研究参与和课堂作业分开计分，开学第一周先看看可选的场次。",
    "Research participation and coursework are graded separately. Check the available sessions during the first week.",
  ],
  [
    "en|曼斯菲尔德的小班讨论很有参与感，适合喜欢当面提问的同学。",
    "Small classes at Mansfield make it easy to join the discussion and ask questions in person.",
  ],
  [
    "en|秋季早课，楼门到教室还要走几分钟。建议第一次上课早点出门。",
    "It's an early autumn class and the room is a few minutes from the entrance. Leave early on the first day.",
  ],
  [
    "zh-CN|The morning section leaves time for the afternoon lab.",
    "这个班安排在早上，下午可以上实验课。",
  ],
  [
    "en|这班和同一时段的微积分冲突，计划一起修的话记得换班。",
    "This section overlaps with calculus. Switch sections if you plan to take both.",
  ],
  [
    "en|Alex 讲链式法则时会从图像开始，再推公式。",
    "Alex starts with a graph before deriving the chain rule.",
  ],
  [
    "en|带上自己的演算过程去答疑，老师能更快指出出错的地方。",
    "Bring your work to office hours so the instructor can spot where you went wrong.",
  ],
  [
    "en|Jamie 给的实验反馈很具体，尤其是边界条件和命名。",
    "Jamie gives specific lab feedback, especially on edge cases and naming.",
  ],
  [
    "en|这里有两门课的评价，选微积分一时可以先筛选 MATH 1151。",
    "The reviews cover two courses. Filter by MATH 1151 if you're considering Calculus I.",
  ],
  [
    "zh-CN|Examples are worked through line by line, with time to ask questions.",
    "例题会逐行讲解，也会留出时间让大家提问。",
  ],
  [
    "en|评价里提到的项目安排随课程而变，先核对课号。",
    "Project schedules in reviews vary by course. Check the course number first.",
  ],
  [
    "en|这条提到的图像练习很有用，纸笔画一遍比只看答案有效。",
    "The graphing exercise in this review was useful. Sketching it by hand was better than just reading the answer.",
  ],
  [
    "en|这个学期还增加了课前练习，和这条评价写的不完全一样。",
    "There are also pre-class exercises this semester, so the format differs a bit from this review.",
  ],
  [
    "en|补充一点，课程示例也包含了空输入的测试方法。",
    "The examples also show how to test empty inputs.",
  ],
  [
    "en|把数学、编程和写作分开列很方便。第一学期可以只选其中两门核心课。",
    "It's useful to see math, programming and writing separately. You can start with just two core courses in the first semester.",
  ],
  [
    "zh-CN|Would you add an alternative for students with AP Calculus credit?",
    "可以为已有 AP 微积分学分的同学加一个备选方案吗？",
  ],
  [
    "en|如果也选下面的 CSE 2221，注意两个早班的上课时间。",
    "If you're also taking CSE 2221 below, compare the two morning time slots.",
  ],
  [
    "en|适合已经写过 Java 的同学，完全零基础可以先看看 CSE 1223。",
    "This suits students who have used Java. Beginners could start with CSE 1223.",
  ],
  [
    "en|春季的习题课上，我们轮流讲解上周的错题。",
    "In spring recitations we took turns explaining the problems we missed the previous week.",
  ],
  [
    "zh-CN|The spring recitation was a good place to check my steps before the quiz.",
    "春季的习题课很适合在小测之前核对自己的解题步骤。",
  ],
  [
    "en|小测和实验报告经常在同一天截止，搭配化学实验课时建议预留周四晚上。",
    "Quizzes and lab reports often share a due date. Keep Thursday evening free if you also take a chemistry lab.",
  ],
]);

export function exampleComment(source: string, target: "en" | "zh-CN") {
  return examples.get(target + "|" + source);
}
