#pragma once
#include "rules.hpp"

namespace jaldrishti_hw {
bool cloud_can_publish_real();
bool cloud_publish_telemetry(const jaldrishti::SensorFrame& frame,
                             const jaldrishti::EvaluateRelaysResult& rel);
}  // namespace jaldrishti_hw
