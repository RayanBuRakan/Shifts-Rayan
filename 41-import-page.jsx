/* ============================================================
   Import page
   ============================================================ */
function sampleScheduleRows(now) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const header = ["الطبيب", ...Array.from({ length: days }, (_, i) => String(i + 1))];
  const patterns = [
    ["D", "D", "E", "N", "OFF", "OFF", "D"],
    ["E", "N", "OFF", "D", "D", "OFF", "E"]
  ];
  const doctorRow = ["د. أحمد السالم"];
  const colleagueRow = ["د. ليلى الحربي"];
  for (let i = 0; i < days; i++) {
    doctorRow.push(patterns[0][i % 7]);
    colleagueRow.push(patterns[1][i % 7]);
  }
  return [header, doctorRow, colleagueRow];
}

function ImportPage({ state, setState, now, showToast, navigate }) {
  const [mode, setMode] = useState("link");
  const [link, setLink] = useState("");
  const [paste, setPaste] = useState("");
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [doctorName, setDoctorName] = useState(state.doctor.name);
  const [anchorKey, setAnchorKey] = useState(monthKey(now));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const inputRef = useRef(null);
  const [yearStart, yearEnd] = [state.rotations[0]?.start, state.rotations[12]?.end];

  const sourceTitle = mode === "link" ? "رابط Google Sheets" : mode === "file" ? file?.name || "ملف Excel / CSV" : "نص الجدول";
  const inRange = result?.shifts?.filter((s) => s.date >= yearStart && s.date <= yearEnd) || [];
  const outOfRange = (result?.shifts?.length || 0) - inRange.length;

  const setSample = () => {
    const rows = sampleScheduleRows(now);
    setPaste(rows.map((r) => r.join("\t")).join("\n"));
    setMode("paste");
    setResult(null);
    setError("");
  };

  const onFile = (f) => {
    if (!f) return;
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    if (!["xlsx", "xls", "csv"].includes(ext)) {
      setError("الملف يجب أن يكون بصيغة XLSX أو XLS أو CSV.");
      return;
    }
    setFile(f);
    setMode("file");
    setResult(null);
    setError("");
  };

  const analyze = async () => {
    setError("");
    setResult(null);
    setBusy(true);
    try {
      let parsed;
      const baseOptions = { doctorName, anchorKey };
      if (mode === "link") {
        if (!link.trim()) throw new Error("ضع رابط Google Sheets أولاً.");
        const rows = await fetchGoogleSheetCsv(link);
        parsed = parseScheduleRows(rows, { ...baseOptions, sourceLabel: "Google Sheets" });
        setSourceLabel("Google Sheets");
      } else if (mode === "file") {
        if (!file) throw new Error("اختر ملف Excel أو CSV أولاً.");
        const buffer = await file.arrayBuffer();
        if ((file.name.split(".").pop() || "").toLowerCase() === "csv") {
          const text = new TextDecoder("utf-8").decode(buffer);
          const rows = parseDelimitedText(text);
          parsed = parseScheduleRows(rows, { ...baseOptions, sourceLabel: file.name });
        } else {
          parsed = parseWorkbookBuffer(buffer, baseOptions);
        }
        setSourceLabel(file.name);
      } else {
        if (!paste.trim()) throw new Error("الصق الجدول أولاً أو استخدم النموذج التجريبي.");
        const rows = parseDelimitedText(paste);
        parsed = parseScheduleRows(rows, { ...baseOptions, sourceLabel: "نص ملصق" });
        setSourceLabel("نص ملصق");
      }
      if (!parsed.ok) {
        setError(parsed.error || "تعذّر تحليل الجدول.");
        if (parsed.sampleNames?.length) setResult({ ...parsed, errorShown: true });
        return;
      }
      setResult(parsed);
    } catch (err) {
      let msg = err.message || "حدث خطأ غير متوقع أثناء قراءة الجدول.";
      if (mode === "link" && /fetch|network|Failed|CORS/i.test(msg)) {
        msg = "منع المتصفح الوصول للرابط (CORS). تأكد أن الملف «Anyone with the link» أو انسخ الجدول والصقه في تبويب اللصق.";
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!inRange.length) return;
    setState((prev) => {
      const shifts = { ...prev.shifts };
      inRange.forEach((s) => {
        shifts[s.date] = { type: s.type, ...(s.code ? { code: s.code } : {}) };
      });
      return {
        ...prev,
        shifts,
        meta: {
          ...prev.meta,
          importedAt: new Date().toISOString(),
          importSource: sourceLabel || sourceTitle,
          lastImportCount: inRange.length
        }
      };
    });
    showToast(`تم استيراد ${inRange.length} وردية وتحديث الجدول.`, "FileCheck2");
    setResult(null);
    navigate("calendar");
  };

  const modes = [
    { id: "link", label: "Google Sheets", icon: "Link2", desc: "رابط عام أو CSV" },
    { id: "file", label: "Excel / CSV", icon: "FileSpreadsheet", desc: "قراءة ملف كامل" },
    { id: "paste", label: "لصق الجدول", icon: "ClipboardPaste", desc: "أسرع طريقة" }
  ];

  return (
    <div className="animate-page">
      <section className="pt-6 pb-4">
        <div className="flex flex-wrap items-center gap-2 eyebrow"><Icon name="WandSparkles" size={14} /> محرك الاستيراد الذكي</div>
        <h1 className="display-title text-[25px] sm:text-[30px] leading-tight mt-1.5">استورد جدولك في ثوانٍ</h1>
        <p className="text-[12.5px] muted mt-1.5 max-w-[72ch] leading-relaxed">
          ابحث تلقائياً عن اسمك داخل جدول المناوبات، واستخرج وردياتك مع التعرف على الرموز الطبية والألوان. يدعم Google Sheets، Excel، CSV، أو اللصق المباشر.
        </p>
      </section>

      <div className="grid lg:grid-cols-12 gap-4">
        <div className="panel panel-pad lg:col-span-8">
          <SectionHead icon="FileSpreadsheet" title="مصدر الجدول" subtitle="اختر طريقة الاستيراد المناسبة" />
          <div className="grid grid-cols-3 gap-2.5 mt-4">
            {modes.map((m) => (
              <button key={m.id} onClick={() => { setMode(m.id); setError(""); setResult(null); }} className={`import-source ${mode === m.id ? "active" : ""}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="icon-box icon-box-sm" style={{ background: mode === m.id ? "var(--accent-soft)" : "var(--surface-muted)", color: mode === m.id ? "var(--accent)" : "var(--muted)" }}>
                    <Icon name={m.icon} size={15} />
                  </span>
                  <span className="h-3 w-3 rounded-full border" style={{ borderColor: mode === m.id ? "var(--accent)" : "var(--border-strong)", background: mode === m.id ? "var(--accent)" : "transparent", boxShadow: mode === m.id ? "inset 0 0 0 2px var(--surface-solid)" : "none" }} />
                </div>
                <p className="text-[11.5px] font-semibold mt-2.5">{m.label}</p>
                <p className="text-[9px] muted mt-0.5">{m.desc}</p>
              </button>
            ))}
          </div>

          <div className="mt-4">
            {mode === "link" ? (
              <div>
                <label className="field-label">رابط Google Sheets العام</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 muted"><Icon name="Link2" size={15} /></span>
                    <input className="field !pr-9" dir="ltr" placeholder="https://docs.google.com/spreadsheets/d/..." value={link} onChange={(e) => setLink(e.target.value)} />
                  </div>
                  <button className="btn btn-secondary btn-sm" onClick={() => setLink("")}><Icon name="Eraser" size={13} /> تفريغ</button>
                </div>
                <p className="text-[10px] muted mt-2 leading-relaxed inline-flex items-start gap-1.5">
                  <Icon name="Info" size={11} className="mt-0.5 shrink-0" />
                  يجب أن يكون الملف «Anyone with the link — Viewer». سيُستخدم أول تبويب عام في الملف.
                </p>
              </div>
            ) : mode === "file" ? (
              <div>
                <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                <div
                  className={`drop-zone flex flex-col items-center justify-center text-center px-4 py-8 cursor-pointer ${dragging ? "dragging" : ""}`}
                  onClick={() => inputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); onFile(e.dataTransfer.files?.[0]); }}
                  role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
                >
                  <span className="icon-box icon-box-lg mb-3" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}><Icon name="UploadCloud" size={22} /></span>
                  {file ? (
                    <>
                      <p className="text-[12.5px] font-semibold">{file.name}</p>
                      <p className="text-[10.5px] muted mt-1">{(file.size / 1024).toFixed(0)} كيلوبايت · اضغط للتبديل</p>
                    </>
                  ) : (
                    <>
                      <p className="text-[12.5px] font-semibold">اسحب ملف Excel هنا أو اضغط للاختيار</p>
                      <p className="text-[10.5px] muted mt-1">XLSX · XLS · CSV — حتى ١٠ ميجابايت</p>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="field-label">الصق خلايا الجدول (Tab أو CSV)</label>
                  <button className="text-[10px] inline-flex items-center gap-1" style={{ color: "var(--accent)" }} onClick={setSample}><Icon name="Sparkles" size={11} /> جرّب نموذجاً</button>
                </div>
                <textarea className="field min-h-[132px] font-mono text-[11px]" dir="ltr" placeholder={"الطبيب\t1\t2\t3\t4...\nد. أحمد السالم\tD\tD\tE\tN..."} value={paste} onChange={(e) => setPaste(e.target.value)} />
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 mt-4">
            <div>
              <label className="field-label">اسم الطبيب داخل الجدول</label>
              <div className="relative">
                <span className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: "var(--accent)" }}><Icon name="Search" size={15} /></span>
                <input className="field !pr-9" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="اكتب الاسم كما يظهر في الجدول" />
              </div>
            </div>
            <div>
              <label className="field-label">شهر البداية (عند غياب التواريخ)</label>
              <input type="month" className="field" value={anchorKey} onChange={(e) => setAnchorKey(e.target.value)} />
            </div>
          </div>

          {error ? (
            <div className="mt-4 alert-danger rounded-2xl px-3.5 py-3 text-[11px] leading-relaxed flex items-start gap-2">
              <Icon name="AlertCircle" size={14} className="mt-0.5 shrink-0" />
              <div>
                <p>{error}</p>
                {result?.sampleNames?.length ? (
                  <p className="mt-1.5">أسماء ظهرت في الجدول: <strong>{result.sampleNames.join(" · ")}</strong></p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
            <div className="flex items-center gap-3 text-[10px] muted">
              <span className="inline-flex items-center gap-1"><Icon name="ShieldCheck" size={11} /> يُحفظ محلياً على جهازك</span>
              <span className="hidden sm:inline-flex items-center gap-1"><Icon name="ScanSearch" size={11} /> بحث تلقائي بالاسم</span>
            </div>
            <button className="btn btn-primary btn-lg" onClick={analyze} disabled={busy}>
              {busy ? <Spinner size={16} /> : <Icon name="ScanSearch" size={17} />}
              {busy ? "جارٍ التحليل…" : "قراءة وتحليل الجدول"}
            </button>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="panel panel-pad">
            <SectionHead icon="ListChecks" title="كيف يعمل؟" subtitle="ثلاث خطوات فقط" />
            <div className="mt-4 space-y-3">
              {[
                { n: "1", t: "اختر المصدر", d: "رابط عام، ملف، أو لصق مباشر" },
                { n: "2", t: "ابحث باسمك", d: "الخوارزمية تجد صفك أو عمودك تلقائياً" },
                { n: "3", t: "راجع ثم طبّق", d: "معاينة كاملة قبل أي تغيير" }
              ].map((s) => (
                <div key={s.n} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg num text-[10px] font-semibold" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>{s.n}</span>
                  <div>
                    <p className="text-[11.5px] font-medium">{s.t}</p>
                    <p className="text-[10px] muted mt-0.5">{s.d}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="panel panel-pad">
            <SectionHead icon="Palette" title="الرموز والألوان المدعومة" subtitle="يتعرّف على الرمز أو لون الخلية" />
            <div className="grid grid-cols-2 gap-2 mt-4">
              {["D", "E", "N", "OFF"].map((t) => (
                <div key={t} className="flex items-center gap-2 rounded-xl px-2.5 py-2" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
                  <span className={`h-2.5 w-2.5 rounded-full dot-${t}`} />
                  <span className="text-[10.5px] font-medium">{SHIFT_TYPES[t].label}</span>
                  <span className="num text-[9.5px] faint mr-auto">{t}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-3">
              {Object.entries(ZONE_CODES).map(([c, info]) => (
                <span key={c} className="shift-chip" style={{ background: "var(--surface-muted)", color: "var(--muted)" }}>{c} · {info.label}</span>
              ))}
            </div>
            <p className="text-[9.5px] muted mt-3 leading-relaxed">رموز مثل D/M، E، N، OFF/AL، TL، C2، C3، T — تتعرّف أيضاً على التلوين الأخضر والبرتقالي والأزرق.</p>
          </div>
        </div>
      </div>

      {result?.ok ? (
        <div className="panel panel-pad mt-4 animate-page">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="icon-box icon-box-lg" style={{ background: "var(--d-soft)", color: "var(--d-text)" }}><Icon name="FileCheck2" size={21} /></span>
              <div>
                <h2 className="font-display text-[16px] font-semibold">تم العثور على {result.shifts.length} وردية</h2>
                <p className="text-[10.5px] muted mt-0.5">الطبيب: {result.doctorCell} · المصدر: {result.sheetName || sourceLabel || sourceTitle} · {inRange.length} داخل السنة العملية</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-secondary" onClick={() => setResult(null)}>إلغاء</button>
              <button className="btn btn-primary" onClick={apply} disabled={!inRange.length}><Icon name="CheckCheck" size={15} /> تطبيق {inRange.length} وردية</button>
            </div>
          </div>
          {outOfRange > 0 ? <div className="mt-3 alert-soft rounded-xl px-3 py-2 text-[10px] flex items-center gap-1.5"><Icon name="AlertTriangle" size={12} /> {outOfRange} وردية خارج نطاق السنة العملية ({arabicDate(yearStart, { short: true })} — {arabicDate(yearEnd, { short: true })}) ستُتجاهل.</div> : null}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 mt-4 max-h-[260px] overflow-auto scrollbar-thin pl-1">
            {result.shifts.slice(0, 120).map((s) => {
              const valid = s.date >= yearStart && s.date <= yearEnd;
              return (
                <div key={s.date} className={`rounded-xl px-2 py-2 ${valid ? "" : "opacity-40"}`} style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="num text-[9.5px] font-medium">{arabicDate(s.date, { short: true })}</span>
                    {s.code ? <span className="cal-code">{s.code}</span> : null}
                  </div>
                  <div className="mt-1"><ShiftBadge type={s.type} size="sm" showCode={false} /></div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-[9.5px] muted">
            <span><Icon name="CheckCircle2" size={11} className="inline ml-1" style={{ color: "var(--d-text)" }} /> صف/عمود الطبيب: {result.orientation === "row" ? "صف أفقي" : result.orientation === "column" ? "عمود رأسي" : "سجلات متكررة"}</span>
            <span><Icon name="Palette" size={11} className="inline ml-1" /> تم التعرف على الرموز والألوان حيث توفرت</span>
            <span><Icon name="Clock3" size={11} className="inline ml-1" /> لن تُحذف أي بيانات سريرية موجودة</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
