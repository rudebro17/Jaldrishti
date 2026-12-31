#include "cloud.h"
#include "hardware_config.h"

namespace jaldrishti_hw {

bool cloud_can_publish_real() {
#if defined(DRY_RUN) && (DRY_RUN == 1)
  return false;
#elif defined(SIMULATE_SENSORS) && (SIMULATE_SENSORS == 1)
  return false;
#else
  return is_hardware_configured();
#endif
}

bool cloud_publish_telemetry(const jaldrishti::SensorFrame& frame,
                             const jaldrishti::EvaluateRelaysResult& rel) {
  (void)frame;
  (void)rel;
  // Never publish to tank_1 as "real" while DRY_RUN, SIMULATE_SENSORS, or HW_UNSET is active.
  if (!cloud_can_publish_real()) {
    return false;
  }
  return false;
}

}  // namespace jaldrishti_hw
