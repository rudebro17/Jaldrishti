#pragma once
#include "rules.hpp"

namespace jaldrishti_hw {
jaldrishti::ActiveConfig storage_load_config();
void storage_save_config(const jaldrishti::ActiveConfig& cfg);
}  // namespace jaldrishti_hw
