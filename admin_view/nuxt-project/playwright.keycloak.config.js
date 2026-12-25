const base = require("./playwright.config");

// 共通認証（Keycloak）ログインを有効にした管理画面のE2E。
// フラグは起動時に読むため、無効のまま動かす playwright.config.js とは別に起動する。
// nuxt dev は .nuxt を共有するので、2つの設定を同時に動かさない
const PORT = Number(process.env.PLAYWRIGHT_ADMIN_KEYCLOAK_PORT || 3202);
const baseURL = `http://127.0.0.1:${PORT}`;
const [mockApi, admin] = base.webServer;

module.exports = {
  ...base,
  testDir: "./e2e-keycloak",
  use: { ...base.use, baseURL },
  webServer: [
    mockApi,
    {
      ...admin,
      command: `npm run dev -- --hostname 127.0.0.1 --port ${PORT}`,
      url: baseURL,
      env: {
        ...admin.env,
        ADMIN_OIDC_LOGIN_ENABLED: "true",
        APP_URL: baseURL,
      },
    },
  ],
};
