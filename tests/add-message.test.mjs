import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const createLocalId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const makeMessageId = () =>
  `${createLocalId().replaceAll("-", "").slice(0, 18)}@mock.local`;

function detectAttachmentType(name) {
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

function formatLocalDateTime(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function addMessageToProject(current) {
  const id = createLocalId();
  const messages = Array.isArray(current.messages) ? current.messages : [];
  const ordered = [...messages].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  const last = ordered.at(-1);
  const nextDate = new Date(last?.date || Date.now());
  if (Number.isNaN(nextDate.getTime())) nextDate.setTime(Date.now());
  nextDate.setMinutes(nextDate.getMinutes() + 5);
  const message = {
    id,
    senderName: last?.recipientName ?? "",
    senderEmail: last?.recipientEmail ?? "",
    recipientName: last?.senderName ?? "",
    recipientEmail: last?.senderEmail ?? "",
    cc: "",
    date: formatLocalDateTime(nextDate),
    body: "Hello,\n\n",
    signature: "Kind regards",
    quotePrevious: messages.length > 0,
    attachments: [],
    messageId: makeMessageId(),
  };
  return {
    project: { ...current, messages: [...messages, message] },
    selectedId: id,
    message,
  };
}

function migrateAttachment(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const size = typeof raw.size === "string" ? raw.size.trim() : "";
  if (!name) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : createLocalId(),
    name,
    size: size || "0 KB",
    type: raw.type || detectAttachmentType(name),
  };
}

const demo = {
  messages: [
    { id: "m1", date: "2026-07-07T15:02", senderName: "A", senderEmail: "a@example.com", recipientName: "B", recipientEmail: "b@example.com", attachments: [] },
    { id: "m2", date: "2026-07-07T15:10", senderName: "B", senderEmail: "b@example.com", recipientName: "A", recipientEmail: "a@example.com", attachments: [] },
    { id: "m3", date: "2026-07-07T15:21", senderName: "A", senderEmail: "a@example.com", recipientName: "B", recipientEmail: "b@example.com", attachments: [] },
  ],
};

test("Add message creates 4th and 5th messages", () => {
  const fourth = addMessageToProject(demo);
  assert.equal(fourth.project.messages.length, 4);
  assert.equal(fourth.selectedId, fourth.message.id);
  assert.deepEqual(fourth.message.attachments, []);
  assert.equal(Number.isNaN(new Date(fourth.message.date).getTime()), false);

  const fifth = addMessageToProject(fourth.project);
  assert.equal(fifth.project.messages.length, 5);
  assert.deepEqual(fifth.message.attachments, []);
  const saved = JSON.parse(JSON.stringify(fifth.project));
  assert.equal(saved.messages.length, 5);
});

test("attachment type detection and legacy migration", () => {
  assert.equal(detectAttachmentType("document.pdf"), "pdf");
  assert.equal(detectAttachmentType("letter.docx"), "docx");
  assert.equal(detectAttachmentType("schedule.xlsx"), "xlsx");
  const migrated = migrateAttachment({ name: "legacy.pdf", size: "12 KB" });
  assert.ok(migrated.id);
  assert.equal(migrated.type, "pdf");
  assert.equal(migrateAttachment(null), null);
});

test("page.tsx contains required capabilities", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(source, /type="button"/);
  assert.match(source, /aria-label="Add message"/);
  assert.match(source, /onClick=\{addMessage\}/);
  assert.match(source, /attachments:\s*\[\]/);
  assert.match(source, /Synthetic Message-ID/);
  assert.match(source, /Print header and footer/);
  assert.match(source, /printHeaderLeft/);
  assert.match(source, /src="\/gmail-logo\.png"/);
  assert.match(source, /item\.attachment/);
});
