/// ADR-119 — the fuel levels the server accepts for handover and return, in gauge order, with how
/// they read on screen. (No photos: ADR-120.)
const fuelLevels = <String, String>{
  'EMPTY': 'Empty',
  'QUARTER': '¼',
  'HALF': '½',
  'THREE_QUARTERS': '¾',
  'FULL': 'Full',
};

String fuelLevelLabel(String level) => fuelLevels[level] ?? level;
