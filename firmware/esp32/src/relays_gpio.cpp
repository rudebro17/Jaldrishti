#include "relays_gpio.h"
#include "hardware_config.h"

#ifdef ARDUINO
#include <Arduino.h>
#endif

namespace jaldrishti_hw {

void relays_gpio_init() {
#if defined(DRY_RUN) && (DRY_RUN == 1)
  return;
#else
  if (!is_hardware_configured()) return;
  #ifdef ARDUINO
  const int off_level = (RELAY_ACTIVE_LOW == 1) ? HIGH : LOW;
  const int pins[4] = {
      PIN_RELAY_HEATER,
      PIN_RELAY_AIR_PUMP,
      PIN_RELAY_FILTER_PUMP,
      PIN_RELAY_GROW_LIGHT,
  };
  for (int i = 0; i < 4; ++i) {
    // Drive OFF level BEFORE pinMode OUTPUT to prevent boot relay clicks
    digitalWrite(pins[i], off_level);
    pinMode(pins[i], OUTPUT);
  }
  #endif
#endif
}

bool relays_gpio_write(const jaldrishti::RelayMap& relays) {
  (void)relays;
#if defined(DRY_RUN) && (DRY_RUN == 1)
  // DRY_RUN active: never drive physical GPIOs
  return false;
#else
  if (!is_hardware_configured()) return false;
  #ifdef ARDUINO
  auto to_level = [](uint8_t logical_on) {
    if (RELAY_ACTIVE_LOW == 1) return logical_on ? LOW : HIGH;
    return logical_on ? HIGH : LOW;
  };
  digitalWrite(PIN_RELAY_HEATER, to_level(relays.heater));
  digitalWrite(PIN_RELAY_AIR_PUMP, to_level(relays.air_pump));
  digitalWrite(PIN_RELAY_FILTER_PUMP, to_level(relays.filter_pump));
  digitalWrite(PIN_RELAY_GROW_LIGHT, to_level(relays.grow_light));
  return true;
  #else
  return false;
  #endif
#endif
}

}  // namespace jaldrishti_hw
