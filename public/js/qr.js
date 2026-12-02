const VERSION = 7;
const SIZE = VERSION * 4 + 17;
const DATA_CODEWORDS = 156;
const EC_CODEWORDS_PER_BLOCK = 20;

function multiply(a, b) {
  let result = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    if ((b >>> bit) & 1) result ^= a;
  }
  return result;
}

function power(exponent) {
  let value = 1;
  for (let index = 0; index < exponent; index += 1) value = multiply(value, 2);
  return value;
}

function generatorPolynomial(degree) {
  let polynomial = [1];
  for (let index = 0; index < degree; index += 1) {
    const next = Array(polynomial.length + 1).fill(0);
    for (let position = 0; position < polynomial.length; position += 1) {
      next[position] ^= polynomial[position];
      next[position + 1] ^= multiply(polynomial[position], power(index));
    }
    polynomial = next;
  }
  return polynomial;
}

function appendBits(bits, value, length) {
  for (let index = length - 1; index >= 0; index -= 1) bits.push((value >>> index) & 1);
}

function createDataCodewords(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 154) throw new RangeError('QR ticket token is too long');
  const bits = [];
  appendBits(bits, 0b0100, 4);
  appendBits(bits, bytes.length, 8);
  for (const byte of bytes) appendBits(bits, byte, 8);
  appendBits(bits, 0, Math.min(4, DATA_CODEWORDS * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let index = 0; index < bits.length; index += 8) {
    data.push(bits.slice(index, index + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  }
  for (let pad = 0; data.length < DATA_CODEWORDS; pad += 1) data.push(pad % 2 ? 0x11 : 0xec);
  return data;
}

function errorCorrection(data) {
  const blockLength = DATA_CODEWORDS / 2;
  const blocks = [data.slice(0, blockLength), data.slice(blockLength)];
  const generator = generatorPolynomial(EC_CODEWORDS_PER_BLOCK);
  const parity = blocks.map((block) => {
    const result = Array(EC_CODEWORDS_PER_BLOCK).fill(0);
    for (const byte of block) {
      const factor = byte ^ result[0];
      result.shift();
      result.push(0);
      for (let index = 0; index < result.length; index += 1) {
        result[index] ^= multiply(generator[index + 1], factor);
      }
    }
    return result;
  });
  const result = [];
  for (let index = 0; index < blockLength; index += 1) {
    result.push(blocks[0][index], blocks[1][index]);
  }
  for (let index = 0; index < EC_CODEWORDS_PER_BLOCK; index += 1) {
    result.push(parity[0][index], parity[1][index]);
  }
  return result;
}

function formatBits(mask) {
  const value = (0b01 << 3) | mask;
  let remainder = value << 10;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if ((remainder >>> bit) & 1) remainder ^= 0x537 << (bit - 10);
  }
  return ((value << 10) | remainder) ^ 0x5412;
}

export function encodeQr(text) {
  if (typeof text !== 'string' || text.length === 0) throw new TypeError('QR content must be non-empty text');
  const modules = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const reserved = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const setFunction = (row, column, dark) => {
    if (row < 0 || column < 0 || row >= SIZE || column >= SIZE) return;
    modules[row][column] = dark;
    reserved[row][column] = true;
  };
  const finder = (top, left) => {
    for (let row = -1; row <= 7; row += 1) {
      for (let column = -1; column <= 7; column += 1) {
        const distance = Math.max(Math.abs(row - 3), Math.abs(column - 3));
        setFunction(top + row, left + column, distance !== 2 && distance !== 4);
      }
    }
  };
  finder(0, 0);
  finder(0, SIZE - 7);
  finder(SIZE - 7, 0);

  const alignmentPositions = [6, 22, 38];
  for (const row of alignmentPositions) {
    for (const column of alignmentPositions) {
      if (reserved[row][column]) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFunction(row + dy, column + dx, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  for (let index = 8; index < SIZE - 8; index += 1) {
    if (!reserved[6][index]) setFunction(6, index, index % 2 === 0);
    if (!reserved[index][6]) setFunction(index, 6, index % 2 === 0);
  }
  let versionRemainder = VERSION << 12;
  for (let bit = 17; bit >= 12; bit -= 1) {
    if ((versionRemainder >>> bit) & 1) versionRemainder ^= 0x1f25 << (bit - 12);
  }
  const versionBits = (VERSION << 12) | versionRemainder;
  for (let bit = 0; bit < 18; bit += 1) {
    const dark = ((versionBits >>> bit) & 1) !== 0;
    const row = Math.floor(bit / 3);
    const column = SIZE - 11 + (bit % 3);
    setFunction(row, column, dark);
    setFunction(column, row, dark);
  }
  setFunction(4 * VERSION + 9, 8, true);

  const format = formatBits(0);
  for (let bit = 0; bit < 15; bit += 1) {
    const dark = ((format >>> bit) & 1) !== 0;
    if (bit < 6) setFunction(bit, 8, dark);
    else if (bit < 8) setFunction(bit + 1, 8, dark);
    else if (bit === 8) setFunction(8, 7, dark);
    else setFunction(8, 14 - bit, dark);
    if (bit < 8) setFunction(8, SIZE - 1 - bit, dark);
    else setFunction(SIZE - 15 + bit, 8, dark);
  }

  const codewords = errorCorrection(createDataCodewords(text));
  const bits = codewords.flatMap((byte) => Array.from({ length: 8 }, (_, index) => (byte >>> (7 - index)) & 1));
  let bitIndex = 0;
  let upward = true;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right -= 1;
    for (let offset = 0; offset < SIZE; offset += 1) {
      const row = upward ? SIZE - 1 - offset : offset;
      for (let side = 0; side < 2; side += 1) {
        const column = right - side;
        if (reserved[row][column]) continue;
        const bit = bits[bitIndex++] ?? 0;
        modules[row][column] = Boolean(bit ^ ((row + column) % 2 === 0 ? 1 : 0));
      }
    }
    upward = !upward;
  }
  return modules;
}

export function renderQr(canvas, text, size = 240) {
  const matrix = encodeQr(text);
  const quietZone = 4;
  const extent = matrix.length + quietZone * 2;
  const scale = size / extent;
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size, size);
  context.fillStyle = '#000';
  for (let row = 0; row < matrix.length; row += 1) {
    for (let column = 0; column < matrix.length; column += 1) {
      if (matrix[row][column]) {
        context.fillRect((column + quietZone) * scale, (row + quietZone) * scale, Math.ceil(scale), Math.ceil(scale));
      }
    }
  }
  return matrix;
}
