import { connection } from "next/server";
import React, { Suspense } from "react";
import { getAttendanceRecords, getClassList } from "@/lib/api";
import { AttendanceStatus } from "@/types";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { TableLoadingSkeleton } from "@/components/table";
import { AttendanceTableClient } from "./AttendanceTableClient";

export const instant = false;

interface PageProps {
  searchParams: Promise<{
    page?: string;
    search?: string;
    classId?: string;
    status?: AttendanceStatus | "ALL";
    sort?: string;
    order?: "asc" | "desc";
  }>;
}

async function AttendanceDataContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    page?: string;
    search?: string;
    classId?: string;
    status?: AttendanceStatus | "ALL";
    sort?: string;
    order?: "asc" | "desc";
  }>;
}) {
  const searchParams = await searchParamsPromise;
  const page = Math.max(1, Number(searchParams.page) || 1);
  const search = searchParams.search || "";
  const classId = searchParams.classId || "";
  const status = searchParams.status || "ALL";
  const sortBy = searchParams.sort || "";
  const sortOrder = searchParams.order || "asc";

  const [attendanceResult, classList] = await Promise.all([
    getAttendanceRecords({
      page,
      pageSize: 20,
      search,
      classId,
      status,
      sortBy,
      sortOrder,
    }),
    getClassList(),
  ]);

  const summary = attendanceResult.summary ?? {
    totalStudents: attendanceResult.total,
    normalCount: 0,
    warningCount: 0,
    prohibitedCount: 0,
    totalAbsences: 0,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[var(--muted)]">
          Chọn lớp để điểm danh buổi học và theo dõi số lượt vắng của từng sinh viên theo Điều 14 (≥ 15% cảnh báo, &gt; 20% cấm thi).
        </p>
        <p className="font-mono tabular-nums text-[var(--muted)]">
          {classId ? (
            <>
              Lớp <span className="text-[var(--primary)]">{classId}</span>
              {" · "}
            </>
          ) : null}
          <span className="text-[var(--danger)]">{summary.prohibitedCount} cấm thi</span>
          {" · "}
          <span className="text-[var(--warning)]">{summary.warningCount} cảnh báo</span>
          {" · "}
          Tổng <span className="text-[var(--text)]">{summary.totalStudents}</span> SV
        </p>
      </div>

      <AttendanceTableClient
        initialData={attendanceResult.data}
        total={attendanceResult.total}
        page={attendanceResult.page}
        pageSize={attendanceResult.pageSize}
        totalPages={attendanceResult.totalPages}
        classList={classList}
        selectedClassId={classId}
        summary={summary}
      />
    </div>
  );
}

export default async function AttendancePage(props: PageProps) {
  await connection();

  return (
    <DashboardShell activeTitle="Điểm danh">
      <Suspense fallback={<TableLoadingSkeleton rows={12} cols={6} />}>
        <AttendanceDataContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </DashboardShell>
  );
}
