import { useEffect, useState, type ReactNode } from "react";
import { portalSession, type PortalSession } from "../lib/api";

export function PortalGate({
  children,
}: {
  children: (session: PortalSession) => ReactNode;
}) {
  const [activeSession, setActiveSession] = useState<PortalSession | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void (async () => {
      try {
        if (!navigator.onLine) {
          // Offline UI access only; every online request still requires the server cookie.
          const saved = JSON.parse(
            sessionStorage.getItem("vku-offline-session") || "null",
          );
          if (saved?.role === "student" && saved.expires > Date.now()) {
            setActiveSession(saved);
            return;
          }
          throw new Error(
            "Kết nối mạng và đăng nhập trước khi dùng ngoại tuyến.",
          );
        }
        const { session } = await portalSession();
        if (session.role !== "student") {
          window.location.replace("/teacher");
          return;
        }
        sessionStorage.setItem("vku-offline-session", JSON.stringify(session));
        setActiveSession(session);
      } catch {
        setError(
          "Chưa xác nhận được phiên đăng nhập. Hãy kết nối mạng và đăng nhập lại.",
        );
      }
    })();
  }, []);
  return activeSession ? (
    children(activeSession)
  ) : (
    <main>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <a href="/">Về trang đăng nhập</a>
        </>
      ) : (
        <p role="status">Đang xác nhận đăng nhập…</p>
      )}
    </main>
  );
}
