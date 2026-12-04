(function (root) {
  "use strict";

  const crcTable = new Uint32Array(256);
  for (let index = 0; index < crcTable.length; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    crcTable[index] = value >>> 0;
  }

  function write16(bytes, offset, value) {
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = value >>> 8 & 0xff;
  }

  function write32(bytes, offset, value) {
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = value >>> 8 & 0xff;
    bytes[offset + 2] = value >>> 16 & 0xff;
    bytes[offset + 3] = value >>> 24 & 0xff;
  }

  function getCrc32(bytes) {
    let crc = 0xffffffff;
    for (let index = 0; index < bytes.length; index += 1) {
      crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ crc >>> 8;
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function getBytes(value) {
    if (value instanceof Uint8Array) {
      return value;
    }
    if (value instanceof ArrayBuffer) {
      return new Uint8Array(value);
    }
    throw new TypeError("ZIP entry data must be a Uint8Array or ArrayBuffer.");
  }

  function getUniqueFilename(filename, index, usedNames) {
    let safeName = String(filename)
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
      .replace(/[. ]+$/g, "")
      .trim();
    if (!safeName || safeName === "." || safeName === "..") {
      safeName = "piece-jointe-" + index;
    }

    const extensionIndex = safeName.lastIndexOf(".");
    const stem = extensionIndex > 0 ? safeName.slice(0, extensionIndex) : safeName;
    const extension = extensionIndex > 0 ? safeName.slice(extensionIndex) : "";
    let uniqueName = safeName;
    let suffix = 2;
    while (usedNames.has(uniqueName.toLowerCase())) {
      uniqueName = stem + " (" + suffix + ")" + extension;
      suffix += 1;
    }
    usedNames.add(uniqueName.toLowerCase());
    return uniqueName;
  }

  function createZip(entries) {
    if (!Array.isArray(entries) || entries.length === 0 || entries.length > 0xffff) {
      throw new RangeError("A ZIP archive needs between 1 and 65535 entries.");
    }

    const date = new Date();
    const dosTime = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1;
    const dosDate = Math.max(0, date.getFullYear() - 1980) << 9 |
      (date.getMonth() + 1) << 5 | date.getDate();
    const encoder = new TextEncoder();
    const usedNames = new Set();
    const localParts = [];
    const centralParts = [];
    let localOffset = 0;
    let centralSize = 0;

    entries.forEach(function (entry, index) {
      if (!entry || typeof entry.name !== "string") {
        throw new TypeError("Each ZIP entry needs a filename.");
      }

      const nameBytes = encoder.encode(getUniqueFilename(entry.name, index + 1, usedNames));
      const data = getBytes(entry.data);
      if (nameBytes.length > 0xffff || data.length > 0xffffffff) {
        throw new RangeError("A ZIP entry exceeds the supported size.");
      }

      const crc = getCrc32(data);
      const localHeader = new Uint8Array(30);
      write32(localHeader, 0, 0x04034b50);
      write16(localHeader, 4, 20);
      write16(localHeader, 6, 0x0800);
      write16(localHeader, 8, 0);
      write16(localHeader, 10, dosTime);
      write16(localHeader, 12, dosDate);
      write32(localHeader, 14, crc);
      write32(localHeader, 18, data.length);
      write32(localHeader, 22, data.length);
      write16(localHeader, 26, nameBytes.length);
      write16(localHeader, 28, 0);
      localParts.push(localHeader, nameBytes, data);

      const centralHeader = new Uint8Array(46);
      write32(centralHeader, 0, 0x02014b50);
      write16(centralHeader, 4, 20);
      write16(centralHeader, 6, 20);
      write16(centralHeader, 8, 0x0800);
      write16(centralHeader, 10, 0);
      write16(centralHeader, 12, dosTime);
      write16(centralHeader, 14, dosDate);
      write32(centralHeader, 16, crc);
      write32(centralHeader, 20, data.length);
      write32(centralHeader, 24, data.length);
      write16(centralHeader, 28, nameBytes.length);
      write16(centralHeader, 30, 0);
      write16(centralHeader, 32, 0);
      write16(centralHeader, 34, 0);
      write16(centralHeader, 36, 0);
      write32(centralHeader, 38, 0);
      write32(centralHeader, 42, localOffset);
      centralParts.push(centralHeader, nameBytes);

      localOffset += localHeader.length + nameBytes.length + data.length;
      centralSize += centralHeader.length + nameBytes.length;
      if (localOffset > 0xffffffff || centralSize > 0xffffffff) {
        throw new RangeError("The ZIP archive exceeds the supported size.");
      }
    });

    const endRecord = new Uint8Array(22);
    write32(endRecord, 0, 0x06054b50);
    write16(endRecord, 4, 0);
    write16(endRecord, 6, 0);
    write16(endRecord, 8, entries.length);
    write16(endRecord, 10, entries.length);
    write32(endRecord, 12, centralSize);
    write32(endRecord, 16, localOffset);
    write16(endRecord, 20, 0);

    const parts = localParts.concat(centralParts, [endRecord]);
    const result = new Uint8Array(parts.reduce(function (size, part) {
      return size + part.length;
    }, 0));
    let offset = 0;
    parts.forEach(function (part) {
      result.set(part, offset);
      offset += part.length;
    });
    return result;
  }

  const zip = Object.freeze({ createZip: createZip });
  root.EdPlusZip = zip;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = zip;
  }
})(globalThis);
