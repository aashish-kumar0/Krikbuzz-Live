import { get, set, del } from "idb-keyval";
export interface Ball {
  type: "ball";
  seq: number;
  innings: number;
  legal: number;
  score: number;
  wickets: number;
  wicket: boolean;
  complete: boolean;
  end: boolean;
  commentary: string;
}
type Message = {
  type: "sync" | "commentary" | "board" | "summary" | "chat";
  seq?: number;
  commentary?: string;
};
type Options = {
  match: string;
  snapshot: () => Promise<{ balls: Ball[] }>;
  status: (label: string) => void;
  update: (balls: Ball[], event?: Ball) => void;
  message: (message: Message) => void;
};
export async function follow(opts: Options) {
  const key = "innings:" + opts.match;
  let balls: Ball[] = (await get<Ball[]>(key).catch(() => undefined)) || [];
  let retries = 0;
  if (balls.length) opts.update(balls);
  const save = () => void set(key, balls).catch(() => {});
  const reconnect = () => {
    opts.status("Reconnecting");
    setTimeout(
      connect,
      Math.min(8000, 500 * 2 ** retries++) + Math.random() * 300,
    );
  };
  async function connect() {
    try {
      if (!balls.length) {
        balls = (await opts.snapshot()).balls;
        opts.update(balls);
        save();
      }
      const url = new URL("/ws", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      url.searchParams.set("matchId", opts.match);
      url.searchParams.set("since", String(balls.at(-1)?.seq ?? 0));
      const socket = new WebSocket(url);
      let synced = false,
        reset = false;
      let watchdog = setTimeout(() => socket.close(), 15000);
      socket.onmessage = ({ data }) => {
        if (reset) return;
        clearTimeout(watchdog);
        watchdog = setTimeout(() => socket.close(), 15000);
        const event = JSON.parse(data) as Ball | Message;
        if (event.type === "ball") {
          const prev = balls.at(-1);
          if (prev && event.seq <= prev.seq) return;
          if (prev && event.seq !== prev.seq + 1) {
            reset = true;
            socket.close();
            return;
          }
          if (event.innings !== prev?.innings) balls = [];
          balls.push(event);
          if (synced) {
            opts.update(balls, event);
            save();
          }
          return;
        }
        if (event.type === "sync") {
          synced = true;
          retries = 0;
          opts.status("Live");
          opts.update(balls);
          save();
        }
        if (event.type === "commentary" && event.commentary) {
          const b = balls.find((v) => v.seq === event.seq);
          if (b) {
            b.commentary = event.commentary;
            save();
          }
        }
        opts.message(event);
      };
      socket.onclose = (e) => {
        clearTimeout(watchdog);
        if (reset || e.code === 4001) {
          balls = [];
          void del(key).catch(() => {});
        }
        reconnect();
      };
    } catch {
      reconnect();
    }
  }
  await connect();
}
