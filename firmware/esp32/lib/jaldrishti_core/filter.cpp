#include "filter.hpp"

#include <algorithm>
#include <cmath>

namespace jaldrishti {

bool is_valid_temp_c(double v) {
  return std::isfinite(v) && v > 0.0 && v < 55.0 && v != 85.0;
}

bool is_valid_do_mg_l(double v) {
  return std::isfinite(v) && v >= 0.0 && v <= 18.0;
}

bool is_valid_ph(double v) {
  return std::isfinite(v) && v >= 2.0 && v <= 13.0;
}

bool is_valid_tds_ppm(double v) {
  return std::isfinite(v) && v >= 0.0 && v <= 5000.0;
}

MovingAverageFilter::MovingAverageFilter() : buffer_{0, 0, 0, 0, 0}, head_(0), count_(0) {}

void MovingAverageFilter::clear() {
  head_ = 0;
  count_ = 0;
}

FilterResult MovingAverageFilter::push(double sample, bool is_valid) {
  if (!is_valid || !std::isfinite(sample)) {
    clear();
    return {false, 0.0};
  }

  buffer_[head_] = sample;
  head_ = (head_ + 1) % kWindowSize;
  if (count_ < kWindowSize) {
    count_ += 1;
  }
  return current();
}

FilterResult MovingAverageFilter::current() const {
  if (count_ == 0) {
    return {false, 0.0};
  }
  double sum = 0.0;
  for (std::size_t i = 0; i < count_; ++i) {
    sum += buffer_[i];
  }
  return {true, sum / static_cast<double>(count_)};
}

double median_of_5(const double samples[5]) {
  double sorted[5] = {samples[0], samples[1], samples[2], samples[3], samples[4]};
  std::sort(sorted, sorted + 5);
  return sorted[2];
}

}  // namespace jaldrishti
