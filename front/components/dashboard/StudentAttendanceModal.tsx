"use client";

import React, { useEffect, useRef, useState } from "react";
import type { StudentAttendanceDetail } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { Check, Clock, TriangleAlert, UserX, X } from "lucide-react";

interface StudentAttendanceModalProps {
  detail: StudentAttendanceDetail | null;
  onClose: () => void;
}

const ATTENDANCE_STATUS_META = {
  PROHIBITED: { label: "Cấm thi (> 20%)", variant: "danger" as const },
  WARNING: { label: "Cảnh báo (≥ 15%)", variant: "warning" as const },
  NORMAL: { label: "Đủ điều kiện", variant: "neutral" as const },
};

export function StudentAttendanceModal({
  detail,
  onClose,
}: StudentAttendanceModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [absentOnly, setAbsentOnly] = useState(false);

  const [prevStudentId, setPrevStudentId] = useState<string | null>(null);
  const currentId = detail?.student.studentId ?? null;
  if (currentId !== prevStudentId) {
    setPrevStudentId(currentId);
    setAbsentOnly(false);
  }

  useEffect(() => {
    if (detail) {
      dialogRef.current?.showModal();
    } else {
      dialogRef.current?.close();
    }
  }, [detail]);

  if (!detail) return null;

  const { student, summary, sessions } = detail;
  const stMeta =
    ATTENDANCE_STATUS_META[summary.status] ?? ATTENDANCE_STATUS_META.NORMAL;
  const absentPct = Math.round(summary.absenceRate * 100);
  const visibleSessions = absentOnly
    ? sessions.filter((s) => s.status !== "PRESENT")
    : sessions;

  return (
    <dialog
      ref={dialogRef}
      className="service-dialog text-xs text-[var(--text)]"
      style={{
        width: "min(680px, calc(100vw - 32px))",
        maxHeight: "90vh",
        padding: "24px",
        overflowY: "auto",
      }}
      onCancel={onClose}
      onClose={onClose}
      aria-labelledby="student-att-modal-title"
    >
      <header className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="min-w-0">
          <p className="mb-1 font-mono text-[11px] tracking-wider text-[var(--muted)]">
            {student.studentId}
            {student.classId ? ` · LỚP ${student.classId}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="student-att-modal-title" className="text-base font-semibold leading-snug">
              {student.fullName}
            </h2>
            <Badge variant={stMeta.variant} size="sm">
              {stMeta.label}
            </Badge>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </header>

      {/* Real attendance counts for this student */}
      <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
          <dt className="text-[11px] text-[var(--muted)]">Tổng số buổi</dt>
          <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text)]">
            {summary.totalSessions}
          </dd>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
          <dt className="text-[11px] text-[var(--muted)]">Có mặt</dt>
          <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--primary)]">
            {summary.attendedSessions}
          </dd>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
          <dt className="text-[11px] text-[var(--muted)]">Vắng không phép</dt>
          <dd
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
              summary.status === "PROHIBITED"
                ? "text-[var(--danger)]"
                : summary.status === "WARNING"
                  ? "text-[var(--warning)]"
                  : "text-[var(--text)]"
            }`}
          >
            {summary.absentSessions}
          </dd>
          <dd className="mt-0.5 font-mono text-[10px] tabular-nums text-[var(--muted)]">
            {absentPct}% tổng buổi
          </dd>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
          <dt className="text-[11px] text-[var(--muted)]">Vắng có phép</dt>
          <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--warning)]">
            {summary.excusedAbsences}
          </dd>
        </div>
      </dl>

      {summary.status === "PROHIBITED" && (
        <p className="mb-4 flex items-start gap-2 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]">
          <TriangleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
          <span>
            Sinh viên đã vắng quá 20% tổng số buổi ({summary.absentSessions}/{summary.totalSessions} buổi), thuộc diện cấm thi theo Điều 14.
          </span>
        </p>
      )}

      {/* Session-by-session history */}
      <section className="border-t border-[var(--border)] pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold">
            Lịch sử điểm danh từng buổi ({visibleSessions.length}/{sessions.length})
          </h3>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[var(--muted)]">
            <input
              type="checkbox"
              checked={absentOnly}
              onChange={(e) => setAbsentOnly(e.target.checked)}
              className="accent-[var(--primary)]"
            />
            <span>Chỉ xem các buổi vắng</span>
          </label>
        </div>

        {visibleSessions.length === 0 ? (
          <p className="rounded-md border border-[var(--border)] py-6 text-center text-[var(--muted)]">
            {absentOnly
              ? "Sinh viên chưa vắng buổi nào."
              : "Chưa có dữ liệu điểm danh theo buổi cho sinh viên này."}
          </p>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-md border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface)] text-[11px] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 font-medium">Buổi học</th>
                  <th className="px-3 py-2 font-medium">Ngày</th>
                  <th className="px-3 py-2 font-medium">Trạng thái</th>
                  <th className="px-3 py-2 font-medium">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visibleSessions.map((s) => (
                  <tr key={s._id} className="hover:bg-[var(--bg)]">
                    <td className="px-3 py-2 font-medium text-[var(--text)]">{s.session}</td>
                    <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      {s.date || (s.updatedAt ? new Date(s.updatedAt).toLocaleDateString("vi-VN") : "--")}
                    </td>
                    <td className="px-3 py-2">
                      {s.status === "ABSENT" ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--danger)]">
                          <UserX className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Vắng không phép
                        </span>
                      ) : s.status === "EXCUSED" ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--warning)]">
                          <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Vắng có phép
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--primary)]">
                          <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Có mặt
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-[var(--muted)]">
                      {s.note || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="mt-4 flex justify-end border-t border-[var(--border)] pt-4">
        <button
          type="button"
          onClick={onClose}
          className="min-h-9 rounded-md border border-[var(--border)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
        >
          Đóng
        </button>
      </footer>
    </dialog>
  );
}
