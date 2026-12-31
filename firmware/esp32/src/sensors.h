#pragma once
#include "rules.hpp"

namespace jaldrishti_hw {
void sensors_init();
jaldrishti::SensorFrame sensors_read(int64_t now_ms);
}  // namespace jaldrishti_hw
