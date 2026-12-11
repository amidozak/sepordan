import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  type Location,
} from "react-router-dom";
import {
  api,
  type FarmStatus,
  type FarmStatusState,
  type FarmSummary,
  type FarmType,
  type Person,
  type WorkCard,
} from "./api";
import { formatJalali, formatJalaliDay, toPersianDigits } from "./dates";
import { loadFarmId, saveFarmId } from "./demoStore";
import { FarmLogo } from "./FarmLogo";
import { applyFarmTheme, FARM_TYPE_LABELS } from "./farmTheme";
import { enqueueOutbox, flushOutbox, loadOutbox } from "./outbox";

function outcomeLabel(outcome: string) {
  if (outcome === "open") return "باز";
  if (outcome === "assigned") return "سپرده‌شده";
  if (outcome === "done" || outcome === "completed") return "انجام شد";
  if (outcome === "partial") return "بخشی انجام شد";
  if (outcome === "declined") return "انجام نشد";
  if (outcome === "approved") return "تأیید شد";
  if (outcome === "returned" || outcome === "rejected") return "برگشت";
  if (outcome === "cancelled") return "لغو شده";
  return outcome;
}

function eventLabel(event: string) {
  const map: Record<string, string> = {
    report_completed: "گزارش اتمام",
    arrived: "رسیدن بار",
    delivered: "تحویل",
    approved: "تأیید بازدید",
    accepted: "پذیرش کار",
    window_opened: "شروع بازه زمانی",
  };
  return map[event] || event;
}

function farmMenuActive(path: string, segment: string) {
  if (segment === "status") {
    return path.includes("/status");
  }
  if (segment === "tickets") {
    return (
      path.includes("/tickets") &&
      !path.includes("/tickets/new") &&
      !path.includes("/tickets/invite")
    );
  }
  if (segment === "tickets/new") return path.includes("/tickets/new");
  if (segment === "tickets/invite") {
    return path.includes("/tickets/invite") || path.includes("/people/invite");
  }
  if (segment === "admin") {
    return path.includes("/admin") || path.includes("/roles");
  }
  return path.includes(`/${segment}`);
}

function DemoShell({
  people,
  personId,
  setPersonId,
  demoLogin,
  farms,
  farmId,
  setFarmId,
  children,
}: {
  people: Person[];
  personId: string;
  setPersonId: (id: string) => void | Promise<void>;
  demoLogin: boolean;
  farms: FarmSummary[];
  farmId: string | null;
  setFarmId: (id: string | null) => void;
  children: ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const activeFarm = farms.find((f) => f.id === farmId) || null;
  const path = location.pathname;
  const onFarms = path === "/" || path.startsWith("/farms");
  const onMyTasks = path.startsWith("/my-tasks");
  const inFarmContext = Boolean(farmId) && path.startsWith(`/farm/${farmId}`);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const me = people.find((p) => p.id === personId);

  useEffect(() => {
    applyFarmTheme(activeFarm?.type ?? null);
  }, [activeFarm?.type]);

  useEffect(() => {
    const onOnline = () => {
      void flushOutbox();
    };
    window.addEventListener("online", onOnline);
    void flushOutbox();
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    setWorkspaceOpen(false);
    setAccountOpen(false);
    setMoreOpen(false);
  }, [path]);

  function switchFarm(id: string) {
    setFarmId(id);
    setWorkspaceOpen(false);
    // Stay in equivalent area when possible (SaaS workspace switcher pattern)
    if (path.includes("/tickets/new")) navigate(`/farm/${id}/tickets/new`);
    else if (path.includes("/tickets/invite")) navigate(`/farm/${id}/people/invite`);
    else if (path.includes("/people")) navigate(`/farm/${id}/people`);
    else if (path.includes("/materials")) navigate(`/farm/${id}/materials`);
    else if (path.includes("/ai")) navigate(`/farm/${id}/ai`);
    else if (path.includes("/admin")) navigate(`/farm/${id}/admin`);
    else if (path.includes("/tickets")) navigate(`/farm/${id}/tickets`);
    else navigate(`/farm/${id}/status`);
  }

  const pageTitle = onMyTasks
    ? "کارهای من"
    : inFarmContext && activeFarm
      ? activeFarm.name
      : "مزرعه‌ها";
  const pageSubtitle = onMyTasks
    ? "کارهای سپرده‌شده به شما"
    : inFarmContext && activeFarm
      ? `${FARM_TYPE_LABELS[activeFarm.type] || activeFarm.type} · ${activeFarm.role_name_fa}`
      : "فضاهای کاری شما";

  return (
    <div className="app-shell has-bottom-nav" dir="rtl">
      <header className="topbar saas-topbar">
        <div className="brand-block">
          {inFarmContext && activeFarm ? (
            <div className="workspace-switcher">
              <button
                type="button"
                className="workspace-trigger"
                onClick={() => {
                  setWorkspaceOpen((v) => !v);
                  setAccountOpen(false);
                }}
                aria-expanded={workspaceOpen}
              >
                <FarmLogo type={activeFarm.type} size={36} />
                <span className="workspace-copy">
                  <strong>{activeFarm.name}</strong>
                  <span className="muted">
                    {activeFarm.role_name_fa} · تغییر مزرعه
                  </span>
                </span>
              </button>
              {workspaceOpen && (
                <div className="menu-popover" role="menu">
                  <p className="menu-label">مزرعه‌های من</p>
                  {farms.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`menu-item ${f.id === farmId ? "active" : ""}`}
                      onClick={() => switchFarm(f.id)}
                    >
                      <FarmLogo type={f.type} size={28} />
                      <span>
                        <strong>{f.name}</strong>
                        <span className="muted">{f.role_name_fa}</span>
                      </span>
                    </button>
                  ))}
                  <Link className="menu-item" to="/farms/new" onClick={() => setWorkspaceOpen(false)}>
                    <span>مزرعه جدید</span>
                  </Link>
                  <Link className="menu-item" to="/farms" onClick={() => setWorkspaceOpen(false)}>
                    <span>همه مزرعه‌ها</span>
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="brand">
              <FarmLogo type="mixed" size={36} />
              <div>
                <h1>{pageTitle}</h1>
                <p>{pageSubtitle}</p>
              </div>
            </div>
          )}
        </div>

        <div className="account-switcher">
          <button
            type="button"
            className="account-trigger"
            onClick={() => {
              setAccountOpen((v) => !v);
              setWorkspaceOpen(false);
            }}
            aria-expanded={accountOpen}
          >
            <span className="avatar">{(me?.name || "?").slice(0, 1)}</span>
            <span className="account-name">{me?.name || "حساب"}</span>
          </button>
          {accountOpen && (
            <div className="menu-popover account-popover" role="menu">
              <p className="menu-label">
                {demoLogin ? "حساب (ورود نمایشی)" : "حساب"}
              </p>
              {demoLogin &&
                people.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`menu-item ${p.id === personId ? "active" : ""}`}
                    onClick={() => {
                      void setPersonId(p.id);
                      setAccountOpen(false);
                    }}
                  >
                    {p.name}
                  </button>
                ))}
              {!demoLogin && me && (
                <span className="menu-item" style={{ cursor: "default" }}>
                  {me.name}
                </span>
              )}
              <Link className="menu-item" to="/signup" onClick={() => setAccountOpen(false)}>
                ساخت حساب جدید
              </Link>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  void api.logout().then(() => {
                    window.location.href = "/";
                  });
                }}
              >
                خروج
              </button>
            </div>
          )}
        </div>
      </header>

      {inFarmContext && farmId && (
        <>
          <nav className="farm-menu primary-farm-menu" aria-label="کار مزرعه">
            <NavLink
              to={`/farm/${farmId}/status`}
              end
              className={() =>
                farmMenuActive(path, "status") ? "active" : undefined
              }
            >
              وضعیت
            </NavLink>
            <NavLink
              to={`/farm/${farmId}/tickets`}
              end
              className={() =>
                farmMenuActive(path, "tickets") ? "active" : undefined
              }
            >
              کارها
            </NavLink>
            <NavLink
              to={`/farm/${farmId}/tickets/new`}
              className={() =>
                farmMenuActive(path, "tickets/new") ? "active" : undefined
              }
            >
              ایجاد کار
            </NavLink>
            <NavLink
              to={`/farm/${farmId}/people`}
              className={() =>
                farmMenuActive(path, "people") ||
                farmMenuActive(path, "tickets/invite")
                  ? "active"
                  : undefined
              }
            >
              افراد
            </NavLink>
            <NavLink
              to={`/farm/${farmId}/admin`}
              className={() =>
                farmMenuActive(path, "admin") ? "active" : undefined
              }
            >
              ادمین
            </NavLink>
            <button
              type="button"
              className={`more-trigger ${moreOpen || farmMenuActive(path, "materials") || farmMenuActive(path, "ai") ? "active" : ""}`}
              onClick={() => setMoreOpen((v) => !v)}
            >
              بیشتر
            </button>
          </nav>
          {moreOpen && (
            <nav className="farm-menu secondary-farm-menu" aria-label="بیشتر">
              <NavLink to={`/farm/${farmId}/materials`}>مواد و امانت</NavLink>
              <NavLink to={`/farm/${farmId}/ai`}>دستیار</NavLink>
            </nav>
          )}
        </>
      )}

      <div className="page-body">{children}</div>

      <nav className="bottom-nav" aria-label="منوی اصلی">
        <NavLink
          to="/farms"
          className={() => (onFarms ? "active" : undefined)}
        >
          <span className="nav-label">مزرعه‌ها</span>
        </NavLink>
        <NavLink
          to="/my-tasks"
          className={() => (onMyTasks ? "active" : undefined)}
        >
          <span className="nav-label">کارهای من</span>
        </NavLink>
      </nav>
    </div>
  );
}

function AdminHome({ farmId }: { farmId: string }) {
  return (
    <div className="stack">
      <section className="panel">
        <h2>ادمین</h2>
        <p className="muted">
          تنظیمات مزرعه، نقش‌ها و دسترسی‌ها. افراد و دعوت از منوی افراد است.
        </p>
      </section>
      <Link className="farm-card" to={`/farm/${farmId}/admin/roles`}>
        <div className="meta">
          <strong>نقش‌ها و دسترسی</strong>
          <span className="muted">ساخت نقش و تعیین دسترسی هر نقش</span>
        </div>
      </Link>
    </div>
  );
}

function MyTasksPage({
  personId,
  setFarmId,
}: {
  personId: string;
  setFarmId: (id: string) => void;
}) {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<
    Awaited<ReturnType<typeof api.myTasks>>["groups"]
  >([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    applyFarmTheme(null);
    void api
      .myTasks(personId)
      .then((res) => {
        setGroups(res.groups);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطا"));
  }, [personId]);

  const roleKindLabel = (kind: string) => {
    if (kind === "perform") return "انجام";
    if (kind === "review") return "بازدید";
    if (kind === "hours") return "تأیید ساعت";
    return kind;
  };

  return (
    <div className="stack">
      <section className="panel">
        <h2>کارهای من</h2>
        <p className="muted">
          کارهایی که به شما سپرده شده، به تفکیک مزرعه. برای مدیریت یک مزرعه از
          «مزرعه‌ها» وارد آن شوید.
        </p>
      </section>
      {error && <p className="error">{error}</p>}
      {groups.length === 0 && !error && (
        <p className="muted">فعلاً کاری به شما سپرده نشده.</p>
      )}
      {groups.map((group) => (
        <section key={group.farmId} className="stack">
          <button
            type="button"
            className="farm-card"
            onClick={() => {
              setFarmId(group.farmId);
              navigate(`/farm/${group.farmId}/status`);
            }}
          >
            <FarmLogo type={group.farmType} size={40} />
            <div className="meta">
              <strong>{group.farmName}</strong>
              <span className="muted">
                {toPersianDigits(group.tasks.length)} کار · ورود به مزرعه
              </span>
            </div>
          </button>
          {group.tasks.map((task) => (
            <button
              key={task.assignment_id}
              type="button"
              className="work-card"
              onClick={() => {
                setFarmId(group.farmId);
                navigate(`/farm/${group.farmId}/tickets/${task.work_id}`);
              }}
            >
              <div className="meta" style={{ width: "100%" }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>{task.title}</strong>
                  <span className="chip">{roleKindLabel(task.role_kind)}</span>
                </div>
                {task.place_text && (
                  <span className="muted">{task.place_text}</span>
                )}
                {task.due_date && (
                  <span className="muted">{formatJalaliDay(task.due_date)}</span>
                )}
                <span className="muted">
                  وضعیت: {outcomeLabel(task.assignment_status)}
                </span>
                <span className="muted">باز کردن کار</span>
              </div>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

function FarmsHome({
  farms,
  setFarmId,
}: {
  farms: FarmSummary[];
  setFarmId: (id: string) => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="stack">
      <section className="panel">
        <h2>مزرعه‌ها</h2>
        <p className="muted">
          مزرعه‌ای را باز کنید تا کارهای آن مزرعه، دعوت، افراد و بقیه را ببینید.
          کارهای شخصی‌تان در «کارهای من» است.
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
              navigate(`/farm/${farm.id}/status`);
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
  const [touched, setTouched] = useState(false);
  const [type, setType] = useState<FarmType>("orchard");
  const [managerId, setManagerId] = useState("");
  const [adminId, setAdminId] = useState("");
  const [revenueA, setRevenueA] = useState(50);
  const [note, setNote] = useState("نصف‌نصف");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameMissing = !name.trim();
  const others = people.filter((p) => p.id !== personId);
  const types = Object.keys(FARM_TYPE_LABELS) as FarmType[];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (nameMissing) {
      setError("نام مزرعه لازم است");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { id } = await api.createFarm(personId, {
        name: name.trim(),
        type,
        managerId: managerId || null,
        adminId: adminId || null,
        revenueA,
        revenueB: 100 - revenueA,
        shareNote: managerId ? note : undefined,
      });
      onCreated(id);
      navigate(`/farm/${id}/status`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <section className="panel">
        <h2>مزرعه جدید</h2>
        <p className="muted">
          شما مالک می‌شوید. ادمین جداگانه می‌تواند نقش‌ها را بسازد. مدیر برای سهم
          اختیاری است.
        </p>
      </section>
      <section className="panel stack">
        <div className="field">
          <label>نام مزرعه</label>
          <input
            className={touched && nameMissing ? "invalid" : undefined}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder="مثلاً باغ احمدی"
            aria-invalid={touched && nameMissing}
          />
          {touched && nameMissing && (
            <p className="field-error">نام مزرعه را بنویسید تا بتوانید ایجاد کنید</p>
          )}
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
                </div>
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label>ادمین (اختیاری — تنظیم دسترسی)</label>
          <select value={adminId} onChange={(e) => setAdminId(e.target.value)}>
            <option value="">خودم ادمین هم باشم</option>
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>مدیر / شریک سهم (اختیاری)</label>
          <select value={managerId} onChange={(e) => setManagerId(e.target.value)}>
            <option value="">بدون مدیر</option>
            {others.map((p) => (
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
                سهم درآمد مالک {toPersianDigits(revenueA)} / مدیر{" "}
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
        <button className="btn" disabled={saving} type="submit">
          ایجاد مزرعه
        </button>
        <Link className="btn ghost" to="/farms" style={{ textAlign: "center" }}>
          بازگشت
        </Link>
      </section>
    </form>
  );
}

function statusStateLabel(state: FarmStatusState) {
  if (state === "not_started") return "شروع نشده";
  if (state === "in_progress") return "در حال انجام";
  if (state === "done") return "انجام شد";
  if (state === "skipped") return "رد شده";
  return state;
}

function StatusProgressSlider({
  value,
  disabled,
  onDraft,
  onCommit,
}: {
  value: number;
  disabled?: boolean;
  onDraft?: (pct: number) => void;
  onCommit: (pct: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  const dragging = useRef(false);
  const didCommit = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!dragging.current) {
      setDraft(value);
      draftRef.current = value;
    }
  }, [value]);

  function setPct(next: number) {
    const pct = Math.min(100, Math.max(0, Math.round(next)));
    draftRef.current = pct;
    setDraft(pct);
    onDraft?.(pct);
  }

  function commit() {
    const next = draftRef.current;
    if (next !== valueRef.current) onCommit(next);
  }

  function endDrag() {
    if (!dragging.current || didCommit.current) return;
    dragging.current = false;
    didCommit.current = true;
    commit();
  }

  return (
    <div
      className="status-slider"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <input
        className="status-range"
        type="range"
        min={0}
        max={100}
        step={1}
        value={draft}
        disabled={disabled}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={draft}
        aria-label="درصد پیشرفت"
        onPointerDown={(e) => {
          dragging.current = true;
          didCommit.current = false;
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerUp={endDrag}
        onPointerCancel={() => {
          dragging.current = false;
          didCommit.current = true;
          setPct(valueRef.current);
        }}
        onLostPointerCapture={endDrag}
        onKeyUp={(e) => {
          if (
            [
              "ArrowLeft",
              "ArrowRight",
              "ArrowUp",
              "ArrowDown",
              "Home",
              "End",
              "PageUp",
              "PageDown",
            ].includes(e.key)
          ) {
            commit();
          }
        }}
        onChange={(e) => setPct(Number(e.target.value))}
      />
      <span className="muted status-slider-label">
        {toPersianDigits(draft)} درصد
      </span>
    </div>
  );
}

function StatusPage({ personId, farmId }: { personId: string; farmId: string }) {
  const navigate = useNavigate();
  const [statuses, setStatuses] = useState<FarmStatus[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [farmName, setFarmName] = useState("");
  const [farmType, setFarmType] = useState<FarmType | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [livePct, setLivePct] = useState<Record<string, number>>({});

  async function refresh() {
    const [st, farm] = await Promise.all([
      api.farmStatuses(personId, farmId),
      api.farm(personId, farmId),
    ]);
    setStatuses(st.statuses);
    setCanEdit(st.canEdit);
    setFarmName(farm.farm.name);
    setFarmType(farm.farm.type);
    applyFarmTheme(farm.farm.type);
    setLivePct({});
    setError(null);
  }

  useEffect(() => {
    void refresh().catch((err) =>
      setError(err instanceof Error ? err.message : "خطا"),
    );
  }, [personId, farmId]);

  async function addStatus() {
    if (!newTitle.trim()) {
      setError("عنوان وضعیت لازم است");
      return;
    }
    setSaving(true);
    try {
      await api.createFarmStatus(personId, farmId, newTitle.trim());
      setNewTitle("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  async function patchStatus(
    id: string,
    body: {
      state?: FarmStatusState;
      progressPct?: number;
      note?: string | null;
      title?: string;
    },
    opts?: { optimisticPct?: number },
  ) {
    if (opts?.optimisticPct != null) {
      setLivePct((prev) => ({ ...prev, [id]: opts.optimisticPct! }));
      setStatuses((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                progress_pct: opts.optimisticPct!,
                state:
                  body.state ??
                  (opts.optimisticPct! > 0 && opts.optimisticPct! < 100
                    ? "in_progress"
                    : s.state),
              }
            : s,
        ),
      );
    }
    setSaving(true);
    try {
      await api.updateFarmStatus(personId, farmId, id, body);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
      await refresh().catch(() => undefined);
    } finally {
      setSaving(false);
    }
  }

  async function removeStatus(id: string) {
    if (!window.confirm("این وضعیت حذف شود؟")) return;
    setSaving(true);
    try {
      await api.deleteFarmStatus(personId, farmId, id);
      if (openId === id) setOpenId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack">
      <section className="panel">
        <h2 style={{ margin: 0 }}>وضعیت {farmName || "مزرعه"}</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          مراحل فصل، آب و آبیاری، کود، آفات و سایر وضعیت‌ها. هر وضعیت می‌تواند
          جزئی (درصد) یا کامل باشد.
        </p>
        {farmType && (
          <p className="chip" style={{ marginTop: 10 }}>
            نوع: {FARM_TYPE_LABELS[farmType]}
          </p>
        )}
      </section>

      {error && <p className="error">{error}</p>}

      <section className="stack">
        {statuses.map((s) => {
          const open = openId === s.id;
          const pct = livePct[s.id] ?? s.progress_pct;
          return (
            <article key={s.id} className="work-card status-card" style={{ cursor: "default" }}>
              <button
                type="button"
                className="status-card-head"
                onClick={() => setOpenId(open ? null : s.id)}
              >
                <div className="meta" style={{ width: "100%" }}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <strong>{s.title}</strong>
                    <span className="chip">{statusStateLabel(s.state)}</span>
                  </div>
                  <div className="progress-track" aria-hidden>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.min(100, Math.max(0, pct))}%`,
                        transition: "none",
                      }}
                    />
                  </div>
                  <span className="muted">
                    {toPersianDigits(pct)}٪
                    {s.work_count > 0
                      ? ` · ${toPersianDigits(s.work_count)} کار`
                      : ""}
                  </span>
                </div>
              </button>

              {open && (
                <div className="stack" style={{ marginTop: 10, width: "100%" }}>
                  {canEdit && (
                    <>
                      <div className="field">
                        <label>وضعیت پیشرفت</label>
                        <select
                          value={s.state}
                          disabled={saving}
                          onChange={(e) =>
                            void patchStatus(s.id, {
                              state: e.target.value as FarmStatusState,
                            })
                          }
                        >
                          <option value="not_started">شروع نشده</option>
                          <option value="in_progress">در حال انجام</option>
                          <option value="done">انجام شد</option>
                          <option value="skipped">رد شده</option>
                        </select>
                      </div>
                      {(s.state === "in_progress" || s.state === "done") && (
                        <div className="field">
                          <label>درصد پیشرفت</label>
                          <StatusProgressSlider
                            value={pct}
                            disabled={saving || s.state === "done"}
                            onDraft={(next) =>
                              setLivePct((prev) => ({ ...prev, [s.id]: next }))
                            }
                            onCommit={(next) => {
                              void patchStatus(
                                s.id,
                                { state: "in_progress", progressPct: next },
                                { optimisticPct: next },
                              );
                            }}
                          />
                        </div>
                      )}
                      <div className="field">
                        <label>یادداشت</label>
                        <textarea
                          defaultValue={s.note || ""}
                          rows={2}
                          onBlur={(e) => {
                            const next = e.target.value.trim() || null;
                            if (next !== (s.note || null)) {
                              void patchStatus(s.id, { note: next });
                            }
                          }}
                        />
                      </div>
                    </>
                  )}
                  {!canEdit && s.note && <p className="muted">{s.note}</p>}
                  <div className="row">
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        navigate(`/farm/${farmId}/tickets/new`, {
                          state: {
                            farmStatusId: s.id,
                            titleHint: s.title,
                          },
                        })
                      }
                    >
                      ایجاد کار
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={saving}
                        onClick={() => void removeStatus(s.id)}
                      >
                        حذف وضعیت
                      </button>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {canEdit && (
        <section className="panel stack">
          <h3>افزودن وضعیت</h3>
          <div className="field">
            <label>عنوان</label>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="مثلاً آبیاری شبانه"
            />
          </div>
          <button
            className="btn"
            type="button"
            disabled={saving}
            onClick={() => void addStatus()}
          >
            افزودن
          </button>
        </section>
      )}
    </div>
  );
}

function BoardPage({ personId, farmId }: { personId: string; farmId: string }) {
  const navigate = useNavigate();
  const [works, setWorks] = useState<WorkCard[]>([]);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof api.farm>> | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      const [d, board] = await Promise.all([
        api.farm(personId, farmId),
        api.board(personId, farmId),
      ]);
      setDetail(d);
      applyFarmTheme(d.farm.type);
      setWorks(board.works);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    }
  }

  useEffect(() => {
    void refresh();
  }, [personId, farmId]);

  if (!detail) {
    return <p className="muted">{error || "در حال بارگذاری…"}</p>;
  }

  return (
    <div className="stack">
      <section className="panel">
        <h2 style={{ margin: 0 }}>کارهای این مزرعه</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          تابلوی کارهای مزرعه. کار تازه، دعوت و افراد از منوی مزرعه هستند.
        </p>
        {detail.share?.party_b_name && (
          <p className="chip" style={{ marginTop: 10 }}>
            {detail.share.party_a_name} و {detail.share.party_b_name} · سهم{" "}
            {toPersianDigits(detail.share.revenue_a)}/
            {toPersianDigits(detail.share.revenue_b)}
          </p>
        )}
        {detail.canAssign && (
          <button
            className="btn block"
            type="button"
            style={{ marginTop: 12 }}
            onClick={() => navigate(`/farm/${farmId}/tickets/new`)}
          >
            ایجاد کار
          </button>
        )}
        {!detail.canAssign && (
          <p className="muted" style={{ marginTop: 8 }}>
            نقش فعلی اجازه ایجاد کار ندارد.
          </p>
        )}
      </section>

      <section className="stack">
        {error && <p className="error">{error}</p>}
        {works.length === 0 && <p className="muted">هنوز کاری ثبت نشده.</p>}
        {works.map((work) => {
          const perform = work.assignments.find((a) => a.role_kind === "perform");
          return (
            <button
              key={work.id}
              type="button"
              className="work-card"
              onClick={() => navigate(`/farm/${farmId}/tickets/${work.id}`)}
            >
              <div className="meta" style={{ width: "100%" }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>{work.title}</strong>
                  <span className="chip">{outcomeLabel(work.status)}</span>
                </div>
                <span className={work.ready ? "status-done" : "status-partial"}>
                  {work.ready ? "آماده اجرا" : "مسدود"}
                </span>
                {!work.ready &&
                  work.blockedBy.map((b) => (
                    <span key={b.requiredWorkId + b.requiredEvent} className="muted">
                      منتظر {eventLabel(b.requiredEvent)} · {b.requiredTitle}
                    </span>
                  ))}
                {perform && <span className="muted">به: {perform.assignee_name}</span>}
                {work.due_date && (
                  <span className="muted">{formatJalaliDay(work.due_date)}</span>
                )}
                {work.latest_report && (
                  <span className="muted">
                    آخرین گزارش: {outcomeLabel(work.latest_report.outcome)}
                  </span>
                )}
                <span className="muted">باز کردن برای ویرایش</span>
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
}

function workStatusOptions() {
  return [
    { value: "open", label: "باز" },
    { value: "assigned", label: "سپرده‌شده" },
    { value: "partial", label: "بخشی انجام شد" },
    { value: "completed", label: "انجام شد" },
    { value: "declined", label: "انجام نشد" },
    { value: "approved", label: "تأیید شد" },
    { value: "returned", label: "برگشت" },
    { value: "cancelled", label: "لغو شده" },
  ];
}

function TaskDetailPage({
  personId,
  farmId,
}: {
  personId: string;
  farmId: string;
}) {
  const { workId = "" } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [instruction, setInstruction] = useState("");
  const [placeText, setPlaceText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [status, setStatus] = useState("open");
  const [assigneeId, setAssigneeId] = useState("");
  const [reviewerId, setReviewerId] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [detail, setDetail] = useState<Awaited<
    ReturnType<typeof api.getWork>
  > | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const [workRes, peopleRes] = await Promise.all([
      api.getWork(personId, farmId, workId),
      api.farmPeople(personId, farmId),
    ]);
    setDetail(workRes);
    setCanEdit(workRes.canEdit);
    setTitle(workRes.work.title);
    setInstruction(workRes.work.original_instruction || "");
    setPlaceText(workRes.work.place_text || "");
    setDueDate(workRes.work.due_date || "");
    setStatus(workRes.work.status);
    const perform = workRes.assignments.find((a) => a.role_kind === "perform");
    const reviewer = workRes.assignments.find((a) => a.role_kind === "review");
    setAssigneeId(perform?.assignee_id || "");
    setReviewerId(reviewer?.assignee_id || "");
    setPeople(peopleRes.people);
    setError(null);
  }

  useEffect(() => {
    setLoading(true);
    void refresh()
      .catch((err) => setError(err instanceof Error ? err.message : "خطا"))
      .finally(() => setLoading(false));
  }, [personId, farmId, workId]);

  async function save() {
    if (!title.trim()) {
      setError("عنوان لازم است");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.updateWork(personId, farmId, workId, {
        title: title.trim(),
        originalInstruction: instruction.trim() || title.trim(),
        placeText: placeText.trim() || null,
        dueDate: dueDate || null,
        status,
        assigneeId: assigneeId || null,
        reviewerId: reviewerId || null,
      });
      setEditing(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(next: string) {
    setSaving(true);
    setError(null);
    try {
      await api.updateWork(personId, farmId, workId, { status: next });
      setStatus(next);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm("این کار حذف شود؟")) return;
    setSaving(true);
    try {
      await api.deleteWork(personId, farmId, workId);
      navigate(`/farm/${farmId}/tickets`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
      setSaving(false);
    }
  }

  if (loading) return <p className="muted">در حال بارگذاری کار…</p>;
  if (!detail) {
    return (
      <section className="panel">
        <p className="error">{error || "کار پیدا نشد"}</p>
        <Link className="btn" to={`/farm/${farmId}/tickets`}>
          بازگشت
        </Link>
      </section>
    );
  }

  const perform = detail.assignments.find((a) => a.role_kind === "perform");

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>{detail.work.title}</h2>
          <span className="chip">{outcomeLabel(detail.work.status)}</span>
        </div>
        <p className="muted">
          {detail.ready ? "آماده اجرا" : "مسدود"} · ساخته‌شده{" "}
          {formatJalali(detail.work.created_at)}
        </p>
        {!detail.ready &&
          detail.blockedBy.map((b) => (
            <span key={b.requiredWorkId + b.requiredEvent} className="muted">
              منتظر {eventLabel(b.requiredEvent)} · {b.requiredTitle}
            </span>
          ))}

        {!editing && (
          <>
            {detail.work.original_instruction && (
              <p>گفته: {detail.work.original_instruction}</p>
            )}
            {detail.work.place_text && (
              <p className="muted">مکان: {detail.work.place_text}</p>
            )}
            {detail.work.due_date && (
              <p className="muted">{formatJalaliDay(detail.work.due_date)}</p>
            )}
            {perform && (
              <p className="muted">
                انجام‌دهنده: {perform.assignee_name}
                {perform.access_token && (
                  <>
                    {" · "}
                    <a href={`/w/${perform.access_token}`}>پیوند کارگر</a>
                  </>
                )}
              </p>
            )}
            {canEdit &&
              detail.assignments.map((a) =>
                a.access_token ? (
                  <button
                    key={a.id}
                    type="button"
                    className="btn ghost"
                    disabled={saving}
                    onClick={() =>
                      void api
                        .revokeAssignment(personId, farmId, a.id)
                        .then(refresh)
                        .catch((err) =>
                          setError(err instanceof Error ? err.message : "خطا"),
                        )
                    }
                  >
                    ابطال پیوند {a.role_kind === "review" ? "بازدید" : "کارگر"}
                  </button>
                ) : null,
              )}
          </>
        )}

        {editing && (
          <div className="stack">
            <div className="field">
              <label>عنوان</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label>دستور</label>
              <textarea
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
              />
            </div>
            <div className="field">
              <label>مکان</label>
              <input
                value={placeText}
                onChange={(e) => setPlaceText(e.target.value)}
              />
            </div>
            <div className="field">
              <label>روز</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label>وضعیت</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {workStatusOptions().map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>انجام‌دهنده</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="">بدون انجام‌دهنده</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>بازدیدکننده</label>
              <select
                value={reviewerId}
                onChange={(e) => setReviewerId(e.target.value)}
              >
                <option value="">بدون بازدید</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {error && <p className="error">{error}</p>}

        <div className="row">
          {canEdit && !editing && (
            <button className="btn" type="button" onClick={() => setEditing(true)}>
              ویرایش
            </button>
          )}
          {canEdit && editing && (
            <>
              <button
                className="btn"
                type="button"
                disabled={saving}
                onClick={() => void save()}
              >
                ذخیره
              </button>
              <button
                className="btn ghost"
                type="button"
                onClick={() => {
                  setEditing(false);
                  void refresh();
                }}
              >
                انصراف
              </button>
            </>
          )}
          <button
            className="btn ghost"
            type="button"
            onClick={() => navigate(`/farm/${farmId}/tickets`)}
          >
            بازگشت
          </button>
        </div>
      </section>

      {canEdit && !editing && (
        <section className="panel stack">
          <h3>تغییر وضعیت</h3>
          <div className="sample-row">
            {workStatusOptions().map((o) => (
              <button
                key={o.value}
                type="button"
                className={`btn ${status === o.value ? "" : "secondary"}`}
                disabled={saving || status === o.value}
                onClick={() => void changeStatus(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {detail.reports.length > 0 && (
        <section className="stack">
          <h3 style={{ margin: "4px 2px" }}>گزارش‌ها</h3>
          {detail.reports.map((r) => (
            <article key={r.id} className="work-card" style={{ cursor: "default" }}>
              <div className="meta">
                <strong>
                  {r.reporter_name} · {outcomeLabel(r.outcome)}
                </strong>
                <span className="muted">{formatJalali(r.created_at)}</span>
                {r.note && <span>{r.note}</span>}
                {r.hours != null && (
                  <span className="muted">{toPersianDigits(r.hours)} ساعت</span>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {detail.reviews.length > 0 && (
        <section className="stack">
          <h3 style={{ margin: "4px 2px" }}>بازدیدها</h3>
          {detail.reviews.map((r, i) => (
            <article key={i} className="work-card" style={{ cursor: "default" }}>
              <div className="meta">
                <strong>
                  {r.reviewer_name} · {outcomeLabel(r.decision)}
                </strong>
                <span className="muted">{formatJalali(r.created_at)}</span>
                {r.note && <span>{r.note}</span>}
              </div>
            </article>
          ))}
        </section>
      )}

      {canEdit && (
        <section className="panel stack">
          <h3>حذف</h3>
          <p className="muted">حذف کار، گزارش‌ها و وابستگی‌های آن را هم پاک می‌کند.</p>
          <button className="btn ghost" type="button" disabled={saving} onClick={() => void remove()}>
            حذف کار
          </button>
        </section>
      )}
    </div>
  );
}

function inviteStatusLabel(status: string) {
  if (status === "pending") return "در انتظار";
  if (status === "accepted") return "پذیرفته";
  if (status === "revoked") return "لغو شده";
  if (status === "expired") return "منقضی";
  return status;
}

function InvitePage({ personId, farmId }: { personId: string; farmId: string }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [roleKey, setRoleKey] = useState("worker");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [createdName, setCreatedName] = useState("");
  const [invites, setInvites] = useState<
    Awaited<ReturnType<typeof api.invites>>["invites"]
  >([]);
  const [saving, setSaving] = useState(false);
  const nameMissing = !name.trim();

  async function refresh() {
    try {
      const res = await api.invites(personId, farmId);
      setInvites(res.invites);
    } catch {
      // people.manage may be required for list; invite create can still work for assigners
      setInvites([]);
    }
  }

  useEffect(() => {
    void refresh();
  }, [personId, farmId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (nameMissing) {
      setError("نام لازم است");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.invite(personId, farmId, {
        name: name.trim(),
        phone: phone.trim() || undefined,
        roleKey,
      });
      const link = `${window.location.origin}${res.joinPath}`;
      setCreatedLink(link);
      setCreatedName(res.name);
      await navigator.clipboard?.writeText(link).catch(() => undefined);
      setName("");
      setPhone("");
      setTouched(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack">
      <section className="panel">
        <h2>دعوت به مزرعه</h2>
        <p className="muted">
          دعوت در وضعیت «در انتظار» می‌ماند تا طرف پیوند را بپذیرد و وارد مزرعه شود —
          مثل دعوت تیم در محصول‌های SaaS.
        </p>
      </section>

      {createdLink && (
        <section className="panel stack">
          <strong>دعوت برای {createdName} آماده است</strong>
          <div className="link-box">{createdLink}</div>
          <p className="muted">پیوند کپی شد. تا پذیرش، عضویت فعال نیست.</p>
          <button className="btn secondary" type="button" onClick={() => setCreatedLink(null)}>
            دعوت بعدی
          </button>
        </section>
      )}

      <form className="panel stack" onSubmit={submit} noValidate>
        <h3>دعوت جدید</h3>
        <div className="field">
          <label>نام</label>
          <input
            className={touched && nameMissing ? "invalid" : undefined}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder="مثلاً رضا"
          />
          {touched && nameMissing && <p className="field-error">نام را بنویسید</p>}
        </div>
        <div className="field">
          <label>موبایل (اختیاری)</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            placeholder="۰۹۱۲…"
          />
        </div>
        <div className="field">
          <label>نقش پس از پذیرش</label>
          <select value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
            <option value="worker">کارگر</option>
            <option value="reviewer">بازدیدکننده</option>
            <option value="viewer">ناظر</option>
            <option value="manager">مدیر</option>
          </select>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn" type="submit" disabled={saving}>
          ارسال دعوت
        </button>
      </form>

      <section className="stack">
        <h3 style={{ margin: "4px 2px" }}>دعوت‌های این مزرعه</h3>
        {invites.length === 0 && (
          <p className="muted">دعوتی نیست یا برای دیدن فهرست به دسترسی افراد نیاز است.</p>
        )}
        {invites.map((inv) => (
          <article key={inv.id} className="work-card" style={{ cursor: "default" }}>
            <div className="meta" style={{ width: "100%" }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong>{inv.name}</strong>
                <span className="chip">{inviteStatusLabel(inv.status)}</span>
              </div>
              <span className="muted">
                {inv.role_name_fa}
                {inv.phone ? ` · ${inv.phone}` : ""}
              </span>
              <span className="muted">
                تا {formatJalali(inv.expires_at)} · از {inv.invited_by_name}
              </span>
              {inv.status === "pending" && (
                <div className="row" style={{ marginTop: 8 }}>
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() => {
                      const link = `${window.location.origin}/join/${inv.token}`;
                      void navigator.clipboard?.writeText(link);
                    }}
                  >
                    کپی پیوند
                  </button>
                  <button
                    className="btn ghost"
                    type="button"
                    onClick={() =>
                      void api
                        .revokeInvite(personId, farmId, inv.id)
                        .then(refresh)
                        .catch((err) =>
                          setError(err instanceof Error ? err.message : "خطا"),
                        )
                    }
                  >
                    لغو
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </section>

      <button
        className="btn ghost"
        type="button"
        onClick={() => navigate(`/farm/${farmId}/people`)}
      >
        بازگشت به افراد
      </button>
    </div>
  );
}

function JoinPage({
  setPersonId,
  setFarmId,
}: {
  setPersonId: (id: string) => void;
  setFarmId: (id: string) => void;
}) {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<Awaited<ReturnType<typeof api.getInvite>> | null>(
    null,
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void api
      .getInvite(token)
      .then((res) => {
        setInvite(res);
        setName(res.name);
        setPhone(res.phone || "");
        applyFarmTheme(res.farmType);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطا"))
      .finally(() => setLoading(false));
  }, [token]);

  async function accept(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("نام لازم است");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.acceptInvite(token, {
        name: name.trim(),
        phone: phone.trim() || undefined,
      });
      setPersonId(res.personId);
      setFarmId(res.farm.id);
      navigate(res.joinPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="app-shell" dir="rtl">
        <p>در حال بارگذاری دعوت…</p>
      </div>
    );
  }

  if (!invite) {
    return (
      <div className="app-shell" dir="rtl">
        <section className="panel">
          <h2>دعوت پیدا نشد</h2>
          <p className="error">{error || "پیوند نامعتبر است"}</p>
          <Link className="btn" to="/signup">
            ساخت حساب
          </Link>
        </section>
      </div>
    );
  }

  const blocked = invite.status !== "pending";

  return (
    <div className="app-shell" dir="rtl">
      <section className="panel stack">
        <div className="row">
          <FarmLogo type={invite.farmType} size={48} />
          <div>
            <h2 style={{ margin: 0 }}>پیوستن به {invite.farmName}</h2>
            <p className="muted" style={{ margin: 0 }}>
              نقش پیشنهادی: {invite.roleNameFa}
            </p>
          </div>
        </div>
        {blocked ? (
          <p className="error">
            این دعوت {inviteStatusLabel(invite.status)} است و قابل پذیرش نیست.
          </p>
        ) : (
          <form className="stack" onSubmit={accept}>
            <p className="muted">
              نام خود را تأیید کنید تا وارد مزرعه شوید. رمز عبور در این نسخه نمایشی
              لازم نیست.
            </p>
            <div className="field">
              <label>نام</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="field">
              <label>موبایل (اختیاری)</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
              />
            </div>
            {error && <p className="error">{error}</p>}
            <button className="btn" type="submit" disabled={saving}>
              پذیرش دعوت و ورود
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

function SignupPage({
  setPersonId,
  demoLogin = false,
  demoPeople = [],
  onDemoLogin,
}: {
  setPersonId: (id: string) => void;
  demoLogin?: boolean;
  demoPeople?: Person[];
  onDemoLogin?: (id: string) => Promise<void>;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!name.trim()) {
      setError("نام لازم است");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.signup({
        name: name.trim(),
        phone: phone.trim() || undefined,
      });
      setPersonId(res.personId);
      navigate("/farms");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  async function pickDemo(id: string) {
    if (!onDemoLogin) return;
    setSaving(true);
    setError(null);
    try {
      await onDemoLogin(id);
      navigate("/farms");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="app-shell" dir="rtl">
      <form className="stack" onSubmit={submit} noValidate>
        <section className="panel">
          <h2>سپردن</h2>
          <p className="muted">
            برای شروع، حساب بسازید. نام کافی است. اگر دعوت دارید، از پیوند دعوت وارد
            شوید تا مستقیم به مزرعه بپیوندید.
          </p>
        </section>
        <section className="panel stack">
          <div className="field">
            <label>نام</label>
            <input
              className={touched && !name.trim() ? "invalid" : undefined}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched(true)}
            />
            {touched && !name.trim() && (
              <p className="field-error">نام را بنویسید</p>
            )}
          </div>
          <div className="field">
            <label>موبایل (اختیاری)</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
            />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn" type="submit" disabled={saving}>
            ساخت حساب و ادامه
          </button>
        </section>
        {demoLogin && demoPeople.length > 0 && (
          <section className="panel stack">
            <p className="muted" style={{ margin: 0 }}>
              ورود نمایشی (فقط محیط آزمایشی)
            </p>
            {demoPeople.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn ghost"
                disabled={saving}
                onClick={() => void pickDemo(p.id)}
              >
                ورود به‌عنوان {p.name}
              </button>
            ))}
          </section>
        )}
      </form>
    </div>
  );
}

function AssignPage({ personId, farmId }: { personId: string; farmId: string }) {
  const navigate = useNavigate();
  const location = useLocation() as Location<{
    assigneeId?: string;
    farmStatusId?: string;
    titleHint?: string;
  }>;
  const farmStatusId = location.state?.farmStatusId || null;
  const [instruction, setInstruction] = useState("");
  const [title, setTitle] = useState(location.state?.titleHint || "");
  const [touched, setTouched] = useState(false);
  const [placeText, setPlaceText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [assigneeId, setAssigneeId] = useState(location.state?.assigneeId || "");
  const [reviewerId, setReviewerId] = useState("");
  const [requireWorkId, setRequireWorkId] = useState("");
  const [requireEvent, setRequireEvent] = useState("report_completed");
  const [people, setPeople] = useState<
    { id: string; name: string; role_key: string }[]
  >([]);
  const [works, setWorks] = useState<WorkCard[]>([]);
  const [samples, setSamples] = useState<
    { crop: string; title: string; instruction: string }[]
  >([]);
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [reviewLink, setReviewLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const missingText = !instruction.trim() && !title.trim();

  useEffect(() => {
    void Promise.all([
      api.farmPeople(personId, farmId),
      api.samples(),
      api.board(personId, farmId),
    ]).then(([peopleRes, sampleRes, board]) => {
      setPeople(peopleRes.people);
      setSamples(sampleRes.samples);
      setWorks(board.works);
      const preferred = location.state?.assigneeId;
      if (preferred && peopleRes.people.some((p) => p.id === preferred)) {
        setAssigneeId(preferred);
        return;
      }
      const worker = peopleRes.people.find((p) => p.role_key === "worker");
      if (worker && !assigneeId) setAssigneeId(worker.id);
    });
  }, [personId, farmId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (missingText) {
      setError("عنوان یا متن کار لازم است");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await api.createWork(personId, farmId, {
        title: title.trim() || instruction.trim().slice(0, 48),
        originalInstruction: instruction.trim() || title.trim(),
        placeText: placeText.trim() || undefined,
        dueDate: dueDate || undefined,
        assigneeId: assigneeId || undefined,
        reviewerId: reviewerId || undefined,
        farmStatusId,
        requires:
          requireWorkId && requireEvent
            ? [{ requiredWorkId: requireWorkId, requiredEvent: requireEvent }]
            : undefined,
      });
      if (result.workerPath) {
        const link = `${window.location.origin}${result.workerPath}`;
        setCreatedLink(link);
        await navigator.clipboard?.writeText(link).catch(() => undefined);
      }
      if (result.reviewPath) {
        setReviewLink(`${window.location.origin}${result.reviewPath}`);
      }
      if (!result.workerPath && !result.reviewPath) {
        navigate(farmStatusId ? `/farm/${farmId}/status` : `/farm/${farmId}/tickets`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setSaving(false);
    }
  }

  if (createdLink || reviewLink) {
    return (
      <section className="panel stack">
        <h2>کار ساخته شد</h2>
        {createdLink && (
          <>
            <div className="link-box">{createdLink}</div>
            <a className="btn secondary" href={createdLink}>
              صفحه کارگر
            </a>
          </>
        )}
        {reviewLink && (
          <>
            <div className="link-box">بازدید: {reviewLink}</div>
            <a className="btn secondary" href={reviewLink}>
              صفحه بازدید
            </a>
          </>
        )}
        <button
          className="btn"
          type="button"
          onClick={() =>
            navigate(
              farmStatusId ? `/farm/${farmId}/status` : `/farm/${farmId}/tickets`,
            )
          }
        >
          {farmStatusId ? "بازگشت به وضعیت" : "فهرست کارها"}
        </button>
      </section>
    );
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <section className="panel">
        <h2>ایجاد کار</h2>
        <p className="muted">
          کار را به زبان خودتان بگویید. بازدیدکننده و پیش‌نیاز اختیاری است.
          {location.state?.titleHint
            ? ` · مرتبط با: ${location.state.titleHint}`
            : ""}
        </p>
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
              نمونه{" "}
              {s.crop === "rice" ? "شالی" : s.crop === "orchard" ? "باغ" : "صیفی"}
            </button>
          ))}
        </div>
        <div className="field">
          <label>دستور</label>
          <textarea
            className={touched && missingText ? "invalid" : undefined}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onBlur={() => setTouched(true)}
          />
          {touched && missingText && (
            <p className="field-error">متن یا عنوان کار را وارد کنید</p>
          )}
        </div>
        <div className="field">
          <label>عنوان</label>
          <input
            className={touched && missingText ? "invalid" : undefined}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="field">
          <label>مکان</label>
          <input value={placeText} onChange={(e) => setPlaceText(e.target.value)} />
        </div>
        <div className="field">
          <label>روز</label>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className="field">
          <label>انجام‌دهنده</label>
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            <option value="">بعداً</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <Link
            className="muted"
            to={`/farm/${farmId}/people/invite`}
            style={{ fontSize: "0.85rem" }}
          >
            نفر در فهرست نیست؟ دعوت به مزرعه
          </Link>
        </div>
        <div className="field">
          <label>بازدیدکننده</label>
          <select value={reviewerId} onChange={(e) => setReviewerId(e.target.value)}>
            <option value="">بدون بازدید</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>پیش‌نیاز (requires)</label>
          <select value={requireWorkId} onChange={(e) => setRequireWorkId(e.target.value)}>
            <option value="">بدون پیش‌نیاز</option>
            {works.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}
              </option>
            ))}
          </select>
        </div>
        {requireWorkId && (
          <div className="field">
            <label>رویداد لازم</label>
            <select
              value={requireEvent}
              onChange={(e) => setRequireEvent(e.target.value)}
            >
              <option value="report_completed">گزارش اتمام</option>
              <option value="arrived">رسیدن بار</option>
              <option value="delivered">تحویل</option>
              <option value="approved">تأیید بازدید</option>
            </select>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn" type="submit" disabled={saving}>
          ایجاد کار
        </button>
      </section>
    </form>
  );
}

function RolesPage({ personId, farmId }: { personId: string; farmId: string }) {
  const [roles, setRoles] = useState<
    Awaited<ReturnType<typeof api.roles>>["roles"]
  >([]);
  const [catalog, setCatalog] = useState<{ key: string; label: string }[]>([]);
  const [nameFa, setNameFa] = useState("");
  const [touched, setTouched] = useState(false);
  const [selected, setSelected] = useState<string[]>(["board.read"]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);

  async function refresh() {
    const [roleRes, farm] = await Promise.all([
      api.roles(personId, farmId),
      api.farm(personId, farmId),
    ]);
    setRoles(roleRes.roles);
    setCatalog(roleRes.catalog);
    setCanManage(farm.canManageRoles);
  }

  useEffect(() => {
    void refresh().catch((err) =>
      setError(err instanceof Error ? err.message : "خطا"),
    );
  }, [personId, farmId]);

  async function createRole(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!nameFa.trim()) {
      setError("نام نقش لازم است");
      return;
    }
    setError(null);
    try {
      await api.createRole(personId, farmId, {
        name_fa: nameFa.trim(),
        permissions: selected,
      });
      setNameFa("");
      setSelected(["board.read"]);
      setTouched(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    }
  }

  return (
    <div className="stack">
      <section className="panel">
        <h2>نقش‌ها و دسترسی</h2>
        <p className="muted">
          نقش‌های پیش‌فرض قابل ویرایش‌اند. ادمین نقش می‌سازد و دسترسی می‌دهد — لزوماً
          مالک یا مدیر نیست.
        </p>
      </section>
      {roles.map((role) => (
        <section key={role.id} className="panel stack">
          <strong>
            {role.name_fa}{" "}
            <span className="muted">
              ({role.key}
              {role.is_system ? " · پیش‌فرض" : ""})
            </span>
          </strong>
          {editingId === role.id ? (
            <>
              <div className="check-grid">
                {catalog.map((p) => (
                  <label key={p.key}>
                    <input
                      type="checkbox"
                      checked={editPerms.includes(p.key)}
                      onChange={(e) =>
                        setEditPerms((prev) =>
                          e.target.checked
                            ? [...prev, p.key]
                            : prev.filter((x) => x !== p.key),
                        )
                      }
                    />
                    {p.label}
                  </label>
                ))}
              </div>
              <div className="row">
                <button
                  className="btn"
                  type="button"
                  onClick={() =>
                    void api
                      .updateRole(personId, farmId, role.id, {
                        permissions: editPerms,
                      })
                      .then(async () => {
                        setEditingId(null);
                        await refresh();
                      })
                      .catch((err) =>
                        setError(err instanceof Error ? err.message : "خطا"),
                      )
                  }
                >
                  ذخیره
                </button>
                <button
                  className="btn ghost"
                  type="button"
                  onClick={() => setEditingId(null)}
                >
                  انصراف
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="muted">
                {role.permissions
                  .map((p) => catalog.find((c) => c.key === p)?.label || p)
                  .join(" · ")}
              </div>
              {canManage && (
                <button
                  className="btn ghost"
                  type="button"
                  onClick={() => {
                    setEditingId(role.id);
                    setEditPerms([...role.permissions]);
                  }}
                >
                  ویرایش دسترسی
                </button>
              )}
            </>
          )}
        </section>
      ))}
      {canManage && (
        <form className="panel stack" onSubmit={createRole} noValidate>
          <h3>نقش جدید</h3>
          <div className="field">
            <label>نام نقش</label>
            <input
              className={touched && !nameFa.trim() ? "invalid" : undefined}
              value={nameFa}
              onChange={(e) => setNameFa(e.target.value)}
              onBlur={() => setTouched(true)}
              placeholder="مثلاً انباردار"
            />
            {touched && !nameFa.trim() && (
              <p className="field-error">نام نقش را بنویسید</p>
            )}
          </div>
          <div className="check-grid">
            {catalog.map((p) => (
              <label key={p.key}>
                <input
                  type="checkbox"
                  checked={selected.includes(p.key)}
                  onChange={(e) =>
                    setSelected((prev) =>
                      e.target.checked
                        ? [...prev, p.key]
                        : prev.filter((x) => x !== p.key),
                    )
                  }
                />
                {p.label}
              </label>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn" type="submit">
            ایجاد نقش
          </button>
        </form>
      )}
      {!canManage && (
        <p className="muted">برای ساخت نقش به دسترسی ادمین / roles.manage نیاز است.</p>
      )}
    </div>
  );
}

function PeoplePage({ personId, farmId }: { personId: string; farmId: string }) {
  const [members, setMembers] = useState<
    Awaited<ReturnType<typeof api.farmPeople>>["people"]
  >([]);
  const [roles, setRoles] = useState<
    Awaited<ReturnType<typeof api.roles>>["roles"]
  >([]);
  const [personPick, setPersonPick] = useState("");
  const [rolePick, setRolePick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);

  async function refresh() {
    const [peopleRes, roleRes, farm] = await Promise.all([
      api.farmPeople(personId, farmId),
      api.roles(personId, farmId),
      api.farm(personId, farmId),
    ]);
    setMembers(peopleRes.people);
    setRoles(roleRes.roles);
    setCanManage(farm.canManagePeople);
    if (!rolePick && roleRes.roles[0]) setRolePick(roleRes.roles[0].id);
  }

  useEffect(() => {
    void refresh().catch((err) =>
      setError(err instanceof Error ? err.message : "خطا"),
    );
  }, [personId, farmId]);

  return (
    <div className="stack">
      <section className="panel stack">
        <h2>افراد مزرعه</h2>
        <p className="muted">
          اعضا و نقش‌ها. برای نفر جدید از دعوت استفاده کنید تا خودش بپیوندد.
        </p>
        <Link className="btn" to={`/farm/${farmId}/people/invite`}>
          دعوت نفر جدید
        </Link>
      </section>
      {members.map((m) => (
        <div key={m.id} className="work-card" style={{ cursor: "default" }}>
          <div className="meta">
            <strong>{m.name}</strong>
            <span className="muted">{m.role_name_fa}</span>
          </div>
        </div>
      ))}
      {canManage && (
        <section className="panel stack">
          <h3>تغییر نقش عضو موجود</h3>
          <div className="field">
            <label>شخص</label>
            <select value={personPick} onChange={(e) => setPersonPick(e.target.value)}>
              <option value="">انتخاب</option>
              {members.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>نقش</label>
            <select value={rolePick} onChange={(e) => setRolePick(e.target.value)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name_fa}
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn"
            type="button"
            onClick={() => {
              if (!personPick || !rolePick) {
                setError("شخص و نقش را انتخاب کنید");
                return;
              }
              void api
                .setMember(personId, farmId, {
                  personId: personPick,
                  roleId: rolePick,
                })
                .then(refresh)
                .catch((err) => setError(err instanceof Error ? err.message : "خطا"));
            }}
          >
            ذخیره عضویت
          </button>
          <p className="muted">برای نفر جدید از دعوت استفاده کنید.</p>
          {error && <p className="error">{error}</p>}
        </section>
      )}
    </div>
  );
}

function MaterialsPage({ personId, farmId }: { personId: string; farmId: string }) {
  const [lots, setLots] = useState<Awaited<ReturnType<typeof api.materials>>["lots"]>(
    [],
  );
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState("کود باغ");
  const [qty, setQty] = useState(6);
  const [unit, setUnit] = useState("کیسه");
  const [place, setPlace] = useState("انبار شمالی");
  const [error, setError] = useState<string | null>(null);
  const [canMove, setCanMove] = useState(false);

  async function refresh() {
    const [mat, farm, peeps] = await Promise.all([
      api.materials(personId, farmId),
      api.farm(personId, farmId),
      api.farmPeople(personId, farmId),
    ]);
    setLots(mat.lots);
    setCanMove(farm.canMoveMaterials);
    setPeople(peeps.people);
  }

  useEffect(() => {
    void refresh().catch((err) =>
      setError(err instanceof Error ? err.message : "خطا"),
    );
  }, [personId, farmId]);

  return (
    <div className="stack">
      <section className="panel">
        <h2>مواد و امانت</h2>
        <p className="muted">خرید برنامه‌ای با رسیدن بار فرق دارد. بپرسید کیسه‌ها کجاست.</p>
      </section>
      {lots.map((lot) => (
        <section key={lot.id} className="panel stack">
          <strong>
            {lot.name} · {toPersianDigits(lot.planned_qty)} {lot.unit} · {lot.status}
          </strong>
          <span className="muted">
            در محل ({lot.place_text || "—"}): {toPersianDigits(lot.on_hand_at_place)}
          </span>
          {lot.custody.map((c) => (
            <span key={c.name} className="chip">
              نزد {c.name}: {toPersianDigits(c.qty)}
            </span>
          ))}
          {canMove && (
            <div className="row">
              <button
                className="btn secondary"
                type="button"
                onClick={() =>
                  void api
                    .moveMaterial(personId, farmId, lot.id, {
                      kind: "arrive",
                      qty: lot.planned_qty,
                      toPlace: lot.place_text || place,
                      clientEventId: `arrive-${lot.id}`,
                    })
                    .then(refresh)
                }
              >
                تأیید رسیدن
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const custodian = people.find((p) => p.name.includes("رضا")) || people[0];
                  if (!custodian) return;
                  void api
                    .moveMaterial(personId, farmId, lot.id, {
                      kind: "collect",
                      qty: 2,
                      fromPlace: lot.place_text || place,
                      custodianId: custodian.id,
                      clientEventId: `collect-${lot.id}-2`,
                    })
                    .then(refresh);
                }}
              >
                برداشت ۲ توسط رضا
              </button>
            </div>
          )}
        </section>
      ))}
      {canMove && (
        <section className="panel stack">
          <h3>خرید برنامه‌ای</h3>
          <div className="field">
            <label>نام</label>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label>مقدار</label>
            <input
              type="number"
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label>واحد</label>
            <input value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="field">
            <label>محل</label>
            <input value={place} onChange={(e) => setPlace(e.target.value)} />
          </div>
          <button
            className="btn"
            type="button"
            onClick={() => {
              if (!name.trim()) {
                setError("نام مواد لازم است");
                return;
              }
              void api
                .createMaterial(personId, farmId, {
                  name,
                  unit,
                  plannedQty: qty,
                  placeText: place,
                })
                .then(refresh)
                .catch((err) => setError(err instanceof Error ? err.message : "خطا"));
            }}
          >
            ثبت خرید برنامه‌ای
          </button>
        </section>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function AiPage({ personId, farmId }: { personId: string; farmId: string }) {
  const navigate = useNavigate();
  const [text, setText] = useState(
    "شش کیسه برای باغ می‌خرم. وقتی به انبار شمالی رسید، از رضا بخواه پنجشنبه دو تا را به قطعه پایین ببرد. بعد از تمام شدن کار، سارا بازدید کند.",
  );
  const [question, setQuestion] = useState<string | null>(null);
  const [options, setOptions] = useState<{ id: string; label: string }[]>([]);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(clarify?: string) {
    setError(null);
    try {
      const res = await api.aiInterpret(personId, farmId, { text, clarify });
      if (res.question && res.options) {
        setQuestion(res.question);
        setOptions(res.options);
        setResult(null);
        return;
      }
      setQuestion(null);
      setOptions([]);
      setResult(
        res.created
          ? `ساخته شد (شبیه‌سازی‌شده). ${res.inferredDateLabel || ""}`
          : res.suggestion?.title || "پیشنهاد ثبت شد",
      );
      if (res.created) navigate(`/farm/${farmId}/tickets`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا");
    }
  }

  return (
    <div className="stack">
      <section className="panel">
        <h2>دستیار</h2>
        <p className="muted">
          پاسخ‌ها شبیه‌سازی‌شده‌اند تا بدون وابستگی به مدل خارجی کار کند. گفته اصلی
          حفظ می‌شود.
        </p>
      </section>
      <section className="panel stack">
        <div className="field">
          <label>دستور فارسی</label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} />
        </div>
        <button className="btn" type="button" onClick={() => void run()}>
          تفسیر کن
        </button>
        {question && (
          <div className="stack">
            <strong>{question}</strong>
            {options.map((o) => (
              <button
                key={o.id}
                className="btn secondary"
                type="button"
                onClick={() => void run(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        {result && <p className="status-done">{result}</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  );
}

function WorkerPage() {
  const { token = "" } = useParams();
  const [loading, setLoading] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.worker>> | null>(
    null,
  );
  const [note, setNote] = useState("");
  const [hours, setHours] = useState("");
  const [queued, setQueued] = useState(false);

  useEffect(() => {
    void api
      .worker(token)
      .then((res) => {
        setData(res);
        applyFarmTheme(res.farm_type);
        if (res.latest_report || res.latest_review) setConfirmed(true);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطا"))
      .finally(() => setLoading(false));
  }, [token]);

  async function submitReport(outcome: "done" | "partial" | "declined") {
    if (!data) return;
    const clientEventId =
      sessionStorage.getItem(`report:${token}`) || crypto.randomUUID();
    sessionStorage.setItem(`report:${token}`, clientEventId);
    const body = {
      outcome,
      note: note.trim() || undefined,
      hours: hours ? Number(hours) : null,
      clientEventId,
    };
    try {
      if (!navigator.onLine) throw new Error("offline");
      await api.report(token, body);
      setData(await api.worker(token));
    } catch {
      enqueueOutbox({
        id: clientEventId,
        kind: "report",
        path: `/api/worker/${token}/report`,
        body,
      });
      setQueued(true);
    }
  }

  async function submitReview(decision: "approved" | "returned") {
    if (!data) return;
    const clientEventId =
      sessionStorage.getItem(`review:${token}`) || crypto.randomUUID();
    sessionStorage.setItem(`review:${token}`, clientEventId);
    const body = { decision, note: note.trim() || undefined, clientEventId };
    try {
      if (!navigator.onLine) throw new Error("offline");
      await api.review(token, body);
      setData(await api.worker(token));
    } catch {
      enqueueOutbox({
        id: clientEventId,
        kind: "review",
        path: `/api/worker/${token}/review`,
        body,
      });
      setQueued(true);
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
        <p className="error">{error || "پیدا نشد"}</p>
      </div>
    );
  }

  const isReview = data.role_kind === "review";

  return (
    <div className="app-shell" dir="rtl">
      <div className="brand" style={{ marginBottom: 16 }}>
        <FarmLogo type={data.farm_type} size={44} />
        <div>
          <h1 style={{ margin: 0, fontSize: "1.15rem" }}>
            {data.assignee_name}، این کار به شما سپرده شده
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            از {data.farm_name}
          </p>
        </div>
      </div>
      <section className="panel stack">
        <strong>{data.title}</strong>
        {!data.ready &&
          data.blockedBy.map((b, i) => (
            <span key={i} className="status-partial">
              هنوز آماده نیست · منتظر {eventLabel(b.requiredEvent)} ·{" "}
              {b.requiredTitle}
            </span>
          ))}
        {data.due_date && (
          <span className="muted">{formatJalaliDay(data.due_date)}</span>
        )}
        {data.original_instruction && (
          <span className="muted">گفته کشاورز: {data.original_instruction}</span>
        )}
      </section>

      {!confirmed ? (
        <button className="btn block" type="button" onClick={() => setConfirmed(true)}>
          من {data.assignee_name} هستم
        </button>
      ) : queued ? (
        <section className="panel">
          <p>روی گوشی ماند. با برگشت خط فرستاده می‌شود.</p>
          <p className="muted">صف: {toPersianDigits(loadOutbox().length)}</p>
        </section>
      ) : isReview && data.latest_review ? (
        <section className="panel stack">
          <h2>بازدید ثبت شد</h2>
          <p>{outcomeLabel(data.latest_review.decision)}</p>
          <p className="muted">تأیید نتیجه ساعت کار را تأیید نمی‌کند.</p>
        </section>
      ) : !isReview && data.latest_report ? (
        <section className="panel stack">
          <h2>گزارش شما ثبت شد</h2>
          <p>کشاورز آن را می‌بیند. لازم نیست زنگ بزنید.</p>
          <p>{outcomeLabel(data.latest_report.outcome)}</p>
          {data.latest_report.note && <p>{data.latest_report.note}</p>}
        </section>
      ) : (
        <section className="panel stack">
          <h2>{isReview ? "نتیجه کار" : "چه شد؟"}</h2>
          {!data.ready && (
            <p className="error">دکمه‌ها تا برطرف شدن پیش‌نیاز خاموش‌اند.</p>
          )}
          <div className="field">
            <label>توضیح</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {!isReview && (
            <div className="field">
              <label>ساعت</label>
              <input value={hours} onChange={(e) => setHours(e.target.value)} />
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <div className="outcome-grid">
            {isReview ? (
              <>
                <button
                  className="btn"
                  type="button"
                  disabled={!data.ready}
                  onClick={() => void submitReview("approved")}
                >
                  تأیید نتیجه
                </button>
                <button
                  className="btn ghost"
                  type="button"
                  disabled={!data.ready}
                  onClick={() => void submitReview("returned")}
                >
                  برگشت برای اصلاح
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn"
                  type="button"
                  disabled={!data.ready}
                  onClick={() => void submitReport("done")}
                >
                  انجام شد
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={!data.ready}
                  onClick={() => void submitReport("partial")}
                >
                  بخشی انجام شد
                </button>
                <button
                  className="btn ghost"
                  type="button"
                  disabled={!data.ready}
                  onClick={() => void submitReport("declined")}
                >
                  نمی‌توانم انجام دهم
                </button>
              </>
            )}
          </div>
        </section>
      )}
    </div>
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
    setPersonId: (id: string) => void | Promise<void>;
    demoLogin: boolean;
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

function AppRoutes() {
  const [people, setPeople] = useState<Person[]>([]);
  const [personId, setPersonIdState] = useState("");
  const [demoLogin, setDemoLogin] = useState(true);
  const [farms, setFarms] = useState<FarmSummary[]>([]);
  const [farmId, setFarmIdState] = useState<string | null>(loadFarmId());
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  function adoptPerson(id: string) {
    setPersonIdState(id);
    setFarmIdState(null);
    saveFarmId(null);
  }

  async function setPersonId(id: string) {
    if (demoLogin) await api.login(id);
    adoptPerson(id);
  }

  function setFarmId(id: string | null) {
    setFarmIdState(id);
    saveFarmId(id);
  }

  useEffect(() => {
    void (async () => {
      try {
        const me = await api.me();
        setDemoLogin(me.demoLogin);
        let accounts: Person[] = [];
        if (me.demoLogin) {
          const demo = await api.demoAccounts();
          accounts = demo.people;
          setPeople(accounts);
        } else if (me.person) {
          setPeople([me.person]);
        }

        if (me.person) {
          setPersonIdState(me.person.id);
        } else {
          // Guests land on signup homepage — never auto-login a demo account.
          setBootError("need-auth");
        }
        setReady(true);
      } catch (err) {
        setBootError(err instanceof Error ? err.message : "خطا");
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!ready || !personId) return;
    void api.farms(personId).then((res) => {
      setFarms(res.farms);
      if (farmId && !res.farms.find((f) => f.id === farmId)) setFarmId(null);
    });
  }, [personId, ready]);

  const shellProps = useMemo(
    () => ({ people, personId, setPersonId, demoLogin, farms, farmId, setFarmId }),
    [people, personId, demoLogin, farms, farmId],
  );

  if (!ready) {
    return (
      <div className="app-shell" dir="rtl">
        <p>در حال آماده‌سازی…</p>
      </div>
    );
  }

  if (bootError && bootError !== "need-auth") {
    return (
      <div className="app-shell" dir="rtl">
        <p className="error">{bootError}</p>
      </div>
    );
  }

  if (!personId) {
    return (
      <Routes>
        <Route path="/w/:token" element={<WorkerPage />} />
        <Route
          path="/join/:token"
          element={<JoinPage setPersonId={adoptPerson} setFarmId={setFarmId} />}
        />
        <Route
          path="/"
          element={
            <SignupPage
              setPersonId={adoptPerson}
              demoLogin={demoLogin}
              demoPeople={people}
              onDemoLogin={setPersonId}
            />
          }
        />
        <Route
          path="/signup"
          element={
            <SignupPage
              setPersonId={adoptPerson}
              demoLogin={demoLogin}
              demoPeople={people}
              onDemoLogin={setPersonId}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/w/:token" element={<WorkerPage />} />
      <Route path="/" element={<Navigate to="/farms" replace />} />
      <Route
        path="/farms"
        element={
          <DemoShell {...shellProps}>
            <FarmsHome farms={farms} setFarmId={setFarmId} />
          </DemoShell>
        }
      />
      <Route
        path="/my-tasks"
        element={
          <DemoShell {...shellProps}>
            <MyTasksPage personId={personId} setFarmId={setFarmId} />
          </DemoShell>
        }
      />
      <Route
        path="/farms/new"
        element={
          <DemoShell {...shellProps}>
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
        element={<Navigate to="status" replace />}
      />
      <Route
        path="/farm/:farmId/status"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <StatusPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/tickets"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <BoardPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/tickets/new"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <AssignPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/tickets/invite"
        element={<Navigate to="../people/invite" replace />}
      />
      <Route
        path="/farm/:farmId/tickets/:workId"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <TaskDetailPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/people/invite"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <InvitePage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/assign"
        element={<Navigate to="../tickets/new" replace />}
      />
      <Route
        path="/farm/:farmId/admin"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <AdminHome farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/admin/roles"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <RolesPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/people"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <PeoplePage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/materials"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <MaterialsPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/ai"
        element={
          <FarmRoute
            shellProps={shellProps}
            setFarmId={setFarmId}
            render={(id) => <AiPage personId={personId} farmId={id} />}
          />
        }
      />
      <Route
        path="/farm/:farmId/roles"
        element={<Navigate to="../admin/roles" replace />}
      />
      <Route
        path="/farm/:farmId/admin/people"
        element={<Navigate to="../people" replace />}
      />
      <Route
        path="/farm/:farmId/admin/materials"
        element={<Navigate to="../materials" replace />}
      />
      <Route
        path="/farm/:farmId/admin/ai"
        element={<Navigate to="../ai" replace />}
      />
      <Route path="/tickets" element={<Navigate to="/my-tasks" replace />} />
      <Route path="/admin" element={<Navigate to="/farms" replace />} />
      <Route
        path="/join/:token"
        element={
          <JoinPage setPersonId={adoptPerson} setFarmId={setFarmId} />
        }
      />
      <Route
        path="/signup"
        element={
          <SignupPage
            setPersonId={adoptPerson}
            demoLogin={demoLogin}
            demoPeople={people}
            onDemoLogin={setPersonId}
          />
        }
      />
      <Route path="*" element={<Navigate to="/farms" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
