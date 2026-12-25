import LocalScheme from "@nuxtjs/auth/lib/schemes/local";

const LOGIN_PATH = "/auth/admin/login";
const LOGOUT_PATH = "/auth/admin/logout";

/**
 * 管理画面のログイン方式。フラグ（$config.keycloakLogin）が無効のときは今までの local のまま。
 *
 * 有効のときは共通認証（Keycloak）を使う。セッションはAPIがHttpOnly Cookieで持つため、
 * 画面はトークンを扱わず、ログイン中かどうかはAPIにユーザーを問い合わせて決める。
 */
export default class AdminScheme extends LocalScheme {
  get keycloak() {
    return this.$auth.ctx.$config.keycloakLogin;
  }

  mounted() {
    return this.keycloak ? this.$auth.fetchUserOnce() : super.mounted();
  }

  // Keycloakへ画面ごと移動する。戻り先は、ログイン前に開こうとしていたページ
  login(...args) {
    if (!this.keycloak) return super.login(...args);

    const returnTo = this.$auth.$storage.getUniversal("redirect");
    this.$auth.$storage.setUniversal("redirect", null);
    const query = returnTo ? `?return_to=${encodeURIComponent(returnTo)}` : "";
    window.location.assign(LOGIN_PATH + query);
    return Promise.resolve();
  }

  async fetchUser(...args) {
    if (!this.keycloak) return super.fetchUser(...args);

    const { $axios } = this.$auth.ctx.app;
    this.$auth.$storage.setState("unavailable", false);
    try {
      const response = await $axios.$get("/api/v1/users/show", {
        skipReauthentication: true,
      });
      this.$auth.setUser(response.data);
    } catch (error) {
      this.$auth.setUser(false);
      // 401は未ログイン。それ以外はログインの状態がわからないので、ログイン画面には送らない
      this.$auth.$storage.setState(
        "unavailable",
        error?.response?.status !== 401
      );
    }
  }

  // Keycloakのログアウト画面へ移るため、fetchではなくフォームで送る
  logout(...args) {
    if (!this.keycloak) return super.logout(...args);

    const form = document.createElement("form");
    form.method = "POST";
    form.action = LOGOUT_PATH;
    document.body.appendChild(form);
    form.submit();
    return Promise.resolve();
  }
}
