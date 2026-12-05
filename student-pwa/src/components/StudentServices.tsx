import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  askFAQ,
  type FAQAnswer,
  getCourses,
  getSections,
  registerCourse,
  getAssignedTasks,
  getMySubmissions,
  submitAssignmentFile,
  getSubmission,
  getAttendanceHistory,
  getTheses,
  updateMilestone,
  type AssignedTask,
  type Course,
  type ClassSection,
  type Profile,
  type SubmissionReceipt,
  type AttendanceRecord,
  type StudentThesis,
} from "../lib/api";
import { db } from "../lib/db";
import { queueClassAttendance } from "../lib/syncQueue";
import { scheduleSync } from "../lib/sync";
import { ArrowLeft, Bell, BellOff, MessageSquarePlus } from "lucide-react";
import {
  disablePush,
  enablePush,
  getPushState,
  type PushState,
} from "../lib/push";

const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Không thể kết nối. Vui lòng thử lại.";
export function Loading() {
  return (
    <div className="skeleton-list" role="status" aria-label="Đang tải">
      <div />
      <div />
    </div>
  );
}
export function ErrorNotice({ error }: { error: string }) {
  return error ? (
    <p className="inline-error" role="alert">
      {error}
    </p>
  ) : null;
}

export function Registration({ profile }: { profile: Profile }) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [sections, setSections] = useState<ClassSection[]>([]);
  const [course, setCourse] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [registeredIds, setRegisteredIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(`vku-registered-${profile.studentId}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [c, s] = await Promise.all([getCourses(), getSections()]);
      setCourses(c);
      setSections(s);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const register = async (section: ClassSection) => {
    if (!profile.studentId || !profile.email || !profile.semester) {
      setError(
        "Điền MSSV, email và học kỳ ở Thông tin sinh viên trước khi đăng ký.",
      );
      return;
    }
    setBusy(section.id);
    setError("");
    setNotice("");
    try {
      const result = await registerCourse(profile, section);
      setNotice(
        result.message ||
          "Máy chủ đã tiếp nhận đăng ký. Kết quả phụ thuộc kiểm tra sĩ số và điều kiện học phần.",
      );
      setRegisteredIds((prev) => {
        const next = prev.includes(section.id) ? prev : [...prev, section.id];
        try {
          localStorage.setItem(
            `vku-registered-${profile.studentId}`,
            JSON.stringify(next),
          );
        } catch {}
        return next;
      });
      setSections(await getSections());
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const visible = sections.filter((s) => !course || s.course_id === course);
  return (
    <section>
      <div className="section-heading">
        <h2>Đăng ký học phần</h2>
        <button
          className="secondary"
          disabled={loading || !!busy}
          onClick={() => void load()}
        >
          Tải lại
        </button>
      </div>
      <p className="help">
        Chọn lớp trong học kỳ {profile.semester}. Hệ thống kiểm tra môn tiên
        quyết và chỗ trống khi gửi đăng ký.
      </p>
      <label className="field">
        Môn học
        <select value={course} onChange={(e) => setCourse(e.target.value)}>
          <option value="">Tất cả môn học</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} · {c.course_name}
            </option>
          ))}
        </select>
      </label>
      <ErrorNotice error={error} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {loading ? (
        <Loading />
      ) : !visible.length ? (
        <div className="empty">
          {error
            ? "Chưa tải được danh sách lớp."
            : "Chưa có lớp học phần phù hợp."}
        </div>
      ) : (
        <div className="list">
          {visible.map((s) => {
            const isRegistered = registeredIds.includes(s.id);
            const isFull = s.current_enrolled >= s.max_capacity;
            const disabled = !!busy || isRegistered || isFull;
            return (
              <div className="grade-row" key={s.id}>
                <div>
                  <b>{s.course_name}</b>
                  <small>
                    {s.id} · Thứ {s.schedule_day} · Tiết {s.start_period}–
                    {s.end_period}
                  </small>
                  <small>
                    {s.current_enrolled}/{s.max_capacity} sinh viên
                  </small>
                </div>
                <button
                  className={isRegistered ? "secondary" : "primary"}
                  disabled={disabled}
                  onClick={() => void register(s)}
                >
                  {busy === s.id
                    ? "Đang gửi…"
                    : isRegistered
                      ? "Đã đăng ký"
                      : isFull
                        ? "Đã đủ chỗ"
                        : "Đăng ký"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface FAQTurn {
  question: string;
  answer: FAQAnswer;
}

export function FAQ({ profile }: { profile: Profile }) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<FAQTurn[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reset = () => {
    setTurns([]);
    setConversationId(undefined);
    setError("");
  };
  return (
    <section>
      <div className="section-heading">
        <div>
          <h2>Hỏi đáp học vụ</h2>
          <p className="help">
            Tra cứu quy chế và hướng dẫn học tập từ kho tài liệu của trường. Có
            thể hỏi tiếp, trợ lý nhớ vài câu gần nhất.
          </p>
        </div>
        {turns.length > 0 && (
          <button
            className="secondary icon-button"
            onClick={reset}
            disabled={busy}
          >
            <MessageSquarePlus />
            Hội thoại mới
          </button>
        )}
      </div>
      {turns.length > 0 && (
        <ol className="faq-thread" aria-label="Các câu đã hỏi">
          {turns.map((turn, i) => (
            <li key={i} className="response">
              <p className="faq-question">{turn.question}</p>
              <p className="prewrap">{turn.answer.answer}</p>
              {turn.answer.sources?.length ? (
                <>
                  <h3>Nguồn tham khảo</h3>
                  <ul>
                    {turn.answer.sources.map((c, j) => (
                      <li key={j}>{c.title}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {turn.answer.needsEscalation && (
                <p className="help">
                  Cần xác nhận thêm với cố vấn học tập trước khi thực hiện.
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
      {busy && <Loading />}
      <form
        className="service-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const asked = question.trim();
          setBusy(true);
          setError("");
          try {
            const answer = await askFAQ(asked, profile.studentId, conversationId);
            // Mã đổi nghĩa là máy chủ đã mở hội thoại mới (hết hạn hoặc không hợp lệ).
            const sameConversation =
              !!conversationId && answer.conversationId === conversationId;
            setTurns((prev) => [
              ...(sameConversation ? prev : []),
              { question: asked, answer },
            ]);
            setConversationId(answer.conversationId);
            setQuestion("");
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          {turns.length ? "Câu hỏi tiếp theo" : "Câu hỏi"}
          <textarea
            required
            maxLength={4000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              turns.length
                ? "Còn học kỳ hè thì sao?"
                : "Điều kiện đăng ký học phần là gì?"
            }
          />
        </label>
        <button className="primary" disabled={busy || !question.trim()}>
          {busy ? "Đang tra cứu…" : "Gửi câu hỏi"}
        </button>
      </form>
      <ErrorNotice error={error} />
      {!busy && turns.length === 0 && (
        <p className="help">Chưa có phản hồi. Nhập câu hỏi để bắt đầu.</p>
      )}
    </section>
  );
}

function SubmissionCard({
  receipt,
  onRefreshServer,
}: {
  receipt: SubmissionReceipt;
  onRefreshServer?: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    setError("");
    try {
      if (receipt.readToken) {
        const result = await getSubmission(receipt);
        await db.submissions.update(receipt.submissionId, {
          status: result.status,
          feedback: result.feedback,
          teacherReview: result.teacherReview,
        });
      }
      if (onRefreshServer) await onRefreshServer();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (receipt.status !== "QUEUED" || !receipt.readToken) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await getSubmission(receipt);
        if (disposed) return;
        await db.submissions.update(receipt.submissionId, {
          status: result.status,
          feedback: result.feedback,
          teacherReview: result.teacherReview,
        });
        if (result.status === "QUEUED") timer = setTimeout(poll, 5000);
        else if (onRefreshServer) void onRefreshServer();
      } catch (e) {
        if (!disposed) setError(message(e));
      }
    };
    timer = setTimeout(poll, 5000);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [receipt.submissionId, receipt.status, receipt.readToken]);
  const labels: Record<string, string> = {
    QUEUED: "AI đang chấm bài...",
    COMPLETED: "AI đã đánh giá",
    FAILED: "Xử lý thất bại",
    QUEUE_FAILED: "Chưa đưa được vào hàng đợi",
  };
  return (
    <article className="response">
      <div className="section-heading">
        <h3>{receipt.title}</h3>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void refresh()}
        >
          {busy ? "Đang tải…" : "Cập nhật kết quả"}
        </button>
      </div>
      <p className="help">
        {labels[receipt.status] || receipt.status}
        {receipt.submittedLate ? " · Nộp sau hạn" : ""}
        {receipt.attachment
          ? ` · Tệp: ${receipt.attachment.fileName} (${(receipt.attachment.sizeBytes / 1024).toFixed(1)} KB)`
          : ""}
      </p>
      <ErrorNotice error={error} />
      {receipt.teacherReview && (
        <div
          style={{
            marginTop: "10px",
            marginBottom: "10px",
            padding: "10px 12px",
            borderRadius: "6px",
            border: "1px solid var(--primary)",
            background: "var(--primary-soft)",
          }}
        >
          <p style={{ margin: 0 }}>
            <b style={{ color: "var(--primary)" }}>
              Điểm chính thức (Giảng viên xác nhận): {receipt.teacherReview.score}/10
            </b>
            {receipt.teacherReview.reviewerName
              ? ` · ${receipt.teacherReview.reviewerName}`
              : ""}
          </p>
          {receipt.teacherReview.comment && (
            <p className="prewrap" style={{ marginTop: "6px", marginBottom: 0 }}>
              {receipt.teacherReview.comment}
            </p>
          )}
        </div>
      )}
      {receipt.feedback && (
        <>
          <p>
            <b>{receipt.feedback.score}/10</b> · Điểm tham khảo từ AI
          </p>
          <p className="prewrap">{receipt.feedback.summary}</p>
          {(
            [
              ["strengths", "Điểm tốt"],
              ["weaknesses", "Cần cải thiện"],
              ["suggestions", "Gợi ý"],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <h3>{label}</h3>
              <ul>
                {receipt.feedback![key].map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </article>
  );
}

const PUSH_TEXT: Record<PushState, string> = {
  on: "Đã bật thông báo trên thiết bị này khi có nhận xét bài nộp.",
  off: "Bật thông báo để biết ngay khi AI chấm xong, kể cả khi đã đóng ứng dụng.",
  denied:
    "Trình duyệt đang chặn thông báo. Cho phép thông báo trong cài đặt trang rồi tải lại.",
  "needs-install":
    "Trên iPhone/iPad, thêm ứng dụng vào Màn hình chính rồi mở từ đó để nhận thông báo.",
  unsupported:
    "Trình duyệt này chưa hỗ trợ thông báo đẩy. Kết quả vẫn tự cập nhật khi mở ứng dụng.",
};

export function PushToggle() {
  const [state, setState] = useState<PushState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getPushState()
      .then((s) => active && setState(s))
      .catch(() => active && setState("unsupported"));
    return () => {
      active = false;
    };
  }, []);
  if (!state) return null;
  const canToggle = state === "on" || state === "off";
  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      setState(await (state === "on" ? disablePush() : enablePush()));
    } catch (e) {
      setError(message(e));
      setState(await getPushState().catch(() => state));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="push-toggle">
      <p className="row-status" role="status">
        {state === "on" ? <Bell aria-hidden /> : <BellOff aria-hidden />}
        {PUSH_TEXT[state]}
      </p>
      {canToggle && (
        <button
          className={state === "on" ? "secondary" : "primary"}
          disabled={busy || !navigator.onLine}
          onClick={() => void toggle()}
        >
          {busy ? "Đang xử lý…" : state === "on" ? "Tắt thông báo" : "Bật thông báo"}
        </button>
      )}
      <ErrorNotice error={error} />
    </div>
  );
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_FILE_ACCEPT =
  ".pdf,.docx,.txt,.md,.py,.js,.ts,.tsx,.jsx,.java,.c,.cpp,.h,.cs,.go,.rs,.html,.css,.json,.sql,.csv,.xml,.yaml,.yml";

function formatDueDate(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function Assignments({ profile }: { profile: Profile }) {
  const localReceipts = useLiveQuery(
    () => db.submissions.where("studentId").equals(profile.studentId).toArray(),
    [profile.studentId],
  );
  const [assignedTasks, setAssignedTasks] = useState<AssignedTask[]>([]);
  const [serverSubmissions, setServerSubmissions] = useState<SubmissionReceipt[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [note, setNote] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = async () => {
    setLoadingTasks(true);
    try {
      const [tasksRes, subsRes] = await Promise.allSettled([
        getAssignedTasks(),
        getMySubmissions(),
      ]);
      if (tasksRes.status === "fulfilled") {
        setAssignedTasks(tasksRes.value.data || []);
      }
      if (subsRes.status === "fulfilled") {
        setServerSubmissions(
          (subsRes.value.data || []).map((s) => ({
            ...s,
            readToken: "",
          })),
        );
      }
    } finally {
      setLoadingTasks(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [profile.studentId]);

  const selectedTask =
    assignedTasks.find((t) => t._id === selectedTaskId) || null;
  const blockedByDeadline = Boolean(
    selectedTask && selectedTask.isPastDue && !selectedTask.allowLate,
  );

  // Hợp nhất bài nộp trên server (có điểm GV xác nhận) với biên nhận cục bộ trên thiết bị
  const mergedReceipts: SubmissionReceipt[] = (() => {
    const map = new Map<string, SubmissionReceipt>();
    for (const s of serverSubmissions) {
      map.set(s.submissionId, s);
    }
    for (const r of localReceipts || []) {
      const fromServer = map.get(r.submissionId);
      if (fromServer) {
        map.set(r.submissionId, {
          ...r,
          ...fromServer,
          readToken: r.readToken,
        });
      } else {
        map.set(r.submissionId, r);
      }
    }
    return Array.from(map.values());
  })();

  const submissionsForTask = (task: AssignedTask) =>
    mergedReceipts.filter(
      (r) => r.assignmentId === task._id || (!r.assignmentId && r.title === task.title),
    );

  const openTask = (taskId: string) => {
    setSelectedTaskId(taskId);
    setSelectedFile(null);
    setFileInputKey((k) => k + 1);
    setNote("");
    setError("");
    setNotice("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    const file = e.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setFileInputKey((k) => k + 1);
      setError(
        `Tệp "${file.name}" nặng ${(file.size / (1024 * 1024)).toFixed(2)} MB, vượt quá giới hạn tối đa 10 MB.`,
      );
      return;
    }
    setSelectedFile(file);
  };

  // Màn hình chi tiết bài tập + nộp tệp & ghi chú khi sinh viên đã ấn chọn 1 bài tập
  if (selectedTask) {
    const taskSubmissions = submissionsForTask(selectedTask);
    return (
      <section>
        <div className="section-heading">
          <button
            type="button"
            className="secondary"
            onClick={() => openTask("")}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <ArrowLeft size={15} />
            Quay lại danh sách bài tập
          </button>
          <button
            type="button"
            className="secondary"
            disabled={loadingTasks || busy}
            onClick={() => void loadData()}
          >
            {loadingTasks ? "Đang tải…" : "Tải lại"}
          </button>
        </div>

        <article className="response" style={{ marginTop: "12px" }}>
          <h2 style={{ marginTop: 0 }}>{selectedTask.title}</h2>
          <p className="help">
            {selectedTask.courseName ? `${selectedTask.courseName} · ` : ""}
            {selectedTask.classId ? `Lớp ${selectedTask.classId} · ` : "Tất cả lớp · "}
            Hạn nộp: <b>{formatDueDate(selectedTask.dueDate)}</b>
            {selectedTask.isPastDue
              ? selectedTask.allowLate
                ? " · Đã quá hạn (cho phép nộp trễ)"
                : " · Đã hết hạn nộp"
              : " · Đang mở"}
          </p>
          {selectedTask.description && (
            <p className="prewrap">{selectedTask.description}</p>
          )}
          {selectedTask.criteria.length > 0 && (
            <div style={{ marginTop: "10px" }}>
              <h3>Tiêu chí đánh giá (AI Rubric)</h3>
              <ul>
                {selectedTask.criteria.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </article>

        <h3>Nộp bài tập</h3>
        {blockedByDeadline ? (
          <p className="inline-error" role="alert">
            Bài tập này đã hết thời hạn nộp ({formatDueDate(selectedTask.dueDate)}). Liên hệ giảng viên nếu cần mở nộp trễ.
          </p>
        ) : (
          <form
            className="service-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              setNotice("");
              try {
                if (!profile.studentId)
                  throw new Error(
                    "Điền MSSV ở Thông tin sinh viên trước khi nộp bài.",
                  );
                if (!selectedFile)
                  throw new Error(
                    "Vui lòng chọn 1 tệp bài tập (tối đa 10 MB) để nộp.",
                  );

                const result = await submitAssignmentFile({
                  studentId: profile.studentId,
                  assignmentId: selectedTask._id,
                  assignmentTitle: selectedTask.title,
                  file: selectedFile,
                  content: note.trim(),
                  criteria: selectedTask.criteria,
                });

                await db.submissions.put({
                  ...result,
                  title: selectedTask.title,
                  studentId: profile.studentId,
                });
                setSelectedFile(null);
                setFileInputKey((k) => k + 1);
                setNote("");
                setNotice(
                  "Đã nộp tệp thành công! AI đang đánh giá bài làm của bạn và chờ giảng viên xác nhận điểm.",
                );
                void loadData();
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              Tệp bài tập (chỉ 1 tệp, tối đa 10 MB) *
              <input
                key={fileInputKey}
                type="file"
                required
                accept={ALLOWED_FILE_ACCEPT}
                onChange={handleFileChange}
              />
            </label>
            <p className="help" style={{ marginTop: "-6px" }}>
              Hỗ trợ .pdf, .docx, .txt, .md và các tệp mã nguồn (.py, .js, .ts, .java, .c, .cpp, .html, .css, .sql, .json).
            </p>
            {selectedFile && (
              <div
                className="help"
                style={{ display: "flex", alignItems: "center", gap: "10px" }}
              >
                <span>
                  Đã chọn: <b>{selectedFile.name}</b> (
                  {(selectedFile.size / 1024).toFixed(1)} KB)
                </span>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setSelectedFile(null);
                    setFileInputKey((k) => k + 1);
                  }}
                >
                  Bỏ tệp
                </button>
              </div>
            )}

            <label className="field">
              Ghi chú cho giảng viên (tùy chọn)
              <textarea
                maxLength={5000}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú ngắn về bài làm của bạn (nếu có)..."
              />
            </label>

            <button
              className="primary"
              disabled={busy || !selectedFile}
            >
              {busy ? "Đang tải tệp & nộp bài…" : "Nộp tệp bài tập"}
            </button>
          </form>
        )}

        <ErrorNotice error={error} />
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        <h3>Lịch sử nộp &amp; kết quả đánh giá của bài này</h3>
        {taskSubmissions.length === 0 ? (
          <div className="empty">Bạn chưa nộp tệp nào cho bài tập này.</div>
        ) : (
          taskSubmissions.map((r) => (
            <SubmissionCard
              key={r.submissionId}
              receipt={r}
              onRefreshServer={loadData}
            />
          ))
        )}
      </section>
    );
  }

  // Màn hình mặc định: chỉ hiện danh sách bài tập giảng viên đã giao
  return (
    <section>
      <div className="section-heading">
        <h2>Danh sách bài tập</h2>
        <button
          className="secondary"
          disabled={loadingTasks}
          onClick={() => void loadData()}
        >
          {loadingTasks ? "Đang tải…" : "Tải lại"}
        </button>
      </div>
      <p className="help">
        Chọn một bài tập bên dưới để xem yêu cầu, nộp tệp bài làm (tối đa 10 MB) và theo dõi điểm AI cùng điểm giảng viên xác nhận.
      </p>
      <PushToggle />

      {loadingTasks ? (
        <Loading />
      ) : assignedTasks.length === 0 ? (
        <div className="empty">
          Hiện chưa có bài tập nào được giảng viên giao.
        </div>
      ) : (
        <div className="list">
          {assignedTasks.map((task) => {
            const subs = submissionsForTask(task);
            const latest = subs[0];
            const closed = task.isPastDue && !task.allowLate;
            let statusText = closed ? "Đã hết hạn" : "Chưa nộp";
            if (latest?.teacherReview) {
              statusText = `Điểm chốt: ${latest.teacherReview.score}/10`;
            } else if (latest?.feedback) {
              statusText = `AI: ${latest.feedback.score}/10 · Chờ GV xác nhận`;
            } else if (latest) {
              statusText = "Đã nộp · AI đang chấm";
            }

            return (
              <article
                key={task._id}
                className="response"
                onClick={() => openTask(task._id)}
                style={{ cursor: "pointer" }}
              >
                <div className="section-heading">
                  <h3 style={{ margin: 0 }}>{task.title}</h3>
                  <button
                    type="button"
                    className={latest ? "secondary" : "primary"}
                    onClick={(e) => {
                      e.stopPropagation();
                      openTask(task._id);
                    }}
                  >
                    {latest ? "Xem & nộp lại" : closed ? "Xem chi tiết" : "Nộp bài"}
                  </button>
                </div>
                <p className="help" style={{ marginTop: "6px" }}>
                  {task.courseName ? `${task.courseName} · ` : ""}
                  {task.classId ? `Lớp ${task.classId} · ` : "Tất cả lớp · "}
                  Hạn nộp: <b>{formatDueDate(task.dueDate)}</b> ·{" "}
                  <b>{statusText}</b>
                </p>
                {task.description && (
                  <p className="prewrap" style={{ marginBottom: 0 }}>
                    {task.description}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function Attendance({ profile }: { profile: Profile }) {
  const sections = useLiveQuery(() => db.sections.toArray());
  const queued = useLiveQuery(() => db.syncQueue.toArray());
  const lessons = useLiveQuery(
    () =>
      db.timetable.filter((l) => l.studentId === profile.studentId).toArray(),
    [profile.studentId],
  );
  const [sectionId, setSectionId] = useState("");
  const [date, setDate] = useState(() =>
    new Date().toLocaleDateString("en-CA"),
  );
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        getSections().then((s) =>
          db.transaction("rw", db.sections, async () => {
            await db.sections.clear();
            await db.sections.bulkPut(s);
          }),
        ),
        getAttendanceHistory(profile.studentId).then((h) => setHistory(h.data)),
      ]);
      const failed = results.find((r) => r.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, [profile.studentId]);
  return (
    <section>
      <div className="section-heading">
        <h2>Điểm danh</h2>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void load()}
        >
          Tải lại
        </button>
      </div>
      <p className="help">
        Chọn đúng lớp và ngày học. Khi mất mạng, phiếu điểm danh được giữ trên
        thiết bị đến khi máy chủ xác nhận.
      </p>
      <ErrorNotice error={error} />
      {!sections ? (
        <Loading />
      ) : (
        <form
          className="service-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            setBusy(true);
            try {
              const s = sections.find((s) => s.id === sectionId);
              if (!s || !profile.studentId)
                throw new Error("Chọn lớp và điền MSSV trước khi điểm danh.");
              let deviceId = localStorage.getItem("vku-device-id");
              if (!deviceId) {
                deviceId = crypto.randomUUID();
                localStorage.setItem("vku-device-id", deviceId);
              }

              await queueClassAttendance(profile.studentId, s, date, deviceId);
              scheduleSync();
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            Lớp học phần
            <select
              required
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
            >
              <option value="">Chọn lớp</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} · {s.course_name}
                </option>
              ))}
            </select>
          </label>
          {!sections.length && (
            <p className="help">
              Chưa có danh sách lớp. Kết nối mạng và bấm Tải lại.
            </p>
          )}
          <label className="field">
            Ngày học
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy || !sectionId}>
            Xác nhận có mặt
          </button>
        </form>
      )}
      <h3>Phiếu trên thiết bị</h3>
      {!lessons ? (
        <Loading />
      ) : !lessons.length ? (
        <div className="empty">Chưa có phiếu điểm danh.</div>
      ) : (
        <div className="list">
          {lessons.map((l) => (
            <div className="grade-row" key={l.id}>
              <div>
                {l.course}
                <small>
                  {l.code} · {l.date}
                </small>
              </div>
              <span>
                {l.attendance === "confirmed" ? "Đã đồng bộ" : "Chờ đồng bộ"}
                {queued?.find((q) => q.entityId === l.id)?.lastError && (
                  <small className="inline-error">
                    Chưa gửi được. Bấm Thử lại ở đầu trang khi có mạng.
                  </small>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      <h3>Lịch sử máy chủ (50 phiếu gần nhất)</h3>
      {!history.length ? (
        <p className="help">Chưa có lịch sử được tải.</p>
      ) : (
        <div className="list">
          {history.map((h, i) => (
            <div className="grade-row" key={i}>
              <span>
                {h.class_section_id}
                <small>{h.session_date}</small>
              </span>
              <span>
                {h.status === "PRESENT"
                  ? "Có mặt"
                  : h.status === "ABSENT"
                    ? "Vắng"
                    : h.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function Theses({ profile }: { profile: Profile }) {
  const [theses, setTheses] = useState<StudentThesis[]>([]);
  const [selectedThesisId, setSelectedThesisId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyMilestoneId, setBusyMilestoneId] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const ownTheses = theses.filter((t) => t.studentId === profile.studentId);
  const thesis =
    ownTheses.find((t) => t._id === selectedThesisId) || ownTheses[0] || null;

  const loadThesis = async () => {
    setLoading(true);
    setError("");
    try {
      const list = await getTheses(profile.studentId);
      const own = list.filter((t) => t.studentId === profile.studentId);
      setTheses(own);
      setSelectedThesisId((current) =>
        own.some((t) => t._id === current) ? current : own[0]?._id || "",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadThesis();
  }, [profile.studentId]);

  const handleCompleteMilestone = async (milestoneId: string) => {
    if (!thesis) return;
    setBusyMilestoneId(milestoneId);
    setError("");
    setActionNotice("");
    try {
      const res = await updateMilestone(thesis._id, milestoneId, "COMPLETED");
      if (res.success && res.thesis) {
        setTheses((current) =>
          current.map((t) => (t._id === res.thesis._id ? res.thesis : t)),
        );
        // The workflow saves feedback separately from the PATCH response's thesis snapshot.
        await loadThesis();
        setActionNotice("Đã cập nhật mốc đồ án thành công.");
      } else {
        await loadThesis();
        setActionNotice("Đã gửi cập nhật mốc đồ án.");
      }
    } catch (e) {
      setError(message(e));
      await loadThesis().catch(() => {});
    } finally {
      setBusyMilestoneId("");
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return "Đã hoàn thành";
      case "IN_PROGRESS":
        return "Đang thực hiện";
      case "PENDING":
      default:
        return "Chưa bắt đầu";
    }
  };

  const formatDate = (isoStr?: string) => {
    if (!isoStr) return "";
    try {
      return new Date(isoStr).toLocaleDateString("vi-VN");
    } catch {
      return isoStr;
    }
  };

  return (
    <section>
      <div className="section-heading">
        <h2>Đồ án tốt nghiệp</h2>
        <button
          className="secondary"
          disabled={loading || !!busyMilestoneId}
          onClick={() => void loadThesis()}
        >
          Tải lại
        </button>
      </div>
      <p className="help">
        Theo dõi tiến độ đề tài và nhận xét tự động từ Cố vấn AI cho từng mốc
        thời gian.
      </p>

      {!loading && ownTheses.length > 1 && (
        <label className="field">
          Chọn đồ án
          <select
            value={thesis?._id || ""}
            disabled={!!busyMilestoneId}
            onChange={(e) => {
              setSelectedThesisId(e.target.value);
              setError("");
              setActionNotice("");
            }}
          >
            {ownTheses.map((item) => (
              <option key={item._id} value={item._id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
      )}

      <ErrorNotice error={error} />
      {actionNotice && (
        <p className="notice" role="status">
          {actionNotice}
        </p>
      )}

      {loading ? (
        <Loading />
      ) : !thesis ? (
        <div className="empty">
          {error
            ? "Chưa tải được thông tin đồ án."
            : "Chưa có dữ liệu đồ án tốt nghiệp cho sinh viên này."}
        </div>
      ) : (
        <>
          <article className="response">
            <div className="section-heading">
              <h3>{thesis.title}</h3>
              <span className="semester">
                Tiến độ: <strong>{thesis.progressPercent}%</strong>
              </span>
            </div>
            {thesis.description && (
              <p className="muted">{thesis.description}</p>
            )}
            <div className="lesson-meta">
              <span>
                Sinh viên: <b>{thesis.studentName}</b> ({thesis.studentId})
              </span>
              {thesis.advisorName && (
                <span>
                  GVHD: <b>{thesis.advisorName}</b>
                </span>
              )}
              {thesis.department && <span>{thesis.department}</span>}
              <span>
                Điều kiện bảo vệ:{" "}
                <b
                  style={{
                    color:
                      thesis.defenseStatus === "ELIGIBLE"
                        ? "var(--primary)"
                        : "var(--muted)",
                  }}
                >
                  {thesis.defenseStatus === "ELIGIBLE"
                    ? "Đủ điều kiện"
                    : "Chưa đủ điều kiện"}
                </b>
              </span>
            </div>
          </article>

          <h3>Danh sách các mốc tiến độ (Milestones)</h3>
          {!thesis.milestones || thesis.milestones.length === 0 ? (
            <div className="empty">Chưa có mốc tiến độ nào.</div>
          ) : (
            <div className="list">
              {thesis.milestones.map((m) => {
                const isCompleted = m.status === "COMPLETED";
                const isBusy = busyMilestoneId === m._id;
                return (
                  <div className="grade-row" key={m._id} style={{ display: "block" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "16px",
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <b>{m.title}</b>
                        <small>
                          Hạn chót: {formatDate(m.deadline)} · Trạng thái:{" "}
                          <span
                            style={{
                              color: isCompleted
                                ? "var(--primary)"
                                : "var(--muted)",
                              fontWeight: 500,
                            }}
                          >
                            {getStatusLabel(m.status)}
                          </span>
                        </small>
                      </div>

                      <div>
                        {isCompleted ? (
                          <button className="secondary" disabled>
                            Đã hoàn thành
                          </button>
                        ) : (
                          <button
                            className="primary"
                            disabled={isBusy || !!busyMilestoneId}
                            onClick={() => void handleCompleteMilestone(m._id)}
                          >
                            {isBusy ? "Đang xử lý & AI…" : "Hoàn thành"}
                          </button>
                        )}
                      </div>
                    </div>

                    {m.status === "COMPLETED" && m.aiFeedback && (
                      <div
                        style={{
                          marginTop: "12px",
                          padding: "12px 16px",
                          background: "var(--bg)",
                          borderLeft: "3px solid var(--primary)",
                          borderRadius: "4px",
                        }}
                      >
                        <strong
                          style={{
                            display: "block",
                            fontSize: "var(--text-xs)",
                            color: "var(--primary)",
                            marginBottom: "4px",
                          }}
                        >
                          Nhận xét từ Cố vấn AI:
                        </strong>
                        <p className="prewrap" style={{ margin: 0 }}>
                          {m.aiFeedback}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

