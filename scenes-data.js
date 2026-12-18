/* =====================================================================
   灵梦英语 · 情境配音素材库  SCENES
   ---------------------------------------------------------------------
   全部剧情、角色与台词均为本项目原创练习文本，用于英语口语跟读。
   不内置、不分发任何动画 / 影视作品的画面、音频或台词。
   用户可在片段页导入自己持有的本地视频作为画面，仅在本机浏览器播放。

   结构：
     id / series / title / genre / level / emoji / bg / synopsis
     roles: [{ key, name, emoji, color }]
     lines: [{ r, text, cn, seconds, tip }]
   末尾统一补全 lines[].i、lines[].at（视频时间轴秒）与 scene.duration。
   ===================================================================== */
const SCENES = [
  {
    id: "s1", series: "晨光咖啡馆", title: "错拿的杯子", genre: "情景喜剧", level: "四级",
    emoji: "☕", bg: "linear-gradient(135deg,#FFD28A,#FF9A6C 55%,#E8657A)",
    synopsis: "常客 Leo 每天点同一杯咖啡，店员 Mia 总把他的名字写错。今天窗边多了一个留名的位置。",
    roles: [
      { key: "mia", name: "Mia", emoji: "☕", color: "#E8792B" },
      { key: "leo", name: "Leo", emoji: "📖", color: "#4F63C9" }
    ],
    lines: [
      { r: "mia", text: "Good morning! The usual oat latte, or are we feeling adventurous today?", cn: "早呀！还是老样子燕麦拿铁，还是今天想冒险一下？", seconds: 5, tip: "句尾升调，轻快的招呼感" },
      { r: "leo", text: "Adventurous? Last time I tried the new blend, I finished a whole report in one hour.", cn: "冒险？上次我试了新拼配豆，一小时就写完了整份报告。", seconds: 7, tip: "略带夸张，重音在 whole report" },
      { r: "mia", text: "Then it is settled. One adventurous latte, and I will write your name correctly this time.", cn: "那就定了。一杯冒险拿铁，这次我一定把你的名字写对。", seconds: 7, tip: "settled 干脆收尾，后半句放慢" },
      { r: "leo", text: "That would be a first. Yesterday it said Leo, today it said LEO, and Monday it said Lion.", cn: "那可真是头一回。昨天写 Leo，今天写 LEO，周一写成了「狮子」。", seconds: 8, tip: "三个并列成分做递进，别连读糊掉" },
      { r: "mia", text: "In my defense, the lid was foggy. But look, there is a seat by the window with your name on it.", cn: "我辩解一句，杯盖起雾了。不过你看，窗边那个位子可写着你的名字呢。", seconds: 8, tip: "先委屈后得意，语气要转弯" },
      { r: "leo", text: "You remembered I like the window. Maybe the adventurous part is you, not the coffee.", cn: "你居然记得我喜欢窗边。说不定「冒险」的是你，不是咖啡。", seconds: 7, tip: "放轻音量，像突然认真起来" },
      { r: "mia", text: "Careful, or I will start charging you for compliments. Enjoy the view.", cn: "小心哦，再夸我可要收费了。好好看风景吧。", seconds: 6, tip: "笑着打断，收尾温柔一点" }
    ]
  },
  {
    id: "s2", series: "星轨学院", title: "放学后的天台", genre: "校园番", level: "四级",
    emoji: "🌸", bg: "linear-gradient(135deg,#A6C8FF,#C9A8F5 55%,#FFB3C8)",
    synopsis: "社团招新截止前最后一天，Aoi 在天台找到一直没交报名表的 Ren。风很大，纸被吹得到处都是。",
    roles: [
      { key: "aoi", name: "Aoi", emoji: "🌸", color: "#C64F88" },
      { key: "ren", name: "Ren", emoji: "🎧", color: "#3C5DBB" }
    ],
    lines: [
      { r: "aoi", text: "There you are. Everyone is downstairs waiting for your form.", cn: "原来你在这儿。大家都在楼下等你的报名表呢。", seconds: 5, tip: "找到人的松一口气，重音在 There" },
      { r: "ren", text: "I know. I have been holding this paper for twenty minutes and writing nothing.", cn: "我知道。这张纸我拿了二十分钟，一个字也没写。", seconds: 7, tip: "低声、略慢，带一点犹豫" },
      { r: "aoi", text: "Is it the club, or is it the part where you have to introduce yourself to strangers?", cn: "是社团的事，还是要向陌生人自我介绍那部分？", seconds: 7, tip: "选择疑问句前半升、后半降" },
      { r: "ren", text: "Both, probably. I am fine with stars and cameras. People are harder to focus.", cn: "大概都有吧。星星和相机我都不怕，人比较难对焦。", seconds: 7, tip: "focus 一语双关，稍微停顿" },
      { r: "aoi", text: "Then start with one person. Tell me what you would photograph tonight.", cn: "那就从一个人开始。告诉我今晚你想拍什么。", seconds: 6, tip: "鼓励语气，句尾别太重" },
      { r: "ren", text: "That cloud, the one crossing the roof. It looks like a train that forgot its schedule.", cn: "那朵云，正飘过屋顶的那朵。像一列忘了时刻表的火车。", seconds: 7, tip: "描述画面，语速放缓、留白" },
      { r: "aoi", text: "See? You already sound like a member. Write that down and come inside.", cn: "看吧？你说话已经像个社员了。把这句写下来，然后进屋吧。", seconds: 6, tip: "轻快收束，带笑意" },
      { r: "ren", text: "Fine. But if the wind takes the form again, you are writing it for me.", cn: "好吧。不过要是风又把表吹跑了，你得替我写。", seconds: 6, tip: "故作投降，尾音上扬" }
    ]
  },
  {
    id: "s3", series: "雾港档案", title: "消失的第三张票", genre: "悬疑剧", level: "六级",
    emoji: "🔦", bg: "linear-gradient(135deg,#2C3E66,#3C5A7A 55%,#6E8798)",
    synopsis: "末班渡轮只卖出两张票，监控里却有三个人上了船。探员 Hale 和 Nora 在雾里重建了那十分钟。",
    roles: [
      { key: "hale", name: "Hale", emoji: "🕵️", color: "#C8A96A" },
      { key: "nora", name: "Nora", emoji: "🔦", color: "#7FC6D9" }
    ],
    lines: [
      { r: "hale", text: "The ledger says two tickets. The camera says three silhouettes. One of them is lying.", cn: "账本写着两张票，监控里却是三个身影。其中一个在说谎。", seconds: 7, tip: "冷静陈述，三句逐步压低" },
      { r: "nora", text: "Or the camera caught a reflection. The glass beside the gate was wet all evening.", cn: "也可能是拍到了倒影。闸门旁那块玻璃整晚都是湿的。", seconds: 7, tip: "提出反证，语气平稳不急着说服" },
      { r: "hale", text: "A reflection would not move against the wind. Watch the third figure at four seconds.", cn: "倒影不会逆着风移动。看第四秒时的第三个身影。", seconds: 7, tip: "against 与 four seconds 要清楚" },
      { r: "nora", text: "It turns before the others do. Whoever it was knew exactly where to stand.", cn: "他比另外两人先转身。不管是谁，都清楚该站在哪儿。", seconds: 7, tip: "knew exactly 重读，带一点寒意" },
      { r: "hale", text: "And knew the blind spot. That leaves the purser, the mechanic, and a passenger who never signed in.", cn: "也知道监控死角。那就只剩事务长、机师，和一位从未登记的乘客。", seconds: 8, tip: "三个并列名词分明，别吞音" },
      { r: "nora", text: "Pull the maintenance log. Anyone who touched that gate would have left a timestamp.", cn: "调维修记录吧。凡是碰过那道闸门的人，都会留下时间戳。", seconds: 7, tip: "果断下令，句尾下降" },
      { r: "hale", text: "Already on my desk. There is one entry at eleven forty, signed with a name we have seen before.", cn: "已经在我桌上了。十一点四十有一条记录，签名是我们见过的名字。", seconds: 8, tip: "留悬念，最后半句放慢" }
    ]
  },
  {
    id: "s4", series: "深夜电台", title: "最后一个来电", genre: "治愈系", level: "四级",
    emoji: "🌙", bg: "linear-gradient(135deg,#3B3C78,#6B5BA8 55%,#B38AC6)",
    synopsis: "凌晨一点，节目只剩最后一通电话。来电者没有提问，只是想听听有人说话。",
    roles: [
      { key: "host", name: "Host", emoji: "🎙️", color: "#E0B96A" },
      { key: "caller", name: "Caller", emoji: "🌙", color: "#9B8FE0" }
    ],
    lines: [
      { r: "host", text: "You are on air. It is one in the morning, and you are our last caller tonight.", cn: "您接通了。现在是凌晨一点，您是今晚最后一位来电者。", seconds: 7, tip: "电台腔，温和、语速偏慢" },
      { r: "caller", text: "I do not really have a question. I just did not want the room to stay this quiet.", cn: "我其实没什么要问的。只是不想让房间里一直这么安静。", seconds: 7, tip: "诚实、稍迟疑，别刻意戏剧化" },
      { r: "host", text: "Then we can keep each other company for a while. Tell me what you can see from your window.", cn: "那我们就互相陪一会儿吧。说说你从窗口能看到什么。", seconds: 7, tip: "不追问，给对方空间" },
      { r: "caller", text: "One lit window across the street, and a cat sitting under the lamp like it owns the night.", cn: "对面有一扇亮着灯的窗，还有一只猫蹲在路灯下，像整条夜色都是它的。", seconds: 8, tip: "画面感，owns the night 轻轻带过" },
      { r: "host", text: "That cat has better hours than we do. Do you want music, or shall we keep talking?", cn: "那只猫的作息可比我们规律多了。想听音乐，还是继续聊聊？", seconds: 7, tip: "轻轻开个玩笑，选择疑问上扬" },
      { r: "caller", text: "Talking, please. Your voice sounds like someone who is not in a hurry to leave.", cn: "还是聊吧。你的声音听起来不像一个急着要走的人。", seconds: 7, tip: "句尾放软，带一点安心" },
      { r: "host", text: "I am not. We have four minutes until the hour, and nobody is waiting on this line. Stay as long as you like.", cn: "我确实不急。离整点还有四分钟，这条线也没人在等。想待多久都行。", seconds: 8, tip: "末句最温柔，慢一点收" }
    ]
  },
  {
    id: "s5", series: "候机厅", title: "延误四小时", genre: "都市剧", level: "六级",
    emoji: "✈️", bg: "linear-gradient(135deg,#7FA6C9,#A8BFD8 55%,#D9C3A5)",
    synopsis: "航班延误到深夜，Sam 赶不上另一座城市的面试。值机员能给的只有一个改签选项和一句实话。",
    roles: [
      { key: "sam", name: "Sam", emoji: "🧳", color: "#4B6B93" },
      { key: "agent", name: "Agent", emoji: "✈️", color: "#B07A45" }
    ],
    lines: [
      { r: "sam", text: "I understand the weather. What I do not understand is why the board still says on time.", cn: "天气我能理解。我不理解的是，屏幕为什么还写着准点。", seconds: 7, tip: "克制的不满，重音在 still" },
      { r: "agent", text: "The display updates in batches. I can tell you plainly: we are looking at four hours.", cn: "屏幕是批量更新的。我可以直接告诉您：大概是四小时。", seconds: 7, tip: "职业口吻，plainly 稍微停顿" },
      { r: "sam", text: "Four hours means I miss the interview. There is no morning train that gets me there.", cn: "四小时意味着我赶不上面试了。没有哪班早车能把我送到。", seconds: 7, tip: "把后果说清，别提高音量" },
      { r: "agent", text: "There is a six am flight with one seat left. It lands forty minutes before your appointment.", cn: "早上六点还有一班，剩一个座位。落地比您的预约早四十分钟。", seconds: 8, tip: "数字要清楚，给出希望" },
      { r: "sam", text: "And if that one is delayed as well? I would rather know the worst case now.", cn: "万一那班也延误呢？我更愿意现在就听到最坏的情况。", seconds: 7, tip: "worst case 重读，语气疲惫" },
      { r: "agent", text: "Then we rebook you at no cost and write a letter for the employer. That is all I can promise.", cn: "那我们免费为您改签，并给用人单位出一封说明信。我能承诺的只有这些。", seconds: 8, tip: "坦诚，最后半句放慢、不加修饰" },
      { r: "sam", text: "That is more than the board has told me all evening. Put me on the six am, please.", cn: "这比屏幕一整晚告诉我的都多。请帮我改到六点那班吧。", seconds: 7, tip: "情绪转缓，收尾带一点自嘲" }
    ]
  },
  {
    id: "s6", series: "山谷来信", title: "会发光的地图", genre: "奇幻冒险", level: "六级",
    emoji: "🍃", bg: "linear-gradient(135deg,#2F6B5B,#5AA585 55%,#B7D98C)",
    synopsis: "旅人拿着一张只在夜里显字的地图，守林的精灵提醒他：地图照亮的从来不是路，而是走路的人。",
    roles: [
      { key: "elf", name: "Elf", emoji: "🍃", color: "#B7D98C" },
      { key: "traveler", name: "Traveler", emoji: "🗺️", color: "#D9A566" }
    ],
    lines: [
      { r: "traveler", text: "The ink appeared at sunset. It points north, but the river on this map runs the wrong way.", cn: "墨迹在日落时浮现。它指向北方，可这张图上的河却朝反方向流。", seconds: 8, tip: "困惑但克制，wrong way 略重" },
      { r: "elf", text: "The river has moved three times since that paper was cut. The map has not forgotten anything.", cn: "自这张纸被裁下以来，河已经改道三次。地图并没有记错什么。", seconds: 8, tip: "像在讲常识，语速平稳" },
      { r: "traveler", text: "So I am holding a map of a valley that no longer exists. That is not encouraging.", cn: "所以我手里是一幅早已不存在的山谷地图。这可不太让人安心。", seconds: 7, tip: "干巴巴的自嘲" },
      { r: "elf", text: "Look closer at the glowing line. It does not trace the ground. It traces where you have stepped.", cn: "再仔细看那条发光的线。它描的不是地面，是你走过的脚步。", seconds: 8, tip: "揭示感，两句之间留白" },
      { r: "traveler", text: "Then it will keep following me, no matter which direction I choose?", cn: "那无论我选哪个方向，它都会一直跟着我？", seconds: 6, tip: "半信半疑，句尾上扬" },
      { r: "elf", text: "It will. Which is why the valley never needed to be found. It needed someone willing to enter.", cn: "会的。所以这山谷从来不需要被找到，它只需要有人愿意走进来。", seconds: 8, tip: "末句压低、放慢，像祝福" },
      { r: "traveler", text: "Then let us walk. If the map is honest, it will have a new line by morning.", cn: "那就走吧。要是地图诚实，天亮前它会多出一条新线。", seconds: 7, tip: "下定决心，语气转亮" }
    ]
  },
  {
    id: "s7", series: "实习第一天", title: "会议室在几楼", genre: "职场剧", level: "四级",
    emoji: "📋", bg: "linear-gradient(135deg,#9BB7D6,#C8C0DE 55%,#F0C9A8)",
    synopsis: "第一天上班，实习生把会议室记成了十二楼。经理没有责怪，只递来一张写着三个问题的便签。",
    roles: [
      { key: "intern", name: "Intern", emoji: "📋", color: "#4E7BA8" },
      { key: "manager", name: "Manager", emoji: "🖇️", color: "#A9764B" }
    ],
    lines: [
      { r: "intern", text: "Excuse me, is the Monday meeting on the twelfth floor? I seem to have written it down wrong.", cn: "打扰一下，周一会议是在十二楼吗？我好像记错了。", seconds: 7, tip: "礼貌开场，句尾轻轻上扬" },
      { r: "manager", text: "Ninth floor, room three. But you are early, which is the part people remember.", cn: "九楼三号会议室。不过你来早了，这点大家反而会记得。", seconds: 7, tip: "先给答案再安抚，别太严肃" },
      { r: "intern", text: "Early by twenty minutes and still lost twice in the lift. I am not sure that counts.", cn: "早到二十分钟，还在电梯里迷了两次路。这大概不算数吧。", seconds: 7, tip: "自嘲，lost twice 略停顿" },
      { r: "manager", text: "It counts. On the first day, nobody expects you to know the building.", cn: "算数的。第一天没人指望你熟悉这栋楼。", seconds: 6, tip: "短句，语气肯定" },
      { r: "intern", text: "What do you expect, then? I would rather ask now than guess quietly for a month.", cn: "那您指望什么呢？我宁可现在问，也不想默默猜上一个月。", seconds: 8, tip: "认真、直接，rather...than 结构清楚" },
      { r: "manager", text: "Three questions a day. Write them here, and bring me the ones nobody else asks.", cn: "每天三个问题。写在这张纸上，把别人不问的那些带给我。", seconds: 7, tip: "像给游戏规则，节奏干脆" },
      { r: "intern", text: "Three questions a day. I can do that. The first one is where the good coffee is.", cn: "每天三个问题，这个我做得到。第一个问题是：好喝的咖啡在哪儿。", seconds: 7, tip: "收尾轻快，尾音带笑" }
    ]
  },
  {
    id: "s8", series: "雨后的球场", title: "加时赛之前", genre: "运动番", level: "六级",
    emoji: "⚽", bg: "linear-gradient(135deg,#3E6B8C,#4CA58C 55%,#A8D48B)",
    synopsis: "雨刚停，比分持平。教练没有讲战术，只问了一句：你还记得当初为什么开始踢球吗。",
    roles: [
      { key: "coach", name: "Coach", emoji: "📣", color: "#D9A24A" },
      { key: "player", name: "Player", emoji: "⚽", color: "#3E9C7C" }
    ],
    lines: [
      { r: "coach", text: "Ten minutes left and the ground is still wet. Do not chase the ball; let it come to you.", cn: "还剩十分钟，场地还没干。别追着球跑，让它来找你。", seconds: 8, tip: "指令短促，分号处明显停顿" },
      { r: "player", text: "I have been chasing it all match. Every time I catch up, the pass has already changed direction.", cn: "整场我都在追。每次追上，传球方向早就变了。", seconds: 8, tip: "喘着气的疲惫感，别太快" },
      { r: "coach", text: "That is because you are watching their feet. Watch the space behind them instead.", cn: "那是因为你盯着他们的脚。改看他们身后的空当。", seconds: 7, tip: "instead 重读，形成对比" },
      { r: "player", text: "Behind them? With this much water on the grass, a long pass will stop halfway.", cn: "身后？草地上这么多积水，长传会停在半路上。", seconds: 7, tip: "质疑但尊重，句尾下降" },
      { r: "coach", text: "Then do not pass long. Pass early. The gap exists for one second, not five.", cn: "那就别传长球，传早一点。空当只存在一秒，不是五秒。", seconds: 7, tip: "三句渐快，one second 最清楚" },
      { r: "player", text: "One second. I used to play like that before I learned to be careful.", cn: "一秒啊。在学会小心之前，我就是那么踢的。", seconds: 6, tip: "忽然安静下来，慢" },
      { r: "coach", text: "Careful is useful. Just do not let it be the only thing you bring onto the field.", cn: "小心是有用的。只是别让它成为你带上场的唯一一样东西。", seconds: 8, tip: "温和但有力，末句放慢" },
      { r: "player", text: "Understood. If the gap opens, I will be there before I think about it.", cn: "明白了。空当一出现，我会在自己想清楚之前就到位。", seconds: 7, tip: "重新有劲，收得干脆" }
    ]
  }
];

/* 补全索引、时间轴与片段总时长，供逐句配音与本地视频定位使用 */
SCENES.forEach(s => {
  let t = 0;
  s.lines.forEach((l, i) => { l.i = i; l.at = t; t += l.seconds; });
  s.duration = t;
  s.roleKeys = s.roles.map(r => r.key);
});

/* 系列清单（大厅筛选用） */
const SCENE_SERIES = Array.from(new Set(SCENES.map(s => s.series)));
