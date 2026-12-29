"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { replyToTicket } from "./actions";
import { FormError, TickField } from "./forms";

export function ReplyToTicket({ ticket, hint }: { ticket: string; hint: string }) {
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const toast = useToast();
  const { onSubmit, pending, error, fields } = useAction(replyToTicket, {
    onSuccess: () => {
      form.current?.reset();
      toast("Reply sent.");
      router.refresh();
    },
  });
  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="mt-12 grid gap-5 border-t border-line-strong pt-7">
      <input type="hidden" name="ticket" value={ticket} />
      <Field label="Your reply" hint={hint} error={fields.body}>
        <Textarea name="body" limit={4000} className="min-h-36" />
      </Field>
      <TickField name="resolve" label="This settles it" />
      <FormError error={error} fields={fields} />
      <Button type="submit" pending={pending} className="justify-self-start">
        Send the reply
      </Button>
    </form>
  );
}
