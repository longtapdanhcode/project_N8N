"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Users,
  CalendarCheck2,
  BookOpenCheck,
  ClipboardList,
  GraduationCap,
  Files,
  Settings,
} from "lucide-react";

const tabs = [
  ["/teacher", "Tổng quan", LayoutDashboard],
  ["/teacher/students", "Sinh viên", Users],
  ["/teacher/grades", "Bảng điểm", GraduationCap],
  ["/teacher/attendance", "Điểm danh", CalendarCheck2],
  ["/teacher/projects", "Đồ án", BookOpenCheck],
  ["/teacher/submissions", "Bài tập", ClipboardList],
  ["/teacher/documents", "Tài liệu", Files],
  ["/teacher/settings", "Cài đặt", Settings],
] as const;

// Chữ cái đầu của hai từ cuối trong tên, ví dụ "ThS. Trần Quốc Huy" thành "QH".
function initials(name: string) {
  const words = name.replace(/^(GS|PGS|TS|ThS|CN)\.?\s*/gi, "").trim().split(/\s+/).filter(Boolean);
  return words.slice(-2).map((w) => w[0]).join("").toUpperCase() || "GV";
}

export function DashboardShell({
  children,
  activeTitle,
  description = "Quản lý học tập và hỗ trợ sinh viên",
}: {
  children: ReactNode;
  activeTitle: string;
  description?: string;
}) {
  const path = usePathname();
  const [error, setError] = useState("");
  const [name, setName] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (alive && data && typeof data.name === "string") setName(data.name);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="teacher-portal">
      <header className="portal-header">
        <Link className="portal-brand" href="/teacher">
          Học vụ VKU <span>Giảng viên</span>
        </Link>
        <nav className="portal-tabs" aria-label="Chức năng giảng viên">
          {tabs.map(([href, label, Icon]) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
            >
              <Icon strokeWidth={1.75} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <div className="portal-actions">
          <span className="portal-avatar" title={name || "Giảng viên"} aria-hidden>
            {initials(name)}
          </span>
          <button
            onClick={async () => {
              try {
                const res = await fetch("/api/session", { method: "DELETE" });
                if (!res.ok) throw new Error();
                // Full reload on logout on purpose: drops client state and any cached
                // portal shell (see PORTAL_3000.md), which router navigation would keep.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.assign("/");
              } catch {
                setError("Chưa đăng xuất được. Vui lòng thử lại.");
              }
            }}
          >
            Đăng xuất
          </button>
        </div>
      </header>
      <main className="portal-main">
        <div className="portal-sheet">
          <div className="portal-heading">
            <div>
              <h1>{activeTitle}</h1>
              <p>{name ? `${name} · ${description}` : description}</p>
            </div>
            <span className="portal-term">Học kỳ I · 2026–2027</span>
          </div>
          {error && (
            <p role="alert" className="service-error">
              {error}
            </p>
          )}
          {children}
        </div>
        <footer className="portal-footer">
          <span>Học vụ VKU · Cổng giảng viên</span>
          <span>Trường ĐH CNTT & TT Việt – Hàn</span>
        </footer>
      </main>
    </div>
  );
}
