#pragma once

#include <cstddef>

namespace jaldrishti {

bool is_valid_temp_c(double v);
bool is_valid_do_mg_l(double v);
bool is_valid_ph(double v);
bool is_valid_tds_ppm(double v);

struct FilterResult {
  bool valid;
  double value;
};

/**
 * 5-sample moving average over valid samples; buffer clears on fault.
 * Portable C++14 (no Arduino headers).
 */
class MovingAverageFilter {
 public:
  static const std::size_t kWindowSize = 5;

  MovingAverageFilter();

  FilterResult push(double sample, bool is_valid);
  FilterResult current() const;
  std::size_t length() const { return count_; }
  void clear();

 private:
  double buffer_[kWindowSize];
  std::size_t head_;
  std::size_t count_;
};

/** Return the median of 5 raw ADC/probe samples to reject single-sample spikes. */
double median_of_5(const double samples[5]);

}  // namespace jaldrishti
