"use client";

import { useEffect, useRef, useState } from "react";
import type { Thesis, MilestoneStatus } from "@/types";
import {
  updateThesisMilestone,
  refreshThesis,
  updateThesisDetails,
  evaluateThesisFile,
} from "@/lib/api";
import { DEFENSE_STATUS } from "@/lib/thesis-status";
import { Badge } from "@/components/ui/Badge";
import {
  Download,
  FileText,
  LoaderCircle,
  Pencil,
  RefreshCw,
  Save,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";

const ICON = { className: "h-4 w-4 flex-shrink-0", strokeWidth: 1.5 } as const;

interface ThesisDetailModalProps {
  thesis: Thesis | null;
  onClose: () => void;
  onThesisUpdated?: (thesis: Thesis) => void;
}
export function ThesisDetailModal({
  thesis,
  onClose,
  onThesisUpdated,
}: ThesisDetailModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState(thesis);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingMeta, setEditingMeta] = useState(false);
  const [courseDraft, setCourseDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [evaluatingKind, setEvaluatingKind] = useState<"" | "outline" | "report">("");
  const [openAiReviews, setOpenAiReviews] = useState<Record<string, boolean>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  // Reset local state when a different thesis is opened (adjust state during render).
  const [prevThesis, setPrevThesis] = useState(thesis);
  if (thesis !== prevThesis) {
    setPrevThesis(thesis);
    setCurrent(thesis);
    setError("");
    setNotice("");
    setEditingMeta(false);
    setOpenAiReviews({});
    setCourseDraft(thesis?.courseName || "");
    setTitleDraft(thesis?.title || "");
    const initialDrafts: Record<string, string> = {};
    for (const m of thesis?.milestones || []) {
      initialDrafts[m._id] = m.teacherFeedback || "";
    }
    setFeedbackDrafts(initialDrafts);
  }
  // The effect only drives the native <dialog>, an external DOM API.
  useEffect(() => {
    if (thesis) dialog.current?.showModal();
    else dialog.current?.close();
  }, [thesis]);
  const reload = async () => {
    if (!current) return;
    const updated = await refreshThesis(current);
    setCurrent(updated);
    const nextDrafts: Record<string, string> = {};
    for (const m of updated.milestones || []) {
      nextDrafts[m._id] = m.teacherFeedback || "";
    }
    setFeedbackDrafts(nextDrafts);
    onThesisUpdated?.(updated);
  };
  const updateMilestone = async (
    milestoneId: string,
    status: MilestoneStatus,
    teacherFeedback?: string,
  ) => {
    if (!current) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const noteToSave =
        teacherFeedback !== undefined
          ? teacherFeedback
          : (feedbackDrafts[milestoneId] ?? "");
      if (
        !(await updateThesisMilestone(
          current._id,
          milestoneId,
          status,
          noteToSave,
        ))
      )
        throw new Error("Chưa cập nhật được mốc.");
      await reload();
      setNotice("Đã lưu trạng thái và nhận xét của giảng viên.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được mốc.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return;
    if (!courseDraft.trim()) {
      setError("Vui lòng nhập tên học phần / môn đồ án.");
      return;
    }
    if (!titleDraft.trim()) {
      setError("Vui lòng nhập tên đề tài.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await updateThesisDetails(current._id, {
        courseName: courseDraft.trim(),
        title: titleDraft.trim(),
      });
      setCurrent(res.thesis);
      onThesisUpdated?.(res.thesis);
      setEditingMeta(false);
      setNotice("Đã cập nhật tên học phần và đề tài.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa cập nhật được thông tin đồ án.");
    } finally {
      setBusy(false);
    }
  };

  const handleEvaluateFile = async (kind: "outline" | "report") => {
    if (!current) return;
    setEvaluatingKind(kind);
    setError("");
    setNotice("");
    try {
      const res = await evaluateThesisFile(current._id, kind);
      setCurrent(res.thesis);
      onThesisUpdated?.(res.thesis);
      setOpenAiReviews((prev) => ({ ...prev, [kind]: true }));
      setNotice(
        kind === "outline"
          ? "AI đã đọc và đánh giá chi tiết tệp đề cương."
          : "AI đã đọc và đánh giá chi tiết tệp báo cáo.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "AI chưa đánh giá được nội dung tệp.",
      );
    } finally {
      setEvaluatingKind("");
    }
  };

  const defense = current
    ? (DEFENSE_STATUS[current.defenseStatus ?? "NOT_ELIGIBLE"] ?? DEFENSE_STATUS.NOT_ELIGIBLE)
    : null;

  return (
    <dialog
      ref={dialog}
      className="service-dialog text-xs text-[var(--text)]"
      style={{
        width: "min(720px, calc(100vw - 32px))",
        maxHeight: "90vh",
        padding: "24px",
        overflowY: "auto",
      }}
      onCancel={onClose}
      onClose={onClose}
      aria-labelledby="thesis-title"
      aria-busy={busy}
    >
      {current && defense && (
        <>
          <header className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div className="min-w-0">
              <p className="mb-1 font-mono text-[11px] tracking-wider text-[var(--muted)]">
                {current.courseName ? `${current.courseName} · ` : "ĐỒ ÁN · "}
                {current.studentId}
              </p>
              <h2 id="thesis-title" className="text-base font-semibold leading-snug">
                {current.title}
              </h2>
            </div>
            <div className="flex flex-shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCourseDraft(current.courseName || "");
                  setTitleDraft(current.title || "");
                  setEditingMeta((v) => !v);
                }}
                className="inline-flex h-9 items-center gap-1 rounded-md border border-[var(--border)] px-2.5 text-xs text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Sửa môn / đề tài</span>
              </button>
              <button
                onClick={onClose}
                aria-label="Đóng"
                className="inline-flex h-9 w-9 flex-shrink-0 cursor-pointer items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
              >
                <X {...ICON} />
              </button>
            </div>
          </header>

          {editingMeta && (
            <form
              onSubmit={handleSaveMeta}
              className="mb-4 space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg)] p-3.5"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--muted)]">Tên học phần / môn đồ án *</span>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={courseDraft}
                    onChange={(e) => setCourseDraft(e.target.value)}
                    placeholder="VD: Đồ án cơ sở 2"
                    className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--muted)]">Tên đề tài *</span>
                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMeta(false)}
                  className="h-8 rounded-md border border-[var(--border)] px-3 text-xs cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-3 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)] cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Lưu</span>
                </button>
              </div>
            </form>
          )}

          <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
            <div>
              <dt className="text-[11px] text-[var(--muted)]">Sinh viên</dt>
              <dd className="mt-0.5 font-medium">
                {current.studentName || <span className="text-[var(--muted)]">Chưa có tên</span>}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--muted)]">Giảng viên hướng dẫn</dt>
              <dd className="mt-0.5 font-medium">
                {current.advisorName || <span className="text-[var(--muted)]">Chưa phân công</span>}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--muted)]">Tiến độ</dt>
              <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold tabular-nums text-[var(--primary)]">
                  {current.progressPercent}%
                </span>
                <Badge variant={defense.variant} size="sm">
                  {defense.label}
                </Badge>
              </dd>
            </div>
          </dl>

          {/* Tệp đề cương & báo cáo sinh viên đã nộp + Nhận xét AI chi tiết */}
          <section className="mb-4 border-t border-[var(--border)] pt-4">
            <h3 className="mb-2.5 text-xs font-semibold">
              Tài liệu sinh viên nộp &amp; Đánh giá AI theo nội dung tệp
            </h3>
            <div className="space-y-3">
              {(
                [
                  ["outline", "Đề cương đồ án", current.outlineFile],
                  ["report", "Báo cáo đồ án", current.reportFile],
                ] as const
              ).map(([kind, label, file]) => {
                const isEval = evaluatingKind === kind;
                return (
                  <div
                    key={kind}
                    className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] text-[var(--muted)]">{label}</p>
                        {file ? (
                          <p className="mt-0.5 truncate font-mono text-xs text-[var(--text)]">
                            {file.fileName}{" "}
                            <span className="text-[10px] text-[var(--muted)]">
                              ({(file.sizeBytes / 1024).toFixed(1)} KB)
                            </span>
                          </p>
                        ) : (
                          <p className="mt-0.5 text-xs text-[var(--muted)]">Chưa nộp</p>
                        )}
                      </div>
                      {file ? (
                        <div className="flex flex-shrink-0 flex-wrap items-center gap-1.5">
                          {file.aiReview && (
                            <button
                              type="button"
                              aria-expanded={Boolean(openAiReviews[kind])}
                              onClick={() =>
                                setOpenAiReviews((prev) => ({
                                  ...prev,
                                  [kind]: !prev[kind],
                                }))
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
                            >
                              <span className="tabular-nums">
                                {openAiReviews[kind]
                                  ? "Ẩn đánh giá AI"
                                  : `Xem đánh giá AI (${file.aiReview.score}/10)`}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isEval || busy}
                            onClick={() => void handleEvaluateFile(kind)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--primary)] hover:border-[var(--primary)] disabled:opacity-50 cursor-pointer"
                          >
                            {isEval ? (
                              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                            )}
                            <span>
                              {isEval
                                ? "AI đang đọc..."
                                : file.aiReview
                                  ? "AI đánh giá lại"
                                  : "AI đánh giá tệp"}
                            </span>
                          </button>
                          <a
                            href={`/api/teacher-data/theses/${encodeURIComponent(current._id)}/files/${kind}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-2.5 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)]"
                          >
                            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>Tải tệp</span>
                          </a>
                        </div>
                      ) : (
                        <FileText className="h-4 w-4 flex-shrink-0 text-[var(--muted)]" strokeWidth={1.5} />
                      )}
                    </div>

                    {file?.aiReview && openAiReviews[kind] && (
                      <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--primary)]">
                            Nhận xét AI về {label.toLowerCase()}
                          </span>
                          <span className="rounded border border-[var(--primary)] bg-[var(--primary-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--primary)]">
                            Tham khảo: {file.aiReview.score}/10
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed text-[var(--text)]">
                          {file.aiReview.summary}
                        </p>
                        {file.aiReview.strengths.length > 0 && (
                          <div>
                            <p className="text-[11px] font-medium text-[var(--primary)]">Điểm mạnh</p>
                            <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11px] text-[var(--text)]">
                              {file.aiReview.strengths.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {file.aiReview.weaknesses.length > 0 && (
                          <div>
                            <p className="text-[11px] font-medium text-[var(--warning)]">Cần chỉnh sửa</p>
                            <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11px] text-[var(--text)]">
                              {file.aiReview.weaknesses.map((w, idx) => (
                                <li key={idx}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {file.aiReview.suggestions.length > 0 && (
                          <div>
                            <p className="text-[11px] font-medium text-[var(--muted)]">Gợi ý cải thiện</p>
                            <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11px] text-[var(--muted)]">
                              {file.aiReview.suggestions.map((g, idx) => (
                                <li key={idx}>{g}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="border-t border-[var(--border)] pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-semibold">Các mốc thực hiện</h3>
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await reload();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Chưa tải được nhận xét.");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:cursor-wait disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                Tải lại dữ liệu
              </button>
            </div>

            {error && (
              <p role="alert" className="mb-3 flex items-start gap-2 text-[var(--danger)]">
                <TriangleAlert {...ICON} className={`${ICON.className} mt-px`} />
                {error}
              </p>
            )}
            {busy ? (
              <p role="status" className="mb-3 flex items-center gap-2 text-[var(--muted)]">
                <LoaderCircle {...ICON} className={`${ICON.className} animate-spin`} />
                Đang cập nhật…
              </p>
            ) : (
              notice && (
                <p role="status" className="mb-3 text-[var(--primary)]">
                  {notice}
                </p>
              )
            )}

            {!current.milestones.length ? (
              <p className="text-[var(--muted)]">Đề tài chưa có mốc thực hiện.</p>
            ) : (
              <ol className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {current.milestones.map((m, idx) => (
                  <li key={m._id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">
                          <span className="mr-2 font-mono text-[var(--muted)]">M{idx + 1}</span>
                          {m.title}
                        </p>
                        <p className="mt-0.5 pl-7 text-[11px] text-[var(--muted)]">
                          Hạn{" "}
                          <span className="tabular-nums">
                            {new Date(m.deadline).toLocaleDateString("vi-VN")}
                          </span>
                          {m.submittedAt && (
                            <>
                              {" · "}nộp{" "}
                              <span className="tabular-nums">
                                {new Date(m.submittedAt).toLocaleDateString("vi-VN")}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
                        Trạng thái
                        <select
                          disabled={busy}
                          value={m.status}
                          onChange={(e) => updateMilestone(m._id, e.target.value as MilestoneStatus)}
                          className="min-h-8 rounded-md border px-2 text-xs"
                        >
                          <option value="PENDING">Chưa duyệt</option>
                          <option value="IN_PROGRESS">Đang thực hiện</option>
                          <option value="COMPLETED">Đã duyệt hoàn thành</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-2.5 pl-7">
                      <label className="block text-[11px] text-[var(--muted)]">
                        Nhận xét của giảng viên hướng dẫn (tùy chọn)
                      </label>
                      <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-start">
                        <textarea
                          rows={2}
                          maxLength={5000}
                          disabled={busy}
                          value={feedbackDrafts[m._id] ?? m.teacherFeedback ?? ""}
                          onChange={(e) =>
                            setFeedbackDrafts((prev) => ({
                              ...prev,
                              [m._id]: e.target.value,
                            }))
                          }
                          placeholder="Ghi chú yêu cầu chỉnh sửa hoặc đánh giá cho sinh viên ở mốc này..."
                          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void updateMilestone(
                              m._id,
                              m.status,
                              feedbackDrafts[m._id] ?? m.teacherFeedback ?? "",
                            )
                          }
                          className="inline-flex h-8 flex-shrink-0 items-center gap-1 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-2.5 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg)] disabled:opacity-50 cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>Lưu nhận xét</span>
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 text-[11px] text-[var(--muted)]">
              Trạng thái duyệt và nhận xét từng mốc do giảng viên hướng dẫn quyết định; AI chỉ hỗ trợ phân tích nội dung tệp đề cương và báo cáo.
            </p>
          </section>
        </>
      )}
    </dialog>
  );
}
