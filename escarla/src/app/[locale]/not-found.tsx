import { useTranslations } from "next-intl";
import { ClosingPage } from "@/components/closing-page";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  const t = useTranslations("common.notFound");
  return (
    <ClosingPage title={t("title")} actions={<ButtonLink href="/">{t("home")}</ButtonLink>}>
      <p>{t("body")}</p>
    </ClosingPage>
  );
}
