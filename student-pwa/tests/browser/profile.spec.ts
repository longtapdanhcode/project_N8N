import { expect, test, type Page } from "@playwright/test";

const portal = process.env.VITE_PORTAL === "true";
const realBuild = process.env.VITE_USE_MOCK === "false";

const hasNoHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const width of [375, 1280]) {
  test.describe(`student profile at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test.describe("standalone", () => {
      test.use({ serviceWorkers: "block" });

      test("waits for a saved MSSV before loading grades", async ({ page }) => {
        test.skip(!realBuild || portal, "Requires the real standalone PWA build.");
        const requests: string[] = [];
        await page.route("**/api/students/**", async (route) => {
          requests.push(new URL(route.request().url()).pathname);
          await route.fulfill({ json: { grades: [] } });
        });

        await page.goto("/#grades");
        await expect(page.getByText(/Nhập MSSV ở Hồ sơ/)).toBeVisible();
        expect(requests).toEqual([]);
        expect(await hasNoHorizontalOverflow(page)).toBe(true);

        await page.getByText("Thông tin sinh viên", { exact: true }).click();
        const studentId = page.getByLabel("MSSV", { exact: true });
        await expect(studentId).toHaveValue("");
        await studentId.fill("23IT876");
        await page.getByRole("button", { name: "Lưu thông tin" }).click();
        await expect(page.getByText("Chưa có điểm trong học kỳ này.")).toBeVisible();
        expect(requests).toEqual(["/api/students/23IT876"]);
        expect(await hasNoHorizontalOverflow(page)).toBe(true);
      });
    });

    test("keeps the signed-in identity over stale profile data, including offline reload", async ({
      page,
      context,
    }) => {
      test.skip(!realBuild || !portal, "Requires the real portal PWA build.");
      await page.addInitScript(() => {
        localStorage.setItem("vku-profile", JSON.stringify({
          studentId: "23IT999",
          email: "other@example.invalid",
        }));
      });
      await page.route("**/api/session", (route) => route.fulfill({
        json: {
          session: { role: "student", username: "user", studentId: "23IT876", expires: Date.now() + 60000 },
        },
      }));
      await page.route("**/api/attendance/history?*", (route) => route.fulfill({ json: { data: [] } }));
      await page.route("**/api/class-sections", (route) => route.fulfill({ json: [] }));

      await page.goto("/#attendance");
      await expect(page.getByText(/MSSV.*23IT876/)).toBeVisible();
      await page.getByText("Thông tin sinh viên", { exact: true }).click();
      const studentId = page.getByLabel("MSSV", { exact: true });
      await expect(studentId).toHaveValue("23IT876");
      await expect(studentId).not.toBeEditable();
      await expect(page.getByLabel("Email sinh viên")).toHaveValue("");
      expect(await hasNoHorizontalOverflow(page)).toBe(true);

      await page.evaluate(() => navigator.serviceWorker.ready);
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      await context.setOffline(true);
      await page.reload();
      await expect(page.getByText(/MSSV.*23IT876/)).toBeVisible();
      await expect(page.getByText(/Bạn đang ngoại tuyến/)).toBeVisible();
      expect(await hasNoHorizontalOverflow(page)).toBe(true);
    });
  });
}
