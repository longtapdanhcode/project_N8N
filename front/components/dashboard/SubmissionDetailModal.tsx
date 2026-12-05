"use client";

import React, { useEffect, useRef, useState } from "react";
import type { Submission, TeacherReview } from "@/types";
import { SubmissionStatusBadge } from "@/components/dashboard/SubmissionStatusBadge";
import { NO_MODEL } from "@/lib/submission-status";
import { reviewSubmission } from "@/lib/api";
import {
  Check,
  CircleCheck,
  CircleDashed,
  Download,
  Lightbulb,
  LoaderCircle,
  Paperclip,
  Save,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";

interface SubmissionDetailModalProps {
  submission: Submission | null;
  onClose: () => void;
  onReviewed?: (submissionId: string, review: TeacherReview) => void;
}

const formatDate = (isoStr?: string) => {
  if (!isoStr) return "";
  const date = new Date(isoStr);
  return Number.isNaN(date.getTime())
    ? isoStr
    : date.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
};

const ICON = { className: "h-4 w-4 flex-shrink-0", strokeWidth: 1.5 } as const;

function FeedbackList({
  title,
  icon,
  items,
}: {
  title: string;
  icon: React.ReactNode;
  items?: string[];
}) {
  if (!items?.length) return null;
  return (
    <section className="border-t border-[var(--border)] pt-4">
      <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
        {icon}
        {title}
      </h4>
      <ul className="list-disc space-y-1 pl-5 leading-relaxed text-[var(--text)]">
        {items.map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export function SubmissionDetailModal({
  submission,
  onClose,
  onReviewed,
}: SubmissionDetailModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [scoreInput, setScoreInput] = useState("");
  const [commentInput, setCommentInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Đồng bộ form khi mở bài nộp khác
  const [trackedId, setTrackedId] = useState<string | null>(null);
  const currentId = submission?._id ?? null;
  if (currentId !== trackedId) {
    setTrackedId(currentId);
    setSaveError(null);
    setSavedNotice(false);
    if (submission) {
      const initialScore =
        submission.teacherReview?.score ??
        (typeof submission.feedback?.score === "number"
          ? submission.feedback.score
          : undefined);
      setScoreInput(initialScore !== undefined ? String(initialScore) : "");
      setCommentInput(submission.teacherReview?.comment ?? "");
    } else {
      setScoreInput("");
      setCommentInput("");
    }
  }

  useEffect(() => {
    if (submission) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [submission]);

  if (!submission) return null;

  const { status, feedback, teacherReview } = submission;
  const isCompleted = status === "COMPLETED";
  const isPending = status === "PENDING" || status === "QUEUED";

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSavedNotice(false);

    const parsed = Number(scoreInput);
    if (!scoreInput.trim() || !Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
      setSaveError("Vui lòng nhập điểm hợp lệ trong khoảng từ 0 đến 10.");
      return;
    }

    setSaving(true);
    try {
      const res = await reviewSubmission(submission._id, {
        score: Math.round(parsed * 100) / 100,
        comment: commentInput.trim(),
      });
      setSavedNotice(true);
      onReviewed?.(submission._id, res.teacherReview);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Không lưu được điểm chốt. Vui lòng thử lại.",
      );
    } finally {
      setSaving(false);
    }
  };
  const meta: { label: string; value: React.ReactNode }[] = [
    {
      label: "Sinh viên",
      value: (
        <>
          {submission.studentName}{" "}
          <span className="font-mono text-[var(--muted)]">{submission.studentId}</span>
        </>
      ),
    },
    {
      label: "Môn học",
      value: submission.courseName || (
        <span className="text-[var(--muted)]">Chưa gắn môn</span>
      ),
    },
    {
      label: "Thời gian nộp",
      value: <span className="tabular-nums">{formatDate(submission.createdAt)}</span>,
    },
    {
      label: "Model AI",
      value: (
        <span className={`font-mono ${submission.model ? "" : "text-[var(--muted)]"}`}>
          {submission.model || NO_MODEL}
        </span>
      ),
    },
  ];

  return (
    <dialog
      ref={dialog}
      className="service-dialog text-xs text-[var(--text)]"
      style={{
        width: "min(760px, calc(100vw - 32px))",
        maxHeight: "90vh",
        padding: "24px",
        overflowY: "auto",
      }}
      onCancel={onClose}
      onClose={onClose}
      aria-labelledby="submission-modal-title"
    >
      <header className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="min-w-0">
          <p className="mb-1 font-mono text-[11px] tracking-wider text-[var(--muted)]">
            BÀI NỘP {submission._id}
          </p>
          <h2 id="submission-modal-title" className="text-base font-semibold leading-snug">
            {submission.assignmentTitle}
          </h2>
        </div>
        <button
          onClick={onClose}
          aria-label="Đóng"
          className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
        >
          <X {...ICON} />
        </button>
      </header>

      <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {meta.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-[11px] text-[var(--muted)]">{label}</dt>
            <dd className="mt-0.5 font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="space-y-4 border-t border-[var(--border)] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-semibold">Nhận xét AI</h3>
          <div className="flex items-center gap-3">
            <SubmissionStatusBadge status={status} />
            {isCompleted && typeof feedback?.score === "number" && (
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--primary)]">
                {feedback.score}/10
              </span>
            )}
          </div>
        </div>

        {isCompleted && feedback ? (
          <>
            {feedback.summary && (
              <p className="whitespace-pre-wrap leading-relaxed">{feedback.summary}</p>
            )}
            {submission.criteria && submission.criteria.length > 0 && (
              <section className="border-t border-[var(--border)] pt-4">
                <h4 className="mb-2 text-xs font-semibold">Tiêu chí chấm</h4>
                <ul className="flex flex-wrap gap-2">
                  {submission.criteria.map((c, idx) => (
                    <li
                      key={idx}
                      className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--muted)]"
                    >
                      {c}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <FeedbackList
              title="Điểm tốt"
              icon={<CircleCheck {...ICON} className={`${ICON.className} text-[var(--primary)]`} />}
              items={feedback.strengths}
            />
            <FeedbackList
              title="Cần cải thiện"
              icon={<CircleDashed {...ICON} className={`${ICON.className} text-[var(--muted)]`} />}
              items={feedback.weaknesses}
            />
            <FeedbackList
              title="Gợi ý"
              icon={<Lightbulb {...ICON} className={`${ICON.className} text-[var(--muted)]`} />}
              items={feedback.suggestions}
            />
            <p className="text-[11px] text-[var(--muted)]">
              Điểm và nhận xét do AI đề xuất, giảng viên cần xem lại trước khi dùng.
            </p>
          </>
        ) : isPending ? (
          <p className="flex items-center gap-2 text-[var(--muted)]" role="status">
            <LoaderCircle {...ICON} className={`${ICON.className} animate-spin`} />
            AI đang chấm bài này. Kết quả sẽ hiện khi workflow chạy xong; tải lại trang để cập nhật.
          </p>
        ) : (
          <p className="flex items-start gap-2 text-[var(--danger)]" role="alert">
            <TriangleAlert {...ICON} className={`${ICON.className} mt-px`} />
            {status === "QUEUE_FAILED"
              ? "Không đưa được bài vào hàng đợi chấm. Sinh viên có thể nộp lại."
              : "AI chưa chấm được bài này. Kiểm tra workflow n8n chấm bài rồi để sinh viên nộp lại."}
          </p>
        )}
      </section>

      <section className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold">Chấm điểm &amp; chốt kết quả (Giảng viên)</h3>
          {teacherReview ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--primary)]">
              <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
              Đã chốt: {teacherReview.score}/10
            </span>
          ) : (
            <span className="font-mono text-[11px] text-[var(--muted)]">Chưa chốt điểm</span>
          )}
        </div>

        {teacherReview && (
          <p className="text-[11px] text-[var(--muted)]">
            Cập nhật bởi <span className="text-[var(--text)]">{teacherReview.reviewerName || "Giảng viên"}</span>
            {teacherReview.reviewedAt ? (
              <>
                {" "}lúc{" "}
                <span className="font-mono tabular-nums">{formatDate(teacherReview.reviewedAt)}</span>
              </>
            ) : null}
          </p>
        )}

        <form onSubmit={handleSaveReview} className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--muted)]">Điểm chốt (thang 0 – 10)</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                required
                value={scoreInput}
                onChange={(e) => {
                  setScoreInput(e.target.value);
                  setSavedNotice(false);
                }}
                placeholder="VD: 8.5"
                className="h-9 w-32 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs tabular-nums text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </label>

            {isCompleted && typeof feedback?.score === "number" && (
              <button
                type="button"
                onClick={() => {
                  setScoreInput(String(feedback.score));
                  setSavedNotice(false);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.5} />
                <span>Dùng điểm AI ({feedback.score}/10)</span>
              </button>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--muted)]">Nhận xét giảng viên (tùy chọn)</span>
            <textarea
              rows={3}
              maxLength={5000}
              value={commentInput}
              onChange={(e) => {
                setCommentInput(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="Ghi chú lý do điều chỉnh điểm hoặc nhận xét bổ sung cho sinh viên..."
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          {saveError && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-[var(--danger)]">
              <TriangleAlert className="h-3.5 w-3.5 flex-shrink-0" strokeWidth={1.5} />
              <span>{saveError}</span>
            </p>
          )}

          {savedNotice && !saveError && (
            <p role="status" className="flex items-center gap-1.5 text-xs text-[var(--primary)]">
              <CircleCheck className="h-3.5 w-3.5 flex-shrink-0" strokeWidth={1.5} />
              <span>Đã lưu điểm chốt của giảng viên.</span>
            </p>
          )}

          <div className="flex justify-end">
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
              <span>{saving ? "Đang lưu..." : teacherReview ? "Cập nhật điểm chốt" : "Lưu điểm chốt"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="mt-4 space-y-2 border-t border-[var(--border)] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold">Nội dung bài nộp</h3>
          {submission.attachment && (
            <a
              href={`/api/teacher-data/submissions/${encodeURIComponent(submission._id)}/file`}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary)] hover:border-[var(--primary)]"
            >
              <Paperclip className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{submission.attachment.fileName}</span>
              <span className="font-mono text-[10px] text-[var(--muted)]">
                ({(submission.attachment.sizeBytes / 1024).toFixed(1)} KB)
              </span>
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            </a>
          )}
        </div>
        {submission.submittedLate && (
          <p className="text-[11px] text-[var(--warning)]">
            Lưu ý: Bài nộp này được gửi sau thời hạn quy định.
          </p>
        )}
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs leading-relaxed">
          {submission.content || "(Bài nộp không có nội dung văn bản)"}
        </pre>
      </section>

      <footer className="mt-4 flex justify-end border-t border-[var(--border)] pt-4">
        <button
          onClick={onClose}
          className="min-h-10 rounded-md border border-[var(--border)] px-4 text-xs font-medium hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
        >
          Đóng
        </button>
      </footer>
    </dialog>
  );
}
