const ADMIN_ROLE_IDS = [1, 2]; // manager, staff

// 共通認証（Keycloak）ログインのときだけ働く。ログインの要否は、次に動く auth が見る
export default function ({ $config, $auth, route, redirect, error }) {
  if (!$config.keycloakLogin) return;

  // パスワードのアカウントを作っても管理画面には入れない
  if (route.path === "/signup") {
    redirect("/");
    return;
  }

  if ($auth.$storage.getState("unavailable")) {
    error({
      statusCode: 503,
      notice:
        "ログインの状態を確認できませんでした。しばらくしてから読み込み直してください。",
    });
    return;
  }

  // 初めて入った人は user（role_id 3）で作られる
  if (
    $auth.loggedIn &&
    route.path !== "/" &&
    !ADMIN_ROLE_IDS.includes($auth.user.role_id)
  ) {
    error({
      statusCode: 403,
      notice:
        "管理画面を使う権限がありません。managerに権限の追加を依頼してください。",
    });
  }
}
