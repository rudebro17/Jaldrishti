#pragma once

// Confirmed Hardware Configuration — JalDrishti Dual-ESP32 Architecture
// 1. ESP32 DevKit WROOM-32 (Sensor Node, no Wi-Fi)
#define SENSOR_PIN_PH_ADC1        36  // pH 4502C via 10k/15k voltage divider
#define SENSOR_PIN_TDS_ADC1       39  // TDS analog out
#define SENSOR_PIN_TDS_PWR        26  // TDS power control GPIO
#define SENSOR_PIN_TURBIDITY_ADC  15  // Turbidity analog out
#define SENSOR_PIN_DS18B20        4   // DS18B20 1-Wire temperature
#define SENSOR_PIN_LCD_SDA        21  // I2C LCD SDA
#define SENSOR_PIN_LCD_SCL        22  // I2C LCD SCL
#define SENSOR_PIN_JOY_X          34  // Joystick X (ADC1)
#define SENSOR_PIN_JOY_Y          35  // Joystick Y (ADC1)
#define SENSOR_PIN_JOY_SW         27  // Joystick button
#define SENSOR_PIN_UART_TX        17  // One-way UART TX to C3 (9600 baud)

#ifndef PH_DEMO
#define PH_DEMO 0
#endif

// Calibration constants (easy to edit)
#define PH_SLOPE_DEFAULT          -5.70f
#define PH_OFFSET_DEFAULT         0.00f
#define TDS_K_FACTOR_DEFAULT      1.00f
#define TURBIDITY_DRY_ADC         4095
#define TURBIDITY_CLEAR_ADC       2500

// 2. ESP32-C3 Super Mini (Controller with Wi-Fi + Relays)
#define C3_PIN_UART_RX            20  // One-way UART RX from WROOM-32 (9600 baud)
#define C3_UART_BAUD              9600
#define C3_UART_TIMEOUT_MS        40000UL  // 40 s without valid line = all sensors invalid

// Active-LOW Relay GPIOs (inversion happens ONLY in relays_write_gpio)
#define RELAY_ACTIVE_LOW          1
#define RELAY_PIN_GROW_LIGHT      3
#define RELAY_PIN_FILTER_PUMP     4
#define RELAY_PIN_HEATER          5
#define RELAY_PIN_AIR_PUMP        10

// DO sensor is NOT fitted on tank_1 hardware
#define DO_SENSOR_FITTED          0

#ifndef DRY_RUN
#define DRY_RUN 1
#endif
