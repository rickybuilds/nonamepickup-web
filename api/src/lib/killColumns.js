"use strict";

// Repeated IDs, names and weapons are sent once. Numeric columns retain full precision.
function killColumns({ kills, ...metadata }) {
  const columns = {};
  for (const field of Object.keys(kills[0] || {})) {
    const values = kills.map(row => row[field]);
    if (typeof values.find(v => v != null) !== "string") {
      columns[field] = values;
      continue;
    }
    const ids = new Map();
    const indices = values.map(value => {
      if (!ids.has(value)) ids.set(value, ids.size);
      return ids.get(value);
    });
    columns[field] = { dictionary: Array.from(ids.keys()), indices };
  }
  return { ...metadata, count: kills.length, columns };
}
module.exports = killColumns;
