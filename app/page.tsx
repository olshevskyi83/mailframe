"use client";

import { useEffect, useMemo, useState } from "react";

type AttachmentType =
  | "pdf"
  | "docx"
  | "xlsx"
  | "image"
  | "archive"
  | "other";

type Attachment = {
  id: string;
  name: string;
  size: string;
  type: AttachmentType;
};

type Message = {
  id: string;
  senderName: string;
  senderEmail: string;
  recipientName: string;
  recipientEmail: string;
  cc: string;
  date: string;
  body: string;
  signature: string;
  quotePrevious: boolean;
  attachments: Attachment[];
  messageId: string;
};

type Project = {
  subject: string;
  pdfTitle: string;
  mailboxName: string;
  mailboxEmail: string;
  locale: "en-GB" | "de-DE" | "uk-UA";
  printHeaderLeft: string;
  printHeaderRight: string;
  printFooterLeft: string;
  printFooterRight: string;
  showQuotedText: boolean;
  messages: Message[];
};

const STORAGE_KEY = "email-thread-studio-v1";

const ATTACHMENT_TYPES: AttachmentType[] = [
  "pdf",
  "docx",
  "xlsx",
  "image",
  "archive",
  "other",
];

const ATTACHMENT_TYPE_LABELS: Record<AttachmentType, string> = {
  pdf: "PDF",
  docx: "DOCX",
  xlsx: "XLSX",
  image: "Image",
  archive: "Archive",
  other: "Other",
};

const ATTACHMENT_ICON_LABELS: Record<AttachmentType, string> = {
  pdf: "PDF",
  docx: "W",
  xlsx: "X",
  image: "IMG",
  archive: "ZIP",
  other: "FILE",
};

const createLocalId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const makeMessageId = (senderEmail = "") => {
  const trimmed = senderEmail.trim().toLowerCase();
  const rawDomain = trimmed.split("@").at(-1);
  const sanitized =
    rawDomain && trimmed.includes("@")
      ? rawDomain
          .replace(/[^a-z0-9.-]/g, "")
          .replace(/^\.+|\.+$/g, "")
          .replace(/\.{2,}/g, ".")
      : "";
  const safeDomain = sanitized || "mock.invalid";
  const id = createLocalId()
    .replaceAll("-", "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 18);
  return `${id}@${safeDomain}`;
};

function isAttachmentType(value: unknown): value is AttachmentType {
  return (
    typeof value === "string" &&
    ATTACHMENT_TYPES.includes(value as AttachmentType)
  );
}

function detectAttachmentType(name: string): AttachmentType {
  const ext = name.includes(".")
    ? name.slice(name.lastIndexOf(".") + 1).toLowerCase()
    : "";
  if (ext === "pdf") return "pdf";
  if (["doc", "docx", "odt", "rtf"].includes(ext)) return "docx";
  if (["xls", "xlsx", "ods", "csv"].includes(ext)) return "xlsx";
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return "image";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "archive";
  return "other";
}

const FIXED_ATTACHMENT_EXTENSIONS: Partial<Record<AttachmentType, string>> = {
  pdf: ".pdf",
  docx: ".docx",
  xlsx: ".xlsx",
};

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
const ARCHIVE_EXTENSIONS = [".zip", ".rar", ".7z", ".tar", ".gz"];

function normalizeFilename(name: string, type: AttachmentType): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";

  const extensionMatch = cleaned.match(/(\.[^.\s]+)$/);
  const extension = extensionMatch?.[1].toLowerCase() ?? "";
  let stem = extensionMatch
    ? cleaned.slice(0, -extensionMatch[1].length)
    : cleaned;

  // Repair names produced by the old editor, such as invoice.pdffile.pdf.
  stem = stem.replace(/\.(pdf|docx|xlsx)file$/i, "");

  const fixedExtension = FIXED_ATTACHMENT_EXTENSIONS[type];
  if (fixedExtension) return `${stem || cleaned}${fixedExtension}`;
  if (type === "image") {
    return `${stem || cleaned}${IMAGE_EXTENSIONS.includes(extension) ? extension : ".png"}`;
  }
  if (type === "archive") {
    return `${stem || cleaned}${ARCHIVE_EXTENSIONS.includes(extension) ? extension : ".zip"}`;
  }
  return cleaned;
}

function formatLocalDateTime(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function formatDate(value: string, locale: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

function formatPrintStamp(locale: string, date = new Date()) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatAttachmentSize(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(B|KB|K|MB|M|GB|G)?$/i);
  if (!match) return "";
  const amount = match[1];
  const unit = (match[2] ?? "K").toUpperCase();
  if (Number(amount) === 0) return "";
  if (unit === "B") {
    const kilobytes = Math.max(1, Math.round(Number(amount) / 1024));
    return `${kilobytes}K`;
  }
  return `${amount}${unit === "KB" ? "K" : unit === "MB" ? "M" : unit === "GB" ? "G" : unit}`;
}

function normalizeProjectText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim()
    ? value.trim().replace(/\s+/g, " ").slice(0, 500)
    : fallback;
}

function normalizePdfTitle(value: unknown): string {
  return normalizeProjectText(value, "Mailframe document");
}

function makePdfFilename(subject: string): string {
  const transliterated = subject.replace(/(?:\.pdf)+$/i, "")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae")
    .replace(/Ö/g, "Oe")
    .replace(/Ü/g, "Ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${transliterated || "mailframe-document"}.pdf`;
}

function normalizeAttachment(raw: unknown): Attachment | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const name = typeof item.name === "string" ? item.name.trim() : "";
  const size = typeof item.size === "string" ? item.size.trim() : "";
  const type = isAttachmentType(item.type)
    ? item.type
    : detectAttachmentType(name);
  return {
    id:
      typeof item.id === "string" && item.id.trim()
        ? item.id
        : createLocalId(),
    name,
    size,
    type,
  };
}

function migrateMessage(raw: unknown): Message | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== "string" || !item.id) return null;

  let attachments: Attachment[] = [];
  if (Array.isArray(item.attachments)) {
    attachments = item.attachments
      .map(normalizeAttachment)
      .filter((attachment): attachment is Attachment => attachment !== null);
  } else if (item.attachment) {
    const migrated = normalizeAttachment(item.attachment);
    if (migrated) attachments = [migrated];
  }

  const dateCandidate =
    typeof item.date === "string" ? item.date : formatLocalDateTime(new Date());
  const date = Number.isNaN(new Date(dateCandidate).getTime())
    ? formatLocalDateTime(new Date())
    : dateCandidate;

  const senderEmail =
    typeof item.senderEmail === "string" ? item.senderEmail : "";

  return {
    id: item.id,
    senderName: typeof item.senderName === "string" ? item.senderName : "",
    senderEmail,
    recipientName:
      typeof item.recipientName === "string" ? item.recipientName : "",
    recipientEmail:
      typeof item.recipientEmail === "string" ? item.recipientEmail : "",
    cc: typeof item.cc === "string" ? item.cc : "",
    date,
    body: typeof item.body === "string" ? item.body : "",
    signature: typeof item.signature === "string" ? item.signature : "",
    quotePrevious: Boolean(item.quotePrevious),
    attachments,
    messageId:
      typeof item.messageId === "string" && item.messageId
        ? item.messageId
        : makeMessageId(senderEmail),
  };
}

function migrateProject(raw: unknown): Project | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.subject !== "string" || !Array.isArray(item.messages)) {
    return null;
  }

  const messages = item.messages
    .map(migrateMessage)
    .filter((message): message is Message => message !== null);
  if (messages.length === 0) return null;

  const locale =
    item.locale === "de-DE" || item.locale === "uk-UA" || item.locale === "en-GB"
      ? item.locale
      : "en-GB";

  return {
    subject: item.subject,
    pdfTitle: normalizePdfTitle(item.pdfTitle),
    mailboxName: typeof item.mailboxName === "string" ? item.mailboxName : "",
    mailboxEmail:
      typeof item.mailboxEmail === "string" ? item.mailboxEmail : "",
    locale,
    printHeaderLeft:
      typeof item.printHeaderLeft === "string"
        ? item.printHeaderLeft
        : `Gmail — ${item.subject}`,
    printHeaderRight:
      typeof item.printHeaderRight === "string"
        ? item.printHeaderRight
        : "https://mailframe.local/print/thread",
    printFooterLeft:
      typeof item.printFooterLeft === "string" ? item.printFooterLeft : "",
    printFooterRight:
      typeof item.printFooterRight === "string" ? item.printFooterRight : "",
    showQuotedText: item.showQuotedText === true,
    messages,
  };
}

const initialProject: Project = {
  subject: "Payment schedule confirmation",
  pdfTitle: "Mailframe document",
  mailboxName: "Alex Morgan",
  mailboxEmail: "alex.morgan@example.com",
  locale: "en-GB",
  printHeaderLeft: "Gmail — Payment schedule confirmation",
  printHeaderRight: "https://mailframe.local/print/thread",
  printFooterLeft: "",
  printFooterRight: "",
  showQuotedText: false,
  messages: [
    {
      id: "m1",
      senderName: "Sarah Miller",
      senderEmail: "sarah.miller@example.org",
      recipientName: "Alex Morgan",
      recipientEmail: "alex.morgan@example.com",
      cc: "",
      date: "2026-07-07T15:02",
      body:
        "Hello Alex,\n\nPlease find the requested documents attached. Could you confirm that you have received them?",
      signature: "Kind regards,\nSarah Miller",
      quotePrevious: false,
      attachments: [
        {
          id: "a1",
          name: "document.pdf",
          size: "531 KB",
          type: "pdf",
        },
        {
          id: "a2",
          name: "letter.docx",
          size: "148 KB",
          type: "docx",
        },
        {
          id: "a3",
          name: "schedule.xlsx",
          size: "96 KB",
          type: "xlsx",
        },
      ],
      messageId: "demo-first-20260707@example.org",
    },
    {
      id: "m2",
      senderName: "Alex Morgan",
      senderEmail: "alex.morgan@example.com",
      recipientName: "Sarah Miller",
      recipientEmail: "sarah.miller@example.org",
      cc: "",
      date: "2026-07-07T15:10",
      body:
        "Hello Sarah,\n\nThank you for your message. I have received the documents.\n\nCould you please confirm whether the payment deadline can be extended by one month?",
      signature: "Kind regards,\nAlex Morgan",
      quotePrevious: true,
      attachments: [],
      messageId: "demo-reply-20260707@example.com",
    },
    {
      id: "m3",
      senderName: "Sarah Miller",
      senderEmail: "sarah.miller@example.org",
      recipientName: "Alex Morgan",
      recipientEmail: "alex.morgan@example.com",
      cc: "",
      date: "2026-07-07T15:21",
      body:
        "Hello Alex,\n\nThank you for your reply. The requested extension has been approved. The updated payment deadline is 7 August 2026.\n\nPlease let us know if you need any further information.",
      signature: "Kind regards,\nSarah Miller",
      quotePrevious: false,
      attachments: [],
      messageId: "demo-confirm-20260707@example.org",
    },
  ],
};

function Person({
  name,
  email,
  strong = false,
}: {
  name: string;
  email: string;
  strong?: boolean;
}) {
  return (
    <span>
      <span className={strong ? "strong" : ""}>{name}</span>{" "}
      <span className="email">&lt;{email}&gt;</span>
    </span>
  );
}

function FileIcon({ type }: { type: AttachmentType }) {
  return (
    <span className={`file-icon file-icon--${type}`} aria-hidden="true">
      {ATTACHMENT_ICON_LABELS[type]}
    </span>
  );
}

type PdfPage = { body: string[]; y: number };

const PDF_PAGE_WIDTH = 612;
const PDF_PAGE_HEIGHT = 792;
const PDF_LEFT = 42;
const PDF_RIGHT = 570;
const PDF_BODY_BOTTOM = 70;

const PDF_CHAR_REPLACEMENTS: Record<string, number> = {
  "—": 45,
  "–": 45,
  "“": 34,
  "”": 34,
  "’": 39,
  "…": 46,
  "·": 46,
};

function pdfTextHex(value: string): string {
  const bytes = Array.from(value).map((character) => {
    const code = character.charCodeAt(0);
    return PDF_CHAR_REPLACEMENTS[character] ?? (code >= 32 && code <= 255 ? code : 63);
  });
  return `<${bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("")}>`;
}

function pdfLine(
  text: string,
  x: number,
  y: number,
  size = 9,
  gray = 0.1,
  font = "/F1",
) {
  return `BT ${font} ${size} Tf ${gray} ${gray} ${gray} rg ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfTextHex(text)} Tj ET`;
}

const PDF_REFERENCE_ICON_DATA = {
  docx: {
    rgb: "eJxjYACDFkIgIiICopJh8upn/Suft0/fDxT9jwMApYAqdXR0oBqAqHPpy4Z5zyonX0vvuhpee8Gv7LRL9h6tpO1wDRA9UA24DOb03gRhMCADoME7T7xtnnMroeHU7YefIGREwbLuJXeBGo7BAFAbkIRqAKqAawC6BEj6Zi0v75oDtwFFA9DdQA6QBCpdt/uGUehMoNlAEmgtm9NsuFKEBqAvgZz0us1ADUCXsJo1mcZt0rDLBQpi1wAMEyAHqBRiKlADEAGtAgpyWHRi8QMwBIEciMEfPv0CMmwztkGcDmQjBxpUA1waEwA1YLEBGDvA0IAgoKMhCOgYiNuw2CAZtkUkaLNV4nzMpHEMCSA0ICc+XG5DsQFZwzFCAF0DAxEAALkzzW8=",
    alpha: "eJxj+I8GGEa2AACA+f8B",
  },
  pdf: {
    rgb: "eJxjYACDFkIgIiICopLhaVX1i9y8w+npQNH/OABQCqhSR0cHpOHOgoXvQkKR0TchUQgJRHANED0gAFeEhn5zcHYzMkM0MCADXKqBaDkjE7LDjh07BtIAlAaahIaASiEIi4YDnDzr2Dg7TM3QPA20+f+WLVg0IAcrQvLVqz+Jif+7uoAM4jQAlQKNv3EDpA3MACJ8GqDqgNq6uoBsoD+BJBDh0LBlC1QD3D1AxpYtwBjDpgGiGugGDIDFSUClmIFDQAPIeKSQIaDhGCGAroGBCAAAmZKogw==",
    alpha: "eJxj+I8GGEa2AACA+f8B",
  },
  gmail: {
    width: 96,
    height: 96,
    rgb: "eJztmk1rE1EYRgdMrTv3Kk2aFDdVEJO0ClKuSRoExWJrrboqfqykrnQlaJXUhbjwBwiKGxtLxYVfNSkB+4G40X9QQZR0qljUoraF+k5umg5JZu7cmbkzmel7eBA3TiaHe6YmKkkIgiAIgiAIgiAIgviHmVBoOtwyEwnOhJVNw6+twdlQyO37Ms/ym6aVXGAlH1jNb4HBb1YmA38LzdwXete2k0qpu9lwS2H3DgH3L5A/hW3L+SbFSL2BrLWC4Wspp0bbzoYm7xyl8mFh7d/EVva1ZiO7pg3YKa81WCDC354V4Fys5gzZobmxz1HliWNwYPN9ox4leLgYVbM+yFDvilNtIS47FUfwVHLqXRvFYFa103tmm7BT2XwyukaIcwK0mSPk2/F95uwoywU0L21FkJyMLyTjMok7qKIOMtkPdwIzLygvTBBdsds1R6Ub6LAqaFKwIOUoJWIO5wZZLaRi6nto3BNUduRgbpWsvCTIsdzUWXlPkNDcarPypCBBudXNyquCbM9NKytvC7IlN5m0G3khrwqymFsxHZMThl5FlKChC+NTkYhQQaZzKzXFyMq6oKVc8/lxonkTiZHfA1c/vNzbKVoQV27Gs7IoaG5iezp7NDbapycIduSm/LDrrGhBdN9Jp74drqysCHr1IngwewLssAXR3eq/y5WbOUGw+VSH5tnhzMqcIMhq5FmUquEQBLt4Kfd6T1S0IGWJeFVu5rIyIQiyOjOWUtvhEATrufbp0aEB4YKUdVRyM50VryDIqivbU2WHTxAslVnM9N1h5mZZUDk3K1kZF1SblXlBdOeGCvo/3WwRZON4s7IqCHbs+medn26uGzEoSCsrGwTRDZ+6Vzc3140wBelnZZsg2ODlt7W5uW5EXxAzKzsFlXL7UpWb60Z0BBnJymZBdDcGNnJz3UhdQcazEiIIdvrKR5qb60ZqBUFWfWNpXjs2C4J1Zxbvk0HXjVTt6fPwgdFeE3bsF0QHn85dl1LZQjJmTo1AQfDHi93uq5Hh7+KlL5saUZCkfMgsfWfo4kg7vZMGFQTA53JXcoOs1O+lcQVRHM1tPSsvCZKczG09K48JksTnVpWV9wRRhORWLyuvCpJE5FYvKw8LkmzLTfm+kflanhREsZRbIl5Maz50fCJIspIbKyufCJK4czOalX8EUXT++5O5rPwmCPhKojZm5UNBFDlR+w9hZrJS4ytBgJyKWs9Kjd8ESerczGalxoeC7AUFMUBBDFAQAxTEAAUxQEEMUBADFMQABTFAQQwECVpCQbHHOoIyv1BQfPSk5kXJ8I9NLiiu0xeF3P6Z3MyCnvSzL02G1+BhdFh5HnE8ksS/ZT541USzveTBoNt3jSAIgiAIgiAIgiAIgrjNf0VtgGI=",
    alpha: "eJztmC1PQlEcxk+4gXADgUAgGAgEAsFocCP4EQwGgoEPYDAQmCMQ+AAEA0E3gpFgIBjuJpvFcAMBtzt33QgE3djEjbnj9QL39X/PO4WdJ/Icnt/8Hd+4COno6OjoqEytO3Gccacit3LcsxzHapVTRWmEN1n3C+LzR8PtCh7k483JJw6yOBPdP1+GK25MRXmOo+kYIvO5fmxkGjUxwfGMi/z75dfEyDDsTnEy8zrvflTP9jbDm35IATC+4dKUuwcmekFtAy2XppQeP6OgX0E1h6a0Hj/T4ABYexLbTJoS3z2R0ABsmmA9jAAGTRl6WAGYoilbDyuArImghx1A0ETSwwHAGZrMW8r7mAGwpir44wkDXqhH05oaFD1ensOv4J16OKHJHFDfgT+iir7p559KXHrwD88d+An/0jHo8cMJwLhrsOoRBGCrxKZHGOBpYtUjCOCLBogCfvcNUIfIVrQQmUv/uiHcwdcb77wD/O9DvOT2mmd+1YReJQJQfQ69DGdWgzeIAFQcs+4PzawNIgAZbJpWTcIGEYCYNHl6xAEMmv71SABomjZ6ZABkTVs9cgCCpp0eSUCWpuVl5IwUANZkV5E6AKBpYCKVgKSmZSPRSwO8D9NuWCb0qAGgwuOuS+pRBEDoeg3rUQZAJy6oRx3A0wTpUQjIjgZogAYcKCB8ZjfbD+AuKDv7AVwEZd5Nt/KAUaStpB+NSQPs2DMmo2UtlQLsqxzvgo6Ojo7OIecPMiW3xA==",
  },
} as const;

function pdfAsciiHexFromBase64(value: string): string {
  const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  return `${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}>`;
}

function pdfRgbLine(text: string, x: number, y: number, color: string) {
  return `BT /F1 5 Tf ${color} rg ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfTextHex(text)} Tj ET`;
}

function pdfAttachmentIcon(type: AttachmentType, x: number, y: number) {
  if (type === "pdf" || type === "docx") {
    return `q 16 0 0 16 ${x} ${y} cm /${type === "pdf" ? "PdfIcon" : "DocxIcon"} Do Q`;
  }
  const label = type === "docx" ? "W" : type === "xlsx" ? "X" : ATTACHMENT_ICON_LABELS[type];
  const color = {
    pdf: "0.72 0.08 0.08",
    docx: "0.08 0.32 0.72",
    xlsx: "0.08 0.45 0.20",
    image: "0.38 0.16 0.65",
    archive: "0.72 0.25 0.04",
    other: "0.25 0.28 0.32",
  }[type];
  return [
    `q 0.42 0.42 0.42 RG 0.75 w ${x} ${y} 16 20 re S ${x + 10} ${y + 20} m ${x + 16} ${y + 14} l S Q`,
    pdfRgbLine(label, x + 4, y + 6, color),
  ].join("\n");
}

function pdfGmailLogo(x: number, y: number) {
  return `q 24 0 0 24 ${x} ${y - 2} cm /GmailLogo Do Q`;
}

function pdfRule(y: number) {
  return `q 0.45 0.45 0.45 RG 0.6 w ${PDF_LEFT} ${y} m ${PDF_RIGHT} ${y} S Q`;
}

function wrapPdfText(value: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const paragraph of value.replace(/\r/g, "").split("\n")) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let remaining = paragraph.trim();
    while (remaining.length > maxChars) {
      let cut = remaining.lastIndexOf(" ", maxChars);
      if (cut < Math.floor(maxChars * 0.55)) cut = maxChars;
      lines.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    lines.push(remaining);
  }
  return lines;
}

function compactPdfFilename(name: string, maxChars = 42): string {
  if (name.length <= maxChars) return name;
  const extensionIndex = name.lastIndexOf(".");
  const extension = extensionIndex > 0 ? name.slice(extensionIndex) : "";
  const stem = extension ? name.slice(0, extensionIndex) : name;
  const available = Math.max(4, maxChars - extension.length - 3);
  return `${stem.slice(0, available)}...${extension}`;
}

function clipPdfText(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(1, maxChars - 3))}...`;
}

export function buildPdf(project: Project, generatedAt: Date): Uint8Array {
  const pages: PdfPage[] = [{ body: [], y: 620 }];
  const current = () => pages[pages.length - 1];
  const newPage = () => pages.push({ body: [], y: 720 });
  const ensure = (height: number) => {
    if (current().y - height < PDF_BODY_BOTTOM) newPage();
  };
  const add = (text: string, size = 9, gray = 0.1, x = PDF_LEFT) => {
    current().body.push(pdfLine(text, x, current().y, size, gray));
    current().y -= size + 4;
  };
  const addWrapped = (text: string, maxChars: number, size = 9, gray = 0.1, x = PDF_LEFT) => {
    for (const line of wrapPdfText(text, maxChars)) {
      ensure(size + 4);
      if (line) add(line, size, gray, x);
      else current().y -= size + 4;
    }
  };

  current().body.push(pdfGmailLogo(PDF_LEFT, 700));
  current().body.push(pdfLine("Gmail", PDF_LEFT + 38, 707, 22, 0.18));
  const owner = clipPdfText(
    `${project.mailboxName} <${project.mailboxEmail}>`,
    43,
  );
  current().body.push(
    pdfLine(owner, PDF_RIGHT - Math.min(230, owner.length * 5), 713, 10.5, 0.35),
  );
  current().body.push(pdfRule(676));
  current().body.push(
    pdfLine(clipPdfText(project.subject || "No subject", 44), PDF_LEFT, 660, 17.5, 0.05, "/F2"),
  );
  current().body.push(pdfLine(`${project.messages.length} messages`, PDF_LEFT, 646, 10, 0.45));
  current().body.push(pdfRule(630));

  for (let index = 0; index < project.messages.length; index += 1) {
    const message = project.messages[index];
    const previous = project.messages[index - 1];
    const metaLines = [
      `To: ${message.recipientName} <${message.recipientEmail}>`,
      ...(message.cc ? [`Cc: ${message.cc}`] : []),
    ];
    ensure((metaLines.length + 2) * 13 + 18);
    if (index > 0) {
      current().body.push(pdfRule(current().y + 6));
      current().y -= 10;
    }
    const senderY = current().y;
    current().body.push(
      pdfLine(
        `${message.senderName} <${message.senderEmail}>`,
        PDF_LEFT,
        senderY,
        9,
        0.1,
        "/F2",
      ),
      pdfLine(
        formatDate(message.date, project.locale),
        PDF_RIGHT - Math.min(175, formatDate(message.date, project.locale).length * 4.2),
        senderY,
        9,
        0.12,
      ),
    );
    current().y -= 13;
    for (const line of metaLines) add(line, 9, 0.12);
    current().y -= 8;

    addWrapped(message.body, 92, 9, 0.1, PDF_LEFT + 12);
    const signatureLines = wrapPdfText(message.signature, 82).filter(Boolean);
    if (signatureLines.length > 0) {
      ensure(signatureLines.length * 13 + 18);
      current().y -= 8;
      for (const line of signatureLines) add(line, 9, 0.1, PDF_LEFT + 12);
    }

    for (const attachment of message.attachments ?? []) {
      const filename = compactPdfFilename(attachment.name);
      ensure(38);
      current().body.push(pdfRule(current().y + 6));
      current().y -= 10;
      current().body.push(
        pdfAttachmentIcon(attachment.type, PDF_LEFT + 12, current().y - 12),
      );
      current().body.push(
        pdfLine(filename, PDF_LEFT + 42, current().y, 8, 0.15, "/F2"),
      );
      current().y -= 12;
      const size = formatAttachmentSize(attachment.size);
      if (size) add(size, 8, 0.4, PDF_LEFT + 42);
    }

    if (message.quotePrevious && previous) {
      ensure(18);
      if (project.showQuotedText) {
        add("Quoted text", 8, 0.35, PDF_LEFT + 12);
        addWrapped(previous.body, 86, 8, 0.4, PDF_LEFT + 18);
      } else {
        add("[Quoted text hidden]", 8, 0.4, PDF_LEFT + 12);
      }
    }
    current().y -= 12;
  }

  const timestamp = formatPrintStamp(project.locale, generatedAt);
  const headerLeft = clipPdfText(project.printHeaderLeft || "Mailframe", 72);
  const headerRight = clipPdfText(
    project.printHeaderRight.trim() || "https://mailframe.local/print/thread",
    52,
  );
  const objects: string[] = [];
  const pageObjectNumbers: number[] = [];
  const contentObjectNumbers: number[] = [];
  const nextObjectNumber = () => objects.length + 1;

  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("");
  objects.push(
      `<< /Title ${pdfTextHex(normalizePdfTitle(project.pdfTitle))} /Producer ${pdfTextHex("Mailframe")} >>`,
  );
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  const gmailMaskObject = objects.length + 1;
  objects.push("");
  const gmailImageObject = objects.length + 1;
  objects.push("");
  const docxMaskObject = objects.length + 1;
  objects.push("");
  const docxImageObject = objects.length + 1;
  objects.push("");
  const pdfMaskObject = objects.length + 1;
  objects.push("");
  const pdfImageObject = objects.length + 1;
  objects.push("");
  const makeIconMask = (data: { alpha: string }, width: number, height: number) =>
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode] /DecodeParms [null << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns ${width} >>] /Length ${pdfAsciiHexFromBase64(data.alpha).length} >>\nstream\n${pdfAsciiHexFromBase64(data.alpha)}\nendstream`;
  const makeIconImage = (data: { rgb: string }, maskObject: number, width: number, height: number) =>
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode] /DecodeParms [null << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${width} >>] /SMask ${maskObject} 0 R /Length ${pdfAsciiHexFromBase64(data.rgb).length} >>\nstream\n${pdfAsciiHexFromBase64(data.rgb)}\nendstream`;
  objects[gmailMaskObject - 1] = makeIconMask(PDF_REFERENCE_ICON_DATA.gmail, 96, 96);
  objects[gmailImageObject - 1] = makeIconImage(PDF_REFERENCE_ICON_DATA.gmail, gmailMaskObject, 96, 96);
  objects[docxMaskObject - 1] = makeIconMask(PDF_REFERENCE_ICON_DATA.docx, 16, 16);
  objects[docxImageObject - 1] = makeIconImage(PDF_REFERENCE_ICON_DATA.docx, docxMaskObject, 16, 16);
  objects[pdfMaskObject - 1] = makeIconMask(PDF_REFERENCE_ICON_DATA.pdf, 16, 16);
  objects[pdfImageObject - 1] = makeIconImage(PDF_REFERENCE_ICON_DATA.pdf, pdfMaskObject, 16, 16);

  for (const page of pages) {
    pageObjectNumbers.push(nextObjectNumber());
    objects.push("");
    contentObjectNumbers.push(nextObjectNumber());
    objects.push("");
  }
  objects[1] = `<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(" ")}] /Count ${pages.length} >>`;

  pages.forEach((page, index) => {
    const pageLines = [
      pdfLine(headerLeft, PDF_LEFT, 780, 8, 0.25),
      pdfLine(headerRight, PDF_RIGHT - Math.min(250, headerRight.length * 4.2), 780, 8, 0.25),
      ...page.body,
      ...(project.printFooterLeft.trim()
        ? [pdfLine(project.printFooterLeft, PDF_LEFT, 28, 7, 0.35)]
        : []),
      pdfLine(`${index + 1} of ${pages.length}`, 285, 28, 8, 0.2),
      pdfLine(
        project.printFooterRight.trim()
          ? `${clipPdfText(project.printFooterRight, 28)} · ${timestamp}`
          : timestamp,
        430,
        28,
        7,
        0.35,
      ),
    ];
    const stream = pageLines.join("\n");
    objects[pageObjectNumbers[index] - 1] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH} ${PDF_PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << /GmailLogo ${gmailImageObject} 0 R /DocxIcon ${docxImageObject} 0 R /PdfIcon ${pdfImageObject} 0 R >> >> /Contents ${contentObjectNumbers[index]} 0 R >>`;
    objects[contentObjectNumbers[index] - 1] = `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`;
  });

  const header = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
  let output = header;
  const offsets = [0];
  for (const object of objects) {
    offsets.push(new TextEncoder().encode(output).length);
    output += `${offsets.length - 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = new TextEncoder().encode(output).length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index < offsets.length; index += 1) {
    output += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(output);
}

export default function Home() {
  const [project, setProject] = useState<Project>(initialProject);
  const [selectedId, setSelectedId] = useState(initialProject.messages[0].id);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return;
    try {
      const migrated = migrateProject(JSON.parse(stored));
      if (!migrated) throw new Error("invalid project");
      setProject(migrated);
      setSelectedId(migrated.messages[0]?.id ?? "");
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const selected =
    project.messages.find((message) => message.id === selectedId) ??
    project.messages[0];
  const selectedAttachments = selected?.attachments ?? [];

  const orderedMessages = useMemo(
    () =>
      [...(Array.isArray(project.messages) ? project.messages : [])].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      ),
    [project.messages],
  );

  const patchProject = (patch: Partial<Project>) => {
    setProject((current) => ({ ...current, ...patch }));
    setSaved(false);
  };

  const patchMessage = (patch: Partial<Message>) => {
    setProject((current) => ({
      ...current,
      messages: current.messages.map((message) =>
        message.id === selectedId ? { ...message, ...patch } : message,
      ),
    }));
    setSaved(false);
  };

  const updateAttachment = (
    attachmentId: string,
    patch: Partial<Attachment>,
  ) => {
    if (!selected) return;
    patchMessage({
      attachments: selectedAttachments.map((attachment) =>
        attachment.id === attachmentId
          ? { ...attachment, ...patch }
          : attachment,
      ),
    });
  };

  const normalizeAttachmentField = (attachment: Attachment) => {
    const hasExtension = /\.[^.\s]+$/.test(attachment.name.trim());
    const detectedType = attachment.name && hasExtension
      ? detectAttachmentType(attachment.name)
      : attachment.type;
    updateAttachment(attachment.id, {
      name: normalizeFilename(attachment.name, detectedType),
      type: detectedType,
    });
  };

  const normalizeProjectAttachments = (value: Project): Project => ({
    ...value,
    messages: value.messages.map((message) => ({
      ...message,
      attachments: message.attachments.map((attachment) => ({
        ...attachment,
        name: attachment.name
          ? normalizeFilename(attachment.name, attachment.type)
          : "",
      })),
    })),
  });

  const addAttachment = () => {
    if (!selected) return;
    const next: Attachment = {
      id: createLocalId(),
      name: "file.pdf",
      size: "240 KB",
      type: "pdf",
    };
    patchMessage({ attachments: [...selectedAttachments, next] });
  };

  const removeAttachment = (attachmentId: string) => {
    if (!selected) return;
    patchMessage({
      attachments: selectedAttachments.filter(
        (attachment) => attachment.id !== attachmentId,
      ),
    });
  };

  const addMessage = () => {
    const id = createLocalId();
    setProject((current) => {
      const messages = Array.isArray(current.messages) ? current.messages : [];
      const ordered = [...messages].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      );
      const last = ordered.at(-1);
      const nextDate = new Date(last?.date || Date.now());
      if (Number.isNaN(nextDate.getTime())) {
        nextDate.setTime(Date.now());
      }
      nextDate.setMinutes(nextDate.getMinutes() + 5);
      const senderEmail = last?.recipientEmail ?? "";
      const message: Message = {
        id,
        senderName: last?.recipientName ?? "",
        senderEmail,
        recipientName: last?.senderName ?? "",
        recipientEmail: last?.senderEmail ?? "",
        cc: "",
        date: formatLocalDateTime(nextDate),
        body: "Hello,\n\n",
        signature: "Kind regards",
        quotePrevious: messages.length > 0,
        attachments: [],
        messageId: makeMessageId(senderEmail),
      };
      return {
        ...current,
        messages: [...messages, message],
      };
    });
    setSelectedId(id);
    setSaved(false);
  };

  const removeMessage = () => {
    if (project.messages.length <= 1) return;
    const index = project.messages.findIndex(
      (message) => message.id === selectedId,
    );
    const messages = project.messages.filter(
      (message) => message.id !== selectedId,
    );
    patchProject({ messages });
    setSelectedId(messages[Math.max(0, index - 1)]?.id ?? messages[0].id);
  };

  const saveProject = () => {
    const normalized = normalizeProjectAttachments(project);
    setProject(normalized);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  const resetProject = () => {
    setProject(initialProject);
    setSelectedId(initialProject.messages[0].id);
    localStorage.removeItem(STORAGE_KEY);
    setSaved(false);
  };

  const importProject = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const migrated = migrateProject(JSON.parse(String(reader.result)));
        if (!migrated) throw new Error();
        setProject(migrated);
        setSelectedId(migrated.messages[0]?.id ?? "");
        setSaved(false);
      } catch {
        alert("Could not read the project file.");
      }
    };
    reader.readAsText(file);
  };

  const exportProject = () => {
    const blob = new Blob([JSON.stringify(normalizeProjectAttachments(project), null, 2)], {
      type: "application/json",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "email-thread-project.json";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const exportPdf = () => {
    const normalized = normalizeProjectAttachments(project);
    const blob = new Blob([buildPdf(normalized, new Date())], {
      type: "application/pdf",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = makePdfFilename(normalized.subject);
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">M</div>
          <div>
            <h1>Mailframe</h1>
            <p>Email thread editor</p>
          </div>
        </div>
        <div className="top-actions">
          <span className="status-pill">
            <span className="status-dot" /> Stored locally
          </span>
          <button type="button" className="button secondary" onClick={saveProject}>
            {saved ? "Saved" : "Save"}
          </button>
          <div className="export-pdf-wrap">
            <button
              type="button"
              className="button primary"
              onClick={exportPdf}
            >
              Export PDF
            </button>
            <p className="print-hint">
              Generates a paginated PDF with its own metadata and headers.
            </p>
          </div>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Email thread</span>
              <h2>{project.messages.length} messages</h2>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={addMessage}
              aria-label="Add message"
              title="Add message"
            >
              +
            </button>
          </div>

          <div className="message-list">
            {orderedMessages.map((message, index) => (
              <button
                type="button"
                className={`message-item ${message.id === selectedId ? "active" : ""}`}
                key={message.id}
                onClick={() => setSelectedId(message.id)}
              >
                <span className="avatar">
                  {(message.senderName || "?").slice(0, 1).toUpperCase()}
                </span>
                <span className="message-summary">
                  <strong>{message.senderName || "Unnamed"}</strong>
                  <small>
                    {message.body.split("\n").find(Boolean) || "Empty message"}
                  </small>
                  <time>{formatDate(message.date, project.locale)}</time>
                </span>
                <span className="message-index">{index + 1}</span>
              </button>
            ))}
          </div>

          <div className="sidebar-tools">
            <button type="button" onClick={exportProject}>
              Export project
            </button>
            <label>
              Import project
              <input
                type="file"
                accept="application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) importProject(file);
                }}
              />
            </label>
            <button type="button" onClick={resetProject}>
              Reset demo
            </button>
          </div>
        </aside>

        <section className="editor panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Editor</span>
              <h2>Messages</h2>
            </div>
            <button
              type="button"
              className="delete-button"
              disabled={project.messages.length <= 1}
              onClick={removeMessage}
            >
              Delete
            </button>
          </div>

          <div className="form-grid project-fields">
            <label className="wide">
              Thread subject
              <input
                value={project.subject}
                onChange={(event) =>
                  patchProject({ subject: event.target.value })
                }
              />
            </label>
            <label>
              Mailbox owner
              <input
                value={project.mailboxName}
                onChange={(event) =>
                  patchProject({ mailboxName: event.target.value })
                }
              />
            </label>
            <label>
              Mailbox email
              <input
                type="email"
                value={project.mailboxEmail}
                onChange={(event) =>
                  patchProject({ mailboxEmail: event.target.value })
                }
              />
            </label>
            <label className="wide">
              PDF document title
              <input
                value={project.pdfTitle}
                placeholder="Mailframe document"
                onChange={(event) =>
                  patchProject({
                    pdfTitle: event.target.value,
                  })
                }
              />
            </label>
          </div>

          <div className="form-grid print-fields">
            <div className="wide print-fields-heading">
              <span className="eyebrow">Print</span>
              <h3>Print header and footer</h3>
            </div>
            <label className="wide">
              Header — left
              <input
                value={project.printHeaderLeft}
                onChange={(event) =>
                  patchProject({ printHeaderLeft: event.target.value })
                }
              />
            </label>
            <label className="wide">
              Header — right URL
              <input
                value={project.printHeaderRight}
                onChange={(event) =>
                  patchProject({ printHeaderRight: event.target.value })
                }
              />
            </label>
            <label className="wide">
              Footer — left
              <input
                value={project.printFooterLeft}
                placeholder="optional"
                onChange={(event) =>
                  patchProject({ printFooterLeft: event.target.value })
                }
              />
            </label>
            <label className="wide">
              Footer — right
              <input
                value={project.printFooterRight}
                placeholder="Leave empty for current print date"
                onChange={(event) =>
                  patchProject({ printFooterRight: event.target.value })
                }
              />
            </label>
            <label className="check-row wide">
              <input
                type="checkbox"
                checked={project.showQuotedText}
                onChange={(event) =>
                  patchProject({ showQuotedText: event.target.checked })
                }
              />
              Include quoted text in PDF (hidden by default)
            </label>
          </div>

          {selected && (
            <div className="form-grid message-fields">
              <label>
                Sender name
                <input
                  value={selected.senderName}
                  onChange={(event) =>
                    patchMessage({ senderName: event.target.value })
                  }
                />
              </label>
              <label>
                Sender email
                <input
                  type="email"
                  value={selected.senderEmail}
                  onChange={(event) =>
                    patchMessage({ senderEmail: event.target.value })
                  }
                />
              </label>
              <label>
                Recipient name
                <input
                  value={selected.recipientName}
                  onChange={(event) =>
                    patchMessage({ recipientName: event.target.value })
                  }
                />
              </label>
              <label>
                Recipient email
                <input
                  type="email"
                  value={selected.recipientEmail}
                  onChange={(event) =>
                    patchMessage({ recipientEmail: event.target.value })
                  }
                />
              </label>
              <label>
                Date and time
                <input
                  type="datetime-local"
                  value={selected.date}
                  onChange={(event) =>
                    patchMessage({ date: event.target.value })
                  }
                />
              </label>
              <label>
                Cc
                <input
                  type="email"
                  value={selected.cc}
                  placeholder="optional"
                  onChange={(event) => patchMessage({ cc: event.target.value })}
                />
              </label>
              <label className="wide">
                Message body
                <textarea
                  rows={8}
                  value={selected.body}
                  onChange={(event) =>
                    patchMessage({ body: event.target.value })
                  }
                />
              </label>
              <label className="wide">
                Signature
                <textarea
                  rows={4}
                  value={selected.signature}
                  onChange={(event) =>
                    patchMessage({ signature: event.target.value })
                  }
                />
              </label>

              <div className="attachments-editor wide">
                <div className="attachments-editor-head">
                  <span>Attachments ({selectedAttachments.length})</span>
                  <button type="button" onClick={addAttachment}>
                    Add attachment
                  </button>
                </div>
                {selectedAttachments.length === 0 ? (
                  <p className="attachments-empty">
                    No attachments. Add files as name, size, and type only.
                  </p>
                ) : (
                  <div className="attachments-editor-list">
                    {selectedAttachments.map((attachment) => (
                      <div className="attachment-row" key={attachment.id}>
                        <div className="attachment-editor-preview">
                          <FileIcon type={attachment.type} />
                        </div>
                        <label>
                          File name
                          <input
                            value={attachment.name}
                            placeholder="e.g. Invoice.pdf"
                            onChange={(event) =>
                              updateAttachment(attachment.id, {
                                name: event.target.value,
                              })
                            }
                            onBlur={() => normalizeAttachmentField(attachment)}
                          />
                        </label>
                        <label>
                          File size
                          <input
                            value={attachment.size}
                            placeholder="240 KB"
                            onChange={(event) =>
                              updateAttachment(attachment.id, {
                                size: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          File type
                          <select
                            value={attachment.type}
                            onChange={(event) =>
                              updateAttachment(attachment.id, {
                                type: event.target.value as AttachmentType,
                                name: normalizeFilename(
                                  attachment.name,
                                  event.target.value as AttachmentType,
                                ),
                              })
                            }
                          >
                            {ATTACHMENT_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {ATTACHMENT_TYPE_LABELS[type]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="attachment-remove"
                          onClick={() => removeAttachment(attachment.id)}
                          title="Delete attachment"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="synthetic-row wide">
                <div>
                  <span>Synthetic Message-ID</span>
                  <code>{selected.messageId}</code>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    patchMessage({
                      messageId: makeMessageId(selected.senderEmail),
                    })
                  }
                >
                  Regenerate
                </button>
              </div>

              <label className="check-row wide">
                <input
                  type="checkbox"
                  checked={selected.quotePrevious}
                  onChange={(event) =>
                    patchMessage({ quotePrevious: event.target.checked })
                  }
                />
                Quote previous message
              </label>
            </div>
          )}
        </section>

        <section className="preview-wrap">
          <div className="preview-toolbar">
            <div>
              <span className="eyebrow">Preview</span>
              <span className="paper-size">Letter · 612 × 792 pt</span>
            </div>
            <select
              aria-label="Date language"
              value={project.locale}
              onChange={(event) =>
                patchProject({
                  locale: event.target.value as Project["locale"],
                })
              }
            >
              <option value="en-GB">English dates</option>
              <option value="de-DE">German dates</option>
              <option value="uk-UA">Ukrainian dates</option>
            </select>
          </div>

          <div className="preview-sheet">
            <article className="print-document">
              <table className="print-flow-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <div className="print-page-header">
                        <span className="print-header-left">
                          {project.printHeaderLeft}
                        </span>
                        <span className="print-header-right">
                          {project.printHeaderRight}
                        </span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <div className="gmail-content">
                        <header className="gmail-header">
                          <div className="gmail-wordmark">
                            <img
                              src="/gmail-logo.png"
                              alt=""
                              className="gmail-logo"
                            />
                            <strong>Gmail</strong>
                          </div>
                          <Person
                            name={project.mailboxName}
                            email={project.mailboxEmail}
                            strong
                          />
                        </header>

                        <div className="thread-title">
                          <h2>{project.subject || "No subject"}</h2>
                          <p>{project.messages.length} messages</p>
                        </div>

                        {orderedMessages.map((message, index) => {
                          const previous = orderedMessages[index - 1];
                          const attachments = message.attachments ?? [];
                          return (
                            <section className="printed-message" key={message.id}>
                              <div className="printed-meta">
                                <div>
                                  <Person
                                    name={message.senderName}
                                    email={message.senderEmail}
                                    strong
                                  />
                                  <p>
                                    To:{" "}
                                    <Person
                                      name={message.recipientName}
                                      email={message.recipientEmail}
                                    />
                                  </p>
                                  {message.cc ? <p>Cc: {message.cc}</p> : null}
                                </div>
                                <time>
                                  {formatDate(message.date, project.locale)}
                                </time>
                              </div>

                              <div className="printed-body">
                                <p>{message.body}</p>
                                <p className="signature">
                                  {message.signature}
                                </p>
                              </div>

                              {attachments.length > 0 ? (
                                <div className="attachments-list">
                                  {attachments.map((attachment) => (
                                    <div
                                      className="attachment-card"
                                      key={attachment.id}
                                    >
                                      <FileIcon type={attachment.type} />
                                      <span>
                                        <strong>
                                          {compactPdfFilename(attachment.name, 34)}
                                        </strong>
                                        {formatAttachmentSize(attachment.size) ? (
                                          <small>
                                            {formatAttachmentSize(attachment.size)}
                                          </small>
                                        ) : null}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : null}

                              {message.quotePrevious ? (
                                <div className="quote-hidden">
                                  {project.showQuotedText && previous
                                    ? `[Quoted text available in editor: ${previous.senderName}]`
                                    : "[Quoted text hidden]"}
                                </div>
                              ) : null}
                            </section>
                          );
                        })}
                      </div>

                      <div className="print-page-footer">
                        <div className="print-footer-row">
                          <span className="print-footer-left">
                            {project.printFooterLeft}
                          </span>
                          <span className="print-footer-right">
                            {project.printFooterRight.trim()
                              ? project.printFooterRight
                              : formatPrintStamp(project.locale)}
                          </span>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </article>
          </div>
        </section>
      </div>
    </main>
  );
}
