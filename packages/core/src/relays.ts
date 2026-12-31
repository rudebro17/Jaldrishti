import type {
  ActiveConfig,
  AuditSource,
  Control,
  MlLatest,
  RelayKey,
  RelayMap,
  SensorFrame,
} from './schemas.js';
import { isValidDoMgL, isValidTempC } from './validity.js';

export interface RelayReason {
  code: string;
  text: string;
}

export interface HeaterGuardState {
  on_since_ms: number | null;
  start_temp_c: number | null;
  tripped: boolean;
}

export interface RelayControllerState {
  relays: RelayMap;
  changed_at_ms: Record<RelayKey, number>;
  ml_latched_until_ms: {
    heater: number;
    air_pump: number;
  };
  heater_guard: HeaterGuardState;
  feed_pause_until_ms: number;
  post_feed_aeration_until_ms: number;
  last_feed_command_id: string | null;
  last_manual_command_id: string | null;
  ack_command_id: string | null;
  last_roundtrip_ms: number;
  in_failsafe: boolean;
}

export interface IstClockInput {
  valid: boolean;
  hour: number | null;
  minute: number | null;
}

export interface RelayTransitionEvent {
  relay: RelayKey;
  prev_state: 0 | 1;
  new_state: 0 | 1;
  source: AuditSource;
  reason_code: string;
  reason: string;
  cooldown_overridden: boolean;
}

export interface EvaluateRelaysResult {
  relays: RelayMap;
  reasons: Record<RelayKey, RelayReason>;
  nextState: RelayControllerState;
  transitions: RelayTransitionEvent[];
  manualOverriddenBySafety: Record<RelayKey, boolean>;
}

export function createInitialControllerState(nowMs: number): RelayControllerState {
  return {
    relays: { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 0 },
    changed_at_ms: {
      heater: nowMs - 3_600_000,
      air_pump: nowMs - 3_600_000,
      filter_pump: nowMs - 3_600_000,
      grow_light: nowMs - 3_600_000,
    },
    ml_latched_until_ms: { heater: 0, air_pump: 0 },
    heater_guard: { on_since_ms: null, start_temp_c: null, tripped: false },
    feed_pause_until_ms: 0,
    post_feed_aeration_until_ms: 0,
    last_feed_command_id: null,
    last_manual_command_id: null,
    ack_command_id: null,
    last_roundtrip_ms: nowMs,
    in_failsafe: false,
  };
}

function parseHhMmMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function isInPhotoperiod(
  clock: IstClockInput,
  onHhMm: string,
  offHhMm: string,
): boolean {
  if (!clock.valid || clock.hour === null || clock.minute === null) return false;
  const nowMin = clock.hour * 60 + clock.minute;
  const onMin = parseHhMmMinutes(onHhMm);
  const offMin = parseHhMmMinutes(offHhMm);
  if (onMin <= offMin) {
    return nowMin >= onMin && nowMin < offMin;
  }
  return nowMin >= onMin || nowMin < offMin;
}

/**
 * Pure, deterministic reference rule engine implementing CONTRACT section 8 & 9.
 */
export function evaluateRelays(
  sensors: SensorFrame,
  ml: MlLatest | null,
  config: ActiveConfig,
  control: Control,
  state: RelayControllerState,
  nowMs: number,
  clock: IstClockInput = { valid: true, hour: 12, minute: 0 },
): EvaluateRelaysResult {
  const th = config.thresholds;
  const cd = config.cooldowns;

  const linkHealthy = nowMs - state.last_roundtrip_ms < 60_000;
  const inFailsafe = !linkHealthy;

  // Handle new feed command (runs on device clock)
  let feedPauseUntil = state.feed_pause_until_ms;
  let postFeedAerationUntil = state.post_feed_aeration_until_ms;
  let lastFeedCommandId = state.last_feed_command_id;

  if (control.feed && control.feed.command_id !== state.last_feed_command_id) {
    lastFeedCommandId = control.feed.command_id;
    const pauseMs = Math.min(control.feed.pause_s, 900) * 1000;
    const aerMs = control.feed.aeration_s * 1000;
    feedPauseUntil = nowMs + pauseMs;
    postFeedAerationUntil = nowMs + aerMs;
  }

  // Manual override validity: link healthy, mode MANUAL, unexpired, max 600s
  const manualCmd = control.manual;
  const manualActive =
    linkHealthy &&
    control.mode === 'MANUAL' &&
    manualCmd !== undefined &&
    nowMs >= manualCmd.issued_at_ms &&
    nowMs < manualCmd.expires_at_ms &&
    manualCmd.expires_at_ms - manualCmd.issued_at_ms <= 600_000;

  let ackCommandId = state.ack_command_id;
  let lastManualCommandId = state.last_manual_command_id;
  if (manualActive && manualCmd) {
    ackCommandId = manualCmd.command_id;
    lastManualCommandId = manualCmd.command_id;
  } else if (control.feed && control.feed.command_id === lastFeedCommandId) {
    ackCommandId = control.feed.command_id;
  }

  const mlFresh = ml !== null && linkHealthy && nowMs < ml.valid_until_ms && !ml.anomaly_flag;
  const doSuspectFromMl =
    ml !== null &&
    linkHealthy &&
    nowMs < ml.valid_until_ms &&
    ml.anomaly_flag &&
    ml.anomaly_sensor === 'do_mg_l';

  const tempVal = sensors.temp_smoothed ?? sensors.temp_c;
  const doVal = sensors.do_smoothed ?? sensors.do_mg_l;
  const tempValid = isValidTempC(sensors.temp_c) && isValidTempC(tempVal);
  const doValid = isValidDoMgL(sensors.do_mg_l) && isValidDoMgL(doVal) && !doSuspectFromMl;

  const nextRelays: RelayMap = { ...state.relays };
  const reasons: Record<RelayKey, RelayReason> = {
    heater: { code: 'HEATER_HOLD', text: 'Within hysteresis deadband' },
    air_pump: { code: 'AIR_HOLD', text: 'Within hysteresis deadband' },
    filter_pump: { code: 'FILTER_DEFAULT_ON', text: 'Continuous biofilter circulation' },
    grow_light: { code: 'LIGHT_SCHEDULE_OFF', text: 'Outside photoperiod' },
  };
  const sources: Record<RelayKey, AuditSource> = {
    heater: 'AUTO_RULE',
    air_pump: 'AUTO_RULE',
    filter_pump: 'AUTO_RULE',
    grow_light: 'AUTO_RULE',
  };
  const cooldownOverridden: Record<RelayKey, boolean> = {
    heater: false,
    air_pump: false,
    filter_pump: false,
    grow_light: false,
  };
  const manualOverriddenBySafety: Record<RelayKey, boolean> = {
    heater: false,
    air_pump: false,
    filter_pump: false,
    grow_light: false,
  };

  // --- 1. HEATER ---
  const heaterCooldownOk = nowMs - state.changed_at_ms.heater >= cd.heater_min_s * 1000;
  let nextHeaterGuard: HeaterGuardState = { ...state.heater_guard };
  let nextHeaterMlLatch = state.ml_latched_until_ms.heater;

  if (
    state.relays.heater === 1 &&
    nextHeaterGuard.on_since_ms !== null &&
    nextHeaterGuard.start_temp_c !== null &&
    tempValid
  ) {
    const onDurationS = (nowMs - nextHeaterGuard.on_since_ms) / 1000;
    const tempRise = tempVal - nextHeaterGuard.start_temp_c;
    if (tempRise >= 0.3) {
      // Reset baseline once rise >= 0.3 C is confirmed
      nextHeaterGuard = { on_since_ms: nowMs, start_temp_c: tempVal, tripped: false };
    } else if (onDurationS >= cd.heater_guard_s) {
      nextHeaterGuard.tripped = true;
    }
  }

  if (!tempValid) {
    nextRelays.heater = 0;
    reasons.heater = { code: 'HEATER_PROBE_FAULT', text: 'Temperature probe invalid — forced OFF' };
    if (manualActive && manualCmd?.relays.heater === 1) manualOverriddenBySafety.heater = true;
    if (inFailsafe) sources.heater = 'FAILSAFE';
  } else if (tempVal >= th.temp_max + 1) {
    nextRelays.heater = 0;
    reasons.heater = {
      code: 'HEATER_OVERHEAT_OFF',
      text: `Temp ${tempVal.toFixed(1)} °C >= max+1 (${(th.temp_max + 1).toFixed(1)} °C) — forced OFF`,
    };
    if (manualActive && manualCmd?.relays.heater === 1) manualOverriddenBySafety.heater = true;
  } else if (nextHeaterGuard.tripped) {
    nextRelays.heater = 0;
    reasons.heater = {
      code: 'HEATER_GUARD_OFF',
      text: `Heater guard: <0.3 °C rise after ${cd.heater_guard_s} s — forced OFF`,
    };
    if (manualActive && manualCmd?.relays.heater === 1) manualOverriddenBySafety.heater = true;
  } else if (manualActive && manualCmd) {
    nextRelays.heater = manualCmd.relays.heater;
    sources.heater = 'MANUAL';
    reasons.heater = {
      code: 'MANUAL_OVERRIDE',
      text: `Manual override (${manualCmd.relays.heater === 1 ? 'ON' : 'OFF'})`,
    };
  } else if (tempVal < th.temp_min) {
    if (state.relays.heater === 0 && !heaterCooldownOk) {
      nextRelays.heater = 0;
      reasons.heater = {
        code: 'HEATER_COOLDOWN_HOLD',
        text: `Temp < ${th.temp_min} °C, waiting for ${cd.heater_min_s} s cooldown`,
      };
    } else {
      nextRelays.heater = 1;
      reasons.heater = {
        code: 'HEATER_LOW_TEMP_ON',
        text: `Temp ${tempVal.toFixed(1)} °C < min (${th.temp_min} °C)`,
      };
      if (inFailsafe) sources.heater = 'FAILSAFE';
    }
  } else if (tempVal >= Math.min(th.temp_min + th.temp_hyst, th.temp_max)) {
    if (state.relays.heater === 1 && !heaterCooldownOk) {
      nextRelays.heater = 1;
      reasons.heater = {
        code: 'HEATER_COOLDOWN_HOLD',
        text: `Target reached, waiting for ${cd.heater_min_s} s min ON cooldown`,
      };
    } else {
      nextRelays.heater = 0;
      reasons.heater = {
        code: 'HEATER_TARGET_OFF',
        text: `Temp ${tempVal.toFixed(1)} °C >= target (${Math.min(th.temp_min + th.temp_hyst, th.temp_max).toFixed(1)} °C)`,
      };
      if (inFailsafe) sources.heater = 'FAILSAFE';
    }
  } else {
    const mlWantsHeater = mlFresh && ml.ml_actions.heater === 1;
    if (mlWantsHeater && tempVal < th.temp_max) {
      nextHeaterMlLatch = Math.max(nextHeaterMlLatch, nowMs + cd.ml_latch_min_s * 1000);
    }
    const heaterLatched = nowMs < nextHeaterMlLatch && tempVal < th.temp_max;

    if ((mlWantsHeater || heaterLatched) && tempVal < th.temp_max) {
      if (state.relays.heater === 0 && !heaterCooldownOk) {
        nextRelays.heater = 0;
        reasons.heater = { code: 'HEATER_COOLDOWN_HOLD', text: 'ML requested ON; cooldown active' };
      } else {
        nextRelays.heater = 1;
        sources.heater = 'AUTO_ML';
        reasons.heater = {
          code: 'HEATER_ML_ON',
          text: 'Pre-emptive ML forecast request (latched 900 s)',
        };
      }
    } else {
      nextRelays.heater = state.relays.heater;
      reasons.heater = {
        code: 'HEATER_HOLD',
        text: `In hysteresis band (${th.temp_min}–${Math.min(th.temp_min + th.temp_hyst, th.temp_max).toFixed(1)} °C)`,
      };
    }
  }

  // Update heater guard tracking based on resulting heater state
  if (nextRelays.heater === 1 && state.relays.heater === 0) {
    nextHeaterGuard = {
      on_since_ms: nowMs,
      start_temp_c: tempValid ? tempVal : null,
      tripped: false,
    };
  } else if (nextRelays.heater === 0) {
    nextHeaterGuard = {
      on_since_ms: null,
      start_temp_c: null,
      tripped: tempValid && tempVal >= th.temp_min ? false : nextHeaterGuard.tripped,
    };
  }

  // --- 2. AIR PUMP ---
  const airCooldownOk = nowMs - state.changed_at_ms.air_pump >= cd.air_pump_min_s * 1000;
  let nextAirMlLatch = state.ml_latched_until_ms.air_pump;
  const freshNh3 = mlFresh ? ml.nh3_mg_l : null;

  const isCriticalDo = doValid && doVal <= th.do_crit;
  const isLethalNh3 = freshNh3 !== null && freshNh3 >= th.nh3_lethal;

  const doSensorFitted = sensors.do_sensor_fitted !== false;

  if (!doSensorFitted) {
    nextRelays.air_pump = 1;
    reasons.air_pump = {
      code: 'NO_DO_SENSOR',
      text: 'DO sensor not fitted — air pump kept ON',
    };
    cooldownOverridden.air_pump = state.relays.air_pump === 0 && !airCooldownOk;
    if (manualActive && manualCmd?.relays.air_pump === 0) manualOverriddenBySafety.air_pump = true;
    if (inFailsafe) sources.air_pump = 'FAILSAFE';
  } else if (!doValid) {
    nextRelays.air_pump = 1;
    reasons.air_pump = {
      code: 'AIR_PROBE_FAULT_ON',
      text: doSuspectFromMl
        ? 'DO probe flagged suspect — air pump forced ON'
        : 'DO probe invalid — air pump forced ON',
    };
    cooldownOverridden.air_pump = state.relays.air_pump === 0 && !airCooldownOk;
    if (manualActive && manualCmd?.relays.air_pump === 0) manualOverriddenBySafety.air_pump = true;
    if (inFailsafe) sources.air_pump = 'FAILSAFE';
  } else if (isCriticalDo || isLethalNh3) {
    nextRelays.air_pump = 1;
    cooldownOverridden.air_pump = state.relays.air_pump === 0 && !airCooldownOk;
    reasons.air_pump = {
      code: 'AIR_CRITICAL_ON',
      text: isCriticalDo
        ? `Critical DO (${doVal.toFixed(2)} <= ${th.do_crit} mg/L) — cooldown bypassed`
        : `Lethal NH3 (${freshNh3!.toFixed(3)} >= ${th.nh3_lethal} mg/L) — cooldown bypassed`,
    };
    if (manualActive && manualCmd?.relays.air_pump === 0) manualOverriddenBySafety.air_pump = true;
    if (inFailsafe) sources.air_pump = 'FAILSAFE';
  } else if (manualActive && manualCmd) {
    nextRelays.air_pump = manualCmd.relays.air_pump;
    sources.air_pump = 'MANUAL';
    reasons.air_pump = {
      code: 'MANUAL_OVERRIDE',
      text: `Manual override (${manualCmd.relays.air_pump === 1 ? 'ON' : 'OFF'})`,
    };
  } else {
    const mlWantsAir = mlFresh && ml.ml_actions.air_pump === 1;
    if (mlWantsAir) {
      nextAirMlLatch = Math.max(nextAirMlLatch, nowMs + cd.ml_latch_min_s * 1000);
    }
    const airLatched = nowMs < nextAirMlLatch;
    const feedTimerActive = nowMs < postFeedAerationUntil;
    const lowDo = doVal < th.do_min;
    const highNh3 = freshNh3 !== null && freshNh3 >= th.nh3_max;

    const needAirOn = lowDo || highNh3 || feedTimerActive || mlWantsAir || airLatched;
    const safeToTurnOff =
      doVal >= th.do_min + th.do_hyst &&
      (freshNh3 === null || freshNh3 < th.nh3_caution) &&
      !feedTimerActive &&
      !mlWantsAir &&
      !airLatched;

    if (needAirOn) {
      if (state.relays.air_pump === 0 && !airCooldownOk) {
        nextRelays.air_pump = 0;
        reasons.air_pump = {
          code: 'AIR_COOLDOWN_HOLD',
          text: `Aeration requested; waiting for ${cd.air_pump_min_s} s cooldown`,
        };
      } else {
        nextRelays.air_pump = 1;
        if (lowDo) {
          reasons.air_pump = {
            code: 'AIR_LOW_DO_ON',
            text: `DO ${doVal.toFixed(2)} mg/L < min (${th.do_min} mg/L)`,
          };
          if (inFailsafe) sources.air_pump = 'FAILSAFE';
        } else if (highNh3) {
          reasons.air_pump = {
            code: 'AIR_HIGH_NH3_ON',
            text: `NH3 ${freshNh3!.toFixed(3)} mg/L >= max (${th.nh3_max} mg/L)`,
          };
        } else if (feedTimerActive) {
          sources.air_pump = 'FEED_TIMER';
          reasons.air_pump = {
            code: 'AIR_FEED_TIMER_ON',
            text: 'Post-feed aeration timer active',
          };
        } else {
          sources.air_pump = 'AUTO_ML';
          reasons.air_pump = {
            code: 'AIR_ML_ON',
            text: 'Pre-emptive ML DO forecast request (latched 900 s)',
          };
        }
      }
    } else if (safeToTurnOff) {
      if (state.relays.air_pump === 1 && !airCooldownOk) {
        nextRelays.air_pump = 1;
        reasons.air_pump = {
          code: 'AIR_COOLDOWN_HOLD',
          text: `DO recovered; waiting for ${cd.air_pump_min_s} s min ON cooldown`,
        };
      } else {
        nextRelays.air_pump = 0;
        reasons.air_pump = {
          code: 'AIR_TARGET_OFF',
          text: `DO ${doVal.toFixed(2)} mg/L >= ${(th.do_min + th.do_hyst).toFixed(1)} mg/L`,
        };
        if (inFailsafe) sources.air_pump = 'FAILSAFE';
      }
    } else {
      nextRelays.air_pump = state.relays.air_pump;
      reasons.air_pump = {
        code: 'AIR_HOLD',
        text: `In hysteresis band (${th.do_min}–${(th.do_min + th.do_hyst).toFixed(1)} mg/L)`,
      };
    }
  }

  // --- 3. FILTER PUMP ---
  if (manualActive && manualCmd) {
    nextRelays.filter_pump = manualCmd.relays.filter_pump;
    sources.filter_pump = 'MANUAL';
    reasons.filter_pump = {
      code: 'MANUAL_OVERRIDE',
      text: `Manual override (${manualCmd.relays.filter_pump === 1 ? 'ON' : 'OFF'})`,
    };
  } else if (nowMs < feedPauseUntil) {
    nextRelays.filter_pump = 0;
    sources.filter_pump = 'FEED_TIMER';
    reasons.filter_pump = {
      code: 'FILTER_FEED_PAUSE',
      text: 'Paused for feeding (auto-resumes after timer)',
    };
  } else {
    nextRelays.filter_pump = 1;
    sources.filter_pump = inFailsafe ? 'FAILSAFE' : 'AUTO_RULE';
    reasons.filter_pump = {
      code: 'FILTER_DEFAULT_ON',
      text: 'Continuous 24/7 biofilter circulation',
    };
  }

  // --- 4. GROW LIGHT ---
  if (manualActive && manualCmd) {
    nextRelays.grow_light = manualCmd.relays.grow_light;
    sources.grow_light = 'MANUAL';
    reasons.grow_light = {
      code: 'MANUAL_OVERRIDE',
      text: `Manual override (${manualCmd.relays.grow_light === 1 ? 'ON' : 'OFF'})`,
    };
  } else if (!clock.valid || clock.hour === null || clock.minute === null) {
    nextRelays.grow_light = 0;
    reasons.grow_light = {
      code: 'LIGHT_CLOCK_UNKNOWN_OFF',
      text: 'Clock unknown — grow light forced OFF',
    };
  } else if (tempValid && tempVal >= th.temp_max + 1) {
    nextRelays.grow_light = 0;
    reasons.grow_light = {
      code: 'LIGHT_OVERHEAT_OFF',
      text: `Overheating (${tempVal.toFixed(1)} °C >= max+1) — grow light OFF`,
    };
  } else if (isInPhotoperiod(clock, config.schedules.grow_light_on, config.schedules.grow_light_off)) {
    nextRelays.grow_light = 1;
    reasons.grow_light = {
      code: 'LIGHT_SCHEDULE_ON',
      text: `Photoperiod ${config.schedules.grow_light_on}–${config.schedules.grow_light_off} IST`,
    };
  } else {
    nextRelays.grow_light = 0;
    reasons.grow_light = {
      code: 'LIGHT_SCHEDULE_OFF',
      text: `Outside photoperiod (${config.schedules.grow_light_on}–${config.schedules.grow_light_off} IST)`,
    };
  }

  // Track transitions & changed_at_ms
  const nextChangedAt: Record<RelayKey, number> = { ...state.changed_at_ms };
  const transitions: RelayTransitionEvent[] = [];
  const keys: RelayKey[] = ['heater', 'air_pump', 'filter_pump', 'grow_light'];

  for (const key of keys) {
    if (nextRelays[key] !== state.relays[key]) {
      nextChangedAt[key] = nowMs;
      transitions.push({
        relay: key,
        prev_state: state.relays[key],
        new_state: nextRelays[key],
        source: sources[key],
        reason_code: reasons[key].code,
        reason: reasons[key].text,
        cooldown_overridden: cooldownOverridden[key],
      });
    }
  }

  return {
    relays: nextRelays,
    reasons,
    transitions,
    manualOverriddenBySafety,
    nextState: {
      relays: nextRelays,
      changed_at_ms: nextChangedAt,
      ml_latched_until_ms: {
        heater: nextHeaterMlLatch,
        air_pump: nextAirMlLatch,
      },
      heater_guard: nextHeaterGuard,
      feed_pause_until_ms: feedPauseUntil,
      post_feed_aeration_until_ms: postFeedAerationUntil,
      last_feed_command_id: lastFeedCommandId,
      last_manual_command_id: lastManualCommandId,
      ack_command_id: ackCommandId,
      last_roundtrip_ms: state.last_roundtrip_ms,
      in_failsafe: inFailsafe,
    },
  };
}
