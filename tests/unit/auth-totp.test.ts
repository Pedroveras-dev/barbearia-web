import { describe, expect, it } from "vitest";

import { base32Decode, base32Encode, hotp, matchTotp, newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUri, stepAt } from "@/server/auth/totp";

// RFC 4226 appendix D and RFC 6238 appendix B (SHA-1, 8 digits) test vectors.
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");

describe("TOTP (RFC 6238)", () => {
  it("HOTP matches the RFC 4226 vectors", () => {
    expect([0, 1, 2, 3, 9].map((c) => hotp(RFC_SECRET, c))).toEqual(["755224", "287082", "359152", "969429", "520489"]);
  });

  it("TOTP matches the RFC 6238 vectors (8 digits, SHA-1)", () => {
    const at = (seconds: number) => hotp(RFC_SECRET, stepAt(new Date(seconds * 1000)), 8);
    expect([59, 1111111109, 1234567890, 2000000000].map(at)).toEqual(["94287082", "07081804", "89005924", "69279037"]);
  });

  it("base32 round trip, as authenticator apps read it", () => {
    expect(base32Encode(RFC_SECRET)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq")).toEqual(RFC_SECRET);
    expect(base32Decode("not base32!")).toBeNull();
    expect(base32Decode(newTotpSecret())).toHaveLength(20);
  });

  it("accepts the current step and one step of drift, nothing further", () => {
    const secret = base32Encode(RFC_SECRET);
    const now = new Date(1_234_567_890_000);
    const code = (offset: number) => hotp(RFC_SECRET, stepAt(now) + offset);
    expect(matchTotp(secret, code(0), now)).toBe(stepAt(now));
    expect(matchTotp(secret, code(-1), now)).toBe(stepAt(now) - 1);
    expect(matchTotp(secret, code(1), now)).toBe(stepAt(now) + 1);
    expect(matchTotp(secret, code(2), now)).toBeNull();
    expect(matchTotp(secret, code(-2), now)).toBeNull();
    expect(matchTotp(secret, "12345", now)).toBeNull();
    expect(matchTotp(secret, "abcdef", now)).toBeNull();
  });

  it("otpauth URI carries issuer, account and parameters", () => {
    const uri = otpauthUri({ secret: "ABC", issuer: "Barbearia Web", account: "a dono" });
    expect(uri).toBe("otpauth://totp/Barbearia%20Web%3Aa%20dono?secret=ABC&issuer=Barbearia+Web&algorithm=SHA1&digits=6&period=30");
  });

  it("recovery codes: 10 distinct, normalized however they are typed", () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(normalizeRecoveryCode(` ${code.toUpperCase().replace("-", " ")} `)).toBe(code);
    expect(normalizeRecoveryCode("abc")).toBeNull();
  });
});
