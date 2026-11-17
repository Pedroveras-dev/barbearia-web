import { request } from "node:http";

import { E2E_PORT } from "./global-setup";

export type HttpResult = { status: number; headers: Record<string, string | string[] | undefined>; body: string };

/** Raw HTTP so the Host header can be set freely (fetch forbids overriding it). */
export function get(path: string, headers: Record<string, string>): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "localhost", port: E2E_PORT, path, method: "GET", headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}
