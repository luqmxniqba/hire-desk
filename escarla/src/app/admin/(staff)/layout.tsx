import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DemoBanner } from "@/components/demo-banner";
import { SkipLink } from "@/components/skip-link";
import { areasFor } from "@/features/admin/areas";
import { roles } from "@/features/admin/labels";
import { Shell } from "@/features/admin/shell";
import { auth } from "@/server/auth";
import { requireStaff } from "@/server/staff";

async function leave() {
  "use server";
  await (await auth()).signOut();
  redirect("/sign-in");
}

/**
 * Separate from the member app in every way that matters: its own document, its own database role
 * and its own permissions. Somebody without staff access is told the page doesn't exist.
 */
export default async function AdministrationLayout({ children }: { children: ReactNode }) {
  const viewer = await requireStaff();
  const staff = viewer.staff!;
  return (
    <>
      <SkipLink />
      <DemoBanner />
      <Shell areas={areasFor(staff.permissions)} name={staff.name} role={roles[staff.role].name} signOut={leave}>
        {children}
      </Shell>
    </>
  );
}
