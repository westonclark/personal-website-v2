---
title: "Part 1: Reading A WAVE File"
date: "2026-06-01"
description: "The RIFF/WAVE format, opening a file, and reading samples into buffers"
series: "Building An Audio Engine"
part: 1
---

Before building the engine, we need a way to read a `.wav` file into memory so we have data to pass around. I'm doing this by hand instead of using a library, so let's start by going over how a `.wav` file is laid out.

## The WAVE Format

The WAVE file format is a subset of Microsoft's `RIFF` format. A file starts out with a `RIFF` header, followed by a sequence of chunks, typically a `fmt` chunk that describes the format of the data, and a `data` chunk containing the actual audio data. Other chunks can store things like album artwork, artist/album/track names, or tempo/MIDI data.

The `RIFF` header is 12 bytes, and each chunk after has a 4-byte `chunkName`, a 4-byte `chunkSize`, then the actual chunk's data.

```
       __
      | "RIFF"      (4 bytes)       // RIFF title
RIFF  |  File Size  (4 bytes)       // File size
      | "WAVE"      (4 bytes)       // File format
       ‾‾
       __
      | "fmt "      (4 bytes)       // Chunk name
      | Chunk Size  (4 bytes)       // Chunk size
      | PCM Flags   (2 bytes)       // 1, 2, 3 or 65534
      | Channels    (2 bytes)       // Channel count
      | Sample Rate (4 bytes)       // Samples/second
      | Byte Rate   (4 bytes)       // Bytes per second
FMT   | Block Align (2 bytes)       // One audio frame length
      | Bits Per Sample (2 bytes)   // Bit Depth
      |  __
      | | Extension Size     (2 bytes)  // Optional extension
      | | Valid Bits/Sample  (2 bytes)
      | | Channel Mask       (4 bytes)  // Surround config
      | | Sub Format GUID    (16 bytes) // If PCM Flags = 65534
      |  ‾‾
       ‾‾
       __
      | "data"      (4 bytes)      // Chunk name
DATA  | Chunk Size  (4 bytes)      // Chunk size
      | Audio Data  (Chunk Size bytes)
       ‾‾
```

## Opening and Validating the File

First, we have to open the file in raw binary mode `"rb"`, and validate the `"RIFF"` and `"WAVE"` headers.

```c++
FILE *file = fopen("./path_to_file.wav", "rb");
if (!file) {
  throw std::runtime_error("Error opening file");
}

std::string riff = readString(file, 4);    // (4 bytes) Riff Title
uint32_t fileSize = readU32(file);         // (4 bytes) File Size
std::string format = readString(file, 4);  // (4 bytes) File Format

if (riff != "RIFF" || format != "WAVE") {
  fclose(file);
  throw std::runtime_error("Only .wav files are supported");
};
```

## Looping the Chunks

We can loop over the chunks by first reading the `chunkName` and `chunkSize`, then seeking to the end of the chunk when we are done.

```c++
char chunkName[5] = {}; // 5 to include the string terminator \0
uint32_t chunkSize;
while (fread(&chunkName, 4, 1, file) && fread(&chunkSize, 4, 1, file)) {
  long chunkEnd = ftell(file) + chunkSize + (chunkSize & 1);
  // ...
  fseek(file, chunkEnd, SEEK_SET);
}
```

### The Format Chunk

The `fmt` chunk holds the main metadata for the file.

```c++
if (std::strcmp(chunkName, "fmt ") == 0) {
  uint16_t pcmFlags = readU16(file);        // (2 bytes) PcmFlags
  uint16_t channels = readU16(file);        // (2 bytes) Channel Count
  uint32_t sampleRate = readU32(file);      // (4 bytes) Sample Rate
  uint32_t byteRate = readU32(file);        // (4 bytes) Byte Rate
  uint16_t blockAlign = readU16(file);      // (2 bytes) Block Align
  uint16_t bitsPerSample = readU16(file);   // (2 bytes) Bits Per Sample

  // Extension if it exists
  if (chunkSize != 16) {
    uint16_t extensionSize = readU16(file); // (2 bytes) Extension Size

    // If wave format extensible
    if (pcmFlags == 65534) {
      uint16_t validBits = readU16(file);   // (2 bytes) Valid Bits/Sample
      uint32_t channelMask = readU32(file); // (4 bytes) Channel Mask
      uint32_t subFormat = readU32(file);           // (4 bytes) Sub Format
    }
  }
}
```

### The Data Chunk

Now that we know `bitsPerSample`, we know where one sample ends and the next begins. Samples are raw signed integers (16, 24, or 32 bits), but the engine expects 32-bit floats normalized to the `-1` to `1` range. Each sample needs to be copied into a 32-bit container, sign-extended, and normalized.

```
     16-bit sample       16-bit sample      16-bit sample
   ________________    ________________    ________________
  |                |  |                |  |                |
  00000000, 00000000, 00000000, 00000000, 00000000, 00000000


          24-bit sample                24-bit sample
   __________________________    __________________________
  |                          |  |                          |
  00000000, 00000000, 00000000, 00000000, 00000000, 00000000


                         32-bit sample
             ____________________________________
            |                                    |
            00000000, 00000000, 00000000, 00000000
```

#### Initializing Vectors and Looping

First we create a vector of floats for the final samples, size calculated from `bitsPerSample` and `chunkSize`.

```c++
if (std::strcmp(chunkName, "data") == 0) {
  int bytesPerSample = bitsPerSample / 8;
  int numberOfSamples = chunkSize / bytesPerSample;
  auto samples = std::vector<float>(numberOfSamples);

  // ...
}
```

We read the whole chunk into memory at once, rather than doing an individual file read per sample, then copy each sample into a 4-byte integer.

```c++
std::vector<uint8_t> rawBytes(chunkSize);
fread(rawBytes.data(), 1, chunkSize, file);

for (int i = 0; i < numberOfSamples; i++) {
  uint32_t rawValue = 0; // 4 bytes
  memcpy(&rawValue, rawBytes.data() + (i * bytesPerSample), bytesPerSample);
  // ...
}
```

#### Copying the Sign

Copying a 16- or 24-bit signed integer into 32 bits leaves the sign bit in the wrong place. Negative numbers use [two's complement](https://en.wikipedia.org/wiki/Two%27s_complement), so the new leading bytes need to be filled with the appropriate sign.

```
             sign bit
                  ↓
                  00000000 00000000 10000000
                  |________________________|
                          3 bytes

          gets copied here
                 ↓
               ______
              |      |
              00000000 00000000 00000000 10000000
              |_________________________________|
                              4 bytes
```

A bit shift handles this. `x << n` moves every bit `n` places to the left, so shifting left by the number of extra bits pushes the sign bit all the way left. Shifting a signed int back right with `x >> n` fills the new leftmost bits with copies of the sign.

```c++
int numExtraBits = 32 - bitsPerSample;
int32_t sample = (int32_t)(rawValue << numExtraBits) >> numExtraBits;
```

#### Normalization

Our samples are now correct signed integers, but the engine wants floats between `-1` and `1`. To get there, divide every sample by the highest possible value, so the new loudest possible value becomes `1`. Scaling each sample by the same number maintains their relationship to each other and the waveform keeps its original shape.

To find the highest possible value, we can use a bit shift again. Shifting left by one place doubles a number. So `1 << 3` turns `0001` into `1000`, which is `1 × 2 × 2 × 2 = 8`.

Compute `1 / maxValue` once before the loop, so each sample only needs a multiplication.

```c++
float maxValue = 1u << (bitsPerSample - 1); // -1 since one bit is the sign
float normalizationScale = 1.0f / maxValue;
```

Finally we apply the normalization, store the sample, and return the vector.

```c++
for (int i = 0; i < numberOfSamples; i++) {
  // ...
  float normalizedValue = sample * normalizationScale;
  samples[i] = normalizedValue;
}

return samples;
```

## Conclusion

Some files store samples as 32-bit floats already. If the `fmt` chunk has `pcmFlags == 3` (IEEE Float), we can copy the samples straight across since they are already the right format. We also return an `AudioFile` struct instead of just the samples, so the engine has access to metadata like `channels` and `sampleRate`.

We can now read audio data from a PCM or float `.wav` file. Next we'll send those samples to an output device via Core Audio. Here is the final code.

```c++
// Final struct to return
struct AudioFile {
  std::vector<float> samples;
  uint32_t sampleRate;
  uint16_t channels;
  uint16_t bitsPerSample;
};

// Main function
AudioFile readAudioFile(std::string path) {
  FILE *file = fopen(path.c_str(), "rb");
  if (!file) {
    throw std::runtime_error("Error opening file: " + path);
  }

  AudioFile audioFile;

  // Riff validation
  std::string riff = readString(file, 4);   // 4 bytes - Riff Title
  uint32_t fileSize = readU32(file) + 8;    // 4 bytes - File Size
  std::string format = readString(file, 4); // 4 bytes - File Format

  if (riff != "RIFF" || format != "WAVE") {
    fclose(file);
    throw std::runtime_error("Only .wav files are supported");
  };

  bool isFloatData = false;

  // Chunks
  char chunkName[5] = {};
  uint32_t chunkSize;
  while (fread(&chunkName, 4, 1, file) && fread(&chunkSize, 4, 1, file)) {
    long chunkEnd = ftell(file) + chunkSize + (chunkSize & 1);

    // Format Chunk
    if (std::strcmp(chunkName, "fmt ") == 0) {
      uint16_t pcmFlags = readU16(file);   // 2 bytes - PcmFlags
      uint16_t channels = readU16(file);   // 2 bytes - Channel Count
      uint32_t sampleRate = readU32(file); // 4 bytes - SampleRate
      uint32_t byteRate = readU32(file);   // 4 bytes - ByteRate
      uint16_t blockAlign = readU16(file); // 2 bytes - BlockAlign
      uint16_t bitDepth = readU16(file);   // 2 bytes - BitDepth

      audioFile.bitsPerSample = bitDepth;
      audioFile.sampleRate = sampleRate;
      audioFile.channels = channels;

      if (pcmFlags == 3) {
        isFloatData = true;
      }

      if (chunkSize != 16) {
        uint16_t extensionSize = readU16(file); // 2 bytes - Extension Size

        // Wave Format Extensible
        if (pcmFlags == 65534) {
          uint16_t validBits = readU16(file);   // 2 bytes - Valid Bits
          uint32_t channelMask = readU32(file); // 4 bytes - Channel Mask
          uint32_t subFormat = readU32(file);   // 4 bytes - Sub Format

          if (subFormat == 3) {
            isFloatData = true;
          }
        }
      }
    }

    // Data Chunk
    if (std::strcmp(chunkName, "data") == 0) {
      uint16_t bitsPerSample = audioFile.bitsPerSample;

      // Final Vector
      int bytesPerSample = bitsPerSample / 8;
      int numberOfSamples = chunkSize / bytesPerSample;
      audioFile.samples = std::vector<float>(numberOfSamples);

      if (isFloatData) {
        fread(audioFile.samples.data(), sizeof(float), numberOfSamples, file);
      } else {

        // Normalization scale
        float maxValue = 1u << (bitsPerSample - 1);
        float normalizationScale = 1.0f / maxValue;

        // All raw bytes
        std::vector<uint8_t> rawBytes(chunkSize);
        fread(rawBytes.data(), 1, chunkSize, file);

        // Construct each sample
        for (int i = 0; i < numberOfSamples; i++) {
          uint32_t rawValue = 0;
          memcpy(&rawValue, rawBytes.data() + (i * bytesPerSample),
                 bytesPerSample);

          // Shift signed bit
          int unusedBits = 32 - bitsPerSample;
          int32_t sample = (int32_t)(rawValue << unusedBits) >> unusedBits;

          // Normalize
          float normalizedValue = sample * normalizationScale;
          audioFile.samples[i] = normalizedValue;
        }
      }

      fclose(file);
      return audioFile;
    }
    fseek(file, chunkEnd, SEEK_SET);
  }

  fclose(file);
  throw std::runtime_error("Could not locate audio data from file: " + path);
}

// Helpers
std::string readString(FILE *file, uint32_t length) {
  std::string name(length, '\0');
  fread(&name[0], length, 1, file);
  return name;
}

uint32_t readU32(FILE *file) {
  uint32_t value;
  fread(&value, 4, 1, file);
  return value;
}

uint16_t readU16(FILE *file) {
  uint16_t value;
  fread(&value, 2, 1, file);
  return value;
}


```

Here is a link to [the code](https://github.com/westonclark/audio-engine/blob/main/source/file/file.cpp) in its current state.
