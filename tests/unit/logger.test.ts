import { Writable } from "node:stream";

import { describe, expect, it } from "vitest";

import { createLogger } from "@/lib/logger";

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { lines, logger: createLogger({ level: "info", stream }) };
}

describe("central logger (Pino) — secrets never reach the output", () => {
  it.each([
    ["password", { password: "p4ss" }],
    ["senha", { senha: "p4ss" }],
    ["token", { token: "abc" }],
    ["codigo", { codigo: "abc" }],
    ["cookie header", { headers: { cookie: "bw_session=abc" } }],
    ["authorization header", { headers: { authorization: "Bearer abc" } }],
    ["nested secret", { user: { password: "p4ss", token: "abc" } }],
  ])("redacts %s", (_label, payload) => {
    const { lines, logger } = capture();
    logger.info(payload, "evento");
    expect(lines.join("")).not.toMatch(/p4ss|abc/);
    expect(lines.join("")).toContain("[redigido]");
  });

  it("keeps ordinary context and the message", () => {
    const { lines, logger } = capture();
    logger.error({ area: "fila", erro: "TimeoutError" }, "leitura indisponível");
    const entry = JSON.parse(lines[0] ?? "{}");
    expect(entry).toMatchObject({ level: 50, area: "fila", erro: "TimeoutError", msg: "leitura indisponível" });
  });
});
