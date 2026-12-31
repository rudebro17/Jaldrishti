#pragma once

#include <cstdint>
#include <string>

namespace jaldrishti {

struct NullableDouble {
  bool valid;
  double value;
};

struct RelayMap {
  uint8_t heater;
  uint8_t air_pump;
  uint8_t filter_pump;
  uint8_t grow_light;
};

struct RelayReason {
  std::string code;
  std::string text;
};

struct RelayReasons {
  RelayReason heater;
  RelayReason air_pump;
  RelayReason filter_pump;
  RelayReason grow_light;
};

struct Thresholds {
  double temp_min;
  double temp_max;
  double temp_hyst;
  double ph_min;
  double ph_max;
  double do_min;
  double do_ideal_max;
  double do_crit;
  double do_hyst;
  double tds_max;
  double nh3_caution;
  double nh3_max;
  double nh3_lethal;
};

struct Cooldowns {
  int64_t heater_min_s;
  int64_t air_pump_min_s;
  int64_t ml_latch_min_s;
  int64_t heater_guard_s;
};

struct Schedules {
  std::string grow_light_on;   // "HH:MM"
  std::string grow_light_off;  // "HH:MM"
  int64_t feed_pause_s;
  int64_t post_feed_aeration_s;
};

struct ActiveConfig {
  int version;
  std::string species_id;
  Thresholds thresholds;
  Cooldowns cooldowns;
  Schedules schedules;
};

struct SensorFrame {
  NullableDouble temp_c;
  NullableDouble do_mg_l;
  NullableDouble ph;
  NullableDouble tds_ppm;
  NullableDouble turbidity_pct{false, 0.0};
  bool do_sensor_fitted = true;
  NullableDouble temp_smoothed;
  NullableDouble do_smoothed;
  NullableDouble ph_smoothed;
  int64_t updated_at_ms;
  bool simulated;
};

struct MlLatest {
  bool present;
  int64_t computed_at_ms;
  int64_t valid_until_ms;
  NullableDouble nh3_mg_l;
  bool anomaly_flag;
  std::string anomaly_sensor;
  uint8_t ml_heater;
  uint8_t ml_air_pump;
};

struct ManualControl {
  bool present;
  RelayMap relays;
  std::string command_id;
  int64_t issued_at_ms;
  int64_t expires_at_ms;
};

struct FeedCommand {
  bool present;
  std::string command_id;
  int64_t issued_at_ms;
  int64_t pause_s;
  int64_t aeration_s;
};

struct Control {
  bool manual_mode;
  ManualControl manual;
  FeedCommand feed;
};

struct HeaterGuardState {
  bool has_on_since;
  int64_t on_since_ms;
  bool has_start_temp;
  double start_temp_c;
  bool tripped;
};

struct RelayControllerState {
  RelayMap relays;
  int64_t changed_at_ms_heater;
  int64_t changed_at_ms_air_pump;
  int64_t changed_at_ms_filter_pump;
  int64_t changed_at_ms_grow_light;
  int64_t ml_latched_until_ms_heater;
  int64_t ml_latched_until_ms_air_pump;
  HeaterGuardState heater_guard;
  int64_t feed_pause_until_ms;
  int64_t post_feed_aeration_until_ms;
  std::string last_feed_command_id;
  std::string last_manual_command_id;
  std::string ack_command_id;
  int64_t last_roundtrip_ms;
  bool in_failsafe;
};

struct IstClockInput {
  bool valid;
  int hour;
  int minute;
};

struct EvaluateRelaysResult {
  RelayMap relays;
  RelayReasons reasons;
  RelayControllerState next_state;
};

RelayControllerState create_initial_controller_state(int64_t now_ms);

EvaluateRelaysResult evaluate_relays(
    const SensorFrame& sensors,
    const MlLatest& ml,
    const ActiveConfig& config,
    const Control& control,
    const RelayControllerState& state,
    int64_t now_ms,
    const IstClockInput& clock);

}  // namespace jaldrishti
