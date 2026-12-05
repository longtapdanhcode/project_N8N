"use client";

import React, { useEffect, useRef, useState } from "react";
import type {
  ClassRosterResponse,
  SessionAttendanceStatus,
} from "@/types";
import {
  getClassAttendanceRoster,
  getGradeSubjects,
  saveClassAttendanceSession,
} from "@/lib/api";
import {
  Check,
  CheckCheck,
  Clock,
  LoaderCircle,
  Save,
  TriangleAlert,
  UserX,
  X,
} from "lucide-react";

interface ClassRollCallModalProps {
  open: boolean;
  initialClassId: string;
  classList: string[];
  onClose: () => void;
  onSaved: (summary: {
    classId: string;
    session: string;
    subject?: string;
    periods?: number;
    presentCount: number;
    absentCount: number;
    excusedCount: number;
  }) => void;
}

const STATUS_BUTTONS: Array<{
  value: SessionAttendanceStatus;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { value: "PRESENT", label: "Có mặt", icon: Check },
  { value: "ABSENT", label: "Vắng", icon: UserX },
  { value: "EXCUSED", label: "Có phép", icon: Clock },
];

export function ClassRollCallModal({
  open,
  initialClassId,
  classList,
  onClose,
  onSaved,
}: ClassRollCallModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedClass, setSelectedClass] = useState(
    initialClassId || classList[0] || "",
  );
  const [subjectName, setSubjectName] = useState("");
  const [periods, setPeriods] = useState(2);
  const [subjectSuggestions, setSubjectSuggestions] = useState<string[]>([]);
  const [sessionName, setSessionName] = useState("");
  const [sessionDate, setSessionDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [roster, setRoster] = useState<ClassRosterResponse | null>(null);
  const [entries, setEntries] = useState<Record<string, SessionAttendanceStatus>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync selected class when modal opens
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setError(null);
    const targetClass = initialClassId || classList[0] || "";
    setSelectedClass(targetClass);
    setSessionName("");
    setLoading(Boolean(targetClass));
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  useEffect(() => {
    if (open) {
      dialogRef.current?.showModal();
    } else {
      dialogRef.current?.close();
    }
  }, [open]);

  // Load subject suggestions when modal opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getGradeSubjects()
      .then((list) => {
        if (!cancelled) setSubjectSuggestions(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Load class roster whenever modal is open and class changes
  useEffect(() => {
    if (!open || !selectedClass) return;
    let cancelled = false;

    getClassAttendanceRoster(selectedClass)
      .then((data) => {
        if (cancelled) return;
        setRoster(data);
        setSessionName(data.suggestedSession || "Buổi 1");
        const initial: Record<string, SessionAttendanceStatus> = {};
        for (const s of data.students) {
          initial[s.studentId] = "PRESENT";
        }
        setEntries(initial);
      })
      .catch((err) => {
        if (cancelled) return;
        setRoster(null);
        setError(
          err instanceof Error
            ? err.message
            : "Không tải được danh sách sinh viên của lớp.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, selectedClass]);

  const handleLoadExistingSession = async (existingSession: string) => {
    if (!selectedClass) return;
    setSessionName(existingSession);
    if (!existingSession.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getClassAttendanceRoster(
        selectedClass,
        existingSession,
        subjectName.trim() || undefined,
      );
      setRoster(data);
      const next: Record<string, SessionAttendanceStatus> = {};
      for (const s of data.students) {
        next[s.studentId] = s.currentSessionStatus ?? "PRESENT";
      }
      setEntries(next);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được dữ liệu buổi điểm danh.",
      );
    } finally {
      setLoading(false);
    }
  };

  const markAllPresent = () => {
    if (!roster) return;
    const next: Record<string, SessionAttendanceStatus> = {};
    for (const s of roster.students) {
      next[s.studentId] = "PRESENT";
    }
    setEntries(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roster || roster.students.length === 0) return;
    if (!sessionName.trim()) {
      setError("Vui lòng nhập tên buổi học (VD: Buổi 21).");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const result = await saveClassAttendanceSession({
        classId: selectedClass,
        session: sessionName.trim(),
        subject: subjectName.trim() || undefined,
        periods,
        date: sessionDate,
        entries: roster.students.map((s) => ({
          studentId: s.studentId,
          status: entries[s.studentId] ?? "PRESENT",
        })),
      });
      onSaved({
        classId: result.classId,
        session: result.session,
        subject: result.subject,
        periods: result.periods,
        presentCount: result.presentCount,
        absentCount: result.absentCount,
        excusedCount: result.excusedCount,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không lưu được điểm danh buổi học.",
      );
    } finally {
      setSaving(false);
    }
  };

  const students = roster?.students ?? [];
  const presentCount = students.filter(
    (s) => (entries[s.studentId] ?? "PRESENT") === "PRESENT",
  ).length;
  const absentCount = students.filter(
    (s) => entries[s.studentId] === "ABSENT",
  ).length;
  const excusedCount = students.filter(
    (s) => entries[s.studentId] === "EXCUSED",
  ).length;

  return (
    <dialog
      ref={dialogRef}
      className="service-dialog text-xs text-[var(--text)]"
      style={{
        width: "min(860px, calc(100vw - 32px))",
        maxHeight: "92vh",
        padding: "24px",
        overflowY: "auto",
      }}
      onCancel={() => !saving && onClose()}
      aria-labelledby="rollcall-modal-title"
    >
      <header className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="min-w-0">
          <p className="mb-1 font-mono text-[11px] tracking-wider text-[var(--muted)]">
            ĐIỂM DANH THEO LỚP
          </p>
          <h2 id="rollcall-modal-title" className="text-base font-semibold leading-snug">
            {selectedClass ? `Điểm danh lớp ${selectedClass}` : "Chọn lớp để điểm danh"}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => !saving && onClose()}
          aria-label="Đóng"
          className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </header>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Class / Subject / Periods / Session / Date controls */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Môn học / Học phần *</span>
            <input
              type="text"
              required
              list="rollcall-subject-options"
              maxLength={150}
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="VD: Lập trình Web, Cơ sở dữ liệu..."
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
            <datalist id="rollcall-subject-options">
              {Array.from(
                new Set([
                  ...(roster?.subjects ?? []),
                  ...subjectSuggestions,
                  "Lập trình Web",
                  "Cơ sở dữ liệu",
                  "Mạng máy tính",
                  "Kiến trúc phần mềm & Thiết kế hệ thống",
                  "Khai phá dữ liệu & Học máy ứng dụng",
                  "Trí tuệ nhân tạo nâng cao",
                ]),
              ).map((subj) => (
                <option key={subj} value={subj} />
              ))}
            </datalist>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Số tiết / buổi</span>
            <select
              value={periods}
              onChange={(e) => setPeriods(Number(e.target.value) || 2)}
              disabled={saving}
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none cursor-pointer"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} tiết
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Lớp học</span>
            <select
              value={selectedClass}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedClass(next);
                setError(null);
                setLoading(Boolean(next));
              }}
              disabled={saving}
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none cursor-pointer"
            >
              {classList.map((cls) => (
                <option key={cls} value={cls}>
                  Lớp {cls}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Buổi điểm danh</span>
            <input
              type="text"
              required
              maxLength={120}
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
              placeholder="VD: Buổi 21"
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Ngày học</span>
            <input
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>
        </div>

        {/* Optional: Load existing session to edit */}
        {roster && roster.sessions.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[var(--muted)]">
                Hoặc sửa buổi đã điểm danh:
              </span>
              <select
                value={roster.sessions.includes(sessionName) ? sessionName : ""}
                onChange={(e) => {
                  if (e.target.value) void handleLoadExistingSession(e.target.value);
                }}
                className="h-7 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] text-[var(--text)] focus:border-[var(--primary)] focus:outline-none cursor-pointer"
              >
                <option value="">-- Tạo buổi mới ({roster.suggestedSession}) --</option>
                {roster.sessions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={markAllPresent}
              className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.5} />
              <span>Tất cả có mặt</span>
            </button>
          </div>
        )}

        {/* Live counts */}
        {roster && !loading && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--muted)]">
              Sĩ số lớp <span className="font-mono font-semibold text-[var(--text)]">{students.length}</span> sinh viên
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
              <span className="text-[var(--primary)]">Có mặt: {presentCount}</span>
              <span className="text-[var(--danger)]">Vắng: {absentCount}</span>
              <span className="text-[var(--warning)]">Có phép: {excusedCount}</span>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="flex items-center gap-1.5 text-xs text-[var(--danger)]">
            <TriangleAlert className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
            <span>{error}</span>
          </p>
        )}

        {/* Roster List */}
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-md border border-[var(--border)] py-10 text-[var(--muted)]">
            <LoaderCircle className="h-4 w-4 animate-spin text-[var(--primary)]" strokeWidth={1.5} />
            <span>Đang tải danh sách lớp {selectedClass}...</span>
          </div>
        ) : students.length === 0 ? (
          <div className="rounded-md border border-[var(--border)] py-10 text-center text-[var(--muted)]">
            Không có sinh viên nào trong lớp này.
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto rounded-md border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface)] text-[11px] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 font-medium">Sinh viên / MSSV</th>
                  <th className="px-3 py-2 text-right font-medium">Đã vắng</th>
                  <th className="px-3 py-2 text-right font-medium">Trạng thái buổi này</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {students.map((st) => {
                  const current = entries[st.studentId] ?? "PRESENT";
                  return (
                    <tr key={st.studentId} className="hover:bg-[var(--bg)]">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[var(--text)]">{st.fullName}</div>
                        <div className="font-mono text-[11px] text-[var(--muted)]">{st.studentId}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <span
                          className={
                            st.status === "PROHIBITED"
                              ? "font-semibold text-[var(--danger)]"
                              : st.status === "WARNING"
                                ? "font-semibold text-[var(--warning)]"
                                : "text-[var(--muted)]"
                          }
                        >
                          {st.absentSessions}/{st.totalSessions}
                        </span>
                        <span className="block text-[10px] text-[var(--muted)]">
                          {Math.round(st.absenceRate * 100)}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {STATUS_BUTTONS.map(({ value, label, icon: Icon }) => {
                            const active = current === value;
                            const activeStyle =
                              value === "PRESENT"
                                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                                : value === "ABSENT"
                                  ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]"
                                  : "border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning)]";
                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  setEntries((prev) => ({
                                    ...prev,
                                    [st.studentId]: value,
                                  }))
                                }
                                className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                  active
                                    ? activeStyle
                                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]"
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                                <span>{label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <footer className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-9 rounded-md border border-[var(--border)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving || loading || students.length === 0}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-4 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)] disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            <span>{saving ? "Đang lưu..." : "Lưu điểm danh buổi học"}</span>
          </button>
        </footer>
      </form>
    </dialog>
  );
}
