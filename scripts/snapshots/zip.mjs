import { deflateRawSync, inflateRawSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let remainder = value;
  for (let bit = 0; bit < 8; bit++) remainder = remainder & 1 ? 0xedb88320 ^ (remainder >>> 1) : remainder >>> 1;
  return remainder >>> 0;
});

export function crc32(buffer) {
  let checksum = 0xffffffff;
  for (const byte of buffer) checksum = crcTable[(checksum ^ byte) & 255] ^ (checksum >>> 8);
  return (checksum ^ 0xffffffff) >>> 0;
}

function safeName(name) {
  return name.startsWith('project_snapshot/') && !name.includes('\\') && !name.includes(':') &&
    !name.includes('\0') && name.split('/').every((part) => part && part !== '.' && part !== '..');
}

export function createZip(entries, createdAt) {
  if (entries.size > 65535) throw new Error('ZIP64 is not supported.');
  const localParts = [];
  const centralParts = [];
  const dosTime = (createdAt.getUTCHours() << 11) | (createdAt.getUTCMinutes() << 5) | (createdAt.getUTCSeconds() >> 1);
  const dosDate = ((Math.max(1980, createdAt.getUTCFullYear()) - 1980) << 9) | ((createdAt.getUTCMonth() + 1) << 5) | createdAt.getUTCDate();
  let offset = 0;
  for (const [name, data] of entries) {
    if (!safeName(name)) throw new Error('Unsafe ZIP entry name.');
    const encodedName = Buffer.from(name, 'utf8');
    if (encodedName.length > 65535) throw new Error('ZIP entry name is too long.');
    const compressed = deflateRawSync(data);
    const checksum = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(dosTime, 10);
    header.writeUInt16LE(dosDate, 12);
    header.writeUInt32LE(checksum, 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(encodedName.length, 26);
    localParts.push(header, encodedName, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    header.copy(central, 6, 4, 30);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, encodedName);
    offset += header.length + encodedName.length + compressed.length;
    if (offset > 0xffffffff) throw new Error('ZIP64 is not supported.');
  }
  const directory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.size, 8);
  end.writeUInt16LE(entries.size, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, directory, end]);
}

export function readZip(buffer) {
  const end = buffer.length - 22;
  if (end < 0 || buffer.readUInt32LE(end) !== 0x06054b50) throw new Error('Invalid ZIP end record.');
  const count = buffer.readUInt16LE(end + 10);
  const directorySize = buffer.readUInt32LE(end + 12);
  const directoryOffset = buffer.readUInt32LE(end + 16);
  if (directoryOffset + directorySize !== end || buffer.readUInt16LE(end + 8) !== count) throw new Error('Invalid ZIP directory.');
  const entries = new Map();
  let position = directoryOffset;
  for (let index = 0; index < count; index++) {
    if (position + 46 > end || buffer.readUInt32LE(position) !== 0x02014b50) throw new Error('Invalid ZIP directory entry.');
    const nameLength = buffer.readUInt16LE(position + 28);
    const extraLength = buffer.readUInt16LE(position + 30);
    const commentLength = buffer.readUInt16LE(position + 32);
    const offset = buffer.readUInt32LE(position + 42);
    const compressedSize = buffer.readUInt32LE(position + 20);
    const size = buffer.readUInt32LE(position + 24);
    const checksum = buffer.readUInt32LE(position + 16);
    const name = buffer.subarray(position + 46, position + 46 + nameLength).toString('utf8');
    if (!safeName(name) || entries.has(name)) throw new Error('Unsafe or duplicate ZIP entry.');
    if (offset + 30 > directoryOffset || buffer.readUInt32LE(offset) !== 0x04034b50) throw new Error('Invalid ZIP local header.');
    if (buffer.readUInt16LE(offset + 8) !== 8 || buffer.readUInt16LE(position + 10) !== 8) throw new Error('Unsupported ZIP compression.');
    if (buffer.readUInt16LE(offset + 26) !== nameLength || buffer.readUInt32LE(offset + 18) !== compressedSize || buffer.readUInt32LE(offset + 22) !== size || buffer.readUInt32LE(offset + 14) !== checksum) throw new Error('ZIP header mismatch.');
    if (buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8') !== name) throw new Error('ZIP name mismatch.');
    const start = offset + 30 + nameLength + buffer.readUInt16LE(offset + 28);
    if (start + compressedSize > directoryOffset || size > 10 * 1024 * 1024) throw new Error('Invalid ZIP data bounds.');
    const data = inflateRawSync(buffer.subarray(start, start + compressedSize), { maxOutputLength: 10 * 1024 * 1024 });
    if (data.length !== size || crc32(data) !== checksum) throw new Error('ZIP CRC/size mismatch.');
    entries.set(name, data);
    position += 46 + nameLength + extraLength + commentLength;
  }
  if (position !== end) throw new Error('ZIP directory size mismatch.');
  return entries;
}
