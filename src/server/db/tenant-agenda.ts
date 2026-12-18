import "server-only";

import { and, asc, eq, gt, lt, sql } from "drizzle-orm";

import type { Executor } from "./client";
import { withShopRls } from "./rls";
import { agendaSettings, barberProfiles, barberServices, barberTimeOff, services } from "./schema-agenda";
import { users } from "./schema";
import { isUuid, type ShopId } from "./shop-id";

export type StoredAgendaSettings = { config: unknown; paymentPolicy: unknown };
export type BarberRow = { userId: string; displayName: string; bookable: boolean; hours: unknown; position: number; active: boolean; toleranceMinutes: number };
export type ServiceRow = { id: string; name: string; bufferMinutes: number; active: boolean; position: number };
export type OfferRow = {
  barberUserId: string;
  serviceId: string;
  serviceName: string;
  bufferMinutes: number;
  priceCents: number;
  durationMinutes: number;
  active: boolean;
};
export type TimeOffRow = { id: string; barberUserId: string; startsAt: Date; endsAt: Date };

/**
 * Agenda configuration, barbers, services, prices and days off of ONE shop
 * (tenantDb(shopId).agenda). The shop comes from the closure; ids of another
 * shop behave as missing. Every call runs under row level security.
 */
/** "Cliente ausente" waits this long after the booked time unless the barber chose otherwise (Jp, 17/12/2026). */
export const DEFAULT_TOLERANCE_MINUTES = 5;

export function agendaStore(shopId: ShopId, db: Executor) {
  const rls = <T>(work: (tx: Executor) => Promise<T>) => withShopRls(db, shopId, work);

  return {
    getSettings(): Promise<StoredAgendaSettings | null> {
      return rls(async (tx) => {
        const [row] = await tx
          .select({ config: agendaSettings.config, paymentPolicy: agendaSettings.paymentPolicy })
          .from(agendaSettings)
          .where(eq(agendaSettings.shopId, shopId));
        return row ?? null;
      });
    },

    saveSettings(config: object, paymentPolicy: object | null): Promise<void> {
      return rls(async (tx) => {
        await tx
          .insert(agendaSettings)
          .values({ shopId, config, paymentPolicy })
          .onConflictDoUpdate({ target: agendaSettings.shopId, set: { config, paymentPolicy, updatedAt: sql`now()` } });
      });
    },

    /** Barbers with their staff account state; `bookableOnly` also requires an active account. */
    listBarbers(options: { bookableOnly?: boolean } = {}): Promise<BarberRow[]> {
      return rls(async (tx) => {
        const rows = await tx
          .select({
            userId: barberProfiles.userId,
            displayName: barberProfiles.displayName,
            bookable: barberProfiles.bookable,
            hours: barberProfiles.hours,
            position: barberProfiles.position,
            active: users.active,
            toleranceMinutes: barberProfiles.toleranceMinutes,
          })
          .from(barberProfiles)
          .innerJoin(users, and(eq(users.id, barberProfiles.userId), eq(users.shopId, barberProfiles.shopId)))
          .where(eq(barberProfiles.shopId, shopId))
          .orderBy(asc(barberProfiles.position), asc(barberProfiles.displayName));
        return options.bookableOnly ? rows.filter((r) => r.bookable && r.active) : rows;
      });
    },

    async findBarber(userId: string): Promise<BarberRow | null> {
      if (!isUuid(userId)) return null;
      const rows = await this.listBarbers();
      return rows.find((r) => r.userId === userId) ?? null;
    },

    /** Creates or updates the profile of a staff member of THIS shop (composite key refuses another shop's user). */
    saveBarber(values: { userId: string; displayName: string; bookable: boolean; hours: object; position: number }): Promise<boolean> {
      if (!isUuid(values.userId)) return Promise.resolve(false);
      return rls(async (tx) => {
        const [staff] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, values.userId), eq(users.shopId, shopId)));
        if (!staff) return false;
        const set = { displayName: values.displayName, bookable: values.bookable, hours: values.hours, position: values.position, updatedAt: sql`now()` };
        await tx.insert(barberProfiles).values({ ...values, shopId }).onConflictDoUpdate({ target: barberProfiles.userId, set, where: eq(barberProfiles.shopId, shopId) });
        return true;
      });
    },

    /**
     * A queue profile for a staff member who has none yet (not bookable, no
     * hours): in a one-person shop the owner is also the barber (Jp, 17/12).
     * Never changes an existing profile.
     */
    ensureBarber(userId: string, displayName: string): Promise<boolean> {
      if (!isUuid(userId)) return Promise.resolve(false);
      return rls(async (tx) => {
        const [staff] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.shopId, shopId), eq(users.active, true)));
        if (!staff) return false;
        await tx.insert(barberProfiles).values({ userId, shopId, displayName: displayName.slice(0, 60) || "Profissional" }).onConflictDoNothing();
        return true;
      });
    },

    /** Minutes of tolerance after the booked time (default 5 without a profile). */
    async toleranceOf(userId: string): Promise<number> {
      if (!isUuid(userId)) return DEFAULT_TOLERANCE_MINUTES;
      const [row] = await rls((tx) => tx.select({ m: barberProfiles.toleranceMinutes }).from(barberProfiles).where(and(eq(barberProfiles.userId, userId), eq(barberProfiles.shopId, shopId))));
      return row?.m ?? DEFAULT_TOLERANCE_MINUTES;
    },

    /** Each barber sets their own tolerance (0 to 60 min); false without a profile. */
    async setTolerance(userId: string, minutes: number): Promise<boolean> {
      if (!isUuid(userId) || !Number.isInteger(minutes) || minutes < 0 || minutes > 60) return false;
      const rows = await rls((tx) =>
        tx.update(barberProfiles).set({ toleranceMinutes: minutes, updatedAt: sql`now()` }).where(and(eq(barberProfiles.userId, userId), eq(barberProfiles.shopId, shopId))).returning({ id: barberProfiles.userId }),
      );
      return rows.length === 1;
    },

    listServices(): Promise<ServiceRow[]> {
      return rls((tx) =>
        tx
          .select({ id: services.id, name: services.name, bufferMinutes: services.bufferMinutes, active: services.active, position: services.position })
          .from(services)
          .where(eq(services.shopId, shopId))
          .orderBy(asc(services.position), asc(services.name)),
      );
    },

    /** Insert (no id) or update of a service of this shop; null if the id is not of this shop. */
    saveService(values: { id?: string; name: string; bufferMinutes: number; active: boolean; position: number }): Promise<string | null> {
      return rls(async (tx) => {
        const set = { name: values.name, bufferMinutes: values.bufferMinutes, active: values.active, position: values.position };
        if (!values.id) {
          const [row] = await tx.insert(services).values({ ...set, shopId }).returning({ id: services.id });
          return row?.id ?? null;
        }
        if (!isUuid(values.id)) return null;
        const [row] = await tx
          .update(services)
          .set({ ...set, updatedAt: sql`now()` })
          .where(and(eq(services.shopId, shopId), eq(services.id, values.id)))
          .returning({ id: services.id });
        return row?.id ?? null;
      });
    },

    /** Offers (price and duration per barber). `activeOnly` keeps only what can be booked now. */
    listOffers(options: { barberUserId?: string; activeOnly?: boolean } = {}): Promise<OfferRow[]> {
      return rls(async (tx) => {
        const rows = await tx
          .select({
            barberUserId: barberServices.barberUserId,
            serviceId: barberServices.serviceId,
            serviceName: services.name,
            bufferMinutes: services.bufferMinutes,
            priceCents: barberServices.priceCents,
            durationMinutes: barberServices.durationMinutes,
            active: sql<boolean>`${barberServices.active} AND ${services.active}`,
          })
          .from(barberServices)
          .innerJoin(services, and(eq(services.id, barberServices.serviceId), eq(services.shopId, barberServices.shopId)))
          .where(eq(barberServices.shopId, shopId))
          .orderBy(asc(services.position), asc(services.name));
        return rows.filter((r) => (!options.barberUserId || r.barberUserId === options.barberUserId) && (!options.activeOnly || r.active));
      });
    },

    saveOffer(values: { barberUserId: string; serviceId: string; priceCents: number; durationMinutes: number; active: boolean }): Promise<boolean> {
      if (!isUuid(values.barberUserId) || !isUuid(values.serviceId)) return Promise.resolve(false);
      return rls(async (tx) => {
        const [profile] = await tx.select({ id: barberProfiles.userId }).from(barberProfiles).where(and(eq(barberProfiles.shopId, shopId), eq(barberProfiles.userId, values.barberUserId)));
        const [service] = await tx.select({ id: services.id }).from(services).where(and(eq(services.shopId, shopId), eq(services.id, values.serviceId)));
        if (!profile || !service) return false;
        const set = { priceCents: values.priceCents, durationMinutes: values.durationMinutes, active: values.active };
        await tx.insert(barberServices).values({ ...values, shopId }).onConflictDoUpdate({ target: [barberServices.barberUserId, barberServices.serviceId], set });
        return true;
      });
    },

    /** Days off overlapping [from, to) of one barber (or all barbers). */
    listTimeOff(from: Date, to: Date, barberUserId?: string): Promise<TimeOffRow[]> {
      return rls(async (tx) => {
        const rows = await tx
          .select({ id: barberTimeOff.id, barberUserId: barberTimeOff.barberUserId, startsAt: barberTimeOff.startsAt, endsAt: barberTimeOff.endsAt })
          .from(barberTimeOff)
          .where(and(eq(barberTimeOff.shopId, shopId), lt(barberTimeOff.startsAt, to), gt(barberTimeOff.endsAt, from)))
          .orderBy(asc(barberTimeOff.startsAt));
        return barberUserId ? rows.filter((r) => r.barberUserId === barberUserId) : rows;
      });
    },

    addTimeOff(values: { barberUserId: string; startsAt: Date; endsAt: Date; createdBy: string; at: Date }): Promise<string | null> {
      if (!isUuid(values.barberUserId)) return Promise.resolve(null);
      return rls(async (tx) => {
        const [profile] = await tx.select({ id: barberProfiles.userId }).from(barberProfiles).where(and(eq(barberProfiles.shopId, shopId), eq(barberProfiles.userId, values.barberUserId)));
        if (!profile) return null;
        const [row] = await tx
          .insert(barberTimeOff)
          .values({ shopId, barberUserId: values.barberUserId, startsAt: values.startsAt, endsAt: values.endsAt, createdBy: values.createdBy, createdAt: values.at })
          .returning({ id: barberTimeOff.id });
        return row?.id ?? null;
      });
    },

    removeTimeOff(id: string): Promise<boolean> {
      if (!isUuid(id)) return Promise.resolve(false);
      return rls(async (tx) => {
        const rows = await tx.delete(barberTimeOff).where(and(eq(barberTimeOff.shopId, shopId), eq(barberTimeOff.id, id))).returning({ id: barberTimeOff.id });
        return rows.length > 0;
      });
    },
  };
}
