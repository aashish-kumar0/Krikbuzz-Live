import { request } from "./api";
export function alerts(
  element: HTMLElement,
  notice: (s: string) => void,
  authenticated: () => boolean,
  login: () => void,
) {
  let local = false;
  const mark = (enabled: boolean) => {
    element.setAttribute("aria-pressed", String(enabled));
    element.classList.toggle("subscribed", enabled);
  };
  if ("serviceWorker" in navigator && "PushManager" in window)
    navigator.serviceWorker.ready
      .then(async (reg) => mark(!!(await reg.pushManager.getSubscription())))
      .catch(() => {});
  element.onclick = async () => {
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator))
        return notice("Notifications require HTTPS and browser support.");
      if ((await Notification.requestPermission()) !== "granted")
        return notice("Check browser notification permissions.");
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await request("/push");
      if (!publicKey || !("pushManager" in reg)) {
        local = !local;
        mark(local);
        return notice(
          local ? "Alerts on while this page stays open" : "Alerts off",
        );
      }
      if (!authenticated()) return login();
      const current = await reg.pushManager.getSubscription();
      const sub =
        current ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: publicKey,
        }));
      try {
        await request("/push", {
          subscription: sub.toJSON(),
          remove: !!current,
        });
      } catch (e) {
        if (!current) await sub.unsubscribe();
        throw e;
      }
      if (current) await current.unsubscribe();
      mark(!current);
      notice(current ? "Alerts off" : "Background wicket alerts enabled");
    } catch (e) {
      notice(e instanceof Error ? e.message : "Alerts unavailable");
    }
  };
  return async (ball: { batter: string; score: number; wickets: number }) => {
    if (local)
      await (
        await navigator.serviceWorker.ready
      ).showNotification("Wicket! " + ball.batter, {
        body: ball.score + "/" + ball.wickets,
      });
  };
}
