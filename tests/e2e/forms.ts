import { get, send, type HttpResult } from "./http";

/**
 * Submits a Server Action form the way a browser without JavaScript does:
 * the hidden fields React renders (action reference, bound state) plus the
 * visible fields, as multipart/form-data, with the given Origin and cookie.
 */
export async function submitForm(input: {
  host: string;
  page: string;
  fields: Record<string, string>;
  origin?: string | null;
  cookie?: string;
  formIndex?: number;
}): Promise<HttpResult> {
  const pageHeaders: Record<string, string> = { host: input.host };
  if (input.cookie) pageHeaders.cookie = input.cookie;
  const page = await get(input.page, pageHeaders);
  const forms = page.body.match(/<form[\s\S]*?<\/form>/g) ?? [];
  const form = forms[input.formIndex ?? 0];
  if (!form) throw new Error(`no form on ${input.page} (status ${page.status})`);

  const data = new FormData();
  for (const tag of form.match(/<input[^>]*type="hidden"[^>]*>/g) ?? []) {
    const name = /name="([^"]*)"/.exec(tag)?.[1];
    const value = /value="([^"]*)"/.exec(tag)?.[1] ?? "";
    if (name) data.append(decode(name), decode(value));
  }
  for (const [name, value] of Object.entries(input.fields)) data.set(name, value);

  const encoded = new Request("http://form.invalid/", { method: "POST", body: data });
  const headers: Record<string, string> = {
    host: input.host,
    "content-type": encoded.headers.get("content-type") ?? "",
  };
  const origin = input.origin === undefined ? `http://${input.host}` : input.origin;
  if (origin) headers.origin = origin;
  if (input.cookie) headers.cookie = input.cookie;
  return send("POST", input.page, headers, Buffer.from(await encoded.arrayBuffer()));
}

function decode(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** `name=value` of the session cookie set by a response, ready for a Cookie header. */
export function sessionCookieFrom(res: HttpResult): string | undefined {
  const raw = res.headers["set-cookie"];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const session = cookies.find((cookie) => cookie.includes("bw_session="));
  return session?.split(";")[0];
}

export function setCookieHeader(res: HttpResult): string {
  const raw = res.headers["set-cookie"];
  return (Array.isArray(raw) ? raw : raw ? [raw] : []).join("\n");
}
