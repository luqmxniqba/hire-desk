import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { notFound, redirect } from "next/navigation";
import { ClosingPage } from "@/components/closing-page";
import { Button } from "@/components/ui/button";
import { StaffTwoStep } from "@/features/settings/security-settings";
import { clientMessages } from "@/i18n/client-messages";
import { auth } from "@/server/auth";
import { isDemo } from "@/server/env";
import { owesSecondStep, secondStepPath } from "@/server/staff";
import { getViewer, signInPath } from "@/server/viewer";

export const metadata: Metadata = { title: "Two-step sign-in" };

async function leave() {
  "use server";
  await (await auth()).signOut();
  redirect("/sign-in");
}

/**
 * Where staff turn on two-step sign-in. Their accounts need no profile, so the settings members use
 * are out of their reach. Like the rest of this area, it doesn't exist for anybody else.
 */
export default async function StaffTwoStepPage() {
  const viewer = await getViewer();
  if (!viewer) redirect(await signInPath());
  if (!viewer.staff) notFound();
  if (isDemo()) redirect("/admin");
  const on = !owesSecondStep(viewer);
  if (!on && viewer.hasSecondFactor) redirect(await secondStepPath(viewer));
  return (
    <ClosingPage
      title={
        <>
          Two-step <span className="whitespace-nowrap">sign-in</span> {on ? "is on" : "comes first"}
        </>
      }
      actions={
        <>
          <NextIntlClientProvider locale="en" messages={await clientMessages("common", "settings")}>
            <StaffTwoStep on={on} />
          </NextIntlClientProvider>
          <form action={leave}>
            <Button type="submit" size="lg" variant="outline">Sign out</Button>
          </form>
        </>
      }
    >
      <p>
        {on
          ? "Administration is open to you. You’ll be asked for a code each time you sign in, and again after twelve hours."
          : "Administration opens only to staff who confirm each sign-in with a code from an authenticator app. It takes a minute to set up, and you’ll need your password."}
      </p>
    </ClosingPage>
  );
}
