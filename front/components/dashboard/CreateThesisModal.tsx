"use client";

import React, { useEffect, useRef, useState } from "react";
import type { Thesis } from "@/types";
import { createThesis } from "@/lib/api";
import {
  LoaderCircle,
  Plus,
  Save,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";

interface CreateThesisModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (thesis: Thesis) => void;
}

const COURSE_SUGGESTIONS = [
  "Đồ án cơ sở 1",
  "Đồ án cơ sở 2",
  "Đồ án cơ sở 3",
  "Đồ án cơ sở 4",
  "Đồ án chuyên ngành",
  "Khóa luận tốt nghiệp",
];

function offsetDate(days: number): string {
  return new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
}

interface MilestoneDraft {
  id: string;
  title: string;
  deadline: string;
}

function defaultMilestones(): MilestoneDraft[] {
  return [
    { id: "m1", title: "Đăng ký đề tài & Nộp đề cương", deadline: offsetDate(14) },
    { id: "m2", title: "Phân tích thiết kế & Triển khai", deadline: offsetDate(45) },
    { id: "m3", title: "Nộp báo cáo hoàn chỉnh & Bảo vệ", deadline: offsetDate(75) },
  ];
}

export function CreateThesisModal({
  open,
  onClose,
  onCreated,
}: CreateThesisModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [studentId, setStudentId] = useState("");
  const [courseName, setCourseName] = useState("Đồ án chuyên ngành");
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [description, setDescription] = useState("");
  const [milestones, setMilestones] = useState<MilestoneDraft[]>(defaultMilestones);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setError(null);
    setStudentId("");
    setCourseName("Đồ án chuyên ngành");
    setTitle("");
    setDepartment("");
    setDescription("");
    setMilestones(defaultMilestones());
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [open]);

  const handleAddMilestone = () => {
    if (milestones.length >= 12) return;
    setMilestones((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        title: `Mốc ${prev.length + 1}`,
        deadline: offsetDate(30 * (prev.length + 1)),
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!studentId.trim()) {
      setError("Vui lòng nhập MSSV sinh viên.");
      return;
    }
    if (!courseName.trim()) {
      setError("Vui lòng nhập tên học phần / môn đồ án.");
      return;
    }

    const validMilestones = milestones
      .map((m) => ({
        title: m.title.trim(),
        deadline: m.deadline ? new Date(`${m.deadline}T23:59:00`).toISOString() : "",
      }))
      .filter((m) => m.title && m.deadline);

    setSaving(true);
    try {
      const res = await createThesis({
        studentId: studentId.trim(),
        courseName: courseName.trim(),
        title: title.trim() || undefined,
        department: department.trim() || undefined,
        description: description.trim() || undefined,
        milestones: validMilestones.length ? validMilestones : undefined,
      });
      onCreated(res.thesis);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không tạo được đồ án. Vui lòng kiểm tra lại MSSV.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="service-dialog text-xs text-[var(--text)]"
      style={{
        width: "min(660px, calc(100vw - 32px))",
        maxHeight: "90vh",
        padding: "24px",
        overflowY: "auto",
      }}
      onCancel={() => !saving && onClose()}
      aria-labelledby="create-thesis-title"
    >
      <header className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <p className="mb-1 font-mono text-[11px] tracking-wider text-[var(--muted)]">
            GIAO ĐỒ ÁN CHO SINH VIÊN
          </p>
          <h2 id="create-thesis-title" className="text-base font-semibold">
            Tạo đồ án mới
          </h2>
        </div>
        <button
          type="button"
          onClick={() => !saving && onClose()}
          aria-label="Đóng"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </header>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">MSSV sinh viên *</span>
            <input
              type="text"
              required
              maxLength={100}
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="VD: 23IT003"
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Tên học phần / môn đồ án *</span>
            <input
              type="text"
              required
              maxLength={200}
              list="vku-thesis-courses"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="VD: Đồ án cơ sở 2"
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
            <datalist id="vku-thesis-courses">
              {COURSE_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--muted)]">
            Tên đề tài (tùy chọn — để trống để sinh viên tự điền)
          </span>
          <input
            type="text"
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Để trống nếu muốn sinh viên tự đăng ký tên đề tài..."
            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Khoa / Bộ môn (tùy chọn)</span>
            <input
              type="text"
              maxLength={200}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Tự lấy theo hồ sơ sinh viên nếu để trống"
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>
          <div className="flex items-end text-[11px] text-[var(--muted)]">
            Sinh viên sẽ thấy học phần này ở tab Đồ án để điền tên đề tài, nộp tệp đề cương và tệp báo cáo (≤ 10 MB).
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--muted)]">Yêu cầu / Ghi chú cho sinh viên</span>
          <textarea
            rows={2}
            maxLength={5000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Hướng dẫn chọn đề tài, cấu trúc đề cương và yêu cầu báo cáo..."
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
          />
        </label>

        <section className="space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Các mốc tiến độ (Milestones)</span>
            <button
              type="button"
              onClick={handleAddMilestone}
              disabled={milestones.length >= 12}
              className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] text-[var(--primary)] hover:border-[var(--primary)] cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-3 w-3" strokeWidth={1.5} />
              <span>Thêm mốc</span>
            </button>
          </div>
          <div className="space-y-2">
            {milestones.map((m, idx) => (
              <div key={m.id} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <span className="w-7 font-mono text-[11px] text-[var(--muted)]">
                  M{idx + 1}
                </span>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={m.title}
                  onChange={(e) =>
                    setMilestones((prev) =>
                      prev.map((item) =>
                        item.id === m.id ? { ...item, title: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Tên mốc..."
                  className="h-8 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                />
                <input
                  type="date"
                  required
                  value={m.deadline}
                  onChange={(e) =>
                    setMilestones((prev) =>
                      prev.map((item) =>
                        item.id === m.id ? { ...item, deadline: e.target.value } : item,
                      ),
                    )
                  }
                  className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                />
                {milestones.length > 1 && (
                  <button
                    type="button"
                    aria-label="Xóa mốc"
                    onClick={() =>
                      setMilestones((prev) => prev.filter((item) => item.id !== m.id))
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {error && (
          <p role="alert" className="flex items-center gap-1.5 text-xs text-[var(--danger)]">
            <TriangleAlert className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
            <span>{error}</span>
          </p>
        )}

        <footer className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-9 rounded-md border border-[var(--border)] px-4 text-xs font-medium cursor-pointer"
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
            <span>{saving ? "Đang tạo..." : "Tạo đồ án"}</span>
          </button>
        </footer>
      </form>
    </dialog>
  );
}
