import { get, send, type HttpResult } from "./http";

/**
 * Panel forms posted the way a browser without JavaScript does (T10): the
 * hidden fields of the chosen form (React's action reference included), the
 * given fields and, optionally, a file — as multipart/form-data.
 */
export function formsOf(html: string): string[] {
  return html.match(/<form[\s\S]*?<\/form>/g) ?? [];
}

export function hiddenFields(form: string): [string, string][] {
  const fields: [string, string][] = [];
  for (const tag of form.match(/<input[^>]*type="hidden"[^>]*>/g) ?? []) {
    const name = /name="([^"]*)"/.exec(tag)?.[1];
    const value = /value="([^"]*)"/.exec(tag)?.[1] ?? "";
    if (name) fields.push([decode(name), decode(value)]);
  }
  return fields;
}

export type PanelPost = {
  host: string;
  /** Page whose form is posted (also the POST path, as the browser does). */
  page: string;
  cookie: string;
  /** Picks the form: e.g. it must contain `value="publicar"`. */
  match: (form: string) => boolean;
  fields?: Record<string, string>;
  file?: { field: string; name: string; type: string; bytes: Buffer };
  origin?: string | null;
  /** Hidden fields taken from this HTML instead of fetching `page` with `cookie` (forms of another person). */
  formHtml?: string;
  /** Override hidden values (e.g. a stale revision). */
  override?: Record<string, string>;
};

export async function postPanelForm(input: PanelPost): Promise<HttpResult> {
  const html = input.formHtml ?? (await get(input.page, { host: input.host, cookie: input.cookie })).body;
  const form = formsOf(html).find(input.match);
  if (!form) throw new Error(`form not found on ${input.page}`);
  const data = new FormData();
  for (const [name, value] of hiddenFields(form)) data.append(name, input.override?.[name] ?? value);
  for (const [name, value] of Object.entries(input.fields ?? {})) data.set(name, value);
  if (input.file) data.set(input.file.field, new Blob([new Uint8Array(input.file.bytes)], { type: input.file.type }), input.file.name);

  const encoded = new Request("http://form.invalid/", { method: "POST", body: data });
  const headers: Record<string, string> = { host: input.host, cookie: input.cookie, "content-type": encoded.headers.get("content-type") ?? "" };
  const origin = input.origin === undefined ? `http://${input.host}` : input.origin;
  if (origin) headers.origin = origin;
  return send("POST", input.page, headers, Buffer.from(await encoded.arrayBuffer()));
}

/** Raw bytes of a GET (images), with the response content type. */
export async function getBytes(path: string, headers: Record<string, string>): Promise<{ status: number; type: string | undefined; length: number }> {
  const { request } = await import("node:http");
  const { E2E_PORT } = await import("./global-setup");
  return new Promise((resolve, reject) => {
    const req = request({ host: "localhost", port: E2E_PORT, path, method: "GET", headers }, (res) => {
      let length = 0;
      res.on("data", (chunk: Buffer) => (length += chunk.length));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, type: res.headers["content-type"], length }));
    });
    req.on("error", reject);
    req.end();
  });
}

function decode(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
