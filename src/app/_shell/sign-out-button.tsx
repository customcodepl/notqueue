"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/ui/button";
import { LiveMessage } from "@/ui/surface";

import { callApi, errorMessageCode } from "../_auth/api-client";

export function SignOutButton() {
  const t = useTranslations("shell");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    const result = await callApi("/auth/sign-out", { method: "POST" });
    if (result.ok) {
      // Drop the signed-in pages from the client router cache.
      router.replace("/login");
      router.refresh();
      return;
    }
    setBusy(false);
    setError(tErrors(errorMessageCode(result.code)));
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => void signOut()}
      >
        {t("signOut")}
      </Button>
      <LiveMessage role="alert" tone="error">
        {error}
      </LiveMessage>
    </div>
  );
}
