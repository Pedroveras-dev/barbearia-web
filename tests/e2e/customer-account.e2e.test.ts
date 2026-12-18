import { describe, expect, it } from "vitest";

import { setCookieHeader, submitForm } from "./forms";
import { get, send } from "./http";

const A = "a.barbearia.test";
const B = "b.barbearia.test";

function customerCookie(header: string): string | undefined {
  return /(__Host-bw_cliente=[A-Za-z0-9_-]{43})/.exec(header)?.[1];
}

describe("customer account over HTTP (Jp, 17/12/2026: phone and password)", () => {
  it("creates the account with its own host-only cookie; the cookie means nothing on another shop", async () => {
    const res = await submitForm({ host: A, page: "/cliente/criar-conta", fields: { nome: "Cliente HTTP", telefone: "(85) 97777-1234", senha: "navalha-afiada", confirmacao: "navalha-afiada" } });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/reservar");
    const header = setCookieHeader(res);
    const cookie = customerCookie(header);
    expect(cookie).toBeDefined();
    expect(header).toMatch(/__Host-bw_cliente=[^\n]*HttpOnly/i);
    expect(header).toMatch(/__Host-bw_cliente=[^\n]*Secure/i);
    expect(header).toMatch(/__Host-bw_cliente=[^\n]*SameSite=lax/i);
    expect(header).not.toMatch(/Domain=/i);
    // Not a staff session: the panel still asks for the staff sign-in.
    expect(header).not.toMatch(/bw_session=/);

    const mine = await get("/minhas-reservas", { host: A, cookie: cookie ?? "" });
    expect(mine.status).toBe(200);
    expect(mine.body).toMatch(/Olá, (<!-- -->)?Cliente HTTP/);
    expect(mine.headers["cache-control"]).toMatch(/private|no-store/);
    expect((await get("/painel", { host: A, cookie: cookie ?? "" })).status).toBe(303);

    // The same cookie on shop B: no session there.
    const onB = await get("/minhas-reservas", { host: B, cookie: cookie ?? "" });
    expect(onB.body).not.toContain("Cliente HTTP");
  });

  it("wrong password and unknown phone: same message, no cookie", async () => {
    for (const telefone of ["(85) 97777-1234", "(85) 96666-0000"]) {
      const res = await submitForm({ host: A, page: "/cliente/entrar", fields: { telefone, senha: "senha-errada-aqui" } });
      expect(res.status).toBe(200);
      expect(res.body).toContain("Telefone ou senha incorretos.");
      expect(customerCookie(setCookieHeader(res))).toBeUndefined();
    }
  });

  it("booking pages ask for the account; logging out needs the same origin", async () => {
    const booking = await get("/reservar", { host: A });
    expect(booking.body).toMatch(/cliente\/entrar\?volta=\/reservar/);
    const forged = await send("POST", "/cliente/sair", { host: A });
    expect(forged.status).toBe(403);
    const out = await send("POST", "/cliente/sair", { host: A, origin: `http://${A}` });
    expect(out.status).toBe(303);
    expect(out.headers.location).toBe("/cliente/entrar?saiu=1");
  });
});
