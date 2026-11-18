import { request } from "node:http";

import { E2E_PORT } from "./global-setup";

export type HttpResult = { status: number; headers: Record<string, string | string[] | undefined>; body: string };

/** Raw HTTP so the Host header can be set freely (fetch forbids overriding it). */
export function get(path: string, headers: Record<string, string>): Promise<HttpResult> {
  return send("GET", path, headers);
}

export function send(method: string, path: string, headers: Record<string, string>, body?: Buffer): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "localhost", port: E2E_PORT, path, method, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (text += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}
