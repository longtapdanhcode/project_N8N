import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalSession } from "../../src/lib/api";

const session: PortalSession = {
  role: "student",
  username: "legacy-login",
  studentId: "23IT876",
  name: "Sinh viên kiểm thử",
  expires: 1,
};
const storage = (value: string | null = null) => ({ getItem: () => value });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_USE_MOCK", "false");
});
afterEach(() => vi.unstubAllEnvs());

describe("student profile identity", () => {
  it.each([null, "{", "{}", '{"studentId":" "}'])(
    "keeps the real MSSV blank without a usable saved profile (%s)",
    async (value) => {
      const { loadProfile } = await import("../../src/lib/profile");
      expect(loadProfile(storage(value))).toEqual({
        studentId: "",
        email: "",
        semester: "2026-2027-1",
      });
    },
  );

  it("uses saved standalone identity", async () => {
    const { loadProfile } = await import("../../src/lib/profile");
    const saved = { studentId: "23IT999", email: "test@example.invalid", semester: "2026-2027-2" };
    expect(loadProfile(storage(JSON.stringify(saved)))).toEqual(saved);
  });

  it("prefers the session and ignores another student's saved profile", async () => {
    const { loadProfile } = await import("../../src/lib/profile");
    const saved = { studentId: "23IT999", email: "other@example.invalid", semester: "2026-2027-2" };
    expect(loadProfile(storage(JSON.stringify(saved)), session)).toEqual({
      studentId: "23IT876",
      email: "",
      semester: "2026-2027-1",
    });
  });

  it("preserves saved details for the same account and supports older sessions", async () => {
    const { loadProfile } = await import("../../src/lib/profile");
    const saved = { studentId: "23IT876", email: "test@example.invalid", semester: "2026-2027-2" };
    expect(loadProfile(storage(JSON.stringify(saved)), session)).toEqual(saved);
    expect(loadProfile(storage("{"), { ...session, studentId: undefined }).studentId).toBe("legacy-login");
  });

  it("supplies the sample MSSV only with mock enabled", async () => {
    vi.stubEnv("VITE_USE_MOCK", "true");
    const { loadProfile } = await import("../../src/lib/profile");
    expect(loadProfile(storage()).studentId).toBe("23IT112");
    expect(loadProfile(storage(), session).studentId).toBe("23IT876");
  });
});
