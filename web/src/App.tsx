import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  api,
  type FarmSummary,
  type FarmType,
  type Person,
  type WorkCard,
} from "./api";
import { formatJalali, formatJalaliDay, toPersianDigits } from "./dates";
import { loadFarmId, loadPersonId, saveFarmId, savePersonId } from "./demoStore";
import { FarmLogo } from "./FarmLogo";
import { applyFarmTheme, FARM_TYPE_LABELS } from "./farmTheme";

function DemoShell({
  people,
  personId,
  setPersonId,
  farms,
  farmId,
  setFarmId,
  children,
  hideFarmSwitch,
}: {
  people: Person[];
  personId: string;
  setPersonId: (id: string) => void;
  farms: FarmSummary[];
  farmId: string | null;
  setFarmId: (id: string | null) => void;
  children: ReactNode;
  hideFarmSwitch?: boolean;
}) {
  const activeFarm = farms.find((f) => f.id === farmId) || null;
  useEffect(() => {
    applyFarmTheme(activeFarm?.type ?? null);
  }, [activeFarm?.type]);

  return (
    <div className="app-shell" dir="rtl">
      <div className="topbar">
        <div className="brand">
          {activeFarm ? <FarmLogo type={activeFarm.type} size={40} /> : <FarmLogo type="mixed" size={40} />}
          <div>
            <h1>سپردن</h1>
            <p>{activeFarm ? activeFarm.name : "مدیریت کار مزرعه"}</p>
          </div>
        </div>
      </div>

      <div className="demo-bar">
        <label className="field">
          <span>شخص نمایشی</span>
          <select
            className="demo-select"
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {!hideFarmSwitch && (
          <label className="field">
            <span>مزرعه فعال</span>
            <select
              className="demo-select"
              value={farmId || ""}
              onChange={(e) => setFarmId(e.target.value || null)}
            >
              <option value="">انتخاب مزرعه…</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {FARM_TYPE_LABELS[f.type]} · {f.role_name_fa}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {children}
    </div>
  );
}

function FarmsHome({
  personId,
  farms,
  setFarmId,
}: {
  personId: string;
  farms: FarmSummary[];
  setFarmId: (id: string) => void;
}) {
  const navigate = useNavigate();

  return (
    <div className="stack">
      <section className="panel">
        <h2>مزرعه‌های من</h2>
        <p className="muted">
          یک مزرعه را باز کنید یا مزرعه تازه‌ای بسازید. نوع مزرعه، لوگو و رنگ را مشخص می‌کند.
        </p>
      </section>

      <div className="stack">
        {farms.map((farm) => (
          <button
            key={farm.id}
            className="farm-card"
            type="button"
            onClick={() => {
              setFarmId(farm.id);
              navigate(`/farm/${farm.id}`);
            }}
          >
            <FarmLogo type={farm.type} size={44} title={farm.name} />
            <div className="meta">
              <strong>{farm.name}</strong>
              <span className="muted">
                {FARM_TYPE_LABELS[farm.type]} · {farm.role_name_fa}
              </span>
              {farm.party_b_name && (
                <span className="chip">
                  سهم {toPersianDigits(farm.revenue_a ?? 50)}/
                  {toPersianDigits(farm.revenue_b ?? 50)} با {farm.party_b_name}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>

      <Link className="btn block" to="/farms/new" style={{ textAlign: "center" }}>
        مزرعه جدید
      </Link>
      <p className="muted">نمایش به‌عنوان: شناسه {personId}</p>
    </div>
  );
}

function CreateFarmPage({
  personId,
  people,
  onCreated,
}: {
  personId: string;
  people: Person[];
  onCreated: (farmId: string) => void;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [type, setType] = useState<FarmType>("orchard");
  const [managerId, setManagerId] = useState("");
  const [revenueA, setRevenueA] = useState(50);
  const [note, setNote] = useState("نصف‌نصف");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const managers = people.filter((p) => p.id !== personId);
  const types = Object.keys(FARM_TYPE_LABELS) as FarmType[];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { id } = await api.createFarm(personId, {
        name,
        type,
        managerId: managerId || null,
        revenueA,
        revenueB: 100 - revenueA,
        shareNote: managerId ? note : undefined,
      });
      onCreated(id);
      navigate(`/farm/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <section className="panel">
        <h2>مزرعه جدید</h2>
        <p className="muted">شما مالک می‌شوید. نوع مزرعه لوگو و تم را می‌سازد.</p>
      </section>

      <section className="panel stack">
        <div className="field">
          <label>نام مزرعه</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>

        <div className="field">
          <label>نوع مزرعه</label>
          <div className="stack">
            {types.map((t) => (
              <button
                key={t}
                type="button"
                className={`type-card ${type === t ? "active" : ""}`}
                onClick={() => setType(t)}
              >
                <FarmLogo type={t} size={40} />
                <div className="meta">
                  <strong>{FARM_TYPE_LABELS[t]}</strong>
                  <span className="muted">{t}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>مدیر (اختیاری)</label>
          <select value={managerId} onChange={(e) => setManagerId(e.target.value)}>
            <option value="">بدون مدیر</option>
            {managers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {managerId && (
          <>
            <div className="field">
              <label>
                سهم درآمد مالک: {toPersianDigits(revenueA)} — مدیر:{" "}
                {toPersianDigits(100 - revenueA)}
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={revenueA}
                onChange={(e) => setRevenueA(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label>یادداشت سهم</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </>
        )}

        {error && <p className="error">{error}</p>}
        <button className="btn" disabled={saving || !name.trim()} type="submit">
          ایجاد مزرعه
        </button>
        <Link className="btn ghost" to="/" style={{ textAlign: "center" }}>
          بازگشت
        </Link>
      </section>
    </form>
  );
}

function outcomeLabel(outcome: string) {
  if (outcome === "done") return "انجام شد";
  if (outcome === "partial") return "بخشی انجام شد";
  if (outcome === "declined") return "انجام نشد";
  return outcome;
}

function statusClass(status: string) {
  if (status === "completed" || status === "done") return "status-done";
  if (status === "partial") return "status-partial";
  if (status === "declined") return "status-declined";
  return "";
}

function BoardPage({ personId, farmId }: { personId: string; farmId: string }) {
  const navigate = useNavigate();
  const [works, setWorks] = useState<WorkCard[]>([]);
  const [farmName, setFarmName] = useState("");
  const [farmType, setFarmType] = useState<FarmType>("mixed");
  const [roleName, setRoleName] = useState("");
  const [shareLine, setShareLine] = useState<string | null>(null);
  const [canAssign, setCanAssign] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      const [detail, board] = await Promise.all([
        api.farm(personId, farmId),
        api.board(personId, farmId),
      ]);
      setFarmName(detail.farm.name);
      setFarmType(detail.farm.type);
      setRoleName(detail.membership.role_name_fa);
      setCanAssign(detail.canAssign);
      applyFarmTheme(detail.farm.type);
      if (detail.share?.party_b_name) {
        setShareLine(
          `${detail.share.party_a_name} و ${detail.share.party_b_name} · سهم درآمد ${toPersianDigits(detail.share.revenue_a)}/${toPersianDigits(detail.share.revenue_b)} · ${detail.share.note || ""}`,
        );
      } else {
        setShareLine(null);
      }
      setWorks(board.works);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    }
  }

  useEffect(() => {
    void refresh();
  }, [personId, farmId]);

  return (
    <div className="stack">
      <section className="panel">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            <FarmLogo type={farmType} size={48} />
            <div>
              <h2 style={{ margin: 0 }}>{farmName}</h2>
              <p className="muted" style={{ margin: 0 }}>
                {FARM_TYPE_LABELS[farmType]} · نقش شما: {roleName}
              </p>
            </div>
          </div>
          <Link className="btn ghost" to="/">
            مزرعه‌ها
          </Link>
        </div>
        {shareLine && <p className="chip" style={{ marginTop: 10 }}>{shareLine}</p>}
      </section>

      <section className="panel">
        <h3>امروز چه کار را می‌سپارید؟</h3>
        <p className="muted">اسم شخص و خود کار کافی است. لازم نیست قطعه‌ها را از قبل بنویسید.</p>
        {canAssign ? (
          <button className="btn block" type="button" onClick={() => navigate(`/farm/${farmId}/assign`)}>
            سپردن کار
          </button>
        ) : (
          <p className="muted">نقش فعلی اجازه سپردن کار ندارد.</p>
        )}
      </section>

      <section className="stack">
        <h3 style={{ margin: "4px 2px" }}>کارهای سپرده‌شده</h3>
        {error && <p className="error">{error}</p>}
        {works.length === 0 && <p className="muted">هنوز کاری سپرده نشده.</p>}
        {works.map((work) => (
          <article key={work.id} className="work-card" style={{ cursor: "default" }}>
            <div className="meta" style={{ width: "100%" }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong>{work.title}</strong>
                <span className={statusClass(work.status)}>{work.status === "assigned" ? "سپرده‌شده" : outcomeLabel(work.latest_report?.outcome || work.status)}</span>
              </div>
              {work.assignee_name && (
                <span className="muted">به: {work.assignee_name}</span>
              )}
              {work.due_date && (
                <span className="muted">{formatJalaliDay(work.due_date)}</span>
              )}
              {work.original_instruction && (
                <span className="muted">گفته شما: {work.original_instruction}</span>
              )}
              {work.latest_report && (
                <div style={{ marginTop: 8 }}>
                  <strong className={statusClass(work.latest_report.outcome)}>
                    {work.latest_report.reporter_name} گزارش داد · {outcomeLabel(work.latest_report.outcome)}
                  </strong>
                  <div className="muted">{formatJalali(work.latest_report.created_at)}</div>
                  {work.latest_report.note && <div>{work.latest_report.note}</div>}
                  {work.latest_report.hours != null && (
                    <div className="muted">
                      {toPersianDigits(work.latest_report.hours)} ساعت، هنوز تأیید نشده
                    </div>
                  )}
                </div>
              )}
              {work.access_token && canAssign && !work.latest_report && (
                <div className="link-box" style={{ marginTop: 8 }}>
                  پیوند کارگر: {window.location.origin}/w/{work.access_token}
                </div>
              )}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

function AssignPage({ personId, farmId }: { personId: string; farmId: string }) {
  const navigate = useNavigate();
  const [instruction, setInstruction] = useState("");
  const [title, setTitle] = useState("");
  const [placeText, setPlaceText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [samples, setSamples] = useState<{ crop: string; title: string; instruction: string }[]>([]);
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void Promise.all([
      api.farmPeople(personId, farmId),
      api.samples(),
    ]).then(([peopleRes, sampleRes]) => {
      setPeople(peopleRes.people);
      setSamples(sampleRes.samples);
      const worker = peopleRes.people.find((p) => p.role_key === "worker");
      if (worker) setAssigneeId(worker.id);
    });
  }, [personId, farmId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const result = await api.createWork(personId, farmId, {
        title: title.trim() || instruction.trim().slice(0, 48),
        originalInstruction: instruction.trim(),
        placeText: placeText.trim() || undefined,
        dueDate: dueDate || undefined,
        assigneeId,
      });
      const link = `${window.location.origin}${result.workerPath}`;
      setCreatedLink(link);
      await navigator.clipboard?.writeText(link).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  if (createdLink) {
    return (
      <section className="panel stack">
        <h2>کار سپرده شد</h2>
        <p className="muted">پیوند را برای طرف مقابل بفرستید. در حالت نمایشی اینجا کپی شده است.</p>
        <div className="link-box">{createdLink}</div>
        <a className="btn secondary" href={createdLink}>
          باز کردن صفحه کارگر
        </a>
        <button className="btn" type="button" onClick={() => navigate(`/farm/${farmId}`)}>
          بازگشت به تابلو
        </button>
      </section>
    );
  }

  return (
    <form className="stack" onSubmit={submit}>
      <section className="panel">
        <h2>کار را بگویید</h2>
        <p className="muted">گفته شما زیر کار می‌ماند.</p>
      </section>

      <section className="panel stack">
        <div className="sample-row">
          {samples.map((s) => (
            <button
              key={s.crop}
              type="button"
              className="btn secondary"
              onClick={() => {
                setInstruction(s.instruction);
                setTitle(s.title);
              }}
            >
              نمونه {s.crop === "rice" ? "شالی" : s.crop === "orchard" ? "باغ" : "صیفی"}
            </button>
          ))}
        </div>

        <div className="field">
          <label>دستور به زبان خودتان</label>
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            required
            placeholder="پنجشنبه رضا سمپاشی قطعه پایین را انجام دهد."
          />
        </div>
        <div className="field">
          <label>عنوان کوتاه</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="سمپاشی قطعه پایین" />
        </div>
        <div className="field">
          <label>مکان (اختیاری)</label>
          <input value={placeText} onChange={(e) => setPlaceText(e.target.value)} placeholder="قطعه پایین" />
        </div>
        <div className="field">
          <label>روز (اختیاری)</label>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className="field">
          <label>به</label>
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} required>
            <option value="">انتخاب کنید</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn" type="submit" disabled={saving || !instruction.trim() || !assigneeId}>
          سپردن و ساخت پیوند
        </button>
        <button className="btn ghost" type="button" onClick={() => navigate(`/farm/${farmId}`)}>
          انصراف
        </button>
      </section>
    </form>
  );
}

function WorkerPage() {
  const { token = "" } = useParams();
  const [loading, setLoading] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.worker>> | null>(null);
  const [note, setNote] = useState("");
  const [hours, setHours] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    void api
      .worker(token)
      .then((res) => {
        setData(res);
        applyFarmTheme(res.farm_type);
        if (res.latest_report) {
          setConfirmed(true);
          setDone(true);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطا"))
      .finally(() => setLoading(false));
  }, [token]);

  async function submit(outcome: "done" | "partial" | "declined") {
    if (!data) return;
    setError(null);
    const clientEventId =
      sessionStorage.getItem(`report:${token}`) || crypto.randomUUID();
    sessionStorage.setItem(`report:${token}`, clientEventId);
    try {
      await api.report(token, {
        outcome,
        note: note.trim() || undefined,
        hours: hours ? Number(hours) : null,
        clientEventId,
      });
      const refreshed = await api.worker(token);
      setData(refreshed);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    }
  }

  if (loading) {
    return (
      <div className="app-shell" dir="rtl">
        <p>در حال بارگذاری…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="app-shell" dir="rtl">
        <p className="error">{error || "کار پیدا نشد"}</p>
      </div>
    );
  }

  return (
    <div className="app-shell" dir="rtl">
      <div className="brand" style={{ marginBottom: 16 }}>
        <FarmLogo type={data.farm_type} size={44} />
        <div>
          <h1 style={{ margin: 0, fontSize: "1.2rem" }}>{data.assignee_name}، این کار به شما سپرده شده</h1>
          <p className="muted" style={{ margin: 0 }}>از {data.farm_name}</p>
        </div>
      </div>

      <section className="panel stack">
        <strong>{data.title}</strong>
        {data.due_date && <span className="muted">{formatJalaliDay(data.due_date)}</span>}
        {data.place_text && <span className="muted">مکان: {data.place_text}</span>}
        {data.original_instruction && (
          <span className="muted">گفته کشاورز: {data.original_instruction}</span>
        )}
      </section>

      {!confirmed ? (
        <button className="btn block" type="button" onClick={() => setConfirmed(true)}>
          من {data.assignee_name} هستم
        </button>
      ) : done && data.latest_report ? (
        <section className="panel stack">
          <h2>گزارش شما ثبت شد</h2>
          <p>کشاورز آن را می‌بیند. لازم نیست زنگ بزنید.</p>
          <p className={statusClass(data.latest_report.outcome)}>
            {outcomeLabel(data.latest_report.outcome)}
          </p>
          {data.latest_report.note && <p>{data.latest_report.note}</p>}
          {data.latest_report.hours != null && (
            <p className="muted">{toPersianDigits(data.latest_report.hours)} ساعت</p>
          )}
        </section>
      ) : (
        <section className="panel stack">
          <h2>چه شد؟</h2>
          <div className="field">
            <label>توضیح، اختیاری</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="field">
            <label>ساعت کار، اختیاری</label>
            <input
              inputMode="decimal"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder="۳.۵"
            />
          </div>
          {error && <p className="error">{error}</p>}
          <div className="outcome-grid">
            <button className="btn" type="button" onClick={() => void submit("done")}>
              انجام شد
            </button>
            <button className="btn secondary" type="button" onClick={() => void submit("partial")}>
              بخشی انجام شد
            </button>
            <button className="btn ghost" type="button" onClick={() => void submit("declined")}>
              نمی‌توانم انجام دهم
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function AppRoutes() {
  const [people, setPeople] = useState<Person[]>([]);
  const [personId, setPersonIdState] = useState(loadPersonId() || "p-ahmadi");
  const [farms, setFarms] = useState<FarmSummary[]>([]);
  const [farmId, setFarmIdState] = useState<string | null>(loadFarmId());
  const [ready, setReady] = useState(false);

  function setPersonId(id: string) {
    setPersonIdState(id);
    savePersonId(id);
    setFarmIdState(null);
    saveFarmId(null);
  }

  function setFarmId(id: string | null) {
    setFarmIdState(id);
    saveFarmId(id);
  }

  useEffect(() => {
    void api.people().then((res) => {
      setPeople(res.people);
      if (!res.people.find((p) => p.id === personId) && res.people[0]) {
        setPersonId(res.people[0].id);
      }
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    void api.farms(personId).then((res) => {
      setFarms(res.farms);
      if (farmId && !res.farms.find((f) => f.id === farmId)) {
        setFarmId(null);
      }
    });
  }, [personId, ready]);

  const shellProps = useMemo(
    () => ({
      people,
      personId,
      setPersonId,
      farms,
      farmId,
      setFarmId,
    }),
    [people, personId, farms, farmId],
  );

  if (!ready) {
    return (
      <div className="app-shell" dir="rtl">
        <p>در حال آماده‌سازی…</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/w/:token" element={<WorkerPage />} />
      <Route
        path="/"
        element={
          <DemoShell {...shellProps} hideFarmSwitch>
            <FarmsHome personId={personId} farms={farms} setFarmId={setFarmId} />
          </DemoShell>
        }
      />
      <Route
        path="/farms/new"
        element={
          <DemoShell {...shellProps} hideFarmSwitch>
            <CreateFarmPage
              personId={personId}
              people={people}
              onCreated={(id) => {
                setFarmId(id);
                void api.farms(personId).then((res) => setFarms(res.farms));
              }}
            />
          </DemoShell>
        }
      />
      <Route
        path="/farm/:farmId"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <BoardPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/assign"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <AssignPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function FarmRoute({
  shellProps,
  setFarmId,
  render,
}: {
  shellProps: {
    people: Person[];
    personId: string;
    setPersonId: (id: string) => void;
    farms: FarmSummary[];
    farmId: string | null;
    setFarmId: (id: string | null) => void;
  };
  setFarmId: (id: string | null) => void;
  render: (farmId: string) => ReactNode;
}) {
  const { farmId = "" } = useParams();
  useEffect(() => {
    setFarmId(farmId);
  }, [farmId, setFarmId]);

  return <DemoShell {...shellProps}>{render(farmId)}</DemoShell>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
