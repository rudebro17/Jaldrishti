#include "clock.h"

namespace jaldrishti_hw {

void clock_init() {}

jaldrishti::IstClockInput clock_now_ist() {
  // Unknown clock keeps grow light OFF per CONTRACT section 8
  return {false, 0, 0};
}

}  // namespace jaldrishti_hw
