import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthFrame } from "@/features/auth/auth-frame";
import { TwoStepForm } from "@/features/auth/two-step-form";
import { redirect } from "@/i18n/navigation";
import { safeNext } from "@/lib/safe-next";
import { currentSession } from "@/server/auth";
import { owesSecondStep } from "@/server/staff";
import { getViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.twoStep");
  return { title: t("title") };
}

/** Members give a code when they sign in. Staff give another now and then, to go on using administration. */
async function codeIsDue(): Promise<boolean> {
  const viewer = await getViewer();
  return Boolean(viewer?.staff && owesSecondStep(viewer));
}

export default async function TwoStepPage({ searchParams }: PageProps<"/[locale]/sign-in/two-step">) {
  const session = await currentSession();
  const locale = await getLocale();
  if (!session) return redirect({ href: "/sign-in", locale });
  if (!session.hasSecondFactor || (session.aal === "aal2" && !(await codeIsDue()))) return redirect({ href: "/home", locale });
  const { next } = await searchParams;
  return (
    <AuthFrame image="curtain">
      <TwoStepForm next={next ? safeNext(next) : undefined} />
    </AuthFrame>
  );
}
