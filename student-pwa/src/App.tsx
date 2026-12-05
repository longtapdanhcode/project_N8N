import { useEffect, useState } from "react";
import {
  CalendarDays,
  GraduationCap,
  WifiOff,
  AlertCircle,
  CalendarCheck2, BookOpenCheck, MessageSquare, ClipboardList, FolderKanban,
} from "lucide-react";
import {
  getGrades,
  USE_MOCK,
  logoutPortal,
  type Grade,
  type PortalSession,
} from "./lib/api";
import {
  Registration,
  FAQ,
  Assignments,
  Attendance,
  Theses,
} from "./components/StudentServices";
import { Timetable } from "./components/Timetable";
import { SyncStatus } from "./components/SyncStatus";
import { startSync } from "./lib/sync";
import { disablePush } from "./lib/push";
import { loadProfile } from "./lib/profile";

const TABS: readonly string[] = [
  "schedule",
  "grades",
  "attendance",
  "registration",
  "faq",
  "assignments",
  "theses",
];

export function Skeleton() {
  return (
    <div className="skeleton-list" role="status" aria-label="Đang tải">
      <div />
      <div />
      <div />
    </div>
  );
}

function Grades({ studentId }: { studentId: string }) {
  const [grades, setGrades] = useState<Grade[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const load = () => {
    setState("loading");
    void getGrades(studentId)
      .then((data) => {
        setGrades(data);
        setState("ready");
      })
      .catch(() => setState("error"));
  };
  useEffect(load, [studentId]);
  return (
    <section>
      <div className="section-heading">
        <h2>Kết quả học tập</h2>
        <span className="muted">Học kỳ I</span>
      </div>
      <p className="help">
        Khi mất mạng, điểm số được lấy từ lần xem gần nhất trên thiết bị này.
      </p>
      {state === "loading" ? (
        <Skeleton />
      ) : state === "error" ? (
        <div className="empty error">
          <AlertCircle />
          <p>Chưa tải được điểm số. Kết nối mạng để tải dữ liệu lần đầu.</p>
          <button className="secondary" onClick={load}>
            Thử lại
          </button>
        </div>
      ) : grades.length === 0 ? (
        <div className="empty">Chưa có điểm trong học kỳ này.</div>
      ) : (
        <div className="list">
          {grades.map((grade) => (
            <div className="grade-row" key={grade.course}>
              <div>
                {grade.course}
                <small>{grade.credits} tín chỉ</small>
              </div>
              <strong>{grade.score.toFixed(1)}</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function App({ session }: { session?: PortalSession }) {
  const [profile, setProfile] = useState(() => loadProfile(localStorage, session));
  const [draft, setDraft] = useState(profile);
  const [online, setOnline] = useState(navigator.onLine);
  const [swError, setSwError] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  // Mở thẳng tab từ #hash (ví dụ thông báo đẩy trỏ tới #assignments).
  const [tab, setTab] = useState(() => {
    const fromHash = window.location.hash.slice(1);
    if (TABS.includes(fromHash) && (fromHash !== "schedule" || USE_MOCK)) return fromHash;
    return USE_MOCK ? "schedule" : "attendance";
  });
  useEffect(startSync, []);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "open-tab" && TABS.includes(event.data.tab))
        setTab(event.data.tab);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    const error = () => setSwError(true);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("sw-error", error);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("sw-error", error);
    };
  }, []);

  const handleLogout = async () => {
    try {
      // Người dùng sau trên cùng thiết bị không được nhận thông báo của tài khoản này.
      await disablePush().catch(() => undefined);
      await logoutPortal();
      localStorage.removeItem('vku_user');
      sessionStorage.clear();
      window.location.replace('/');
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Chưa đăng xuất được. Hãy thử lại.');
    }
  };

  return (
    <div className="student-portal">
      <header>
        <a className="brand" href="/">
          VKU <span>Sinh viên</span>
        </a>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <SyncStatus online={online} />
          <button
            onClick={handleLogout}
            className="secondary"
          >
            Đăng xuất
          </button>
        </div>
      </header>
      <main>
        {logoutError && (
          <p className="inline-error" role="alert">
            {logoutError}
          </p>
        )}
        <div className="page-heading">
          <div>
            <p className="workspace-label">VKU / KHÔNG GIAN HỌC TẬP</p>
            <h1>Học tập</h1>
            <p className="muted">
              MSSV <span className="separator">/</span> {profile.studentId || "Chưa có"}
            </p>
          </div>
          <span className="semester">Học kỳ I · 2026–2027</span>
        </div>
        <details className="profile">
          <summary>Thông tin sinh viên</summary>
          <form
            className="service-form"
            onSubmit={(e) => {
              e.preventDefault();
              const saved = {
                ...draft,
                studentId: session ? profile.studentId : draft.studentId.trim(),
                email: draft.email.trim(),
              };
              localStorage.setItem("vku-profile", JSON.stringify(saved));
              setProfile(saved);
            }}
          >
            <p className="help">
              {session ? "MSSV lấy từ tài khoản đăng nhập." : "Nhập MSSV của bạn và lưu hồ sơ."}
              {" "}Kiểm tra email và học kỳ trước khi đăng ký học phần.
            </p>
            <label className="field">
              MSSV
              <input
                required
                maxLength={100}
                readOnly={!!session}
                value={draft.studentId}
                onChange={(e) =>
                  setDraft({ ...draft, studentId: e.target.value })
                }
              />
            </label>
            <label className="field">
              Email sinh viên
              <input
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              />
            </label>
            <label className="field">
              Học kỳ
              <input
                required
                value={draft.semester}
                onChange={(e) =>
                  setDraft({ ...draft, semester: e.target.value })
                }
              />
            </label>
            <button className="secondary">Lưu thông tin</button>
          </form>
        </details>
        {swError && (
          <p className="inline-error" role="alert">
            Chưa bật được chế độ offline. Hãy tải lại trang khi có mạng.
          </p>
        )}
        {!online && (
          <div className="notice">
            <WifiOff />
            <span>
              Bạn đang ngoại tuyến. Dữ liệu đã lưu gần nhất vẫn xem được trên
              thiết bị.
            </span>
          </div>
        )}
        <nav aria-label="Chức năng">
          {USE_MOCK && (
            <button
              className={`tab ${tab === "schedule" ? "active" : ""}`}
              aria-current={tab === "schedule" ? "page" : undefined}
              onClick={() => setTab("schedule")}
            >
              <CalendarDays />
              Lịch học
            </button>
          )}
          <button
            className={`tab ${tab === "grades" ? "active" : ""}`}
            aria-current={tab === "grades" ? "page" : undefined}
            onClick={() => setTab("grades")}
          >
            <GraduationCap />
            Điểm số
          </button>
          {([
            ["attendance", "Điểm danh", CalendarCheck2],
            ["registration", "Đăng ký học phần", BookOpenCheck],
            ["faq", "Hỏi đáp", MessageSquare],
            ["assignments", "Bài tập", ClipboardList],
            ["theses", "Đồ án", FolderKanban],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              className={`tab ${tab === id ? "active" : ""}`}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
            >
              <Icon />{label}
            </button>
          ))}
        </nav>
        {!profile.studentId ? (
          <p className="notice" role="status">
            {session
              ? "Tài khoản chưa có MSSV. Hãy đăng nhập lại."
              : "Nhập MSSV ở Hồ sơ (Thông tin sinh viên) để tiếp tục."}
          </p>
        ) : (
          <div key={`${tab}:${profile.studentId}`}>
            {tab === "grades" && <Grades studentId={profile.studentId} />}
            {tab === "schedule" && USE_MOCK && <Timetable studentId={profile.studentId} />}
            {tab === "attendance" && <Attendance profile={profile} />}
            {tab === "registration" && <Registration profile={profile} />}
            {tab === "faq" && <FAQ profile={profile} />}
            {tab === "assignments" && <Assignments profile={profile} />}
            {tab === "theses" && <Theses profile={profile} />}
          </div>
        )}
        <footer>
          <span>VKU · Cổng sinh viên</span>
          <span>
            {USE_MOCK ? "Dữ liệu minh họa" : "Kết nối hệ thống đào tạo"}
          </span>
        </footer>
      </main>
    </div>
  );
}
