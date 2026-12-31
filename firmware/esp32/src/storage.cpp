#include "storage.h"

namespace jaldrishti_hw {

jaldrishti::ActiveConfig storage_load_config() {
  // Safe compiled defaults (Tilapia per CONTRACT section 6)
  jaldrishti::ActiveConfig cfg;
  cfg.version = 1;
  cfg.species_id = "tilapia";
  cfg.thresholds = {25.0, 30.0, 1.5, 6.5, 8.5, 4.5, 6.0, 2.0, 1.0, 800.0, 0.02, 0.05, 0.20};
  cfg.cooldowns = {300, 300, 900, 1800};
  cfg.schedules = {"06:00", "18:00", 900, 2700};
  return cfg;
}

void storage_save_config(const jaldrishti::ActiveConfig& cfg) {
  (void)cfg;
  // NVS Preferences persistence will be wired once target board is confirmed.
}

}  // namespace jaldrishti_hw
