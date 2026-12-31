#pragma once
#include "rules.hpp"

namespace jaldrishti_hw {
void relays_gpio_init();
bool relays_gpio_write(const jaldrishti::RelayMap& relays);
}  // namespace jaldrishti_hw
