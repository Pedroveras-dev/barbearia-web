"use client";

import { useEffect } from "react";

import { rememberToken } from "./my-bookings-store";

/** Opening a private booking page keeps its link in "Minhas reservas" on this device. */
export function RememberBooking({ token }: { token: string }) {
  useEffect(() => rememberToken(token), [token]);
  return null;
}
