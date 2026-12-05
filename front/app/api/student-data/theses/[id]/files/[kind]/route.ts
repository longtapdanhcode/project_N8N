import { NextRequest, NextResponse } from "next/server";
import { COOKIE, readSession } from "@/lib/session";
import { backendFetch, proxyBackend } from "@/lib/backend";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

async function ensureOwnThesis(thesisId: string, studentId: string) {
  const ownRes = await proxyBackend(
    `/theses?search=${encodeURIComponent(studentId)}&pageSize=100`,
  );
  if (!ownRes.ok) return { error: ownRes };
  const own = await ownRes.json().catch(() => null);
  const isOwner = Boolean(
    own?.data?.some(
      (t: { _id?: string; studentId?: string }) =>
        t._id === thesisId && t.studentId === studentId,
    ),
  );
  if (!isOwner) {
    return {
      error: NextResponse.json(
        { message: "Bạn không có quyền truy cập tệp của đồ án này." },
        { status: 403 },
      ),
    };
  }
  return { error: null };
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; kind: string }> },
) {
  const session = readSession(request.cookies.get(COOKIE)?.value);
  if (session?.role !== "student") {
    return NextResponse.json(
      { message: "Cần đăng nhập sinh viên." },
      { status: 401 },
    );
  }
  const { id, kind } = await context.params;
  if (kind !== "outline" && kind !== "report") {
    return NextResponse.json(
      { message: "Loại tệp không hợp lệ (chỉ nhận outline hoặc report)." },
      { status: 400 },
    );
  }

  const studentId = session.studentId || session.username;
  const check = await ensureOwnThesis(id, studentId);
  if (check.error) return check.error;

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json(
      { message: "Không đọc được tệp tải lên." },
      { status: 400 },
    );
  }
  const files = incoming.getAll("file").filter((v): v is File => v instanceof File);
  if (files.length !== 1) {
    return NextResponse.json(
      { message: "Vui lòng chọn đúng 1 tệp để nộp." },
      { status: 400 },
    );
  }
  const file = files[0];
  if (file.size === 0) {
    return NextResponse.json({ message: "Tệp đang trống." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { message: "Tệp vượt quá giới hạn tối đa 10 MB." },
      { status: 413 },
    );
  }

  const outgoing = new FormData();
  outgoing.set("file", file, file.name);
  return proxyBackend(
    `/theses/${encodeURIComponent(id)}/files/${encodeURIComponent(kind)}`,
    {
      method: "POST",
      body: outgoing,
    },
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; kind: string }> },
) {
  const session = readSession(request.cookies.get(COOKIE)?.value);
  if (session?.role !== "student") {
    return NextResponse.json(
      { message: "Cần đăng nhập sinh viên." },
      { status: 401 },
    );
  }
  const { id, kind } = await context.params;
  if (kind !== "outline" && kind !== "report") {
    return NextResponse.json(
      { message: "Loại tệp không hợp lệ." },
      { status: 400 },
    );
  }

  const studentId = session.studentId || session.username;
  const check = await ensureOwnThesis(id, studentId);
  if (check.error) return check.error;

  try {
    const response = await backendFetch(
      `/theses/${encodeURIComponent(id)}/files/${encodeURIComponent(kind)}`,
      { cache: "no-store", signal: AbortSignal.timeout(60_000) },
    );
    const buf = await response.arrayBuffer();
    const resHeaders = new Headers({
      "Content-Type":
        response.headers.get("content-type") || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    const disp = response.headers.get("content-disposition");
    if (disp) resHeaders.set("Content-Disposition", disp);
    return new Response(buf, { status: response.status, headers: resHeaders });
  } catch {
    return NextResponse.json(
      { message: "Không tải được tệp đồ án từ backend." },
      { status: 502 },
    );
  }
}
