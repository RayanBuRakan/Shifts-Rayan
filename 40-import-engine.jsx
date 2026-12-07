/* ============================================================
   Smart schedule import engine
   Google Sheets · Excel/CSV · pasted table
   ============================================================ */
const EN_MONTHS = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3,
  may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7,
  september: 8, sep: 8, sept: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11
};
const AR_MONTHS = {
  "يناير": 0, "جانفي": 0, "فبراير": 1, "فيفري": 1, "مارس": 2, "ابريل": 3, "ابريل": 3,
  "مايو": 4, "ماي": 4, "يونيو": 5, "جوان": 5, "يوليو": 6, "جويليه": 6, "اغسطس": 7,
  "اوت": 7, "سبتمبر": 8, "اكتوبر": 9, "نوفمبر": 10, "ديسمبر": 11
};

function cleanRows(rows) {
  if (!Array.isArray(rows)) return [];
  const out = rows.map((r) => (Array.isArray(r) ? r.map((c) => c == null ? "" : String(c).trim()) : []));
  while (out.length && out[out.length - 1].every((c) => !c)) out.pop();
  while (out.length && out[0].every((c) => !c)) out.shift();
  return out;
}

function parseDelimitedText(text) {
  const raw = String(text || "").replace(/\r\n?/g, "\n").trim();
  if (!raw) return [];
  const firstLine = raw.split("\n").find((l) => l.trim()) || "";
  let delimiter = "\t";
  const tabs = (firstLine.match(/\t/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  const semis = (firstLine.match(/;/g) || []).length;
  if (tabs === 0 && commas === 0 && semis === 0) {
    if (/\s{2,}/.test(firstLine)) {
      return raw.split("\n").map((line) => line.trim().split(/\s{2,}/).map((c) => c.trim()));
    }
    delimiter = ",";
  } else if (commas >= tabs && commas >= semis) delimiter = ",";
  else if (semis > commas && semis > tabs) delimiter = ";";

  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quoted) {
      if (ch === '"' && raw[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else {
      if (ch === '"') quoted = true;
      else if (ch === delimiter) { row.push(field.trim()); field = ""; }
      else if (ch === "\n") { row.push(field.trim()); rows.push(row); row = []; field = ""; }
      else field += ch;
    }
  }
  row.push(field.trim());
  rows.push(row);
  return cleanRows(rows);
}

function googleSheetCsvUrl(url) {
  const input = String(url || "").trim();
  if (!input) return "";
  let id = "";
  let gid = "";
  try {
    const u = new URL(input);
    if (u.hostname.includes("docs.google.com")) {
      const m = u.pathname.match(/\/spreadsheets\/d\/([^/]+)/);
      id = m ? m[1] : "";
      gid = u.searchParams.get("gid") || (u.hash.match(/gid=(\d+)/) || [])[1] || "";
    }
  } catch (e) {
    const m = input.match(/\/spreadsheets\/d\/([^/]+)/);
    id = m ? m[1] : "";
    const g = input.match(/[?&#]gid=(\d+)/);
    gid = g ? g[1] : "";
  }
  if (!id) return input;
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}

async function fetchGoogleSheetCsv(url) {
  const csvUrl = googleSheetCsvUrl(url);
  if (!csvUrl) throw new Error("ضع رابط Google Sheets أولاً.");
  const res = await fetch(csvUrl, { method: "GET", mode: "cors", credentials: "omit" });
  if (!res.ok) throw new Error(`تعذّر جلب الملف (رمز ${res.status}). تأكد أن الرابط عام.`);
  const text = await res.text();
  if (/^\s*<!doctype html/i.test(text) || /<html/i.test(text.slice(0, 200))) {
    throw new Error("أعاد Google صفحة ويب بدلاً من CSV. اجعل الملف عاماً أو استخدم «لصق الجدول».");
  }
  return parseDelimitedText(text);
}

function doctorNameTokens(name) {
  const n = normalizeArabic(String(name || "").replace(/^د\.?\s*/i, "").replace(/\bdr\.?\b/gi, "")).trim();
  return n.split(/\s+/).filter((t) => t.length > 1);
}

function cellMatchesDoctor(cell, tokens, fullName) {
  const value = normalizeArabic(cell);
  if (!value) return false;
  if (fullName && value.includes(fullName)) return true;
  if (!tokens.length) return false;
  const hits = tokens.filter((t) => value.includes(t)).length;
  return hits >= Math.min(tokens.length, 2);
}

function parseShiftValue(raw, colorType) {
  if (raw == null) return null;
  const original = String(raw).trim();
  if (!original) return null;
  let s = normalizeArabic(original).toUpperCase();
  if (!s || s.length > 40) return null;

  // Ignore obvious dates/times and header labels.
  if (/^\d{1,4}[\/\-.]\d{1,2}/.test(s) || /^\d{1,2}:\d{2}/.test(s)) return null;
  if (/^(الاسم|اسم|الطبيب|doctor|name|date|التاريخ|اليوم|day|shift|المناوبه|المناوبة)$/.test(s)) return null;

  let code = null;
  if (/\bTL\b/.test(s)) code = "TL";
  else if (/\bC2\b/.test(s)) code = "C2";
  else if (/\bC3\b/.test(s)) code = "C3";
  else if (/(^|[^A-Z0-9])T([^A-Z0-9]|$)/.test(s) && !/^(T)$/.test(s)) code = "T";
  else if (/^(T)$/.test(s)) code = "T";

  let body = s
    .replace(/\bTL\b/g, " ")
    .replace(/\bC[23]\b/g, " ")
    .replace(/(^|[^A-Z0-9])T([^A-Z0-9]|$)/g, " ")
    .replace(/[\/|,،;+·•()\[\]]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = body.split(" ").filter(Boolean);
  const has = (...list) => tokens.some((t) => list.includes(t));
  const compact = body.replace(/\s+/g, "");

  // Numbered variants such as D1, M2, E1, N3.
  const numbered = tokens.find((t) => /^[DMEN]\d{1,2}$/.test(t)) || (/^[DMEN]\d{1,2}$/.test(compact) ? compact : null);
  if (numbered) {
    const letter = numbered[0];
    return { type: letter === "D" || letter === "M" ? "D" : letter === "E" ? "E" : "N", code };
  }

  if (has("OFF", "AL", "A/L", "REST", "VAC", "O", "R", "اجازه", "اجازة", "راحه", "راحة", "عطله", "عطلة", "اوف", "أوف", "غ")) {
    return { type: "OFF", code: null };
  }
  if (has("N", "NIGHT", "NIGHTS", "NOCTURNAL", "ليلي", "ليل", "ليله", "ليلة", "ن") || compact === "NIGHT") {
    return { type: "N", code };
  }
  if (has("E", "EVENING", "EVE", "EVEN", "PM", "مسائي", "مساء", "مساي", "م") || compact === "EVENING") {
    return { type: "E", code };
  }
  if (has("D", "M", "MORNING", "MORN", "AM", "DAY", "DAYSHIFT", "صباحي", "صباح", "صباحا", "ص") || compact === "MORNING") {
    return { type: "D", code };
  }
  if (code) return { type: colorType || "D", code };
  if (colorType) return { type: colorType, code: null };
  return null;
}

function findMonthAnchor(rows, uptoRow, fallback) {
  let result = { ...fallback };
  for (let r = Math.min(uptoRow, rows.length - 1); r >= 0; r--) {
    for (let c = 0; c < rows[r].length; c++) {
      const cell = normalizeArabic(rows[r][c]);
      if (!cell) continue;
      const lower = cell.toLowerCase();
      let month = null;
      for (const [key, idx] of Object.entries(AR_MONTHS)) {
        if (cell.includes(key)) { month = idx; break; }
      }
      if (month === null) {
        for (const [key, idx] of Object.entries(EN_MONTHS)) {
          if (new RegExp(`(^|[^a-z])${key}([^a-z]|$)`).test(lower)) { month = idx; break; }
        }
      }
      if (month !== null) {
        const yearMatch = cell.match(/20\d{2}/);
        result = { year: yearMatch ? Number(yearMatch[0]) : fallback.year, month };
        return result;
      }
    }
  }
  return result;
}

function excelSerialToDate(serial) {
  if (typeof serial !== "number" || !isFinite(serial) || serial < 20000 || serial > 80000) return null;
  const utcDays = Math.floor(serial - 25569);
  const utcValue = utcDays * 86400;
  const d = new Date(utcValue * 1000);
  return isNaN(d.getTime()) ? null : new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function parseDateCell(value, anchor) {
  if (value == null || value === "") return null;
  if (value instanceof Date && !isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  if (typeof value === "number") {
    if (Number.isInteger(value) && value >= 1 && value <= 31) {
      return new Date(anchor.year, anchor.month, value);
    }
    return excelSerialToDate(value);
  }
  const raw = String(value).trim();
  if (!raw || /^\d{1,2}:\d{2}/.test(raw)) return null;

  let m = raw.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

  m = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    return new Date(year, Number(m[2]) - 1, Number(m[1]));
  }

  m = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 1 && a <= 31 && b >= 1 && b <= 12) return new Date(anchor.year, b - 1, a);
    if (b >= 1 && b <= 31 && a >= 1 && a <= 12) return new Date(anchor.year, a - 1, b);
  }

  if (/^\d{1,2}$/.test(raw)) {
    const day = Number(raw);
    if (day >= 1 && day <= 31) return new Date(anchor.year, anchor.month, day);
  }

  const lower = normalizeArabic(raw).toLowerCase();
  let month = null;
  let day = null;
  for (const [name, idx] of Object.entries(AR_MONTHS)) {
    if (lower.includes(name)) { month = idx; break; }
  }
  if (month === null) {
    for (const [name, idx] of Object.entries(EN_MONTHS)) {
      if (new RegExp(`(^|[^a-z])${name}([^a-z]|$)`).test(lower)) { month = idx; break; }
    }
  }
  const dayMatch = lower.match(/(?:^|\s)(\d{1,2})(?:\s|$|,|،)/) || lower.match(/(\d{1,2})/);
  if (dayMatch) day = Number(dayMatch[1]);
  const yearMatch = lower.match(/20\d{2}/);
  if (month !== null && day && day <= 31) {
    return new Date(yearMatch ? Number(yearMatch[0]) : anchor.year, month, day);
  }

  // Strings such as "Mon 7" or "7 Sat" where weekday is present.
  if (WEEKDAYS_AR.some((w) => lower.includes(normalizeArabic(w)))) {
    const n = lower.match(/\d{1,2}/);
    if (n && Number(n[0]) >= 1 && Number(n[0]) <= 31) return new Date(anchor.year, anchor.month, Number(n[0]));
  }
  return null;
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return { h: h * 360, s, l };
}

function colorTypeFromStyle(cell) {
  if (!cell || !cell.s) return null;
  const s = cell.s;
  const candidates = [
    s.fgColor, s.bgColor,
    s.fill && s.fill.fgColor, s.fill && s.fill.bgColor,
    s.font && s.font.color
  ].filter(Boolean);
  for (const c of candidates) {
    let rgb = c.rgb || c.argb;
    if (!rgb) continue;
    rgb = String(rgb).replace(/^#/, "");
    if (rgb.length === 8) rgb = rgb.slice(2);
    if (!/^[0-9a-f]{6}$/i.test(rgb)) continue;
    const r = parseInt(rgb.slice(0, 2), 16);
    const g = parseInt(rgb.slice(2, 4), 16);
    const b = parseInt(rgb.slice(4, 6), 16);
    const { h, s: sat, l } = rgbToHsl(r, g, b);
    if (l > 0.985 || l < 0.18 || sat < 0.12) continue;
    if (h >= 65 && h <= 175) return "D";
    if (h >= 18 && h < 65) return "E";
    if (h >= 175 && h <= 275) return "N";
    if (h > 330 || h < 18) return "E";
    if (sat < 0.18) return "OFF";
  }
  return null;
}

function findDoctorCell(rows, doctorName) {
  const tokens = doctorNameTokens(doctorName);
  const fullName = normalizeArabic(String(doctorName || "").replace(/^د\.?\s*/i, "").trim());
  if (!tokens.length) return null;
  const matches = [];
  rows.forEach((row, r) => {
    row.forEach((cell, c) => {
      if (!cellMatchesDoctor(cell, tokens, fullName)) return;
      const rowShiftCount = row.slice(c + 1).filter((x) => parseShiftValue(x)).length;
      let colShiftCount = 0;
      for (let rr = r + 1; rr < Math.min(rows.length, r + 80); rr++) {
        if (rows[rr][c] && parseShiftValue(rows[rr][c])) colShiftCount++;
      }
      matches.push({ r, c, value: cell, rowShiftCount, colShiftCount });
    });
  });
  if (!matches.length) return null;
  matches.sort((a, b) => Math.max(b.rowShiftCount, b.colShiftCount) - Math.max(a.rowShiftCount, a.colShiftCount));
  const best = matches[0];
  const orientation = best.colShiftCount > best.rowShiftCount ? "column" : "row";
  return { ...best, orientation };
}

function inferHeaderRow(rows, doctorRow, doctorCol, anchor) {
  let best = null;
  for (let r = Math.max(0, doctorRow - 5); r < doctorRow; r++) {
    const row = rows[r] || [];
    let count = 0;
    for (let c = doctorCol + 1; c < row.length; c++) {
      if (parseDateCell(row[c], anchor)) count++;
    }
    if (!best || count > best.count || (count === best.count && r > best.r)) best = { r, count };
  }
  return best && best.count >= 2 ? best.r : -1;
}

function parseRowOrientation(rows, doc, anchor, getStyle, doctorName) {
  const monthAnchor = findMonthAnchor(rows, doc.r, anchor);
  const headerRow = inferHeaderRow(rows, doc.r, doc.c, monthAnchor);
  const header = headerRow >= 0 ? rows[headerRow] : [];
  const result = [];
  let seq = 0;

  const row = rows[doc.r] || [];
  for (let c = doc.c + 1; c < row.length; c++) {
    let date = header[c] ? parseDateCell(header[c], monthAnchor) : null;
    if (!date) date = addDays(new Date(anchor.year, anchor.month, 1), seq);
    seq++;
    const cell = getStyle ? getStyle(doc.r, c) : null;
    const colorType = colorTypeFromStyle(cell);
    const parsed = parseShiftValue(row[c], colorType);
    if (!parsed) continue;
    result.push({
      date: keyOf(date), type: parsed.type, code: parsed.code || null,
      raw: String(row[c]), colorType
    });
  }
  return { result, headerRow, monthAnchor, orientation: "row" };
}

function parseColumnOrientation(rows, doc, anchor, getStyle) {
  let bestDateCol = 0, bestCount = -1;
  for (let c = 0; c < Math.min(6, rows[doc.r]?.length || 0); c++) {
    if (c === doc.c) continue;
    let count = 0;
    for (let r = doc.r + 1; r < rows.length; r++) {
      if (parseDateCell(rows[r]?.[c], anchor)) count++;
    }
    if (count > bestCount) { bestCount = count; bestDateCol = c; }
  }
  const result = [];
  let seq = 0;
  for (let r = doc.r + 1; r < rows.length; r++) {
    const rawDate = rows[r]?.[bestDateCol];
    let date = parseDateCell(rawDate, anchor);
    if (!date) date = addDays(new Date(anchor.year, anchor.month, 1), seq);
    seq++;
    const cell = getStyle ? getStyle(r, doc.c) : null;
    const colorType = colorTypeFromStyle(cell);
    const parsed = parseShiftValue(rows[r]?.[doc.c], colorType);
    if (!parsed) continue;
    result.push({ date: keyOf(date), type: parsed.type, code: parsed.code || null, raw: String(rows[r][doc.c]), colorType });
  }
  return { result, orientation: "column", dateColumn: bestDateCol };
}

function parseRepeatedDoctorRows(rows, doctorName, anchor, getStyle) {
  const tokens = doctorNameTokens(doctorName);
  const fullName = normalizeArabic(String(doctorName || "").replace(/^د\.?\s*/i, "").trim());
  const result = [];
  rows.forEach((row, r) => {
    if (!row.some((c) => cellMatchesDoctor(c, tokens, fullName))) return;
    let date = null, dateCol = -1;
    for (let c = 0; c < row.length; c++) {
      date = parseDateCell(row[c], anchor);
      if (date) { dateCol = c; break; }
    }
    if (!date) return;
    for (let c = 0; c < row.length; c++) {
      if (c === dateCol) continue;
      if (cellMatchesDoctor(row[c], tokens, fullName)) continue;
      const colorType = colorTypeFromStyle(getStyle ? getStyle(r, c) : null);
      const parsed = parseShiftValue(row[c], colorType);
      if (parsed) {
        result.push({ date: keyOf(date), type: parsed.type, code: parsed.code || null, raw: String(row[c]), colorType });
        break;
      }
    }
  });
  return result;
}

function dedupeShifts(list) {
  const map = new Map();
  list.forEach((s) => {
    if (!s.date) return;
    map.set(s.date, s);
  });
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function parseScheduleRows(inputRows, options = {}) {
  const rows = cleanRows(inputRows);
  const doctorName = options.doctorName || "";
  const anchorKey = options.anchorKey || monthKey(new Date());
  const [yearStr, monthStr] = anchorKey.split("-");
  const anchor = { year: Number(yearStr) || new Date().getFullYear(), month: clamp((Number(monthStr) || 1) - 1, 0, 11) };
  const getStyle = options.getStyle || null;

  if (!rows.length) return { ok: false, error: "الجدول فارغ أو غير مقروء." };
  if (!doctorName.trim()) return { ok: false, error: "اكتب اسم الطبيب للبحث عنه داخل الجدول." };

  const doc = findDoctorCell(rows, doctorName);
  let parsed = { result: [], orientation: "row" };
  let headerRow = -1;
  let monthAnchor = anchor;

  if (doc) {
    if (doc.orientation === "row") {
      parsed = parseRowOrientation(rows, doc, anchor, getStyle, doctorName);
      headerRow = parsed.headerRow;
      monthAnchor = parsed.monthAnchor;
    } else {
      parsed = parseColumnOrientation(rows, doc, anchor, getStyle);
    }
  }

  // Schedules that repeat one row per date (date | doctor | shift) parse better
  // row-by-row than by following a single doctor cell horizontally.
  const repeated = parseRepeatedDoctorRows(rows, doctorName, anchor, getStyle);
  let shifts = parsed.result;
  if (repeated.length >= 2 && repeated.length > shifts.length) {
    shifts = repeated;
    parsed = { ...parsed, orientation: "repeated", result: repeated };
  }
  if (!shifts.length) {
    shifts = repeated;
    if (shifts.length) parsed.orientation = "repeated";
  }
  shifts = dedupeShifts(shifts);
  if (!shifts.length) {
    const sampleNames = [];
    rows.slice(0, 30).forEach((r) => {
      [0, 1, 2].forEach((c) => {
        const v = String(r[c] || "").trim();
        if (v && v.length > 4 && v.length < 45 && !parseShiftValue(v) && !parseDateCell(v, anchor) && !sampleNames.includes(v)) sampleNames.push(v);
      });
    });
    return {
      ok: false,
      error: "لم نعثر على ورديات مطابقة لاسم الطبيب. تأكد من كتابة الاسم كما يظهر في الجدول، أو جرّب لصق نطاق يحتوي اسمك.",
      sampleNames: sampleNames.slice(0, 8),
      doctorFound: !!doc
    };
  }

  return {
    ok: true,
    doctorFound: true,
    doctorCell: doc?.value || doctorName,
    orientation: parsed.orientation,
    headerRow,
    monthAnchor,
    shifts,
    matchCount: shifts.length,
    sourceCount: options.sourceLabel || ""
  };
}

function parseWorkbookBuffer(buffer, options) {
  if (!window.XLSX) throw new Error("مكتبة قراءة Excel غير محمّلة.");
  const wb = XLSX.read(buffer, { type: "array", cellDates: true, cellStyles: true, cellNF: true, cellText: true });
  let best = null;
  const sheetResults = [];
  wb.SheetNames.forEach((sheetName) => {
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws["!ref"]) return;
    let rows = [];
    try {
      rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "", blankrows: false });
    } catch (e) {
      rows = [];
    }
    if (!cleanRows(rows).length) return;
    const getStyle = (r, c) => {
      try {
        const addr = XLSX.utils.encode_cell({ r, c });
        return ws[addr] || null;
      } catch (e) { return null; }
    };
    const res = parseScheduleRows(rows, { ...options, getStyle, sourceLabel: sheetName });
    sheetResults.push({ sheetName, result: res, rows });
    if (res.ok && (!best || res.shifts.length > best.result.shifts.length)) {
      best = { sheetName, result: res, rows };
    }
  });
  if (!best) {
    const failure = sheetResults.find((s) => !s.result.ok)?.result || { error: "لم نجد جدولاً يحتوي ورديات مطابقة." };
    return { ...failure, ok: false, sheets: sheetResults.map((s) => s.sheetName) };
  }
  return { ...best.result, sheetName: best.sheetName, sheets: wb.SheetNames };
}
