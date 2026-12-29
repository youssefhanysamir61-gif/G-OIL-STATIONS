// Ensures turn-by-turn navigation instructions are always displayed and spoken in clear Arabic,
// whether they arrive from Google Routes API or from previously saved offline routes.

const MANEUVER_AR_MAP: Record<string, string> = {
  DEPART: 'انطلق باتجاه المسار',
  STRAIGHT: 'تابع السير للأمام',
  KEEP_RIGHT: 'الزم المسار الأيمن',
  KEEP_LEFT: 'الزم المسار الأيسر',
  TURN_SLIGHT_RIGHT: 'انحرف قليلاً لليمين',
  TURN_SLIGHT_LEFT: 'انحرف قليلاً لليسار',
  TURN_RIGHT: 'انعطف يميناً',
  TURN_LEFT: 'انعطف يساراً',
  TURN_SHARP_RIGHT: 'انعطف بحدة لليمين',
  TURN_SHARP_LEFT: 'انعطف بحدة لليسار',
  UTURN_RIGHT: 'استدر للخلف من اليمين',
  UTURN_LEFT: 'استدر للخلف من اليسار',
  RAMP_RIGHT: 'اسلك المنحدر إلى اليمين',
  RAMP_LEFT: 'اسلك المنحدر إلى اليسار',
  FORK_RIGHT: 'اتجه يميناً عند التفرع',
  FORK_LEFT: 'اتجه يساراً عند التفرع',
  MERGE: 'اندمج في الطريق الرئيسي',
  ROUNDABOUT_RIGHT: 'اسلك الدوار نحو اليمين',
  ROUNDABOUT_LEFT: 'اسلك الدوار نحو اليسار',
  FERRY: 'استخدم العبارة للمتابعة',
  FERRY_TRAIN: 'استخدم قطار السيارات للمتابعة',
  DESTINATION: 'ستصل إلى الوجهة',
  ARRIVE: 'وصلت إلى الوجهة',
  NAME_CHANGE: 'تابع السير على الطريق',
};

const COMPASS_AR: Record<string, string> = {
  northeast: 'الشمال الشرقي',
  northwest: 'الشمال الغربي',
  southeast: 'الجنوب الشرقي',
  southwest: 'الجنوب الغربي',
  north: 'الشمال',
  south: 'الجنوب',
  east: 'الشرق',
  west: 'الغرب',
};

const ORDINAL_EXIT_AR: Record<string, string> = {
  '1st': 'الأول',
  '2nd': 'الثاني',
  '3rd': 'الثالث',
  '4th': 'الرابع',
  '5th': 'الخامس',
  '6th': 'السادس',
  '7th': 'السابع',
  '8th': 'الثامن',
  first: 'الأول',
  second: 'الثاني',
  third: 'الثالث',
  fourth: 'الرابع',
  fifth: 'الخامس',
};

function stripHtmlAndDecode(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function maneuverToArabic(maneuver?: string | null): string {
  const key = (maneuver || '').toUpperCase().trim();
  if (key && MANEUVER_AR_MAP[key]) {
    return MANEUVER_AR_MAP[key];
  }
  if (key.includes('UTURN') || key.includes('U_TURN')) return 'استدر للخلف';
  if (key.includes('SHARP_RIGHT')) return 'انعطف بحدة لليمين';
  if (key.includes('SHARP_LEFT')) return 'انعطف بحدة لليسار';
  if (key.includes('SLIGHT_RIGHT')) return 'انحرف قليلاً لليمين';
  if (key.includes('SLIGHT_LEFT')) return 'انحرف قليلاً لليسار';
  if (key.includes('KEEP_RIGHT')) return 'الزم المسار الأيمن';
  if (key.includes('KEEP_LEFT')) return 'الزم المسار الأيسر';
  if (key.includes('ROUNDABOUT')) return 'اسلك الدوار';
  if (key.includes('RAMP')) return 'اسلك المخرج';
  if (key.includes('FORK_RIGHT')) return 'اتجه يميناً عند التفرع';
  if (key.includes('FORK_LEFT')) return 'اتجه يساراً عند التفرع';
  if (key.includes('MERGE')) return 'اندمج في الطريق';
  if (key.includes('RIGHT')) return 'انعطف يميناً';
  if (key.includes('LEFT')) return 'انعطف يساراً';
  if (key.includes('ARRIVE') || key.includes('DESTINATION')) return 'وصلت إلى الوجهة';
  return 'تابع السير للأمام';
}

function translateEnglishDirectionText(text: string): string {
  let out = text;

  // Common parenthetical notices
  out = out
    .replace(/\(toll road\)/gi, '(طريق برسوم)')
    .replace(/\(restricted usage road\)/gi, '(طريق محدود الاستخدام)')
    .replace(/\(partial toll road\)/gi, '(طريق برسوم جزئية)')
    .replace(/destination will be on the right/gi, 'ستكون الوجهة على اليمين')
    .replace(/destination will be on the left/gi, 'ستكون الوجهة على اليسار')
    .replace(/pass by\b/gi, 'مرّ بـ')
    .replace(/toll road/gi, 'طريق برسوم')
    .replace(/partial toll road/gi, 'طريق برسوم جزئية');

  // Roundabout instructions
  out = out.replace(
    /at the roundabout,?\s*take the (\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth) exit/gi,
    (_m, ord: string) => {
      const arOrd = ORDINAL_EXIT_AR[ord.toLowerCase()] ?? ord;
      return `عند الدوار، اسلك المخرج ${arOrd}`;
    }
  );
  out = out.replace(/enter the roundabout/gi, 'ادخل الدوار');
  out = out.replace(/exit the roundabout/gi, 'اخرج من الدوار');

  // Head <compass>
  out = out.replace(
    /\bhead (northeast|northwest|southeast|southwest|north|south|east|west)\b/gi,
    (_m, dir: string) => `اتجه نحو ${COMPASS_AR[dir.toLowerCase()] ?? dir}`
  );

  // Leading maneuver verbs
  const phraseRules: Array<[RegExp, string]> = [
    [/\bmake a sharp right\b/gi, 'انعطف بحدة لليمين'],
    [/\bmake a sharp left\b/gi, 'انعطف بحدة لليسار'],
    [/\bmake a slight right\b/gi, 'انحرف قليلاً لليمين'],
    [/\bmake a slight left\b/gi, 'انحرف قليلاً لليسار'],
    [/\bmake a u-turn\b/gi, 'استدر للخلف'],
    [/\bmake a left u-turn\b/gi, 'استدر للخلف يساراً'],
    [/\bmake a right u-turn\b/gi, 'استدر للخلف يميناً'],
    [/\bturn sharp right\b/gi, 'انعطف بحدة لليمين'],
    [/\bturn sharp left\b/gi, 'انعطف بحدة لليسار'],
    [/\bturn slight right\b/gi, 'انحرف قليلاً لليمين'],
    [/\bturn slight left\b/gi, 'انحرف قليلاً لليسار'],
    [/\bturn right\b/gi, 'انعطف يميناً'],
    [/\bturn left\b/gi, 'انعطف يساراً'],
    [/\bslight right\b/gi, 'انحرف قليلاً لليمين'],
    [/\bslight left\b/gi, 'انحرف قليلاً لليسار'],
    [/\bsharp right\b/gi, 'انعطف بحدة لليمين'],
    [/\bsharp left\b/gi, 'انعطف بحدة لليسار'],
    [/\bkeep right at the fork\b/gi, 'الزم اليمين عند التفرع'],
    [/\bkeep left at the fork\b/gi, 'الزم اليسار عند التفرع'],
    [/\bkeep right to stay on\b/gi, 'الزم اليمين للبقاء على'],
    [/\bkeep left to stay on\b/gi, 'الزم اليسار للبقاء على'],
    [/\bkeep right\b/gi, 'الزم اليمين'],
    [/\bkeep left\b/gi, 'الزم اليسار'],
    [/\btake exit\b/gi, 'اسلك المخرج'],
    [/\btake the ramp on the right\b/gi, 'اسلك المنحدر على اليمين'],
    [/\btake the ramp on the left\b/gi, 'اسلك المنحدر على اليسار'],
    [/\btake the ramp\b/gi, 'اسلك المنحدر'],
    [/\btake the exit on the right\b/gi, 'اسلك المخرج على اليمين'],
    [/\btake the exit on the left\b/gi, 'اسلك المخرج على اليسار'],
    [/\btake the exit\b/gi, 'اسلك المخرج'],
    [/\bcontinue straight\b/gi, 'تابع السير للأمام'],
    [/\bcontinue onto\b/gi, 'تابع السير إلى'],
    [/\bcontinue to follow\b/gi, 'تابع السير عبر'],
    [/\bcontinue on\b/gi, 'تابع السير على'],
    [/\bcontinue\b/gi, 'تابع السير'],
    [/\bmerge onto\b/gi, 'اندمج في'],
    [/\bmerge\b/gi, 'اندمج'],
    [/\bfollow signs for\b/gi, 'اتبع اللوحات الإرشادية نحو'],
    [/\bto stay on\b/gi, 'للبقاء على'],
    [/\bto merge onto\b/gi, 'للاندماج في'],
    [/\bgo straight\b/gi, 'سر للأمام'],
    [/\bonto\b/gi, 'إلى'],
    [/\btoward\b/gi, 'باتجاه'],
    [/\btowards\b/gi, 'باتجاه'],
    [/\bvia\b/gi, 'عبر'],
    [/\bon the right\b/gi, 'على اليمين'],
    [/\bon the left\b/gi, 'على اليسار'],
    [/\bat the fork\b/gi, 'عند التفرع'],
    [/\bfrom\b/gi, 'من'],
    [/\bon\b/gi, 'على'],
  ];

  for (const [pattern, replacement] of phraseRules) {
    out = out.replace(pattern, replacement);
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function ensureArabicInstruction(
  rawInstruction?: string | null,
  maneuver?: string | null,
  fallbackDestinationName?: string
): string {
  const cleaned = stripHtmlAndDecode(rawInstruction ?? '');
  if (!cleaned) {
    const base = maneuverToArabic(maneuver);
    return fallbackDestinationName &&
      (base === 'تابع السير للأمام' || base === 'انطلق باتجاه المسار')
      ? `${base} نحو ${fallbackDestinationName}`
      : base;
  }

  const hasArabic = /[\u0600-\u06FF]/.test(cleaned);
  const latinMatches = cleaned.match(/[A-Za-z]{2,}/g) ?? [];

  // Already purely Arabic (with possible numbers/punctuation)
  if (hasArabic && latinMatches.length === 0) {
    return cleaned;
  }

  // Contains English words: translate known navigation phrases
  const translated = translateEnglishDirectionText(cleaned);
  const translatedHasArabic = /[\u0600-\u06FF]/.test(translated);
  const remainingLatin = translated.match(/[A-Za-z]{3,}/g) ?? [];

  // Common untranslated Google instruction verbs that indicate we should rely on clean Arabic maneuver fallback
  const hasUntranslatedVerb =
    /\b(head|turn|continue|merge|exit|ramp|roundabout|stay|follow|drive|take|bear|cross|arrive|destination|enter|leave|pass)\b/i.test(
      translated
    );

  if (!translatedHasArabic || hasUntranslatedVerb || (remainingLatin.length >= 4 && !hasArabic)) {
    return maneuverToArabic(maneuver);
  }

  return translated;
}

const EGYPTIAN_SPOKEN_RULES: Array<[RegExp, string]> = [
  [/ستكون الوجهة على اليمين/g, 'المكان هيكون على يمينك'],
  [/ستكون الوجهة على اليسار/g, 'المكان هيكون على شمالك'],
  [/عند الدوار،\s*اسلك المخرج/g, 'عند الصينية، خد المخرج'],
  [/عند الدوار/g, 'عند الصينية'],
  [/ادخل الدوار/g, 'ادخل الصينية'],
  [/اخرج من الدوار/g, 'اطلع من الصينية'],
  [/اسلك الدوار نحو اليمين/g, 'لف مع الصينية يمين'],
  [/اسلك الدوار نحو اليسار/g, 'لف مع الصينية شمال'],
  [/اسلك الدوار/g, 'لف مع الصينية'],
  [/اسلك المنحدر على اليمين/g, 'خد الطلعة اللي على اليمين'],
  [/اسلك المنحدر على اليسار/g, 'خد الطلعة اللي على الشمال'],
  [/اسلك المنحدر إلى اليمين/g, 'خد الطلعة يمين'],
  [/اسلك المنحدر إلى اليسار/g, 'خد الطلعة شمال'],
  [/اسلك المنحدر/g, 'خد الطلعة'],
  [/اسلك المخرج على اليمين/g, 'خد المخرج اللي على اليمين'],
  [/اسلك المخرج على اليسار/g, 'خد المخرج اللي على الشمال'],
  [/اسلك المخرج/g, 'خد المخرج'],
  [/انعطف بحدة لليمين/g, 'لف جامد يمين'],
  [/انعطف بحدة لليسار/g, 'لف جامد شمال'],
  [/انحرف قليلاً لليمين/g, 'ميل سنة يمين'],
  [/انحرف قليلاً لليسار/g, 'ميل سنة شمال'],
  [/انعطف يميناً/g, 'خش يمين'],
  [/انعطف يساراً/g, 'خش شمال'],
  [/انحرف يميناً/g, 'ميل يمين'],
  [/انحرف يساراً/g, 'ميل شمال'],
  [/استدر للخلف من اليمين/g, 'لف وارجع من اليمين'],
  [/استدر للخلف من اليسار/g, 'لف وارجع من الشمال'],
  [/استدر للخلف يساراً/g, 'لف وارجع شمال'],
  [/استدر للخلف يميناً/g, 'لف وارجع يمين'],
  [/استدر للخلف/g, 'لف وارجع'],
  [/اتجه يميناً عند التفرع/g, 'خليك يمين عند المفرق'],
  [/اتجه يساراً عند التفرع/g, 'خليك شمال عند المفرق'],
  [/الزم المسار الأيمن/g, 'خليك في الحارة اليمين'],
  [/الزم المسار الأيسر/g, 'خليك في الحارة الشمال'],
  [/الزم اليمين للبقاء على/g, 'خليك على اليمين عشان تفضل على'],
  [/الزم اليسار للبقاء على/g, 'خليك على الشمال عشان تفضل على'],
  [/الزم اليمين/g, 'خليك على اليمين'],
  [/الزم اليسار/g, 'خليك على الشمال'],
  [/تابع السير للأمام نحو/g, 'كمّل طوالي ناحية'],
  [/تابع السير للأمام/g, 'كمّل طوالي'],
  [/تابع السير على الطريق/g, 'كمّل على الطريق'],
  [/تابع السير عبر/g, 'كمّل على'],
  [/تابع السير على/g, 'كمّل على'],
  [/تابع السير إلى/g, 'كمّل على'],
  [/تابع السير/g, 'كمّل'],
  [/سر للأمام/g, 'كمّل طوالي'],
  [/انطلق باتجاه المسار/g, 'اطلع على الطريق'],
  [/انطلق باتجاه/g, 'اطلع ناحية'],
  [/اتجه نحو/g, 'روح ناحية'],
  [/اتجه يميناً/g, 'خش يمين'],
  [/اتجه يساراً/g, 'خش شمال'],
  [/اتبع اللوحات الإرشادية نحو/g, 'امشي مع اليافطات ناحية'],
  [/اندمج في الطريق الرئيسي/g, 'ادخل على الطريق الرئيسي'],
  [/اندمج في الطريق/g, 'ادخل على الطريق'],
  [/اندمج في/g, 'ادخل على'],
  [/للاندماج في/g, 'عشان تدخل على'],
  [/للبقاء على/g, 'عشان تفضل على'],
  [/عند التفرع/g, 'عند المفرق'],
  [/على اليسار/g, 'على الشمال'],
  [/باتجاه/g, 'ناحية'],
  [/ستصل إلى الوجهة/g, 'هتوصل خلاص'],
  [/وصلت إلى الوجهة/g, 'وصلت خلاص'],
  [/طريق برسوم جزئية/g, 'طريق فيه بوابة رسوم'],
  [/طريق برسوم/g, 'طريق برسوم'],
];

export function toEgyptianSpokenInstruction(arabicInstruction: string): string {
  let out = arabicInstruction.replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of EGYPTIAN_SPOKEN_RULES) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export const MISTER_TITLE = 'مستر';

export function stripMisterPrefix(raw?: string | null): string {
  let out = (raw ?? '').replace(/\s+/g, ' ').trim();
  // Remove any repeated leading "مستر" or "mr." so the prefix is never duplicated
  const prefixRe = /^(?:مستر|mr\.?)(?:[\s.:،\-]+|$)/i;
  while (prefixRe.test(out)) {
    out = out.replace(prefixRe, '').trim();
  }
  return out.slice(0, 35);
}

export function formatMisterName(raw?: string | null): string {
  const bare = stripMisterPrefix(raw);
  return bare ? `${MISTER_TITLE} ${bare}` : '';
}

