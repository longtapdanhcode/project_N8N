import { USE_MOCK, type PortalSession, type Profile } from "./api";

const DEFAULT_SEMESTER = "2026-2027-1";
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

export function loadProfile(
  storage: Pick<Storage, "getItem">,
  session?: PortalSession,
): Profile {
  let saved: Partial<Profile> | null = null;
  try {
    saved = JSON.parse(storage.getItem("vku-profile") || "null");
  } catch {
    // Hồ sơ cũ bị lỗi vẫn có thể khôi phục MSSV từ phiên đăng nhập.
  }

  const savedId = text(saved?.studentId);
  const studentId = session
    ? text(session.studentId) || text(session.username)
    : savedId || (USE_MOCK ? "23IT112" : "");
  const useSaved = !session || (!!studentId && savedId === studentId);

  return {
    studentId,
    email: text(session?.email) || (useSaved ? text(saved?.email) : ""),
    semester: (useSaved ? text(saved?.semester) : "") || DEFAULT_SEMESTER,
  };
}
