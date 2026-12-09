// Beginner phrases, grouped by situation. Format per line: hanzi | pinyin (one syllable per character,
// punctuation left out) | English. 不 and 一 are written with the tone they are actually said with.

export const PHRASE_GROUPS = [
  // [id, English name, Chinese name, pinyin]
  ['meeting', 'Meeting people', '认识', 'rèn shi'],
  ['basics', 'Everyday basics', '日常', 'rì cháng'],
  ['restaurant', 'At a restaurant', '饭店', 'fàn diàn'],
  ['shopping', 'Shopping', '购物', 'gòu wù'],
  ['around', 'Getting around', '出行', 'chū xíng'],
  ['hotel', 'At the hotel', '酒店', 'jiǔ diàn'],
  ['help', 'Help & problems', '帮助', 'bāng zhù'],
  ['smalltalk', 'Small talk', '聊天', 'liáo tiān'],
  ['plans', 'Time & plans', '安排', 'ān pái'],
  ['phone', 'Phone & messages', '手机', 'shǒu jī'],
  ['opinions', 'Feelings & opinions', '想法', 'xiǎng fǎ'],
];

const RAW = {
  meeting: `
你好，我叫伊斯坎德尔。 | nǐ hǎo wǒ jiào yī sī kǎn dé ěr | Hello, my name is Iskander.
你叫什么名字？ | nǐ jiào shén me míng zi | What's your name?
很高兴认识你。 | hěn gāo xìng rèn shi nǐ | Nice to meet you.
我也很高兴认识你。 | wǒ yě hěn gāo xìng rèn shi nǐ | Nice to meet you too.
你是哪国人？ | nǐ shì nǎ guó rén | Where are you from?
我是乌兹别克斯坦人。 | wǒ shì wū zī bié kè sī tǎn rén | I'm from Uzbekistan.
我住在塔什干。 | wǒ zhù zài tǎ shí gān | I live in Tashkent.
你做什么工作？ | nǐ zuò shén me gōng zuò | What do you do for work?
我是设计师。 | wǒ shì shè jì shī | I'm a designer.
你会说英语吗？ | nǐ huì shuō yīng yǔ ma | Do you speak English?
我会说一点中文。 | wǒ huì shuō yì diǎn zhōng wén | I speak a little Chinese.
这是我的朋友。 | zhè shì wǒ de péng you | This is my friend.
`,
  basics: `
谢谢！ | xiè xie | Thank you!
不客气。 | bú kè qi | You're welcome.
对不起。 | duì bu qǐ | Sorry.
没关系。 | méi guān xi | It's OK.
没问题。 | méi wèn tí | No problem.
好的。 | hǎo de | OK.
我知道。 | wǒ zhī dào | I know.
我不知道。 | wǒ bù zhī dào | I don't know.
我明白了。 | wǒ míng bai le | I understand. Got it.
我不明白。 | wǒ bù míng bai | I don't understand.
请再说一遍。 | qǐng zài shuō yí biàn | Please say that again.
请说慢一点。 | qǐng shuō màn yì diǎn | Please speak more slowly.
这是什么？ | zhè shì shén me | What is this?
这个用中文怎么说？ | zhè ge yòng zhōng wén zěn me shuō | How do you say this in Chinese?
`,
  restaurant: `
服务员！ | fú wù yuán | Excuse me! (to a waiter)
有菜单吗？ | yǒu cài dān ma | Do you have a menu?
我要这个。 | wǒ yào zhè ge | I'd like this one.
来两瓶水。 | lái liǎng píng shuǐ | Two bottles of water, please.
不要辣。 | bú yào là | Not spicy, please.
少放盐。 | shǎo fàng yán | Less salt, please.
我不吃猪肉。 | wǒ bù chī zhū ròu | I don't eat pork.
有清真菜吗？ | yǒu qīng zhēn cài ma | Do you have halal food?
有没有素菜？ | yǒu méi yǒu sù cài | Do you have vegetable dishes?
太好吃了！ | tài hǎo chī le | It's delicious!
买单！ | mǎi dān | The bill, please!
可以打包吗？ | kě yǐ dǎ bāo ma | Can I take this away?
可以用支付宝吗？ | kě yǐ yòng zhī fù bǎo ma | Can I pay with Alipay?
`,
  shopping: `
这个多少钱？ | zhè ge duō shao qián | How much is this?
太贵了！ | tài guì le | Too expensive!
便宜一点吧。 | pián yi yì diǎn ba | Make it a bit cheaper.
我只是看看。 | wǒ zhǐ shì kàn kan | I'm just looking.
有大一点的吗？ | yǒu dà yì diǎn de ma | Do you have a bigger one?
有别的颜色吗？ | yǒu bié de yán sè ma | Do you have other colours?
我可以试试吗？ | wǒ kě yǐ shì shi ma | Can I try it on?
我要买这个。 | wǒ yào mǎi zhè ge | I'll buy this.
可以扫码吗？ | kě yǐ sǎo mǎ ma | Can I pay by QR code?
请给我发票。 | qǐng gěi wǒ fā piào | Please give me a receipt.
`,
  around: `
去机场。 | qù jī chǎng | To the airport, please.
请到这个地址。 | qǐng dào zhè ge dì zhǐ | Please take me to this address.
地铁站在哪里？ | dì tiě zhàn zài nǎ lǐ | Where is the metro station?
洗手间在哪里？ | xǐ shǒu jiān zài nǎ lǐ | Where is the toilet?
远吗？ | yuǎn ma | Is it far?
走路要多久？ | zǒu lù yào duō jiǔ | How long does it take on foot?
一直走。 | yì zhí zǒu | Go straight on.
往左拐。 | wǎng zuǒ guǎi | Turn left.
往右拐。 | wǎng yòu guǎi | Turn right.
请在这里停车。 | qǐng zài zhè lǐ tíng chē | Please stop here.
我迷路了。 | wǒ mí lù le | I'm lost.
一张去北京的票。 | yì zhāng qù běi jīng de piào | One ticket to Beijing.
`,
  hotel: `
我预订了一个房间。 | wǒ yù dìng le yí ge fáng jiān | I booked a room.
我想退房。 | wǒ xiǎng tuì fáng | I'd like to check out.
无线网的密码是什么？ | wú xiàn wǎng de mì mǎ shì shén me | What's the Wi-Fi password?
早饭几点开始？ | zǎo fàn jǐ diǎn kāi shǐ | What time does breakfast start?
我的房间号是八零八。 | wǒ de fáng jiān hào shì bā líng bā | My room number is 808.
请给我一条毛巾。 | qǐng gěi wǒ yì tiáo máo jīn | A towel, please.
空调坏了。 | kōng tiáo huài le | The air conditioner is broken.
可以帮我叫出租车吗？ | kě yǐ bāng wǒ jiào chū zū chē ma | Can you call me a taxi?
`,
  help: `
请帮帮我！ | qǐng bāng bang wǒ | Please help me!
救命！ | jiù mìng | Help!
我不舒服。 | wǒ bù shū fu | I don't feel well.
最近的医院在哪里？ | zuì jìn de yī yuàn zài nǎ lǐ | Where is the nearest hospital?
请叫救护车！ | qǐng jiào jiù hù chē | Call an ambulance!
请叫警察！ | qǐng jiào jǐng chá | Call the police!
我的手机丢了。 | wǒ de shǒu jī diū le | I've lost my phone.
我不会说中文。 | wǒ bú huì shuō zhōng wén | I can't speak Chinese.
你能帮我翻译吗？ | nǐ néng bāng wǒ fān yì ma | Can you translate for me?
可以写下来吗？ | kě yǐ xiě xià lai ma | Could you write it down?
`,
  smalltalk: `
你今天怎么样？ | nǐ jīn tiān zěn me yàng | How are you today?
我很好，谢谢。 | wǒ hěn hǎo xiè xie | I'm fine, thanks.
今天天气很好。 | jīn tiān tiān qì hěn hǎo | The weather is nice today.
今天很冷。 | jīn tiān hěn lěng | It's cold today.
你喜欢什么？ | nǐ xǐ huan shén me | What do you like?
我喜欢旅行。 | wǒ xǐ huan lǚ xíng | I like travelling.
你有孩子吗？ | nǐ yǒu hái zi ma | Do you have children?
我有一个孩子。 | wǒ yǒu yí ge hái zi | I have one child.
你来中国多久了？ | nǐ lái zhōng guó duō jiǔ le | How long have you been in China?
我在学中文。 | wǒ zài xué zhōng wén | I'm learning Chinese.
中文很难。 | zhōng wén hěn nán | Chinese is hard.
加油！ | jiā yóu | You can do it!
`,
  plans: `
现在几点？ | xiàn zài jǐ diǎn | What time is it now?
现在三点半。 | xiàn zài sān diǎn bàn | It's half past three.
今天星期几？ | jīn tiān xīng qī jǐ | What day is it today?
你明天有空吗？ | nǐ míng tiān yǒu kòng ma | Are you free tomorrow?
我们几点见面？ | wǒ men jǐ diǎn jiàn miàn | What time shall we meet?
我们一起吃饭吧。 | wǒ men yì qǐ chī fàn ba | Let's eat together.
周末你做什么？ | zhōu mò nǐ zuò shén me | What are you doing at the weekend?
等一下。 | děng yí xià | Wait a moment.
我马上到。 | wǒ mǎ shàng dào | I'll be right there.
对不起，我迟到了。 | duì bu qǐ wǒ chí dào le | Sorry, I'm late.
`,
  phone: `
你的电话号码是多少？ | nǐ de diàn huà hào mǎ shì duō shao | What's your phone number?
我们加个微信吧。 | wǒ men jiā ge wēi xìn ba | Let's add each other on WeChat.
我扫你。 | wǒ sǎo nǐ | I'll scan your code.
我给你打电话。 | wǒ gěi nǐ dǎ diàn huà | I'll call you.
请给我发消息。 | qǐng gěi wǒ fā xiāo xi | Please send me a message.
这里有无线网吗？ | zhè lǐ yǒu wú xiàn wǎng ma | Is there Wi-Fi here?
我的手机没电了。 | wǒ de shǒu jī méi diàn le | My phone battery is dead.
`,
  opinions: `
真的吗？ | zhēn de ma | Really?
太好了！ | tài hǎo le | Great!
我觉得很好。 | wǒ jué de hěn hǎo | I think it's good.
我同意。 | wǒ tóng yì | I agree.
我不同意。 | wǒ bù tóng yì | I don't agree.
我很开心。 | wǒ hěn kāi xīn | I'm happy.
我很累。 | wǒ hěn lèi | I'm tired.
我饿了。 | wǒ è le | I'm hungry.
别担心。 | bié dān xīn | Don't worry.
我想你。 | wǒ xiǎng nǐ | I miss you.
`,
};

export function allPhrases() {
  const groupIdx = Object.fromEntries(PHRASE_GROUPS.map(([id], i) => [id, i]));
  const out = [];
  for (const [group, block] of Object.entries(RAW)) {
    block.trim().split('\n').forEach((line, i) => {
      const [hz, py, en] = line.split('|').map(s => s.trim());
      if (hz) out.push({ id: `p_${group}_${i}`, hz, py, en, group, ord: groupIdx[group] * 1000 + i });
    });
  }
  return out;
}
