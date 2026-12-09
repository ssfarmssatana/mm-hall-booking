"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Copy, MessageCircle, MessageSquare, Link as LinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";

/**
 * Sends the booking message to the customer's registered number.
 * Free-tier version: opens WhatsApp / SMS on the staff phone with the message and link pre-filled (one tap to send).
 * Fully automatic sending needs a paid WhatsApp Business / SMS gateway – not part of v1.
 */
export function SendConfirmation({ mobile, message, link, prominent }: { mobile: string; message: string; link: string; prominent?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(message);
  const digits = mobile.replace(/\D/g, "");
  const intl = digits.length === 10 ? `91${digits}` : digits;
  const wa = `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
  const sms = `sms:${digits.length === 10 ? "+91" + digits : digits}?body=${encodeURIComponent(text)}`;
  const copy = async (v: string, what: string) => { try { await navigator.clipboard.writeText(v); toast.success(`${what} copied`); } catch { toast.error("Could not copy"); } };

  return (
    <>
      <Button variant={prominent ? "ok" : "secondary"} size="sm" onClick={() => setOpen(true)}><MessageCircle /> Send to customer</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Send booking message" description={`To ${mobile}. Opens WhatsApp or SMS on this phone with the message filled in – just press send.`}>
          <div className="space-y-3">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} className="text-[13px]" />
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="ok"><a href={wa} target="_blank" rel="noopener"><MessageCircle /> WhatsApp</a></Button>
              <Button asChild variant="secondary"><a href={sms}><MessageSquare /> SMS</a></Button>
              <Button variant="secondary" onClick={() => copy(text, "Message")}><Copy /> Copy message</Button>
              <Button variant="secondary" onClick={() => copy(link, "Link")}><LinkIcon /> Copy link</Button>
            </div>
            <p className="text-xs text-muted">The link opens a read-only confirmation page for the customer (no login). It shows the booking, amount and payments received.</p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
