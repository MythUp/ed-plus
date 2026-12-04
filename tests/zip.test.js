"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const zip = require("../zip.js");

function read16(bytes, offset) {
  return bytes[offset] | bytes[offset + 1] << 8;
}

function read32(bytes, offset) {
  return (bytes[offset] | bytes[offset + 1] << 8 |
    bytes[offset + 2] << 16 | bytes[offset + 3] << 24) >>> 0;
}

test("creates a valid ZIP containing multiple stored files", function () {
  const archive = zip.createZip([
    { name: "cours.txt", data: new TextEncoder().encode("lesson") },
    { name: "devoir.py", data: new TextEncoder().encode("print(1)") }
  ]);
  const decoder = new TextDecoder();
  let offset = 0;
  const entries = [];

  while (read32(archive, offset) === 0x04034b50) {
    const size = read32(archive, offset + 18);
    const nameLength = read16(archive, offset + 26);
    const extraLength = read16(archive, offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    entries.push({
      name: decoder.decode(archive.subarray(nameStart, nameStart + nameLength)),
      data: decoder.decode(archive.subarray(dataStart, dataStart + size))
    });
    offset = dataStart + size;
  }

  assert.deepEqual(entries, [
    { name: "cours.txt", data: "lesson" },
    { name: "devoir.py", data: "print(1)" }
  ]);
  assert.equal(read32(archive, offset), 0x02014b50);
  const endRecord = archive.length - 22;
  assert.equal(read32(archive, endRecord), 0x06054b50);
  assert.equal(read16(archive, endRecord + 10), 2);
});

test("sanitizes ZIP entry names and keeps duplicate filenames distinct", function () {
  const archive = zip.createZip([
    { name: "../cours.txt", data: new Uint8Array() },
    { name: "../cours.txt", data: new Uint8Array() }
  ]);
  const decoder = new TextDecoder();
  const firstNameLength = read16(archive, 26);
  const firstName = decoder.decode(archive.subarray(30, 30 + firstNameLength));
  const secondOffset = 30 + firstNameLength;
  const secondHeader = secondOffset;
  const secondNameLength = read16(archive, secondHeader + 26);
  const secondNameStart = secondHeader + 30;
  const secondName = decoder.decode(archive.subarray(secondNameStart, secondNameStart + secondNameLength));

  assert.equal(firstName, ".._cours.txt");
  assert.equal(secondName, ".._cours (2).txt");
});
