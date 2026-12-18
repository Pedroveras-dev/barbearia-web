"use client";

import { createContext, useContext, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";

import { CONSENT_TEXT } from "../contracts";

export type Customer = { name: string; phone: string };
type Gate = { customer: Customer | null; change: () => void };

const KEY = "bw-cliente";
const CustomerContext = createContext<Gate | null>(null);

/** Name and phone given in the first step, for the booking form; null outside the gate or before it. */
export function useGateCustomer(): Gate | null {
  return useContext(CustomerContext);
}

const CHANGED = "bw-cliente-alterado";
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGED, notify);
  };
};
let memory: string | null = null; // private mode: kept for this page only
const snapshot = () => {
  try {
    return window.localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
};

function parse(raw: string | null): Customer | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<Customer> | null;
    return value && typeof value.name === "string" && typeof value.phone === "string" && value.name.trim().length >= 2 ? { name: value.name, phone: value.phone } : null;
  } catch {
    return null;
  }
}

/**
 * The customer arrives from a link (Instagram, WhatsApp): no login, only a
 * short sign-up with name and phone, then the booking itself (Jp, 17/12/2026).
 * Kept only in this browser (localStorage), never sent until "Reservar".
 * Before JavaScript runs the booking is shown as is, with its own name and
 * phone fields, so the page still works without it.
 */
export function CustomerGate({ children }: { children: ReactNode }) {
  // undefined on the server and before hydration: the page shows the booking as is (works without JavaScript).
  const raw = useSyncExternalStore(subscribe, snapshot, () => undefined);
  const [editing, setEditing] = useState(false);
  const customer = raw === undefined ? null : parse(raw);
  const state = raw === undefined ? "unknown" : editing || !customer ? "ask" : "known";

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = { name: String(data.get("nome") ?? "").trim().replace(/\s+/g, " "), phone: String(data.get("telefone") ?? "").trim() };
    memory = JSON.stringify(next);
    try {
      window.localStorage.setItem(KEY, memory);
    } catch {
      // Private mode: the in-memory copy is enough for this page.
    }
    setEditing(false);
    window.dispatchEvent(new Event(CHANGED));
  };

  const change = () => setEditing(true);

  if (state === "ask") {
    return (
      <section aria-labelledby="passo-cadastro" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 id="passo-cadastro" className="text-xl font-semibold">
            Primeiro, seus dados
          </h2>
          <p className="text-muted">Sem senha e sem cadastro longo: só para a barbearia saber quem vem.</p>
        </div>
        <form onSubmit={save} className="flex flex-col gap-5">
          <TextField label="Seu nome" name="nome" autoComplete="name" required minLength={2} maxLength={80} defaultValue={customer?.name} />
          <TextField label="Telefone com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="tel" required minLength={10} maxLength={20} defaultValue={customer?.phone} />
          <p className="text-sm text-muted">{CONSENT_TEXT}</p>
          <Button type="submit" size="lg">
            Continuar
          </Button>
        </form>
      </section>
    );
  }

  return <CustomerContext.Provider value={{ customer: state === "known" ? customer : null, change }}>{children}</CustomerContext.Provider>;
}
