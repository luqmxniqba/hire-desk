import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthFrame } from "@/features/auth/auth-frame";
import { ForgotForm } from "@/features/auth/forgot-form";
import { isDemo } from "@/server/env";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.forgot");
  return { title: t("title") };
}

export default function ForgotPage() {
  return (
    <AuthFrame image="curtain">
      <ForgotForm demo={isDemo()} />
    </AuthFrame>
  );
}
