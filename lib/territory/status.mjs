/** The only status words the planner shows. CSV files still use the keys. */
export const STATUS_LABEL = {
  filled: 'Filled',
  unfilled: 'Unfilled',
  not_this_year: 'Not this year',
};

export const STATUS_COLOR = {
  filled: '#0E9F6E',
  unfilled: '#004DE1',
  not_this_year: '#9CA3AF',
};

/** Outline colors for Score and Both modes. */
export const STATUS_OUTLINE = {
  filled: '#047857',
  unfilled: '#1D4ED8',
  not_this_year: '#1F2937',
};

export function statusLabel(status) {
  return STATUS_LABEL[status] || STATUS_LABEL.unfilled;
}
