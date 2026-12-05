"use client";

import React, { useState } from "react";
import "./login.css";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Tài khoản hoặc mật khẩu không chính xác.");
      }

      const cacheBuster = `?t=${Date.now()}`;
      if (data.destination && data.destination.includes("/student")) {
        const destination =
          (data.destination || "/student/index.html").replace(
            /\/index\.html.*$/,
            "/index.html"
          ) + cacheBuster;
        window.location.replace(destination);
      } else {
        const destination = (data.destination || "/teacher") + cacheBuster;
        window.location.replace(destination);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đăng nhập.");
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <header className="login__top">
        <span className="login__brand">Học vụ VKU</span>
        <span className="login__school">Trường ĐH CNTT & TT Việt – Hàn</span>
      </header>

      <main className="login__main">
        <section className="login__intro" aria-labelledby="login-intro">
          <h2 id="login-intro">Lịch học, điểm, bài tập, và một trợ lý biết quy chế.</h2>
          <p>
            Sinh viên xem lịch, điểm danh, nộp bài và hỏi đáp quy chế. Giảng viên quản lý lớp,
            chấm bài và theo dõi đồ án. Hệ thống tự mở đúng không gian theo tài khoản.
          </p>
          <ul className="login__facts">
            <li><b>Hỏi VKU</b><span>Trả lời từ quy chế đào tạo, kèm nguồn</span></li>
            <li><b>Ngoại tuyến</b><span>Lịch và điểm vẫn mở được khi mất mạng</span></li>
            <li><b>Cảnh báo sớm</b><span>Báo trước khi chạm ngưỡng cấm thi</span></li>
          </ul>
        </section>

        <form className="login__card" noValidate onSubmit={handleSubmit} aria-labelledby="login-title">
          <h1 id="login-title">Đăng nhập</h1>
          <p className="login__hint">Dùng chung cho giảng viên và sinh viên.</p>

          <label htmlFor="username">
            MSSV, tài khoản hoặc email trường
            <input
              id="username"
              type="text"
              autoComplete="username"
              required
              placeholder="Ví dụ: 23IT045"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={busy}
            />
          </label>

          <label htmlFor="password">
            Mật khẩu
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
          </label>

          {error && (
            <p className="login__error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="login__submit" disabled={busy}>
            {busy ? "Đang đăng nhập…" : "Đăng nhập"}
          </button>

          <p className="login__help">Quên mật khẩu hoặc chưa có tài khoản? Liên hệ phòng Đào tạo.</p>
        </form>
      </main>

      <footer className="login__footer">
        Đăng nhập nghĩa là bạn đồng ý tuân thủ Quy chế đào tạo và Quy định bảo mật của VKU.
      </footer>
    </div>
  );
}
