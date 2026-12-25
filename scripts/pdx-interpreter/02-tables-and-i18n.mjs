/*
 * Pdx Interpreter v3 — Module 02: Official Game Tables, i18n & Node Builders
 *
 * Authoritative constants derived from Victoria 3 / Victorian Century files and
 * shared bilingual / formatting / render-item helper functions.
 */

// User-approved wording for custom_tooltip texts (`{pill}` is replaced by the entity pill); anything else falls back
// to the official localization. Companies, journals and buildings are shown as pills, not plain text.
const PDX_CUSTOM_TOOLTIP_MAP = {
  is_meiji_japan: { zh: "已完成日志条目 {pill}", en: "Has completed the Journal Entry {pill}", pill: ["journal", "je_meiji_restoration"] },
  company_anglo_persian_oil_tt: { zh: "当前未成立 {pill}", en: "Does not have {pill} established", pill: ["company", "company_national_iranian_oil"] },
  company_national_iranian_oil_tt: { zh: "当前未成立 {pill}", en: "Does not have {pill} established", pill: ["company", "company_anglo_persian_oil"] },
  funded_frankensteins_work_tt: { zh: "已资助弗兰肯斯坦先生的研究", en: "Has funded Mr. Frankenstein's research" },
  has_at_least_5_levels_of_railway_tt: { zh: "拥有至少 5 级的 {pill}", en: "Has at least level 5 {pill}", pill: ["building", "building_railway"] },
};

// has_dlc_feature value -> site DLC key (icon in assets/dlc/, name from enum.companyDlc.<key>).
// Names are NOT invented here: they come from the game's own dlc_l_*.yml via the site locale (currently the English original).
const PDX_DLC_FEATURE_KEYS = {
  voice_of_the_people_preorder: "dlc003",
  voice_of_the_people_content: "dlc004",
  agitators: "dlc004",
  rp1_content: "dlc008",
  ep1_content: "dlc010",
  ep1_cosmetics: "dlc010",
  lobbies: "dlc010",
  foreign_investment: "dlc010",
  power_bloc_features: "dlc010",
  subject_and_bloc_actions: "dlc010",
  ip2_content: "dlc011",
  ip2_cosmetics: "dlc011",
  mp1_content: "dlc013",
  mp1_charter_companies: "dlc013",
  mp1_prestige_goods: "dlc013",
  mp1_treaties: "dlc013",
  ip3_content: "dlc014",
  ip3_cosmetics: "dlc014",
  ip4_content: "dlc016",
  ep2_content: "dlc018",
  ep2_cosmetics: "dlc018",
  ship_designer: "dlc018",
  regional_exile_pools: "dlc018",
  ip5_content: "dlc019",
  ip5_cosmetics: "dlc019",
};

const PDX_COUNTRY_TYPE_LABELS = {
  recognized: { zh: "已认可国家", en: "Recognized Country" },
  unrecognized: { zh: "未认可国家", en: "Unrecognized Country" },
  colonial: { zh: "殖民地政权", en: "Colonial Country" },
  company: { zh: "特许公司政权", en: "Company Country" },
  decentralized: { zh: "松散部族", en: "Decentralized Nation" },
};

// has_<x>_ideology / interest_group_has_<x>_ideology scripted triggers (ideology tendency groups).
const PDX_IDEOLOGY_TENDENCY = {
  conservative: { zh: "保守", en: "Conservative" },
  liberal: { zh: "自由", en: "Liberal" },
  progressive: { zh: "进步", en: "Progressive" },
  socialist: { zh: "社会主义", en: "Socialist" },
  reactionary: { zh: "反动", en: "Reactionary" },
  paternalist: { zh: "家长制", en: "Paternalist" },
  hierarchic: { zh: "等级制", en: "Hierarchic" },
  patriarchal: { zh: "父权制", en: "Patriarchal" },
  monarchist: { zh: "君主主义", en: "Monarchist" },
};

// Scope shells: key -> { scope after entering, zh/en label }.
// Official terms verified against localization/simp_chinese/*concepts*_l_simp_chinese.yml.
const PDX_SCOPE_LABELS = {
  leader: { scope: "character", zh: "领导人", en: "Leader" },
  ruler: { scope: "character", zh: "统治者", en: "Ruler" },
  heir: { scope: "character", zh: "继承人", en: "Heir" },
  culture: { scope: "culture", zh: "文化", en: "Culture" },
  religion: { scope: "religion", zh: "宗教", en: "Religion" },
  party: { scope: "party", zh: "所属政党", en: "Party" },
  interest_group: { scope: "ig", zh: "所属利益集团", en: "Interest group" },
  political_movement: { scope: "politicalMovement", zh: "政治运动", en: "Political movement" },
  top_overlord: { scope: "country", zh: "最高宗主国", en: "Top overlord" },
  overlord: { scope: "country", zh: "宗主国", en: "Overlord" },
  home_country: { scope: "country", zh: "母国", en: "Home country" },
  employer: { scope: "country", zh: "雇主国", en: "Employer" },
  initiator: { scope: "country", zh: "发起国", en: "Initiator" },
  capital: { scope: "state", zh: "首都", en: "Capital" },
  market_capital: { scope: "state", zh: "市场中心", en: "Market capital" },
  market: { scope: "market", zh: "所属市场", en: "Market" },
  state: { scope: "state", zh: "所在地区", en: "State" },
  workplace: { scope: "building", zh: "工作场所", en: "Workplace" },
  commander_military_formation: { scope: "militaryFormation", zh: "统帅的编队", en: "Commanded formation" },
  military_formation: { scope: "militaryFormation", zh: "所属编队", en: "Formation" },
  civil_war: { scope: "civilWar", zh: "内战", en: "Civil war" },
  diplomatic_play: { scope: "diplomaticPlay", zh: "外交博弈", en: "Diplomatic play" },
  company: { scope: "company", zh: "所属公司", en: "Company" },
  owning_company: { scope: "company", zh: "拥有公司", en: "Owning company" },
  power_bloc_leader: { scope: "foreignCountry", zh: "国家集团领袖国", en: "Power bloc leader" },
  imposer_of_law: { scope: "foreignCountry", zh: "强加法律的国家", en: "Law imposer" },
  imposed_law: { scope: "law", zh: "被强加的法律", en: "Imposed law" },
  home_state: { scope: "state", zh: "故乡地区", en: "Home state" },
  goods: { scope: "good", zh: "关联商品", en: "Associated good" },
  flagship: { scope: "military", zh: "旗舰", en: "Flagship" },
  civil_war_origin_country: { scope: "country", zh: "内战母国", en: "Civil war origin country" },
  country_definition: { scope: "country", zh: "建国定义", en: "Country definition" },
  target: { scope: "country", zh: "目标对象", en: "Target" },
  region: { scope: "strategicRegion", zh: "所属战略区域", en: "Strategic region" },
  most_desired_law: { scope: "law", zh: "最渴望的法律", en: "Most desired law" },
  power_bloc: { scope: "powerBloc", zh: "所属国家集团", en: "Power bloc" },
  commander: { scope: "character", zh: "指挥官", en: "Commander" },
  ideology: { scope: "ideology", zh: "意识形态", en: "Ideology" },
  executive: { scope: "character", zh: "公司总裁", en: "Company executive" },
  type: { scope: "type", zh: "类型", en: "Type" },
  interest_group_type: { scope: "ig", zh: "利益集团类型", en: "Interest group type" },
  currently_active_law_in_group: { scope: "law", zh: "同法律组现行法律", en: "Active law in group" },
  current_hq: { scope: "hq", zh: "当前司令部", en: "Current HQ" },
  home_hq: { scope: "hq", zh: "本土司令部", en: "Home HQ" },
  front: { scope: "front", zh: "所在战线", en: "Front" },
  attacker_warleader: { scope: "country", zh: "进攻方战争领袖", en: "Attacker war leader" },
  defender_warleader: { scope: "country", zh: "防守方战争领袖", en: "Defender war leader" },
  target_country: { scope: "country", zh: "目标国家", en: "Target country" },
  input_ship: { scope: "military", zh: "移交舰船", en: "Transferred ship" },
  PREV: { scope: "prev", zh: "上一作用域对象", en: "Previous scope" },
  prev: { scope: "prev", zh: "上一作用域对象", en: "Previous scope" },
  THIS: { scope: "this", zh: "当前对象", en: "Current scope" },
  this: { scope: "this", zh: "当前对象", en: "Current scope" },
  "root.religion": { scope: "religion", zh: "本国国教", en: "State religion" },
};

// Pair keys that can be merged into one pill flow when repeated inside OR / NOR.
// kind -> pill kind; any/none -> [zh lead, en lead]; zhAnyTail/zhNoneTail follow the pills.
const PDX_MERGE_RULES = {
  has_ideology: { kind: "ideology", any: ["意识形态为", "Ideology is one of"], none: ["意识形态不是", "Ideology is none of"] },
  is_interest_group_type: { kind: "interestGroup", any: ["利益集团为", "Interest group is one of"], none: ["利益集团不是", "Interest group is none of"] },
  is_building_type: { kind: "building", any: ["建筑为", "Building is one of"], none: ["建筑不是", "Building is none of"] },
  has_building: { kind: "building", any: ["建有", "Has one of"], none: ["未建有", "Has none of"] },
  state_region: { kind: "state", any: ["所属地域为", "State region is one of"], none: ["所属地域不是", "State region is none of"] },
  region: { kind: "strategicRegion", any: ["位于战略区域", "In strategic region"], none: ["不位于战略区域", "Not in strategic region"] },
  is_in_geographic_region: { kind: "geographicRegion", any: ["位于地理区域", "In geographic region"], none: ["不位于地理区域", "Not in geographic region"] },
  has_interest_marker_in_region: { kind: "strategicRegion", any: ["在", "Has an interest in"], none: ["不在", "Has no interest in"], zhAnyTail: "拥有利益", zhNoneTail: "拥有利益", sepZh: " 或 ", sepEn: " or " },
  has_law: { kind: "law", any: ["已颁布法律", "Has enacted one of"], none: ["未颁布法律", "Has enacted none of"] },
  has_law_or_variant: { kind: "law", any: ["已颁布法律", "Has enacted one of"], none: ["未颁布法律", "Has enacted none of"] },
  country_has_primary_culture: { kind: "culture", any: ["主流文化包含", "Primary culture is one of"], none: ["主流文化不含", "Primary culture is none of"] },
  has_technology_researched: { kind: "technology", any: ["已研究科技", "Has researched one of"], none: ["未研究科技", "Has researched none of"] },
  has_state_trait: { kind: "stateTrait", any: ["拥有地区特质", "Has state trait"], none: ["不拥有地区特质", "Has no state trait of"] },
  is_homeland: { kind: "culture", any: ["为本土地区的文化", "Is a homeland of"], none: ["不是本土地区的文化", "Is not a homeland of"] },
  has_discrimination_trait: { kind: "cultureTrait", any: ["具有文化特质", "Has cultural trait"], none: ["不具有文化特质", "Has no cultural trait of"] },
  has_modifier: { kind: "modifier", any: ["拥有修正", "Has modifier"], none: ["没有修正", "Has no modifier of"] },
  is_party_type: { kind: "party", any: ["政党为", "Party is one of"], none: ["政党不是", "Party is none of"] },
  has_company: { kind: "company", any: ["已拥有公司", "Has company"], none: ["未拥有公司", "Has no company of"] },
  has_amendment: { kind: "lawAmendment", any: ["包含修正案", "Has amendment"], none: ["不含修正案", "Does not have amendment"] },
  has_trait: { kind: "characterTrait", any: ["拥有角色特质", "Has character trait"], none: ["没有角色特质", "Has no character trait of"] },
  is_enacting_law: { kind: "law", any: ["正在颁布法律", "Is enacting one of"], none: ["未在颁布法律", "Is enacting none of"] },
  has_active_production_method: { kind: "productionMethod", any: ["启用生产方式", "Has active production method"], none: ["未启用生产方式", "Does not use production method"] },
  is_political_movement_type: { kind: "politicalMovement", any: ["政治运动类型为", "Political movement type is one of"], none: ["政治运动类型不是", "Political movement type is none of"] },
  is_pop_type: { kind: "popType", any: ["人群职业为", "Pop profession is one of"], none: ["人群职业不是", "Pop profession is none of"] },
  has_mobilization_option: { kind: "military", any: ["已启用动员选项", "Has mobilization option"], none: ["未启用动员选项", "Does not have mobilization option"] },
  is_political_lobby_type: { kind: "politicalLobby", any: ["政治游说团类型为", "Political lobby type is one of"], none: ["政治游说团类型不是", "Political lobby type is none of"] },
  can_research: { kind: "technology", any: ["当前可研究科技", "Can currently research one of"], none: ["当前不可研究科技", "Cannot currently research any of"] },
  is_doing_piracy_in_region: { kind: "strategicRegion", any: ["正在", "Conducting piracy in one of"], none: ["未在", "Not conducting piracy in"], zhAnyTail: "海域执行私掠行动", zhNoneTail: "海域执行私掠行动", sepZh: " 或 ", sepEn: " or " },
};

// kind -> color index (docs/DESIGN_LANGUAGE.md §4)
const PDX_KIND_COLOR = {
  country: 1,
  state: 2, strategicRegion: 2, geographicRegion: 2, stateTrait: 2,
  building: 3, buildingGroup: 3, productionMethod: 3, good: 3, company: 3,
  law: 4, lawAmendment: 4, institution: 4, decree: 4,
  interestGroup: 5, igTrait: 5, party: 5, politicalMovement: 5,
  powerBloc: 6, treaty: 6, article: 6, diplomaticAction: 6, subjectType: 6, politicalLobby: 6,
  technology: 7,
  military: 8, warGoal: 8,
  ideology: 9, character: 9, characterTrait: 9,
  culture: 10, cultureTrait: 10, religion: 10, popType: 10, namePool: 10,
  journal: 11, modifier: 11, dlc: 11, event: 11, decision: 11, achievement: 11,
};

// Official acceptance status tiers (common/acceptance_statuses + script_values/event_values.txt)
const PDX_ACCEPTANCE_STATUS = {
  acceptance_status_1: { score: 0, zh: "暴力对抗", en: "Violent Hostility" },
  acceptance_status_2: { score: 20, zh: "文化抹除", en: "Cultural Erasure" },
  acceptance_status_3: { score: 40, zh: "公开歧视", en: "Open Prejudice" },
  acceptance_status_4: { score: 60, zh: "二等公民", en: "Second-class Citizen" },
  acceptance_status_5: { score: 80, zh: "完全接纳", en: "Full Acceptance" },
};

// Official diplomatic relations thresholds (common/defines/00_defines.txt + diplomacy_l_*.yml)
const PDX_RELATIONS_THRESHOLD = {
  friendly: { score: 80, zh: "亲密", en: "Friendly" },
  amicable: { score: 50, zh: "友善", en: "Amicable" },
  cordial: { score: 20, zh: "善意", en: "Cordial" },
  neutral: { score: 0, zh: "中立", en: "Neutral" },
  poor: { score: -20, zh: "较差", en: "Poor" },
  cold: { score: -50, zh: "冷漠", en: "Cold" },
  hostile: { score: -80, zh: "敌意", en: "Hostile" },
};

// Official law stances (interfaces_l_*.yml + concepts_l_*.yml)
const PDX_LAW_STANCE_LABELS = {
  strongly_approve: { zh: "坚决支持", en: "Strongly Endorse" },
  approve: { zh: "支持", en: "Endorse" },
  neutral: { zh: "中立", en: "Neutral" },
  disapprove: { zh: "反对", en: "Oppose" },
  strongly_disapprove: { zh: "坚决反对", en: "Strongly Oppose" },
};

// Official country ranks (concepts_l_*.yml)
const PDX_COUNTRY_RANK_LABELS = {
  great_power: { zh: "列强", en: "Great Power" },
  major_power: { zh: "主要政权", en: "Major Power" },
  minor_power: { zh: "次要政权", en: "Minor Power" },
  insignificant_power: { zh: "弱小政权", en: "Insignificant Power" },
  unrecognized_major_power: { zh: "未受认可的主要政权", en: "Unrecognized Major Power" },
  unrecognized_regional_power: { zh: "未受认可的区域政权", en: "Unrecognized Regional Power" },
  unrecognized_power: { zh: "未受认可国家", en: "Unrecognized Power" },
  decentralized_power: { zh: "松散部族", en: "Decentralized Nation" },
};

// Official country formation tiers (country_tier_l_simp_chinese.yml / english)
const PDX_COUNTRY_TIER_LABELS = {
  city_state: { zh: "城邦", en: "City-State" },
  principality: { zh: "公国", en: "Principality" },
  grand_principality: { zh: "大公国", en: "Grand Principality" },
  kingdom: { zh: "王国", en: "Kingdom" },
  empire: { zh: "帝国", en: "Empire" },
  hegemony: { zh: "霸权", en: "Hegemony" },
};

// Official engine `define:Namespace|KEY` constants referenced across vanilla & VC scripts (verified against game/common/defines/)
const PDX_DEFINES_MAP = {
  "NCharacters|ADULT_AGE": { val: "16", zh: "16（成年年龄）", en: "16 (Adult age)" },
  "NCharacters|OLD_AGE": { val: "60", zh: "60（高龄阈值）", en: "60 (Old age)" },
  "NCharacters|LOYALTY_UNCERTAIN_THRESHOLD": { val: "25", zh: "25（忠诚动摇阈值）", en: "25 (Uncertain loyalty)" },
  "NCharacters|LOYALTY_NEUTRAL_THRESHOLD": { val: "50", zh: "50（忠诚中立阈值）", en: "50 (Neutral loyalty)" },
  "NCharacters|LOYALTY_RELIABLE_THRESHOLD": { val: "75", zh: "75（可靠忠诚阈值）", en: "75 (Reliable loyalty)" },
  "NCharacters|POPULARITY_LIKED_THRESHOLD": { val: "25", zh: "25（受爱戴人气阈值）", en: "25 (Liked popularity)" },
  "NCharacters|PROMINENCE_NOTEWORTHY_THRESHOLD": { val: "10", zh: "10（知名地位阈值）", en: "10 (Noteworthy prominence)" },
  "NCharacters|PROMINENCE_IMPORTANT_THRESHOLD": { val: "50", zh: "50（重要地位阈值）", en: "50 (Important prominence)" },
  "NPortrait|GRACEFUL_AGING_START": { val: "25", zh: "25（成年青年年龄阈值）", en: "25 (Graceful aging start)" },
  "NDiplomacy|INFAMY_THRESHOLD_PARIAH": { val: "100", zh: "100（国际弃儿恶名阈值）", en: "100 (Pariah infamy threshold)" },
  "NPowerBlocs|COHESION_TARGET_MAX": { val: "100", zh: "100（凝聚力上限）", en: "100 (Maximum cohesion)" },
  "NDiplomacy|RELATIONS_THRESHOLD_HOSTILE": { val: "-80", zh: "-80（敌意关系阈值）", en: "-80 (Hostile threshold)" },
  "NDiplomacy|RELATIONS_THRESHOLD_COLD": { val: "-50", zh: "-50（冷漠关系阈值）", en: "-50 (Cold threshold)" },
  "NDiplomacy|RELATIONS_THRESHOLD_POOR": { val: "-20", zh: "-20（较差关系阈值）", en: "-20 (Poor threshold)" },
  "NDiplomacy|RELATIONS_THRESHOLD_CORDIAL": { val: "20", zh: "20（善意关系阈值）", en: "20 (Cordial threshold)" },
  "NDiplomacy|RELATIONS_THRESHOLD_AMICABLE": { val: "50", zh: "50（友善关系阈值）", en: "50 (Amicable threshold)" },
  "NDiplomacy|RELATIONS_THRESHOLD_FRIENDLY": { val: "80", zh: "80（亲密关系阈值）", en: "80 (Friendly threshold)" },
  "NDiplomacy|WAR_GOAL_INFAMY_LOW_LIBERTY_DESIRE_THRESHOLD": { val: "25", zh: "25（低独立倾向恶名阈值）", en: "25 (Low liberty desire threshold)" },
  "NPolitics|APPROVAL_THRESHOLD_ANGRY": { val: "-10", zh: "-10（愤怒赞同度阈值）", en: "-10 (Angry approval)" },
  "NPolitics|APPROVAL_THRESHOLD_UNHAPPY": { val: "-5", zh: "-5（不满赞同度阈值）", en: "-5 (Unhappy approval)" },
  "NPolitics|APPROVAL_THRESHOLD_HAPPY": { val: "5", zh: "+5（满意赞同度阈值）", en: "+5 (Happy approval)" },
  "NPolitics|APPROVAL_THRESHOLD_LOYAL": { val: "10", zh: "+10（忠心赞同度阈值）", en: "+10 (Loyal approval)" },
  "NPolitics|IG_BOLSTER_COST": { val: "200", zh: "200（扶植权威花费）", en: "200 (Bolster authority cost)" },
  "NPolitics|IG_SUPPRESSION_COST": { val: "200", zh: "200（打压权威花费）", en: "200 (Suppression authority cost)" },
  "NPolitics|MARGINAL_IG_THRESHOLD": { val: "0.05", pct: "5%", zh: "5%（边缘集团势力阈值）", en: "5% (Marginal clout threshold)" },
  "NPolitics|SUPPORT_RELEVANT_THRESHOLD": { val: "0.05", pct: "5%", zh: "5%（运动有效支持度阈值）", en: "5% (Relevant support threshold)" },
  "NPolitics|RADICALISM_AGITATING_THRESHOLD": { val: "0.25", pct: "25%", zh: "25%（煽动活跃度阈值）", en: "25% (Agitating activism threshold)" },
  "NPolitics|RADICALISM_PROTESTING_THRESHOLD": { val: "0.50", pct: "50%", zh: "50%（抗议活跃度阈值）", en: "50% (Protesting activism threshold)" },
  "NPolitics|RADICALISM_MILITANT_THRESHOLD": { val: "0.75", pct: "75%", zh: "75%（激进武装活跃度阈值）", en: "75% (Militant activism threshold)" },
  "NPolitics|MIN_RADICALISM_FOR_CIVIL_WAR_PROGRESSION": { val: "0.75", pct: "75%", zh: "75%（引发内战活跃度阈值）", en: "75% (Civil war activism threshold)" },
};

// Official character roles (concepts_l_simp_chinese.yml & character_role_titles_l_simp_chinese.yml)
const PDX_CHARACTER_ROLE_LABELS = {
  general: { zh: "陆军将领", en: "General" },
  admiral: { zh: "海军将领", en: "Admiral" },
  politician: { zh: "政治家", en: "Politician" },
  agitator: { zh: "鼓动者", en: "Agitator" },
  ruler: { zh: "统治者", en: "Ruler" },
  heir: { zh: "继任者", en: "Heir" },
  executive: { zh: "执行官", en: "Executive" },
  ig_leader: { zh: "领袖", en: "Leader" },
  leader: { zh: "领袖", en: "Leader" },
  magnate: { zh: "权贵", en: "Magnate" },
  favorite: { zh: "宠臣", en: "Favourite" },
  notable: { zh: "重要角色", en: "Notable" },
  emperor_of_japan: { zh: "天皇", en: "Emperor" },
  other: { zh: "其他", en: "Other" },
};

// Official AI diplomatic attitudes (ai_strategies_l_simp_chinese.yml / english)
const PDX_AI_ATTITUDE_LABELS = {
  human: { zh: "人类", en: "Human" },
  disinterested: { zh: "不感兴趣", en: "Disinterested" },
  cautious: { zh: "谨慎", en: "Cautious" },
  cooperative: { zh: "合作", en: "Cooperative" },
  conciliatory: { zh: "和解", en: "Conciliatory" },
  genial: { zh: "和善", en: "Genial" },
  loyal: { zh: "忠心", en: "Loyal" },
  protective: { zh: "保护", en: "Protective" },
  wary: { zh: "警惕", en: "Wary" },
  antagonistic: { zh: "敌视", en: "Antagonistic" },
  belligerent: { zh: "好战", en: "Belligerent" },
  domineering: { zh: "专横", en: "Domineering" },
  rebellious: { zh: "叛逆", en: "Rebellious" },
  defiant: { zh: "抗拒", en: "Defiant" },
  aloof: { zh: "冷淡", en: "Aloof" },
};

// Official AI secret diplomatic goals (ai_strategies_l_simp_chinese.yml / english)
const PDX_AI_SECRET_GOAL_LABELS = {
  befriend: { zh: "结交", en: "Befriend" },
  reconcile: { zh: "和解", en: "Reconcile" },
  protect: { zh: "保护", en: "Protect" },
  dominate: { zh: "支配", en: "Dominate" },
  antagonize: { zh: "对抗", en: "Antagonize" },
  conquer: { zh: "征服", en: "Conquer" },
  none: { zh: "中立", en: "Neutral" },
  defy: { zh: "挑衅", en: "Defy" },
  comply: { zh: "服从", en: "Comply" },
};

// Official religious acceptance script_values (common/script_values/event_values.txt:169-173)
const PDX_RELIGIOUS_ACCEPTANCE_MAP = {
  religious_acceptance_very_low: { score: 0, zh: "0（极低）", en: "0 (Very Low)" },
  religious_acceptance_low: { score: 10, zh: "10（低）", en: "10 (Low)" },
  religious_acceptance_medium: { score: 15, zh: "15（中等）", en: "15 (Medium)" },
  religious_acceptance_high: { score: 20, zh: "20（高）", en: "20 (High)" },
  religious_acceptance_very_high: { score: 25, zh: "25（极高）", en: "25 (Very High)" },
};

// Official IG approval named thresholds (common/defines/00_defines.txt:162-165)
const PDX_IG_APPROVAL_THRESHOLDS = {
  angry: { zh: "-10（愤怒）", en: "-10 (Angry)" },
  unhappy: { zh: "-5（不满）", en: "-5 (Unhappy)" },
  neutral: { zh: "0（中立）", en: "0 (Neutral)" },
  happy: { zh: "+5（满意）", en: "+5 (Happy)" },
  loyal: { zh: "+10（忠心）", en: "+10 (Loyal)" },
};

function pdxRoleLabel(rawVal) {
  const clean = String(rawVal || "").trim();
  const roleKey = clean.replace(/^character_role_/, "").toLowerCase();
  if (typeof characterRoleLabel === "function") {
    const lbl = characterRoleLabel(roleKey);
    if (lbl && lbl !== roleKey.replaceAll("_", " ")) return lbl;
  }
  const pair = PDX_CHARACTER_ROLE_LABELS[roleKey];
  if (pair) return pdxZ(pair.zh, pair.en);
  return pdxLoc(clean) || clean.replace(/^character_role_/, "").replaceAll("_", " ");
}

// Official radicalism script_values (common/script_values/event_values.txt)
const PDX_RADICALS_SCRIPT_VALUES = {
  very_small_radicals: 0.01,
  small_radicals: 0.02,
  medium_radicals: 0.05,
  large_radicals: 0.1,
  very_large_radicals: 0.2,
  huge_radicals: 0.3,
  very_huge_radicals: 0.5,
};

// Official modifier duration script_values (common/script_values/event_values.txt)
const PDX_MODIFIER_TIME_DAYS = {
  very_short_modifier_time: { days: 365, years: 1 },
  short_modifier_time: { days: 913, years: 2.5 },
  normal_modifier_time: { days: 1825, years: 5 },
  long_modifier_time: { days: 3650, years: 10 },
  moderately_long_modifier_time: { days: 5475, years: 15 },
  very_long_modifier_time: { days: 7300, years: 20 },
  stupidly_long_modifier_time: { days: 18250, years: 50 },
};

/** Record simple root-invariant pair facts in an AND list so nested `trigger_if { limit }` need not repeat them. */
const PDX_INVARIANT_PAIR_KEYS = new Set(["country_has_primary_culture", "has_technology_researched", "has_dlc_feature", "has_law", "has_law_or_variant"]);

const PDX_LOCATION_FACETS = new Set(["state_region", "region", "is_in_geographic_region", "is_incorporated", "is_coastal"]);

function pdxIsZh() {
  return typeof localeRuntime === "undefined" || localeRuntime.current === "zh-Hans";
}

function pdxZ(zh, en) {
  return pdxIsZh() ? zh : en;
}

function pdxEsc(value) {
  return typeof escapeHtml === "function"
    ? escapeHtml(value)
    : String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function pdxLoc(id) {
  const table = typeof window !== "undefined" ? window.PDX_SCRIPT_LOC : globalThis.PDX_SCRIPT_LOC;
  if (!table || !id) return "";
  return (pdxIsZh() ? table.zh?.[id] : table.en?.[id]) || table.en?.[id] || table.zh?.[id] || "";
}

function pdxIsDynamicLoc(id) {
  const table = typeof window !== "undefined" ? window.PDX_SCRIPT_LOC : globalThis.PDX_SCRIPT_LOC;
  return Boolean(table?.dynamicTooltips?.[id]);
}

const PDX_INLINE_SCOPE_REPLACEMENTS = [
  [/\[SCOPE\.sCountry\([^)]*\)\.GetRuler\.[^\]]*\]/gi, "目标国统治者", "the target Ruler"],
  [/\[(?:SCOPE\.sCountry\([^)]*\)|TARGET_COUNTRY|INITIATOR_COUNTRY|FIRST_PARTY|SECOND_PARTY)\.(?:GetName|GetAdjective)[^\]]*\]/gi, "对应国家", "the target country"],
  [/\[(?:SCOPE\.sState\([^)]*\)|THIS\.GetState(?:Region)?|SCOPE\.sStateRegion\([^)]*\))\.GetName[^\]]*\]/gi, "对应地区", "the target state"],
  [/\[THIS\.GetStateRegion\.GetName[^\]]*\]/gi, "对应地区", "the target state"],
  [/\[SCOPE\.sCharacter\([^)]*\)\.Get[^\]]*\]/gi, "该角色", "the character"],
  [/\[SCOPE\.(?:gs|s)InterestGroup\([^)]*\)\.GetName[^\]]*\]/gi, "对应利益集团", "the interest group"],
  [/\[(?:SCOPE\.sPoliticalMovement\([^)]*\)|POLITICAL_MOVEMENT)\.GetName[^\]]*\]/gi, "该政治运动", "the political movement"],
  [/\[SCOPE\.sCulture\([^)]*\)\.GetName[^\]]*\]/gi, "对应文化", "the culture"],
  [/\[SCOPE\.sReligion\([^)]*\)\.GetName[^\]]*\]/gi, "对应宗教", "the religion"],
  [/\[SCOPE\.sParty\([^)]*\)\.GetName[^\]]*\]/gi, "该政党", "the party"],
  [/\[SCOPE\.sBuilding\([^)]*\)\.GetName[^\]]*\]/gi, "该建筑", "the building"],
  [/\[SCOPE\.sCompany\([^)]*\)\.GetName[^\]]*\]/gi, "该公司", "the company"],
  [/\[SCOPE\.sLaw\([^)]*\)\.GetName[^\]]*\]/gi, "该法律", "the law"],
  [/\[SCOPE\.sDiplomaticPlay\([^)]*\)\.GetName[^\]]*\]/gi, "该外交博弈", "the diplomatic play"],
  [/\[SCOPE\.sWar\([^)]*\)\.GetName[^\]]*\]/gi, "该战争", "the war"],
  [/\[SCOPE\.sTreaty\([^)]*\)\.GetName[^\]]*\]/gi, "该条约", "the treaty"],
  [/\[SCOPE\.sPowerBloc\([^)]*\)\.GetName[^\]]*\]/gi, "该国家集团", "the power bloc"],
  [/\[SCOPE\.sMilitaryFormation\([^)]*\)\.GetName[^\]]*\]/gi, "该军事编队", "the military formation"],
  [/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetRuler\.[^\]]*\]/gi, "本国统治者", "the Ruler"],
  [/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetAdjective[^\]]*\]/gi, "本国", "this country's"],
  [/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetName[^\]]*\]/gi, "本国", "this country"],
  [/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetCustom\(\s*['"]french_dynasty['"]\s*\)\]/gi, "王室", "dynasty"],
  [/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetCapital\.[^\]]*\]/gi, "本国首都", "the capital"],
  [/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetCustom\([^)]*\)\]/gi, "", ""],
  [/\[SCOPE\.[^\]]*\]/gi, "对应对象", "the target"],
];

function pdxSanitizeInlineLoc(text) {
  let out = String(text ?? "");
  if (!out) return "";
  const zh = pdxIsZh();
  out = out.replace(/\[Concept\(\s*['"][^'"]*['"]\s*,\s*['"]([^'"]*)['"]\s*\)\]/gi, "$1");
  for (const [re, zhSub, enSub] of PDX_INLINE_SCOPE_REPLACEMENTS) {
    out = out.replace(re, zh ? zhSub : enSub);
  }
  while (out.includes("#!")) out = out.replace(/#!/g, "");
  out = out.replace(/#(?:[^\s#\[]|\[[^\]]*\])+\s?/g, "");
  while (out.includes("#!")) out = out.replace(/#!/g, "");
  return out
    .replace(/@[A-Za-z0-9_]+!/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\b([Tt]he)\s+the\b/g, "$1")
    .replace(/\b(the character|the target country|the target state|the target Ruler|the interest group|the political movement|the culture|the religion|the party|the building|the company|the law|this country|the target)(?:\s+\1)+\b/gi, "$1")
    .replace(/(该角色|对应国家|对应地区|目标国统治者|对应利益集团|该政治运动|对应文化|对应宗教|该政党|该建筑|该公司|该法律|本国|对应对象)(?:\s*\1)+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function pdxLowerEnClause(html) {
  const s = String(html ?? "");
  if (!s) return s;
  return s.replace(
    /^(Does|Do|Has|Have|Is|Are|Was|Were|Can|Cannot|Owns|Controls|Exists|Any|All|No|Not|At|Current|This|The)\b/,
    (w) => w.charAt(0).toLowerCase() + w.slice(1),
  );
}

function pdxStripPrefix(raw) {
  const value = String(raw ?? "").trim();
  return value.replace(/^[a-z_]+:/i, "");
}

function pdxOpSymbol(op) {
  if (op === ">=") return "≥";
  if (op === "<=") return "≤";
  if (op === "!=") return "≠";
  if (op === ">" || op === "<") return op;
  return "=";
}

function pdxCode(text) {
  return `<code class="pdx-code">${pdxEsc(text)}</code>`;
}

function pdxIsRootRef(value) {
  return /^(root|this|prev|from)$/i.test(String(value || "").trim());
}

function pdxNumberText(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return String(Math.round(n * 1000) / 1000);
}

function pdxFormatDefineRef(rawVal, opts = {}) {
  const m = String(rawVal || "").trim().match(/^define:([A-Za-z0-9_]+\|[A-Za-z0-9_]+)$/i);
  if (!m) return "";
  const hit = PDX_DEFINES_MAP[m[1]];
  if (hit) {
    if (opts.bareValue) return (opts.preferPercent && hit.pct) ? hit.pct : hit.val;
    return pdxZ(hit.zh, hit.en);
  }
  const shortKey = m[1].split("|")[1] || m[1];
  return pdxZ(`常量 ${shortKey}`, `define ${shortKey}`);
}

function pdxCompareText(op, value) {
  const defText = pdxFormatDefineRef(value);
  if (defText) return `${pdxEsc(pdxOpSymbol(op))} <strong>${pdxEsc(defText)}</strong>`;
  return `${pdxEsc(pdxOpSymbol(op))} <strong>${pdxEsc(value)}</strong>`;
}

function pdxFormatDays(rawVal) {
  const key = String(rawVal || "").trim();
  const num = Number(key);
  if (key !== "" && Number.isFinite(num) && num < 0) {
    return pdxZ("永久", "permanent");
  }
  const mapped = PDX_MODIFIER_TIME_DAYS[key];
  if (mapped) {
    return pdxZ(
      `${mapped.years} 年（${mapped.days} 天）`,
      `${mapped.years} ${mapped.years === 1 ? "year" : "years"} (${mapped.days} days)`,
    );
  }
  return pdxZ(`${pdxEsc(key)} 天`, `${pdxEsc(key)} days`);
}

function pdxFormatDurationUnit(rawVal, unit) {
  const key = String(rawVal ?? "").trim();
  if (!key) return "";
  if (unit === "days") return pdxFormatDays(key);
  const num = Number(key);
  if (Number.isFinite(num) && num < 0) {
    return pdxZ("永久", "permanent");
  }
  if (unit === "months") {
    return pdxZ(`${pdxEsc(key)} 个月`, `${pdxEsc(key)} months`);
  }
  return pdxZ(`${pdxEsc(key)} 年`, `${pdxEsc(key)} years`);
}

function pdxFormatDurationNote(durParts) {
  const valid = (durParts || []).filter(Boolean);
  if (!valid.length) return "";
  const perm = pdxZ("永久", "permanent");
  if (valid.length === 1 && valid[0] === perm) {
    return pdxZ("（永久）", " (permanent)");
  }
  return pdxZ(`（持续 ${valid.join(" ")}）`, ` (for ${valid.join(" ")})`);
}

function pdxFormatRadicalsValue(rawVal) {
  const key = String(rawVal || "").trim();
  if (!key) return "";
  const resolved = Object.hasOwn(PDX_RADICALS_SCRIPT_VALUES, key) ? PDX_RADICALS_SCRIPT_VALUES[key] : Number(key);
  if (Number.isFinite(resolved) && resolved > 0 && resolved <= 1) {
    return `${pdxNumberText(resolved * 100)}%`;
  }
  return pdxEsc(key);
}

function pdxFormatRelationsThreshold(op, rawVal) {
  const valStr = String(rawVal || "").trim();
  const m = valStr.match(/^relations_threshold:([a-z_]+)$/i);
  const tier = m ? PDX_RELATIONS_THRESHOLD[m[1].toLowerCase()] : null;
  const defText = !tier && /^define:/i.test(valStr) ? pdxFormatDefineRef(valStr) : "";
  const numText = tier
    ? pdxZ(`${tier.score}（${tier.zh}）`, `${tier.score} (${tier.en})`)
    : (defText ? pdxEsc(defText) : pdxEsc(rawVal));
  if (pdxIsZh()) {
    const zhWords = { ">=": "不小于", ">": "大于", "<=": "不大于", "<": "小于", "!=": "不等于", "=": "等于", "==": "等于" };
    return `${zhWords[op] || pdxEsc(pdxOpSymbol(op))} <strong>${numText}</strong>`;
  }
  const enWords = { ">=": "at least", ">": "greater than", "<=": "at most", "<": "less than", "!=": "other than", "=": "equal to", "==": "equal to" };
  return `${enWords[op] || pdxEsc(pdxOpSymbol(op))} <strong>${numText}</strong>`;
}

/** count = { op N } on a state scope -> "at least N / more than N / at most N / fewer than N / exactly N" */
function pdxIsZeroCountPair(pair) {
  if (!pair) return false;
  const v = Number(pair.value);
  return (pair.op === "<" && v === 1) || ((pair.op === "<=" || pair.op === "=" || pair.op === "==") && v === 0);
}

function pdxCountPhrase(pair, highlightSpecial = false) {
  if (pair && pair.op === ">" && Number(pair.value) === 0) {
    return highlightSpecial
      ? pdxZ('至少 <strong class="pdx-num-special">1</strong> 个', 'at least <strong class="pdx-num-special">1</strong> ')
      : pdxZ("至少 <strong>1</strong> 个", "at least <strong>1</strong> ");
  }
  // 2 is the common company count, so only the other numbers are underlined
  const raw = pdxNumberText(pair.value);
  const n = (!highlightSpecial || raw === "2") ? `<strong>${pdxEsc(raw)}</strong>` : `<strong class="pdx-num-special">${pdxEsc(raw)}</strong>`;
  const map = {
    ">=": [`至少 ${n} 个`, `at least ${n} `],
    ">": [`多于 ${n} 个`, `more than ${n} `],
    "<=": [`至多 ${n} 个`, `at most ${n} `],
    "<": [`少于 ${n} 个`, `fewer than ${n} `],
    "=": [`恰好 ${n} 个`, `exactly ${n} `],
    "==": [`恰好 ${n} 个`, `exactly ${n} `],
    "!=": [`不是 ${n} 个`, `not exactly ${n} `],
  };
  const [zhText, enText] = map[pair.op] || map["="];
  return pdxZ(zhText, enText);
}

/** Level numbers: 5 is the norm for companies, so any other number is underlined to stand out. */
function pdxLevelNumber(value) {
  const text = pdxEsc(pdxNumberText(value));
  return pdxNumberText(value) === "5" ? `<strong>${text}</strong>` : `<strong class="pdx-num-special">${text}</strong>`;
}

/** Leading phrase for a building level test, e.g. "至少 5 级的 " / "at least level 5 ". Level 1 reads as plain "has". */
function pdxLevelPhrase(lvl) {
  if (!lvl) return "";
  const one = Number(lvl.value) === 1;
  const num = pdxLevelNumber(lvl.value);
  if (pdxIsZh()) {
    switch (lvl.op) {
      case ">=": return one ? "" : `至少 ${num} 级的 `;
      case ">": return `多于 ${num} 级的 `;
      case "<=": return `至多 ${num} 级的 `;
      case "<": return `低于 ${num} 级的 `;
      case "!=": return `等级不为 ${num} 的 `;
      default: return one ? "" : `恰好 ${num} 级的 `;
    }
  }
  switch (lvl.op) {
    case ">=": return one ? "" : `at least level ${num} `;
    case ">": return `more than level ${num} `;
    case "<=": return `at most level ${num} `;
    case "<": return `below level ${num} `;
    case "!=": return `non-level-${num} `;
    default: return one ? "" : `exactly level ${num} `;
  }
}

/** A level test that is not inside a building sentence, e.g. "等级至少 5 级" / "Level is at least 5". */
function pdxBareLevelSentence(op, value) {
  const num = pdxLevelNumber(value);
  const words = {
    ">=": ["至少", "at least"], ">": ["多于", "more than"], "<=": ["至多", "at most"], "<": ["低于", "below"],
    "!=": ["不等于", "other than"], "=": ["恰好", "exactly"], "==": ["恰好", "exactly"],
  };
  const [zhWord, enWord] = words[op] || words["="];
  return pdxZ(`等级${zhWord} ${num} 级`, `Level is ${enWord} ${num}`);
}

function pdxLeaf(node, html, negHtml, extra = {}) {
  return { kind: "leaf", html, negHtml: negHtml || "", line: node?.line, endLine: node?.endLine, ...extra };
}

function pdxPair2(node, pos, neg, extra) {
  return pdxLeaf(node, pos, neg, extra);
}

/** Numeric / threshold pair rule that already formatted `node.op` (so `!=` must NOT be negated a second time). */
function pdxCmpPair(node, html, extra = {}) {
  return pdxLeaf(node, html, "", { opHandled: true, ...extra });
}

/** yes/no triggers: returns the leaf for value yes/no. */
function pdxBool(node, yesHtml, noHtml, extra) {
  const isNo = node.value === "no";
  return pdxLeaf(node, isNo ? noHtml : yesHtml, isNo ? yesHtml : noHtml, extra);
}

function pdxGroup(badge, html, children, extra = {}) {
  return { kind: "group", badge, html, children, ...extra };
}

function pdxNegateItem(item) {
  if (!item) return item;
  const clean = { ...item, pureIncorporatedRegion: "", impliesIncorporatedRegion: "" };
  if (clean.kind === "leaf") {
    if (clean.negHtml) return { ...clean, html: clean.negHtml, negHtml: clean.html, tone: clean.tone === "neg" ? "" : clean.tone };
    return { ...clean, html: `${pdxZ("不满足：", "Not: ")}${clean.html}`, negHtml: "", tone: "neg" };
  }
  const htmlStr = String(clean.html || "");
  if (pdxIsZh()) {
    if (htmlStr.startsWith("存在任意")) {
      return { ...clean, tone: "neg", html: `不存在任何${htmlStr.slice(4)}` };
    }
    if (htmlStr.startsWith("任意")) {
      return { ...clean, tone: "neg", html: `没有任何${htmlStr.slice(2)}` };
    }
    if (htmlStr.startsWith("存在")) {
      return { ...clean, tone: "neg", html: `不存在${htmlStr.slice(2)}` };
    }
  } else if (/^Any\s+/i.test(htmlStr)) {
    return { ...clean, tone: "neg", html: htmlStr.replace(/^Any\s+/i, "No ") };
  }
  return { ...clean, tone: clean.tone === "neg" ? "" : "neg", html: `${pdxZ("不成立：", "Not: ")}${htmlStr}` };
}

/** Drop redundant pure-incorporated items (`[X] 已整合`) when a sibling in the same AND list already implies `[X] 已整合，并在 [X] 拥有…`. */
function pdxDeduplicateIncorporatedItems(items) {
  if (!items || items.length < 2) return items;
  const implied = new Set();
  for (const item of items) {
    if (item?.impliesIncorporatedRegion) implied.add(item.impliesIncorporatedRegion);
  }
  if (!implied.size) return items;
  return items.filter((item) => !(item?.pureIncorporatedRegion && implied.has(item.pureIncorporatedRegion)));
}

function pdxAllTrivial(items) {
  return items.length > 0 && items.every((item) => item.trivial);
}

// Verified against Victoria 3 game/common/scripted_triggers/00_coa_triggers.txt
const PDX_COA_TRIGGER_LABELS = {
  coa_monarchy_trigger: ["实行君主制（君主制/酋长国/社会君主制）", "Has Monarchy, Chiefdom, or Social Monarchy"],
  coa_absolute_monarchy_trigger: ["实行专制君主制", "Has Absolute Monarchy"],
  coa_undemocratic_monarchy_trigger: ["实行非民主君主制", "Has Undemocratic Monarchy"],
  coa_republic_trigger: ["实行共和政体", "Has a Republic government"],
  coa_corporate_state_trigger: ["实行法团国家", "Has Corporate State law"],
  coa_dictatorship_trigger: ["实行独裁政体（专制/一党专政共和）", "Has Dictatorship"],
  coa_fascist_social_monarchy_trigger: ["实行法西斯社会君主制", "Has Fascist Social Monarchy"],
  coa_oligarchy_trigger: ["实行寡头共和制", "Has Oligarchy Republic"],
  coa_theocracy_trigger: ["实行神权政体", "Has Theocracy"],
  coa_multicultural_trigger: ["实行多元文化", "Has Multiculturalism"],
  coa_autocracy_trigger: ["实行专制主义", "Has Autocracy"],
  coa_single_party_state_trigger: ["实行一党专政", "Has Single-Party State"],
  coa_anarchy_trigger: ["实行无政府主义", "Has Anarchy"],
  coa_communist_trigger: ["实行委员会共和国", "Has Council Republic"],
  coa_swr_trigger: ["已建立社会主义世界共和国", "Has Socialist World Republic"],
  coa_military_trigger: ["为军事独裁或军政府政体", "Has Military Dictatorship or Junta"],
  coa_controls_part_of_ireland: ["控制爱尔兰文化本土地区", "Controls part of Ireland"],
  coa_controls_part_of_france: ["控制法兰西文化本土地区", "Controls part of France"],
  coa_fascist_trigger: ["满足法西斯政权旗帜条件", "Meets Fascist government condition"],
  coa_technocracy_trigger: ["实行技术官僚制", "Has Technocracy"],
  coa_nihilist_trigger: ["实行国家无神论（且非君主/神权制）", "Has State Atheism (non-monarchy/theocracy)"],
  coa_secessionist_or_revolutionary_trigger: ["为分裂叛乱或革命叛乱国家", "Is secessionist or revolutionary"],
  coa_chartered_company_trigger: ["附属国类型为特许公司", "Is a Chartered Company"],
  coa_def_independent_trigger: ["当前国家保持独立（非附属国）", "Country is independent"],
  coa_def_subject_trigger: ["为附属国（且未禁用附属国旗帜）", "Is a subject (with subject flags enabled)"],
  coa_def_lesser_subject_trigger: ["为傀儡国、附庸国或特许公司", "Is puppet, vassal, or chartered company"],
  coa_def_independence_war_trigger: ["正在与宗主国进行独立战争/外交博弈", "In independence war/play against overlord"],
  coa_def_monarchy_flag_trigger: ["实行君主制", "Country has Monarchy"],
  coa_def_absolute_monarchy_flag_trigger: ["实行专制君主制", "Country has Absolute Monarchy"],
  coa_def_undemocratic_monarchy_flag_trigger: ["实行非民主君主制", "Country has Undemocratic Monarchy"],
  coa_def_republic_flag_trigger: ["实行共和政体", "Country has Republic"],
  coa_def_corporate_state_flag_trigger: ["实行法团国家", "Country has Corporate State"],
  coa_def_theocracy_flag_trigger: ["实行神权政体", "Country has Theocracy"],
  coa_def_multicultural_trigger: ["实行多元文化", "Country has Multiculturalism"],
  coa_def_autocracy_flag_trigger: ["实行专制主义", "Country has Autocracy"],
  coa_def_communist_flag_trigger: ["实行委员会共和国", "Country has Council Republic"],
  coa_def_ssr_flag_trigger: ["为委员会共和国且隶属于俄罗斯宗主", "Council Republic under Russian overlord"],
  coa_def_swr_flag_trigger: ["满足社会主义世界共和国条件", "Meets Socialist World Republic condition"],
  coa_def_anarchy_flag_trigger: ["实行无政府主义", "Country has Anarchy"],
  coa_def_dictatorship_flag_trigger: ["实行独裁政体", "Country has Dictatorship"],
  coa_def_oligarchy_flag_trigger: ["实行寡头共和制", "Country has Oligarchy Republic"],
  coa_def_state_religion_flag_trigger: ["实行国教制", "Country has State Religion"],
  coa_def_egalitarian_flag_trigger: ["实行多元文化", "Country has Multiculturalism"],
  coa_def_military_junta_flag_trigger: ["为军政府或军事独裁政权", "Is Military Dictatorship or Junta"],
  coa_def_fascist_flag_trigger: ["由法西斯政权统治", "Has Fascist government"],
  coa_def_nihilist_flag_trigger: ["为国家无神论世俗政体", "Has State Atheism (secular)"],
  coa_def_chartered_company_trigger: ["为特许公司附属国", "Is a Chartered Company"],
  coa_def_technocracy_flag_trigger: ["实行技术官僚制", "Country has Technocracy"],
  coa_def_colonial_ensign_trigger: ["为已认可宗主国辖下的未认可/殖民地附属国", "Unrecognized/colonial subject of a recognized overlord"],
  coa_def_dominant_scotland_trigger: ["首都位于苏格兰（低地或高地）", "Capital is in Scotland (Lowlands or Highlands)"],
  coa_def_controls_part_of_ireland: ["本国或附属国控制部分爱尔兰本土", "Country or subject controls part of Ireland"],
  coa_def_controls_part_of_france: ["本国或附属国控制部分法兰西本土", "Country or subject controls part of France"],
  coa_def_war_trigger: ["当前处于战争状态", "Country is at war"],
  coa_def_secessionist_or_revolutionary_trigger: ["为分裂或革命叛乱国家", "Country is secessionist or revolutionary"],
  coa_def_secessionist_country_trigger: ["为分裂叛乱国家", "Country is secessionist"],
  coa_def_catholic_trigger: ["国教为天主教", "State religion is Catholic"],
  coa_def_kalmar_flag_trigger: ["实行君主制且由丹麦成立", "Has Monarchy and was formed from Denmark"],
  coa_def_african_trigger: ["主流文化属非洲传承组", "Primary culture has African heritage"],
  coa_def_west_african_trigger: ["主流文化属几内亚传承（西非）", "Primary culture has Guinean heritage"],
  coa_def_native_american_trigger: ["主流文化属美洲原住民传承组", "Primary culture has Indigenous American heritage"],
  coa_def_cross_trigger: ["国教属基督教传统", "Religion has Christian heritage"],
  coa_def_crescent_trigger: ["国教属伊斯兰教传统", "Religion has Islamic heritage"],
  coa_def_buddhist_trigger: ["国教属印度 Dharmic/佛教传统", "Religion has Dharmic heritage"],
  coa_def_nordic_cross_trigger: ["主流文化属北欧传承且国教属基督教", "Nordic heritage primary culture with Christian religion"],
  coa_def_oceanic_trigger: ["主流文化属大洋洲原住民传承组", "Primary culture has Indigenous Oceanic heritage"],
  coa_def_german_trigger: ["主流文化属日耳曼传承（欧洲组）", "Primary culture has European Germanic heritage"],
  coa_def_italian_trigger: ["主流文化属意大利传承（欧洲组）", "Primary culture has European Italic heritage"],
  coa_def_iberian_trigger: ["主流文化属伊比利亚传承（欧洲组）", "Primary culture has European Iberian heritage"],
  coa_def_turkic_trigger: ["主流文化属突厥语族", "Primary culture belongs to Turkic language group"],
  coa_def_hispanic_american_trigger: ["主流文化属西班牙语系且非伊比利亚本地文化", "Primary culture is non-European Hispanophone"],
  coa_def_hohenzollern_trigger: ["统治者属于霍亨索伦王朝", "Ruler belongs to House Hohenzollern"],
  coa_def_braganca_trigger: ["统治者属于布拉干萨王朝", "Ruler belongs to House Bragança"],
  coa_def_espartero_trigger: ["统治者属于埃斯帕特罗家族", "Ruler belongs to House Espartero"],
  coa_def_bourbon_trigger: ["统治者属于波旁王朝", "Ruler belongs to House Bourbon"],
  coa_def_bonaparte_trigger: ["统治者属于波拿巴王朝", "Ruler belongs to House Bonaparte"],
  coa_def_savoy_trigger: ["统治者属于萨伏伊王朝", "Ruler belongs to House Savoy"],
  coa_SWE_use_norway_canton_trigger: ["挪威为当前瑞典体系的附属国", "Norway is a subject of the Swedish union"],
  coa_SWE_use_union_mark_flag_trigger: ["挪威独立政权不存在且拥有挪威本土", "Norway does not exist and owns Norwegian homeland"],
  coa_SWE_use_union_mark_canton_trigger: ["卡尔·约翰（法裔君主）尚未被继位者取代", "King Karl Johan dynasty condition"],
  coa_SWE_karl_johan_is_king_trigger: ["瑞典仍由卡尔·约翰（法裔君主）统治", "Karl Johan is still ruling Sweden"],
};

const PDX_COA_ENSIGN_OVERLORDS = {
  coa_def_american_ensign_trigger: ["USA"],
  coa_def_british_ensign_trigger: ["GBR", "ENG"],
  coa_def_british_india_trigger: ["BIC"],
  coa_def_finnish_ensign_trigger: ["FIN"],
  coa_def_french_ensign_trigger: ["FRA"],
  coa_def_german_ensign_trigger: ["GER"],
  coa_def_prussian_ensign_trigger: ["PRU"],
  coa_def_spanish_ensign_trigger: ["SPA"],
  coa_def_mexican_ensign_trigger: ["MEX"],
  coa_def_swedish_ensign_trigger: ["SWE"],
  coa_def_danish_ensign_trigger: ["DEN"],
  coa_def_turkish_ensign_trigger: ["TUR"],
  coa_def_chinese_ensign_trigger: ["CHI"],
  coa_def_siam_ensign_trigger: ["SIA"],
  coa_def_russian_ensign_trigger: ["RUS"],
  coa_def_austrian_ensign_trigger: ["AUS"],
  coa_def_brazilian_ensign_trigger: ["BRZ"],
  coa_def_netherlands_ensign_trigger: ["NET"],
};

const PDX_PROVINCE_GROUPS = [
  {
    key: "kurils",
    zh: "千岛群岛",
    en: "the Kuril Islands",
    ids: new Set(["x1e5261", "x5b9d2d", "x7f67ef", "x601140", "xa060df"]),
  },
  {
    key: "sakhalin",
    zh: "库页岛",
    en: "Sakhalin",
    ids: new Set(["xf1b27f", "x041ff2", "x9628a0", "x4ed0e9", "x768145", "x1b4e8d", "x1ca52f", "xc3c06e", "x22c190", "xb8277e", "x503660", "x02bab7", "x2010c0", "x9e3a0a", "x2492aa", "xd0294d", "x47b65c", "xe99cea", "xa5e421", "x3405b2", "xbe16c2", "xf15b61", "xdfa060", "x7608fe", "x1caae0", "xeafa0a"]),
  },
];

const PDX_PROVINCE_TO_STATE_REGION = {
  x04fa29: "STATE_TRANSVAAL",
};

export {
  PDX_CUSTOM_TOOLTIP_MAP,
  PDX_DLC_FEATURE_KEYS,
  PDX_COUNTRY_TYPE_LABELS,
  PDX_IDEOLOGY_TENDENCY,
  PDX_SCOPE_LABELS,
  PDX_MERGE_RULES,
  PDX_KIND_COLOR,
  PDX_ACCEPTANCE_STATUS,
  PDX_RELATIONS_THRESHOLD,
  PDX_LAW_STANCE_LABELS,
  PDX_COUNTRY_RANK_LABELS,
  PDX_COUNTRY_TIER_LABELS,
  PDX_DEFINES_MAP,
  PDX_CHARACTER_ROLE_LABELS,
  PDX_AI_ATTITUDE_LABELS,
  PDX_AI_SECRET_GOAL_LABELS,
  PDX_RELIGIOUS_ACCEPTANCE_MAP,
  PDX_IG_APPROVAL_THRESHOLDS,
  PDX_RADICALS_SCRIPT_VALUES,
  PDX_MODIFIER_TIME_DAYS,
  PDX_INVARIANT_PAIR_KEYS,
  PDX_LOCATION_FACETS,
  PDX_COA_TRIGGER_LABELS,
  PDX_COA_ENSIGN_OVERLORDS,
  PDX_PROVINCE_GROUPS,
  PDX_PROVINCE_TO_STATE_REGION,
  pdxRoleLabel,
  pdxIsZh,
  pdxZ,
  pdxEsc,
  pdxLoc,
  pdxLowerEnClause,
  pdxSanitizeInlineLoc,
  pdxIsDynamicLoc,
  pdxStripPrefix,
  pdxOpSymbol,
  pdxCode,
  pdxIsRootRef,
  pdxNumberText,
  pdxFormatDefineRef,
  pdxCompareText,
  pdxFormatDays,
  pdxFormatDurationUnit,
  pdxFormatDurationNote,
  pdxFormatRadicalsValue,
  pdxFormatRelationsThreshold,
  pdxIsZeroCountPair,
  pdxCountPhrase,
  pdxLevelNumber,
  pdxLevelPhrase,
  pdxBareLevelSentence,
  pdxLeaf,
  pdxPair2,
  pdxCmpPair,
  pdxBool,
  pdxGroup,
  pdxNegateItem,
  pdxDeduplicateIncorporatedItems,
  pdxAllTrivial,
};
