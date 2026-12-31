# JalDrishti — Hardware & Bench Guide

## 1. Dual-ESP32 Architecture
1. **ESP32 DevKit WROOM-32 (`esp32dev`, Sensor Node — No Wi-Fi)**
   - Reads pH 4502C, TDS, Turbidity, and DS18B20 temperature.
   - Drives I2C LCD (`SDA GPIO21`, `SCL GPIO22`) and reads Joystick (`X GPIO34`, `Y GPIO35`, `SW GPIO27`).
   - Sends one-way UART (`TX GPIO17`, `9600` baud) line `"D,ph,tds,temp,turb\n"` every ~11.5 s (`temp = -127` indicates fault).
2. **ESP32-C3 Super Mini (`c3_controller`, Controller — Wi-Fi + Relays)**
   - Receives UART (`RX GPIO20`, `9600` baud). If no valid line is received for **40 s**, all sensors are marked invalid (heater forced OFF, air pump forced ON).
   - Evaluates the shared `jaldrishti_core` rule engine, drives 4 active-LOW relays, and syncs with Firebase RTDB (`tank_1`).
   - **No DO sensor is fitted on `tank_1`:** `do_mg_l` is published as `null`, `do_sensor_fitted: false`, air pump is kept ON with reason `NO_DO_SENSOR`, and feed-based ammonia uses `0.80` retention (upper-bound estimate).

## 2. Confirmed Pin Map

### Sensor Node (`esp32dev`)
| Signal | GPIO | Notes |
| --- | --- | --- |
| pH 4502C | GPIO36 (ADC1) | Via 10k / 15k voltage divider |
| TDS Analog Out | GPIO39 (ADC1) | Powered from GPIO26 |
| TDS Power | GPIO26 | Driven HIGH only during read |
| Turbidity Analog | GPIO15 | 0..100% |
| DS18B20 Temp | GPIO4 | 1-Wire with 4.7k pull-up |
| LCD I2C SDA / SCL | GPIO21 / GPIO22 | 16x2 or 20x4 I2C |
| Joystick X / Y / SW | GPIO34 / GPIO35 / GPIO27 | SW internal pull-up |
| UART TX | GPIO17 | 9600 baud to C3 GPIO20 |

### Controller (`c3_controller`)
| Signal | GPIO | Polarity | Notes |
| --- | --- | --- | --- |
| UART RX | GPIO20 | — | 9600 baud from WROOM-32 GPIO17 |
| `grow_light` | GPIO3 | Active-LOW | Driven OFF (HIGH) before `pinMode OUTPUT` |
| `filter_pump` | GPIO4 | Active-LOW | Driven OFF (HIGH) before `pinMode OUTPUT` |
| `heater` | GPIO5 | Active-LOW | Driven OFF (HIGH) before `pinMode OUTPUT` |
| `air_pump` | GPIO10 | Active-LOW | Driven OFF (HIGH) before `pinMode OUTPUT` |

## 3. Flashing & Secrets
1. Copy `firmware/esp32/include/secrets.example.h` to `firmware/esp32/include/secrets.h` (gitignored) and fill Wi-Fi + Firebase device-role credentials.
2. Keep `DRY_RUN=1` in `platformio.ini` until the bench LED/lamp test passes.
3. Flash Sensor Node: `pio run -d firmware/esp32 -e esp32dev -t upload`
4. Flash Controller: `pio run -d firmware/esp32 -e c3_controller -t upload`

## 4. pH Calibration
- `PH_DEMO` is `0` and `PH_OFFSET_DEFAULT` is `0.00f` in `firmware/esp32/include/hardware_config.h`.
- Dip probe in pH 7.00 buffer, adjust `PH_OFFSET_DEFAULT`; dip in pH 4.01 buffer, adjust `PH_SLOPE_DEFAULT`.

## 5. Mains Safety
- **Never** test with mains water/heater loads on the first bench run. Use 5 V LEDs or low-voltage lamps on the relay outputs first.
- Use an **RCCB (30 mA)**, IP65 enclosure, inline fuse, and a **mechanical thermostat** in series with the aquarium heater as a hardware backup.

## 6. Manual Bench Checklist (Leave Blank Until Run)
- [ ] `DRY_RUN=1` verified: no relay clicks on boot.
- [ ] UART link verified: C3 receives `"D,ph,tds,temp,turb"` every ~11.5 s.
- [ ] UART disconnect test: after 40 s, heater OFF and air_pump ON.
- [ ] DS18B20 `-127` fault test: heater forced OFF.
- [ ] Wi-Fi disconnect test: after 60 s, `LOCAL_FAILSAFE` active; on reconnect, `FAILSAFE_RECOVERY` logged.
- [ ] `DRY_RUN=0` LED/lamp test: all 4 relays match UI state.
