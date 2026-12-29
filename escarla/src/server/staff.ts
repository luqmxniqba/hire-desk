import "server-only";
import { notFound, redirect } from "next/navigation";
import { isDemo } from "@/server/env";
import { DomainError } from "@/server/errors";
import { getViewer, signInPath, type Viewer } from "@/server/viewer";

export const canStaff = (viewer: Viewer, permission: string) =>
  viewer.staff?.permissions.includes(permission) ?? false;

/** Staff must use two-step sign-in. The demonstration waives this, and the interface says so. */
export const owesSecondStep = (viewer: Viewer) => !isDemo() && viewer.aal !== "aal2";

export async function demandStaff(permission?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new DomainError("signed_out");
  if (!viewer.staff || (permission && !canStaff(viewer, permission))) throw new DomainError("not_permitted");
  if (owesSecondStep(viewer)) throw new DomainError("two_step_required");
  return viewer;
}

/** For pages. Someone without staff access sees "not found", not a locked door. */
export async function requireStaff(permission?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(await signInPath());
  if (!viewer.staff || (permission && !canStaff(viewer, permission))) notFound();
  if (owesSecondStep(viewer)) redirect("/settings/security?staff=1");
  return viewer;
}
