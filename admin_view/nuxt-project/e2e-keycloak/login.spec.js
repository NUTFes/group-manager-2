const { expect, test } = require("@playwright/test");

const API_URL = process.env.PLAYWRIGHT_ADMIN_API_URL || "http://127.0.0.1:3201";

test.describe("共通認証（Keycloak）ログイン", () => {
  const setCurrentUser = (page, data) =>
    page.request.post(`${API_URL}/_e2e/current-user`, { data });

  // nuxt dev はビルドが終わる前から読み込み中の画面を200で返すので、アプリの画面になるまで待つ
  test.beforeAll(async ({ request }) => {
    test.setTimeout(120 * 1000);
    await expect
      .poll(async () => (await request.get("/message_templates")).text(), {
        timeout: 110 * 1000,
      })
      .toContain("window.__NUXT__");
  });

  test.beforeEach(async ({ page }) => {
    await page.request.delete(`${API_URL}/_e2e/requests`);
  });

  test("ログインすると、開こうとしていたページに戻る", async ({ page }) => {
    await setCurrentUser(page, { status: 401 });
    await page.goto("/message_templates");
    await expect(page).toHaveURL("/");
    await expect(page.getByPlaceholder("password")).toHaveCount(0);

    await page.getByRole("button", { name: "ログイン" }).click();

    await expect(page).toHaveURL("/message_templates");
    await expect(page.getByText("GM再提出依頼")).toBeVisible();
    const requests = await page.request.get(`${API_URL}/_e2e/requests`);
    expect(await requests.json()).toContainEqual({
      method: "GET",
      path: "/auth/admin/login?return_to=%2Fmessage_templates",
    });
  });

  test("以前のパスワードログインのトークンを消し、APIに送らない", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      window.localStorage.setItem("access-token", "old-token")
    );
    const apiRequest = page.waitForRequest(/\/gm-api\//);
    await page.goto("/message_templates");

    expect((await apiRequest).headers()).not.toHaveProperty("access-token");
    expect(
      await page.evaluate(() => window.localStorage.getItem("access-token"))
    ).toBeNull();
  });

  test("manager・staff以外には権限がない案内を出す", async ({ page }) => {
    await setCurrentUser(page, { role_id: 3 });
    const response = await page.goto("/message_templates");

    expect(response.status()).toBe(403);
    await expect(page.getByText("権限の追加を依頼")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "ログアウト" })
    ).toBeVisible();
  });

  test("ログインの状態がわからないときは、ログイン画面に送らない", async ({
    page,
  }) => {
    await setCurrentUser(page, { status: 503 });
    const response = await page.goto("/message_templates");

    expect(response.status()).toBe(503);
    await expect(page).toHaveURL("/message_templates");
    await expect(
      page.getByText("ログインの状態を確認できませんでした")
    ).toBeVisible();
  });

  test("ログインに失敗した理由を表示する", async ({ page }) => {
    await setCurrentUser(page, { status: 401 });
    await page.goto("/?auth_error=refused");

    await expect(page.getByRole("alert")).toContainText(
      "ログインできませんでした"
    );
  });

  test("ログアウトできなかったことを表示し、別のページに移ると消える", async ({
    page,
  }) => {
    await page.goto("/message_templates?auth_error=unavailable");
    const alert = page.getByRole("alert").filter({
      hasText: "ログアウトできませんでした",
    });
    await expect(alert).toBeVisible();

    await page.evaluate(() => window.$nuxt.$router.push("/message_templates"));
    await expect(alert).toHaveCount(0);
  });

  test("新規登録は開けない", async ({ page }) => {
    await setCurrentUser(page, { status: 401 });
    await page.goto("/signup");

    await expect(page).toHaveURL("/");
  });
});
