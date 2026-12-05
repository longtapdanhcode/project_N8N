// All application HTTP calls live here, shared by the page and service worker.
import type { TimetableEntry, SyncItem } from "./db";
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";
export interface PortalSession {
  role: string;
  username: string;
  studentId?: string;
  email?: string;
  name: string;
  expires: number;
}

export async function portalSession() {
  const res = await fetch("/api/session", { cache: "no-store" });
  if (!res.ok) throw new Error("Phiên đăng nhập đã hết hạn.");
  return res.json() as Promise<{ session: PortalSession }>;
}
export async function logoutPortal() {
  const res = await fetch("/api/session", { method: "DELETE" });
  if (!res.ok) throw new Error("Chưa đăng xuất được. Hãy thử lại khi có mạng.");
  sessionStorage.removeItem("vku-offline-session");
}
const rawBase = (import.meta.env.VITE_API_URL || "/api").trim();
export const API_BASE = (
  rawBase.startsWith("http") || rawBase.startsWith("/")
    ? rawBase
    : `/${rawBase}`
).replace(/\/$/, "");

export const apiUrl = (path: string) => {
  const cleanPath = path.replace(/^\//, "");
  return `${API_BASE}/${cleanPath}`;
};

export interface Grade {
  course: string;
  credits: number;
  score: number;
}

export async function request<T>(
  url: string,
  init: RequestInit = {},
  timeout = 10_000,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    signal: init.signal ?? AbortSignal.timeout(timeout),
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      Array.isArray(error.message)
        ? error.message.join(", ")
        : error.message || `Yêu cầu thất bại (${response.status})`,
    );
  }
  return response.status === 204
    ? (undefined as T)
    : (response.json() as Promise<T>);
}

export const getGrades = async (studentId: string) => {
  if (USE_MOCK) return request<Grade[]>(apiUrl("grades/me"));
  const data = await request<{
    grades?: {
      subject?: string;
      course?: string;
      score: number;
      credits: number;
    }[];
  }>(apiUrl(`students/${encodeURIComponent(studentId)}`));
  if (Array.isArray(data?.grades)) {
    return data.grades.map((g) => ({
      course: g.subject || g.course || "Môn học",
      credits: g.credits ?? 3,
      score: g.score,
    }));
  }
  throw new Error("Dữ liệu điểm từ backend không hợp lệ.");
};
export const getTimetable = () =>
  request<TimetableEntry[]>(apiUrl("timetable"));

export const sendMutation = async (item: SyncItem) => {
  const result = await request<{
    success?: boolean;
    ack_token?: string;
    message?: string;
  }>(item.url, {
    method: item.method,
    headers: { "Idempotency-Key": item.id },
    body: JSON.stringify(item.body),
  });
  if (
    result?.success === false ||
    (item.url.endsWith("/attendance/offline-sync") && !result?.ack_token)
  )
    throw new Error(
      result?.message || "Chưa nhận được xác nhận đồng bộ từ máy chủ.",
    );
  return result;
};

export interface Course {
  id: string;
  course_name: string;
  prerequisite_course_id?: string;
}
export interface ClassSection {
  id: string;
  course_id: string;
  course_name: string;
  max_capacity: number;
  current_enrolled: number;
  schedule_day: number;
  start_period: number;
  end_period: number;
}
export interface Profile {
  studentId: string;
  email: string;
  semester: string;
}
export interface Feedback {
  summary: string;
  score: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
}
export interface TeacherReview {
  score: number;
  comment?: string;
  reviewerName?: string;
  reviewedAt?: string;
}
export interface SubmissionAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}
export interface AssignedTask {
  _id: string;
  title: string;
  description: string;
  courseName: string;
  classId: string;
  criteria: string[];
  dueDate: string;
  allowLate: boolean;
  isPastDue: boolean;
  createdBy: string;
}
export interface SubmissionResult {
  submissionId: string;
  status: string;
  feedback?: Feedback | null;
  teacherReview?: TeacherReview | null;
  attachment?: SubmissionAttachment | null;
  submittedLate?: boolean;
  assignmentId?: string;
  courseName?: string;
  createdAt?: string;
}
export interface SubmissionReceipt extends SubmissionResult {
  readToken: string;
  title: string;
  studentId: string;
}
export const getCourses = () => request<Course[]>(apiUrl("courses"));
export const getSections = () =>
  request<ClassSection[]>(apiUrl("class-sections"));
export async function registerCourse(profile: Profile, section: ClassSection) {
  const result = await request<{
    success?: boolean;
    message?: string;
    status?: string;
  }>(
    apiUrl("course-registration/register"),
    {
      method: "POST",
      body: JSON.stringify({
        student_id: profile.studentId,
        student_email: profile.email,
        semester: profile.semester,
        course_id: section.course_id,
        class_section_id: section.id,
      }),
    },
    60_000,
  );
  if (result.success === false)
    throw new Error(result.message || "Đăng ký chưa thành công.");
  return result;
}
export interface FAQAnswer {
  answer: string;
  sources?: { id: string; title: string }[];
  needsEscalation?: boolean;
  /** Mã hội thoại; gửi lại ở câu sau để trợ lý hiểu câu hỏi nối tiếp. */
  conversationId?: string;
}
export const askFAQ = (
  question: string,
  studentId: string,
  conversationId?: string,
) =>
  request<FAQAnswer>(
    apiUrl("faq/ask"),
    {
      method: "POST",
      body: JSON.stringify({
        question,
        studentId,
        ...(conversationId ? { conversationId } : {}),
      }),
    },
    130_000,
  );
export const getAssignedTasks = () =>
  request<{ data: AssignedTask[]; total: number }>(apiUrl("assignments"));

export const getMySubmissions = () =>
  request<{ data: (SubmissionResult & { title: string; studentId: string })[] }>(
    apiUrl("submissions"),
  );

export const submitAssignment = (body: {
  studentId: string;
  assignmentId?: string;
  assignmentTitle: string;
  content: string;
  criteria: string[];
}) =>
  request<SubmissionReceipt>(
    apiUrl("submissions"),
    { method: "POST", body: JSON.stringify(body) },
    30_000,
  );

export async function submitAssignmentFile(payload: {
  studentId: string;
  assignmentId?: string;
  assignmentTitle?: string;
  file: File;
  content?: string;
  criteria?: string[];
}): Promise<SubmissionReceipt> {
  const MAX_BYTES = 10 * 1024 * 1024;
  if (payload.file.size > MAX_BYTES) {
    throw new Error("Tệp vượt quá giới hạn tối đa 10 MB.");
  }
  const form = new FormData();
  form.set("file", payload.file, payload.file.name);
  form.set("studentId", payload.studentId);
  if (payload.assignmentId) form.set("assignmentId", payload.assignmentId);
  if (payload.assignmentTitle) form.set("assignmentTitle", payload.assignmentTitle);
  if (payload.content?.trim()) form.set("content", payload.content.trim());
  if (payload.criteria?.length) {
    form.set("criteria", JSON.stringify(payload.criteria));
  }

  const response = await fetch(apiUrl("submissions"), {
    method: "POST",
    body: form,
    credentials: "same-origin",
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      Array.isArray(err.message)
        ? err.message.join(", ")
        : err.message || `Nộp tệp thất bại (${response.status})`,
    );
  }
  return (await response.json()) as SubmissionReceipt;
}
export const getSubmission = (receipt: SubmissionReceipt) =>
  request<SubmissionResult>(
    apiUrl(`submissions/${encodeURIComponent(receipt.submissionId)}`),
    { headers: { "x-submission-token": receipt.readToken } },
  );
export interface AttendanceRecord {
  class_section_id: string;
  session_date: string;
  status: string;
  device_timestamp: string;
}
export const getAttendanceHistory = (studentId: string) =>
  request<{ data: AttendanceRecord[] }>(
    apiUrl(
      `attendance/history?student_id=${encodeURIComponent(studentId)}&limit=50`,
    ),
  );

export interface StudentSubjectAttendance {
  key?: string;
  subject: string;
  classId?: string;
  totalSessions: number;
  totalPeriods: number;
  presentSessions: number;
  presentPeriods: number;
  absentSessions: number;
  absentPeriods: number;
  excusedSessions: number;
  excusedPeriods: number;
  absenceRate: number;
  status: "NORMAL" | "WARNING" | "PROHIBITED";
}

export interface StudentAttendanceSession {
  _id: string;
  groupKey?: string;
  session: string;
  subject: string;
  periods: number;
  status: "PRESENT" | "ABSENT" | "EXCUSED";
  classId: string;
  date: string;
  note: string;
  updatedAt: string;
}

export interface StudentAttendanceReport {
  student: {
    studentId: string;
    fullName: string;
    classId: string;
    email?: string;
    major?: string;
  };
  summary: {
    totalSessions: number;
    attendedSessions: number;
    absentSessions: number;
    excusedAbsences: number;
    totalPeriods: number;
    presentPeriods: number;
    absentPeriods: number;
    excusedPeriods: number;
    absenceRate: number;
    status: "NORMAL" | "WARNING" | "PROHIBITED";
  };
  bySubject: StudentSubjectAttendance[];
  sessions: StudentAttendanceSession[];
}

export const getMyAttendance = () =>
  request<StudentAttendanceReport>(apiUrl("attendance/me"));

export interface Milestone {
  _id: string;
  title: string;
  deadline: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  aiFeedback?: string | null;
  teacherFeedback?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ThesisFileAiReview {
  summary: string;
  score: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  evaluatedAt?: string;
}

export interface ThesisFileAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  hasExtractedText?: boolean;
  aiReview?: ThesisFileAiReview | null;
  uploadedAt?: string;
}

export interface StudentThesis {
  _id: string;
  title: string;
  courseName?: string;
  description?: string;
  studentId: string;
  studentName: string;
  advisorId?: string;
  advisorName?: string;
  department?: string;
  outlineFile?: ThesisFileAttachment | null;
  reportFile?: ThesisFileAttachment | null;
  progressPercent: number;
  defenseStatus: string;
  milestones: Milestone[];
}

export const getTheses = async (studentId?: string) => {
  const query = studentId ? `?search=${encodeURIComponent(studentId)}` : "";
  const res = await request<{ data: StudentThesis[] }>(
    apiUrl(`theses${query}`),
  );
  return res.data;
};

export const updateMilestone = async (
  thesisId: string,
  milestoneId: string,
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED",
) => {
  return await request<{ success: boolean; thesis: StudentThesis }>(
    apiUrl(
      `theses/${encodeURIComponent(thesisId)}/milestones/${encodeURIComponent(milestoneId)}`,
    ),
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
    130_000,
  );
};

export const updateStudentThesisDetails = async (
  thesisId: string,
  payload: { title: string; description?: string },
) => {
  return await request<{ success: boolean; thesis: StudentThesis }>(
    apiUrl(`theses/${encodeURIComponent(thesisId)}`),
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    30_000,
  );
};

export async function uploadStudentThesisFile(
  thesisId: string,
  kind: "outline" | "report",
  file: File,
): Promise<{ success: boolean; kind: "outline" | "report"; thesis: StudentThesis }> {
  const MAX_BYTES = 10 * 1024 * 1024;
  if (file.size > MAX_BYTES) {
    throw new Error("Tệp vượt quá giới hạn tối đa 10 MB.");
  }
  const form = new FormData();
  form.set("file", file, file.name);
  const response = await fetch(
    apiUrl(`theses/${encodeURIComponent(thesisId)}/files/${kind}`),
    {
      method: "POST",
      body: form,
      credentials: "same-origin",
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(
      Array.isArray(err.message)
        ? err.message.join(", ")
        : err.message || `Tải tệp thất bại (${response.status})`,
    );
  }
  return (await response.json()) as {
    success: boolean;
    kind: "outline" | "report";
    thesis: StudentThesis;
  };
}
