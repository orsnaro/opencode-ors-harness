export function chunkPcm(pcm, chunkBytes = 2560) {
  if (chunkBytes <= 0) throw new Error("chunkBytes must be positive");
  const chunks = [];
  for (let offset = 0; offset < pcm.length; offset += chunkBytes) {
    chunks.push(pcm.subarray(offset, Math.min(offset + chunkBytes, pcm.length)));
  }
  return chunks;
}
