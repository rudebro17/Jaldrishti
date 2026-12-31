#include "sensors.h"
#include "filter.hpp"
#include "hardware_config.h"

namespace jaldrishti_hw {

static jaldrishti::MovingAverageFilter g_temp_ma;
static jaldrishti::MovingAverageFilter g_do_ma;
static jaldrishti::MovingAverageFilter g_ph_ma;

void sensors_init() {
  g_temp_ma.clear();
  g_do_ma.clear();
  g_ph_ma.clear();
}

jaldrishti::SensorFrame sensors_read(int64_t now_ms) {
  jaldrishti::SensorFrame frame;
  frame.updated_at_ms = now_ms;

#if defined(SIMULATE_SENSORS) && (SIMULATE_SENSORS == 1)
  frame.simulated = true;
  double raw_temp = 27.5;
  double raw_do = 6.0;
  double raw_ph = 7.2;
  double raw_tds = 320.0;
#else
  if (!is_hardware_configured()) {
    frame.simulated = true;
    frame.temp_c = {false, 0.0};
    frame.do_mg_l = {false, 0.0};
    frame.ph = {false, 0.0};
    frame.tds_ppm = {false, 0.0};
    frame.temp_smoothed = {false, 0.0};
    frame.do_smoothed = {false, 0.0};
    frame.ph_smoothed = {false, 0.0};
    return frame;
  }
  frame.simulated = false;
  double raw_temp = 0.0;
  double raw_do = 0.0;
  double raw_ph = 0.0;
  double raw_tds = 0.0;
#endif

  bool tv = jaldrishti::is_valid_temp_c(raw_temp);
  bool dv = jaldrishti::is_valid_do_mg_l(raw_do);
  bool pv = jaldrishti::is_valid_ph(raw_ph);
  bool tdsv = jaldrishti::is_valid_tds_ppm(raw_tds);

  frame.temp_c = {tv, tv ? raw_temp : 0.0};
  frame.do_mg_l = {dv, dv ? raw_do : 0.0};
  frame.ph = {pv, pv ? raw_ph : 0.0};
  frame.tds_ppm = {tdsv, tdsv ? raw_tds : 0.0};

  auto ts = g_temp_ma.push(raw_temp, tv);
  auto ds = g_do_ma.push(raw_do, dv);
  auto ps = g_ph_ma.push(raw_ph, pv);

  frame.temp_smoothed = {ts.valid, ts.value};
  frame.do_smoothed = {ds.valid, ds.value};
  frame.ph_smoothed = {ps.valid, ps.value};
  return frame;
}

}  // namespace jaldrishti_hw
