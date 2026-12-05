import { connection } from "next/server";
import React, { Suspense } from "react";
import { getClassList, getGradesList, getGradeSubjects } from "@/lib/api";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { TableLoadingSkeleton } from "@/components/table";
import { GradesTableClient } from "./GradesTableClient";

export const instant = false;

interface PageProps {
  searchParams: Promise<{
    page?: string;
    search?: string;
    classId?: string;
    subject?: string;
    status?: string;
    sort?: string;
    order?: "asc" | "desc";
  }>;
}

async function GradesDataContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    page?: string;
    search?: string;
    classId?: string;
    subject?: string;
    status?: string;
    sort?: string;
    order?: "asc" | "desc";
  }>;
}) {
  const searchParams = await searchParamsPromise;
  const page = Math.max(1, Number(searchParams.page) || 1);
  const search = searchParams.search || "";
  const classId = searchParams.classId || "";
  const subject = searchParams.subject || "";
  const status = searchParams.status || "";
  const sortBy = searchParams.sort || "studentId";
  const sortOrder = searchParams.order || "asc";

  const [gradesResult, classList, subjectList] = await Promise.all([
    getGradesList({
      page,
      pageSize: 20,
      search,
      classId,
      subject,
      status,
      sortBy,
      sortOrder,
    }),
    getClassList(),
    getGradeSubjects(),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[var(--muted)]">
          Quản lý, nhập và chỉnh sửa điểm học phần (thang 10). GPA thang 4.0 của sinh viên tự động tính lại khi lưu.
        </p>
        <p className="font-mono tabular-nums text-[var(--muted)]">
          Tổng <span className="text-[var(--text)]">{gradesResult.total}</span> bản ghi điểm
        </p>
      </div>

      <GradesTableClient
        initialData={gradesResult.data}
        total={gradesResult.total}
        page={gradesResult.page}
        pageSize={gradesResult.pageSize}
        totalPages={gradesResult.totalPages}
        classList={classList}
        subjectList={subjectList}
      />
    </div>
  );
}

export default async function GradesPage(props: PageProps) {
  await connection();

  return (
    <DashboardShell activeTitle="Bảng điểm">
      <Suspense fallback={<TableLoadingSkeleton rows={12} cols={7} />}>
        <GradesDataContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </DashboardShell>
  );
}
