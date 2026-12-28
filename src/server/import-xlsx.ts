import JSZip from "jszip";
import { SaxesParser, type SaxesTagPlain } from "saxes";
import { posix } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { Readable } from "node:stream";
import { PublicError } from "./http-error";

// Read only workbook metadata, strings and the first worksheet. Uploads stay in memory.
export async function readWorksheet(
  bytes: Buffer,
  add: (row: number, cells: string[]) => void,
) {
  const zip = await JSZip.loadAsync(bytes),
    strings: string[] = [];
  let expanded = 0;
  async function xml(
    path: string,
    open: (tag: SaxesTagPlain) => void,
    close?: (tag: SaxesTagPlain) => void,
    text?: (v: string) => void,
  ) {
    const entry = zip.file(path);
    if (!entry) throw new PublicError("Incomplete XLSX workbook.");
    const parser = new SaxesParser(),
      decoder = new StringDecoder("utf8"),
      source = entry.nodeStream("nodebuffer"),
      stream = new Readable().wrap(source);
    parser.on("opentag", open);
    if (close) parser.on("closetag", close);
    if (text) parser.on("text", text);
    parser.on("doctype", () => {
      throw new PublicError("Unsupported workbook XML.");
    });
    try {
      for await (const chunk of stream) {
        expanded += chunk.length;
        if (expanded > 128 * 1024 * 1024)
          throw new PublicError(
            "Workbook expands beyond the import memory limit. Split its first sheet.",
          );
        parser.write(decoder.write(chunk));
      }
      parser.write(decoder.end()).close();
    } finally {
      stream.destroy();
      (source as Readable).destroy();
    }
  }
  const local = (name: string) => name.split(":").pop();
  let firstId = "",
    target = "";
  await xml("xl/workbook.xml", (t) => {
    if (local(t.name) === "sheet" && !firstId) firstId = t.attributes["r:id"];
  });
  await xml("xl/_rels/workbook.xml.rels", (t) => {
    if (
      t.attributes.Id === firstId &&
      t.attributes.Type?.endsWith("/worksheet") &&
      t.attributes.TargetMode !== "External"
    )
      target = t.attributes.Target;
  });
  if (!target)
    throw new PublicError("Choose a workbook with a data worksheet first.");
  let value = "",
    collect = false;
  function append(s: string) {
    if (collect) {
      value += s;
      if (value.length > 4000)
        throw new PublicError("A cell exceeds 4,000 characters.");
    }
  }
  if (zip.file("xl/sharedStrings.xml"))
    await xml(
      "xl/sharedStrings.xml",
      (t) => {
        if (local(t.name) === "si") value = "";
        if (local(t.name) === "t") collect = true;
      },
      (t) => {
        if (local(t.name) === "t") collect = false;
        if (local(t.name) === "si") strings.push(value);
      },
      append,
    );
  let cells: string[] = [],
    row = 0,
    col = 0,
    type = "";
  const sheetPath = target.startsWith("/")
    ? target.slice(1)
    : posix.join("xl", target);
  await xml(
    sheetPath,
    (t) => {
      switch (local(t.name)) {
        case "row":
          row = Number(t.attributes.r) || row + 1;
          cells = [];
          break;
        case "c": {
          const ref = t.attributes.r?.match(/^([A-Z]+)\d+$/);
          col = ref
            ? [...ref[1]].reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0) - 1
            : cells.length;
          if (col >= 100) throw new PublicError("Use at most 100 columns.");
          value = "";
          type = t.attributes.t;
          break;
        }
        case "t":
        case "v":
          collect = true;
          break;
      }
    },
    (t) => {
      switch (local(t.name)) {
        case "t":
        case "v":
          collect = false;
          break;
        case "c":
          cells[col] = type === "s" ? (strings[Number(value)] ?? "") : value;
          break;
        case "row":
          add(
            row,
            Array.from(cells, (v) => v ?? ""),
          );
          break;
      }
    },
    append,
  );
}
