'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Student, DashboardKPIs } from '@/types';
import {
  getTopAttendanceViolators,
  askAcademicAI,
  RateLimitError,
  scanAcademicWarnings,
  type AcademicWarningScanResponse,
} from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { AlertTriangle, ArrowRight, CheckCircle2, Send } from 'lucide-react';

interface OverviewContentProps {
  kpis: DashboardKPIs;
}

export const OverviewContent: React.FC<OverviewContentProps> = ({ kpis }) => {
  const [topViolators, setTopViolators] = useState<Student[]>([]);
  const [violatorsLoading, setViolatorsLoading] = useState(true);

  // Scan academic warnings state
  const [isScanning, setIsScanning] = useState(false);
  const [scanLimit, setScanLimit] = useState(0);
  const [scanResult, setScanResult] = useState<AcademicWarningScanResponse | null>(null);
  const [scanError, setScanError] = useState('');

  // AI assistant state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<{
    answer: string;
    confidence_score: number;
    citations: string[];
    requires_human_escalation: boolean;
    suggested_actions?: string[];
    dispatched_to_n8n?: boolean;
  } | null>(null);
  // Hội thoại hiện tại: backend dùng vài câu gần nhất làm ngữ cảnh cho câu hỏi tiếp theo.
  const [conversationId, setConversationId] = useState<string>();
  const [askedQuestions, setAskedQuestions] = useState<string[]>([]);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    getTopAttendanceViolators(5)
      .then(setTopViolators)
      .finally(() => setViolatorsLoading(false));
  }, []);

  const handleScanWarnings = async () => {
    if (isScanning) return;
    setIsScanning(true);
    setScanError('');
    try {
      const result = await scanAcademicWarnings(scanLimit);
      setScanResult(result);
      const violationsCount = result.total_violations ?? result.violations?.length ?? 0;
      const dispatched = result.dispatched_count ?? 0;
      showToast(
        `Phát hiện ${violationsCount} sinh viên cần cảnh báo; đã chuyển ${dispatched} bản ghi sang n8n.`,
        'success',
      );
    } catch (error: unknown) {
      setScanError(error instanceof Error ? error.message : 'Không quét được cảnh báo.');
      console.error('Lỗi khi quét cảnh báo học vụ:', error);
      showToast('Không quét được cảnh báo học vụ. Vui lòng thử lại.', 'error');
    } finally {
      setIsScanning(false);
    }
  };

  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuestion.trim()) return;
    setAiLoading(true);
    setAiResponse(null);
    try {
      const question = aiQuestion.trim();
      const res = await askAcademicAI(question, conversationId);
      setAiResponse(res);
      if (res.conversationId) {
        setConversationId(res.conversationId);
        setAskedQuestions((prev) =>
          res.conversationId === conversationId ? [...prev, question] : [question],
        );
      }
    } catch (error) {
      showToast(
        error instanceof RateLimitError ? error.message : 'Trợ lý chưa trả lời được. Vui lòng thử lại.',
        'error',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const panel = 'rounded-2xl bg-[var(--surface)]';
  const panelHead = 'flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-3';
  const textLink =
    'inline-flex items-center gap-1 rounded-full text-sm font-semibold text-[var(--primary)] hover:text-[var(--primary-hover)] cursor-pointer';
  const plannedDispatch = scanResult ? Math.min(scanLimit, scanResult.total_violations) : 0;

  const kpiCells: {
    label: string;
    value: number;
    note: string;
    tone?: 'warning' | 'danger';
  }[] = [
    { label: 'Tổng sinh viên', value: kpis.totalStudents, note: `${kpis.activeStudents} đang học` },
    {
      label: 'Cảnh báo điểm danh',
      value: kpis.attendanceWarningCount,
      note: 'Vắng từ 15% số tiết',
      tone: 'warning',
    },
    {
      label: 'Cấm thi',
      value: kpis.examProhibitedCount,
      note: 'Vắng trên 20% số tiết (Điều 14)',
      tone: 'danger',
    },
    {
      label: 'Đồ án tốt nghiệp',
      value: kpis.totalTheses,
      note: `${Math.round(kpis.completedMilestonesRate)}% mốc đã hoàn thành`,
    },
  ];

  const suggestions = [
    'Sinh viên vắng bao nhiêu phần trăm thì bị cấm thi?',
    'Đồ án tốt nghiệp gồm những mốc nào?',
    'Thời hạn đăng ký học phần học kỳ này?',
  ];

  return (
    <>
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-6 right-6 z-50 flex max-w-sm items-start gap-3 rounded-2xl border bg-[var(--surface)] px-4 py-3 text-sm ${
            toast.type === 'error'
              ? 'border-[var(--danger-border)] text-[var(--danger)]'
              : 'border-[var(--border)] text-[var(--text)]'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="mt-px h-4 w-4 shrink-0" strokeWidth={1.75} />
          ) : (
            <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-[var(--primary)]" strokeWidth={1.75} />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <div className="space-y-5 text-sm">
        {/* Số liệu học kỳ: mỗi ô có nhãn chữ, không chỉ dựa vào màu. */}
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpiCells.map((cell) => (
            <div
              key={cell.label}
              className={`rounded-2xl p-5 ${
                cell.tone === 'warning'
                  ? 'attendance-warning-card bg-[var(--warning-soft)]'
                  : cell.tone === 'danger'
                    ? 'bg-[var(--danger-soft)]'
                    : 'bg-[var(--surface)]'
              }`}
            >
              <dt
                className={`font-semibold ${
                  cell.tone === 'warning'
                    ? 'text-[var(--warning)]'
                    : cell.tone === 'danger'
                      ? 'text-[var(--danger)]'
                      : 'text-[var(--muted)]'
                }`}
              >
                {cell.label}
              </dt>
              <dd
                className={`mt-1 text-4xl font-extrabold tracking-tight tabular-nums ${
                  cell.tone === 'warning'
                    ? 'text-[var(--warning)]'
                    : cell.tone === 'danger'
                      ? 'text-[var(--danger)]'
                      : 'text-[var(--text)]'
                }`}
              >
                {cell.value}
              </dd>
              <dd className="mt-1 text-xs text-[var(--muted)]">{cell.note}</dd>
            </div>
          ))}
        </dl>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Trợ lý học vụ: khối lớn nhất, nền xanh như hướng D. */}
          <section
            className="flex min-h-[460px] flex-col rounded-3xl bg-[var(--green-2)] p-6 text-[var(--on-green)] lg:col-span-7"
            aria-labelledby="assistant-title"
          >
            <h2 id="assistant-title" className="text-3xl font-extrabold leading-tight tracking-tight">
              Hỏi gì về quy chế cũng được
            </h2>
            <p className="mt-2 max-w-[52ch] text-[15px] text-[var(--on-green-2)]">
              Trợ lý trả lời từ kho tài liệu quy chế, kèm nguồn và độ tin cậy. Câu nào chưa chắc sẽ được đánh dấu để cán bộ xác minh.
            </p>

            <div className="mt-5 flex-1 space-y-3 overflow-y-auto" aria-live="polite">
              {askedQuestions.length > 0 && (
                <div className="space-y-2">
                  {askedQuestions.slice(-4).map((q, i) => (
                    <p
                      key={i}
                      className="ml-auto w-fit max-w-[80%] rounded-[18px_18px_4px_18px] bg-[var(--green)] px-4 py-2.5 font-medium"
                    >
                      {q}
                    </p>
                  ))}
                </div>
              )}

              {aiLoading && (
                <div
                  className="max-w-[88%] space-y-2 rounded-[18px_18px_18px_4px] bg-[var(--sheet)] p-4"
                  role="status"
                  aria-label="Trợ lý đang trả lời"
                >
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              )}

              {aiResponse && (
                <div className="max-w-[92%] space-y-3 rounded-[18px_18px_18px_4px] bg-[var(--sheet)] p-4 text-[var(--text)]">
                  <p className="whitespace-pre-wrap leading-relaxed">{aiResponse.answer}</p>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`rounded-full px-2.5 py-1 font-semibold ${
                        aiResponse.requires_human_escalation
                          ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                          : 'bg-[var(--primary-soft)] text-[var(--primary)]'
                      }`}
                    >
                      Độ tin cậy <span className="tabular-nums">{Math.round(aiResponse.confidence_score * 100)}%</span>
                    </span>
                    {aiResponse.requires_human_escalation && (
                      <span className="rounded-full bg-[var(--danger-soft)] px-2.5 py-1 font-semibold text-[var(--danger)]">
                        Cần cán bộ xác minh
                      </span>
                    )}
                    <span className="rounded-full bg-[var(--raised)] px-2.5 py-1 text-[var(--muted)]">
                      {aiResponse.dispatched_to_n8n ? 'Qua luồng n8n' : 'Trả lời dự phòng (không qua n8n)'}
                    </span>
                  </div>

                  {aiResponse.citations.length > 0 && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {aiResponse.citations.map((c) => (
                        <span key={c} className="rounded-full bg-[var(--raised)] px-2.5 py-1 font-medium">
                          {c}
                        </span>
                      ))}
                    </div>
                  )}

                  {aiResponse.suggested_actions && aiResponse.suggested_actions.length > 0 && (
                    <div>
                      <p className="mb-1 text-xs font-semibold">Gợi ý xử lý</p>
                      <ul className="list-disc space-y-1 pl-5 text-xs">
                        {aiResponse.suggested_actions.map((action, i) => (
                          <li key={i}>{action}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => {
                        setAiResponse(null);
                        setAiQuestion('');
                      }}
                      className={textLink}
                    >
                      Hỏi tiếp
                    </button>
                    {conversationId && (
                      <button
                        onClick={() => {
                          setAiResponse(null);
                          setAiQuestion('');
                          setConversationId(undefined);
                          setAskedQuestions([]);
                        }}
                        className="cursor-pointer text-sm font-medium text-[var(--muted)] hover:text-[var(--primary)]"
                      >
                        Hội thoại mới
                      </button>
                    )}
                  </div>
                </div>
              )}

              {!aiResponse && !aiLoading && askedQuestions.length > 0 && (
                <button
                  onClick={() => {
                    setConversationId(undefined);
                    setAskedQuestions([]);
                  }}
                  className="cursor-pointer text-sm font-semibold text-[var(--on-green-2)] underline-offset-4 hover:text-[var(--on-green)] hover:underline"
                >
                  Trợ lý nhớ {Math.min(askedQuestions.length, 4)} câu gần nhất. Bắt đầu hội thoại mới
                </button>
              )}
            </div>

            {!aiResponse && !aiLoading && (
              <div className="mt-4 flex flex-wrap gap-2" aria-label="Câu hỏi gợi ý">
                {suggestions.map((q) => (
                  <button
                    key={q}
                    onClick={() => setAiQuestion(q)}
                    className="min-h-9 cursor-pointer rounded-full border border-[var(--green-3)] px-3.5 text-left text-[13px] text-[var(--on-green)] hover:bg-[var(--green-3)]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={handleAskAI}
              className="mt-4 flex items-center gap-2 rounded-full bg-[var(--sheet)] py-1.5 pl-5 pr-1.5"
            >
              <label htmlFor="assistant-question" className="sr-only">
                Câu hỏi cho trợ lý
              </label>
              <input
                id="assistant-question"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Hỏi về quy chế, điểm danh, đồ án…"
                className="min-h-11 flex-1 !border-0 !bg-transparent text-[15px] text-[var(--text)] outline-none"
                disabled={aiLoading}
              />
              <button
                type="submit"
                disabled={!aiQuestion.trim() || aiLoading}
                aria-label="Gửi câu hỏi"
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[var(--peach)] px-5 font-bold text-[var(--peach-ink)] hover:bg-[var(--peach-hover)] disabled:cursor-default disabled:opacity-60"
              >
                <Send className="h-4 w-4" strokeWidth={2} aria-hidden />
                {aiLoading ? 'Đang trả lời…' : 'Gửi'}
              </button>
            </form>
          </section>

          <section className={`${panel} lg:col-span-5`} aria-labelledby="violators-title">
            <div className={panelHead}>
              <div>
                <h2 id="violators-title" className="text-lg font-extrabold tracking-tight text-[var(--text)]">
                  Vắng nhiều nhất
                </h2>
                <p className="mt-0.5 text-[var(--muted)]">5 sinh viên có tỷ lệ vắng cao nhất</p>
              </div>
              <Link href="/teacher/attendance?status=PROHIBITED" className={textLink}>
                Danh sách cấm thi <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </Link>
            </div>

            <ul className="space-y-2 px-3 pb-3">
              {violatorsLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <li key={i} className="flex items-center justify-between rounded-xl bg-[var(--sheet)] px-3 py-3">
                    <div>
                      <Skeleton className="mb-1 h-3.5 w-28" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                    <Skeleton className="h-6 w-16" />
                  </li>
                ))
              ) : topViolators.length > 0 ? (
                topViolators.map((s) => {
                  const pct = Math.round((1 - s.attendanceRate) * 100);
                  return (
                    <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--sheet)] px-3 py-3">
                      <div className="min-w-0">
                        <span className="block truncate font-semibold text-[var(--text)]">{s.fullName}</span>
                        <span className="font-mono text-xs text-[var(--muted)]">
                          {s.studentId} · {s.classId}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <Badge
                          variant={s.examProhibited ? 'danger' : s.attendanceWarning ? 'warning' : 'neutral'}
                          size="sm"
                        >
                          <span className="tabular-nums">{pct}%</span>
                          {s.examProhibited ? 'cấm thi' : 'vắng'}
                        </Badge>
                        <Link
                          href={`/teacher/students?search=${encodeURIComponent(s.studentId)}`}
                          className={textLink}
                          aria-label={`Xem hồ sơ ${s.fullName}`}
                        >
                          Hồ sơ
                        </Link>
                      </div>
                    </li>
                  );
                })
              ) : (
                <li className="rounded-xl bg-[var(--sheet)] px-4 py-6 text-center text-[var(--muted)]">
                  Chưa có sinh viên nào vắng quá ngưỡng.
                </li>
              )}
            </ul>
          </section>
        </div>

        <section className={panel} aria-labelledby="scan-title">
          <div className={panelHead}>
            <div>
              <h2 id="scan-title" className="text-lg font-extrabold tracking-tight text-[var(--text)]">
                Quét cảnh báo học vụ
              </h2>
              <p className="mt-0.5 max-w-[70ch] text-[var(--muted)]">
                Tìm sinh viên có GPA dưới 2.0, vắng từ 20% hoặc nợ từ 8 tín chỉ. Có thể gửi thông báo qua n8n.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs font-medium text-[var(--muted)]">
                Gửi thông báo
                <select
                  value={scanLimit}
                  disabled={isScanning}
                  onChange={(e) => setScanLimit(Number(e.target.value))}
                  className="min-h-10 rounded-md border px-3 text-sm"
                >
                  <option value={0}>Chỉ quét, chưa gửi</option>
                  <option value={1}>Tối đa 1 sinh viên</option>
                  <option value={5}>Tối đa 5 sinh viên</option>
                  <option value={20}>Tối đa 20 sinh viên</option>
                </select>
              </label>
              <Button type="button" isLoading={isScanning} onClick={handleScanWarnings}>
                {isScanning ? 'Đang quét…' : 'Quét cảnh báo'}
              </Button>
            </div>
          </div>

          <div className="px-5 pb-5">
            {scanError && (
              <p className="mb-3 text-[var(--danger)]" role="alert">
                {scanError}
              </p>
            )}
            {isScanning ? (
              <div className="space-y-2" role="status" aria-label="Đang quét cảnh báo">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            ) : scanResult ? (
              <>
                <p role="status" className="text-[var(--text)]">
                  <span className="tabular-nums font-semibold">{scanResult.total_violations}</span> sinh viên cần
                  cảnh báo,{' '}
                  {plannedDispatch === 0 ? (
                    'chỉ quét, chưa gửi thông báo.'
                  ) : (
                    <>
                      đã gửi{' '}
                      <span className="tabular-nums font-semibold">
                        {scanResult.dispatched_count}/{plannedDispatch}
                      </span>{' '}
                      thông báo tới n8n.
                    </>
                  )}
                </p>
                {scanResult.dispatched_count < plannedDispatch && (
                  <p className="mt-2 text-[var(--danger)]" role="alert">
                    Một số thông báo chưa gửi được. Kiểm tra kết nối n8n trước khi gửi lại.
                  </p>
                )}
                {!scanResult.violations.length ? (
                  <p className="mt-2 text-[var(--muted)]">Không có sinh viên nào cần cảnh báo trong lần quét này.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-[var(--border)]">
                          <th className="py-2 pr-4">MSSV</th>
                          <th className="py-2 pr-4">Họ tên</th>
                          <th className="py-2 pr-4 text-right">GPA</th>
                          <th className="py-2 pr-4 text-right">Vắng</th>
                          <th className="py-2">Mức cảnh báo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scanResult.violations.map((s) => (
                          <tr key={s.student_id} className="border-b border-[var(--border)] last:border-0">
                            <td className="py-2.5 pr-4 font-mono text-[var(--muted)]">{s.student_id}</td>
                            <td className="py-2.5 pr-4 text-[var(--text)]">{s.full_name}</td>
                            <td className="py-2.5 pr-4 text-right tabular-nums">{s.gpa.toFixed(2)}</td>
                            <td className="py-2.5 pr-4 text-right tabular-nums">{s.absent_rate}%</td>
                            <td className="py-2.5">{s.warning_tier.replace('TIER_', 'Mức ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <p className="rounded-xl bg-[var(--sheet)] px-4 py-3 text-[var(--muted)]">
                Chưa quét trong phiên này. Bấm Quét cảnh báo để xem danh sách.
              </p>
            )}
          </div>
        </section>
      </div>
    </>
  );
};
