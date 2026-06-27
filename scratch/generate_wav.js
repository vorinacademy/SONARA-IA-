import fs from 'fs';

function generateWav(filename, durationSeconds = 3, sampleRate = 16000) {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const numSamples = sampleRate * durationSeconds;
  const subChunk2Size = numSamples * blockAlign;
  const chunkSize = 36 + subChunk2Size;

  const header = Buffer.alloc(44);

  // RIFF identifier
  header.write('RIFF', 0);
  // file length minus RIFF and WAVE headers
  header.writeUInt32LE(chunkSize, 4);
  // RIFF type
  header.write('WAVE', 8);
  // format chunk identifier
  header.write('fmt ', 12);
  // format chunk length
  header.writeUInt32LE(16, 16);
  // sample format (raw)
  header.writeUInt16LE(1, 20);
  // channel count
  header.writeUInt16LE(numChannels, 22);
  // sample rate
  header.writeUInt32LE(sampleRate, 24);
  // byte rate (sample rate * block align)
  header.writeUInt32LE(byteRate, 28);
  // block align (channel count * bytes per sample)
  header.writeUInt16LE(blockAlign, 32);
  // bits per sample
  header.writeUInt16LE(bitsPerSample, 34);
  // data chunk identifier
  header.write('data', 36);
  // data chunk length
  header.writeUInt32LE(subChunk2Size, 40);

  const data = Buffer.alloc(subChunk2Size);
  // Generate a 440 Hz sine wave
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sampleValue = Math.sin(2 * Math.PI * 440 * t);
    // Scale to 16-bit signed integer range
    const intValue = Math.floor(sampleValue * 32767);
    data.writeInt16LE(intValue, i * 2);
  }

  const fileBuffer = Buffer.concat([header, data]);
  fs.writeFileSync(filename, fileBuffer);
  console.log(`Generated WAV file: ${filename} (${fileBuffer.length} bytes, ${durationSeconds}s)`);
}

generateWav('c:/Users/eumar/OneDrive/Desktop/SONARA IA/scratch/test.wav');
