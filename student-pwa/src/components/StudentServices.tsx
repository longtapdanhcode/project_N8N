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
  getMyAttendance,
  getTheses,
  updateStudentThesisDetails,
  uploadStudentThesisFile,
  apiUrl,
  type AssignedTask,
  type Course,
  type ClassSection,
  type Profile,
  type SubmissionReceipt,
  type StudentAttendanceReport,
  type StudentThesis,
} from "../lib/api";
import { db } from "../lib/db";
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

const ATTENDANCE_STATUS_INFO = {
  PROHIBITED: {
    label: "Cấm thi (> 20%)",
    color: "var(--danger)",
    border: "var(--danger)",
    bg: "#2A151B",
  },
  WARNING: {
    label: "Cảnh báo (≥ 15%)",
    color: "var(--warning)",
    border: "var(--warning-border)",
    bg: "var(--warning-soft)",
  },
  NORMAL: {
    label: "Đủ điều kiện",
    color: "var(--primary)",
    border: "var(--border)",
    bg: "var(--bg)",
  },
} as const;

type SessionStatusFilter = "ALL" | "ABSENT" | "EXCUSED" | "PRESENT";

const VI_WEEKDAYS = [
  "Chủ nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

function getIsoWeekNumber(date: Date): number {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function formatSessionDayWeek(dateStr?: string, fallbackIso?: string): string {
  const raw = (dateStr || "").trim() || (fallbackIso || "").trim();
  if (!raw) return "";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00`)
    : new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  const weekday = VI_WEEKDAYS[parsed.getDay()];
  const week = getIsoWeekNumber(parsed);
  const dateLabel = parsed.toLocaleDateString("vi-VN");
  return `${weekday} · Tuần ${week} · ${dateLabel}`;
}

export function Attendance({ profile }: { profile: Profile }) {
  const [report, setReport] = useState<StudentAttendanceReport | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilter>("ALL");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await getMyAttendance();
      setReport(data);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [profile.studentId]);

  const bySubject = report?.bySubject ?? [];
  const sessions = report?.sessions ?? [];
  const getKey = (item: { key?: string; subject: string; classId?: string }) =>
    item.key || `${item.subject}::${item.classId || ""}`;

  const selectedClass =
    bySubject.find((item) => getKey(item) === selectedKey) || null;

  const classSessions = selectedClass
    ? sessions.filter(
        (s) =>
          (s.groupKey || `${s.subject}::${s.classId || ""}`) ===
          getKey(selectedClass),
      )
    : [];

  const visibleSessions =
    statusFilter === "ALL"
      ? classSessions
      : classSessions.filter((s) => s.status === statusFilter);

  const openClass = (key: string) => {
    setSelectedKey(key);
    setStatusFilter("ALL");
  };

  return (
    <section>
      <div className="section-heading">
        {selectedClass ? (
          <button
            type="button"
            className="secondary"
            onClick={() => openClass("")}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <ArrowLeft size={15} />
            Danh sách môn học ({bySubject.length})
          </button>
        ) : (
          <h2>Điểm danh</h2>
        )}
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void load()}
        >
          Tải lại
        </button>
      </div>

      {!selectedClass && (
        <p className="help">
          Chỉ giảng viên thực hiện điểm danh trên lớp. Chọn từng môn học bên dưới
          để xem chi tiết buổi có mặt, buổi vắng không phép và buổi vắng có phép.
        </p>
      )}
      <ErrorNotice error={error} />

      {busy && !report ? (
        <Loading />
      ) : !report || bySubject.length === 0 ? (
        <div className="empty">Chưa có môn học nào trong danh sách điểm danh.</div>
      ) : !selectedClass ? (
        <div className="list">
          {bySubject.map((sub) => {
            const meta =
              ATTENDANCE_STATUS_INFO[sub.status] ??
              ATTENDANCE_STATUS_INFO.NORMAL;
            const itemKey = getKey(sub);
            const showClassTag =
              sub.classId &&
              !sub.subject.toLowerCase().includes(sub.classId.toLowerCase());
            return (
              <article
                key={itemKey}
                className="response"
                onClick={() => openClass(itemKey)}
                style={{ cursor: "pointer" }}
              >
                <div className="section-heading">
                  <div>
                    <h3 style={{ margin: 0 }}>
                      {sub.subject}
                      {showClassTag ? (
                        <span
                          className="help"
                          style={{ marginLeft: "8px", fontWeight: 400 }}
                        >
                          · {sub.classId}
                        </span>
                      ) : null}
                    </h3>
                    <p
                      className="help"
                      style={{
                        marginTop: "6px",
                        marginBottom: 0,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      Vắng:{" "}
                      <b
                        style={{
                          color:
                            sub.absentPeriods > 0 ? meta.color : "var(--text)",
                        }}
                      >
                        {sub.absentPeriods} tiết ({sub.absentSessions} buổi)
                      </b>
                      {sub.excusedSessions > 0
                        ? ` · Vắng phép: ${sub.excusedPeriods} tiết (${sub.excusedSessions} buổi)`
                        : ""}
                    </p>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: "6px",
                        fontSize: "12px",
                        fontWeight: 500,
                        border: `1px solid ${meta.border}`,
                        background: meta.bg,
                        color: meta.color,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {meta.label}
                    </span>
                    <button
                      type="button"
                      className="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        openClass(itemKey);
                      }}
                    >
                      Xem chi tiết
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        (() => {
          const meta =
            ATTENDANCE_STATUS_INFO[selectedClass.status] ??
            ATTENDANCE_STATUS_INFO.NORMAL;
          const showClassTag =
            selectedClass.classId &&
            !selectedClass.subject
              .toLowerCase()
              .includes(selectedClass.classId.toLowerCase());
          return (
            <>
              <article className="response">
                <div className="section-heading">
                  <div>
                    <h3 style={{ margin: 0 }}>
                      {selectedClass.subject}
                      {showClassTag ? (
                        <span
                          className="help"
                          style={{ marginLeft: "8px", fontWeight: 400 }}
                        >
                          · {selectedClass.classId}
                        </span>
                      ) : null}
                    </h3>
                    <p
                      className="help"
                      style={{
                        marginTop: "6px",
                        marginBottom: 0,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      Vắng:{" "}
                      <b
                        style={{
                          color:
                            selectedClass.absentPeriods > 0
                              ? meta.color
                              : "var(--text)",
                        }}
                      >
                        {selectedClass.absentPeriods} tiết (
                        {selectedClass.absentSessions} buổi)
                      </b>
                      {selectedClass.excusedSessions > 0
                        ? ` · Vắng phép: ${selectedClass.excusedPeriods} tiết (${selectedClass.excusedSessions} buổi)`
                        : ""}
                    </p>
                  </div>
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: "6px",
                      fontSize: "12px",
                      fontWeight: 500,
                      border: `1px solid ${meta.border}`,
                      background: meta.bg,
                      color: meta.color,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {meta.label}
                  </span>
                </div>
              </article>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  marginTop: "16px",
                  marginBottom: "10px",
                }}
              >
                <h3 style={{ margin: 0 }}>
                  Chi tiết các buổi học ({visibleSessions.length}/
                  {classSessions.length})
                </h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {(
                    [
                      ["ALL", `Tất cả (${classSessions.length})`],
                      ["ABSENT", `Vắng (${selectedClass.absentSessions})`],
                      ["EXCUSED", `Vắng phép (${selectedClass.excusedSessions})`],
                      ["PRESENT", `Có mặt (${selectedClass.presentSessions})`],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={statusFilter === val ? "primary" : "secondary"}
                      onClick={() => setStatusFilter(val)}
                      style={{ padding: "5px 10px", fontSize: "12px" }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {visibleSessions.length === 0 ? (
                <div className="empty">
                  {classSessions.length === 0
                    ? "Giảng viên chưa điểm danh buổi nào cho môn học này."
                    : "Không có buổi học nào thuộc trạng thái đang lọc."}
                </div>
              ) : (
                <div className="list">
                  {visibleSessions.map((s) => {
                    const dayWeek = formatSessionDayWeek(s.date, s.updatedAt);
                    return (
                      <div className="grade-row" key={s._id}>
                        <div>
                          <b>{s.session}</b>{" "}
                          <span className="help">({s.periods} tiết)</span>
                          <small>
                            {dayWeek}
                            {s.note ? ` · ${s.note}` : ""}
                          </small>
                        </div>
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: "6px",
                            fontSize: "12px",
                            fontWeight: 500,
                            border:
                              s.status === "ABSENT"
                                ? "1px solid var(--danger)"
                                : s.status === "EXCUSED"
                                  ? "1px solid var(--warning-border)"
                                  : "1px solid var(--border)",
                            background:
                              s.status === "ABSENT"
                                ? "#2A151B"
                                : s.status === "EXCUSED"
                                  ? "var(--warning-soft)"
                                  : "var(--bg)",
                            color:
                              s.status === "ABSENT"
                                ? "var(--danger)"
                                : s.status === "EXCUSED"
                                  ? "var(--warning)"
                                  : "var(--primary)",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {s.status === "ABSENT"
                            ? `Vắng không phép (${s.periods} tiết)`
                            : s.status === "EXCUSED"
                              ? `Vắng có phép (${s.periods} tiết)`
                              : "Có mặt"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()
      )}
    </section>
  );
}

const THESIS_FILE_ACCEPT = ".pdf,.docx,.pptx,.txt,.md,.zip,.rar";

export function Theses({ profile }: { profile: Profile }) {
  const [theses, setTheses] = useState<StudentThesis[]>([]);
  const [selectedThesisId, setSelectedThesisId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<"" | "outline" | "report">("");
  const [pendingAiKeys, setPendingAiKeys] = useState<string[]>([]);
  const [openAiReviews, setOpenAiReviews] = useState<Record<string, boolean>>({});
  const [actionNotice, setActionNotice] = useState("");

  const [titleDraft, setTitleDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [outlineFile, setOutlineFile] = useState<File | null>(null);
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [outlineInputKey, setOutlineInputKey] = useState(0);
  const [reportInputKey, setReportInputKey] = useState(0);

  const ownTheses = theses.filter((t) => t.studentId === profile.studentId);
  const thesis =
    ownTheses.length === 1
      ? ownTheses[0]
      : ownTheses.find((t) => t._id === selectedThesisId) || null;

  const syncDraftFromThesis = (t: StudentThesis | null) => {
    setTitleDraft(
      t && t.title !== "Chưa đăng ký tên đề tài" ? t.title : "",
    );
    setDescDraft(t?.description || "");
    setOutlineFile(null);
    setReportFile(null);
    setOutlineInputKey((k) => k + 1);
    setReportInputKey((k) => k + 1);
  };

  const openThesisItem = (item: StudentThesis | null) => {
    setSelectedThesisId(item?._id || "");
    syncDraftFromThesis(item);
    setError("");
    setActionNotice("");
  };

  const loadThesis = async () => {
    setLoading(true);
    setError("");
    try {
      const list = await getTheses(profile.studentId);
      const own = list.filter((t) => t.studentId === profile.studentId);
      setTheses(own);
      if (own.length === 1) {
        setSelectedThesisId(own[0]._id);
        syncDraftFromThesis(own[0]);
      } else if (selectedThesisId) {
        const active = own.find((t) => t._id === selectedThesisId) || null;
        if (!active) setSelectedThesisId("");
        syncDraftFromThesis(active);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadThesis();
  }, [profile.studentId]);

  // Tự động kiểm tra lại khi AI đang chấm nền tệp đề cương / báo cáo vừa nộp
  useEffect(() => {
    if (pendingAiKeys.length === 0) return;
    let cancelled = false;
    let attempts = 0;
    const poll = async () => {
      if (cancelled) return;
      attempts += 1;
      try {
        const list = await getTheses(profile.studentId);
        if (cancelled) return;
        const own = list.filter((t) => t.studentId === profile.studentId);
        setTheses(own);
        setPendingAiKeys((prev) =>
          prev.filter((key) => {
            const [tId, k] = key.split(":");
            const found = own.find((t) => t._id === tId);
            const file = k === "outline" ? found?.outlineFile : found?.reportFile;
            return Boolean(file && file.hasExtractedText && !file.aiReview);
          }),
        );
      } catch {
        // Bỏ qua lỗi mạng thoáng qua khi đang poll
      }
      if (!cancelled && attempts >= 20) {
        setPendingAiKeys([]);
      }
    };
    const timer = setInterval(() => void poll(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pendingAiKeys.length, profile.studentId]);

  const handleSaveTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thesis) return;
    if (!titleDraft.trim()) {
      setError("Vui lòng nhập tên đề tài đồ án.");
      return;
    }
    setSavingTitle(true);
    setError("");
    setActionNotice("");
    try {
      const res = await updateStudentThesisDetails(thesis._id, {
        title: titleDraft.trim(),
        description: descDraft.trim(),
      });
      if (res.success && res.thesis) {
        setTheses((current) =>
          current.map((t) => (t._id === res.thesis._id ? res.thesis : t)),
        );
        setActionNotice("Đã lưu tên đề tài đồ án thành công.");
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setSavingTitle(false);
    }
  };

  const handlePickThesisFile = (
    kind: "outline" | "report",
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setError("");
    const file = e.target.files?.[0] || null;
    if (!file) {
      if (kind === "outline") setOutlineFile(null);
      else setReportFile(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(
        `Tệp "${file.name}" nặng ${(file.size / (1024 * 1024)).toFixed(2)} MB, vượt quá giới hạn 10 MB.`,
      );
      if (kind === "outline") {
        setOutlineFile(null);
        setOutlineInputKey((k) => k + 1);
      } else {
        setReportFile(null);
        setReportInputKey((k) => k + 1);
      }
      return;
    }
    if (kind === "outline") setOutlineFile(file);
    else setReportFile(file);
  };

  const handleUploadThesisFile = async (kind: "outline" | "report") => {
    if (!thesis) return;
    const file = kind === "outline" ? outlineFile : reportFile;
    if (!file) {
      setError(
        kind === "outline"
          ? "Vui lòng chọn tệp đề cương để nộp."
          : "Vui lòng chọn tệp báo cáo để nộp.",
      );
      return;
    }
    setUploadingKind(kind);
    setError("");
    setActionNotice("");
    try {
      const res = await uploadStudentThesisFile(thesis._id, kind, file);
      if (res.success && res.thesis) {
        setTheses((current) =>
          current.map((t) => (t._id === res.thesis._id ? res.thesis : t)),
        );
        const uploadedMeta =
          kind === "outline" ? res.thesis.outlineFile : res.thesis.reportFile;
        if (uploadedMeta?.hasExtractedText && !uploadedMeta.aiReview) {
          const pendingKey = `${res.thesis._id}:${kind}`;
          setPendingAiKeys((prev) =>
            prev.includes(pendingKey) ? prev : [...prev, pendingKey],
          );
        }
        if (kind === "outline") {
          setOutlineFile(null);
          setOutlineInputKey((k) => k + 1);
          setActionNotice(
            `Đã nộp tệp đề cương "${file.name}" thành công. AI đang đọc và đánh giá tệp…`,
          );
        } else {
          setReportFile(null);
          setReportInputKey((k) => k + 1);
          setActionNotice(
            `Đã nộp tệp báo cáo "${file.name}" thành công. AI đang đọc và đánh giá tệp…`,
          );
        }
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setUploadingKind("");
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return "Giảng viên đã duyệt";
      case "IN_PROGRESS":
        return "Đang thực hiện";
      case "PENDING":
      default:
        return "Chờ giảng viên duyệt";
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
        {thesis && ownTheses.length > 1 ? (
          <button
            type="button"
            className="secondary"
            onClick={() => openThesisItem(null)}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <ArrowLeft size={15} />
            Danh sách đồ án ({ownTheses.length})
          </button>
        ) : (
          <h2>Đồ án</h2>
        )}
        <button
          className="secondary"
          disabled={loading}
          onClick={() => void loadThesis()}
        >
          Tải lại
        </button>
      </div>
      {!thesis && (
        <p className="help">
          Chọn học phần / đồ án bên dưới để đăng ký tên đề tài, nộp tệp đề cương, nộp tệp báo cáo và theo dõi tiến độ.
        </p>
      )}

      <ErrorNotice error={error} />
      {actionNotice && (
        <p className="notice" role="status">
          {actionNotice}
        </p>
      )}

      {loading ? (
        <Loading />
      ) : ownTheses.length === 0 ? (
        <div className="empty">
          {error
            ? "Chưa tải được thông tin đồ án."
            : "Chưa có đồ án nào được giảng viên giao cho sinh viên này."}
        </div>
      ) : !thesis ? (
        <div className="list">
          {ownTheses.map((item) => (
            <article
              key={item._id}
              className="response"
              onClick={() => openThesisItem(item)}
              style={{ cursor: "pointer" }}
            >
              <div className="section-heading">
                <div>
                  {item.courseName && (
                    <p className="help" style={{ margin: 0, color: "var(--primary)" }}>
                      Học phần: <b>{item.courseName}</b>
                    </p>
                  )}
                  <h3 style={{ marginTop: item.courseName ? "4px" : 0, marginBottom: 0 }}>
                    {item.title}
                  </h3>
                </div>
                <button
                  type="button"
                  className={
                    item.title === "Chưa đăng ký tên đề tài" ? "primary" : "secondary"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    openThesisItem(item);
                  }}
                >
                  {item.title === "Chưa đăng ký tên đề tài"
                    ? "Đăng ký & nộp tệp"
                    : "Mở đồ án"}
                </button>
              </div>
              <p className="help" style={{ marginTop: "6px", marginBottom: 0 }}>
                {item.advisorName ? `GVHD: ${item.advisorName} · ` : ""}
                Tiến độ: <b>{item.progressPercent}%</b>
                {" · "}Đề cương: <b>{item.outlineFile ? "Đã nộp" : "Chưa nộp"}</b>
                {" · "}Báo cáo: <b>{item.reportFile ? "Đã nộp" : "Chưa nộp"}</b>
              </p>
            </article>
          ))}
        </div>
      ) : (
        <>
          <article className="response">
            <div className="section-heading">
              <div>
                {thesis.courseName && (
                  <p className="help" style={{ margin: 0, color: "var(--primary)" }}>
                    Học phần: <b>{thesis.courseName}</b>
                  </p>
                )}
                <h3 style={{ marginTop: thesis.courseName ? "4px" : 0 }}>
                  {thesis.title}
                </h3>
              </div>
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

          <h3>Đăng ký / Cập nhật tên đề tài đồ án</h3>
          <form className="service-form" onSubmit={handleSaveTitle}>
            <label className="field">
              Tên đề tài đồ án *
              <input
                type="text"
                required
                maxLength={300}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                placeholder="Nhập tên đề tài bạn đăng ký cho học phần này..."
              />
            </label>
            <label className="field">
              Mô tả ngắn về đề tài (tùy chọn)
              <textarea
                rows={2}
                maxLength={5000}
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                placeholder="Mục tiêu, công nghệ dự kiến hoặc phạm vi đề tài..."
              />
            </label>
            <button
              type="submit"
              className="primary"
              disabled={savingTitle || !titleDraft.trim()}
            >
              {savingTitle ? "Đang lưu…" : "Lưu tên đề tài"}
            </button>
          </form>

          <h3>Nộp tệp đề cương &amp; tệp báo cáo (≤ 10 MB)</h3>
          <div className="list">
            {(
              [
                [
                  "outline",
                  "1. Đề cương đồ án",
                  thesis.outlineFile,
                  outlineFile,
                  outlineInputKey,
                ],
                [
                  "report",
                  "2. Báo cáo đồ án",
                  thesis.reportFile,
                  reportFile,
                  reportInputKey,
                ],
              ] as const
            ).map(([kind, label, existing, picked, inputKey]) => {
              const isUploading = uploadingKind === kind;
              return (
                <article key={kind} className="response">
                  <div className="section-heading">
                    <h3 style={{ margin: 0 }}>{label}</h3>
                    {existing && (
                      <a
                        className="secondary"
                        href={apiUrl(
                          `theses/${encodeURIComponent(thesis._id)}/files/${kind}`,
                        )}
                        style={{
                          padding: "6px 10px",
                          borderRadius: "6px",
                          border: "1px solid var(--border)",
                          textDecoration: "none",
                        }}
                      >
                        Tải tệp đã nộp
                      </a>
                    )}
                  </div>
                  <p className="help" style={{ marginTop: "6px" }}>
                    {existing ? (
                      <>
                        Đã nộp: <b>{existing.fileName}</b> (
                        {(existing.sizeBytes / 1024).toFixed(1)} KB)
                        {existing.uploadedAt
                          ? ` · lúc ${formatDate(existing.uploadedAt)}`
                          : ""}
                      </>
                    ) : (
                      "Chưa nộp tệp. Hỗ trợ .pdf, .docx, .pptx, .txt, .md, .zip, .rar (tối đa 10 MB)."
                    )}
                  </p>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "10px",
                      marginTop: "8px",
                    }}
                  >
                    <input
                      key={inputKey}
                      type="file"
                      accept={THESIS_FILE_ACCEPT}
                      disabled={isUploading}
                      onChange={(e) => handlePickThesisFile(kind, e)}
                    />
                    <button
                      type="button"
                      className="primary"
                      disabled={isUploading || !picked}
                      onClick={() => void handleUploadThesisFile(kind)}
                    >
                      {isUploading
                        ? "Đang tải tệp lên…"
                        : existing
                          ? kind === "outline"
                            ? "Nộp lại đề cương"
                            : "Nộp lại báo cáo"
                          : kind === "outline"
                            ? "Nộp đề cương"
                            : "Nộp báo cáo"}
                    </button>
                    {existing?.aiReview && (() => {
                      const reviewKey = `${thesis._id}:${kind}`;
                      const isReviewOpen = Boolean(openAiReviews[reviewKey]);
                      return (
                        <button
                          type="button"
                          className="secondary"
                          aria-expanded={isReviewOpen}
                          onClick={() =>
                            setOpenAiReviews((prev) => ({
                              ...prev,
                              [reviewKey]: !prev[reviewKey],
                            }))
                          }
                          style={{
                            borderColor: isReviewOpen ? "var(--primary)" : undefined,
                            color: isReviewOpen ? "var(--primary)" : undefined,
                          }}
                        >
                          {isReviewOpen
                            ? "Ẩn đánh giá AI"
                            : `Xem đánh giá AI (${existing.aiReview.score}/10)`}
                        </button>
                      );
                    })()}
                  </div>
                  {pendingAiKeys.includes(`${thesis._id}:${kind}`) && !existing?.aiReview && (
                    <p
                      className="help"
                      role="status"
                      style={{ marginTop: "10px", color: "var(--primary)" }}
                    >
                      AI đang đọc nội dung tệp và tạo đánh giá chi tiết (vài giây)…
                    </p>
                  )}
                  {existing?.aiReview && openAiReviews[`${thesis._id}:${kind}`] && (
                    <div
                      style={{
                        marginTop: "12px",
                        padding: "12px 14px",
                        background: "var(--bg)",
                        borderLeft: "3px solid var(--primary)",
                        borderRadius: "4px",
                      }}
                    >
                      <p style={{ marginTop: 0, marginBottom: "6px" }}>
                        <b style={{ color: "var(--primary)" }}>
                          Nhận xét AI về tệp ({existing.aiReview.score}/10 tham khảo)
                        </b>
                      </p>
                      <p className="prewrap" style={{ marginTop: 0 }}>
                        {existing.aiReview.summary}
                      </p>
                      {existing.aiReview.strengths.length > 0 && (
                        <>
                          <strong style={{ fontSize: "12px" }}>Điểm mạnh:</strong>
                          <ul style={{ marginTop: "4px" }}>
                            {existing.aiReview.strengths.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </>
                      )}
                      {existing.aiReview.weaknesses.length > 0 && (
                        <>
                          <strong style={{ fontSize: "12px" }}>Cần chỉnh sửa:</strong>
                          <ul style={{ marginTop: "4px" }}>
                            {existing.aiReview.weaknesses.map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        </>
                      )}
                      {existing.aiReview.suggestions.length > 0 && (
                        <>
                          <strong style={{ fontSize: "12px" }}>Gợi ý cải thiện:</strong>
                          <ul style={{ marginTop: "4px", marginBottom: 0 }}>
                            {existing.aiReview.suggestions.map((g, idx) => (
                              <li key={idx}>{g}</li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <h3>Tiến độ &amp; Trạng thái duyệt của giảng viên</h3>
          <p className="help">
            Chỉ giảng viên hướng dẫn có quyền duyệt hoàn thành từng mốc tiến độ sau khi kiểm tra đề cương và báo cáo bạn đã nộp.
          </p>
          {!thesis.milestones || thesis.milestones.length === 0 ? (
            <div className="empty">Chưa có mốc tiến độ nào.</div>
          ) : (
            <div className="list">
              {thesis.milestones.map((m) => {
                const isCompleted = m.status === "COMPLETED";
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
                          Hạn chót: {formatDate(m.deadline)}
                        </small>
                      </div>

                      <span
                        style={{
                          padding: "4px 10px",
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: 500,
                          border: isCompleted
                            ? "1px solid var(--primary)"
                            : "1px solid var(--border)",
                          background: isCompleted ? "var(--primary-soft)" : "var(--bg)",
                          color: isCompleted ? "var(--primary)" : "var(--muted)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {getStatusLabel(m.status)}
                      </span>
                    </div>

                    {m.teacherFeedback?.trim() && (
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
                          Nhận xét của giảng viên hướng dẫn:
                        </strong>
                        <p className="prewrap" style={{ margin: 0 }}>
                          {m.teacherFeedback}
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

