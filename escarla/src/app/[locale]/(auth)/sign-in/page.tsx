import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthFrame } from "@/features/auth/auth-frame";
import { SignInForm } from "@/features/auth/sign-in-form";
import { redirect } from "@/i18n/navigation";
import { safeNext } from "@/lib/safe-next";
import { isDemo } from "@/server/env";
import { getViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.signIn");
  return { title: t("submit") };
}

export default async function SignInPage({ searchParams }: PageProps<"/[locale]/sign-in">) {
  if (await getViewer()) redirect({ href: "/home", locale: await getLocale() });
  const { next } = await searchParams;
  return (
    <AuthFrame image="curtain">
      <SignInForm next={next ? safeNext(next) : undefined} demo={isDemo()} />
    </AuthFrame>
  );
}
