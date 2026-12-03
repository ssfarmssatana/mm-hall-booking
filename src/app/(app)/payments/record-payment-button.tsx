"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { PaymentForm, type PayTarget } from "@/components/app/payment-form";

export function RecordPaymentButton({ targets }: { targets: PayTarget[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={!targets.length}><Plus /> Record payment</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Record payment" description="Pick the booking, then the amount. Use “Full balance” to settle it in one go.">
          <PaymentForm targets={targets} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
