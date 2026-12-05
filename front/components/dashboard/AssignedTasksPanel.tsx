"use client";

import React, { useEffect, useRef, useState } from "react";
import type { AssignmentItem } from "@/types";
import { createAssignment, deleteAssignment, updateAssignment } from "@/lib/api";
import { Badge } from "@/components/ui/Badge";
import {
  CalendarClock,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";

interface AssignedTasksPanelProps {
  initialAssignments: AssignmentItem[];
  classList: string[];
  onNotify: (msg: string) => void;
}

function toDatetimeLocalValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 7 * 24 * 3600 * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDue(iso?: string): string {
  if (!iso) return "--";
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

type EditorState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; item: AssignmentItem };

export function AssignedTasksPanel({
  initialAssignments,
  classList,
  onNotify,
}: AssignedTasksPanelProps) {
  const [items, setItems] = useState<AssignmentItem[]>(initialAssignments);
  const [editor, setEditor] = useState<EditorState>({ kind: "closed" });
  const [deleteTarget, setDeleteTarget] = useState<AssignmentItem | null>(null);

  const [title, setTitle] = useState("");
  const [courseName, setCourseName] = useState("");
  const [classId, setClassId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [criteriaText, setCriteriaText] = useState("");
  const [allowLate, setAllowLate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editorDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [prevInitial, setPrevInitial] = useState(initialAssignments);
  if (initialAssignments !== prevInitial) {
    setPrevInitial(initialAssignments);
    setItems(initialAssignments);
  }

  useEffect(() => {
    if (editor.kind !== "closed") editorDialogRef.current?.showModal();
    else editorDialogRef.current?.close();
  }, [editor]);

  useEffect(() => {
    if (deleteTarget) deleteDialogRef.current?.showModal();
    else deleteDialogRef.current?.close();
  }, [deleteTarget]);

  const openCreate = () => {
    setError(null);
    setTitle("");
    setCourseName("");
    setClassId("");
    setDueDate(toDatetimeLocalValue());
    setDescription("");
    setCriteriaText("Đúng yêu cầu đề bài\nCấu trúc rõ ràng, sạch sẽ\nGiải thích được hướng làm");
    setAllowLate(false);
    setEditor({ kind: "create" });
  };

  const openEdit = (item: AssignmentItem) => {
    setError(null);
    setTitle(item.title);
    setCourseName(item.courseName || "");
    setClassId(item.classId || "");
    setDueDate(toDatetimeLocalValue(item.dueDate));
    setDescription(item.description || "");
    setCriteriaText((item.criteria || []).join("\n"));
    setAllowLate(Boolean(item.allowLate));
    setEditor({ kind: "edit", item });
  };

  const closeEditor = () => {
    if (saving) return;
    setEditor({ kind: "closed" });
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Vui lòng nhập tên bài tập.");
      return;
    }
    if (!dueDate) {
      setError("Vui lòng chọn thời hạn nộp bài.");
      return;
    }
    const isoDue = new Date(dueDate).toISOString();
    const criteria = criteriaText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      if (editor.kind === "create") {
        const res = await createAssignment({
          title: title.trim(),
          description: description.trim(),
          courseName: courseName.trim(),
          classId,
          criteria,
          dueDate: isoDue,
          allowLate,
        });
        setItems((prev) => [res.assignment, ...prev]);
        setEditor({ kind: "closed" });
        onNotify(`Đã giao bài tập "${res.assignment.title}".`);
      } else if (editor.kind === "edit") {
        const res = await updateAssignment(editor.item._id, {
          title: title.trim(),
          description: description.trim(),
          courseName: courseName.trim(),
          classId,
          criteria,
          dueDate: isoDue,
          allowLate,
        });
        setItems((prev) =>
          prev.map((x) => (x._id === res.assignment._id ? res.assignment : x)),
        );
        setEditor({ kind: "closed" });
        onNotify(`Đã cập nhật bài tập "${res.assignment.title}".`);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không lưu được bài tập. Vui lòng thử lại.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAssignment(deleteTarget._id);
      setItems((prev) => prev.filter((x) => x._id !== deleteTarget._id));
      onNotify(`Đã xóa bài tập "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Không xóa được bài tập.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Bài tập đã giao ({items.length})
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
            Giao đề bài, đặt thời hạn nộp và tiêu chí Rubric để AI tự động đánh giá tệp sinh viên nộp (≤ 10 MB).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-3.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)] transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Giao bài tập mới</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-md border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-5 text-center text-[var(--muted)]">
          Chưa có bài tập nào được giao. Bấm{" "}
          <span className="text-[var(--primary)]">Giao bài tập mới</span> để chỉ định đề bài và hạn nộp cho sinh viên.
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--bg)]">
          {items.map((item) => (
            <div
              key={item._id}
              className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[var(--text)]">{item.title}</span>
                  <Badge variant={item.isPastDue ? "danger" : "primary"} size="sm">
                    {item.isPastDue ? "Đã hết hạn" : "Đang mở"}
                  </Badge>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {item.classId ? `Lớp ${item.classId}` : "Tất cả lớp"}
                  </span>
                  {item.courseName ? (
                    <span className="text-[11px] text-[var(--muted)]">· {item.courseName}</span>
                  ) : null}
                </div>
                {item.description ? (
                  <p className="line-clamp-2 text-[11px] text-[var(--muted)]">{item.description}</p>
                ) : null}
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.5} />
                    Hạn nộp: <span className="text-[var(--text)]">{formatDue(item.dueDate)}</span>
                  </span>
                  <span>{item.submissionCount} bài đã nộp</span>
                  {item.criteria.length > 0 && <span>{item.criteria.length} tiêu chí AI</span>}
                  {item.allowLate && <span>Cho phép nộp trễ</span>}
                </div>
              </div>

              <div className="flex flex-shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--primary)] hover:border-[var(--primary)] cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Sửa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(item)}
                  aria-label={`Xóa bài tập ${item.title}`}
                  className="inline-flex h-8 items-center rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Assignment Dialog */}
      <dialog
        ref={editorDialogRef}
        className="service-dialog text-xs text-[var(--text)]"
        style={{
          width: "min(620px, calc(100vw - 32px))",
          maxHeight: "90vh",
          padding: "24px",
          overflowY: "auto",
        }}
        onCancel={closeEditor}
        aria-labelledby="assignment-editor-title"
      >
        <header className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div>
            <p className="mb-1 font-mono text-[11px] tracking-wider text-[var(--muted)]">
              QUẢN LÝ BÀI TẬP
            </p>
            <h3 id="assignment-editor-title" className="text-base font-semibold">
              {editor.kind === "edit" ? "Chỉnh sửa bài tập đã giao" : "Giao bài tập mới"}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeEditor}
            aria-label="Đóng"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </header>

        <form onSubmit={handleSave} className="space-y-3.5">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Tên bài tập *</span>
            <input
              type="text"
              required
              maxLength={300}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Bài tập tuần 5 - Thiết kế REST API quản lý thư viện"
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--muted)]">Môn học</span>
              <input
                type="text"
                maxLength={200}
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="VD: Kiến trúc phần mềm"
                className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--muted)]">Chỉ định lớp nhận bài</span>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none cursor-pointer"
              >
                <option value="">Tất cả lớp</option>
                {classList.map((cls) => (
                  <option key={cls} value={cls}>
                    Lớp {cls}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--muted)]">Thời hạn nộp bài *</span>
              <input
                type="datetime-local"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </label>

            <label className="inline-flex h-9 cursor-pointer items-center gap-2 text-xs text-[var(--text)]">
              <input
                type="checkbox"
                checked={allowLate}
                onChange={(e) => setAllowLate(e.target.checked)}
                className="accent-[var(--primary)]"
              />
              <span>Cho phép sinh viên nộp trễ sau hạn</span>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Mô tả / Đề bài</span>
            <textarea
              rows={3}
              maxLength={10000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Yêu cầu chi tiết, định dạng tệp cần nộp (.pdf, .docx, .txt, mã nguồn ≤ 10 MB)..."
              className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs leading-relaxed text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">
              Tiêu chí đánh giá AI (Rubric — mỗi dòng một tiêu chí)
            </span>
            <textarea
              rows={3}
              value={criteriaText}
              onChange={(e) => setCriteriaText(e.target.value)}
              placeholder="Đúng yêu cầu đề bài&#10;Trình bày rõ ràng, có ví dụ minh họa"
              className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs leading-relaxed text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          {error && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-[var(--danger)]">
              <TriangleAlert className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
              <span>{error}</span>
            </p>
          )}

          <footer className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={closeEditor}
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
              <span>
                {saving
                  ? "Đang lưu..."
                  : editor.kind === "edit"
                    ? "Lưu thay đổi"
                    : "Giao bài tập"}
              </span>
            </button>
          </footer>
        </form>
      </dialog>

      {/* Delete confirmation */}
      <dialog
        ref={deleteDialogRef}
        className="service-dialog text-xs text-[var(--text)]"
        style={{ width: "min(420px, calc(100vw - 32px))", padding: "24px" }}
        onCancel={() => !deleting && setDeleteTarget(null)}
        aria-labelledby="delete-assignment-title"
      >
        <h3 id="delete-assignment-title" className="mb-2 text-sm font-semibold text-[var(--danger)]">
          Xác nhận xóa bài tập đã giao
        </h3>
        {deleteTarget && (
          <p className="mb-4 text-[var(--muted)]">
            Xóa đề bài <span className="font-medium text-[var(--text)]">{deleteTarget.title}</span>? Các bài sinh viên đã nộp vẫn được giữ lại trong danh sách bài nộp.
          </p>
        )}
        <footer className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            disabled={deleting}
            className="min-h-9 rounded-md border border-[var(--border)] px-4 text-xs font-medium cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={deleting}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--danger)] px-4 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)] hover:text-[var(--bg)] cursor-pointer"
          >
            {deleting ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            <span>Xóa bài tập</span>
          </button>
        </footer>
      </dialog>
    </section>
  );
}
