import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthFrame } from "@/features/auth/auth-frame";
import { JoinForm } from "@/features/auth/join-form";
import { redirect } from "@/i18n/navigation";
import { publicMetadata } from "@/lib/seo";
import { isDemo } from "@/server/env";
import { getViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.join");
  return {
    ...publicMetadata({ locale: await getLocale(), path: "/join", title: t("title"), description: t("region") }),
    robots: { index: !isDemo(), follow: true },
  };
}

export default async function JoinPage() {
  if (await getViewer()) redirect({ href: "/home", locale: await getLocale() });
  return (
    <AuthFrame image="arches">
      <JoinForm demo={isDemo()} />
    </AuthFrame>
  );
}
