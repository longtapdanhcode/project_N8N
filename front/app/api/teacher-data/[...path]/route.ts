import { NextRequest, NextResponse } from "next/server";
import { COOKIE, readSession } from "@/lib/session";
import { backendFetch, proxyBackend } from "@/lib/backend";
import { limiter, RULES, tooManyRequests, waitText } from "@/lib/rate-limit";

// Teacher browser calls go through here so the backend never has to be public.
const allowedRead = [
  /^students$/,
  /^students\/(classes|top-violators|kpis)$/,
  /^students\/[^/]+$/,
  /^dashboard\/kpis$/,
  /^attendance\/(records|history|class-roster)$/,
  /^attendance\/student\/[^/]+$/,
  /^theses$/,
  /^theses\/[^/]+\/files\/(outline|report)$/,
  /^courses$/,
  /^class-sections$/,
  /^documents$/,
  /^grades$/,
  /^grades\/subjects$/,
  /^assignments$/,
  /^submissions\/[^/]+\/file$/,
];
const allowedWrite: Record<string, RegExp[]> = {
  POST: [
    /^documents\/ingest-(text|file)$/,
    /^academic-warning\/scan$/,
    /^grades$/,
    /^attendance\/class-session$/,
    /^assignments$/,
    /^theses$/,
    /^theses\/[^/]+\/files\/(outline|report)\/evaluate$/,
  ],
  PATCH: [
    /^theses\/[^/]+$/,
    /^theses\/[^/]+\/milestones\/[^/]+$/,
    /^submissions\/[^/]+\/review$/,
    /^grades\/[^/]+$/,
    /^assignments\/[^/]+$/,
  ],
  DELETE: [/^grades\/[^/]+$/, /^assignments\/[^/]+$/, /^theses\/[^/]+$/],
};

async function handle(request: NextRequest) {
  const session = readSession(request.cookies.get(COOKIE)?.value);
  if (session?.role !== "teacher")
    return NextResponse.json(
      { message: "Cần đăng nhập giảng viên." },
      { status: 401 },
    );
  const subPath = request.nextUrl.pathname.replace(
    /^\/api\/teacher-data\/?/,
    "",
  );
  const rules =
    request.method === "GET" ? allowedRead : allowedWrite[request.method];
  if (!rules?.some((rule) => rule.test(subPath)))
    return NextResponse.json(
      { message: "Không tìm thấy API giảng viên." },
      { status: 404 },
    );
  if (subPath.startsWith("documents/ingest-")) {
    const wait = limiter.consume(`ingest:${session.username}`, RULES.ingestUser);
    if (wait)
      return tooManyRequests(
        wait,
        `Đã nạp nhiều tài liệu trong một giờ. Vui lòng thử lại sau ${waitText(wait)}.`,
      );
  }
  if (
    request.method === "GET" &&
    (/^submissions\/[^/]+\/file$/.test(subPath) ||
      /^theses\/[^/]+\/files\/(outline|report)$/.test(subPath))
  ) {
    try {
      const response = await backendFetch(`/${subPath}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      });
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
        { message: "Không tải được tệp đính kèm từ backend." },
        { status: 502 },
      );
    }
  }
  const headers = new Headers();
  let body: BodyInit | undefined;
  if (request.method === "PATCH" && /^submissions\/[^/]+\/review$/.test(subPath)) {
    // Gắn tên giảng viên từ phiên đã xác thực thay vì tin dữ liệu từ trình duyệt.
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return NextResponse.json(
        { message: "Dữ liệu chấm điểm không hợp lệ." },
        { status: 400 },
      );
    }
    headers.set("Content-Type", "application/json");
    body = JSON.stringify({
      ...(payload as Record<string, unknown>),
      reviewerName: session.name || session.username,
    });
  } else if (request.method === "POST" && subPath === "assignments") {
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return NextResponse.json(
        { message: "Dữ liệu bài tập không hợp lệ." },
        { status: 400 },
      );
    }
    headers.set("Content-Type", "application/json");
    body = JSON.stringify({
      ...(payload as Record<string, unknown>),
      createdBy: session.name || session.username,
    });
  } else if (request.method === "POST" && subPath === "theses") {
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return NextResponse.json(
        { message: "Dữ liệu tạo đồ án không hợp lệ." },
        { status: 400 },
      );
    }
    const raw = payload as Record<string, unknown>;
    headers.set("Content-Type", "application/json");
    body = JSON.stringify({
      ...raw,
      advisorId: session.username,
      advisorName:
        typeof raw.advisorName === "string" && raw.advisorName.trim()
          ? raw.advisorName.trim()
          : session.name || session.username,
    });
  } else if (request.method !== "GET" && request.method !== "DELETE") {
    // Forward the raw body so multipart uploads keep their boundary.
    const contentType = request.headers.get("content-type");
    if (contentType) headers.set("Content-Type", contentType);
    body = await request.arrayBuffer();
  }
  return proxyBackend(`/${subPath}${request.nextUrl.search}`, {
    method: request.method,
    headers,
    ...(body === undefined ? {} : { body }),
  });
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
