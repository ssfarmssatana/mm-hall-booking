/** Text of the booking message sent to the customer (WhatsApp / SMS). Plain module – usable on server and client. */
export function buildCustomerMessage(o: {
  orgName: string; orgNameMr?: string; customerName: string; bookingNo: number; when: string; hall: string; session: string;
  status: string; total: string; paid: string; balance: string; link: string; phone?: string;
}) {
  const statusLine = o.status === "confirmed" ? "Status: CONFIRMED ✅ (full payment received)" : o.status === "tentative" ? "Status: BLOCKED (date held for you – pending payment)" : `Status: ${o.status}`;
  return [
    `🙏 ${o.orgName}${o.orgNameMr ? ` · ${o.orgNameMr}` : ""}`,
    ``,
    `Namaskar ${o.customerName},`,
    `Your hall booking details:`,
    `• Booking no: ${o.bookingNo}`,
    `• Hall: ${o.hall}`,
    `• Date & time: ${o.when} (${o.session})`,
    `• ${statusLine}`,
    `• Total: ${o.total} · Paid: ${o.paid} · Balance: ${o.balance}`,
    ``,
    `View / download your confirmation: ${o.link}`,
    o.phone ? `Office: ${o.phone}` : "",
    ``,
    `आपल्या आरक्षणाचा तपशील वरील लिंकवर पाहता येईल. धन्यवाद!`,
  ].filter((l) => l !== null).join("\n");
}
