import pako from 'pako';
 export function decodeFromHash(hash: string) {
  try {
    const bin = atob(hash);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return pako.inflate(bytes, { to: 'string' });
  } catch { return null; }
}