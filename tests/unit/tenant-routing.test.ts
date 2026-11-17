import { describe, expect, it } from "vitest";

import { decideRoute } from "@/server/tenant/routing";

const ROOT = "barbearia.test";
const route = (rawHost: string | null, pathname = "/") => decideRoute({ rawHost, pathname, rootDomain: ROOT });

describe("decideRoute", () => {
  it("routes the platform host without rewrite", () => {
    expect(route("barbearia.test")).toEqual({ action: "platform" });
    expect(route("www.barbearia.test:443", "/sobre")).toEqual({ action: "platform" });
  });

  it("rewrites A and B to their own internal segment, alternating", () => {
    for (const name of ["a", "b", "a"]) {
      expect(route(`${name}.barbearia.test`, "/cortes")).toEqual({
        action: "tenant",
        host: `${name}.barbearia.test`,
        slug: name,
        rewritePath: `/${name}.barbearia.test/cortes`,
      });
    }
    expect(route("a.barbearia.test")).toMatchObject({ rewritePath: "/a.barbearia.test" });
  });

  it("answers 400 without a Host header", () => {
    expect(route(null)).toEqual({ action: "reject", status: 400 });
  });

  it.each(["a.barbearia.test.evil.tld", "evil.tld", "a.barbearia.test.", "api.barbearia.test", "127.0.0.1"])(
    "answers 404 for unknown/invalid host %s",
    (host) => {
      expect(route(host)).toEqual({ action: "reject", status: 404 });
    },
  );

  describe("internal rewrite segment is not reachable from outside", () => {
    it.each([
      ["barbearia.test", "/b.barbearia.test"],
      ["barbearia.test", "/b.barbearia.test/cortes"],
      ["barbearia.test", "/B.BARBEARIA.TEST"],
      ["barbearia.test", "/b%2Ebarbearia%2Etest"],
      ["barbearia.test", "/barbearia.test"],
      ["a.barbearia.test", "/b.barbearia.test"],
      ["a.barbearia.test", "/a.barbearia.test"],
      ["barbearia.test", "/%E0%A4%A"], // undecodable
    ])("host %s path %s → 404", (host, pathname) => {
      expect(route(host, pathname)).toEqual({ action: "reject", status: 404 });
    });

    it("still allows ordinary platform paths with dots (e.g. robots.txt)", () => {
      expect(route("barbearia.test", "/robots.txt")).toEqual({ action: "platform" });
    });
  });
});
