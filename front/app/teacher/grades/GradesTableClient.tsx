"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import { GradeEntry } from "@/types";
import { DataTable, DataTableToolbar } from "@/components/table";
import { Badge } from "@/components/ui/Badge";
import { deleteGrade, updateGrade, upsertGrade } from "@/lib/api";
import { exportGradesToCSV } from "@/lib/export";
import {
  CheckCircle2,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";

interface GradesTableClientProps {
  initialData: GradeEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  classList: string[];
  subjectList: string[];
}

const GRADE_STATUS_OPTIONS = [
  { label: "Đạt (>= 4.0)", value: "PASSED" },
  { label: "Không đạt (< 4.0)", value: "FAILED" },
];

function previewScoreMeta(raw: string): {
  letter: string;
  gpa4: number;
  passed: boolean;
} | null {
  if (!raw.trim()) return null;
  const s = Number(raw);
  if (!Number.isFinite(s) || s < 0 || s > 10) return null;
  if (s >= 8.5) return { letter: "A", gpa4: 4.0, passed: true };
  if (s >= 8.0) return { letter: "B+", gpa4: 3.5, passed: true };
  if (s >= 7.0) return { letter: "B", gpa4: 3.0, passed: true };
  if (s >= 6.5) return { letter: "C+", gpa4: 2.5, passed: true };
  if (s >= 5.5) return { letter: "C", gpa4: 2.0, passed: true };
  if (s >= 5.0) return { letter: "D+", gpa4: 1.5, passed: true };
  if (s >= 4.0) return { letter: "D", gpa4: 1.0, passed: true };
  return { letter: "F", gpa4: 0.0, passed: false };
}

type ModalMode =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; entry: GradeEntry };

export const GradesTableClient: React.FC<GradesTableClientProps> = ({
  initialData,
  total,
  page,
  pageSize,
  totalPages,
  classList,
  subjectList,
}) => {
  const router = useRouter();
  const [grades, setGrades] = useState<GradeEntry[]>(initialData);
  const [modal, setModal] = useState<ModalMode>({ kind: "closed" });
  const [deleteTarget, setDeleteTarget] = useState<GradeEntry | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Form state for create/edit dialog
  const [studentId, setStudentId] = useState("");
  const [subject, setSubject] = useState("");
  const [score, setScore] = useState("");
  const [credits, setCredits] = useState("3");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const editDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  // Sync rows when server sends a new page/filter
  const [prevInitialData, setPrevInitialData] = useState(initialData);
  if (initialData !== prevInitialData) {
    setPrevInitialData(initialData);
    setGrades(initialData);
  }

  useEffect(() => {
    if (modal.kind !== "closed") {
      editDialogRef.current?.showModal();
    } else {
      editDialogRef.current?.close();
    }
  }, [modal]);

  useEffect(() => {
    if (deleteTarget) {
      deleteDialogRef.current?.showModal();
    } else {
      deleteDialogRef.current?.close();
    }
  }, [deleteTarget]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const openCreateModal = () => {
    setFormError(null);
    setStudentId("");
    setSubject(subjectList[0] ?? "");
    setScore("");
    setCredits("3");
    setModal({ kind: "create" });
  };

  const openEditModal = (entry: GradeEntry) => {
    setFormError(null);
    setStudentId(entry.studentId);
    setSubject(entry.subject);
    setScore(String(entry.score));
    setCredits(String(entry.credits));
    setModal({ kind: "edit", entry });
  };

  const closeEditModal = () => {
    if (saving) return;
    setModal({ kind: "closed" });
    setFormError(null);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedScore = Number(score);
    const parsedCredits = Number(credits);
    if (!score.trim() || !Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 10) {
      setFormError("Điểm hệ 10 phải nằm trong khoảng 0 đến 10.");
      return;
    }
    if (!Number.isInteger(parsedCredits) || parsedCredits < 1 || parsedCredits > 15) {
      setFormError("Số tín chỉ phải là số nguyên từ 1 đến 15.");
      return;
    }
    if (!subject.trim()) {
      setFormError("Vui lòng nhập hoặc chọn tên môn học.");
      return;
    }

    setSaving(true);
    try {
      if (modal.kind === "create") {
        if (!studentId.trim()) {
          setFormError("Vui lòng nhập MSSV.");
          setSaving(false);
          return;
        }
        const res = await upsertGrade({
          studentId: studentId.trim(),
          subject: subject.trim(),
          score: Math.round(parsedScore * 100) / 100,
          credits: parsedCredits,
        });
        const saved = res.grade;
        setGrades((prev) => {
          const exists = prev.some((g) => g._id === saved._id);
          const next = exists
            ? prev.map((g) => (g._id === saved._id ? saved : g))
            : [saved, ...prev];
          return next.map((g) =>
            g.studentId === saved.studentId
              ? { ...g, studentGpa: saved.studentGpa }
              : g,
          );
        });
        setModal({ kind: "closed" });
        showToast(
          res.action === "created"
            ? `Đã thêm điểm ${saved.score.toFixed(1)} cho ${saved.studentId} (${saved.subject}).`
            : `Đã cập nhật điểm ${saved.score.toFixed(1)} cho ${saved.studentId} (${saved.subject}).`,
        );
        router.refresh();
      } else if (modal.kind === "edit") {
        const res = await updateGrade(modal.entry._id, {
          subject: subject.trim(),
          score: Math.round(parsedScore * 100) / 100,
          credits: parsedCredits,
        });
        const saved = res.grade;
        setGrades((prev) =>
          prev.map((g) => {
            if (g._id === saved._id) return saved;
            if (g.studentId === saved.studentId) {
              return { ...g, studentGpa: saved.studentGpa };
            }
            return g;
          }),
        );
        setModal({ kind: "closed" });
        showToast(
          `Đã cập nhật điểm ${saved.score.toFixed(1)} cho ${saved.studentId} (GPA mới: ${saved.studentGpa?.toFixed(2) ?? "--"}).`,
        );
        router.refresh();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không lưu được điểm. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteGrade(deleteTarget._id);
      setGrades((prev) =>
        prev
          .filter((g) => g._id !== deleteTarget._id)
          .map((g) =>
            g.studentId === res.studentId
              ? { ...g, studentGpa: res.studentGpa }
              : g,
          ),
      );
      showToast(
        `Đã xóa điểm môn ${deleteTarget.subject} của ${deleteTarget.studentId}.`,
      );
      setDeleteTarget(null);
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không xóa được bản ghi điểm.");
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    exportGradesToCSV(grades);
    showToast(`Đã xuất ${grades.length} bản ghi điểm của trang này ra tệp CSV.`);
  };

  const preview = previewScoreMeta(score);

  const columns = useMemo<ColumnDef<GradeEntry>[]>(
    () => [
      {
        id: "studentId",
        accessorKey: "studentId",
        header: "Sinh viên / MSSV",
        cell: ({ row }) => (
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-[var(--text)] leading-snug">
              {row.original.studentName}
            </span>
            <span className="font-mono text-xs text-[var(--muted)] mt-0.5">
              {row.original.studentId}
              {row.original.classId ? ` · ${row.original.classId}` : ""}
            </span>
          </div>
        ),
      },
      {
        id: "subject",
        accessorKey: "subject",
        header: "Môn học",
        cell: ({ row }) => (
          <span className="font-medium text-[var(--text)] leading-snug">
            {row.original.subject}
          </span>
        ),
      },
      {
        id: "credits",
        accessorKey: "credits",
        header: "Tín chỉ",
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-[var(--muted)]">
            {row.original.credits} TC
          </span>
        ),
      },
      {
        id: "score",
        accessorKey: "score",
        header: "Điểm hệ 10",
        cell: ({ row }) => (
          <span
            className={`font-mono text-sm font-semibold tabular-nums ${
              row.original.passed ? "text-[var(--primary)]" : "text-[var(--danger)]"
            }`}
          >
            {row.original.score.toFixed(1)}
          </span>
        ),
      },
      {
        id: "letterGrade",
        header: "Quy đổi / Kết quả",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs tabular-nums text-[var(--text)]">
              {row.original.letterGrade} ({row.original.gpa4.toFixed(1)})
            </span>
            <Badge variant={row.original.passed ? "primary" : "danger"} size="sm">
              {row.original.passed ? "Đạt" : "Không đạt"}
            </Badge>
          </div>
        ),
      },
      {
        id: "studentGpa",
        header: "GPA (hệ 4)",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-[var(--muted)]">
            {row.original.studentGpa !== null ? row.original.studentGpa.toFixed(2) : "--"}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-right">Thao tác</div>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openEditModal(row.original);
              }}
              aria-label={`Sửa điểm môn ${row.original.subject} của ${row.original.studentId}`}
              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[var(--border)] px-2.5 text-xs font-medium text-[var(--primary)] hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Sửa</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteTarget(row.original);
              }}
              aria-label={`Xóa điểm môn ${row.original.subject} của ${row.original.studentId}`}
              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[var(--border)] px-2 text-xs font-medium text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <>
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text)]"
        >
          <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-[var(--primary)]" strokeWidth={1.5} />
          <span>{toastMessage}</span>
        </div>
      )}

      <DataTableToolbar
        searchPlaceholder="Tìm theo MSSV, họ tên hoặc môn học"
        classList={classList}
        showClassFilter={true}
        subjectList={subjectList}
        showSubjectFilter={true}
        statusOptions={GRADE_STATUS_OPTIONS}
        showStatusFilter={true}
        onExport={handleExport}
        exportLabel="Xuất CSV"
        extraActions={
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-3 py-1.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)] transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Nhập điểm mới</span>
          </button>
        }
      />

      <DataTable
        columns={columns}
        data={grades}
        total={total}
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        emptyTitle="Chưa có bản ghi điểm nào"
        emptyDescription="Thử thay đổi bộ lọc tìm kiếm hoặc bấm 'Nhập điểm mới' để ghi nhận điểm môn học cho sinh viên."
        onRowClick={(entry) => openEditModal(entry)}
      />

      {/* Create / Edit Grade Dialog */}
      <dialog
        ref={editDialogRef}
        className="service-dialog text-xs text-[var(--text)]"
        style={{
          width: "min(520px, calc(100vw - 32px))",
          maxHeight: "90vh",
          padding: "24px",
          overflowY: "auto",
        }}
        onCancel={closeEditModal}
        aria-labelledby="grade-modal-title"
      >
        <header className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div className="min-w-0">
            <p className="mb-1 font-mono text-[11px] tracking-wider text-[var(--muted)]">
              {modal.kind === "edit" ? `BẢN GHI ĐIỂM · ${modal.entry.studentId}` : "NHẬP ĐIỂM HỌC PHẦN"}
            </p>
            <h2 id="grade-modal-title" className="text-base font-semibold leading-snug">
              {modal.kind === "edit"
                ? `Sửa điểm · ${modal.entry.studentName}`
                : "Nhập hoặc cập nhật điểm môn học"}
            </h2>
          </div>
          <button
            type="button"
            onClick={closeEditModal}
            aria-label="Đóng"
            className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </header>

        <form onSubmit={handleSubmitForm} className="space-y-4">
          {modal.kind === "create" ? (
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--muted)]">Mã số sinh viên (MSSV)</span>
              <input
                type="text"
                required
                maxLength={100}
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="VD: 23IT003"
                className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none"
              />
            </label>
          ) : modal.kind === "edit" ? (
            <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-xs">
              <span className="text-[var(--muted)]">Sinh viên: </span>
              <span className="font-medium text-[var(--text)]">{modal.entry.studentName}</span>{" "}
              <span className="font-mono text-[var(--muted)]">({modal.entry.studentId})</span>
            </div>
          ) : null}

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Tên môn học</span>
            <input
              type="text"
              required
              maxLength={200}
              list="vku-grade-subjects"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Chọn hoặc nhập tên học phần..."
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none"
            />
            <datalist id="vku-grade-subjects">
              {subjectList.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--muted)]">Điểm hệ 10 (0 – 10)</span>
              <input
                type="number"
                required
                min={0}
                max={10}
                step={0.1}
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder="VD: 8.5"
                className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs tabular-nums text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--muted)]">Số tín chỉ (1 – 15)</span>
              <input
                type="number"
                required
                min={1}
                max={15}
                step={1}
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs tabular-nums text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </label>
          </div>

          {preview && (
            <div className="flex items-center justify-between rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
              <span className="text-[var(--muted)]">Quy đổi dự kiến</span>
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <span className="text-[var(--text)]">
                  Điểm chữ: <strong>{preview.letter}</strong> · Hệ 4:{" "}
                  <strong>{preview.gpa4.toFixed(1)}</strong>
                </span>
                <Badge variant={preview.passed ? "primary" : "danger"} size="sm">
                  {preview.passed ? "Đạt" : "Không đạt"}
                </Badge>
              </div>
            </div>
          )}

          {modal.kind === "create" && (
            <p className="text-[11px] text-[var(--muted)]">
              Nếu sinh viên đã có điểm của môn học này, hệ thống sẽ tự động cập nhật bản ghi hiện có và tính lại GPA.
            </p>
          )}

          {formError && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-[var(--danger)]">
              <TriangleAlert className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
              <span>{formError}</span>
            </p>
          )}

          <footer className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={closeEditModal}
              disabled={saving}
              className="min-h-9 rounded-md border border-[var(--border)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-4 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)] disabled:opacity-60 cursor-pointer"
            >
              {saving ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              <span>{saving ? "Đang lưu..." : "Lưu điểm"}</span>
            </button>
          </footer>
        </form>
      </dialog>

      {/* Delete Confirmation Dialog */}
      <dialog
        ref={deleteDialogRef}
        className="service-dialog text-xs text-[var(--text)]"
        style={{
          width: "min(440px, calc(100vw - 32px))",
          padding: "24px",
        }}
        onCancel={() => !deleting && setDeleteTarget(null)}
        aria-labelledby="delete-grade-title"
      >
        <header className="mb-3 flex items-start justify-between gap-3">
          <h2 id="delete-grade-title" className="text-sm font-semibold text-[var(--danger)]">
            Xác nhận xóa bản ghi điểm
          </h2>
          <button
            type="button"
            onClick={() => !deleting && setDeleteTarget(null)}
            aria-label="Đóng"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </header>

        {deleteTarget && (
          <p className="mb-4 leading-relaxed text-[var(--muted)]">
            Bạn có chắc muốn xóa điểm môn{" "}
            <span className="font-medium text-[var(--text)]">{deleteTarget.subject}</span> (
            <span className="font-mono tabular-nums text-[var(--text)]">
              {deleteTarget.score.toFixed(1)}
            </span>
            ) của sinh viên{" "}
            <span className="font-medium text-[var(--text)]">{deleteTarget.studentName}</span> (
            <span className="font-mono text-[var(--text)]">{deleteTarget.studentId}</span>)? GPA của
            sinh viên sẽ được tính lại.
          </p>
        )}

        <footer className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            disabled={deleting}
            className="min-h-9 rounded-md border border-[var(--border)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={deleting}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--danger)] px-4 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)] hover:text-[var(--bg)] disabled:opacity-60 cursor-pointer"
          >
            {deleting ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            <span>{deleting ? "Đang xóa..." : "Xóa điểm"}</span>
          </button>
        </footer>
      </dialog>
    </>
  );
};
