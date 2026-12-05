export type MilestoneStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

export interface Milestone {
  _id: string;
  title: string;
  deadline: string;
  status: MilestoneStatus;
  aiFeedback?: string;
  teacherFeedback?: string;
  submittedAt?: string;
  submissionUrl?: string;
}

export interface ThesisFileAiReview {
  summary: string;
  score: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  evaluatedAt: string;
}

export interface ThesisFileAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  hasExtractedText?: boolean;
  aiReview?: ThesisFileAiReview | null;
  uploadedAt: string;
}

export interface Thesis {
  _id: string;
  title: string;
  courseName?: string;
  description?: string;
  studentId: string;
  studentName?: string;
  advisorId?: string;
  advisorName?: string;
  department?: string;
  outlineFile?: ThesisFileAttachment | null;
  reportFile?: ThesisFileAttachment | null;
  milestones: Milestone[];
  progressPercent: number;
  defenseStatus?: 'NOT_ELIGIBLE' | 'ELIGIBLE' | 'DEFENDED';
  createdAt: string;
  updatedAt: string;
}

export type StudentStatus = 'ACTIVE' | 'WARNING' | 'SUSPENDED' | 'GRADUATED';
export type AttendanceStatus = 'NORMAL' | 'WARNING' | 'PROHIBITED';

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  classId: string;
  subjectCode: string;
  subjectName: string;
  totalSessions: number;
  attendedSessions: number;
  absentSessions: number;
  excusedAbsences: number;
  absenceRate: number; // e.g., 0.22 (22%)
  status: AttendanceStatus;
  lastUpdated: string;
}

export interface AttendanceSummary {
  totalStudents: number;
  normalCount: number;
  warningCount: number;
  prohibitedCount: number;
  totalAbsences: number;
}

export type SessionAttendanceStatus = 'PRESENT' | 'ABSENT' | 'EXCUSED';

export interface ClassRosterStudent {
  studentId: string;
  fullName: string;
  classId: string;
  totalSessions: number;
  attendedSessions: number;
  absentSessions: number;
  excusedAbsences: number;
  absenceRate: number;
  status: AttendanceStatus;
  currentSessionStatus?: SessionAttendanceStatus;
  currentSessionNote?: string;
}

export interface ClassRosterResponse {
  classId: string;
  sessions: string[];
  subjects?: string[];
  suggestedSession: string;
  summary: AttendanceSummary;
  students: ClassRosterStudent[];
}

export interface SubjectAttendanceSummary {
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
  status: AttendanceStatus;
}

export interface StudentAttendanceDetail {
  student: {
    studentId: string;
    fullName: string;
    classId: string;
    email: string;
    major: string;
  };
  summary: {
    totalSessions: number;
    attendedSessions: number;
    absentSessions: number;
    excusedAbsences: number;
    totalPeriods?: number;
    presentPeriods?: number;
    absentPeriods?: number;
    excusedPeriods?: number;
    absenceRate: number;
    status: AttendanceStatus;
  };
  bySubject?: SubjectAttendanceSummary[];
  sessions: Array<{
    _id: string;
    groupKey?: string;
    session: string;
    subject?: string;
    periods?: number;
    status: SessionAttendanceStatus;
    classId: string;
    date: string;
    note: string;
    updatedAt: string;
  }>;
}

export interface Student {
  id: string;
  studentId: string;
  fullName: string;
  gender: 'MALE' | 'FEMALE';
  email: string;
  phone: string;
  classId: string;
  major: string;
  department: string;
  academicYear: string;
  status: StudentStatus;
  gpa: number;
  creditsEarned: number;
  totalCredits: number;
  attendanceRate: number; // e.g., 0.88 (88%)
  absentSessions: number;
  totalSessions: number;
  attendanceWarning: boolean; // vắng >= 15%
  examProhibited: boolean; // vắng > 20%
  thesisId?: string;
  thesis?: Thesis;
  createdAt: string;
}

export interface DashboardKPIs {
  totalStudents: number;
  activeStudents: number;
  attendanceWarningCount: number;
  examProhibitedCount: number;
  totalTheses: number;
  completedMilestonesRate: number;
  averageGpa: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface FilterOptions {
  search?: string;
  major?: string;
  classId?: string;
  status?: string;
  attendanceWarningOnly?: boolean;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface SubmissionFeedback {
  summary: string;
  score?: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
}

export interface TeacherReview {
  score: number;
  comment?: string;
  reviewerName?: string;
  reviewedAt: string;
}

export interface SubmissionAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface Submission {
  _id: string;
  submissionId?: string;
  assignmentId?: string;
  studentId: string;
  studentName?: string;
  courseName?: string;
  assignmentTitle: string;
  content: string;
  criteria?: string[];
  dueDate?: string;
  submittedLate?: boolean;
  attachment?: SubmissionAttachment;
  status: 'QUEUED' | 'PENDING' | 'COMPLETED' | 'FAILED' | 'QUEUE_FAILED';
  model?: string;
  feedback?: SubmissionFeedback;
  teacherReview?: TeacherReview;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentItem {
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
  submissionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GradeEntry {
  _id: string;
  studentId: string;
  studentName: string;
  classId: string;
  major: string;
  studentGpa: number | null;
  subject: string;
  score: number;
  credits: number;
  letterGrade: string;
  gpa4: number;
  passed: boolean;
  updatedAt: string;
}
