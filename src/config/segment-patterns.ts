/**
 * Segment types for Data Over Dogma podcast episodes.
 */
export type SegmentType =
  | "above-the-law"
  | "advertisement"
  | "all-right-lets-see-it"
  | "apocryphilia"
  | "archaeology-of-israel"
  | "ark-of-the-covenant"
  | "artifacts-and-fiction"
  | "bible-heroes"
  | "bible-vs-bible"
  | "biblicalish"
  | "by-the-numbers"
  | "chapter-and-verse"
  | "conspiracy-watch"
  | "could-it-be-satan"
  | "creation-stories"
  | "data-after-dark"
  | "eschatological"
  | "ex-eventu"
  | "freaky-zeke"
  | "getting-angelic"
  | "getting-demonic"
  | "get-topical"
  | "grail"
  | "here-we-go"
  | "hexegesis"
  | "historys-heresies"
  | "historys-mysteries"
  | "intro"
  | "is-it-canon"
  | "its-the-law"
  | "know-your-bible"
  | "lay-of-the-land"
  | "left-behind"
  | "lightning-round"
  | "magical-thinking"
  | "main-content"
  | "mcclellan-911"
  | "nature-of-god"
  | "opportunities-for-growth"
  | "outro"
  | "segment"
  | "segment-no-2"
  | "sorry-apologetics"
  | "taking-issue"
  | "terrible-parables"
  | "textual-healing"
  | "the-x-files"
  | "thats-history"
  | "thicker-than-water"
  | "twisted-scripture"
  | "urban-legends"
  | "watch-your-language"
  | "what-does-that-mean"
  | "what-is-that"
  | "whos-that"
  | "who-dat"
  | "women-in-the-bible"
  | "your-patriarchy-and-you";

/**
 * Human-readable labels for segment types.
 */
export const SEGMENT_LABELS: Record<SegmentType, string> = {
  intro: "Intro",
  "above-the-law": "Above the Law",
  "all-right-lets-see-it": "All Right, Let's See It",
  apocryphilia: "Apocryphilia",
  "archaeology-of-israel": "Archaeology of Israel",
  "ark-of-the-covenant": "The Ark of the Covenant",
  "artifacts-and-fiction": "Artifacts and Fiction",
  "bible-heroes": "Bible Heroes?",
  "bible-vs-bible": "Bible vs Bible",
  biblicalish: "Biblicalish",
  "by-the-numbers": "By the Numbers",
  "chapter-and-verse": "Chapter and Verse",
  "conspiracy-watch": "Conspiracy Watch",
  "could-it-be-satan": "Could it be Satan?",
  "creation-stories": "Creation Stories",
  "data-after-dark": "Data After Dark",
  eschatological: "Eschatological",
  "ex-eventu": "Ex Eventu",
  "freaky-zeke": "Freaky Zeke",
  "getting-angelic": "Getting Angelic",
  "getting-demonic": "Getting Demonic",
  "get-topical": "Get Topical",
  grail: "The Grail",
  "here-we-go": "Here We Go!",
  hexegesis: "Hexegesis",
  "historys-heresies": "History's Heresies",
  "historys-mysteries": "History's Mysteries",
  "is-it-canon": "Is it Canon?",
  "its-the-law": "It's the Law",
  "know-your-bible": "Know Your Bible",
  "lay-of-the-land": "Lay of the Land",
  "left-behind": "Left Behind",
  "lightning-round": "Lightning Round",
  "magical-thinking": "Magical Thinking",
  "main-content": "Main Content",
  "mcclellan-911": "McClellan 911",
  "nature-of-god": "Nature of God",
  "opportunities-for-growth": "Opportunities for Growth",
  segment: "Segment (Unknown)",
  "segment-no-2": "Segment No. 2",
  "sorry-apologetics": "Sorry Apologetics",
  "taking-issue": "Taking Issue",
  "terrible-parables": "Terrible Parables",
  "textual-healing": "Textual Healing",
  "the-x-files": "The X-Files",
  "thats-history": "That's History",
  "thicker-than-water": "Thicker Than Water",
  "twisted-scripture": "Twisted Scripture",
  "urban-legends": "Urban Legends",
  "watch-your-language": "Watch Your Language",
  "what-does-that-mean": "What Does That Mean?",
  "what-is-that": "What is That?",
  "whos-that": "Who's That?",
  "who-dat": "Who Dat??",
  "women-in-the-bible": "Women in the Bible",
  "your-patriarchy-and-you": "Your Patriarchy and You",
  advertisement: "Advertisement",
  outro: "Outro",
};

/**
 * Colors for segment visualization in UI.
 */
export const SEGMENT_COLORS: Record<SegmentType, string> = {
  intro: "#6366f1", // indigo
  "above-the-law": "#f59e0b", // amber-500 (gold/law/authority)
  "all-right-lets-see-it": "#ef4444", // red
  apocryphilia: "#8b5cf6", // violet-500 (mysterious apocryphal literature)
  "archaeology-of-israel": "#a16207", // yellow-700 (bronze/earth tone)
  "ark-of-the-covenant": "#ca8a04", // yellow-600 (golden sacred object)
  "artifacts-and-fiction": "#92400e", // amber-800 (ancient/archaeological)
  "bible-heroes": "#60a5fa", // blue-400 (heroic/noble)
  "bible-vs-bible": "#0891b2", // cyan-600 (scholarly comparison)
  biblicalish: "#a78bfa", // violet-400 (playful purple for "ish" quality)
  "by-the-numbers": "#06b6d4", // cyan-500
  "chapter-and-verse": "#22c55e", // green
  "conspiracy-watch": "#dc2626", // red-600 (darker red)
  "could-it-be-satan": "#7c3aed", // violet-600 (deep purple)
  "creation-stories": "#2dd4bf", // teal-400 (bright teal for origins/creation)
  "data-after-dark": "#3730a3", // indigo-900 (dark/nighttime theme)
  eschatological: "#5b21b6", // violet-800 (apocalyptic/end times)
  "ex-eventu": "#6366f1", // indigo-500 (scholarly/prophecy)
  "freaky-zeke": "#a3e635", // lime-400 (weird/strange Ezekiel)
  "getting-angelic": "#fbbf24", // amber-400 (golden/heavenly)
  "getting-demonic": "#b91c1c", // red-700 (dark red)
  "get-topical": "#22c55e", // green-500 (topical focus)
  grail: "#eab308", // yellow-500 (legendary golden relic)
  "here-we-go": "#f97316", // orange-500 (energetic/exclamatory)
  hexegesis: "#65a30d", // lime-600 (witchy green, Halloween theme)
  "historys-heresies": "#dc2626", // red-600 (fiery/condemned)
  "historys-mysteries": "#818cf8", // indigo-400 (mysterious/historical)
  "is-it-canon": "#14b8a6", // teal
  "its-the-law": "#059669", // emerald-600 (legal/authoritative green)
  "know-your-bible": "#10b981", // emerald-500
  "lay-of-the-land": "#4d7c0f", // lime-700 (terrain/map, historical overview)
  "left-behind": "#7dd3fc", // sky-300 (ethereal/rapture theme)
  "lightning-round": "#facc15", // yellow-400 (lightning)
  "magical-thinking": "#c026d3", // fuchsia-600 (mystical/supernatural)
  "main-content": "#64748b", // slate
  "mcclellan-911": "#ec4899", // pink
  "nature-of-god": "#3b82f6", // blue-500 (divine/theological)
  "opportunities-for-growth": "#2563eb", // blue-600 (learning/professional development)
  segment: "#9ca3af", // gray-400 (neutral/unknown)
  "segment-no-2": "#34d399", // emerald-400 (fresh/secondary)
  "sorry-apologetics": "#ec4899", // pink-500 (playful/apologetics branding)
  "taking-issue": "#ea580c", // orange-600 (debate/critique)
  "terrible-parables": "#c2410c", // orange-700 (grim cautionary storytelling)
  "textual-healing": "#0891b2", // cyan-600 (textual analysis/manuscripts)
  "the-x-files": "#0f766e", // teal-700 (mysterious/paranormal)
  "thats-history": "#84cc16", // lime-500 (lime green)
  "thicker-than-water": "#9f1239", // rose-800 (blood red, sacrifice)
  "twisted-scripture": "#7c2d12", // orange-900 (distortion/misuse warning)
  "urban-legends": "#8b5cf6", // violet
  "watch-your-language": "#16a34a", // green-600 (scholarly/linguistic)
  "what-does-that-mean": "#f59e0b", // amber
  "what-is-that": "#fb923c", // orange-400 (inquiry/exploration)
  "whos-that": "#0ea5e9", // sky-500 (sky blue)
  "who-dat": "#38bdf8", // sky-400 (lighter blue, sibling to whos-that)
  "women-in-the-bible": "#db2777", // pink-600 (rose)
  "your-patriarchy-and-you": "#a855f7", // purple-500
  advertisement: "#f97316", // orange
  outro: "#6366f1", // indigo (same as intro)
};

/**
 * Regex patterns for detecting segment boundaries.
 * Each pattern should match the verbal marker that indicates segment start.
 * Patterns are case-insensitive.
 * NOTE: Regex patterns are legacy/fallback. Audio jingle detection is now primary method.
 */
export const SEGMENT_PATTERNS: Record<
  Exclude<SegmentType, "intro" | "main-content" | "segment">,
  RegExp[]
> = {
  "bible-heroes": [
    /bible heroes\??/i,
    /welcome to.*bible heroes/i,
    /let'?s do.*bible heroes/i,
  ],
  "above-the-law": [
    /above the law/i,
    /welcome to.*above the law/i,
    /segment.*above the law/i,
  ],
  "bible-vs-bible": [
    /bible vs\.? bible/i,
    /welcome to.*bible vs\.? bible/i,
    /let'?s do.*bible vs\.? bible/i,
  ],
  biblicalish: [
    /biblicalish/i,
    /welcome to.*biblicalish/i,
    /segment.*biblicalish/i,
  ],
  "chapter-and-verse": [
    /let'?s\s+(dive into|do a|start with)\s+chapter and verse/i,
    /coming up.*chapter and verse/i,
    /before that.*chapter and verse/i,
    /let'?s\s+go\s+chapter and verse/i,
    /In keeping with the theme today, we're going to do a Chapter/i,
    /All right, well, let's dive into chapter and verse\./i,
    /Well, let's start with chapter and verse\./i,
  ],
  "what-does-that-mean": [
    /welcome to.*what does that mean/i,
    /segment.*what does that mean/i,
    /call it what does that mean/i,
    /For my segment, "What Does That Mean\?", we're going to be ta/i,
    /What does that mean\?/i,
  ],
  "what-is-that": [
    /what is that\?/i,
    /welcome to.*what is that/i,
    /segment.*what is that/i,
  ],
  "all-right-lets-see-it": [/all right,?\s+let'?s see it/i],
  apocryphilia: [
    /apocryphilia/i,
    /dive in with apocryphilia/i,
    /this week'?s apocryphilia/i,
  ],
  "urban-legends": [
    /welcome to.*urban legends/i,
    /segment.*urban legends/i,
    /urban legends.*spread.*far and wide/i,
  ],
  "watch-your-language": [
    /watch your language/i,
    /welcome to.*watch your language/i,
    /let'?s do.*watch your language/i,
  ],
  "mcclellan-911": [/mcclellan 911/i, /what is your emergency/i],
  "is-it-canon": [/is it canon\?/i, /welcome to.*is it canon/i],
  "its-the-law": [
    /it'?s the law/i,
    /welcome to.*it'?s the law/i,
    /We might as well just launch into our first segment\./i,
  ],
  "conspiracy-watch": [
    /conspiracy watch/i,
    /welcome to.*conspiracy watch/i,
    /But for now, let's get on Conspiracy Watch\./i,
  ],
  "archaeology-of-israel": [
    /archaeology of israel/i,
    /welcome to.*archaeology of israel/i,
    /Let's look at archaeology of Israel\./i,
  ],
  "ark-of-the-covenant": [
    /the ark of the covenant/i,
    /welcome to.*the ark of the covenant/i,
    /let'?s do.*the ark of the covenant/i,
  ],
  "artifacts-and-fiction": [
    /artifacts and fiction/i,
    /welcome to.*artifacts and fiction/i,
    /segment.*artifacts and fiction/i,
  ],
  "whos-that": [/who'?s that\?/i, /welcome to.*who'?s that/i],
  "who-dat": [/who dat\??\??/i, /welcome to.*who dat/i, /segment.*who dat/i],
  "women-in-the-bible": [
    /women in the bible/i,
    /welcome to.*women in the bible/i,
    /We're introducing this new segment, Women in the Bible, beca/i,
  ],
  "your-patriarchy-and-you": [
    /your patriarchy and you/i,
    /welcome to.*your patriarchy and you/i,
    /segment.*your patriarchy and you/i,
  ],
  "taking-issue": [
    /taking issue/i,
    /welcome to.*taking issue/i,
    /let'?s.*taking issue/i,
  ],
  "segment-no-2": [
    /segment\s+no\.?\s*2/i,
    /welcome to.*segment\s+no\.?\s*2/i,
    /segment\s+number\s+2/i,
  ],
  "sorry-apologetics": [
    /sorry apologetics/i,
    /welcome to.*sorry apologetics/i,
    /let'?s do.*sorry apologetics/i,
  ],
  "terrible-parables": [
    /terrible parables/i,
    /welcome to.*terrible parables/i,
    /let'?s do.*terrible parables/i,
  ],
  "textual-healing": [
    /textual healing/i,
    /welcome to.*textual healing/i,
    /segment.*textual healing/i,
  ],
  "the-x-files": [
    /the x-files/i,
    /welcome to.*the x-files/i,
    /looks like x-files/i,
  ],
  "thats-history": [/that'?s history/i, /welcome to.*that'?s history/i],
  "thicker-than-water": [
    /thicker than water/i,
    /segment.*calling thicker than water/i,
    /back in to our thicker than water/i,
  ],
  "twisted-scripture": [
    /twisted scripture/i,
    /welcome to.*twisted scripture/i,
    /let'?s do.*twisted scripture/i,
  ],
  "know-your-bible": [
    /know your bible/i,
    /welcome to.*know your bible/i,
    /So on this edition of Know Your Bible, we're going to jump o/i,
  ],
  "lay-of-the-land": [
    /lay of the land/i,
    /dive right into lay of the land/i,
    /that'?s the lay of the land/i,
  ],
  "lightning-round": [
    /lightning round/i,
    /blitzen round/i,
    /dive in.*lightning round/i,
  ],
  "left-behind": [
    /left behind/i,
    /welcome to.*left behind/i,
    /segment.*left behind/i,
  ],
  "magical-thinking": [
    /magical thinking/i,
    /welcome to.*magical thinking/i,
    /segment.*magical thinking/i,
  ],
  "could-it-be-satan": [
    /could it be satan\??/i,
    /welcome to.*could it be satan/i,
  ],
  "data-after-dark": [
    /data after dark/i,
    /welcome to.*data after dark/i,
    /let'?s (do|dive into).*data after dark/i,
  ],
  "creation-stories": [
    /creation stories/i,
    /welcome to.*creation stories/i,
    /let'?s do.*creation stories/i,
  ],
  eschatological: [
    /eschatological/i,
    /welcome to.*eschatological/i,
    /segment.*eschatological/i,
  ],
  "by-the-numbers": [/by the numbers/i, /welcome to.*by the numbers/i],
  "getting-angelic": [/getting angelic/i, /welcome to.*getting angelic/i],
  "getting-demonic": [/getting demonic/i, /welcome to.*getting demonic/i],
  "get-topical": [
    /get topical/i,
    /welcome to.*get topical/i,
    /let'?s.*get topical/i,
  ],
  grail: [/the grail/i, /welcome to.*the grail/i, /let'?s do.*the grail/i],
  "here-we-go": [
    /here we go!?/i,
    /welcome to.*here we go/i,
    /segment.*here we go/i,
  ],
  hexegesis: [
    /hexegesis/i,
    /dive into hexegesis/i,
    /it's going to be a hexegesis/i,
  ],
  "historys-heresies": [
    /history'?s heresies/i,
    /welcome to.*history'?s heresies/i,
    /let'?s.*history'?s heresies/i,
  ],
  "historys-mysteries": [
    /history'?s mysteries/i,
    /welcome to.*history'?s mysteries/i,
    /let'?s.*history'?s mysteries/i,
  ],
  "nature-of-god": [
    /nature of god/i,
    /welcome to.*nature of god/i,
    /segment.*nature of god/i,
  ],
  "opportunities-for-growth": [
    /opportunities for growth/i,
    /welcome to.*opportunities for growth/i,
    /segment.*opportunities for growth/i,
  ],
  "ex-eventu": [/ex eventu/i, /welcome to.*ex eventu/i, /segment.*ex eventu/i],
  "freaky-zeke": [/freaky zeke/i, /dive in.*freaky zeke/i],
  advertisement: [
    /support the (data over dogma )?podcast/i,
    /become a patron/i,
    /how you can support/i,
    /patreon\.com/i,
    /Hey, everybody, have you ever wondered how you can support t/i,
  ],
  outro: [
    /we'?ll talk to you (again\s+)?next week/i,
    /thanks for listening.*next week/i,
    /see you next week/i,
    /have a good one/i,
    /Well, thank you so much for joining us\./i,
  ],
};

/**
 * Intro detection patterns - these mark the END of intro.
 * Intro is from start (00:00:00) until one of these patterns is found.
 */
export const INTRO_END_PATTERNS: RegExp[] = [
  // Welcome/intro tagline typically marks end of intro
  /welcome to the data over dogma podcast/i,
  /combat the spread of misinformation/i,
];

/**
 * Human-readable descriptions of each segment type.
 * Used by LLM to understand what each segment is about.
 */
export const SEGMENT_DESCRIPTIONS: Record<SegmentType, string> = {
  intro: "Opening of the episode with theme music and brief introduction",
  "above-the-law":
    "Examining biblical figures, religious leaders, or institutions that act outside or above the law, including exemptions, abuses of power, and accountability",
  "all-right-lets-see-it":
    "Examining and discussing visual content like charts, maps, or images",
  apocryphilia:
    "Exploring apocryphal and non-canonical texts, traditions, and stories that circulated around biblical literature",
  "archaeology-of-israel":
    "Archaeological findings and discoveries related to ancient Israel",
  "ark-of-the-covenant":
    "Discussion of the Ark of the Covenant as object, tradition, symbol, or artifact, including its history, meaning, and legends",
  "artifacts-and-fiction":
    "Examining archaeological artifacts that appear in fictional or legendary narratives, distinguishing between historical evidence and storytelling",
  "bible-heroes":
    "Examining biblical characters traditionally viewed as heroes, questioning their heroic status and exploring moral complexities",
  "bible-vs-bible":
    "Comparing and contrasting different Bible passages, translations, or interpretations",
  biblicalish:
    "Exploring topics that are loosely or tangentially related to the Bible, with a playful or informal approach",
  "by-the-numbers":
    "Statistical analysis and numerical data about biblical or religious topics",
  "chapter-and-verse":
    "Reading and discussing specific Bible passages in depth",
  "conspiracy-watch":
    "Examining and debunking conspiracy theories related to religion",
  "could-it-be-satan":
    "Exploring Satan, demons, and evil in biblical and religious contexts",
  "creation-stories":
    "Examining ancient creation narratives from the Bible and other cultures, comparing cosmologies and origin myths",
  "data-after-dark":
    "An after-hours discussion segment exploring deeper dives, tangential thoughts, or late-night reflections on biblical and religious topics",
  eschatological:
    "Discussing end times theology, apocalyptic literature, prophecy about the end of the world, and eschatological beliefs",
  "ex-eventu":
    "Discussing prophecy written after the fact (prophecy after the event)",
  "freaky-zeke":
    "Exploring the strangest passages and sign acts in the book of Ezekiel",
  "getting-angelic":
    "Exploring angels, heavenly beings, and divine messengers in scripture",
  "getting-demonic":
    "Exploring demons, evil spirits, and malevolent beings in scripture",
  "get-topical":
    "Discussing a focused topical issue, theme, or concept related to biblical studies and religion",
  grail:
    "Discussion of the Grail as relic, legend, literary tradition, or symbol, including holy grail narratives and interpretations",
  "here-we-go":
    "An energetic kick-off segment diving into a topic or discussion with enthusiasm",
  hexegesis:
    "A Halloween-themed segment examining witches, witchcraft, sorcery, and magic in the Bible and in its translation and interpretation",
  "historys-heresies":
    "Examining historical heresies, condemned beliefs, and movements the church declared heterodox throughout Christian history",
  "historys-mysteries":
    "Examining unsolved historical puzzles, enigmatic archaeological discoveries, and debated events from biblical and ancient history",
  "is-it-canon":
    "Discussing what texts are included in biblical canons and why",
  "its-the-law": "Examining biblical laws, commandments, and legal codes",
  "know-your-bible":
    "Educational segment about biblical books, structure, and content",
  "lay-of-the-land":
    "Broad-strokes overview of historical periods and context to orient listeners in the biblical timeline",
  "left-behind":
    "Discussing rapture theology, end times beliefs, and the Left Behind cultural phenomenon",
  "lightning-round":
    "Rapid-fire takes on several popular claims, myths, or traditions in one segment",
  "magical-thinking":
    "Examining magical practices, supernatural beliefs, and ritualistic thinking in biblical and religious contexts",
  "main-content": "Primary discussion topic of the episode",
  "mcclellan-911": "Listener questions answered by Dan McClellan",
  "nature-of-god":
    "Theological discussion about the nature and attributes of God",
  "opportunities-for-growth":
    "Revisiting previous positions, acknowledging mistakes, and discussing personal or scholarly growth",
  segment: "Unidentified segment type (placeholder)",
  "segment-no-2": "The second named segment of the episode",
  "sorry-apologetics":
    "Examining apologetic claims, arguments, or defenses with a skeptical or corrective lens",
  "taking-issue":
    "Critical analysis and debate of controversial biblical or theological topics",
  "terrible-parables":
    "Examining parables or parable-like stories with disturbing, unsettling, morally difficult, or unexpectedly dark themes",
  "textual-healing":
    "Examining textual criticism, manuscript variants, and biblical text transmission",
  "the-x-files":
    "Exploring aliens, extraterrestrials, UFO claims, and speculative connections between religion, the Bible, and paranormal or cosmic phenomena",
  "thats-history": "Historical context and background for biblical events",
  "thicker-than-water":
    "Examining blood, sacrifice, and ritual offerings in the Bible and the ancient world",
  "twisted-scripture":
    "Examining scripture that is distorted, decontextualized, or rhetorically misused in argumentation or teaching",
  "urban-legends": "Examining popular myths and misconceptions about the Bible",
  "watch-your-language":
    "Exploring biblical languages, linguistics, etymology, translation issues, and the importance of language in biblical scholarship",
  "what-does-that-mean":
    "Explaining biblical/scholarly terminology and concepts",
  "what-is-that":
    "Examining and explaining specific objects, artifacts, or physical items mentioned in biblical texts or discovered through archaeology",
  "whos-that":
    "Profiles of biblical characters, historical figures, or scholars",
  "who-dat":
    "Identifying and profiling lesser-known or surprising biblical and historical figures with an informal, energetic style",
  "women-in-the-bible":
    "Discussing women and their roles in biblical narratives",
  "your-patriarchy-and-you":
    "Examining patriarchy and gender dynamics in biblical texts",
  advertisement: "Sponsor messages or promotional content",
  outro: "Closing remarks, credits, and sign-off",
};
