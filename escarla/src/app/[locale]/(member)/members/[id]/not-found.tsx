import { useTranslations } from "next-intl";
import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";

/** Paused, hidden, blocked and never existed all look the same from here, on purpose. */
export default function MemberUnavailable() {
  const t = useTranslations("profile.view");
  const nav = useTranslations("app.nav");
  return (
    <div className="page-width page-gutter w-full py-10 lg:py-16">
      <Empty page title={t("unavailableTitle")} action={<ButtonLink href="/discover" variant="outline">{nav("discover")}</ButtonLink>}>
        {t("unavailableBody")}
      </Empty>
    </div>
  );
}
