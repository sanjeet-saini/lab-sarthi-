import { getPricingSlabs } from "../wallet/pricing";
import { eq, isNull, inArray } from "drizzle-orm";
import {
  auditLog,
  resellers,
  labs,
  platformSettings,
  pricingSlabs,
} from "../db/schema";
import { withPlatform, type Tx } from "../db/tenant";
import { platformActor } from "./labs";
import { PublicError } from "../http-error";
import {
  validateSellFloor,
  validateSlabs,
  type PricingSlab,
} from "@/lib/pricing";

export async function savePricing(
  userId: string,
  labId: string | null,
  input: unknown,
  trialCreditPaise?: bigint,
) {
  let slabs: PricingSlab[] | null;
  try {
    slabs = input === null && labId ? null : validateSlabs(input);
    if (!labId && slabs?.length !== 3)
      throw new Error(
        "Platform defaults must have exactly three automatic volume plans",
      );
    if (
      !labId &&
      slabs?.some(
        (slab, index) => slab.name !== ["Starter", "Growth", "Pro"][index],
      )
    )
      throw new Error(
        "Platform plan names must be Starter, Growth and Pro in that order",
      );
  } catch (error) {
    throw new PublicError((error as Error).message);
  }
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, userId, undefined, "pricing.edit");
    if (actor.platformRole === "reseller")
      throw new PublicError("Use reseller pricing", 403);
    if (labId) {
      const [lab] = await tx
        .select()
        .from(labs)
        .where(eq(labs.id, labId))
        .for("update");
      if (!lab) throw new PublicError("Lab not found", 404);
      if (lab.resellerId && slabs) {
        const [partner] = await tx
          .select()
          .from(resellers)
          .where(eq(resellers.id, lab.resellerId))
          .for("share");
        checkFloor(slabs, partner.buySlabs ?? (await getPricingSlabs(tx)));
      }
      await tx
        .update(labs)
        .set({ pricingPlan: slabs ? "custom" : "standard" })
        .where(eq(labs.id, labId));
    } else {
      await tx
        .select()
        .from(platformSettings)
        .where(eq(platformSettings.id, 1))
        .for("update");
    }
    if (trialCreditPaise !== undefined) {
      if (
        labId ||
        trialCreditPaise < 0n ||
        trialCreditPaise > 9223372036854775807n
      )
        throw new PublicError("Enter a valid platform trial credit");
      await tx
        .update(platformSettings)
        .set({ trialCreditPaise })
        .where(eq(platformSettings.id, 1));
    }
    if (!labId && slabs) {
      const partners = await tx
        .select()
        .from(resellers)
        .orderBy(resellers.id)
        .for("update");
      for (const partner of partners) {
        const buy = partner.buySlabs ?? slabs;
        if (partner.sellSlabs) checkFloor(partner.sellSlabs, buy);
        const overrides = await tx
          .select({ lab: labs.id, slab: pricingSlabs })
          .from(pricingSlabs)
          .innerJoin(labs, eq(labs.id, pricingSlabs.labId))
          .where(eq(labs.resellerId, partner.id))
          .orderBy(pricingSlabs.from);
        for (const id of new Set(overrides.map((r) => r.lab)))
          checkFloor(
            overrides.filter((r) => r.lab === id).map((r) => r.slab),
            buy,
          );
      }
    }
    const previous = await getPricingSlabs(tx, labId ?? undefined);
    const scope = labId
      ? eq(pricingSlabs.labId, labId)
      : isNull(pricingSlabs.labId);
    await tx.delete(pricingSlabs).where(scope);
    if (slabs)
      await tx.insert(pricingSlabs).values(slabs.map((s) => ({ ...s, labId })));
    await tx
      .insert(auditLog)
      .values({
        userId,
        labId,
        entityId: labId ?? "platform",
        action: "pricing.save",
        details: { before: previous, after: slabs },
      });
    return { saved: true };
  });
}

export function checkFloor(sell: PricingSlab[], buy: PricingSlab[]) {
  try {
    validateSellFloor(sell, buy);
  } catch (e) {
    throw new PublicError((e as Error).message);
  }
}
export async function saveResellerPricing(
  userId: string,
  partnerId: string,
  kind: string,
  input: unknown,
  labId?: string,
) {
  return withPlatform((tx) =>
    saveResellerPricingInTx(tx, userId, partnerId, kind, input, labId),
  );
}
export async function saveResellerPricingInTx(
  tx: Tx,
  userId: string,
  partnerId: string,
  kind: string,
  input: unknown,
  labId?: string,
) {
  const actor = await platformActor(tx, userId, undefined, "pricing.edit");
  if (kind === "buy" && actor.platformRole !== "super_admin")
    throw new PublicError(
      "Only Super Admin can change reseller buy rates",
      403,
    );
  if (
    !["buy", "sell", "lab"].includes(kind) ||
    (actor.platformRole === "reseller" &&
      (actor.resellerId !== partnerId || kind === "buy"))
  )
    throw new PublicError("Permission denied", 403);
  let slabs: PricingSlab[];
  try {
    slabs =
      input === null && kind === "buy"
        ? await getPricingSlabs(tx)
        : validateSlabs(input);
  } catch (e) {
    throw new PublicError((e as Error).message);
  }
  const [lab] =
    kind === "lab" && labId
      ? await tx.select().from(labs).where(eq(labs.id, labId)).for("update")
      : [];
  if (kind === "lab" && (!lab || lab.resellerId !== partnerId))
    throw new PublicError("Lab not found", 404);
  const [partner] = await tx
    .select()
    .from(resellers)
    .where(eq(resellers.id, partnerId))
    .for("update");
  if (!partner) throw new PublicError("Reseller not found", 404);
  const buy =
    kind === "buy" ? slabs : (partner.buySlabs ?? (await getPricingSlabs(tx)));
  checkFloor(kind === "buy" ? (partner.sellSlabs ?? buy) : slabs, buy);
  if (kind === "buy") {
    const owned = await tx
      .select({ id: labs.id })
      .from(labs)
      .where(eq(labs.resellerId, partnerId));
    const rows = await tx
      .select()
      .from(pricingSlabs)
      .where(
        inArray(
          pricingSlabs.labId,
          owned.map((l) => l.id),
        ),
      )
      .orderBy(pricingSlabs.from);
    for (const id of new Set(rows.map((s) => s.labId)))
      checkFloor(
        rows.filter((s) => s.labId === id),
        buy,
      );
  }
  const before = lab
    ? await getPricingSlabs(tx, lab.id)
    : kind === "buy"
      ? partner.buySlabs
      : partner.sellSlabs;
  if (lab) {
    await tx.delete(pricingSlabs).where(eq(pricingSlabs.labId, lab.id));
    await tx
      .insert(pricingSlabs)
      .values(slabs.map((s) => ({ ...s, labId: lab.id })));
    await tx
      .update(labs)
      .set({ pricingPlan: "custom" })
      .where(eq(labs.id, lab.id));
  } else
    await tx
      .update(resellers)
      .set(
        kind === "buy"
          ? { buySlabs: input === null ? null : slabs }
          : { sellSlabs: slabs },
      )
      .where(eq(resellers.id, partnerId));
  await tx
    .insert(auditLog)
    .values({
      userId,
      labId: lab?.id,
      action: "pricing.reseller." + kind,
      entityId: lab?.id ?? partnerId,
      details: { before, after: input === null ? null : slabs },
    });
  return { saved: true };
}
