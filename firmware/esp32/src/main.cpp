#ifdef ARDUINO
#include <Arduino.h>
#include "clock.h"
#include "cloud.h"
#include "hardware_config.h"
#include "relays_gpio.h"
#include "rules.hpp"
#include "sensors.h"
#include "storage.h"

static jaldrishti::ActiveConfig g_cfg;
static jaldrishti::RelayControllerState g_state;

void setup() {
  Serial.begin(115200);
  jaldrishti_hw::relays_gpio_init();
  jaldrishti_hw::sensors_init();
  jaldrishti_hw::clock_init();
  g_cfg = jaldrishti_hw::storage_load_config();
  g_state = jaldrishti::create_initial_controller_state(static_cast<int64_t>(millis()));
}

void loop() {
  int64_t now_ms = static_cast<int64_t>(millis());
  auto frame = jaldrishti_hw::sensors_read(now_ms);
  jaldrishti::MlLatest ml{};
  ml.present = false;
  jaldrishti::Control ctrl{};
  ctrl.manual_mode = false;

  auto res = jaldrishti::evaluate_relays(
      frame, ml, g_cfg, ctrl, g_state, now_ms, jaldrishti_hw::clock_now_ist());
  g_state = res.next_state;

  jaldrishti_hw::relays_gpio_write(res.relays);
  jaldrishti_hw::cloud_publish_telemetry(frame, res);
  delay(2000);
}
#endif
