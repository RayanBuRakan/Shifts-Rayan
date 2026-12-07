/* ============================================================
   Calendar, shift editor, rotation editor
   ============================================================ */
function shiftEndLabel(key, type, times) {
  if (!type || type === "OFF") return "—";
  const t = (times && times[type]) || DEFAULT_TIMES[type];
  if (!t) return "—";
  const start = parseKey(key);
  const [h, m] = String(t.start).split(":").map(Number);
  start.setHours(h || 0, m || 0, 0, 0);
  const end = new Date(start.getTime() + (Number(t.hours) || 0) * 3600000);
  return `${timeLabelFromString(t.start)} — ${timeLabel(end)}${end.getDate() !== start.getDate() ? " (+يوم)" : ""}`;
}

function CalendarPage({ state, setState, now, showToast, openShiftModal, openRotationModal, navigate }) {
  const todayKey = keyOf(now);
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const currentRot = currentRotation(state, now);
  const [yearStart, yearEnd] = state.rotations.length ? [state.rotations[0].start, state.rotations[12].end] : ["", ""];

  const summary = useMemo(() => {
    let work = 0, nights = 0, off = 0, total = 0;
    state.rotations.forEach((r) => {
      for (let i = 0; i < r.days; i++) {
        const k = addDaysKey(r.start, i);
        const a = getAssignment(state, k);
        total++;
        if (!a || a.type === "OFF") off++;
        else {
          work++;
          if (a.type === "N") nights++;
        }
      }
    });
    return { work, nights, off, total };
  }, [state.shifts, state.rotations]);

  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const leading = monthStart.getDay();
  const gridStart = addDays(monthStart, -leading);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const monthShiftList = cells.filter((d) => isSameMonth(d, cursor) && getAssignment(state, keyOf(d)));
  const monthWork = monthShiftList.filter((d) => getType(state, keyOf(d)) !== "OFF").length;

  const moveMonth = (delta) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));
  const goToday = () => setCursor(new Date(now.getFullYear(), now.getMonth(), 1));

  return (
    <div className="animate-page">
      <div className="flex flex-col gap-4 pt-6 pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2 eyebrow"><Icon name="CalendarRange" size={13} /> السنة العملية {yearStart ? `${parseKey(yearStart).getFullYear()} / ${parseKey(yearEnd).getFullYear()}` : ""}</div>
          <h1 className="display-title text-[25px] sm:text-[30px] leading-tight mt-1.5">الجدول السنوي</h1>
          <p className="text-[12px] muted mt-1.5">١٣ روتيشن · من ١ أكتوبر إلى ٣٠ سبتمبر · كل الأوقات قابلة للتخصيص</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary btn-sm" onClick={() => navigate("import")}>
            <Icon name="FileSpreadsheet" size={14} /> استيراد ذكي
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => currentRot && openRotationModal(currentRot)} disabled={!currentRot}>
            <Icon name="Settings2" size={14} /> توقيتات الروتيشن
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Icon name="Printer" size={14} /> طباعة
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
        <div className="panel flex items-center gap-3 px-4 py-3">
          <span className="icon-box icon-box-sm" style={{ background: "var(--d-soft)", color: "var(--d-text)" }}><Icon name="Stethoscope" size={15} /></span>
          <div><p className="text-[9.5px] muted">ورديات السنة</p><p className="num text-[18px] font-semibold leading-none mt-1">{summary.work}</p></div>
        </div>
        <div className="panel flex items-center gap-3 px-4 py-3">
          <span className="icon-box icon-box-sm" style={{ background: "var(--n-soft)", color: "var(--n-text)" }}><Icon name="MoonStar" size={15} /></span>
          <div><p className="text-[9.5px] muted">الليالي</p><p className="num text-[18px] font-semibold leading-none mt-1">{summary.nights}</p></div>
        </div>
        <div className="panel flex items-center gap-3 px-4 py-3">
          <span className="icon-box icon-box-sm" style={{ background: "var(--e-soft)", color: "var(--e-text)" }}><Icon name="Coffee" size={15} /></span>
          <div><p className="text-[9.5px] muted">أيام الراحة</p><p className="num text-[18px] font-semibold leading-none mt-1">{summary.off}</p></div>
        </div>
        <div className="panel flex items-center gap-3 px-4 py-3">
          <span className="icon-box icon-box-sm" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}><Icon name="CalendarDays" size={15} /></span>
          <div><p className="text-[9.5px] muted">أيام السنة</p><p className="num text-[18px] font-semibold leading-none mt-1">{summary.total}</p></div>
        </div>
      </div>

      <div className="panel panel-pad mb-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <SectionHead icon="Route" title="خط الروتيشنات" subtitle="اضغط أي روتيشن لتعديل اسمه وتوقيتاته" />
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] muted"><Icon name="MoveHorizontal" size={13} /> اسحب للاستعراض</span>
        </div>
        <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-thin" style={{ scrollbarWidth: "thin" }}>
          {state.rotations.map((r) => {
            const s = rotationStats(state, r, now);
            const isCurrent = currentRot && currentRot.id === r.id;
            return (
              <button key={r.id} onClick={() => openRotationModal(r)} className={`rotation-card ${isCurrent ? "current" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="num text-[10px] font-semibold" style={{ color: r.color }}>{String(r.index).padStart(2, "0")}</span>
                  {isCurrent ? <span className="text-[8.5px] font-semibold px-1.5 py-0.5 rounded-full" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>الحالي</span> : <span className="text-[8.5px] faint">{s.completed}%</span>}
                </div>
                <p className="text-[12px] font-semibold mt-1.5 truncate">{r.name}</p>
                <p className="text-[9px] muted mt-0.5 truncate">{r.hospital}</p>
                <div className="mt-2"><MiniProgress value={s.completed} color={r.color} height={3} /></div>
                <div className="flex items-center justify-between mt-2 text-[8.5px] faint">
                  <span className="num">{arabicDate(r.start, { short: true })}</span>
                  <span className="num">{arabicDate(r.end, { short: true })}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center gap-2">
            <button className="btn btn-secondary btn-icon btn-sm" onClick={() => moveMonth(1)} aria-label="الشهر السابق"><Icon name="ChevronRight" size={16} /></button>
            <div className="text-center min-w-[136px]">
              <h2 className="font-display text-[16px] font-semibold">{monthLabel(cursor.getFullYear(), cursor.getMonth())}</h2>
              <p className="text-[9.5px] muted mt-0.5">{monthWork} وردية هذا الشهر</p>
            </div>
            <button className="btn btn-secondary btn-icon btn-sm" onClick={() => moveMonth(-1)} aria-label="الشهر التالي"><Icon name="ChevronLeft" size={16} /></button>
            <button className="btn btn-ghost btn-sm" onClick={goToday}>اليوم</button>
          </div>
          <div className="flex items-center gap-3 text-[10px] muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full dot-D" /> D صباحي</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full dot-E" /> E مسائي</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full dot-N" /> N ليلي</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full dot-OFF" /> راحة</span>
          </div>
        </div>
        <div className="px-2.5 sm:px-4 pb-4 pt-2">
          <div className="calendar-grid">
            {WEEKDAYS_SHORT.map((w) => <div key={w} className="calendar-weekday">{w}</div>)}
          </div>
          <div className="calendar-grid mt-0.5">
            {cells.map((d) => {
              const k = keyOf(d);
              const inMonth = isSameMonth(d, cursor);
              const inYear = k >= yearStart && k <= yearEnd;
              const a = getAssignment(state, k);
              const t = a ? a.type : inYear ? "OFF" : null;
              const isToday = k === todayKey;
              const rot = inYear ? getRotationForDate(state, k) : null;
              const meta = t ? SHIFT_TYPES[t] : null;
              return (
                <button
                  key={k}
                  onClick={() => inYear && openShiftModal(k)}
                  className={`calendar-day ${!inMonth ? "outside" : ""} ${isToday ? "today" : ""}`}
                  style={{
                    "--rot": rot?.color || "var(--accent)",
                    background: inMonth && inYear && t && t !== "OFF"
                      ? `color-mix(in srgb, var(--${t.toLowerCase()}-soft) 62%, var(--surface-muted))`
                      : undefined
                  }}
                  aria-label={`${arabicDate(k)} — ${t ? SHIFT_TYPES[t].label : "خارج السنة"}`}
                  disabled={!inYear}
                >
                  {rot ? <span className="rotation-mark" /> : null}
                  <div className="flex items-start justify-between gap-1">
                    <span className="day-number">{d.getDate()}</span>
                    {a?.code ? <span className="cal-code">{a.code}</span> : null}
                  </div>
                  {t ? (
                    <div className="cal-day-shift">
                      <span className="cal-shift-line">
                        <span className={`shift-dot dot-${t}`} />
                        <span>{t === "OFF" ? "راحة" : `${meta.label} · ${meta.short}`}</span>
                      </span>
                      {t !== "OFF" ? <span className="text-[8.5px] faint hidden sm:block">{timeLabelFromString(getTimes(state, k)[t]?.start)}</span> : null}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t text-[10px] muted" style={{ borderColor: "var(--border)" }}>
          <span className="inline-flex items-center gap-1.5"><Icon name="MousePointerClick" size={12} /> انقر على أي يوم لتعديل الشفت فوراً</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-1 w-4 rounded-full" style={{ background: "var(--accent)" }} /> شريط لون الروتيشن الحالي</span>
        </div>
      </div>
    </div>
  );
}

function ShiftEditorModal({ state, setState, dateKey, open, onClose, showToast }) {
  const [type, setType] = useState("OFF");
  const [code, setCode] = useState("");
  useEffect(() => {
    if (!open || !dateKey) return;
    const a = getAssignment(state, dateKey);
    setType(a?.type || "OFF");
    setCode(a?.code || "");
  }, [open, dateKey, state.shifts]);
  if (!open || !dateKey) return null;
  const rot = getRotationForDate(state, dateKey);
  const times = getTimes(state, dateKey);
  const currentPatients = dayPatients(state, dateKey);
  const currentProcs = procedureTotal(dayProcedures(state, dateKey));

  const save = () => {
    setState((prev) => ({
      ...prev,
      shifts: { ...prev.shifts, [dateKey]: { type, ...(code && type !== "OFF" ? { code } : {}) } }
    }));
    showToast(`تم تحديث ${arabicDate(dateKey, { short: true })} إلى ${SHIFT_TYPES[type].label}.`, "CalendarCheck2");
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose} title="تعديل الشفت" subtitle={`${arabicDate(dateKey)} · ${rot ? rot.name : "خارج الروتيشن"}`} icon="CalendarClock"
      footer={<><button className="btn btn-secondary" onClick={onClose}>إلغاء</button><button className="btn btn-primary" onClick={save}><Icon name="Check" size={15} /> حفظ التعديل</button></>}
    >
      <div className="grid grid-cols-2 gap-2.5">
        {["D", "E", "N", "OFF"].map((t) => {
          const m = SHIFT_TYPES[t];
          const active = type === t;
          return (
            <button
              key={t}
              onClick={() => { setType(t); if (t === "OFF") setCode(""); }}
              className="rounded-2xl p-3.5 text-right transition"
              style={{
                border: `1.5px solid ${active ? "var(--accent)" : "var(--border)"}`,
                background: active ? "var(--accent-softer)" : "var(--surface-solid)",
                boxShadow: active ? "0 0 0 3px var(--accent-soft)" : "none"
              }}
            >
              <div className="flex items-center justify-between">
                <span className="icon-box icon-box-sm" style={{ background: m.soft, color: m.text }}><TypeIcon type={t} size={15} /></span>
                <span className="num text-[10px] font-semibold" style={{ color: active ? "var(--accent)" : "var(--faint)" }}>{t}</span>
              </div>
              <p className="text-[13px] font-semibold mt-2.5">{m.label}</p>
              <p className="text-[10px] muted mt-0.5">{t === "OFF" ? "بدون وردية" : shiftEndLabel(dateKey, t, times)}</p>
            </button>
          );
        })}
      </div>

      {type !== "OFF" ? (
        <div className="mt-4">
          <label className="field-label">رمز منطقة الطوارئ (اختياري)</label>
          <div className="flex flex-wrap gap-1.5">
            <button className={`btn btn-sm ${!code ? "btn-primary" : "btn-secondary"}`} onClick={() => setCode("")}>بدون رمز</button>
            {Object.entries(ZONE_CODES).map(([c, info]) => (
              <button key={c} className={`btn btn-sm ${code === c ? "btn-primary" : "btn-secondary"}`} onClick={() => setCode(c)} title={info.desc}>{c} · {info.label}</button>
            ))}
          </div>
          {code ? <p className="text-[10px] muted mt-2 inline-flex items-center gap-1.5"><Icon name="Siren" size={11} /> {ZONE_CODES[code].desc}</p> : null}
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-3 gap-2">
        <StatTile label="مرضى اليوم" value={currentPatients} icon="Users" />
        <StatTile label="إجراءات" value={currentProcs} icon="Stethoscope" />
        <StatTile label="مدة الشفت" value={type === "OFF" ? "—" : formatHours(times[type]?.hours || 0)} unit="ساعة" icon="Timer" />
      </div>
      <div className="mt-4 rounded-xl px-3 py-2.5 text-[10px] leading-relaxed muted" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
        <span className="inline-flex items-center gap-1.5"><Icon name="Info" size={12} /> أوقات الروتيشن الحالي: صباحي {timeLabelFromString(times.D.start)} · مسائي {timeLabelFromString(times.E.start)} · ليلي {timeLabelFromString(times.N.start)}. يمكن تغييرها من توقيتات الروتيشن.</span>
      </div>
    </Modal>
  );
}

function RotationEditorModal({ rotation, open, onClose, setState, state, now, showToast }) {
  const [name, setName] = useState("");
  const [hospital, setHospital] = useState("");
  const [times, setTimes] = useState(clone(DEFAULT_TIMES));

  useEffect(() => {
    if (!open || !rotation) return;
    setName(rotation.name);
    setHospital(rotation.hospital);
    setTimes(rotationTimes(rotation.times));
  }, [open, rotation]);

  if (!open || !rotation) return null;
  const updateTime = (type, key, value) => {
    setTimes((prev) => ({ ...prev, [type]: { ...prev[type], [key]: value } }));
  };
  const applyAll = () => {
    setState((prev) => ({
      ...prev,
      rotations: prev.rotations.map((r) => ({ ...r, times: clone(times) }))
    }));
    showToast("تم تعميم التوقيتات على الروتيشنات الـ ١٣.", "Layers");
  };
  const save = () => {
    setState((prev) => ({
      ...prev,
      rotations: prev.rotations.map((r) => r.id === rotation.id ? { ...r, name: name.trim() || r.name, hospital: hospital.trim() || r.hospital, times: clone(times) } : r)
    }));
    showToast("تم حفظ إعدادات الروتيشن.", "Route");
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose} title={`الروتيشن ${rotation.index} · ${rotation.name}`} subtitle={`${arabicDate(rotation.start, { short: true })} — ${arabicDate(rotation.end, { short: true })}`} icon="Route"
      footer={<><button className="btn btn-secondary" onClick={applyAll}><Icon name="Layers" size={14} /> تعميم على الكل</button><button className="btn btn-primary" onClick={save}><Icon name="Check" size={15} /> حفظ</button></>}
    >
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="field-label">اسم القسم / الروتيشن</label>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: قلب" />
        </div>
        <div>
          <label className="field-label">المستشفى</label>
          <input className="field" value={hospital} onChange={(e) => setHospital(e.target.value)} placeholder="اسم المستشفى" />
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <div>
          <p className="text-[12.5px] font-medium">توقيتات الشفتات</p>
          <p className="text-[10px] muted mt-0.5">بداية الشفت ومدته لكل نوع. التغيير يُطبّق على أيام هذا الروتيشن.</p>
        </div>
        <span className="shift-chip" style={{ background: "var(--surface-muted)", color: "var(--muted)" }}>{rotationProgressLabel(rotation, now)}</span>
      </div>
      <div className="mt-3 space-y-2">
        {["D", "E", "N"].map((t) => {
          const m = SHIFT_TYPES[t];
          const end = (() => {
            const start = timeToMinutes(times[t].start);
            const mins = start + Number(times[t].hours) * 60;
            return minutesToTime(mins);
          })();
          return (
            <div key={t} className="rounded-2xl p-3.5" style={{ border: "1px solid var(--border)", background: "var(--surface-solid)" }}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="icon-box icon-box-sm" style={{ background: m.soft, color: m.text }}><TypeIcon type={t} size={15} /></span>
                <div className="min-w-[80px]">
                  <p className="text-[12px] font-semibold">{m.label}</p>
                  <p className="text-[9.5px] muted">{t} · {m.english}</p>
                </div>
                <div className="flex-1 grid grid-cols-2 gap-2 min-w-[190px]">
                  <label className="block">
                    <span className="text-[9.5px] muted block mb-1">البداية</span>
                    <input type="time" className="field !min-h-[38px] !text-[12px]" value={times[t].start} onChange={(e) => updateTime(t, "start", e.target.value)} />
                  </label>
                  <label className="block">
                    <span className="text-[9.5px] muted block mb-1">المدة (ساعات)</span>
                    <input type="number" min="1" max="24" step="0.5" className="field !min-h-[38px] !text-[12px]" value={times[t].hours} onChange={(e) => updateTime(t, "hours", clamp(Number(e.target.value), 1, 24))} />
                  </label>
                </div>
                <div className="text-left">
                  <p className="text-[9px] muted">ينتهي</p>
                  <p className="num text-[12px] font-semibold mt-1">{timeLabelFromString(end)}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-2 mt-4">
        <StatTile label="ورديات" value={rotationStats(state, rotation, now).shifts} icon="CalendarDays" />
        <StatTile label="إجمالي الساعات" value={formatHours(rotationStats(state, rotation, now).hours)} unit="ساعة" icon="Clock3" />
        <StatTile label="المرضى" value={rotationStats(state, rotation, now).patients} icon="Users" />
      </div>
      <p className="text-[10px] muted mt-3 leading-relaxed inline-flex items-start gap-1.5">
        <Icon name="Info" size={12} className="mt-0.5 shrink-0" />
        «تعميم على الكل» ينسخ هذه التوقيتات لكل الروتيشنات الـ ١٣. «حفظ» يطبّقها على هذا الروتيشن فقط.
      </p>
    </Modal>
  );
}
