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

const VI_WEEKDAYS = [
  "Chủ nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

function formatDayWeekDate(dateStr?: string, fallbackIso?: string): string {
  const raw = (dateStr || "").trim() || (fallbackIso || "").trim();
  if (!raw) return "--";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00`)
    : new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${VI_WEEKDAYS[d.getDay()]} · Tuần ${week} · ${d.toLocaleDateString("vi-VN")}`;
}

export function StudentAttendanceModal({
  detail,
  onClose,
}: StudentAttendanceModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedClassKey, setSelectedClassKey] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ABSENT" | "EXCUSED" | "PRESENT"
  >("ALL");

  const [prevStudentId, setPrevStudentId] = useState<string | null>(null);
  const currentId = detail?.student.studentId ?? null;
  if (currentId !== prevStudentId) {
    setPrevStudentId(currentId);
    setSelectedClassKey("");
    setStatusFilter("ALL");
  }

  useEffect(() => {
    if (detail) {
      dialogRef.current?.showModal();
    } else {
      dialogRef.current?.close();
    }
  }, [detail]);

  if (!detail) return null;

  const { student, summary, bySubject = [], sessions } = detail;
  const stMeta =
    ATTENDANCE_STATUS_META[summary.status] ?? ATTENDANCE_STATUS_META.NORMAL;
  const getKey = (item: { key?: string; subject: string; classId?: string }) =>
    item.key || `${item.subject}::${item.classId || ""}`;
  const activeClass =
    bySubject.find((sub) => getKey(sub) === selectedClassKey) ?? null;
  const scopedSessions = activeClass
    ? sessions.filter(
        (s) =>
          (s.groupKey || `${s.subject || ""}::${s.classId || ""}`) ===
          getKey(activeClass),
      )
    : [];
  const visibleSessions =
    statusFilter === "ALL"
      ? scopedSessions
      : scopedSessions.filter((s) => s.status === statusFilter);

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

      {/* Danh sách từng lớp / môn học — không gộp chung; bấm vào để xem từng buổi */}
      {!activeClass ? (
        <section className="mb-2">
          <h3 className="mb-2.5 text-xs font-semibold">
            Chuyên cần theo từng lớp / môn học ({bySubject.length})
          </h3>
          {bySubject.length === 0 ? (
            <p className="rounded-md border border-[var(--border)] py-6 text-center text-[var(--muted)]">
              Chưa có dữ liệu điểm danh cho sinh viên này.
            </p>
          ) : (
            <div className="space-y-2">
              {bySubject.map((sub) => {
                const subMeta =
                  ATTENDANCE_STATUS_META[sub.status] ??
                  ATTENDANCE_STATUS_META.NORMAL;
                const k = getKey(sub);
                const showClassTag =
                  sub.classId &&
                  !sub.subject.toLowerCase().includes(sub.classId.toLowerCase());
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setSelectedClassKey(k);
                      setStatusFilter("ALL");
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-left hover:border-[var(--primary)] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text)]">
                        {sub.subject}
                        {showClassTag && (
                          <span className="ml-2 font-mono text-[11px] text-[var(--muted)]">
                            · Lớp {sub.classId}
                          </span>
                        )}
                      </p>
                      <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                        {sub.totalSessions} buổi ({sub.totalPeriods} tiết) · Có mặt:{" "}
                        <span className="text-[var(--primary)]">
                          {sub.presentSessions}
                        </span>{" "}
                        · Vắng:{" "}
                        <span
                          className={
                            sub.absentSessions > 0
                              ? "font-semibold text-[var(--danger)]"
                              : "text-[var(--text)]"
                          }
                        >
                          {sub.absentSessions} buổi ({sub.absentPeriods} tiết)
                        </span>{" "}
                        · Vắng phép:{" "}
                        <span className="text-[var(--warning)]">
                          {sub.excusedSessions} buổi
                        </span>
                      </p>
                    </div>
                    <Badge variant={subMeta.variant} size="sm">
                      {subMeta.label}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedClassKey("");
                setStatusFilter("ALL");
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] px-3 text-xs text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
            >
              ← Danh sách lớp ({bySubject.length})
            </button>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--text)]">
                {activeClass.subject}
              </span>
              <Badge
                variant={
                  (
                    ATTENDANCE_STATUS_META[activeClass.status] ??
                    ATTENDANCE_STATUS_META.NORMAL
                  ).variant
                }
                size="sm"
              >
                {
                  (
                    ATTENDANCE_STATUS_META[activeClass.status] ??
                    ATTENDANCE_STATUS_META.NORMAL
                  ).label
                }
              </Badge>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
              <dt className="text-[11px] text-[var(--muted)]">Tổng số buổi</dt>
              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text)]">
                {activeClass.totalSessions} buổi
              </dd>
              <dd className="text-[10px] font-mono tabular-nums text-[var(--muted)]">
                {activeClass.totalPeriods} tiết
              </dd>
            </div>
            <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
              <dt className="text-[11px] text-[var(--muted)]">Có mặt</dt>
              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--primary)]">
                {activeClass.presentSessions} buổi
              </dd>
              <dd className="text-[10px] font-mono tabular-nums text-[var(--muted)]">
                {activeClass.presentPeriods} tiết
              </dd>
            </div>
            <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
              <dt className="text-[11px] text-[var(--muted)]">Vắng không phép</dt>
              <dd
                className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                  activeClass.status === "PROHIBITED"
                    ? "text-[var(--danger)]"
                    : activeClass.status === "WARNING"
                      ? "text-[var(--warning)]"
                      : "text-[var(--text)]"
                }`}
              >
                {activeClass.absentSessions} buổi
              </dd>
              <dd className="text-[10px] font-mono tabular-nums text-[var(--muted)]">
                {activeClass.absentPeriods} tiết ({Math.round(activeClass.absenceRate * 100)}%)
              </dd>
            </div>
            <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
              <dt className="text-[11px] text-[var(--muted)]">Vắng có phép</dt>
              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--warning)]">
                {activeClass.excusedSessions} buổi
              </dd>
              <dd className="text-[10px] font-mono tabular-nums text-[var(--muted)]">
                {activeClass.excusedPeriods} tiết
              </dd>
            </div>
          </dl>

          {activeClass.status === "PROHIBITED" && (
            <p className="flex items-start gap-2 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
              <span>
                Sinh viên đã vắng quá 20% số tiết của lớp này ({activeClass.absentPeriods}/{activeClass.totalPeriods} tiết), thuộc diện cấm thi theo Điều 14.
              </span>
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
            <h3 className="text-xs font-semibold">
              Chi tiết từng buổi ({visibleSessions.length}/{scopedSessions.length})
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["ALL", `Tất cả (${scopedSessions.length})`],
                  ["ABSENT", `Vắng (${activeClass.absentSessions})`],
                  ["EXCUSED", `Vắng phép (${activeClass.excusedSessions})`],
                  ["PRESENT", `Có mặt (${activeClass.presentSessions})`],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`h-7 rounded border px-2 text-[11px] cursor-pointer ${
                    statusFilter === val
                      ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {visibleSessions.length === 0 ? (
            <p className="rounded-md border border-[var(--border)] py-6 text-center text-[var(--muted)]">
              Không có buổi học nào thuộc trạng thái đang lọc.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto rounded-md border border-[var(--border)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface)] text-[11px] text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Buổi học</th>
                    <th className="px-3 py-2 text-right font-medium">Số tiết</th>
                    <th className="px-3 py-2 font-medium">Thứ · Tuần · Ngày</th>
                    <th className="px-3 py-2 font-medium">Trạng thái</th>
                    <th className="px-3 py-2 font-medium">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {visibleSessions.map((s) => (
                    <tr key={s._id} className="hover:bg-[var(--bg)]">
                      <td className="px-3 py-2 font-medium text-[var(--text)]">
                        {s.session}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--muted)]">
                        {s.periods ?? 2} tiết
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                        {formatDayWeekDate(s.date, s.updatedAt)}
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
      )}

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
