// MT19937, integer seed expansion and rejection sampling used by Python's random.Random.
export class StudyRandom {
  private state = new Uint32Array(624);
  private index = 624;
  constructor(seed: number) {
    const key = [seed >>> 0];
    if (seed >= 2 ** 32) key.push(Math.floor(seed / 2 ** 32));
    const s = this.state;
    s[0] = 19650218;
    for (let i = 1; i < 624; i++)
      s[i] = Math.imul(1812433253, s[i - 1] ^ (s[i - 1] >>> 30)) + i;
    let i = 1,
      j = 0;
    for (let k = 0; k < 624; k++) {
      s[i] =
        (s[i] ^ Math.imul(s[i - 1] ^ (s[i - 1] >>> 30), 1664525)) + key[j] + j;
      if (++i === 624) {
        s[0] = s[623];
        i = 1;
      }
      j = (j + 1) % key.length;
    }
    for (let k = 0; k < 623; k++) {
      s[i] = (s[i] ^ Math.imul(s[i - 1] ^ (s[i - 1] >>> 30), 1566083941)) - i;
      if (++i === 624) {
        s[0] = s[623];
        i = 1;
      }
    }
    s[0] = 0x80000000;
  }
  private word() {
    const s = this.state;
    if (this.index === 624) {
      for (let i = 0; i < 624; i++) {
        const y = (s[i] & 0x80000000) | (s[(i + 1) % 624] & 0x7fffffff);
        s[i] = s[(i + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.index = 0;
    }
    let y = s[this.index++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> 0;
  }
  random() {
    return (
      ((this.word() >>> 5) * 67108864 + (this.word() >>> 6)) / 9007199254740992
    );
  }
  below(n: number) {
    const bits = 32 - Math.clz32(n);
    let x;
    do {
      x = this.word() >>> (32 - bits);
    } while (x >= n);
    return x;
  }
  shuffle<T>(items: T[]) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.below(i + 1);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
}
