import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { verificationProvider, verificationState } from "@/server/verification";
import type { Viewer } from "@/server/viewer";

/** The one thing standing between this member and the rest of the app, if there is one. */
export async function StatusNotice({ viewer, className }: { viewer: Viewer; className?: string }) {
  const t = await getTranslations("app.status");
  if (viewer.status === "restricted") {
    return (
      <Notice
        tone="caution"
        title={t("restrictedTitle")}
        className={className}
        action={<ButtonLink href="/account/status" variant="quiet" size="sm">{t("restrictedAction")}</ButtonLink>}
      >
        {t("restrictedBody")}
      </Notice>
    );
  }
  if (viewer.verified) return null;
  if ((await verificationState(viewer)) === "needs_review") {
    return <Notice className={className}>{t("verifyPending")}</Notice>;
  }
  if (!verificationProvider()) return <Notice className={className}>{t("verifyUnavailable")}</Notice>;
  return (
    <Notice
      title={t("verifyTitle")}
      className={className}
      action={<ButtonLink href="/welcome/verify" size="sm">{t("verifyAction")}</ButtonLink>}
    >
      {t("verifyBody")}
    </Notice>
  );
}
