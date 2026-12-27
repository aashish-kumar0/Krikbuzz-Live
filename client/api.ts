export const matchId = "demo";
export async function request(path: string, data?: unknown) {
  const target = path.startsWith("auth/") ? path : "matches/" + matchId + path;
  const res = await fetch("/api/" + target, {
    method: data === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  const json = await res.json();
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event("session-expired"));
    throw Error(json.error || "Request failed");
  }
  return json;
}
