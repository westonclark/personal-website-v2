---
title: "Part 2: Core Audio Devices"
date: "2026-12-01"
description: "Getting and setting device config with Core Audio"
series: "Building An Audio Engine"
part: 2
---

Now that we have audio data from our `.wav` file, we need a way to send it to an audio output device for playback. This consists of quite a few steps, but the first is just getting and setting device information from Core Audio. We will want to know what the available devices are, and for each device we will want `deviceId`, `deviceName`, `inputChannelCount`, `outputChannelCount`, and `supportedSampleRates`.

## Core Audio Patterns

Core Audio uses a specific pattern for retrieving device info. It's typically three steps.

1. Construct the address of the property `AudioObjectPropertyAddress`
2. Get the size of the property you want `AudioObjectGetPropertyDataSize()`
3. Copy the data from the location `AudioObjectGetPropertyData()`

Sometimes you already know the size of the property. In those cases you can skip step two and use `sizeof()`.

We'll need to repeat this a few times, once to get all the available `deviceId`s and once for each property on each device. I'll show an example of fetching the `inputChannelCount` and include a link to the full code because each implementation will differ slightly.

### The Property Address

Core Audio provides us the `AudioObjectPropertyAddress` struct that we can use to describe the property we want. It takes three fields:

- `mSelector` The property we want, e.g., name, stream format, or supported sample rates.
- `mScope` The section of the object in which to look for the property, e.g., input, output, or global.
- `mElement` The specific item in that scope. For most device properties this is a channel number, or `kAudioObjectPropertyElementMain` for the device as a whole.

The available input channels for a device are stored on the stream config of the device. We'll just count the total number of channels across all buffers in the `AudioBufferList` of the object. We can build that address like this:

```c
AudioObjectPropertyAddress streamConfigPropertyAddress = {
    .mSelector = kAudioDevicePropertyStreamConfiguration,
    .mScope = kAudioObjectPropertyScopeInput,
    .mElement = kAudioObjectPropertyElementMain
};
```

### The Property Size

Next we have to get the size of the property. Since the number of buffers is dynamic, it could change from device to device. We will use the `AudioObjectGetPropertyDataSize()` function that Core Audio gives us to accomplish this.

```c
uint32_t streamConfigSize;
OSStatus status = AudioObjectGetPropertyDataSize(
    deviceId, &streamConfigPropertyAddress, 0, nullptr, &streamConfigSize);

if (status != 0) {
  // Handle error
}
```

### Retrieve the Property Value

Core Audio gives us the `AudioObjectGetPropertyData()` function that takes the property address and property size, then gives us the value of it. It does not return the value directly; instead, we give it a pointer to a variable as an argument and it copies the value into it.

```c
// Variable to copy the value into
uint8_t tempBuffer[streamConfigSize];
AudioBufferList *audioBufferList = (AudioBufferList *)tempBuffer;

// Get the property value
status =
    AudioObjectGetPropertyData(deviceId, &streamConfigPropertyAddress, 0,
                               nullptr, &streamConfigSize, audioBufferList);
if (status != 0) {
  // Handle error
}
```

### Counting the Channels

Now `audioBufferList` holds the device's input stream configuration. It has `mNumberBuffers` buffers, and each buffer reports how many channels it has in `mNumberChannels`. A single buffer can hold more than one channel (e.g., interleaved stereo), so we add up the channels across every buffer.

```c
uint32_t inputChannelCount = 0;
for (uint32_t i = 0; i < audioBufferList->mNumberBuffers; i++) {
  inputChannelCount += audioBufferList->mBuffers[i].mNumberChannels;
}
```

## Getting the Available Devices

The list of devices uses the same three steps; the property just lives on the system itself instead of on a device. Core Audio gives us `kAudioObjectSystemObject` to represent the system, and the list of devices is a global property on it.

```c
AudioObjectPropertyAddress devicesPropertyAddress = {
    .mSelector = kAudioHardwarePropertyDevices,
    .mScope = kAudioObjectPropertyScopeGlobal,
    .mElement = kAudioObjectPropertyElementMain};

uint32_t deviceListSize;
OSStatus status = AudioObjectGetPropertyDataSize(kAudioObjectSystemObject,
                                                 &devicesPropertyAddress, 0,
                                                 nullptr, &deviceListSize);
if (status != 0) {
  // Handle error
}
```

The size is in bytes, and every device ID is an `AudioDeviceID`, so dividing the two tells us how many devices there are. We can make a vector that size and let Core Audio copy the IDs into it.

```c
std::vector<AudioDeviceID> deviceIds(deviceListSize / sizeof(AudioDeviceID));

status = AudioObjectGetPropertyData(kAudioObjectSystemObject,
                                    &devicesPropertyAddress, 0, nullptr,
                                    &deviceListSize, deviceIds.data());
if (status != 0) {
  // Handle error
}
```

From here we can loop over `deviceIds` and fetch the name, channel counts, and sample rates for each one.

## Setting a Property

Setting a property is even simpler. We still build the address, but we already know the size of the value we're sending, so we skip straight to `AudioObjectSetPropertyData()`. Here is how we set the sample rate of a device. Core Audio expects it as a `Float64`.

```c
AudioObjectPropertyAddress sampleRatePropertyAddress = {
    .mSelector = kAudioDevicePropertyNominalSampleRate,
    .mScope = kAudioObjectPropertyScopeGlobal,
    .mElement = kAudioObjectPropertyElementMain};

Float64 sampleRate = 48000;
OSStatus status =
    AudioObjectSetPropertyData(deviceId, &sampleRatePropertyAddress, 0, nullptr,
                               sizeof(sampleRate), &sampleRate);
if (status != 0) {
  // Handle error
}
```

## Conclusion

We can now list every audio device on the system, read the properties we want, and change the ones we need to. In the next part we will use this to give a device a callback function and start passing it audio from our engine.

Here is a link to [the code](https://github.com/westonclark/audio-engine/blob/main/source/coreaudio/device/device.cpp) in its current state.
