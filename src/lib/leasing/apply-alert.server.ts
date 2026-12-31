import { sendMail } from "@/lib/mail/send";
import { parseQuoteAlertRecipients } from "./quote-email";
import { withLeadAdContext } from "@/lib/ads/lead-alert.server";
import { renderApplyAlertEmail, type ApplyAlertRecord } from "./apply-alert";

export async function sendApplyLeadAlert(record: ApplyAlertRecord): Promise<void> {
  const recipients = parseQuoteAlertRecipients();
  if (!recipients.length) return;
  const rendered = await withLeadAdContext(renderApplyAlertEmail(record), {
    attribution: record.attribution,
  });
  for (const to of recipients) {
    const result = await sendMail({
      to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
    if (!result.ok) {
      console.warn("[apply-alert] staff email failed", result.error || to);
    }
  }
}
