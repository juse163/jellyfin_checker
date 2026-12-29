(function (root) {
  "use strict";

  const boundary = (pattern, flags) =>
    new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, flags);

  // Короткие и однозначные сокращения в релизах (регистр учитывается, чтобы не резать слова вроде Cam или Avo).
  const caseSensitiveTagPatterns = [
    "MVO",
    "AVO",
    "LVO",
    "VO",
    "DUBBED",
    "CAM",
    "TS",
    "HDTV",
    "DV",
    "NF",
    "AMZN",
    "DSNP",
    "ATVP",
    "HMAX",
    "PCOK",
    "AAC",
    "DTS",
    "AC3",
    "EAC3"
  ];

  // Длинные теги и русские обозначения перевода/озвучки.
  const caseInsensitiveTagPatterns = [
    "(?:480|576|720|1080|1440|2160)[pi]",
    "4K",
    "8K",
    "UHD",
    "Ultra[ .-]?HD",
    "Full[ .-]?HD",
    "WEB[ .-]?DL(?:Rip)?",
    "WEB[ .-]?Rip",
    "BDRip",
    "BRRip",
    "BDRemux",
    "REMUX",
    "Blu[ .-]?Ray(?:[ .-]?Rip)?",
    "DVD(?:Rip|Scr)?",
    "DVDRip",
    "HDTV(?:Rip)?",
    "HDRip",
    "HDTS",
    "TELESYNC",
    "CAM[ .-]?Rip",
    "PDTV",
    "SATRip",
    "HDR10(?:\\+|Plus)?",
    "HDR",
    "HLG",
    "Dolby[ .-]?Vision",
    "IMAX",
    "Open[ .-]?Matte",
    "3D",
    "REPACK\\d*",
    "PROPER",
    "RERIP",
    "EXTENDED",
    "UNRATED",
    "THEATRICAL",
    "DIRECTOR'?S[ .-]?CUT",
    "REMASTER(?:ED)?",
    "RESTORED",
    "UNCUT",
    "FINAL[ .-]?CUT",
    "x26[45]",
    "H[ .-]?26[45]",
    "HEVC",
    "AVC",
    "AV1",
    "XviD",
    "DivX",
    "VP9",
    "(?:8|10|12)[ .-]?bit",
    "Hi10P",
    "TrueHD",
    "Atmos",
    "E[ .-]?AC[ .-]?3",
    "AC[ .-]?3",
    "EAC3",
    "AAC",
    "FLAC",
    "MP3",
    "Opus",
    "DTS(?:[ .-]?(?:HD|MA|X))*",
    "Dual[ .-]?(?:Audio|Sound)",
    "Multi[ .-]?Audio",
    "DUB(?:BED)?",
    "SUB(?:S|BED)?",
    "RUS",
    "ENG",
    "дублирован\\p{L}*",
    "дубляж\\p{L}*",
    "озвучк\\p{L}*",
    "многоголос\\p{L}*",
    "одноголос\\p{L}*",
    "двухголос\\p{L}*",
    "трехголос\\p{L}*",
    "трёхголос\\p{L}*",
    "(?:авторск|любительск|профессиональн)\\p{L}*[ .-]+(?:перевод|озвучк)\\p{L}*",
    "перевод(?:а|ом|у)?",
    "субтитр\\p{L}*",
    "HDRezka(?:[ .-]+Studio)?",
    "LostFilm(?:[ .-]+Studio)?",
    "NewStudio",
    "Kubik[ .-]+v[ .-]+Kube",
    "Kubik\\s+в\\s+Kube",
    "BaibaKo",
    "AlexFilm",
    "Jaskier",
    "ColdFilm",
    "TVShows",
    "Gears[ .-]+Media",
    "SOFTBOX",
    "AniLibria",
    "AniDUB",
    "AnimeVost",
    "Crunchyroll",
    "Netflix",
    "Amazon",
    "Hulu",
    "Apple[ .-]?TV\\+?",
    "Disney\\+?",
    "HBO[ .-]?Max",
    "S\\d{1,2}(?:[ .-]*E\\d{1,4})+(?:[ .-]*E\\d{1,4})*",
    "\\d{1,2}x\\d{1,4}(?:[ .-]*-[ .-]*\\d{1,4})?",
    "(?:Season|Сезон)[ .-]*\\d{1,3}",
    "\\d{1,3}\\s*сезон\\p{L}*",
    "(?:Episode|Ep|Серия|Серии)[ .-]*\\d{1,4}(?:\\s*[-–—]\\s*\\d{1,4})?",
    "\\d{1,3}\\s*(?:серия|серии|серий)\\p{L}*"
  ];

  const tagRegexes = [
    boundary(caseSensitiveTagPatterns.join("|"), "gu"),
    boundary(caseInsensitiveTagPatterns.join("|"), "giu"),
    // Каналы звука (5.1, 7.1, 2.0) и записи вроде DD5.1 / DD+7.1.
    /(?<![\p{L}\p{N}])(?:DD\+?|DDP)?[257]\.[01](?![\p{L}\p{N}])/giu
  ];

  const releaseIndicatorRegex =
    /(?:\b(?:480|576|720|1080|1440|2160)p\b|\b(?:4k|8k|uhd)\b|web[ .-]?dl|web[ .-]?rip|bdremux|\bremux\b|bdrip|brrip|blu[ .-]?ray|dvdrip|hdtv|hdrip|hdr(?:10)?\b|x26[45]|h[ .-]?26[45]|hevc)/iu;

  const releaseGroupSuffixRegex =
    /\s*-\s*(?:RARBG|YTS(?:\.MX)?|YIFY|EZTV(?:x\.to)?|GalaxyRG|TGX|MeGusta|GLHF|FLUX|NTb|KiNGS|CASPER|playWEB|PSA|TORRENTGALAXY)\s*$/giu;

  const currentYear = new Date().getFullYear();

  function stripMetadataTokens(value) {
    let result = String(value || "");
    for (const regex of tagRegexes) {
      // Регулярные выражения с флагом g хранят lastIndex — сбрасываем перед каждым вызовом.
      regex.lastIndex = 0;
      result = result.replace(regex, " ");
    }
    return result;
  }

  function removeBasicNoise(value) {
    return String(value || "")
      .normalize("NFKC")
      .replace(/https?:\/\/\S+/giu, " ")
      .replace(/\.(?:mkv|mp4|m4v|avi|mov|wmv|webm|ts)\b/giu, " ")
      .replace(/[™®©]/gu, " ");
  }

  function stripBracketGroups(value) {
    let result = String(value || "");
    const bracketPattern = /[\[(]([^\[\]()]{0,200})[\])]/gu;
    const standaloneYearPattern = /(?<![\p{L}\p{N}])(?:19|20)\d{2}(?![\p{L}\p{N}])/gu;

    // Несколько проходов на случай простых вложенных конструкций в скобках.
    for (let pass = 0; pass < 2; pass += 1) {
      result = result.replace(bracketPattern, (_match, inner) => {
        const withoutYears = inner.replace(standaloneYearPattern, " ");
        if (!stripMetadataTokens(withoutYears).replace(/[\s,;:/|—–.-]/gu, "")) {
          return " ";
        }

        const cleanedInner = stripMetadataTokens(inner)
          .replace(/^[\s,;:/|—–-]+|[\s,;:/|—–-]+$/gu, "")
          .trim();
        return cleanedInner ? ` ${cleanedInner} ` : " ";
      });
    }

    return result;
  }

  function cleanPart(value, sourceForIndicators) {
    const source = sourceForIndicators || value;
    const hadReleaseTags = releaseIndicatorRegex.test(source);

    let prepared = removeBasicNoise(value).replace(releaseGroupSuffixRegex, " ");
    prepared = stripBracketGroups(prepared);
    prepared = stripMetadataTokens(prepared);

    // Точки в именах файлов и подчёркивания превращаем в пробелы; оставшиеся скобки — в границы слов.
    prepared = prepared
      .replace(/[._]/gu, " ")
      .replace(/[\[\](){}]/gu, " ")
      .replace(/[«»“”"]/gu, " ")
      .replace(/[\\/|]/gu, " ")
      .replace(/\s*[,;]\s*/gu, " ")
      .replace(/\s*[-–—]\s+/gu, " ")
      .replace(/\s+[-–—]\s*/gu, " ");

    const tokens = prepared.split(/\s+/u).filter(Boolean);
    const filtered = tokens.filter((token, index) => {
      if (!/^(?:19|20)\d{2}$/u.test(token)) return true;
      const year = Number(token);
      if (index === 0 || year > currentYear + 2) return true;

      const hasTitleWordBefore = tokens
        .slice(0, index)
        .some((previous) => /\p{L}/u.test(previous));
      return !(hasTitleWordBefore && (index === tokens.length - 1 || hadReleaseTags));
    });

    return filtered
      .join(" ")
      .replace(/\s+[-–—]\s+/gu, " ")
      .replace(/\s*:\s*/gu, ": ")
      .replace(/\s{2,}/gu, " ")
      .replace(/^[\s\-–—/|:,.;]+|[\s\-–—/|,.;]+$/gu, "")
      .slice(0, 200)
      .trim();
  }

  function splitRawSegments(raw) {
    const prepared = removeBasicNoise(raw).replace(releaseGroupSuffixRegex, " ");
    const withoutMetadataBrackets = stripBracketGroups(prepared);

    // Сегменты до очистки сохраняют исходные теги рядом с годом для cleanPart.
    const rawParts = String(raw || "")
      .normalize("NFKC")
      .split(/[\/|\n\r]+/u);

    const preparedParts = withoutMetadataBrackets.split(/[\/|\n\r]+/u);

    // Если метаданные в скобках содержали разделители, количество частей могло измениться.
    if (preparedParts.length === rawParts.length) {
      return rawParts.map((part, index) => ({
        raw: part,
        prepared: preparedParts[index]
      }));
    }

    return preparedParts.map((part) => ({ raw: part, prepared: part }));
  }

  function buildSearchQueries(rawText) {
    const raw = String(rawText || "").trim();
    if (!raw) return [];

    const segments = splitRawSegments(raw);
    const queries = [];

    for (const segment of segments) {
      const prepared = stripMetadataTokens(segment.prepared);
      const cleaned = cleanPart(prepared, segment.raw);
      if (!cleaned || !/[\p{L}\p{N}]/u.test(cleaned)) continue;

      if (!queries.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
        queries.push(cleaned);
      }
      if (queries.length >= 3) break;
    }

    return queries;
  }

  function cleanQuery(rawText) {
    const queries = buildSearchQueries(rawText);
    if (queries.length > 0) return queries[0];

    return cleanPart(stripMetadataTokens(String(rawText || "")), rawText);
  }

  const api = {
    cleanQuery,
    buildSearchQueries
  };

  root.JellyfinCleanup = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
