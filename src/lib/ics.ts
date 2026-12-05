export function generateIcsContent(params: {
  uid: string;
  title: string;
  description: string;
  location: string;
  startIso: string;
  endIso: string;
  organizerName: string;
  organizerEmail: string;
  attendeeName: string;
  attendeeEmail: string;
  method?: "REQUEST" | "CANCEL";
}): string {
  const formatIcsDate = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

  const escapeText = (txt: string) =>
    txt
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");

  const method = params.method || "REQUEST";
  const status = method === "CANCEL" ? "CANCELLED" : "CONFIRMED";

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Atelier Agency CRM//Scheduling//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${params.uid}@atelierstudio.dev`,
    `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
    `DTSTART:${formatIcsDate(params.startIso)}`,
    `DTEND:${formatIcsDate(params.endIso)}`,
    `SUMMARY:${escapeText(params.title)}`,
    `DESCRIPTION:${escapeText(params.description)}`,
    `LOCATION:${escapeText(params.location)}`,
    `ORGANIZER;CN=${escapeText(params.organizerName)}:mailto:${params.organizerEmail}`,
    `ATTENDEE;CN=${escapeText(params.attendeeName)};RSVP=TRUE:mailto:${params.attendeeEmail}`,
    `STATUS:${status}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
