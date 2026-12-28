import { expect, it } from "vitest";
import { renderLabelHtml } from "../../src/server/print/label";
it("label uses Code128 accession with default 50 by 25 mm paper", async () => {
  const html = await renderLabelHtml({
    accession: "261117-0001",
    patientName: "Baby Patient",
    testCodes: ["CBC", "LFT"],
  });
  expect(html).toContain("size:50mm 25mm");
  expect(html).toContain("<svg");
  expect(html).toContain("261117-0001");
  expect(html).toContain("CBC");
  expect(html).toContain("LFT");
});
it("label escapes long Unicode names and validates paper dimensions", async () => {
  const html = await renderLabelHtml({
    accession: "261117-0002",
    patientName: "हेमंत <script>unsafe</script>",
    testCodes: ["HB"],
    widthMm: 60,
    heightMm: 30,
  });
  expect(html).toContain("हेमंत &lt;script&gt;");
  expect(html).not.toContain("<script>unsafe");
  await expect(
    renderLabelHtml({
      accession: "261117-0003",
      patientName: "Patient",
      testCodes: ["HB"],
      widthMm: -1,
    }),
  ).rejects.toThrow();
});
