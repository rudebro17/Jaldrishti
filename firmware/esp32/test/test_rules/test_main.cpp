#include <cassert>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <vector>

#include "cloud.h"
#include "filter.hpp"
#include "hardware_config.h"
#include "relays_gpio.h"
#include "rules.hpp"

using namespace jaldrishti;

namespace {

std::string read_file(const std::string& path) {
  std::ifstream in(path);
  if (!in) {
    std::cerr << "Failed to open: " << path << std::endl;
    std::exit(2);
  }
  std::ostringstream ss;
  ss << in.rdbuf();
  return ss.str();
}

std::string extract_string(const std::string& obj, const std::string& key) {
  std::string pat = "\"" + key + "\"";
  std::size_t pos = obj.find(pat);
  if (pos == std::string::npos) return "";
  std::size_t colon = obj.find(':', pos + pat.size());
  std::size_t q1 = obj.find('"', colon + 1);
  std::size_t q2 = obj.find('"', q1 + 1);
  return obj.substr(q1 + 1, q2 - q1 - 1);
}

double extract_number(const std::string& obj, const std::string& key) {
  std::string pat = "\"" + key + "\"";
  std::size_t pos = obj.find(pat);
  assert(pos != std::string::npos);
  std::size_t colon = obj.find(':', pos + pat.size());
  return std::strtod(obj.c_str() + colon + 1, nullptr);
}

bool has_key(const std::string& obj, const std::string& key) {
  return obj.find("\"" + key + "\"") != std::string::npos;
}

ActiveConfig tilapia_config() {
  ActiveConfig cfg;
  cfg.version = 1;
  cfg.species_id = "tilapia";
  cfg.thresholds = {25.0, 30.0, 1.5, 6.5, 8.5, 4.5, 6.0, 2.0, 1.0, 800.0, 0.02, 0.05, 0.20};
  cfg.cooldowns = {300, 300, 900, 1800};
  cfg.schedules = {"06:00", "18:00", 900, 2700};
  return cfg;
}

SensorFrame make_frame(double temp, double do_val, int64_t t_ms) {
  SensorFrame f;
  bool tv = is_valid_temp_c(temp);
  bool dv = is_valid_do_mg_l(do_val);
  f.temp_c = {tv, tv ? temp : 0.0};
  f.do_mg_l = {dv, dv ? do_val : 0.0};
  f.ph = {true, 7.2};
  f.tds_ppm = {true, 320.0};
  f.temp_smoothed = f.temp_c;
  f.do_smoothed = f.do_mg_l;
  f.ph_smoothed = f.ph;
  f.updated_at_ms = t_ms;
  f.simulated = true;
  return f;
}

void test_filter_and_validity() {
  MovingAverageFilter ma;
  ma.push(5.0, is_valid_do_mg_l(5.0));
  ma.push(6.0, is_valid_do_mg_l(6.0));
  ma.push(5.0, is_valid_do_mg_l(5.0));
  ma.push(6.0, is_valid_do_mg_l(6.0));
  auto r = ma.push(5.0, is_valid_do_mg_l(5.0));
  assert(r.valid);
  assert(std::fabs(r.value - 5.4) < 1e-9);
  assert(ma.length() == 5);

  // Fault clears buffer
  auto fault = ma.push(-127.0, is_valid_temp_c(-127.0));
  assert(!fault.valid);
  assert(ma.length() == 0);
  assert(!is_valid_temp_c(85.0));
  assert(!is_valid_temp_c(std::numeric_limits<double>::quiet_NaN()));

  double raw[5] = {100.0, 5.2, 5.4, 5.3, -10.0};
  assert(std::fabs(median_of_5(raw) - 5.3) < 1e-9);
  std::cout << "[PASS] test_filter_and_validity" << std::endl;
}

void test_hardware_unset_safety_guards() {
  ActiveConfig cfg = tilapia_config();
  MlLatest ml{};
  ml.present = false;
  Control ctrl{};
  IstClockInput clk{true, 12, 0};

  // 1. No DO sensor fitted -> air_pump ON with NO_DO_SENSOR
  SensorFrame s{};
  s.temp_c = {true, 27.0};
  s.ph = {true, 7.2};
  s.tds_ppm = {true, 300.0};
  s.do_mg_l = {false, 0.0};
  s.do_sensor_fitted = false;
  auto st = create_initial_controller_state(1000000);
  auto r1 = evaluate_relays(s, ml, cfg, ctrl, st, 1000000, clk);
  assert(r1.relays.air_pump == 1);
  assert(r1.reasons.air_pump.code == "NO_DO_SENSOR");

  // 2. UART timeout / temp -127 fault -> heater OFF, air_pump ON
  s.temp_c = {false, -127.0};
  auto r2 = evaluate_relays(s, ml, cfg, ctrl, r1.next_state, 1002000, clk);
  assert(r2.relays.heater == 0);
  assert(r2.relays.air_pump == 1);
  std::cout << "[PASS] test_no_do_and_uart_timeout_and_temp_fault" << std::endl;
}

void test_shared_relay_vectors() {
  std::string json = read_file("../../shared/test-vectors/relays.json");
  ActiveConfig cfg = tilapia_config();
  MlLatest ml{};
  ml.present = false;
  Control ctrl{};
  ctrl.manual_mode = false;
  IstClockInput clk{true, 12, 0};

  // Parse each sequence block in shared/test-vectors/relays.json
  std::size_t seq_pos = json.find("\"sequences\"");
  assert(seq_pos != std::string::npos);

  int sequences_tested = 0;
  int steps_tested = 0;
  std::size_t cursor = seq_pos;

  while (true) {
    std::size_t name_pos = json.find("\"name\"", cursor);
    if (name_pos == std::string::npos) break;
    std::string seq_name = extract_string(json.substr(name_pos, 120), "name");
    std::size_t steps_start = json.find("\"steps\"", name_pos);
    std::size_t arr_start = json.find('[', steps_start);
    std::size_t arr_end = json.find(']', arr_start);
    std::string steps_arr = json.substr(arr_start + 1, arr_end - arr_start - 1);

    RelayControllerState state{};
    bool state_inited = false;
    std::size_t obj_pos = 0;

    while (true) {
      std::size_t o1 = steps_arr.find('{', obj_pos);
      if (o1 == std::string::npos) break;
      std::size_t o2 = steps_arr.find('}', o1);
      std::string step_obj = steps_arr.substr(o1, o2 - o1 + 1);
      obj_pos = o2 + 1;

      int64_t t_ms = static_cast<int64_t>(extract_number(step_obj, "t_ms"));
      double temp_c = extract_number(step_obj, "temp_c");
      double do_mg_l = extract_number(step_obj, "do_mg_l");

      if (!state_inited) {
        state = create_initial_controller_state(t_ms);
        state_inited = true;
      }
      state.last_roundtrip_ms = t_ms;

      SensorFrame frame = make_frame(temp_c, do_mg_l, t_ms);
      EvaluateRelaysResult res = evaluate_relays(frame, ml, cfg, ctrl, state, t_ms, clk);
      state = res.next_state;

      if (has_key(step_obj, "expected_air_pump")) {
        int exp_air = static_cast<int>(extract_number(step_obj, "expected_air_pump"));
        assert(res.relays.air_pump == exp_air);
      }
      if (has_key(step_obj, "expected_air_code")) {
        std::string exp_code = extract_string(step_obj, "expected_air_code");
        assert(res.reasons.air_pump.code == exp_code);
      }
      if (has_key(step_obj, "expected_heater")) {
        int exp_h = static_cast<int>(extract_number(step_obj, "expected_heater"));
        assert(res.relays.heater == exp_h);
      }
      if (has_key(step_obj, "expected_heater_code")) {
        std::string exp_code = extract_string(step_obj, "expected_heater_code");
        assert(res.reasons.heater.code == exp_code);
      }
      steps_tested += 1;
    }

    std::cout << "[PASS] sequence: " << seq_name << std::endl;
    sequences_tested += 1;
    cursor = arr_end;
  }

  assert(sequences_tested == 3);
  assert(steps_tested == 9);
}

}  // namespace

int main() {
  test_filter_and_validity();
  test_hardware_unset_safety_guards();
  test_shared_relay_vectors();
  std::cout << "All C++ native tests passed." << std::endl;
  return 0;
}
