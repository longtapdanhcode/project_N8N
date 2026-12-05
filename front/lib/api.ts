import { 
  Student, 
  AttendanceRecord, 
  Thesis, 
  DashboardKPIs, 
  PaginatedResult, 
  FilterOptions, 
  MilestoneStatus,
  GradeEntry,
  TeacherReview,
  AttendanceSummary,
  ClassRosterResponse,
  SessionAttendanceStatus,
  StudentAttendanceDetail,
  AssignmentItem,
} from '../types';
import { BACKEND_URL, withPortalKey } from './backend';

// Browser calls use the session-checked teacher proxy; server components call the backend directly.
const BACKEND_BASE_URL =
  typeof window === 'undefined' ? BACKEND_URL : '/api/teacher-data';

// Trên máy chủ gọi thẳng backend nên gắn khóa cổng; trên trình duyệt đi qua proxy có kiểm tra phiên.
const apiFetch = (url: string, init: RequestInit = {}) =>
  fetch(url, withPortalKey(init));

/**
 * Fetch paginated, filtered, and searched students directly from live database
 */
export async function getStudents(options: FilterOptions = {}): Promise<PaginatedResult<Student>> {
  try {
    const params = new URLSearchParams();
    if (options.page) params.set('page', String(options.page));
    if (options.pageSize) params.set('pageSize', String(options.pageSize));
    if (options.search?.trim()) params.set('search', options.search.trim());
    if (options.major) params.set('major', options.major);
    if (options.classId) params.set('classId', options.classId);
    if (options.status) params.set('status', options.status);
    if (options.attendanceWarningOnly) params.set('attendanceWarningOnly', 'true');
    if (options.sortBy) params.set('sortBy', options.sortBy);
    if (options.sortOrder) params.set('sortOrder', options.sortOrder);

    const res = await apiFetch(`${BACKEND_BASE_URL}/students?${params.toString()}`, {
      cache: 'no-store',
    });

    if (res.ok) {
      return await res.json();
    }
  } catch {
    throw new Error("Không tải được danh sách sinh viên. Kiểm tra kết nối backend.");
  }
  throw new Error("Không tải được danh sách sinh viên. Backend trả phản hồi lỗi.");
}

/**
 * Fetch list of unique class IDs from live MongoDB
 */
export async function getClassList(): Promise<string[]> {
  try {
    const res = await apiFetch(`${BACKEND_BASE_URL}/students/classes`, { cache: 'no-store' });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    throw new Error("Không tải được danh sách lớp. Kiểm tra kết nối backend.");
  }
  throw new Error("Không tải được danh sách lớp. Backend trả phản hồi lỗi.");
}

/**
 * Fetch top students violating attendance from live database
 */
export async function getTopAttendanceViolators(limit = 5): Promise<Student[]> {
  try {
    const res = await apiFetch(`${BACKEND_BASE_URL}/students/top-violators?limit=${limit}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (error) {
    console.error('Failed to fetch attendance violators from live backend:', error);
  }
  return [];
}

/**
 * Fetch a single student by ID with full grades and attendance history
 */
export async function getStudentById(studentId: string): Promise<Student | null> {
  try {
    const res = await apiFetch(`${BACKEND_BASE_URL}/students/${encodeURIComponent(studentId)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (error) {
    console.error(`Failed to fetch student "${studentId}" from live backend:`, error);
  }
  return null;
}

/**
 * Fetch attendance records with filtering and pagination from live backend
 */
export async function getAttendanceRecords(options: {
  search?: string;
  status?: string;
  classId?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
} = {}): Promise<PaginatedResult<AttendanceRecord> & { summary?: AttendanceSummary }> {
  try {
    const params = new URLSearchParams();
    if (options.page) params.set('page', String(options.page));
    if (options.pageSize) params.set('pageSize', String(options.pageSize));
    if (options.search?.trim()) params.set('search', options.search.trim());
    if (options.status && options.status !== 'ALL') params.set('status', options.status);
    if (options.classId) params.set('classId', options.classId);
    if (options.sortBy) params.set('sortBy', options.sortBy);
    if (options.sortOrder) params.set('sortOrder', options.sortOrder);

    const res = await apiFetch(`${BACKEND_BASE_URL}/attendance/records?${params.toString()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    throw new Error("Không tải được dữ liệu điểm danh. Kiểm tra kết nối backend.");
  }
  throw new Error("Không tải được dữ liệu điểm danh. Backend trả phản hồi lỗi.");
}

/**
 * Fetch theses with filtering and pagination from live MongoDB
 */
export async function getTheses(options: {
  search?: string;
  advisorId?: string;
  defenseStatus?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
} = {}): Promise<PaginatedResult<Thesis>> {
  try {
    const params = new URLSearchParams();
    if (options.page) params.set('page', String(options.page));
    if (options.pageSize) params.set('pageSize', String(options.pageSize));
    if (options.search?.trim()) params.set('search', options.search.trim());
    if (options.advisorId) params.set('advisorId', options.advisorId);
    if (options.defenseStatus) params.set('defenseStatus', options.defenseStatus);
    if (options.sortBy) params.set('sortBy', options.sortBy);
    if (options.sortOrder) params.set('sortOrder', options.sortOrder);

    const res = await apiFetch(`${BACKEND_BASE_URL}/theses?${params.toString()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    throw new Error("Không tải được danh sách đồ án. Kiểm tra kết nối backend.");
  }
  throw new Error("Không tải được danh sách đồ án. Backend trả phản hồi lỗi.");
}

/**
 * Fetch aggregated KPI statistics computed in real-time by live database
 */
export async function getDashboardKPIs(): Promise<DashboardKPIs> {
  try {
    const res = await apiFetch(`${BACKEND_BASE_URL}/dashboard/kpis`, { cache: 'no-store' });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    throw new Error("Không tải được tổng quan học vụ. Kiểm tra kết nối backend.");
  }
  throw new Error("Không tải được tổng quan học vụ. Backend trả phản hồi lỗi.");
}

/**
 * Update milestone status of a thesis in live MongoDB
 */
export async function updateThesisMilestone(
  thesisId: string,
  milestoneId: string,
  status: MilestoneStatus,
  teacherFeedback?: string,
): Promise<boolean> {
  const payload: Record<string, unknown> = { status };
  if (teacherFeedback !== undefined) {
    payload.teacherFeedback = teacherFeedback;
  }
  const data = await serviceRequest<{success: boolean}>(
    `/theses/${encodeURIComponent(thesisId)}/milestones/${encodeURIComponent(milestoneId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  return data.success;
}

async function serviceRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(`${BACKEND_BASE_URL}${path}`, {...init, cache:'no-store', signal:AbortSignal.timeout(130_000)});
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `Yêu cầu thất bại (${res.status})`);
  return data;
}
export async function refreshThesis(thesis: Thesis): Promise<Thesis> {
  for (let page = 1; ; page++) {
    const result = await serviceRequest<PaginatedResult<Thesis>>(`/theses?search=${encodeURIComponent(thesis.studentId)}&page=${page}&pageSize=50`);
    const found = result.data.find(t => t._id === thesis._id);
    if (found) return found;
    if (page >= result.totalPages) throw new Error('Không tìm thấy đồ án. Hãy tải lại danh sách.');
  }
}
export interface KnowledgeDocument {id: string; title: string; content: string; created_at: string}
export const getDocuments = (offset = 0) => serviceRequest<{data: KnowledgeDocument[]}>(`/documents?limit=20&offset=${offset}`);
export function ingestDocument(input: {title: string; content: string; category: string}, file?: File) {
  if (file) {
    const body = new FormData(); body.append('file',file); body.append('title',input.title); body.append('category',input.category);
    return serviceRequest<{success:boolean; chunks_created:number}>('/documents/ingest-file',{method:'POST',body});
  }
  return serviceRequest<{success:boolean; chunks_created:number}>('/documents/ingest-text',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
}

/** Cổng từ chối vì gửi quá nhanh (429); thông báo đã viết sẵn cho người dùng. */
export class RateLimitError extends Error {}

/**
 * Call backend AI RAG assistant (/api/ai/ask) with n8n workflow integration
 */
export async function askAcademicAI(question: string, conversationId?: string) {
  try {
    const endpoint =
      typeof window !== 'undefined'
        ? '/api/ai/ask'
        : `${BACKEND_BASE_URL}/ai/ask`;

    const response = await apiFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, ...(conversationId ? { conversationId } : {}) }),
    });

    if (response.status === 429) {
      const data = await response.json().catch(() => ({}));
      throw new RateLimitError(data.message || 'Bạn hỏi hơi nhanh. Vui lòng thử lại sau.');
    }
    if (response.ok) {
      const data = await response.json();
      return {
        answer: data.answer || '',
        confidence_score: Number(data.confidence_score ?? data.confidence ?? 1),
        citations: Array.isArray(data.citations)
          ? data.citations
          : Array.isArray(data.sources)
            ? data.sources.map((s: string | { title?: string; id?: string }) =>
                typeof s === 'string' ? s : s.title || s.id,
              )
            : ['Quy chế học vụ VKU'],
        requires_human_escalation: Boolean(
          data.requires_human_escalation ?? data.needsEscalation ?? false,
        ),
        suggested_actions: data.suggested_actions || [
          'Tra cứu danh sách sinh viên',
          'Liên hệ Cố vấn học tập',
        ],
        dispatched_to_n8n: Boolean(data.dispatched_to_n8n),
        conversationId:
          typeof data.conversationId === 'string' ? data.conversationId : undefined,
      };
    }
  } catch (error) {
    if (error instanceof RateLimitError) throw error;
    console.error('Failed to invoke AI RAG assistant:', error);
  }

  return {
    answer:
      'Hệ thống đang bảo trì kết nối AI. Vui lòng thử lại sau ít phút hoặc tra cứu quy chế trực tiếp trên Dashboard.',
    confidence_score: 0.5,
    citations: ['Cổng thông tin đào tạo VKU'],
    requires_human_escalation: true,
    suggested_actions: ['Tra cứu danh sách sinh viên', 'Liên hệ Cố vấn học tập'],
    dispatched_to_n8n: false,
  };
}

export interface AcademicWarningScanResponse {
  success: boolean;
  total_violations: number;
  dispatched_count: number;
  violations: Array<{
    student_id: string;
    full_name: string;
    student_email?: string;
    gpa: number;
    absent_rate: number;
    failed_credits: number;
    warning_tier: string;
    advisor_email: string;
  }>;
}

/**
 * Trigger academic warning scan across all students in MongoDB and dispatch alerts to n8n webhook
 */
export async function scanAcademicWarnings(limit = 1): Promise<AcademicWarningScanResponse> {
  const response = await apiFetch(`${BACKEND_BASE_URL}/academic-warning/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ limit }),
  });

  if (!response.ok) {
    throw new Error(`Quét cảnh báo học vụ thất bại (${response.status} ${response.statusText})`);
  }

  return await response.json();
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  if (body?.message) {
    return Array.isArray(body.message) ? body.message.join(', ') : String(body.message);
  }
  return fallback;
}

/**
 * Giảng viên chốt hoặc sửa điểm cho một bài nộp sinh viên.
 */
export async function reviewSubmission(
  submissionId: string,
  payload: { score: number; comment?: string },
): Promise<{ success: boolean; submissionId: string; teacherReview: TeacherReview }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/submissions/${encodeURIComponent(submissionId)}/review`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không lưu được điểm chốt của giảng viên.'));
  }
  return await response.json();
}

/**
 * Danh sách bảng điểm môn học cho giảng viên (có tìm kiếm, lọc môn/lớp/trạng thái, phân trang).
 */
export async function getGradesList(options: {
  page?: number;
  pageSize?: number;
  search?: string;
  subject?: string;
  classId?: string;
  status?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
} = {}): Promise<PaginatedResult<GradeEntry>> {
  const params = new URLSearchParams();
  if (options.page) params.set('page', String(options.page));
  if (options.pageSize) params.set('pageSize', String(options.pageSize));
  if (options.search?.trim()) params.set('search', options.search.trim());
  if (options.subject?.trim()) params.set('subject', options.subject.trim());
  if (options.classId?.trim()) params.set('classId', options.classId.trim());
  if (options.status && options.status !== 'ALL') params.set('status', options.status);
  if (options.sortBy) params.set('sortBy', options.sortBy);
  if (options.sortOrder) params.set('sortOrder', options.sortOrder);

  const response = await apiFetch(`${BACKEND_BASE_URL}/grades?${params.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không tải được bảng điểm môn học.'));
  }
  return await response.json();
}

/**
 * Danh sách các môn học đang có trong bảng điểm.
 */
export async function getGradeSubjects(): Promise<string[]> {
  try {
    const response = await apiFetch(`${BACKEND_BASE_URL}/grades/subjects`, {
      cache: 'no-store',
    });
    if (response.ok) return await response.json();
  } catch {
    return [];
  }
  return [];
}

/**
 * Thêm mới hoặc cập nhật điểm môn học cho sinh viên (tự động tính lại GPA thang 4.0).
 */
export async function upsertGrade(payload: {
  studentId: string;
  subject: string;
  score: number;
  credits: number;
}): Promise<{ success: boolean; action: 'created' | 'updated'; grade: GradeEntry }> {
  const response = await apiFetch(`${BACKEND_BASE_URL}/grades`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không lưu được điểm môn học.'));
  }
  return await response.json();
}

/**
 * Cập nhật một bản ghi điểm theo ID.
 */
export async function updateGrade(
  id: string,
  payload: { score?: number; credits?: number; subject?: string },
): Promise<{ success: boolean; grade: GradeEntry }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/grades/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không cập nhật được điểm môn học.'));
  }
  return await response.json();
}

/**
 * Xóa một bản ghi điểm theo ID.
 */
export async function deleteGrade(
  id: string,
): Promise<{ success: boolean; deletedId: string; studentId: string; studentGpa: number }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/grades/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không xóa được bản ghi điểm.'));
  }
  return await response.json();
}

/**
 * Tải danh sách sinh viên của một lớp để điểm danh buổi học và xem số lượt vắng.
 */
export async function getClassAttendanceRoster(
  classId: string,
  session?: string,
  subject?: string,
): Promise<ClassRosterResponse> {
  const params = new URLSearchParams({ classId });
  if (session?.trim()) params.set('session', session.trim());
  if (subject?.trim()) params.set('subject', subject.trim());
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/attendance/class-roster?${params.toString()}`,
    { cache: 'no-store' },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không tải được danh sách điểm danh của lớp.'));
  }
  return await response.json();
}

/**
 * Lưu điểm danh một buổi học theo lớp & môn học (tự động cập nhật số tiết/buổi vắng & cảnh báo Điều 14).
 */
export async function saveClassAttendanceSession(payload: {
  classId: string;
  session: string;
  subject?: string;
  periods?: number;
  date?: string;
  entries: Array<{
    studentId: string;
    status: SessionAttendanceStatus;
    note?: string;
  }>;
}): Promise<{
  success: boolean;
  classId: string;
  session: string;
  subject?: string;
  periods?: number;
  date: string;
  savedCount: number;
  presentCount: number;
  absentCount: number;
  excusedCount: number;
}> {
  const response = await apiFetch(`${BACKEND_BASE_URL}/attendance/class-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không lưu được điểm danh buổi học.'));
  }
  return await response.json();
}

/**
 * Xem chi tiết lịch sử điểm danh (các buổi có mặt / vắng) của một sinh viên.
 */
export async function getStudentAttendanceDetail(
  studentId: string,
): Promise<StudentAttendanceDetail> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/attendance/student/${encodeURIComponent(studentId)}`,
    { cache: 'no-store' },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không tải được lịch sử điểm danh sinh viên.'));
  }
  return await response.json();
}

/**
 * Danh sách bài tập giảng viên đã giao.
 */
export async function getAssignments(options: {
  classId?: string;
  status?: string;
} = {}): Promise<{ data: AssignmentItem[]; total: number }> {
  const params = new URLSearchParams();
  if (options.classId?.trim()) params.set('classId', options.classId.trim());
  if (options.status && options.status !== 'ALL') params.set('status', options.status);
  try {
    const response = await apiFetch(
      `${BACKEND_BASE_URL}/assignments${params.size ? `?${params}` : ''}`,
      { cache: 'no-store' },
    );
    if (response.ok) return await response.json();
  } catch {
    return { data: [], total: 0 };
  }
  return { data: [], total: 0 };
}

/**
 * Giảng viên tạo bài tập mới với thời hạn nộp và tiêu chí chấm AI.
 */
export async function createAssignment(payload: {
  title: string;
  description: string;
  courseName?: string;
  classId?: string;
  criteria: string[];
  dueDate: string;
  allowLate?: boolean;
}): Promise<{ success: boolean; assignment: AssignmentItem }> {
  const response = await apiFetch(`${BACKEND_BASE_URL}/assignments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không giao được bài tập mới.'));
  }
  return await response.json();
}

/**
 * Giảng viên cập nhật bài tập đã giao (hạn nộp, tiêu chí, mô tả).
 */
export async function updateAssignment(
  id: string,
  payload: {
    title?: string;
    description?: string;
    courseName?: string;
    classId?: string;
    criteria?: string[];
    dueDate?: string;
    allowLate?: boolean;
  },
): Promise<{ success: boolean; assignment: AssignmentItem }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/assignments/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không cập nhật được bài tập.'));
  }
  return await response.json();
}

/**
 * Giảng viên xóa bài tập đã giao.
 */
export async function deleteAssignment(
  id: string,
): Promise<{ success: boolean; deletedId: string }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/assignments/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không xóa được bài tập.'));
  }
  return await response.json();
}

/**
 * Giảng viên tạo đồ án cho sinh viên và đặt tên học phần / môn đồ án.
 */
export async function createThesis(payload: {
  studentId: string;
  courseName: string;
  title?: string;
  description?: string;
  department?: string;
  milestones?: Array<{ title: string; deadline: string }>;
}): Promise<{ success: boolean; thesis: Thesis }> {
  const response = await apiFetch(`${BACKEND_BASE_URL}/theses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không tạo được đồ án cho sinh viên.'));
  }
  return await response.json();
}

/**
 * Giảng viên cập nhật tên học phần, tên đề tài hoặc mô tả của đồ án.
 */
export async function updateThesisDetails(
  id: string,
  payload: {
    courseName?: string;
    title?: string;
    description?: string;
    department?: string;
  },
): Promise<{ success: boolean; thesis: Thesis }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/theses/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không cập nhật được thông tin đồ án.'));
  }
  return await response.json();
}

/**
 * Giảng viên xóa đồ án.
 */
export async function deleteThesis(
  id: string,
): Promise<{ success: boolean; deletedId: string }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/theses/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Không xóa được đồ án.'));
  }
  return await response.json();
}

/**
 * Giảng viên yêu cầu AI đọc nội dung tệp đề cương hoặc tệp báo cáo đồ án để nhận xét chi tiết.
 */
export async function evaluateThesisFile(
  thesisId: string,
  kind: 'outline' | 'report',
): Promise<{ success: boolean; kind: 'outline' | 'report'; thesis: Thesis }> {
  const response = await apiFetch(
    `${BACKEND_BASE_URL}/theses/${encodeURIComponent(thesisId)}/files/${kind}/evaluate`,
    { method: 'POST' },
  );
  if (!response.ok) {
    throw new Error(
      await readErrorMessage(response, 'AI chưa đánh giá được nội dung tệp này.'),
    );
  }
  return await response.json();
}
