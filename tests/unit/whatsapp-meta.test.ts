import { afterEach, expect, it, vi } from "vitest";
import {
  verifyMeta,
  metaSender,
  metaFailure,
} from "../../scripts/whatsapp/meta.mjs";
import { renderWa, waHindi, type WhatsAppSender } from "@/lib/wa-messages";
afterEach(() => vi.unstubAllGlobals());
it("verifies ownership, maps approved document templates and sends a PDF with positional body values", async () => {
  const cfg = {
      number: "12345",
      waba: "45678",
      token: "test",
      secret: "test-secret",
    },
    template = {
      name: "result",
      language: "en",
      status: "APPROVED",
      category: "UTILITY",
      components: [
        { type: "HEADER", format: "DOCUMENT" },
        { type: "BODY", text: "{{1}} {{2}} {{3}}" },
      ],
    };
  const responses = [
    { data: [{ id: "12345" }] },
    { data: [template, { ...template, status: "REJECTED" }] },
    { id: "media1" },
    { messages: [{ id: "wa-id" }] },
  ];
  const mock = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json(responses.shift()),
  );
  vi.stubGlobal("fetch", mock);
  const templates = await verifyMeta(cfg);
  expect(templates).toHaveLength(1);
  const sender: WhatsAppSender = metaSender(cfg, templates[0]);
  expect(
    await sender.send({
      phone: "+91 9876543210",
      body: "",
      pdf: Buffer.from("%PDF"),
      patient: "P",
      lab: "L",
      link: "https://example.test/r/sample",
    }),
  ).toBe("wa-id");
  expect(mock.mock.calls[2][1].body).toBeInstanceOf(FormData);
  const payload = JSON.parse(String(mock.mock.calls[3][1].body));
  expect(payload.to).toBe("919876543210");
  expect(payload.template.components[0].parameters[0].document.id).toBe(
    "media1",
  );
  expect(
    payload.template.components[1].parameters.map(
      (x: { text: string }) => x.text,
    ),
  ).toEqual(["P", "L", "https://example.test/r/sample"]);
  expect(metaFailure(190)).toContain("token");
  expect(renderWa(waHindi, "A", "B", "secure-link")).toContain("secure-link");
});
