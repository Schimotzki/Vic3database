import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_GAME_PATH = "D:\\SteamLibrary\\steamapps\\common\\Victoria 3";
const DEFAULT_OUT_DIR = "output/culture-names";

const NAME_POOL_KEYS = [
  "male_common_first_names",
  "female_common_first_names",
  "male_noble_first_names",
  "female_noble_first_names",
  "male_regal_first_names",
  "female_regal_first_names",
  "common_last_names",
  "female_common_last_names",
  "noble_last_names",
  "female_noble_last_names",
  "regal_last_names",
  "female_regal_last_names",
];

const POOL_LABELS_ZH = {
  male_common_first_names: "男性常用名",
  female_common_first_names: "女性常用名",
  male_noble_first_names: "男性贵族名",
  female_noble_first_names: "女性贵族名",
  male_regal_first_names: "男性王室名",
  female_regal_first_names: "女性王室名",
  common_last_names: "常用姓氏",
  female_common_last_names: "女性常用姓氏",
  noble_last_names: "贵族姓氏",
  female_noble_last_names: "女性贵族姓氏",
  regal_last_names: "王室姓氏",
  female_regal_last_names: "女性王室姓氏",
};

const OFFICIAL_LOCALES = [
  "simp_chinese",
  "english",
  "french",
  "german",
  "spanish",
  "braz_por",
  "russian",
  "polish",
  "japanese",
  "korean",
  "turkish",
];

const OFFICIAL_NON_LATIN_CULTURES = {
  han: { locale: "simp_chinese", script_zh: "汉字（简体中文官方）", script_en: "Hanzi (Official Chinese)", label_zh: "汉语官方汉字", label_en: "Chinese (Official)" },
  yue: { locale: "simp_chinese", script_zh: "汉字（简体中文官方）", script_en: "Hanzi (Official Chinese)", label_zh: "汉语官方汉字", label_en: "Chinese (Official)" },
  hakka: { locale: "simp_chinese", script_zh: "汉字（简体中文官方）", script_en: "Hanzi (Official Chinese)", label_zh: "汉语官方汉字", label_en: "Chinese (Official)" },
  min: { locale: "simp_chinese", script_zh: "汉字（简体中文官方）", script_en: "Hanzi (Official Chinese)", label_zh: "汉语官方汉字", label_en: "Chinese (Official)" },
  japanese: { locale: "japanese", script_zh: "日文汉字与假名", script_en: "Japanese Kanji & Kana", label_zh: "日语官方拼写", label_en: "Japanese (Official)" },
  korean: { locale: "korean", script_zh: "韩文谚文", script_en: "Korean Hangul", label_zh: "韩语官方谚文", label_en: "Korean (Official)" },
  russian: { locale: "russian", script_zh: "西里尔字母（俄语）", script_en: "Cyrillic (Russian)", label_zh: "俄语官方西里尔", label_en: "Russian (Official)" },
};

const OFFICIAL_LATIN_CULTURE_OVERRIDES = {
  north_german: { locale: "german", script_zh: "拉丁字母（德语）", script_en: "Latin (German)", label_zh: "德语官方拼写", label_en: "German (Official)" },
  south_german: { locale: "german", script_zh: "拉丁字母（德语）", script_en: "Latin (German)", label_zh: "德语官方拼写", label_en: "German (Official)" },
  alemannic: { locale: "german", script_zh: "拉丁字母（德语）", script_en: "Latin (German)", label_zh: "德语官方拼写", label_en: "German (Official)" },
  east_german: { locale: "german", script_zh: "拉丁字母（德语）", script_en: "Latin (German)", label_zh: "德语官方拼写", label_en: "German (Official)" },
  french: { locale: "french", script_zh: "拉丁字母（法语）", script_en: "Latin (French)", label_zh: "法语官方拼写", label_en: "French (Official)" },
  wallonian: { locale: "french", script_zh: "拉丁字母（法语）", script_en: "Latin (French)", label_zh: "法语官方拼写", label_en: "French (Official)" },
  franco_canadian: { locale: "french", script_zh: "拉丁字母（法语）", script_en: "Latin (French)", label_zh: "法语官方拼写", label_en: "French (Official)" },
  cajun: { locale: "french", script_zh: "拉丁字母（法语）", script_en: "Latin (French)", label_zh: "法语官方拼写", label_en: "French (Official)" },
  portuguese: { locale: "braz_por", script_zh: "拉丁字母（葡萄牙语）", script_en: "Latin (Portuguese)", label_zh: "葡语官方拼写", label_en: "Portuguese (Official)" },
  brazilian: { locale: "braz_por", script_zh: "拉丁字母（葡萄牙语）", script_en: "Latin (Portuguese)", label_zh: "葡语官方拼写", label_en: "Portuguese (Official)" },
  sulista: { locale: "braz_por", script_zh: "拉丁字母（葡萄牙语）", script_en: "Latin (Portuguese)", label_zh: "葡语官方拼写", label_en: "Portuguese (Official)" },
  nordestino: { locale: "braz_por", script_zh: "拉丁字母（葡萄牙语）", script_en: "Latin (Portuguese)", label_zh: "葡语官方拼写", label_en: "Portuguese (Official)" },
  amazonic: { locale: "braz_por", script_zh: "拉丁字母（葡萄牙语）", script_en: "Latin (Portuguese)", label_zh: "葡语官方拼写", label_en: "Portuguese (Official)" },
  paulista: { locale: "braz_por", script_zh: "拉丁字母（葡萄牙语）", script_en: "Latin (Portuguese)", label_zh: "葡语官方拼写", label_en: "Portuguese (Official)" },
  afro_brazilian: { locale: "braz_por", script_zh: "拉丁字母（葡萄牙语）", script_en: "Latin (Portuguese)", label_zh: "葡语官方拼写", label_en: "Portuguese (Official)" },
  polish: { locale: "polish", script_zh: "拉丁字母（波兰语）", script_en: "Latin (Polish)", label_zh: "波兰语官方拼写", label_en: "Polish (Official)" },
  turkish: { locale: "turkish", script_zh: "拉丁字母（土耳其语）", script_en: "Latin (Turkish)", label_zh: "土耳其语官方拼写", label_en: "Turkish (Official)" },
};

const ROMANIZED_ONLY_SCRIPTS = {
  // 西里尔字母（未内置对应官方本地化）
  ukrainian: { script_zh: "西里尔字母（乌克兰语）", script_en: "Cyrillic (Ukrainian)" },
  byelorussian: { script_zh: "西里尔字母（白俄罗斯语）", script_en: "Cyrillic (Belarusian)" },
  serb: { script_zh: "西里尔/拉丁字母（塞尔维亚语）", script_en: "Cyrillic / Latin (Serbian)" },
  bulgarian: { script_zh: "西里尔字母（保加利亚语）", script_en: "Cyrillic (Bulgarian)" },
  ossetian: { script_zh: "西里尔字母（奥塞梯语）", script_en: "Cyrillic (Ossetian)" },
  abkhazian: { script_zh: "西里尔字母（阿布哈兹语）", script_en: "Cyrillic (Abkhaz)" },
  chechen: { script_zh: "西里尔/阿拉伯字母（车臣语）", script_en: "Cyrillic / Arabic (Chechen)" },
  circassian: { script_zh: "西里尔/阿拉伯字母（切尔克斯语）", script_en: "Cyrillic / Arabic (Circassian)" },
  dagestani: { script_zh: "西里尔/阿拉伯字母（达吉斯坦诸语）", script_en: "Cyrillic / Arabic (Dagestani)" },
  yakut: { script_zh: "西里尔字母（雅库特语）", script_en: "Cyrillic (Yakut)" },
  tuvan: { script_zh: "西里尔字母（图瓦语）", script_en: "Cyrillic (Tuvan)" },
  mordvin: { script_zh: "西里尔字母（莫尔多瓦语）", script_en: "Cyrillic (Mordvin)" },
  mari: { script_zh: "西里尔字母（马里语）", script_en: "Cyrillic (Mari)" },
  udmurt: { script_zh: "西里尔字母（乌德穆尔特语）", script_en: "Cyrillic (Udmurt)" },
  ugrian: { script_zh: "西里尔字母（鄂毕乌戈尔语）", script_en: "Cyrillic (Ob-Ugric)" },
  evenki: { script_zh: "西里尔字母（鄂温克语）", script_en: "Cyrillic (Evenki)" },
  chukchi: { script_zh: "西里尔字母（楚科奇语）", script_en: "Cyrillic (Chukchi)" },
  chuvash: { script_zh: "西里尔字母（楚瓦什语）", script_en: "Cyrillic (Chuvash)" },
  // 传统蒙古文 / 西里尔
  mongol: { script_zh: "传统蒙古文 / 西里尔字母", script_en: "Mongolian / Cyrillic" },
  kalmyk: { script_zh: "托忒蒙古文 / 西里尔字母", script_en: "Todo / Cyrillic (Kalmyk)" },
  buryat: { script_zh: "传统蒙古文 / 西里尔字母", script_en: "Mongolian / Cyrillic (Buryat)" },
  // 希腊、希伯来、高加索、叙利亚
  greek: { script_zh: "希腊字母", script_en: "Greek alphabet" },
  ashkenazi: { script_zh: "希伯来字母（意第绪语）", script_en: "Hebrew script (Yiddish)" },
  sephardic: { script_zh: "希伯来/拉丁字母（拉迪诺语）", script_en: "Hebrew / Latin (Ladino)" },
  georgian: { script_zh: "格鲁吉亚字母", script_en: "Georgian script" },
  armenian: { script_zh: "亚美尼亚字母", script_en: "Armenian script" },
  assyrian: { script_zh: "叙利亚字母", script_en: "Syriac script" },
  // 阿拉伯-波斯-突厥字母系
  maghrebi: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  misri: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  mashriqi: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  bedouin: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  yemenite: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  sudanese: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  haratin: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  bidan: { script_zh: "阿拉伯字母", script_en: "Arabic script" },
  berber: { script_zh: "提非纳/阿拉伯字母", script_en: "Tifinagh / Arabic script" },
  tuareg: { script_zh: "提非纳字母", script_en: "Tifinagh script" },
  fur: { script_zh: "阿拉伯/拉丁字母（富尔语）", script_en: "Arabic / Latin (Fur)" },
  beja: { script_zh: "阿拉伯/拉丁字母（贝扎语）", script_en: "Arabic / Latin (Beja)" },
  persian: { script_zh: "波斯-阿拉伯字母", script_en: "Perso-Arabic script" },
  tajik: { script_zh: "波斯-阿拉伯 / 西里尔字母", script_en: "Perso-Arabic / Cyrillic (Tajik)" },
  hazara: { script_zh: "波斯-阿拉伯字母", script_en: "Perso-Arabic script" },
  mazanderani: { script_zh: "波斯-阿拉伯字母", script_en: "Perso-Arabic script" },
  luri: { script_zh: "波斯-阿拉伯字母", script_en: "Perso-Arabic script" },
  kurdish: { script_zh: "阿拉伯/拉丁字母（库尔德语）", script_en: "Arabic / Latin (Kurdish)" },
  pashtun: { script_zh: "波斯-阿拉伯字母（普什图语）", script_en: "Perso-Arabic (Pashto)" },
  baluchi: { script_zh: "波斯-阿拉伯字母（俾路支语）", script_en: "Perso-Arabic (Balochi)" },
  pathan: { script_zh: "波斯-阿拉伯字母（乌尔都/普什图系）", script_en: "Perso-Arabic (Urdu / Pashto)" },
  kho: { script_zh: "波斯-阿拉伯字母（科瓦尔语）", script_en: "Perso-Arabic (Khowar)" },
  azerbaijani: { script_zh: "波斯-阿拉伯 / 西里尔 / 拉丁字母", script_en: "Perso-Arabic / Cyrillic / Latin" },
  turkmen: { script_zh: "波斯-阿拉伯 / 西里尔 / 拉丁字母", script_en: "Perso-Arabic / Cyrillic / Latin" },
  uzbek: { script_zh: "察合台阿拉伯 / 西里尔 / 拉丁字母", script_en: "Arabic / Cyrillic / Latin (Uzbek)" },
  kazak: { script_zh: "阿拉伯 / 西里尔字母（哈萨克语）", script_en: "Arabic / Cyrillic (Kazakh)" },
  kirgiz: { script_zh: "阿拉伯 / 西里尔字母（柯尔克孜语）", script_en: "Arabic / Cyrillic (Kyrgyz)" },
  uighur: { script_zh: "察合台阿拉伯字母（维吾尔语）", script_en: "Arabic script (Uyghur)" },
  tatar: { script_zh: "阿拉伯 / 西里尔字母（鞑靼语）", script_en: "Arabic / Cyrillic (Tatar)" },
  crimean_tatar: { script_zh: "阿拉伯 / 西里尔 / 拉丁字母", script_en: "Arabic / Cyrillic / Latin" },
  bashkir: { script_zh: "阿拉伯 / 西里尔字母（巴什基尔语）", script_en: "Arabic / Cyrillic (Bashkir)" },
  caucasian_turk: { script_zh: "阿拉伯 / 西里尔字母（高加索突厥语）", script_en: "Arabic / Cyrillic (Caucasian Turkic)" },
  // 南亚婆罗米/波斯-阿拉伯文字系
  hindustani: { script_zh: "天城文 / 波斯-阿拉伯字母", script_en: "Devanagari / Perso-Arabic" },
  avadhi: { script_zh: "天城文（阿瓦德语）", script_en: "Devanagari (Awadhi)" },
  bihari: { script_zh: "天城文 / 凯提文", script_en: "Devanagari / Kaithi" },
  bundeli: { script_zh: "天城文（本德尔语）", script_en: "Devanagari (Bundeli)" },
  bageli: { script_zh: "天城文（巴格海尔语）", script_en: "Devanagari (Bagheli)" },
  chhattisgarhi: { script_zh: "天城文（恰蒂斯加尔语）", script_en: "Devanagari (Chhattisgarhi)" },
  deccani: { script_zh: "波斯-阿拉伯字母 / 天城文", script_en: "Perso-Arabic / Devanagari" },
  pahari: { script_zh: "天城文 / 塔克里文", script_en: "Devanagari / Takri" },
  nepali: { script_zh: "天城文（尼泊尔语）", script_en: "Devanagari (Nepali)" },
  marathi: { script_zh: "天城文（马拉地语）", script_en: "Devanagari (Marathi)" },
  rajput: { script_zh: "天城文 / 玛哈佳尼文", script_en: "Devanagari / Mahajani" },
  gondi: { script_zh: "天城文 / 贡德文", script_en: "Devanagari / Gondi" },
  kashmiri: { script_zh: "波斯-阿拉伯 / 萨拉达文", script_en: "Perso-Arabic / Sharada" },
  sindi: { script_zh: "波斯-阿拉伯 / 霍达瓦迪文", script_en: "Perso-Arabic / Khudabadi" },
  panjabi: { script_zh: "古尔穆基文 / 沙阿穆基文", script_en: "Gurmukhi / Shahmukhi" },
  gujarati: { script_zh: "古吉拉特文", script_en: "Gujarati script" },
  bengali: { script_zh: "孟加拉文", script_en: "Bengali script" },
  assamese: { script_zh: "孟加拉-阿萨姆文", script_en: "Bengali–Assamese script" },
  manipuri: { script_zh: "梅泰文 / 孟加拉文", script_en: "Meitei / Bengali script" },
  oriya: { script_zh: "奥里亚文", script_en: "Odia script" },
  sinhala: { script_zh: "僧伽罗文", script_en: "Sinhala script" },
  tamil: { script_zh: "泰米尔文", script_en: "Tamil script" },
  telegu: { script_zh: "泰卢固文", script_en: "Telugu script" },
  kannada: { script_zh: "卡纳达文", script_en: "Kannada script" },
  malayalam: { script_zh: "马拉雅拉姆文", script_en: "Malayalam script" },
  // 东南亚及东亚非拉丁文字
  thai: { script_zh: "泰文", script_en: "Thai script" },
  lao: { script_zh: "老挝文", script_en: "Lao script" },
  shan: { script_zh: "掸文", script_en: "Shan script" },
  burmese: { script_zh: "缅甸文", script_en: "Burmese script" },
  karen: { script_zh: "缅甸文（克伦字母）", script_en: "Burmese / Karen script" },
  kachin: { script_zh: "景颇拉丁/缅甸文", script_en: "Jingpho / Burmese script" },
  mon: { script_zh: "孟文（缅文体）", script_en: "Mon script" },
  khmer: { script_zh: "高棉文", script_en: "Khmer script" },
  champa: { script_zh: "占婆文 / 阿拉伯字母", script_en: "Cham / Jawi script" },
  tibetan: { script_zh: "藏文", script_en: "Tibetan script" },
  manchu: { script_zh: "满文 / 汉字", script_en: "Manchu script / Hanzi" },
  yi: { script_zh: "彝文", script_en: "Yi script" },
  ryukyuan: { script_zh: "琉球传统汉字 / 假名", script_en: "Ryukyuan Kanji / Kana" },
  ainu: { script_zh: "假名 / 拉丁字母（阿伊努语）", script_en: "Kana / Latin (Ainu)" },
  miao: { script_zh: "老苗文 / 汉字", script_en: "Pollard / Latin / Hanzi" },
  zhuang: { script_zh: "方块壮字 / 拉丁壮文", script_en: "Sawndip / Latin Zhuang" },
  // 埃塞俄比亚吉兹字母
  amhara: { script_zh: "吉兹字母（阿姆哈拉语）", script_en: "Ge'ez script (Amharic)" },
  tigray: { script_zh: "吉兹字母（提格雷尼亚语）", script_en: "Ge'ez script (Tigrinya)" },
};

const args = parseArgs(process.argv.slice(2));
const gamePath = path.resolve(args["game-path"] || DEFAULT_GAME_PATH);
const gameDir = path.join(gamePath, "game");
const outDir = path.resolve(args.out || DEFAULT_OUT_DIR);
const writeMarkdown = Boolean(args.markdown);
const cultureFile = path.join(gameDir, "common", "cultures", "00_cultures.txt");
const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

assertDirectory(gameDir, "游戏目录");
assertFile(cultureFile, "文化定义文件");

const localizations = Object.fromEntries(
  OFFICIAL_LOCALES.map((locale) => [
    locale,
    loadLocalization(path.join(gameDir, "localization", locale), `names_l_${locale}.yml`),
  ])
);
const localizationZh = localizations.simp_chinese;
const localizationEn = localizations.english;

const historicalCharacters = loadHistoricalCharacters(gameDir, localizationZh, localizationEn, args["historical-report"]);
const cultures = collectCultures(cultureFile, gameDir, localizations, historicalCharacters);
const report = buildReport(gamePath, cultureFile, cultures, historicalCharacters);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "culture-names.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
if (writeMarkdown) {
  fs.writeFileSync(path.join(outDir, "culture-names.md"), buildMarkdown(report), "utf8");
}
console.log(JSON.stringify(report.stats));
console.log(`已写入：${outDir}`);

function resolveNativeMeta(cultureKey, languageKey) {
  if (OFFICIAL_NON_LATIN_CULTURES[cultureKey]) {
    const info = OFFICIAL_NON_LATIN_CULTURES[cultureKey];
    return {
      native_source: "official_non_latin",
      native_locale: info.locale,
      native_script_zh: info.script_zh,
      native_script_en: info.script_en,
      native_lang_label_zh: info.label_zh,
      native_lang_label_en: info.label_en,
    };
  }
  if (OFFICIAL_LATIN_CULTURE_OVERRIDES[cultureKey]) {
    const info = OFFICIAL_LATIN_CULTURE_OVERRIDES[cultureKey];
    return {
      native_source: "official_latin",
      native_locale: info.locale,
      native_script_zh: info.script_zh,
      native_script_en: info.script_en,
      native_lang_label_zh: info.label_zh,
      native_lang_label_en: info.label_en,
    };
  }
  if (languageKey === "language_hispanophone") {
    return {
      native_source: "official_latin",
      native_locale: "spanish",
      native_script_zh: "拉丁字母（西班牙语）",
      native_script_en: "Latin (Spanish)",
      native_lang_label_zh: "西语官方拼写",
      native_lang_label_en: "Spanish (Official)",
    };
  }
  if (languageKey === "language_anglophone") {
    return {
      native_source: "official_latin",
      native_locale: "english",
      native_script_zh: "拉丁字母（英语）",
      native_script_en: "Latin (English)",
      native_lang_label_zh: "英语官方拼写",
      native_lang_label_en: "English (Official)",
    };
  }
  if (ROMANIZED_ONLY_SCRIPTS[cultureKey]) {
    const info = ROMANIZED_ONLY_SCRIPTS[cultureKey];
    return {
      native_source: "romanized_only",
      native_locale: "",
      native_script_zh: info.script_zh,
      native_script_en: info.script_en,
      native_lang_label_zh: "仅官方拉丁转写",
      native_lang_label_en: "Romanized only (no native script loc)",
    };
  }
  return {
    native_source: "latin_from_en",
    native_locale: "english",
    native_script_zh: "拉丁字母",
    native_script_en: "Latin script",
    native_lang_label_zh: "官方拉丁拼写",
    native_lang_label_en: "Latin spelling (Official)",
  };
}

function buildReport(sourceGamePath, sourceFile, cultures, historicalCharacters) {
  let totalEntries = 0;
  let duplicateNameEntries = 0;
  let invalidNamePoolEntries = 0;
  let emptyNamePools = 0;
  let localizationMissingZh = 0;
  let localizationMissingEn = 0;
  const nativeSourceCounts = {
    official_non_latin: 0,
    official_latin: 0,
    latin_from_en: 0,
    romanized_only: 0,
  };
  let lastFirstCount = 0;
  let femaleLastNameCultureCount = 0;
  const allUniqueKeys = new Set();

  for (const culture of cultures) {
    nativeSourceCounts[culture.native_source] = (nativeSourceCounts[culture.native_source] || 0) + 1;
    if (culture.name_format === "last_first") lastFirstCount += 1;
    if (culture.has_female_last_names) femaleLastNameCultureCount += 1;
    for (const pool of Object.values(culture.name_pools)) {
      totalEntries += pool.count;
      duplicateNameEntries += pool.duplicate_count;
      invalidNamePoolEntries += pool.invalid_count;
      emptyNamePools += pool.count === 0 ? 1 : 0;
      for (const entry of pool.entries) {
        allUniqueKeys.add(entry.key);
        if (!entry.name_zh_found) localizationMissingZh += 1;
        if (!entry.name_en_found) localizationMissingEn += 1;
      }
    }
  }

  const historicalCharacterCultureKeys = new Set(
    historicalCharacters.map((character) => normalizeCultureKey(character.culture_key)).filter(Boolean)
  );
  const launcherSettingsPath = path.join(sourceGamePath, "launcher", "launcher-settings.json");
  let gameVersion = "";
  if (fs.existsSync(launcherSettingsPath)) {
    try {
      const settings = JSON.parse(readText(launcherSettingsPath));
      gameVersion = settings.rawVersion || settings.version || "";
    } catch {
      gameVersion = "";
    }
  }

  return {
    schema_version: 2,
    source_game_path: sourceGamePath,
    source_game_version: gameVersion,
    source_game_branch: fs.existsSync(path.join(sourceGamePath, "caligula_branch.txt"))
      ? readText(path.join(sourceGamePath, "caligula_branch.txt")).trim()
      : "",
    generated_at: new Date().toISOString(),
    scope: "common/cultures/00_cultures.txt 12 name pools, 11 official localizations, and historical character references by culture",
    source_files: [path.relative(path.join(sourceGamePath, "game"), sourceFile).replaceAll("\\", "/")],
    stats: {
      cultures: cultures.length,
      name_pool_entries: totalEntries,
      unique_name_keys: allUniqueKeys.size,
      empty_name_pools: emptyNamePools,
      duplicate_name_entries: duplicateNameEntries,
      invalid_name_pool_entries: invalidNamePoolEntries,
      last_first_cultures: lastFirstCount,
      female_last_name_cultures: femaleLastNameCultureCount,
      native_source_counts: nativeSourceCounts,
      localization_missing_zh: localizationMissingZh,
      localization_missing_en: localizationMissingEn,
      historical_character_templates: historicalCharacters.length,
      historical_characters_with_culture: historicalCharacters.filter((character) => Boolean(character.culture_key)).length,
      historical_characters_with_specific_culture: historicalCharacters.filter((character) => normalizeCultureKey(character.culture_key)).length,
      historical_characters_without_culture: historicalCharacters.filter((character) => !character.culture_key).length,
      historical_culture_keys_without_definition: [...historicalCharacterCultureKeys].filter((key) => !cultures.some((culture) => culture.key === key)).length,
      historical_culture_keys_with_primary_culture: historicalCharacters.filter((character) => character.culture_key === "primary_culture").length,
    },
    name_pool_fields: NAME_POOL_KEYS.map((key) => ({ key, name_zh: POOL_LABELS_ZH[key] })),
    cultures,
  };
}

function collectCultures(file, gameDir, localizations, historicalCharacters) {
  const source = readText(file);
  const relativeFile = path.relative(gameDir, file).replaceAll("\\", "/");
  const localizationZh = localizations.simp_chinese;
  const localizationEn = localizations.english;
  const charactersByCulture = new Map();

  for (const character of historicalCharacters) {
    const cultureKey = normalizeCultureKey(character.culture_key);
    if (!cultureKey) continue;
    const rows = charactersByCulture.get(cultureKey) || [];
    rows.push({
      key: character.key,
      name_zh: character.name_zh,
      name_en: character.name_en,
      culture_key_source: character.culture_key || "",
      culture_key: cultureKey,
      female: Boolean(character.female),
      character_role: character.character_role || "",
      character_role_name_zh: character.character_role_name_zh || "",
      in_starting_history: Boolean(character.in_starting_history),
      source_file: character.source_file || "",
    });
    charactersByCulture.set(cultureKey, rows);
  }

  return extractTopLevelBlocks(source).map((block) => {
    const languageKey = scalarValue(block.body, "language");
    const nativeMeta = resolveNativeMeta(block.key, languageKey);
    const nativeLoc = nativeMeta.native_locale ? localizations[nativeMeta.native_locale] : null;

    const namePools = Object.fromEntries(NAME_POOL_KEYS.map((key) => [
      key,
      buildNamePool(directItems(block.body, key), localizationZh, localizationEn, nativeLoc),
    ]));

    const cultureUniqueKeys = new Set();
    let totalCount = 0;
    let nonEmptyPoolCount = 0;
    for (const pool of Object.values(namePools)) {
      totalCount += pool.count;
      if (pool.count > 0) nonEmptyPoolCount += 1;
      for (const entry of pool.entries) cultureUniqueKeys.add(entry.key);
    }

    const hasFemaleLastNames = Boolean(
      namePools.female_common_last_names.count ||
      namePools.female_noble_last_names.count ||
      namePools.female_regal_last_names.count
    );

    const historical = (charactersByCulture.get(block.key) || []).sort((left, right) => left.key.localeCompare(right.key));
    const nameFormat = scalarValue(block.body, "name_format") === "last_first" ? "last_first" : "first_last";

    return {
      id: `culture:${block.key}`,
      key: block.key,
      name_zh: localizeName(block.key, localizationZh),
      name_en: localizeName(block.key, localizationEn),
      color_hex: parseColorHex(block.body),
      religion_key: scalarValue(block.body, "religion"),
      heritage_key: scalarValue(block.body, "heritage"),
      language_key: languageKey,
      traditions: directItems(block.body, "traditions"),
      graphics: scalarValue(block.body, "graphics"),
      name_format: nameFormat,
      ...nativeMeta,
      name_pools: namePools,
      name_entry_count: totalCount,
      unique_name_count: cultureUniqueKeys.size,
      non_empty_pool_count: nonEmptyPoolCount,
      has_female_last_names: hasFemaleLastNames,
      historical_characters: historical,
      source_file: relativeFile,
    };
  }).sort((left, right) => left.key.localeCompare(right.key));
}

function buildNamePool(keys, localizationZh, localizationEn, localizationNative) {
  const entries = keys.map((key) => ({
    key,
    name_zh: localizeName(key, localizationZh),
    name_en: localizeName(key, localizationEn),
    name_native: localizationNative ? (localizationNative.get(key) || "") : "",
    name_zh_found: localizationZh.has(key),
    name_en_found: localizationEn.has(key),
    name_native_found: localizationNative ? localizationNative.has(key) : false,
  }));
  const uniqueKeys = new Set(keys);
  return {
    count: entries.length,
    duplicate_count: entries.length - uniqueKeys.size,
    invalid_count: keys.filter((key) => !key || /[\s#{}]/.test(key)).length,
    entries,
  };
}

function parseColorHex(body) {
  const match = /(?:^|\n)\s*color\s*=\s*(rgb|hsv)?\s*\{([^}]*)\}/m.exec(body);
  if (!match) return "";
  const mode = (match[1] || "").toLowerCase();
  const nums = match[2].trim().split(/\s+/).map(Number).filter((n) => Number.isFinite(n));
  if (nums.length < 3) return "";
  let [a, b, c] = nums;
  if (mode === "hsv") {
    const h = ((a % 1) + 1) % 1;
    const s = Math.max(0, Math.min(1, b > 1 ? b / 100 : b));
    const v = Math.max(0, Math.min(1, c > 1 ? c / 100 : c));
    const [r, g, bl] = hsvToRgb(h, s, v);
    return toHex(r, g, bl);
  }
  const isFloat = mode !== "rgb" && a <= 1 && b <= 1 && c <= 1;
  if (isFloat) return toHex(Math.round(a * 255), Math.round(b * 255), Math.round(c * 255));
  return toHex(Math.round(a), Math.round(b), Math.round(c));
}

function hsvToRgb(h, s, v) {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r = 0; let g = 0; let b = 0;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function toHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function loadHistoricalCharacters(gameDir, localizationZh, localizationEn, reportArg) {
  const reportPath = path.resolve(reportArg || path.join(workspaceRoot, "output", "historical-characters", "historical-characters.json"));
  if (fs.existsSync(reportPath)) {
    const report = JSON.parse(readText(reportPath));
    if (Array.isArray(report.characters)) return report.characters;
  }
  const templateDir = path.join(gameDir, "common", "character_templates");
  if (!fs.statSync(templateDir, { throwIfNoEntry: false })?.isDirectory()) return [];
  const rows = [];
  for (const file of listFiles(templateDir, ".txt")) {
    for (const block of extractTopLevelBlocks(readText(file))) {
      if (!hasYesValue(block.body, "historical")) continue;
      const firstNameKey = scalarValue(block.body, "first_name");
      const lastNameKey = scalarValue(block.body, "last_name");
      const roleKey = scalarValue(block.body, "role");
      rows.push({
        key: block.key,
        name_zh: displayName(firstNameKey, lastNameKey, localizationZh),
        name_en: displayName(firstNameKey, lastNameKey, localizationEn),
        female: hasYesValue(block.body, "female"),
        character_role: roleKey,
        character_role_name_zh: localizeName(roleKey, localizationZh),
        culture_key: scalarValue(block.body, "culture"),
        in_starting_history: false,
        source_file: path.relative(gameDir, file).replaceAll("\\", "/"),
      });
    }
  }
  return rows.sort((left, right) => left.key.localeCompare(right.key));
}

function buildMarkdown(report) {
  const { stats } = report;
  const lines = [
    "# Victoria 3 文化姓名池",
    "",
    `- 游戏版本：\`${report.source_game_version || report.source_game_branch}\``,
    `- 生成时间：${report.generated_at}`,
    `- 文化数量：${stats.cultures}`,
    `- 姓名池条目：${stats.name_pool_entries}`,
    `- 唯一姓名键：${stats.unique_name_keys}`,
    `- 重复姓名条目：${stats.duplicate_name_entries}`,
    `- 无效姓名条目：${stats.invalid_name_pool_entries}`,
    `- 中文本地化缺失：${stats.localization_missing_zh}`,
    `- 英文本地化缺失：${stats.localization_missing_en}`,
    `- 史实角色模板：${stats.historical_character_templates}`,
    "",
    "## 文化索引",
    "",
    "| 文化 | 文化键 | 传承 | 语言 | 顺序 | 原文字来源 | 姓名条目 | 史实角色 |",
    "| --- | --- | --- | --- | --- | --- | ---: | ---: |",
  ];
  for (const culture of report.cultures) {
    lines.push(`| ${escapeCell(displayPair(culture.name_zh, culture.name_en))} | \`${culture.key}\` | \`${escapeCell(culture.heritage_key)}\` | \`${escapeCell(culture.language_key)}\` | ${culture.name_format} | ${escapeCell(culture.native_lang_label_zh)} | ${culture.name_entry_count} | ${culture.historical_characters.length} |`);
  }
  lines.push("", "## 文化姓名详情", "");
  for (const culture of report.cultures) {
    lines.push(`### ${escapeHeading(displayPair(culture.name_zh, culture.name_en))}（\`${culture.key}\`）`, "");
    lines.push(`宗教：\`${culture.religion_key || ""}\`；传承：\`${culture.heritage_key || ""}\`；语言：\`${culture.language_key || ""}\`；顺序：\`${culture.name_format}\`；原文字：${culture.native_script_zh}。`, "");
    for (const poolKey of NAME_POOL_KEYS) {
      const pool = culture.name_pools[poolKey];
      const names = pool.entries.map((entry) => {
        const parts = [displayPair(entry.name_zh, entry.name_en)];
        if (entry.name_native && entry.name_native !== entry.name_en && entry.name_native !== entry.name_zh) {
          parts.push(entry.name_native);
        }
        return `${parts.join(" / ")} (\`${entry.key}\`)`;
      }).join("、");
      lines.push(`- ${POOL_LABELS_ZH[poolKey]}（${pool.count}）：${escapeCell(names || "（空）")}`);
    }
    lines.push("", "史实角色：");
    if (!culture.historical_characters.length) lines.push("- 无");
    else for (const character of culture.historical_characters) {
      const role = character.character_role_name_zh || character.character_role || "未指定角色";
      lines.push(`- ${escapeCell(displayPair(character.name_zh, character.name_en))}（\`${character.key}\`，${escapeCell(role)}）`);
    }
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

function displayPair(zh, en) {
  if (!en || zh === en) return zh || en || "未本地化";
  return `${zh} / ${en}`;
}

function normalizeCultureKey(value) {
  if (!value || value === "primary_culture") return "";
  return value.startsWith("cu:") ? value.slice(3) : value;
}

function displayName(firstNameKey, lastNameKey, localization) {
  return [firstNameKey, lastNameKey].map((key) => localizeName(key, localization)).filter(Boolean).join(" ");
}

function localizeName(key, localization) {
  return key ? (localization.get(key) || key.replaceAll("_", " ")) : "";
}

function loadLocalization(directory, preferredFilename) {
  const localization = new Map();
  const files = listFiles(directory, ".yml");
  const sorted = files.sort((a, b) => {
    const aPref = path.basename(a) === preferredFilename ? 0 : 1;
    const bPref = path.basename(b) === preferredFilename ? 0 : 1;
    if (aPref !== bPref) return aPref - bPref;
    const aReplace = a.split(path.sep).includes("replace") ? 1 : 0;
    const bReplace = b.split(path.sep).includes("replace") ? 1 : 0;
    if (aReplace !== bReplace) return aReplace - bReplace;
    return a.localeCompare(b);
  });
  for (const file of sorted) {
    for (const line of readText(file).split(/\r?\n/)) {
      const match = line.match(/^\s*([^#\s:]+):(?:\d+)?\s*"((?:\\.|[^"\\])*)"/);
      if (match && !localization.has(match[1])) {
        localization.set(match[1], match[2].replace(/\\"/g, '"'));
      }
    }
  }
  return localization;
}

function extractTopLevelBlocks(source) {
  const blocks = [];
  let index = 0;
  let depth = 0;
  while (index < source.length) {
    if (source[index] === "#") { index = skipComment(source, index); continue; }
    if (source[index] === '"') { index = skipQuote(source, index); continue; }
    if (source[index] === "{") { depth += 1; index += 1; continue; }
    if (source[index] === "}") { depth = Math.max(0, depth - 1); index += 1; continue; }
    if (depth !== 0 || !isKeyStart(source[index])) { index += 1; continue; }
    const start = index;
    while (index < source.length && isKeyCharacter(source[index])) index += 1;
    const key = source.slice(start, index);
    const afterKey = skipWhitespaceAndComments(source, index);
    if (source[afterKey] !== "=") continue;
    const opening = skipWhitespaceAndComments(source, afterKey + 1);
    if (source[opening] !== "{") continue;
    const close = findMatchingBrace(source, opening);
    if (close < 0) throw new Error(`未闭合定义：${key}`);
    blocks.push({ key, body: source.slice(opening + 1, close) });
    index = close + 1;
  }
  return blocks;
}

function directItems(body, key) {
  const blocks = directBlocks(body, key);
  if (!blocks.length) return [];
  const items = [];
  for (const block of blocks) {
    let index = 0;
    while (index < block.length) {
      index = skipWhitespaceAndComments(block, index);
      if (index >= block.length) break;
      if (block[index] === '"') {
        const end = skipQuote(block, index);
        items.push(block.slice(index + 1, end - 1));
        index = end;
        continue;
      }
      const start = index;
      while (index < block.length && !/\s/.test(block[index]) && !["#", "{", "}"].includes(block[index])) index += 1;
      if (index > start) items.push(block.slice(start, index));
      else index += 1;
    }
  }
  return items;
}

function directBlocks(body, key) {
  const result = [];
  let index = 0;
  let depth = 0;
  while (index < body.length) {
    if (body[index] === "#") { index = skipComment(body, index); continue; }
    if (body[index] === '"') { index = skipQuote(body, index); continue; }
    if (body[index] === "{") { depth += 1; index += 1; continue; }
    if (body[index] === "}") { depth = Math.max(0, depth - 1); index += 1; continue; }
    if (depth !== 0 || !isKeyStart(body[index])) { index += 1; continue; }
    const start = index;
    while (index < body.length && isKeyCharacter(body[index])) index += 1;
    const currentKey = body.slice(start, index);
    const afterKey = skipWhitespaceAndComments(body, index);
    if (body[afterKey] !== "=") continue;
    const opening = skipWhitespaceAndComments(body, afterKey + 1);
    if (body[opening] !== "{") {
      index = opening;
      continue;
    }
    const close = findMatchingBrace(body, opening);
    if (close < 0) break;
    if (currentKey === key) {
      result.push(body.slice(opening + 1, close));
    }
    index = close + 1;
  }
  return result;
}

function scalarValue(body, key) {
  const match = new RegExp(`(?:^|\\n)\\s*${escapeRegExp(key)}\\s*=\\s*("[^"]+"|[^\\s#{}]+)`, "m").exec(body);
  return match ? match[1].replaceAll('"', "") : "";
}

function hasYesValue(body, key) {
  return new RegExp(`(?:^|\\n)\\s*${escapeRegExp(key)}\\s*=\\s*yes(?:\\s|#|$)`, "m").test(body);
}

function findMatchingBrace(source, start) {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === "#") { index = skipComment(source, index) - 1; continue; }
    if (source[index] === '"') { index = skipQuote(source, index) - 1; continue; }
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0) return index;
  }
  return -1;
}

function skipWhitespaceAndComments(source, start) {
  let index = start;
  while (index < source.length) {
    if (/\s/.test(source[index])) { index += 1; continue; }
    if (source[index] === "#") { index = skipComment(source, index); continue; }
    break;
  }
  return index;
}

function skipComment(source, start) {
  const end = source.indexOf("\n", start);
  return end < 0 ? source.length : end + 1;
}

function skipQuote(source, start) {
  for (let index = start + 1; index < source.length; index += 1) {
    if (source[index] === "\\") { index += 1; continue; }
    if (source[index] === '"') return index + 1;
  }
  return source.length;
}

function listFiles(directory, suffix) {
  const files = [];
  if (!fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) return files;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(target, suffix));
    else if (entry.isFile() && entry.name.endsWith(suffix)) files.push(target);
  }
  return files.sort();
}

function parseArgs(values) {
  const result = {};
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!value.startsWith("--")) continue;
    const key = value.slice(2);
    const next = values[index + 1];
    result[key] = next && !next.startsWith("--") ? (index += 1, next) : true;
  }
  return result;
}

function assertDirectory(directory, label) {
  if (!fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`找不到${label}：${directory}`);
}

function assertFile(file, label) {
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`找不到${label}：${file}`);
}

function isKeyStart(character) { return /[A-Za-z0-9_]/.test(character); }
function isKeyCharacter(character) { return /[A-Za-z0-9_.:-]/.test(character); }
function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function escapeCell(value) { return String(value || "未指定").replaceAll("|", "\\|").replaceAll("\n", " "); }
function escapeHeading(value) { return String(value || "未命名").replaceAll("#", "＃"); }
function readText(file) { return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""); }
