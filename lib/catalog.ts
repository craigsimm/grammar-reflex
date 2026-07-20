import type { GrammarPoint } from "./types";

const point = (
  id: string,
  level: "N5" | "N4",
  title: string,
  structure: string,
  intention: string,
  construction: string,
  japanese: string,
  english: string,
  constraints: string[] = [],
): GrammarPoint => ({
  id,
  level,
  title,
  structure,
  intention,
  construction,
  constraints,
  examples: [{ japanese, english }],
  searchTerms: [title, intention, structure.replaceAll("～", "")],
});

export const grammarCatalog: GrammarPoint[] = [
  point("n5-tai", "N5", "Want to do", "～たいです", "Say what you want to do", "Verb ます-stem + たいです", "日本へ行きたいです。", "I want to go to Japan."),
  point("n5-tsumori", "N5", "Plan to do", "～つもりです", "Describe an intention or plan", "Plain-form verb + つもりです", "週末に勉強するつもりです。", "I plan to study on the weekend.", ["Use the dictionary form for an affirmative future plan."]),
  point("n5-teiru", "N5", "Currently doing", "～ています", "Describe an action in progress", "Verb て-form + います", "今、日本語を勉強しています。", "I am studying Japanese now."),
  point("n5-mashita", "N5", "Past action", "～ました", "Describe something completed", "Verb ます-form in polite past", "昨日、犬と散歩しました。", "I walked the dog yesterday."),
  point("n5-temoii", "N5", "Ask permission", "～てもいいですか", "Ask whether something is allowed", "Verb て-form + もいいですか", "ここに座ってもいいですか。", "May I sit here?"),
  point("n5-tewaikenai", "N5", "Must not", "～てはいけません", "Say that something is prohibited", "Verb て-form + はいけません", "ここで写真を撮ってはいけません。", "You must not take photos here."),
  point("n5-kara", "N5", "Give a reason", "～から", "Explain why", "Reason + から", "雨ですから、電車で行きます。", "Because it is raining, I will go by train."),
  point("n5-to-omoimasu", "N5", "I think", "～と思います", "Express an opinion", "Plain-form clause + と思います", "この店はいいと思います。", "I think this shop is good."),
  point("n5-ta-koto-ga-aru", "N5", "Have done", "～たことがあります", "Talk about past experience", "Verb plain past + ことがあります", "京都へ行ったことがあります。", "I have been to Kyoto."),
  point("n5-yori-houga", "N5", "Compare things", "～より～のほうが", "Say one thing is more than another", "A より B のほうが adjective", "バスより電車のほうが速いです。", "The train is faster than the bus."),
  point("n5-noga-suki", "N5", "Like doing", "～のが好きです", "Say which activities you like", "Plain-form verb + のが好きです", "ゲームをするのが好きです。", "I like playing games."),
  point("n5-nakereba", "N5", "Must do", "～なければなりません", "Say something is necessary", "Negative verb stem + なければなりません", "明日、早く起きなければなりません。", "I must wake up early tomorrow."),
  point("n5-tari-tari", "N5", "List activities", "～たり～たりします", "Give examples of activities", "Past plain verb + り, repeated, then します", "週末は本を読んだり、散歩したりします。", "On weekends I read and take walks."),
  point("n5-ni-iku", "N5", "Go to do", "～に行きます", "State the purpose of going somewhere", "Verb ます-stem + に行きます", "秋葉原へ買い物に行きます。", "I am going to Akihabara to shop."),
  point("n5-masenka", "N5", "Invite someone", "～ませんか", "Make a friendly invitation", "Polite negative question form", "一緒に昼ご飯を食べませんか。", "Would you like to eat lunch together?"),
  point("n4-nagara", "N4", "While doing", "～ながら", "Describe two simultaneous actions", "Verb ます-stem + ながら", "音楽を聞きながら勉強します。", "I study while listening to music."),
  point("n4-sou", "N4", "Looks like", "～そうです", "Describe how something appears", "Adjective stem or verb ます-stem + そうです", "このケーキはおいしそうです。", "This cake looks delicious."),
  point("n4-you-ni-naru", "N4", "Come to be able", "～ようになります", "Describe a gradual change in ability or habit", "Dictionary or potential form + ようになります", "日本語が少し話せるようになりました。", "I have become able to speak a little Japanese."),
  point("n4-koto-ni-suru", "N4", "Decide to", "～ことにします", "State a decision", "Dictionary-form verb + ことにします", "毎朝、漢字を勉強することにします。", "I have decided to study kanji every morning."),
  point("n4-kamoshirenai", "N4", "Might", "～かもしれません", "Express uncertainty", "Plain-form clause + かもしれません", "明日は雨かもしれません。", "It might rain tomorrow."),
  point("n4-node", "N4", "Because", "～ので", "Give a softer reason", "Plain clause + ので", "電車が遅れたので、遅刻しました。", "Because the train was delayed, I was late."),
  point("n4-tara", "N4", "If / when", "～たら", "Describe a condition", "Plain past form + ら", "日本に行ったら、温泉に入りたいです。", "If I go to Japan, I want to visit a hot spring."),
  point("n4-shi", "N4", "Several reasons", "～し", "Give more than one supporting reason", "Plain clause + し", "この町は静かだし、便利です。", "This town is quiet and convenient."),
  point("n4-te-miru", "N4", "Try doing", "～てみます", "Say you will try something", "Verb て-form + みます", "この料理を食べてみます。", "I will try this dish."),
  point("n4-you-to-omou", "N4", "Thinking of doing", "～ようと思います", "Express a considered intention", "Volitional verb + と思います", "来年、日本へ行こうと思います。", "I am thinking of going to Japan next year."),
];

export const grammarById = new Map(grammarCatalog.map((item) => [item.id, item]));

export const topicOptions = [
  "Everyday life", "Travel", "Food", "Work", "Study", "Pets", "Technology",
  "Shopping", "Transport", "Weather", "Hobbies", "Meeting people",
];
