---
title: "Introduction: The Audio Engine"
date: "2026-05-01"
description: "Project background and design decisions"
series: "Building An Audio Engine"
part: 0
---

Welcome! In this series I'm building an audio engine from scratch in C++ with almost no dependencies, handling every sample from file to speaker. I'll start with macOS and Core Audio, then add Windows and Linux later.

## About the Engine

This will be a channel-based engine, much like a digital mixer. Each channel strip has a static set of processing effects, starting with just gain. Each channel has a selectable input source — an audio file or a hardware device — and all channels sum into a stereo output bus. Eventually there will be more busses than just the master.

```
       ___________________       _____________________
      | Input Node (File) |     | Input Node (Device) |
       ‾‾‾‾‾‾‾‾‾|‾‾‾‾‾‾‾‾‾       ‾‾‾‾‾‾‾‾‾‾|‾‾‾‾‾‾‾‾‾‾
         _______|_______            _______|_______
        | Channel Strip |          | Channel Strip |
         ‾‾‾‾‾‾‾|‾‾‾‾‾‾‾            ‾‾‾‾‾‾‾|‾‾‾‾‾‾‾
                |__________________________|
                             |
                        _____|______
                       | Master Bus |
                        ‾‾‾‾‾|‾‾‾‾‾‾
                      _______|_______
                     | Output Device |
                      ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾
```

The engine runs three threads: one for audio processing, one for GUI input, and one for reading samples from disk. The audio thread stays real-time safe by sharing state only through `std::atomic` values. Core Audio delivers audio through callback functions, so file inputs will use the same pattern.
