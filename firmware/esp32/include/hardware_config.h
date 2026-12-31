#pragma once

/**
 * Hardware configuration — ALL pins, voltages, polarity, and unit mappings
 * are explicitly marked HW_UNSET (-1) until confirmed by the hardware owner.
 *
 * SAFETY RULE: While ANY setting is HW_UNSET, SIMULATE_SENSORS and DRY_RUN
 * MUST remain 1. The build refuses to drive relay GPIOs or publish to tank_1
 * as "real" until all hardware settings are confirmed.
 */

#define HW_UNSET (-1)

// 1. Board selection: HW_UNSET | 1 (ESP32 standalone) | 2 (Arduino + ESP bridge)
#define HW_BOARD_TYPE HW_UNSET

// 2. Sensor pins (ESP32 ADC1 / OneWire / I2C)
#define PIN_TEMP_ONEWIRE HW_UNSET
#define PIN_DO_ADC1      HW_UNSET
#define PIN_PH_ADC1      HW_UNSET
#define PIN_TDS_ADC1     HW_UNSET
#define PIN_I2C_SDA      HW_UNSET
#define PIN_I2C_SCL      HW_UNSET

// 3. Relay pins (IN1-IN4 mapping)
#define PIN_RELAY_HEATER      HW_UNSET
#define PIN_RELAY_AIR_PUMP    HW_UNSET
#define PIN_RELAY_FILTER_PUMP HW_UNSET
#define PIN_RELAY_GROW_LIGHT  HW_UNSET

// 4. Relay polarity: HW_UNSET | 1 (Active-LOW) | 0 (Active-HIGH)
#define RELAY_ACTIVE_LOW HW_UNSET

// 5. Decision D18: meaning of reading 62 in bench array [28.4, 62, 7.1, 450]
// HW_UNSET | 1 (mg/L * 10) | 2 (% saturation)
#define DO_BENCH_UNIT_MODE HW_UNSET

inline bool is_hardware_configured() {
  return HW_BOARD_TYPE != HW_UNSET &&
         PIN_TEMP_ONEWIRE != HW_UNSET &&
         PIN_DO_ADC1 != HW_UNSET &&
         PIN_PH_ADC1 != HW_UNSET &&
         PIN_TDS_ADC1 != HW_UNSET &&
         PIN_RELAY_HEATER != HW_UNSET &&
         PIN_RELAY_AIR_PUMP != HW_UNSET &&
         PIN_RELAY_FILTER_PUMP != HW_UNSET &&
         PIN_RELAY_GROW_LIGHT != HW_UNSET &&
         RELAY_ACTIVE_LOW != HW_UNSET &&
         DO_BENCH_UNIT_MODE != HW_UNSET;
}

#if (HW_BOARD_TYPE == HW_UNSET) || (PIN_RELAY_HEATER == HW_UNSET) || (RELAY_ACTIVE_LOW == HW_UNSET)
  #if !defined(SIMULATE_SENSORS) || (SIMULATE_SENSORS != 1)
    #error "SIMULATE_SENSORS must be 1 while hardware_config.h has HW_UNSET values."
  #endif
  #if !defined(DRY_RUN) || (DRY_RUN != 1)
    #error "DRY_RUN must be 1 while hardware_config.h has HW_UNSET values."
  #endif
#endif
