import "server-only";
import { notFound, redirect } from "next/navigation";
import { isDemo } from "@/server/env";
import { DomainError } from "@/server/errors";
import { getViewer, signInPath, type Viewer } from "@/server/viewer";

export const canStaff = (viewer: Viewer, permission: string) =>
  viewer.staff?.permissions.includes(permission) ?? false;

/** A sign-in lasts a month. That suits a member, and is far too long for this area. */
const codeHours = 12;

/**
 * Staff must use two-step sign-in, and give a new code every twelve hours. The demonstration waives
 * this, and the interface says so.
 */
export const owesSecondStep = (viewer: Viewer) =>
  !isDemo() && !(viewer.aal === "aal2" && viewer.secondStepAt && Date.now() - viewer.secondStepAt.getTime() < codeHours * 3_600_000);

/** Where to give the code, or to turn two-step sign-in on first. */
export const secondStepPath = async (viewer: Viewer) => (viewer.hasSecondFactor ? signInPath() : "/admin/two-step");

export async function demandStaff(permission?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new DomainError("signed_out");
  if (!viewer.staff || (permission && !canStaff(viewer, permission))) throw new DomainError("not_permitted");
  if (owesSecondStep(viewer)) throw new DomainError(viewer.hasSecondFactor ? "two_step_again" : "two_step_required");
  return viewer;
}

/** For pages. Someone without staff access sees "not found", not a locked door. */
export async function requireStaff(permission?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(await signInPath());
  if (!viewer.staff || (permission && !canStaff(viewer, permission))) notFound();
  if (owesSecondStep(viewer)) redirect(await secondStepPath(viewer));
  return viewer;
}
