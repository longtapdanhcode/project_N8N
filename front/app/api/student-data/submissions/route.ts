import { NextRequest, NextResponse } from "next/server";
import { COOKIE, readSession } from "@/lib/session";
import { proxyBackend } from "@/lib/backend";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export async function GET(request: NextRequest) {
  const session = readSession(request.cookies.get(COOKIE)?.value);
  if (session?.role !== "student")
    return NextResponse.json(
      { message: "Cần đăng nhập sinh viên." },
      { status: 401 },
    );
  const studentId = session.studentId || session.username;
  return proxyBackend(
    `/submissions/mine?studentId=${encodeURIComponent(studentId)}`,
    { method: "GET" },
  );
}

export async function POST(request: NextRequest) {
  const session = readSession(request.cookies.get(COOKIE)?.value);
  if (session?.role !== "student")
    return NextResponse.json(
      { message: "Cần đăng nhập sinh viên." },
      { status: 401 },
    );
  const studentId = session.studentId || session.username;
  const contentType = request.headers.get("content-type") || "";

  if (contentType.includes("multipart/form-data")) {
    let incoming: FormData;
    try {
      incoming = await request.formData();
    } catch {
      return NextResponse.json(
        { message: "Không đọc được tệp bài nộp." },
        { status: 400 },
      );
    }
    const files = incoming.getAll("file").filter((v): v is File => v instanceof File);
    if (files.length !== 1) {
      return NextResponse.json(
        { message: "Vui lòng chỉ chọn đúng 1 tệp bài tập." },
        { status: 400 },
      );
    }
    const file = files[0];
    if (file.size === 0) {
      return NextResponse.json(
        { message: "Tệp bài nộp đang trống." },
        { status: 400 },
      );
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { message: "Tệp vượt quá giới hạn tối đa 10 MB." },
        { status: 413 },
      );
    }

    const outgoing = new FormData();
    outgoing.set("file", file, file.name);
    outgoing.set("studentId", studentId);
    for (const key of ["assignmentId", "assignmentTitle", "content", "criteria"]) {
      const value = incoming.get(key);
      if (typeof value === "string" && value.trim()) {
        outgoing.set(key, value);
      }
    }

    return proxyBackend("/submissions/file", {
      method: "POST",
      body: outgoing,
    });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json(
      { message: "Dữ liệu bài nộp không hợp lệ." },
      { status: 400 },
    );
  return proxyBackend("/submissions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...body,
      studentId,
    }),
  });
}
