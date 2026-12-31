# JalDrishti — Project Status & Handover

**Current Stage:** Stage 7 of 15 (**PARTIAL** — hardware-independent C++ core & skeleton complete; waiting on bench hardware details)
**Last Updated:** 2026-12-31

## 1. Architecture
- **Monorepo:** npm workspaces (`apps/web`, `apps/simulator`, `packages/core`) with strict TypeScript, ESLint v9, Prettier, and Vitest.
- **Shared Core (`@jaldrishti/core`):** Single source of truth for CONTRACT section 12 types, chemistry, 5-sample moving average, validity limits, unit formatting, deviation engine, and reference rule engine (`evaluateRelays`).
- **Web App (`@jaldrishti/web`):** React 19 + Vite 8 + Tailwind CSS v4 + React Router v7 + Firebase JS SDK v11. Live Sense dashboard (`/`), species management, and `/control`.
- **Simulator (`@jaldrishti/simulator`):** Runs `evaluateRelays` every 2 s, feeds relay states into `TankSimulation` physics, writes `relay_state` and `events`, and honors `LOCAL_FAILSAFE`.
- **Firmware (`firmware/esp32` — Stage 7 PARTIAL):** PlatformIO layout (`platformio.ini`), portable C++14 `MovingAverageFilter` and `evaluate_relays` (`lib/jaldrishti_core/`) matching `shared/test-vectors/relays.json`, single-file `include/hardware_config.h` with all hardware settings marked `HW_UNSET`, and `SIMULATE_SENSORS=1` + `DRY_RUN=1` compile/runtime guards so no GPIO is driven and nothing publishes to `tank_1` as `"real"`.

## 2. Completed Stages & Features
- **Stages 1–6:** Complete.
- **Stage 7 (PARTIAL — Hardware-Independent Only):**
  - `firmware/esp32/platformio.ini` (`[env:native]`, `[env:esp32dev]`)
  - `firmware/esp32/include/hardware_config.h` (all pins/polarity/board/unit marked `HW_UNSET`, enforces `SIMULATE_SENSORS=1` and `DRY_RUN=1`)
  - `firmware/esp32/include/secrets.example.h`
  - `firmware/esp32/lib/jaldrishti_core/{filter.hpp,filter.cpp,rules.hpp,rules.cpp}` (zero Arduino headers)
  - `firmware/esp32/src/{sensors,relays_gpio,storage,clock,cloud}.{h,cpp}` + `main.cpp`
  - `firmware/esp32/test/test_rules/test_main.cpp` (verified with `g++ -std=c++14` against `shared/test-vectors/relays.json`)

## 3. Verified vs Unverified Items (Stage 7)
- **Verified:** Portable C++ `MovingAverageFilter`, `median_of_5`, `is_hardware_configured() == false` safety guards, and all 3 sequences (9 steps) in `shared/test-vectors/relays.json` compiled with `g++ -std=c++14 -Wall -Wextra` and passed.
- **Unverified:** `pio test -e native` and `pio run -e esp32dev` (PlatformIO CLI `pio` is not installed on PATH in this environment); real ESP32/Arduino hardware wiring, ADC/OneWire probe reads, NVS persistence, NTP/DS3231 clock, Firebase RTDB device sync, and relay GPIO actuation.

## 4. Pending Tasks (5 Unanswered Hardware Questions)
Before completing Stage 7 hardware wiring, `docs/HARDWARE.md`, and `esp32dev` target implementation, the following 5 items must be answered by the user:
1. **Board(s):** Standalone ESP32 vs Arduino + ESP serial bridge (and exact model/baud/serial pins).
2. **Sensor modules & output voltages:** Exact Temperature, DO, pH, and TDS modules and their supply/analog voltage levels (3.3 V vs 5 V / voltage divider needs).
3. **Pin map:** Exact GPIO / ADC1 / OneWire / I2C pin assignments for sensors, relays, and optional DS3231 RTC.
4. **Meaning of `62` (Decision D18):** Whether `[28.4, 62, 7.1, 450]` means `6.2 mg/L` (DO × 10) or `62%` oxygen saturation.
5. **Relay polarity & `IN1–IN4` mapping:** Active-LOW vs Active-HIGH, and which physical channel (`IN1`–`IN4`) maps to `heater`, `air_pump`, `filter_pump`, and `grow_light`.

## 5. Known Issues & Open Decisions
- **D18 (OPEN):** Meaning of `62` in bench array.
- **D19 (OPEN):** LLM provider (Groq vs xAI Grok) and external alert webhook channel.
- **Tooling:** `pio` (PlatformIO CLI), `java`, and `firebase-tools` are not installed on PATH in this environment.
