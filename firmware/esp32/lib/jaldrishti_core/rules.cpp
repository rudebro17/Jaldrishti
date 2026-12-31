#include "rules.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>

#include "filter.hpp"

namespace jaldrishti {

namespace {

int parse_hhmm_minutes(const std::string& hhmm) {
  std::size_t colon = hhmm.find(':');
  if (colon == std::string::npos) return 0;
  int h = std::atoi(hhmm.substr(0, colon).c_str());
  int m = std::atoi(hhmm.substr(colon + 1).c_str());
  return h * 60 + m;
}

bool is_in_photoperiod(const IstClockInput& clock,
                       const std::string& on_hhmm,
                       const std::string& off_hhmm) {
  if (!clock.valid) return false;
  int now_min = clock.hour * 60 + clock.minute;
  int on_min = parse_hhmm_minutes(on_hhmm);
  int off_min = parse_hhmm_minutes(off_hhmm);
  if (on_min <= off_min) {
    return now_min >= on_min && now_min < off_min;
  }
  return now_min >= on_min || now_min < off_min;
}

std::string fmt1(double v) {
  char buf[32];
  std::snprintf(buf, sizeof(buf), "%.1f", v);
  return std::string(buf);
}

std::string fmt2(double v) {
  char buf[32];
  std::snprintf(buf, sizeof(buf), "%.2f", v);
  return std::string(buf);
}

}  // namespace

RelayControllerState create_initial_controller_state(int64_t now_ms) {
  RelayControllerState st;
  st.relays = {0, 1, 1, 0};
  st.changed_at_ms_heater = now_ms - 3600000;
  st.changed_at_ms_air_pump = now_ms - 3600000;
  st.changed_at_ms_filter_pump = now_ms - 3600000;
  st.changed_at_ms_grow_light = now_ms - 3600000;
  st.ml_latched_until_ms_heater = 0;
  st.ml_latched_until_ms_air_pump = 0;
  st.heater_guard = {false, 0, false, 0.0, false};
  st.feed_pause_until_ms = 0;
  st.post_feed_aeration_until_ms = 0;
  st.last_roundtrip_ms = now_ms;
  st.in_failsafe = false;
  return st;
}

EvaluateRelaysResult evaluate_relays(
    const SensorFrame& sensors,
    const MlLatest& ml,
    const ActiveConfig& config,
    const Control& control,
    const RelayControllerState& state,
    int64_t now_ms,
    const IstClockInput& clock) {
  const Thresholds& th = config.thresholds;
  const Cooldowns& cd = config.cooldowns;

  bool link_healthy = (now_ms - state.last_roundtrip_ms) < 60000;
  bool in_failsafe = !link_healthy;

  int64_t feed_pause_until = state.feed_pause_until_ms;
  int64_t post_feed_aeration_until = state.post_feed_aeration_until_ms;
  std::string last_feed_id = state.last_feed_command_id;

  if (control.feed.present && control.feed.command_id != state.last_feed_command_id) {
    last_feed_id = control.feed.command_id;
    int64_t pause_ms = std::min<int64_t>(control.feed.pause_s, 900) * 1000;
    int64_t aer_ms = control.feed.aeration_s * 1000;
    feed_pause_until = now_ms + pause_ms;
    post_feed_aeration_until = now_ms + aer_ms;
  }

  bool manual_active =
      link_healthy &&
      control.manual_mode &&
      control.manual.present &&
      now_ms >= control.manual.issued_at_ms &&
      now_ms < control.manual.expires_at_ms &&
      (control.manual.expires_at_ms - control.manual.issued_at_ms) <= 600000;

  std::string ack_id = state.ack_command_id;
  std::string last_manual_id = state.last_manual_command_id;
  if (manual_active) {
    ack_id = control.manual.command_id;
    last_manual_id = control.manual.command_id;
  } else if (control.feed.present && control.feed.command_id == last_feed_id) {
    ack_id = control.feed.command_id;
  }

  bool ml_fresh = ml.present && link_healthy && now_ms < ml.valid_until_ms && !ml.anomaly_flag;
  bool do_suspect_from_ml = ml.present && link_healthy && now_ms < ml.valid_until_ms &&
                            ml.anomaly_flag && ml.anomaly_sensor == "do_mg_l";

  NullableDouble eff_temp = sensors.temp_smoothed.valid ? sensors.temp_smoothed : sensors.temp_c;
  NullableDouble eff_do = sensors.do_smoothed.valid ? sensors.do_smoothed : sensors.do_mg_l;

  bool temp_valid = sensors.temp_c.valid && is_valid_temp_c(sensors.temp_c.value) &&
                    eff_temp.valid && is_valid_temp_c(eff_temp.value);
  bool do_valid = sensors.do_mg_l.valid && is_valid_do_mg_l(sensors.do_mg_l.value) &&
                  eff_do.valid && is_valid_do_mg_l(eff_do.value) && !do_suspect_from_ml;

  double temp_val = eff_temp.value;
  double do_val = eff_do.value;

  RelayMap next_relays = state.relays;
  RelayReasons reasons;

  // --- 1. HEATER ---
  bool heater_cd_ok = (now_ms - state.changed_at_ms_heater) >= cd.heater_min_s * 1000;
  HeaterGuardState next_guard = state.heater_guard;
  int64_t next_heater_ml_latch = state.ml_latched_until_ms_heater;

  if (state.relays.heater == 1 && next_guard.has_on_since && next_guard.has_start_temp && temp_valid) {
    double on_dur_s = static_cast<double>(now_ms - next_guard.on_since_ms) / 1000.0;
    double rise = temp_val - next_guard.start_temp_c;
    if (rise >= 0.3) {
      next_guard = {true, now_ms, true, temp_val, false};
    } else if (on_dur_s >= static_cast<double>(cd.heater_guard_s)) {
      next_guard.tripped = true;
    }
  }

  if (!temp_valid) {
    next_relays.heater = 0;
    reasons.heater = {"HEATER_PROBE_FAULT", "Temperature probe invalid — forced OFF"};
  } else if (temp_val >= th.temp_max + 1.0) {
    next_relays.heater = 0;
    reasons.heater = {"HEATER_OVERHEAT_OFF", "Temp >= max+1 — forced OFF"};
  } else if (next_guard.tripped) {
    next_relays.heater = 0;
    reasons.heater = {"HEATER_GUARD_OFF", "Heater guard: <0.3 C rise — forced OFF"};
  } else if (manual_active) {
    next_relays.heater = control.manual.relays.heater;
    reasons.heater = {"MANUAL_OVERRIDE", "Manual override"};
  } else if (temp_val < th.temp_min) {
    if (state.relays.heater == 0 && !heater_cd_ok) {
      next_relays.heater = 0;
      reasons.heater = {"HEATER_COOLDOWN_HOLD", "Waiting for heater cooldown"};
    } else {
      next_relays.heater = 1;
      reasons.heater = {"HEATER_LOW_TEMP_ON", "Temp " + fmt1(temp_val) + " C < min"};
    }
  } else if (temp_val >= std::min(th.temp_min + th.temp_hyst, th.temp_max)) {
    if (state.relays.heater == 1 && !heater_cd_ok) {
      next_relays.heater = 1;
      reasons.heater = {"HEATER_COOLDOWN_HOLD", "Target reached; waiting for cooldown"};
    } else {
      next_relays.heater = 0;
      reasons.heater = {"HEATER_TARGET_OFF", "Temp " + fmt1(temp_val) + " C >= target"};
    }
  } else {
    bool ml_wants = ml_fresh && ml.ml_heater == 1;
    if (ml_wants && temp_val < th.temp_max) {
      next_heater_ml_latch = std::max(next_heater_ml_latch, now_ms + cd.ml_latch_min_s * 1000);
    }
    bool latched = now_ms < next_heater_ml_latch && temp_val < th.temp_max;
    if ((ml_wants || latched) && temp_val < th.temp_max) {
      if (state.relays.heater == 0 && !heater_cd_ok) {
        next_relays.heater = 0;
        reasons.heater = {"HEATER_COOLDOWN_HOLD", "ML requested ON; cooldown active"};
      } else {
        next_relays.heater = 1;
        reasons.heater = {"HEATER_ML_ON", "Pre-emptive ML request (latched 900 s)"};
      }
    } else {
      next_relays.heater = state.relays.heater;
      reasons.heater = {"HEATER_HOLD", "In hysteresis band"};
    }
  }

  if (next_relays.heater == 1 && state.relays.heater == 0) {
    next_guard = {true, now_ms, temp_valid, temp_valid ? temp_val : 0.0, false};
  } else if (next_relays.heater == 0) {
    next_guard.has_on_since = false;
    next_guard.has_start_temp = false;
    if (temp_valid && temp_val >= th.temp_min) {
      next_guard.tripped = false;
    }
  }

  // --- 2. AIR PUMP ---
  bool air_cd_ok = (now_ms - state.changed_at_ms_air_pump) >= cd.air_pump_min_s * 1000;
  int64_t next_air_ml_latch = state.ml_latched_until_ms_air_pump;
  bool has_fresh_nh3 = ml_fresh && ml.nh3_mg_l.valid;
  double fresh_nh3 = ml.nh3_mg_l.value;

  bool critical_do = do_valid && do_val <= th.do_crit;
  bool lethal_nh3 = has_fresh_nh3 && fresh_nh3 >= th.nh3_lethal;

  if (!sensors.do_sensor_fitted) {
    next_relays.air_pump = 1;
    reasons.air_pump = {"NO_DO_SENSOR", "DO sensor not fitted — air pump kept ON"};
  } else if (!do_valid) {
    next_relays.air_pump = 1;
    reasons.air_pump = {"AIR_PROBE_FAULT_ON", "DO probe invalid — forced ON"};
  } else if (critical_do || lethal_nh3) {
    next_relays.air_pump = 1;
    reasons.air_pump = {"AIR_CRITICAL_ON", "Critical DO/NH3 — cooldown bypassed"};
  } else if (manual_active) {
    next_relays.air_pump = control.manual.relays.air_pump;
    reasons.air_pump = {"MANUAL_OVERRIDE", "Manual override"};
  } else {
    bool ml_wants = ml_fresh && ml.ml_air_pump == 1;
    if (ml_wants) {
      next_air_ml_latch = std::max(next_air_ml_latch, now_ms + cd.ml_latch_min_s * 1000);
    }
    bool latched = now_ms < next_air_ml_latch;
    bool feed_timer = now_ms < post_feed_aeration_until;
    bool low_do = do_val < th.do_min;
    bool high_nh3 = has_fresh_nh3 && fresh_nh3 >= th.nh3_max;
    bool need_on = low_do || high_nh3 || feed_timer || ml_wants || latched;

    bool safe_off = do_val >= (th.do_min + th.do_hyst) &&
                    (!has_fresh_nh3 || fresh_nh3 < th.nh3_caution) &&
                    !feed_timer && !ml_wants && !latched;

    if (need_on) {
      if (state.relays.air_pump == 0 && !air_cd_ok) {
        next_relays.air_pump = 0;
        reasons.air_pump = {"AIR_COOLDOWN_HOLD", "Aeration requested; cooldown active"};
      } else {
        next_relays.air_pump = 1;
        if (low_do) {
          reasons.air_pump = {"AIR_LOW_DO_ON", "DO " + fmt2(do_val) + " mg/L < min"};
        } else if (high_nh3) {
          reasons.air_pump = {"AIR_HIGH_NH3_ON", "NH3 >= max"};
        } else if (feed_timer) {
          reasons.air_pump = {"AIR_FEED_TIMER_ON", "Post-feed aeration timer active"};
        } else {
          reasons.air_pump = {"AIR_ML_ON", "Pre-emptive ML request (latched 900 s)"};
        }
      }
    } else if (safe_off) {
      if (state.relays.air_pump == 1 && !air_cd_ok) {
        next_relays.air_pump = 1;
        reasons.air_pump = {"AIR_COOLDOWN_HOLD", "DO recovered; waiting for cooldown"};
      } else {
        next_relays.air_pump = 0;
        reasons.air_pump = {"AIR_TARGET_OFF", "DO " + fmt2(do_val) + " mg/L >= target"};
      }
    } else {
      next_relays.air_pump = state.relays.air_pump;
      reasons.air_pump = {"AIR_HOLD", "In hysteresis band"};
    }
  }

  // --- 3. FILTER PUMP ---
  if (manual_active) {
    next_relays.filter_pump = control.manual.relays.filter_pump;
    reasons.filter_pump = {"MANUAL_OVERRIDE", "Manual override"};
  } else if (now_ms < feed_pause_until) {
    next_relays.filter_pump = 0;
    reasons.filter_pump = {"FILTER_FEED_PAUSE", "Paused for feeding"};
  } else {
    next_relays.filter_pump = 1;
    reasons.filter_pump = {"FILTER_DEFAULT_ON", "Continuous 24/7 biofilter"};
  }

  // --- 4. GROW LIGHT ---
  if (manual_active) {
    next_relays.grow_light = control.manual.relays.grow_light;
    reasons.grow_light = {"MANUAL_OVERRIDE", "Manual override"};
  } else if (!clock.valid) {
    next_relays.grow_light = 0;
    reasons.grow_light = {"LIGHT_CLOCK_UNKNOWN_OFF", "Clock unknown — grow light OFF"};
  } else if (temp_valid && temp_val >= th.temp_max + 1.0) {
    next_relays.grow_light = 0;
    reasons.grow_light = {"LIGHT_OVERHEAT_OFF", "Overheating — grow light OFF"};
  } else if (is_in_photoperiod(clock, config.schedules.grow_light_on, config.schedules.grow_light_off)) {
    next_relays.grow_light = 1;
    reasons.grow_light = {"LIGHT_SCHEDULE_ON", "Within photoperiod"};
  } else {
    next_relays.grow_light = 0;
    reasons.grow_light = {"LIGHT_SCHEDULE_OFF", "Outside photoperiod"};
  }

  RelayControllerState next_state = state;
  next_state.relays = next_relays;
  if (next_relays.heater != state.relays.heater) next_state.changed_at_ms_heater = now_ms;
  if (next_relays.air_pump != state.relays.air_pump) next_state.changed_at_ms_air_pump = now_ms;
  if (next_relays.filter_pump != state.relays.filter_pump) next_state.changed_at_ms_filter_pump = now_ms;
  if (next_relays.grow_light != state.relays.grow_light) next_state.changed_at_ms_grow_light = now_ms;
  next_state.ml_latched_until_ms_heater = next_heater_ml_latch;
  next_state.ml_latched_until_ms_air_pump = next_air_ml_latch;
  next_state.heater_guard = next_guard;
  next_state.feed_pause_until_ms = feed_pause_until;
  next_state.post_feed_aeration_until_ms = post_feed_aeration_until;
  next_state.last_feed_command_id = last_feed_id;
  next_state.last_manual_command_id = last_manual_id;
  next_state.ack_command_id = ack_id;
  next_state.in_failsafe = in_failsafe;

  return {next_relays, reasons, next_state};
}

}  // namespace jaldrishti
