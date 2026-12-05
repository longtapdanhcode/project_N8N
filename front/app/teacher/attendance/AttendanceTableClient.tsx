"use client";

import React, { useState, useMemo, useCallback, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import type {
  AttendanceRecord,
  AttendanceSummary,
  StudentAttendanceDetail,
} from "@/types";
import { DataTable, DataTableToolbar } from "@/components/table";
import { Badge } from "@/components/ui/Badge";
import { Toast } from "@/components/ui/Toast";
import { ClassRollCallModal } from "@/components/dashboard/ClassRollCallModal";
import { StudentAttendanceModal } from "@/components/dashboard/StudentAttendanceModal";
import { exportAttendanceToCSV } from "@/lib/export";
import { getStudentAttendanceDetail } from "@/lib/api";
import { CalendarCheck2, History, LoaderCircle } from "lucide-react";

const ATTENDANCE_STATUS = {
  PROHIBITED: { label: "Cấm thi", variant: "danger" },
  WARNING: { label: "Cảnh báo", variant: "warning" },
  NORMAL: { label: "Đủ điều kiện", variant: "neutral" },
} as const;

interface AttendanceTableClientProps {
  initialData: AttendanceRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  classList: string[];
  selectedClassId: string;
  summary: AttendanceSummary;
}

export const AttendanceTableClient: React.FC<AttendanceTableClientProps> = ({
  initialData,
  total,
  page,
  pageSize,
  totalPages,
  classList,
  selectedClassId,
  summary,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [selectedDetail, setSelectedDetail] =
    useState<StudentAttendanceDetail | null>(null);
  const [rollCallOpen, setRollCallOpen] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "error";
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: "success" | "error" = "success") => {
      setToast({ message, tone });
      setTimeout(() => setToast(null), 4000);
    },
    [],
  );

  const handleClassFilterChange = (nextClass: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (nextClass) {
      params.set("classId", nextClass);
    } else {
      params.delete("classId");
    }
    params.set("page", "1");
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const handleExport = () => {
    exportAttendanceToCSV(initialData);
    showToast(
      `Đã xuất ${initialData.length} bản ghi điểm danh của trang này ra tệp CSV.`,
    );
  };

  const handleOpenHistory = useCallback(
    async (record: AttendanceRecord) => {
      setLoadingId(record.id);
      try {
        const detail = await getStudentAttendanceDetail(record.studentId);
        setSelectedDetail(detail);
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : `Không tải được lịch sử điểm danh của ${record.studentId}.`,
          "error",
        );
      } finally {
        setLoadingId(null);
      }
    },
    [showToast],
  );

  const columns = useMemo<ColumnDef<AttendanceRecord>[]>(
    () => [
      {
        id: "studentName",
        accessorKey: "studentName",
        header: "Sinh viên / MSSV",
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold leading-snug text-[var(--text)]">
              {row.original.studentName}
            </span>
            <span className="mt-0.5 font-mono text-[11px] text-[var(--muted)]">
              {row.original.studentId}
            </span>
          </div>
        ),
      },
      {
        id: "classId",
        accessorKey: "classId",
        header: "Lớp",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--text)]">
            {row.original.classId || "—"}
          </span>
        ),
      },
      {
        id: "absentSessions",
        accessorKey: "absentSessions",
        header: () => <div className="text-right">Số lượt vắng</div>,
        cell: ({ row }) => {
          const { absentSessions, totalSessions, excusedAbsences, status } =
            row.original;
          return (
            <div className="text-right font-mono tabular-nums">
              <span
                className={`text-xs font-semibold ${
                  status === "PROHIBITED"
                    ? "text-[var(--danger)]"
                    : status === "WARNING"
                      ? "text-[var(--warning)]"
                      : "text-[var(--text)]"
                }`}
              >
                {absentSessions} / {totalSessions} buổi
              </span>
              {excusedAbsences > 0 && (
                <span className="block font-sans text-[11px] text-[var(--muted)]">
                  {excusedAbsences} có phép
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "attendedSessions",
        header: () => <div className="text-right">Có mặt</div>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums text-[var(--muted)]">
            {row.original.attendedSessions} buổi
          </div>
        ),
      },
      {
        id: "absenceRate",
        accessorKey: "absenceRate",
        header: () => <div className="text-right">Tỷ lệ vắng</div>,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums text-[var(--text)]">
            {Math.round(row.original.absenceRate * 100)}%
          </div>
        ),
      },
      {
        id: "status",
        accessorKey: "status",
        header: "Điều kiện dự thi",
        cell: ({ row }) => {
          const st =
            ATTENDANCE_STATUS[row.original.status] ?? {
              label: row.original.status,
              variant: "neutral",
            };
          return (
            <Badge variant={st.variant} size="sm">
              {st.label}
            </Badge>
          );
        },
      },
      {
        id: "actions",
        header: () => <div className="text-right">Chi tiết vắng</div>,
        enableSorting: false,
        cell: ({ row }) => {
          const loading = loadingId === row.original.id;
          return (
            <div className="text-right">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleOpenHistory(row.original);
                }}
                disabled={loading}
                aria-label={`Xem lịch sử vắng của ${row.original.studentName}`}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary-soft)] disabled:cursor-wait disabled:opacity-60"
              >
                {loading ? (
                  <LoaderCircle
                    className="h-3.5 w-3.5 animate-spin"
                    strokeWidth={1.5}
                  />
                ) : (
                  <History className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
                <span>{loading ? "Đang mở" : "Lịch sử vắng"}</span>
              </button>
            </div>
          );
        },
      },
    ],
    [handleOpenHistory, loadingId],
  );

  return (
    <>
      {toast && <Toast message={toast.message} tone={toast.tone} />}

      {/* Bước 1: Chọn lớp trước & xem nhanh thống kê số lượt vắng của lớp */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]">
                Lớp:
              </span>
              <select
                value={selectedClassId}
                onChange={(e) => handleClassFilterChange(e.target.value)}
                disabled={isPending}
                aria-label="Lọc danh sách điểm danh theo lớp"
                className="h-9 min-w-44 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none hover:border-[var(--primary)] cursor-pointer"
              >
                <option value="">Tất cả lớp ({classList.length} lớp)</option>
                {classList.map((cls) => (
                  <option key={cls} value={cls}>
                    Lớp {cls}
                  </option>
                ))}
              </select>
            </label>
            {isPending && (
              <LoaderCircle
                className="h-4 w-4 animate-spin text-[var(--primary)]"
                strokeWidth={1.5}
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => setRollCallOpen(true)}
            disabled={classList.length === 0}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-4 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <CalendarCheck2 className="h-4 w-4" strokeWidth={1.5} />
            <span>
              {selectedClassId
                ? `Điểm danh lớp ${selectedClassId}`
                : "Điểm danh theo lớp"}
            </span>
          </button>
        </div>

        {/* Thống kê thực tế theo lớp đang chọn */}
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-4">
          <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
            <dt className="text-[11px] text-[var(--muted)]">
              {selectedClassId ? `Sĩ số lớp ${selectedClassId}` : "Tổng sinh viên"}
            </dt>
            <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--text)]">
              {summary.totalStudents}
            </dd>
          </div>
          <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
            <dt className="text-[11px] text-[var(--muted)]">Tổng lượt vắng</dt>
            <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--primary)]">
              {summary.totalAbsences}
            </dd>
          </div>
          <div className="rounded-md border border-[var(--warning-border)] bg-[var(--warning-soft)] px-3 py-2.5">
            <dt className="text-[11px] text-[var(--warning)]">Cảnh báo (≥ 15%)</dt>
            <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--warning)]">
              {summary.warningCount}
            </dd>
          </div>
          <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
            <dt className="text-[11px] text-[var(--muted)]">Cấm thi (&gt; 20%)</dt>
            <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--danger)]">
              {summary.prohibitedCount}
            </dd>
          </div>
        </dl>
      </section>

      <DataTableToolbar
        searchPlaceholder="Tìm theo MSSV hoặc họ tên sinh viên"
        showClassFilter={false}
        showStatusFilter={true}
        statusOptions={[
          { label: "Đủ điều kiện", value: "NORMAL" },
          { label: "Cảnh báo (vắng từ 15%)", value: "WARNING" },
          { label: "Cấm thi (vắng trên 20%)", value: "PROHIBITED" },
        ]}
        onExport={handleExport}
        exportLabel="Xuất CSV điểm danh"
      />

      <DataTable
        columns={columns}
        data={initialData}
        total={total}
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        emptyTitle="Không có sinh viên nào phù hợp"
        emptyDescription="Thử đổi lớp đang lọc hoặc bỏ từ khóa tìm kiếm, trạng thái khác."
        onRowClick={(record) => void handleOpenHistory(record)}
      />

      <ClassRollCallModal
        open={rollCallOpen}
        initialClassId={selectedClassId}
        classList={classList}
        onClose={() => setRollCallOpen(false)}
        onSaved={(res) => {
          setRollCallOpen(false);
          const subjectNote = res.subject ? ` — ${res.subject}` : "";
          const periodNote = res.periods ? ` (${res.periods} tiết)` : "";
          showToast(
            `Đã lưu điểm danh ${res.session}${subjectNote}${periodNote} lớp ${res.classId}: ${res.presentCount} có mặt, ${res.absentCount} vắng, ${res.excusedCount} có phép.`,
          );
          // Nếu đang lọc tất cả lớp hoặc lớp khác, chuyển thẳng sang lớp vừa điểm danh để thấy số lượt vắng cập nhật ngay
          if (selectedClassId !== res.classId) {
            handleClassFilterChange(res.classId);
          } else {
            router.refresh();
          }
        }}
      />

      <StudentAttendanceModal
        detail={selectedDetail}
        onClose={() => setSelectedDetail(null)}
      />
    </>
  );
};
