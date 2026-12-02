---
title: "Part 2: Core Audio Devices"
date: "2026-12-01"
description: "Getting and setting device config with Core Audio"
series: "Building An Audio Engine"
part: 2
---

Now that we have audio data from our `.wav` file, we need a way to send it to an audio output device for playback. The first step to achieving this is to be able to get and set device information from Core Audio.

We will need to know the available devices, and for each device we will want `deviceId`, `deviceName`, `inputChannelCount`, `outputChannelCount`, and `supportedSampleRates`.

## Core Audio Patterns

Core Audio uses a specific three-step pattern for retrieving device info.

1. Construct the address of the property [AudioObjectPropertyAddress](https://developer.apple.com/documentation/coreaudio/audioobjectpropertyaddress)
2. Get the size of the property [AudioObjectGetPropertyDataSize()](<https://developer.apple.com/documentation/coreaudio/audioobjectgetpropertydatasize(_:_:_:_:_:)>)
3. Copy the property value to a variable [AudioObjectGetPropertyData()](<https://developer.apple.com/documentation/coreaudio/audioobjectgetpropertydata(_:_:_:_:_:_:)>)

These functions do not return the value directly, they return an `OSStatus`. Instead we create our own variable, and pass a pointer to it as an argument. Core Audio then copies the value into the memory we provided.

We'll repeat this pattern a few times, once to get all available devices, and once to get each property on the device.

### The Property Address

Core Audio provides us the [AudioObjectPropertyAddress](https://developer.apple.com/documentation/coreaudio/audioobjectpropertyaddress) struct that we can use to describe the property we want. It takes three fields:

- `mSelector` The name of the property we want, e.g., name, stream format, or supported sample rates.
- `mScope` The section of the object in which to look for the property, e.g., input, output, or global.
- `mElement` The specific item in that scope. For most properties this is `kAudioObjectPropertyElementMain` meaning the object as a whole.

To list the available audio devices, we query the system object itself. Core Audio gives us `kAudioObjectSystemObject` to represent the system, and the list of devices is a global property on it. We can build that address like this:

```c
AudioObjectPropertyAddress devicesPropertyAddress = {
    .mSelector = kAudioHardwarePropertyDevices,
    .mScope = kAudioObjectPropertyScopeGlobal,
    .mElement = kAudioObjectPropertyElementMain
};
```

### The Property Size

Next, we can use [AudioObjectGetPropertyDataSize()](<https://developer.apple.com/documentation/coreaudio/audioobjectgetpropertydatasize(_:_:_:_:_:)>) to get the size of the property. Since the number of devices is dynamic, it could change from system to system.

```c
uint32_t deviceListSize;
AudioObjectGetPropertyDataSize(kAudioObjectSystemObject, &devicesPropertyAddress,
                               0, nullptr, &deviceListSize);
```

### The Property Value

To get the actual value, we can use [AudioObjectGetPropertyData()](<https://developer.apple.com/documentation/coreaudio/audioobjectgetpropertydata(_:_:_:_:_:_:)>) which takes the property address and size, and gives us the value stored there.

```c
// Size is in bytes, every ID is an `AudioDeviceID`.
std::vector<AudioDeviceID> deviceIds(deviceListSize / sizeof(AudioDeviceID));
AudioObjectGetPropertyData(kAudioObjectSystemObject, &devicesPropertyAddress,
                           0, nullptr, &deviceListSize, deviceIds.data());
```

From here we can loop over `deviceIds` and fetch the name, channel counts, and sample rates for each one.

## Getting Device Properties

We'll repeat the same three steps to get the properties of each device, adjusting the target and scope accordingly.

The `channelCount` is stored on the device stream config. The config contains an `AudioBufferList` struct with an `mBuffers` property, each `mBuffers[i]` has `mNumberChannels`.

```c
uint32_t getDeviceChannelCount(AudioDeviceID deviceId,
                               AudioObjectPropertyScope scope) {
  // Property address
  AudioObjectPropertyAddress streamConfigPropertyAddress = {
      .mSelector = kAudioDevicePropertyStreamConfiguration,
      .mScope = scope,
      .mElement = kAudioObjectPropertyElementMain};

  // Property size
  uint32_t streamConfigSize;
  AudioObjectGetPropertyDataSize(deviceId, &streamConfigPropertyAddress, 0,
                                 nullptr, &streamConfigSize);

  // Property value
  uint8_t tempBuffer[streamConfigSize];
  AudioBufferList *audioBufferList = (AudioBufferList *)tempBuffer;
  AudioObjectGetPropertyData(deviceId, &streamConfigPropertyAddress, 0, nullptr,
                             &streamConfigSize, audioBufferList);

  // Count the channels
  uint32_t channelCount = 0;
  for (uint32_t i = 0; i < audioBufferList->mNumberBuffers; i++) {
    channelCount += audioBufferList->mBuffers[i].mNumberChannels;
  }

  return channelCount;
}
```

## Setting a Property

Setting a property is even simpler. We still build the address, but we already know the size of the value we're sending, so we skip straight to [AudioObjectSetPropertyData()](<https://developer.apple.com/documentation/coreaudio/audioobjectsetpropertydata(_:_:_:_:_:_:)>). Here is how we set the sample rate on a device.

```c
AudioObjectPropertyAddress sampleRatePropertyAddress = {
    .mSelector = kAudioDevicePropertyNominalSampleRate,
    .mScope = kAudioObjectPropertyScopeGlobal,
    .mElement = kAudioObjectPropertyElementMain};

Float64 sampleRate = 48000;
AudioObjectSetPropertyData(deviceId, &sampleRatePropertyAddress, 0, nullptr,
                           sizeof(sampleRate), &sampleRate);
```

## Conclusion

In the next part, we will use this pattern to select an output device, set its sample rate, register a callback function, and start passing it audio from our engine.

Here is a link to [the code](https://github.com/westonclark/audio-engine/blob/main/source/coreaudio/device/device.cpp) in its current state.
